import { describe, expect, it } from "vitest";
import { taskbarState } from "./taskbar";
import type { Job, JobStatus } from "./types";

const job = (id: string, status: JobStatus, percent: number | null = null) =>
  ({ id, status, progress: { percent, downloadedBytes: null, totalBytes: null, speed: null, eta: null } }) as Job;
const none = new Set<string>();

describe("taskbar progress", () => {
  it("is hidden when nothing is going on", () => {
    expect(taskbarState([], none)).toEqual({ status: "none", progress: 0 });
    expect(taskbarState([job("a", "completed", 100)], none).status).toBe("none");
  });

  it("averages everything not finished", () => {
    expect(taskbarState([job("a", "downloading", 50), job("b", "queued"), job("c", "completed", 100)], none)).toEqual({
      status: "normal",
      progress: 25,
    });
  });

  it("shows activity before there is a percentage", () => {
    expect(taskbarState([job("a", "starting")], none).status).toBe("indeterminate");
  });

  it("is yellow when everything left is paused", () => {
    expect(taskbarState([job("a", "paused", 40)], none)).toEqual({ status: "paused", progress: 40 });
  });

  it("turns red on an unseen failure, also after the rest finished", () => {
    expect(taskbarState([job("a", "downloading", 60), job("f", "failed")], none)).toEqual({ status: "error", progress: 60 });
    expect(taskbarState([job("a", "completed", 100), job("f", "failed")], none)).toEqual({ status: "error", progress: 100 });
    // Seen (window was focused): back to normal / hidden.
    const seen = new Set(["f"]);
    expect(taskbarState([job("a", "downloading", 60), job("f", "failed")], seen).status).toBe("normal");
    expect(taskbarState([job("f", "failed")], seen).status).toBe("none");
  });
});
