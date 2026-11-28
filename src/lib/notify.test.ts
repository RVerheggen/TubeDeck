import { describe, expect, it } from "vitest";
import { finishedBatch, notificationText } from "./notify";
import type { Job, JobStatus } from "./types";

const job = (id: string, status: JobStatus) => ({ id, status }) as Job;

describe("done notification", () => {
  it("reports once when the last active download finishes", () => {
    const t = new Set<string>();
    expect(finishedBatch(t, [job("a", "downloading"), job("b", "queued")])).toBeNull();
    expect(finishedBatch(t, [job("a", "completed"), job("b", "downloading")])).toBeNull();
    expect(finishedBatch(t, [job("a", "completed"), job("b", "failed")])).toEqual({ completed: 1, failed: 1 });
    // Already reported: nothing more until a new batch starts.
    expect(finishedBatch(t, [job("a", "completed"), job("b", "failed")])).toBeNull();
  });

  it("ignores finished jobs from before, canceled jobs and paused batches", () => {
    const t = new Set<string>();
    expect(finishedBatch(t, [job("old", "completed")])).toBeNull();
    finishedBatch(t, [job("old", "completed"), job("x", "downloading")]);
    expect(finishedBatch(t, [job("old", "completed"), job("x", "canceled")])).toBeNull();

    finishedBatch(t, [job("p", "downloading"), job("q", "downloading")]);
    expect(finishedBatch(t, [job("p", "completed"), job("q", "paused")])).toBeNull();
    finishedBatch(t, [job("p", "completed"), job("q", "downloading")]);
    expect(finishedBatch(t, [job("p", "completed"), job("q", "completed")])).toEqual({ completed: 2, failed: 0 });
  });

  it("words the message", () => {
    expect(notificationText({ completed: 1, failed: 0 })).toEqual({ title: "Downloads finished", body: "1 download completed." });
    expect(notificationText({ completed: 3, failed: 0 }).body).toBe("3 downloads completed.");
    expect(notificationText({ completed: 2, failed: 1 }).title).toBe("Downloads finished with errors");
    expect(notificationText({ completed: 0, failed: 2 }).title).toBe("Downloads failed");
  });
});
