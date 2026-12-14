import { create } from "zustand";
import { api, errorMessage, onEngineEvents, onJobEvents } from "../lib/api";
import type { DropTarget } from "../lib/drop";
import { looksLikePlaylist } from "../lib/playlist";
import { jobPresetName, sameOptions } from "../lib/presets";
import { updateSummary } from "../lib/updates";
import { afterUpdate, appVersion, checkAppUpdate, installAppUpdate, type AppUpdateInfo } from "../lib/appUpdate";
import type {
  Component,
  InstallProgress,
  UpdateInfo,
  DownloadOptions,
  EngineStatus,
  Existing,
  Job,
  ParsedUrl,
  Preset,
  Settings,
  ViewId,
} from "../lib/types";

export interface Toast {
  id: number;
  kind: "info" | "success" | "error";
  message: string;
}

interface AppState {
  ready: boolean;
  loadError: string | null;
  view: ViewId;
  settings: Settings | null;
  presets: Preset[];
  engine: EngineStatus | null;
  engineLoading: boolean;
  urlDraft: string;
  /** URLs waiting for the playlist picker; the first one is shown. */
  pickerUrls: string[];
  /** Latest progress per component being (or just) installed. */
  installs: Partial<Record<Component, InstallProgress>>;
  updates: UpdateInfo | null;
  checkingUpdates: boolean;
  appVersion: string;
  /** A newer TubeDeck release, if one was found. */
  appUpdate: AppUpdateInfo | null;
  appUpdatePhase: "idle" | "checking" | "downloading" | "installing" | "error" | "uptodate";
  appUpdateProgress: number | null;
  appUpdateError: string | null;
  appUpdateDialog: boolean;
  jobs: Job[];
  toasts: Toast[];
  /** Where a link being dragged over the window would land (overlay / URL box highlight). */
  dropTarget: DropTarget;
  /** URLs being added that were downloaded before (or are queued) with the same format. */
  duplicates: { urls: string[]; existing: Existing[]; overrides?: Partial<DownloadOptions> } | null;

