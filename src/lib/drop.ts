// Links dropped onto the window: dragged links/text from a browser, .txt files with links,
// and Windows internet shortcuts (.url files, e.g. a link dragged to the desktop).

import { useEffect } from "react";
import { linksIn } from "./clipboard";

/** Drag type used for reordering the queue; such drags are not drops of new links. */
export const QUEUE_DRAG_TYPE = "application/x-tubedeck-job";

/** Where a drag over the window would land: the URL box, anywhere else, or nowhere. */
export type DropTarget = "box" | "window" | null;

export interface DroppedFile {
  name: string;
  text: string;
}

/** The link in a Windows .url file ("URL=https://…" in its [InternetShortcut] section). */
export function urlFileLink(text: string): string | null {
  const m = /^URL=(https?:\/\/\S+)\s*$/im.exec(text);
  return m ? m[1] : null;
}

export const isLinkFile = (name: string) => /\.(txt|url|list|csv|md)$/i.test(name);

/** All links in what was dropped, without duplicates. */
export function linksFromDrop(uriList: string, text: string, files: DroppedFile[]): string[] {
  const found: string[] = [];
  // text/uri-list: one URL per line, "#" lines are comments.
  for (const line of uriList.split(/\r?\n/)) if (line && !line.startsWith("#")) found.push(...linksIn(line));
  if (found.length === 0) found.push(...linksIn(text));
  for (const f of files) {
    if (/\.url$/i.test(f.name)) {
      const link = urlFileLink(f.text);
      if (link) found.push(link);
    } else {
      found.push(...linksIn(f.text));
    }
  }
  return [...new Set(found)];
}

/** `draft` with `links` added on their own lines, skipping ones already in it. */
export function appendLinks(draft: string, links: string[]): string {
  const have = new Set(linksIn(draft));
  const add = links.filter((l) => !have.has(l));
  return [draft.trimEnd(), ...add].filter(Boolean).join("\n") + (add.length ? "\n" : "");
}

const isExternal = (dt: DataTransfer | null) =>
  !!dt && !dt.types.includes(QUEUE_DRAG_TYPE) && (dt.types.includes("Files") || dt.types.includes("text/uri-list") || dt.types.includes("text/plain"));

/** The URL box ("Add downloads"); dropping there fills the box instead of adding right away. */
const inUrlBox = (e: DragEvent) => e.target instanceof HTMLElement && !!e.target.closest('textarea[aria-label="URLs to download"]');
/** Other text fields keep the browser's normal drop (insert the text). */
const inOtherField = (e: DragEvent) =>
  !inUrlBox(e) && (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement);

export interface DropHandlers {
  /** Links dropped anywhere except a text field: add them to the queue. */
  add: (links: string[], skipped: string[]) => void;
  /** Links dropped onto the URL box: put them in the box. */
  intoBox: (links: string[], skipped: string[]) => void;
  /** Where the current drag would land, for the overlay and the box highlight. */
  setTarget: (target: DropTarget) => void;
}

/** Window-wide drop target for links, .txt and .url files. */
export function useDropLinks({ add, intoBox, setTarget }: DropHandlers) {
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (isExternal(e.dataTransfer)) depth++;
    };
    const leave = (e: DragEvent) => {
      if (!isExternal(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setTarget(null);
    };
    const over = (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (!isExternal(dt) || !dt) return;
      if (inOtherField(e) && !dt.types.includes("Files")) {
        setTarget(null);
        return; // the field accepts the text itself
      }
      e.preventDefault();
      dt.dropEffect = "copy";
      setTarget(inUrlBox(e) ? "box" : "window");
    };
    const drop = async (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (!isExternal(dt) || !dt) return;
      depth = 0;
      setTarget(null);
      if (inOtherField(e) && !dt.types.includes("Files")) return;
      e.preventDefault();
      const toBox = inUrlBox(e);
      const uriList = dt.getData("text/uri-list");
      const text = dt.getData("text/plain");
      const all = [...dt.files];
      const readable = all.filter((f) => isLinkFile(f.name) && f.size < 2_000_000);
      const skipped = all.filter((f) => !readable.includes(f)).map((f) => f.name);
      const files = await Promise.all(readable.map(async (f) => ({ name: f.name, text: await f.text() })));
      (toBox ? intoBox : add)(linksFromDrop(uriList, text, files), skipped);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [add, intoBox, setTarget]);
}
