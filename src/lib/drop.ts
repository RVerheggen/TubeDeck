// Links dropped onto the window: dragged links/text from a browser, .txt files with links,
// and Windows internet shortcuts (.url files, e.g. a link dragged to the desktop).

import { useEffect, useState } from "react";
import { linksIn } from "./clipboard";

/** Drag type used for reordering the queue; such drags are not drops of new links. */
export const QUEUE_DRAG_TYPE = "application/x-tubedeck-job";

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

const isExternal = (dt: DataTransfer | null) =>
  !!dt && !dt.types.includes(QUEUE_DRAG_TYPE) && (dt.types.includes("Files") || dt.types.includes("text/uri-list") || dt.types.includes("text/plain"));

/**
 * Window-wide drop target. Returns whether something is being dragged over the window.
 * Drops into text fields keep their normal behaviour (insert the text).
 */
export function useDropLinks(onLinks: (links: string[], skipped: string[]) => void) {
  const [over, setOver] = useState(false);
  useEffect(() => {
    let depth = 0;
    const inField = (e: DragEvent) => e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement;
    const enter = (e: DragEvent) => {
      if (!isExternal(e.dataTransfer)) return;
      depth++;
      setOver(true);
    };
    const leave = (e: DragEvent) => {
      if (!isExternal(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setOver(false);
    };
    const overHandler = (e: DragEvent) => {
      if (!isExternal(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = inField(e) && !e.dataTransfer.types.includes("Files") ? "copy" : "link";
    };
    const drop = async (e: DragEvent) => {
      const dt = e.dataTransfer;
      if (!isExternal(dt) || !dt) return;
      depth = 0;
      setOver(false);
      if (inField(e) && !dt.types.includes("Files")) return; // let the field insert the text
      e.preventDefault();
      const uriList = dt.getData("text/uri-list");
      const text = dt.getData("text/plain");
      const all = [...dt.files];
      const readable = all.filter((f) => isLinkFile(f.name) && f.size < 2_000_000);
      const skipped = all.filter((f) => !readable.includes(f)).map((f) => f.name);
      const files = await Promise.all(readable.map(async (f) => ({ name: f.name, text: await f.text() })));
      onLinks(linksFromDrop(uriList, text, files), skipped);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", overHandler);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", overHandler);
      window.removeEventListener("drop", drop);
    };
  }, [onLinks]);
  return over;
}
