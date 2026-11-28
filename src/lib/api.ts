// Typed wrappers around Tauri commands. Outside the desktop shell (plain `npm run dev`
// in a browser) calls fall back to a small mock so the UI can still be developed.

import { invoke, isTauri } from "@tauri-apps/api/core";
import type {
  AppLog,
  AppPaths,
  Browser,
  BuiltCommand,
  Component,
  DownloadOptions,
  EngineStatus,
  HistoryPage,
  InstallProgress,
  HistoryQuery,
  Existing,
  Job,
  ParsedUrl,
  PlaylistRequest,
  Preset,
  ProbeResult,
  Settings,
  UpdateInfo,
} from "./types";
import { mock, mockSubscribe, mockSubscribeEngine } from "./mock";

export const inDesktop = isTauri();

function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inDesktop) return mock<T>(cmd, args);
  return invoke<T>(cmd, args);
}

export const api = {
  getSettings: () => call<Settings>("get_settings"),
  saveSettings: (settings: Settings) => call<Settings>("save_settings", { settings }),
  buildCommand: (url: string, options: DownloadOptions, defaultFolder?: string) =>
    call<BuiltCommand>("build_command", { url, options, defaultFolder }),
  parseUrls: (text: string) => call<ParsedUrl[]>("parse_urls", { text }),
  listPresets: () => call<Preset[]>("list_presets"),
  savePreset: (preset: Preset) => call<Preset>("save_preset", { preset }),
  deletePreset: (id: string) => call<void>("delete_preset", { id }),
  engineStatus: () => call<EngineStatus>("engine_status"),
  readAppLog: (maxLines = 500) => call<AppLog>("read_app_log", { maxLines }),
  appPaths: () => call<AppPaths>("app_paths"),

  findExisting: (urls: string[], options: DownloadOptions) => call<Existing[]>("find_existing", { urls, options }),
  enqueueJobs: (urls: string[], options: DownloadOptions, presetName: string | null) =>
    call<Job[]>("enqueue_jobs", { urls, options, presetName }),
  listJobs: () => call<Job[]>("list_jobs"),
  cancelJob: (id: string) => call<void>("cancel_job", { id }),
  pauseJob: (id: string) => call<void>("pause_job", { id }),
  resumeJob: (id: string) => call<void>("resume_job", { id }),
  pauseAllJobs: () => call<void>("pause_all_jobs"),
  resumeAllJobs: () => call<void>("resume_all_jobs"),
  moveJob: (id: string, to: number) => call<void>("move_job", { id, to }),
  retryJob: (id: string) => call<void>("retry_job", { id }),
  removeJob: (id: string) => call<void>("remove_job", { id }),
  clearFinishedJobs: () => call<void>("clear_finished_jobs"),
  getJobLog: (id: string) => call<string[]>("get_job_log", { id }),

  installBinary: (component: Component) => call<void>("install_binary", { component }),
  checkUpdates: () => call<UpdateInfo>("check_updates"),

  probeUrl: (url: string, token: string, cookiesFromBrowser: Browser | null) =>
    call<ProbeResult>("probe_url", { url, token, cookiesFromBrowser }),
  cancelProbe: (token: string) => call<void>("cancel_probe", { token }),
  enqueuePlaylist: (request: PlaylistRequest) => call<Job[]>("enqueue_playlist", { request }),

  listHistory: (query: HistoryQuery) => call<HistoryPage>("list_history", { query }),
  deleteHistory: (ids: string[]) => call<void>("delete_history", { ids }),
  clearHistory: () => call<void>("clear_history"),
  redownload: (id: string) => call<Job>("redownload", { id }),
};

/** Ask where to save, then write the diagnostics report. Returns the path or null. */
export async function exportDiagnostics(): Promise<string | null> {
  if (!inDesktop) return null;
  const { save } = await import("@tauri-apps/plugin-dialog");
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
  const path = await save({
    defaultPath: `tubedeck-diagnostics-${stamp}.txt`,
    filters: [{ name: "Text", extensions: ["txt"] }],
  });
  if (!path) return null;
  await invoke("export_diagnostics", { path });
  return path;
}

/** Install progress and notices (e.g. "yt-dlp was updated"). */
export async function onEngineEvents(handlers: {
  install: (p: InstallProgress) => void;
  notice: (message: string) => void;
}): Promise<() => void> {
  if (!inDesktop) return mockSubscribeEngine(handlers);
  const { listen } = await import("@tauri-apps/api/event");
  const offs = await Promise.all([
    listen<InstallProgress>("engine://install", (e) => handlers.install(e.payload)),
    listen<string>("engine://notice", (e) => handlers.notice(e.payload)),
  ]);
  return () => offs.forEach((off) => off());
}

/** Subscribe to engine events. Returns an unsubscribe function. */
export async function onJobEvents(handlers: {
  updated: (jobs: Job[]) => void;
  removed: (ids: string[]) => void;
  order: (ids: string[]) => void;
}): Promise<() => void> {
  if (!inDesktop) return mockSubscribe(handlers);
  const { listen } = await import("@tauri-apps/api/event");
  const offs = await Promise.all([
    listen<Job[]>("jobs://updated", (e) => handlers.updated(e.payload)),
    listen<string[]>("jobs://removed", (e) => handlers.removed(e.payload)),
    listen<string[]>("jobs://order", (e) => handlers.order(e.payload)),
  ]);
  return () => offs.forEach((off) => off());
}

/** Text on the clipboard (desktop app only; the browser preview has a sample link). */
export async function readClipboardText(): Promise<string> {
  if (!inDesktop) return "https://www.youtube.com/watch?v=jNQXAC9IVRw";
  const { readText } = await import("@tauri-apps/plugin-clipboard-manager");
  return (await readText().catch(() => "")) ?? "";
}

export async function copyText(text: string): Promise<void> {
  if (inDesktop) {
    const { writeText } = await import("@tauri-apps/plugin-clipboard-manager");
    await writeText(text);
  } else {
    await navigator.clipboard.writeText(text);
  }
}

export async function pickFolder(defaultPath?: string): Promise<string | null> {
  if (!inDesktop) return null;
  const { open } = await import("@tauri-apps/plugin-dialog");
  const result = await open({ directory: true, multiple: false, defaultPath: defaultPath || undefined });
  return typeof result === "string" ? result : null;
}

/** Open a downloaded file with its default app. */
export async function openFile(path: string): Promise<void> {
  if (!inDesktop) return;
  await invoke("open_file", { path });
}

/** Open an http(s) link in the default browser. */
export async function openExternal(url: string): Promise<void> {
  if (!inDesktop) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

export async function revealInExplorer(path: string): Promise<void> {
  if (!inDesktop) return;
  // Falls back to the folder when the file was moved, deleted or saved under a garbled name.
  await invoke("reveal_path", { path });
}

export function errorMessage(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return JSON.stringify(e);
}
