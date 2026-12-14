// One-line result of Settings → Engine → Check for updates.

import type { UpdateInfo } from "./types";

const NAMES = { ytdlp: "yt-dlp", ffmpeg: "FFmpeg", deno: "Deno" } as const;
type Key = keyof typeof NAMES;

const list = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

export function updateSummary(info: UpdateInfo): { kind: "success" | "info" | "error"; message: string } {
  const keys = Object.keys(NAMES) as Key[];
  const available = keys.filter((k) => info[k].updateAvailable).map((k) => NAMES[k]);
  const failed = keys.filter((k) => info[k].error);
  const missing = keys.filter((k) => !info[k].installed && !info[k].error).map((k) => NAMES[k]);

  if (available.length) {
    return { kind: "info", message: `Update available for ${list(available)}. Use the Update button next to it.` };
  }
  if (failed.length) {
    const first = failed[0];
    return { kind: "error", message: `Couldn't check ${list(failed.map((k) => NAMES[k]))}: ${info[first].error}` };
  }
  if (missing.length === keys.length) {
    return { kind: "info", message: "Nothing to update: yt-dlp, FFmpeg and Deno aren't installed yet." };
  }
  if (missing.length) {
    const verb = missing.length > 1 ? "aren't" : "isn't";
    return { kind: "success", message: `Everything installed is up to date (${list(missing)} ${verb} installed).` };
  }
  return { kind: "success", message: "Everything is up to date." };
}
