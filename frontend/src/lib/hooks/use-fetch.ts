"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../api";

interface State<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

export function useFetch<T>(
  path: string | null,
  opts: { query?: Record<string, string | number | undefined | null> } = {},
): State<T> & { refetch: () => Promise<void> } {
  const [state, setState] = useState<State<T>>({
    data: null,
    loading: !!path,
    error: null,
  });
  const queryKey = JSON.stringify(opts.query ?? {});
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async () => {
    if (!path) return;
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await api<T>(path, { query: opts.query });
      if (mounted.current) setState({ data, loading: false, error: null });
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : (e as Error).message;
      if (mounted.current) setState({ data: null, loading: false, error: msg });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, queryKey]);

  useEffect(() => {
    void run();
  }, [run]);

  return { ...state, refetch: run };
}
