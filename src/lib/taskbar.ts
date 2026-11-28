// Overall download progress on TubeDeck's Windows taskbar button.

import { useEffect, useRef } from "react";
import { inDesktop } from "./api";
import type { Job } from "./types";

export type TaskbarStatus = "none" | "normal" | "indeterminate" | "paused" | "error";
export interface TaskbarState {
  status: TaskbarStatus;
  /** 0–100 */
  progress: number;
}

const UNFINISHED = ["queued", "starting", "downloading", "processing", "paused"];

/**
 * - Downloads in the queue: average progress of everything not finished (green, or yellow
 *   when all of them are paused).
 * - A failure the user hasn't seen yet (window not focused since) turns it red, also after
 *   the rest finished, until TubeDeck is brought to the front.
 * - Nothing to do: hidden.
 */
export function taskbarState(jobs: Job[], seenFailures: ReadonlySet<string>): TaskbarState {
  const open = jobs.filter((j) => UNFINISHED.includes(j.status));
  const unseenFailure = jobs.some((j) => j.status === "failed" && !seenFailures.has(j.id));
  if (open.length === 0) return unseenFailure ? { status: "error", progress: 100 } : { status: "none", progress: 0 };

  const progress = Math.round(open.reduce((sum, j) => sum + (j.progress.percent ?? 0), 0) / open.length);
  if (unseenFailure) return { status: "error", progress: Math.max(progress, 1) };
  if (open.every((j) => j.status === "paused")) return { status: "paused", progress: Math.max(progress, 1) };
  // Nothing measurable yet (just started, or only queued): show activity.
  if (progress === 0) return { status: "indeterminate", progress: 0 };
  return { status: "normal", progress };
}

/** Keep the taskbar button in sync with the queue (desktop app only). */
export function useTaskbarProgress(jobs: Job[]) {
  const seen = useRef(new Set<string>());
  const last = useRef("");
  const jobsRef = useRef(jobs);
  jobsRef.current = jobs;

  const apply = async (state: TaskbarState) => {
    const key = `${state.status}:${state.progress}`;
    if (!inDesktop || key === last.current) return;
    last.current = key;
    const { getCurrentWindow } = await import("@tauri-apps/api/window");
    // The API's enum values are these same lowercase strings.
    await getCurrentWindow()
      .setProgressBar({ status: state.status as never, progress: state.progress })
      .catch(() => undefined);
  };

  useEffect(() => {
    void apply(taskbarState(jobs, seen.current));
  }, [jobs]);

  // Bringing TubeDeck to the front counts as having seen the failures.
  useEffect(() => {
    const onFocus = () => {
      for (const j of jobsRef.current) if (j.status === "failed") seen.current.add(j.id);
      void apply(taskbarState(jobsRef.current, seen.current));
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, []);
}
