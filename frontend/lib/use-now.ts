"use client";

import { useSyncExternalStore } from "react";

/**
 * Current time, rounded down to `stepMs`, re-rendering every step. Returns 0
 * on the server / during prerender so render stays pure and hydration-safe.
 */
export function useNow(stepMs = 30000): number {
  return useSyncExternalStore(
    (cb) => {
      const id = setInterval(cb, stepMs);
      return () => clearInterval(id);
    },
    () => Math.floor(Date.now() / stepMs) * stepMs,
    () => 0,
  );
}