  init: () => Promise<void>;
  setView: (view: ViewId) => void;
  setUrlDraft: (text: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setOptions: (patch: Partial<DownloadOptions>) => void;
  applyPreset: (id: string) => void;
  savePresetAs: (name: string, description: string) => Promise<void>;
  updatePreset: (preset: Preset) => Promise<void>;
  deletePreset: (id: string) => Promise<void>;
  refreshEngine: () => Promise<void>;
  /** Add URLs to the queue; asks first when some were downloaded before (unless `force`). */
  enqueue: (urls: string[], overrides?: Partial<DownloadOptions>, force?: boolean) => Promise<void>;
  /** Answer the "already downloaded" question. */
  resolveDuplicates: (choice: "skip" | "all" | "cancel") => Promise<void>;
  openPicker: (urls: string[]) => void;
  /**
   * Add the URLs in `text`: playlists open the picker (unless "Single video only"), the
   * rest are queued. `pickAll` opens the picker for every URL. Returns the invalid lines.
   */
  submitUrls: (text: string, pickAll?: boolean) => Promise<ParsedUrl[]>;
  install: (component: Component) => Promise<void>;
  /** Check yt-dlp/FFmpeg/Deno for updates; `announce` shows the result as a message. */
  checkUpdates: (announce?: boolean) => Promise<void>;
  checkAppUpdate: (silent?: boolean) => Promise<void>;
  installAppUpdate: () => Promise<void>;
  setAppUpdateDialog: (open: boolean) => void;
  nextPicker: () => void;
  applyJobUpdates: (jobs: Job[]) => void;
  applyJobRemovals: (ids: string[]) => void;
  applyJobOrder: (ids: string[]) => void;
  cancelJob: (id: string) => Promise<void>;
  pauseJob: (id: string) => Promise<void>;
  resumeJob: (id: string) => Promise<void>;
  pauseAll: () => Promise<void>;
  resumeAll: () => Promise<void>;
  /** Move `id` so it sits where `targetId` is now (drag and drop). */
  moveJob: (id: string, targetId: string) => Promise<void>;
  retryJob: (id: string) => Promise<void>;
  removeJob: (id: string) => Promise<void>;
  clearFinished: () => Promise<void>;
  /** Show a message; it disappears after `durationMs` (default 3.5 s, errors 7 s). */
  toast: (kind: Toast["kind"], message: string, durationMs?: number) => void;
  dismissToast: (id: number) => void;
}

const SAVE_DELAY_MS = 400;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let toastSeq = 0;

export { sameOptions };

let initStarted = false;

export const useAppStore = create<AppState>((set, get) => {
  /** Persist settings after a short pause so typing doesn't write on every keystroke. */
  const scheduleSave = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const s = get().settings;
      if (!s) return;
      try {
        await api.saveSettings(s);
      } catch (e) {
        get().toast("error", `Could not save settings: ${errorMessage(e)}`);
      }
    }, SAVE_DELAY_MS);
  };

  /** Run a job command; the engine reports the resulting state through events. */
  const jobAction = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      get().toast("error", errorMessage(e));
    }
  };

  return {
    ready: false,
    loadError: null,
    view: "downloads",
    settings: null,
    presets: [],
    engine: null,
    engineLoading: false,
    urlDraft: "",
    pickerUrls: [],
    installs: {},
    updates: null,
    checkingUpdates: false,
    appVersion: "",
    appUpdate: null,
    appUpdatePhase: "idle",
    appUpdateProgress: null,
    appUpdateError: null,
    appUpdateDialog: false,
    jobs: [],
    toasts: [],
    duplicates: null,
    dropTarget: null,

    init: async () => {
      // React StrictMode runs effects twice in development; subscribe only once.
      if (initStarted) return;
      initStarted = true;
      try {
        // Subscribe before listing so no update between the two is missed.
        await onJobEvents({
          updated: (jobs) => get().applyJobUpdates(jobs),
          removed: (ids) => get().applyJobRemovals(ids),
          order: (ids) => get().applyJobOrder(ids),
        });
        await onEngineEvents({
          install: (p) => {
            set({ installs: { ...get().installs, [p.component]: p } });
            if (p.phase === "done") {
              void get().refreshEngine();
              if (get().updates) void get().checkUpdates();
            }
          },
          notice: (message) => get().toast(message.includes("failed") ? "error" : "success", message),
        });
        const [settings, presets, jobs] = await Promise.all([api.getSettings(), api.listPresets(), api.listJobs()]);
        set({ settings, presets, jobs, ready: true });
        void appVersion().then((v) => set({ appVersion: v }));
        void afterUpdate().then((msg) => msg && get().toast("success", msg, 10_000));
        // Look for a TubeDeck update shortly after start, then every 6 hours.
        setTimeout(() => void get().checkAppUpdate(true), 5000);
        setInterval(() => void get().checkAppUpdate(true), 6 * 60 * 60 * 1000);
        void get().refreshEngine();
      } catch (e) {
        set({ loadError: errorMessage(e), ready: true });
      }
    },

    setView: (view) => set({ view }),
    setUrlDraft: (urlDraft) => set({ urlDraft }),
    install: async (component) => {
      set({ installs: { ...get().installs, [component]: { component, phase: "downloading", downloaded: 0, total: null, message: null } } });
      try {
        await api.installBinary(component);
      } catch (e) {
        const msg = errorMessage(e);
        set({ installs: { ...get().installs, [component]: { component, phase: "error", downloaded: 0, total: null, message: msg } } });
        get().toast("error", msg);
      }
    },

    checkUpdates: async (announce = false) => {
      set({ checkingUpdates: true });
      try {
        const updates = await api.checkUpdates();
        set({ updates });
        if (announce) {
          const { kind, message } = updateSummary(updates);
          get().toast(kind, message);
        }
      } catch (e) {
        get().toast("error", `Update check failed: ${errorMessage(e)}`);
      } finally {
        set({ checkingUpdates: false });
      }
    },

    checkAppUpdate: async (silent = false) => {
      const phase = get().appUpdatePhase;
      if (phase === "checking" || phase === "downloading" || phase === "installing") return;
      set({ appUpdatePhase: "checking", appUpdateError: null });
      try {
        const appUpdate = await checkAppUpdate();
        set({ appUpdate, appUpdatePhase: appUpdate ? "idle" : "uptodate" });
      } catch (e) {
        // Offline or no release published yet: stay quiet unless the user asked.
        set({ appUpdatePhase: silent ? "idle" : "error", appUpdateError: errorMessage(e) });
      }
    },

    installAppUpdate: async () => {
      set({ appUpdatePhase: "downloading", appUpdateProgress: 0, appUpdateError: null });
      try {
        await installAppUpdate((p) => set({ appUpdateProgress: p, appUpdatePhase: p === 100 ? "installing" : "downloading" }));
        set({ appUpdatePhase: "installing" });
      } catch (e) {
        set({ appUpdatePhase: "error", appUpdateError: errorMessage(e) });
      }
    },

    setAppUpdateDialog: (appUpdateDialog) => set({ appUpdateDialog }),

    openPicker: (urls) => set({ pickerUrls: [...get().pickerUrls, ...urls] }),

    submitUrls: async (text, pickAll = false) => {
      const parsed = await api.parseUrls(text);
      const valid = parsed.filter((p) => !p.error).map((p) => p.url);
      const noPlaylist = get().settings?.currentOptions.noPlaylist ?? false;
      const toPick = pickAll ? valid : noPlaylist ? [] : valid.filter(looksLikePlaylist);
      const direct = valid.filter((u) => !toPick.includes(u));
      if (direct.length) await get().enqueue(direct);
      if (toPick.length) get().openPicker(toPick);
      return parsed.filter((p) => p.error);
    },
    nextPicker: () => set({ pickerUrls: get().pickerUrls.slice(1) }),

    updateSettings: (patch) => {
      const s = get().settings;
      if (!s) return;
      set({ settings: { ...s, ...patch } });
      scheduleSave();
    },

    setOptions: (patch) => {
      const s = get().settings;
      if (!s) return;
      set({ settings: { ...s, currentOptions: { ...s.currentOptions, ...patch } } });
      scheduleSave();
    },

    applyPreset: (id) => {
      const s = get().settings;
      const p = get().presets.find((x) => x.id === id);
      if (!s || !p) return;
      set({ settings: { ...s, currentOptions: { ...p.options }, activePresetId: p.id } });
      scheduleSave();
    },

    savePresetAs: async (name, description) => {
      const s = get().settings;
      if (!s) return;
      try {
        const saved = await api.savePreset({
          id: "",
          name,
          description,
          builtin: false,
          options: s.currentOptions,
        });
        set({ presets: await api.listPresets() });
        get().updateSettings({ activePresetId: saved.id });
        get().toast("success", `Preset "${saved.name}" saved`);
      } catch (e) {
        get().toast("error", errorMessage(e));
      }
    },

    updatePreset: async (preset) => {
      try {
        await api.savePreset(preset);
        set({ presets: await api.listPresets() });
        get().toast("success", `Preset "${preset.name}" updated`);
      } catch (e) {
        get().toast("error", errorMessage(e));
      }
    },

    deletePreset: async (id) => {
      try {
        await api.deletePreset(id);
        const presets = await api.listPresets();
        set({ presets });
        if (get().settings?.activePresetId === id) get().updateSettings({ activePresetId: null });
      } catch (e) {
        get().toast("error", errorMessage(e));
      }
    },

    refreshEngine: async () => {
      set({ engineLoading: true });
      try {
        set({ engine: await api.engineStatus() });
      } catch (e) {
        get().toast("error", `Engine check failed: ${errorMessage(e)}`);
      } finally {
        set({ engineLoading: false });
      }
    },

    enqueue: async (urls, overrides, force = false) => {
      const s = get().settings;
      if (!s || urls.length === 0) return;
      const options = { ...s.currentOptions, ...overrides };
      if (!force) {
        // Best effort: if the check fails, add the downloads anyway.
        const existing = await api.findExisting(urls, options).catch(() => []);
        if (existing.length) {
          set({ duplicates: { urls, existing, overrides } });
          return;
        }
      }
      const presetName = jobPresetName(s, get().presets);
      try {
        const created = await api.enqueueJobs(urls, options, presetName);
        get().applyJobUpdates(created);
        get().toast("success", `Added ${created.length} item${created.length > 1 ? "s" : ""} to the queue`);
      } catch (e) {
        get().toast("error", errorMessage(e));
      }
    },

    resolveDuplicates: async (choice) => {
      const d = get().duplicates;
      set({ duplicates: null });
      if (!d) return;
      if (choice === "cancel") {
        // Give the links back so nothing typed or pasted is lost.
        if (!get().urlDraft.trim()) set({ urlDraft: d.urls.join("\n") });
        return;
      }
      const seen = new Set(d.existing.map((e) => e.url));
      const urls = choice === "all" ? d.urls : d.urls.filter((u) => !seen.has(u));
      if (urls.length) await get().enqueue(urls, d.overrides, true);
      else get().toast("info", "Nothing added: everything was already downloaded or is in the queue.");
    },

    applyJobUpdates: (updated) => {
      if (updated.length === 0) return;
      const byId = new Map(updated.map((j) => [j.id, j]));
      const jobs = get().jobs.map((j) => byId.get(j.id) ?? j);
      const known = new Set(jobs.map((j) => j.id));
      set({ jobs: [...jobs, ...updated.filter((j) => !known.has(j.id))] });
    },

    applyJobRemovals: (ids) => {
      const gone = new Set(ids);
      set({ jobs: get().jobs.filter((j) => !gone.has(j.id)) });
    },

    applyJobOrder: (ids) => {
      const pos = new Map(ids.map((id, i) => [id, i]));
      const end = ids.length;
      set({ jobs: [...get().jobs].sort((a, b) => (pos.get(a.id) ?? end) - (pos.get(b.id) ?? end)) });
    },

    cancelJob: (id) => jobAction(() => api.cancelJob(id)),
    pauseJob: (id) => jobAction(() => api.pauseJob(id)),
    resumeJob: (id) => jobAction(() => api.resumeJob(id)),
    pauseAll: () => jobAction(() => api.pauseAllJobs()),
    resumeAll: () => jobAction(() => api.resumeAllJobs()),
    moveJob: (id, targetId) => {
      const jobs = get().jobs;
      const to = jobs.findIndex((j) => j.id === targetId);
      if (to < 0 || id === targetId) return Promise.resolve();
      // Optimistic reorder so the card doesn't jump back while the backend confirms.
      const moving = jobs.find((j) => j.id === id)!;
      const rest = jobs.filter((j) => j.id !== id);
      rest.splice(to, 0, moving);
      set({ jobs: rest });
      return jobAction(() => api.moveJob(id, to));
    },
    retryJob: (id) => jobAction(() => api.retryJob(id)),
    removeJob: (id) => jobAction(() => api.removeJob(id)),
    clearFinished: () => jobAction(() => api.clearFinishedJobs()),

    toast: (kind, message, durationMs) => {
      const id = ++toastSeq;
      set({ toasts: [...get().toasts, { id, kind, message }] });
      setTimeout(() => get().dismissToast(id), durationMs ?? (kind === "error" ? 7000 : 3500));
    },
    dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  };
});

/** Convenience selector: the currently edited options (non-null after init). */
export const useOptions = () => useAppStore((s) => s.settings!.currentOptions);
