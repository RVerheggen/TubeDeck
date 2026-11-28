// Links found in copied text, for the "Add copied link" suggestion (and dropped text).

const LINK = /https?:\/\/[^\s<>"'`]+/gi;

/** http(s) links in `text`, in order, without duplicates or trailing punctuation. */
export function linksIn(text: string): string[] {
  const found = (text.match(LINK) ?? []).map((u) => u.replace(/[),.;:!?\]]+$/, ""));
  return [...new Set(found)].slice(0, 50);
}

/**
 * Links in the clipboard worth suggesting: none when this clipboard text was already
 * suggested and dismissed or added, and none that are already in the URL box.
 */
export function clipboardSuggestion(clipboard: string, draft: string, handled: string | null): string[] {
  if (!clipboard.trim() || clipboard === handled) return [];
  const inDraft = new Set(linksIn(draft));
  return linksIn(clipboard).filter((u) => !inDraft.has(u));
}
