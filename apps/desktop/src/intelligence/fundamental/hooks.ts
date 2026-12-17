import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../api";
import { normalizeSymbol } from "./format";
import type {
  FundamentalDetailResponse,
  FundamentalOverviewResponse,
} from "./types";

export const FUNDAMENTALS_ENDPOINT = "/api/intelligence/fundamentals";
export const FUNDAMENTAL_DETAIL_ENDPOINT = "/api/intelligence/fundamental";

export function fundamentalDetailPath(
  symbol: string | null | undefined,
): string | null {
  const clean = normalizeSymbol(symbol);
  if (!clean) return null;
  return `${FUNDAMENTAL_DETAIL_ENDPOINT}?symbol=${encodeURIComponent(clean)}`;
}

export interface FundamentalQueryState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

interface Loaded<T> {
  path: string;
  data: T;
}

interface Failure {
  path: string;
  message: string;
}

/**
 * Small path-tagged GET hook so this panel can be self-contained:
 * - data/error are always tied to the path they were loaded for, so switching
 *   symbols can never flash the previous company's fundamentals;
 * - a missing endpoint (404) or network failure surfaces as an error string
 *   for the panel's honest unavailable state — never as sample data;
 * - retry keeps the last successful payload for the same path visible while
 *   reporting the refresh error.
 */
function usePathQuery<T>(
  path: string | null,
  validate?: (result: T) => boolean,
): FundamentalQueryState<T> {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  const validateRef = useRef(validate);
  useEffect(() => {
    validateRef.current = validate;
  }, [validate]);

  useEffect(() => {
    if (!path) {
      setActivePath(null);
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setActivePath(path);
    setFailure(null);

    api<T>(path, { signal: controller.signal })
      .then((result) => {
        if (cancelled) return;
        const validator = validateRef.current;
        if (validator && !validator(result)) {
          setLoaded(null);
          setFailure({
            path,
            message: `Unexpected response payload from ${path}`,
          });
          return;
        }
        setLoaded({ path, data: result });
        setFailure(null);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (
          (cause instanceof DOMException || cause instanceof Error) &&
          cause.name === "AbortError"
        ) {
          return;
        }
        setLoaded((current) =>
          current && current.path === path ? current : null,
        );
        setFailure({
          path,
          message: cause instanceof Error ? cause.message : String(cause),
        });
      })
      .finally(() => {
        if (!cancelled) {
          setActivePath((current) => (current === path ? null : current));
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [path, reloadKey]);

  const matchingData =
    path && loaded && loaded.path === path ? loaded.data : null;
  const matchingError =
    path && failure && failure.path === path ? failure.message : null;
  const loading =
    Boolean(path) && (activePath === path || (!matchingData && !matchingError));

  return { data: matchingData, error: matchingError, loading, reload };
}

/** GET /api/intelligence/fundamentals — the full Fundamental Engine snapshot. */
export function useFundamentalOverview(): FundamentalQueryState<FundamentalOverviewResponse> {
  return usePathQuery<FundamentalOverviewResponse>(FUNDAMENTALS_ENDPOINT);
}

/** GET /api/intelligence/fundamental?symbol=… — one company's detail payload. */
export function useFundamentalDetail(
  symbol: string | null | undefined,
): FundamentalQueryState<FundamentalDetailResponse> {
  const clean = normalizeSymbol(symbol);
  const path = fundamentalDetailPath(clean);
  return usePathQuery<FundamentalDetailResponse>(path, (result) => {
    if (!clean) return true;
    return (
      Boolean(result) &&
      typeof result.symbol === "string" &&
      normalizeSymbol(result.symbol) === clean
    );
  });
}
