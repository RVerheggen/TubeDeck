import { ClipboardPaste, Link2, ListChecks, Plus, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { errorMessage, readClipboardText } from "../lib/api";
import { clipboardSuggestion } from "../lib/clipboard";
import { shortUrl } from "../lib/format";
import { presetState } from "../lib/presets";
import { optionsSummary } from "../lib/summary";
import type { ParsedUrl } from "../lib/types";
import { useAppStore } from "../store/useAppStore";
import { Panel } from "./ui";

// Clipboard text that was already suggested and then added or dismissed (kept across views).
let handledClipboard: string | null = null;

/** Links on the clipboard, checked when TubeDeck gets focus (never in the background). */
function useClipboardLinks(enabled: boolean, draft: string) {
  const [clip, setClip] = useState<{ text: string; links: string[] } | null>(null);
  const check = useCallback(async () => {
    if (!enabled) return setClip(null);
    const text = await readClipboardText().catch(() => "");
    const links = clipboardSuggestion(text, useAppStore.getState().urlDraft, handledClipboard);
    setClip(links.length ? { text, links } : null);
  }, [enabled]);
  useEffect(() => {
    void check();
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [check]);
  // Hide links once they were typed or pasted into the box.
  const links = clip ? clipboardSuggestion(clip.text, draft, handledClipboard) : [];
  const done = () => {
    if (clip) handledClipboard = clip.text;
    setClip(null);
  };
  return { links, done };
}

export function AddUrlPanel() {
  const draft = useAppStore((s) => s.urlDraft);
  const setDraft = useAppStore((s) => s.setUrlDraft);
  const submitUrls = useAppStore((s) => s.submitUrls);
  const toast = useAppStore((s) => s.toast);
  const settings = useAppStore((s) => s.settings!);
  const presets = useAppStore((s) => s.presets);
  const applyPreset = useAppStore((s) => s.applyPreset);
  const [busy, setBusy] = useState(false);
  const dropInBox = useAppStore((s) => s.dropTarget === "box");
  const clipboard = useClipboardLinks(settings.suggestClipboard, draft);

  // When the options were changed after applying a preset (for example Audio MP3, then
  // "Video" in Configure), show "Custom" so the list doesn't claim the preset is in use and
  // choosing that preset again re-applies it.
  const { preset: activePreset, modified } = presetState(settings, presets);

  const lineCount = draft.split(/\s+/).filter(Boolean).length;

  const reportInvalid = (invalid: ParsedUrl[]) =>
    toast("error", `${invalid.length} invalid URL${invalid.length > 1 ? "s" : ""} kept in the box: ${invalid[0].error}`);

  /** `pickAll`: open the picker for every URL instead of only playlist-looking ones. */
  const add = async (pickAll = false) => {
    if (!draft.trim() || busy) return;
    setBusy(true);
    try {
      const invalid = await submitUrls(draft, pickAll);
      setDraft(invalid.map((p) => p.url).join("\n"));
      if (invalid.length) reportInvalid(invalid);
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addCopied = async () => {
    const links = clipboard.links;
    clipboard.done();
    setBusy(true);
    try {
      const invalid = await submitUrls(links.join("\n"));
      if (invalid.length) {
        setDraft([draft.trim(), ...invalid.map((p) => p.url)].filter(Boolean).join("\n"));
        reportInvalid(invalid);
      }
    } catch (e) {
      toast("error", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel
      title="Add downloads"
      icon={<Link2 size={17} />}
      actions={<span className="pill">{lineCount ? `${lineCount} URL${lineCount > 1 ? "s" : ""}` : "Videos & playlists"}</span>}
    >
      <div className={`url-box${dropInBox ? " drop-here" : ""}`}>
        <textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void add();
            }
          }}
          placeholder={"Paste one or more video or playlist URLs, one per line\nhttps://www.youtube.com/watch?v=…"}
          spellCheck={false}
          aria-label="URLs to download"
        />
        {dropInBox && <div className="url-box-hint">Drop to put the link here, then choose a preset and add it</div>}
      </div>
      {clipboard.links.length > 0 && (
        <div className="clipboard-suggestion" role="status">
          <ClipboardPaste size={15} />
          <span className="clipboard-text">
            Copied link{clipboard.links.length > 1 ? "s" : ""}:{" "}
            <strong title={clipboard.links.join("\n")}>
              {shortUrl(clipboard.links[0])}
              {clipboard.links.length > 1 ? ` +${clipboard.links.length - 1} more` : ""}
            </strong>
          </span>
          <button className="secondary-button" onClick={() => void addCopied()} disabled={busy}>
            <Plus size={14} /> Add {clipboard.links.length > 1 ? `all ${clipboard.links.length}` : "it"}
          </button>
          <button className="icon-button" title="Dismiss" aria-label="Dismiss copied link" onClick={clipboard.done}>
            <X size={14} />
          </button>
        </div>
      )}
      <div className="add-footer">
        <div className="quick-settings">
          <select
            className="compact"
            value={modified ? "" : (settings.activePresetId ?? "")}
            onChange={(e) => e.target.value && applyPreset(e.target.value)}
            aria-label="Preset"
          >
            <option value="">{modified && activePreset ? `Custom (changed from ${activePreset.name})` : "Custom settings"}</option>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          {optionsSummary(settings.currentOptions).map((chip) => (
            <span key={chip} className="chip">
              {chip}
            </span>
          ))}
        </div>
        <div className="add-buttons">
          <button
            className="secondary-button"
            onClick={() => add(true)}
            disabled={!draft.trim() || busy}
            title="Inspect the URL first and choose which items to download (any site)"
          >
            <ListChecks size={15} />
            Pick items…
          </button>
          <button
            className="primary-button"
            onClick={() => add()}
            disabled={!draft.trim() || busy}
            title="Ctrl+Enter. Playlists open the item picker."
          >
            <Plus size={15} />
            Add to queue
          </button>
        </div>
      </div>
    </Panel>
  );
}
