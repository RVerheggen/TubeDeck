import { CopyCheck, FolderOpen } from "lucide-react";
import { errorMessage, revealInExplorer } from "../lib/api";
import type { Existing } from "../lib/types";
import { useAppStore } from "../store/useAppStore";

function describe(e: Existing): string {
  if (e.inQueue) return "Already in the queue";
  return e.finishedAt ? `Downloaded on ${new Date(e.finishedAt).toLocaleDateString()}` : "Downloaded before";
}

/** "Already downloaded" question when adding URLs that exist with the same format. */
export function DuplicateDialog() {
  const d = useAppStore((s) => s.duplicates);
  const resolve = useAppStore((s) => s.resolveDuplicates);
  const toast = useAppStore((s) => s.toast);
  if (!d) return null;
  const all = d.existing.length === d.urls.length;
  const others = d.urls.length - d.existing.length;
  const one = d.existing.length === 1;

  const reveal = async (path: string) => {
    try {
      await revealInExplorer(path);
    } catch (e) {
      toast("error", errorMessage(e));
    }
  };

  return (
    <div className="modal-backdrop" role="presentation" onClick={() => void resolve("cancel")}>
      <div className="modal update-modal" role="dialog" aria-modal="true" aria-labelledby="dup-title" onClick={(e) => e.stopPropagation()}>
        <header className="picker-head">
          <div className="picker-title">
            <h2 id="dup-title">
              <CopyCheck size={18} />{" "}
              {one
                ? d.existing[0].inQueue
                  ? "This one is already in the queue"
                  : "You already downloaded this one"
                : `${d.existing.length} of these are already downloaded or queued`}
            </h2>
            <small>Same video and the same format{others > 0 ? ` · ${others} other${others > 1 ? "s are" : " is"} new` : ""}</small>
          </div>
        </header>
        <div className="update-body">
          <ul className="duplicate-list">
            {d.existing.map((e) => (
              <li key={e.url}>
                <div>
                  <strong title={e.url}>{e.title ?? e.url}</strong>
                  <small>{describe(e)}</small>
                </div>
                {e.outputPath && !e.inQueue && (
                  <button className="icon-button" title="Show in folder" aria-label="Show in folder" onClick={() => void reveal(e.outputPath!)}>
                    <FolderOpen size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
        <footer className="modal-actions picker-foot">
          <button className="secondary-button" onClick={() => void resolve("cancel")}>
            Cancel
          </button>
          <button className={all ? "primary-button" : "secondary-button"} onClick={() => void resolve("all")}>
            Download {all ? (one ? "again" : "all again") : "all anyway"}
          </button>
          {!all && (
            <button className="primary-button" onClick={() => void resolve("skip")}>
              Add only the {others} new
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
