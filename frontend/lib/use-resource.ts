"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface Resource<T> {
  data: T | undefined;
  error: string | null;
  loading: boolean; // first load only
  refreshing: boolean; // any in-flight request
  refresh: () => Promise<void>;
}

/**
 * Fetch on mount, refetch on demand, and optionally poll while the tab is
 * visible. Keeps the last good data on error so the table doesn't blank out.
 */
export function useResource<T>(fetcher: () => Promise<T>, opts: { pollMs?: number } = {}): Resource<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const fetcherRef = useRef(fetcher);
  useEffect(() => {
    fetcherRef.current = fetcher;
  });

  // State is only set after the await, so this is safe to call from effects.
  const load = useCallback(async () => {
    try {
      const result = await fetcherRef.current();
      setData(result);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setRefreshing(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!opts.pollMs) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, opts.pollMs);
    return () => clearInterval(id);
  }, [opts.pollMs, refresh]);

  return { data, error, loading: data === undefined && refreshing, refreshing, refresh };
}
