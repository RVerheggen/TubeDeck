import { describe, expect, it } from "vitest";
import type { ComponentUpdate, UpdateInfo } from "./types";
import { updateSummary } from "./updates";

const c = (over: Partial<ComponentUpdate> = {}): ComponentUpdate => ({
  installed: "1",
  latest: "1",
  managed: true,
  updateAvailable: false,
  error: null,
  ...over,
});
const info = (over: Partial<UpdateInfo> = {}): UpdateInfo => ({ ytdlp: c(), ffmpeg: c(), deno: c(), checkedAt: 0, ...over });

describe("update check summary", () => {
  it("says everything is up to date", () => {
    expect(updateSummary(info())).toEqual({ kind: "success", message: "Everything is up to date." });
    expect(updateSummary(info({ deno: c({ installed: null }) })).message).toBe("Everything installed is up to date (Deno isn't installed).");
    const none = c({ installed: null });
    expect(updateSummary(info({ ytdlp: none, ffmpeg: none, deno: none }))).toEqual({
      kind: "info",
      message: "Nothing to update: yt-dlp, FFmpeg and Deno aren't installed yet.",
    });
  });

  it("names what can be updated", () => {
    const r = updateSummary(info({ ytdlp: c({ updateAvailable: true }), deno: c({ updateAvailable: true }) }));
    expect(r).toEqual({ kind: "info", message: "Update available for yt-dlp and Deno. Use the Update button next to it." });
  });

  it("reports a failed check", () => {
    expect(updateSummary(info({ ffmpeg: c({ latest: null, error: "offline" }) }))).toEqual({
      kind: "error",
      message: "Couldn't check FFmpeg: offline",
    });
  });
});
