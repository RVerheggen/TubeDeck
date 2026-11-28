import { useEffect, type ReactNode } from "react";
import { CloseGuard } from "./components/CloseGuard";
import { HistoryTable } from "./components/HistoryTable";
import { LogViewer } from "./components/LogViewer";
import { AppUpdateDialog } from "./components/AppUpdate";
import { useDoneNotification } from "./lib/notify";
import { useTaskbarProgress } from "./lib/taskbar";
import { appendLinks, type DropTarget, useDropLinks } from "./lib/drop";
import { DuplicateDialog } from "./components/DuplicateDialog";
import { PlaylistPicker } from "./components/PlaylistPicker";
import { PresetList } from "./components/PresetList";
import { Sidebar } from "./components/Sidebar";
import { Toasts } from "./components/Toasts";
import { Link2 } from "lucide-react";
import { errorMessage, inDesktop } from "./lib/api";
import type { Theme, ViewId } from "./lib/types";
import { useAppStore } from "./store/useAppStore";
import { ConfigureView } from "./views/ConfigureView";
import { DownloadsView } from "./views/DownloadsView";
import { SettingsView } from "./views/SettingsView";

const VIEWS: Record<ViewId, { title: string; subtitle: string; render: () => ReactNode }> = {
  downloads: { title: "Downloads", subtitle: "Queue videos and playlists and follow their progress.", render: () => <DownloadsView /> },
  configure: { title: "Configure", subtitle: "Format, quality and advanced yt-dlp options, with a live command preview.", render: () => <ConfigureView /> },
  presets: { title: "Presets", subtitle: "Save and reuse your favourite download settings.", render: () => <PresetList /> },
  history: { title: "History", subtitle: "Every finished, failed and canceled download, kept across restarts.", render: () => <HistoryTable /> },
  logs: { title: "Logs", subtitle: "Diagnostic output from TubeDeck and the download engine.", render: () => <LogViewer /> },
  settings: { title: "Settings", subtitle: "Appearance, folders and the yt-dlp engine.", render: () => <SettingsView /> },
};

function useResolvedTheme(theme: Theme | undefined) {
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved = theme === "dark" || theme === "light" ? theme : media.matches ? "dark" : "light";
      root.dataset.theme = resolved;
      root.style.colorScheme = resolved;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

/** Links (or .txt / .url files) dropped anywhere on the window are added like pasted ones. */
async function onDroppedLinks(links: string[], skipped: string[]) {
  const { submitUrls, toast, setView, setUrlDraft, urlDraft } = useAppStore.getState();
  if (links.length === 0) {
    toast("error", skipped.length ? `No links found. TubeDeck reads links from .txt and .url files, not ${skipped[0]}.` : "No links found in what you dropped.");
    return;
  }
  setView("downloads");
  try {
    const invalid = await submitUrls(links.join(String.fromCharCode(10)));
    if (invalid.length) {
      setUrlDraft([urlDraft.trim(), ...invalid.map((p) => p.url)].filter(Boolean).join(String.fromCharCode(10)));
      toast("error", `${invalid.length} invalid URL${invalid.length > 1 ? "s" : ""} kept in the box: ${invalid[0].error}`);
    }
  } catch (e) {
    toast("error", errorMessage(e));
  }
}

/** Links dropped onto the URL box go into the box, so you can check them before adding. */
function onDroppedIntoBox(links: string[], skipped: string[]) {
  const { toast, setUrlDraft, urlDraft } = useAppStore.getState();
  if (links.length === 0) {
    toast("error", skipped.length ? `No links found. TubeDeck reads links from .txt and .url files, not ${skipped[0]}.` : "No links found in what you dropped.");
    return;
  }
  setUrlDraft(appendLinks(urlDraft, links));
  document.querySelector<HTMLTextAreaElement>('textarea[aria-label="URLs to download"]')?.focus();
}

function setDropTarget(dropTarget: DropTarget) {
  if (useAppStore.getState().dropTarget !== dropTarget) useAppStore.setState({ dropTarget });
}

const dropHandlers = { add: onDroppedLinks, intoBox: onDroppedIntoBox, setTarget: setDropTarget };

export default function App() {
  const init = useAppStore((s) => s.init);
  const ready = useAppStore((s) => s.ready);
  const loadError = useAppStore((s) => s.loadError);
  const settings = useAppStore((s) => s.settings);
  const view = useAppStore((s) => s.view);
  const jobs = useAppStore((s) => s.jobs);

  useEffect(() => {
    void init();
  }, [init]);

  useResolvedTheme(settings?.theme);
  useTaskbarProgress(jobs);
  useDoneNotification(jobs, settings?.notifyWhenDone ?? true);
  useDropLinks(dropHandlers);
  const dropTarget = useAppStore((s) => s.dropTarget);

  if (!ready) {
    return <div className="splash">Loading TubeDeck…</div>;
  }
  if (loadError || !settings) {
    return (
      <div className="splash error">
        <strong>TubeDeck could not start</strong>
        <p>{loadError ?? "Settings unavailable"}</p>
      </div>
    );
  }

  const v = VIEWS[view];
  return (
    <div className="app">
      <Sidebar />
      <main className="main">
        <header className="topbar">
          <div>
            <div className="breadcrumb">TubeDeck / {v.title}</div>
            <h1>{v.title}</h1>
            <p>{v.subtitle}</p>
          </div>
          {!inDesktop && <span className="pill warn">Browser preview · backend mocked</span>}
        </header>
        {v.render()}
      </main>
      <Toasts />
      <CloseGuard />
      <PlaylistPicker />
      <AppUpdateDialog />
      <DuplicateDialog />
      {dropTarget === "window" && (
        <div className="drop-overlay" aria-hidden="true">
          <div>
            <Link2 size={28} />
            <strong>Drop to add to the queue</strong>
            <span>Links, or .txt and .url files with links. Drop on the URL box to only fill it in.</span>
          </div>
        </div>
      )}
    </div>
  );
}
