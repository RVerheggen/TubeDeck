// "Downloads finished" Windows notification when the queue runs empty.

import { useEffect, useRef } from "react";
import { inDesktop } from "./api";
import type { Job } from "./types";

const ACTIVE = ["queued", "starting", "downloading", "processing"];

export interface BatchResult {
  completed: number;
  failed: number;
}

/**
 * Follow a "batch": every job seen active since the queue was last idle (`tracked` is
 * updated in place). Returns the outcome once nothing is active any more, or null while
 * work continues. A batch with paused jobs isn't finished; canceled and removed jobs
 * don't count.
 */
export function finishedBatch(tracked: Set<string>, jobs: Job[]): BatchResult | null {
  for (const j of jobs) if (ACTIVE.includes(j.status)) tracked.add(j.id);
  if (tracked.size === 0 || jobs.some((j) => ACTIVE.includes(j.status))) return null;
  const mine = jobs.filter((j) => tracked.has(j.id));
  if (mine.some((j) => j.status === "paused")) return null;
  tracked.clear();
  const completed = mine.filter((j) => j.status === "completed").length;
  const failed = mine.filter((j) => j.status === "failed").length;
  return completed + failed > 0 ? { completed, failed } : null;
}

export function notificationText(r: BatchResult): { title: string; body: string } {
  const n = (count: number, word: string) => `${count} ${word}`;
  if (r.failed === 0) {
    return { title: "Downloads finished", body: r.completed === 1 ? "1 download completed." : `${n(r.completed, "downloads")} completed.` };
  }
  return {
    title: r.completed === 0 ? "Downloads failed" : "Downloads finished with errors",
    body: `${r.completed} completed, ${r.failed} failed. Open TubeDeck for details.`,
  };
}

/** Send the notification when a batch finishes while TubeDeck isn't the active window. */
export function useDoneNotification(jobs: Job[], enabled: boolean) {
  const tracked = useRef(new Set<string>());
  useEffect(() => {
    const result = finishedBatch(tracked.current, jobs);
    if (!result || !enabled || !inDesktop || document.hasFocus()) return;
    void (async () => {
      const { isPermissionGranted, requestPermission, sendNotification } = await import("@tauri-apps/plugin-notification");
      let granted = await isPermissionGranted();
      if (!granted) granted = (await requestPermission()) === "granted";
      if (granted) sendNotification(notificationText(result));
    })().catch(() => undefined);
  }, [jobs, enabled]);
}
