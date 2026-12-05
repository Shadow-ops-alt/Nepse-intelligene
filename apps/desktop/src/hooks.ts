import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "./api";
import type { RefreshStatus } from "./types";

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useApi<T>(path: string | null): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    if (!path) {
      setData(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    api<T>(path, { signal: controller.signal })
      .then((result) => {
        if (!cancelled) setData(result);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        // An aborted request is expected when the path changes or the page
        // unmounts; it is not a data error.
        if (
          (cause instanceof DOMException ||
            cause instanceof Error) &&
          cause.name === "AbortError"
        ) {
          return;
        }
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [path, nonce]);

  return { data, error, loading, reload };
}

export interface RefreshStatusState extends ApiState<RefreshStatus> {
  /** Local time of the last successful status read. */
  updatedAt: number | null;
}

/**
 * Refresh status is polled faster while an import is running and slowly when
 * idle. A failed poll retries with a short backoff instead of leaving the Data
 * page stuck on a stale error for a minute, and polling pauses while the
 * window is hidden. The last good status is always kept.
 */
export function useRefreshStatus(enabled = true): RefreshStatusState {
  const [data, setData] = useState<RefreshStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [nonce, setNonce] = useState(0);
  const hasData = useRef(false);
  const reload = useCallback(() => setNonce((value) => value + 1), []);

  useEffect(() => {
    hasData.current = data !== null;
  }, [data]);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;
    let inFlight = false;
    let failures = 0;

    const schedule = (delayMs: number): void => {
      if (cancelled) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void tick();
      }, delayMs);
    };

    const tick = async (): Promise<void> => {
      if (cancelled || inFlight) return;
      if (typeof document !== "undefined" && document.hidden) {
        schedule(15_000);
        return;
      }
      inFlight = true;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10_000);
      try {
        const result = await api<RefreshStatus>("/api/refresh/status", {
          signal: controller.signal,
        });
        if (cancelled) return;
        failures = 0;
        hasData.current = true;
        setData(result);
        setError(null);
        setUpdatedAt(Date.now());
        schedule(result.running ? 2_000 : 30_000);
      } catch (cause) {
        if (cancelled) return;
        const timedOut =
          cause instanceof Error && cause.name === "AbortError";
        setError(
          timedOut
            ? "The status request timed out. The local API may be busy."
            : cause instanceof Error
              ? cause.message
              : String(cause),
        );
        failures += 1;
        // 2s, 4s, 8s, 16s, then every 30s. The API may be restarting.
        const delay = Math.min(
          30_000,
          2_000 * 2 ** Math.min(failures - 1, 4),
        );
        schedule(delay);
      } finally {
        window.clearTimeout(timeout);
        inFlight = false;
        if (!cancelled) setLoading(false);
      }
    };

    setLoading(!hasData.current);
    void tick();

    const onVisibility = (): void => {
      if (typeof document !== "undefined" && !document.hidden) {
        window.clearTimeout(timer);
        void tick();
      }
    };
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [enabled, nonce]);

  return { data, error, loading, reload, updatedAt };
}

/** A shared clock for relative timestamps and live elapsed-time labels. */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}
