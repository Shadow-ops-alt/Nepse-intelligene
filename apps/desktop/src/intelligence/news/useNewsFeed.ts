import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api";
import type { NewsIntelligenceItem, NewsIntelligenceResponse } from "./types";

export const NEWS_PAGE_SIZE = 50;

export interface NewsFilters {
  category: string | null;
  q: string;
  symbol: string;
  from: string;
  to: string;
}

/** Stable content key so filters only trigger a request when they change. */
export function newsFilterKey(filters: NewsFilters): string {
  return [
    filters.category ?? "",
    filters.q.trim(),
    filters.symbol.trim().toUpperCase(),
    filters.from,
    filters.to,
  ].join("\u0001");
}

export function validateDateRange(from: string, to: string): string | null {
  if (from && to && from > to) {
    return "The “from” date is after the “to” date. Adjust the dates to query stored items.";
  }
  return null;
}

export function buildNewsPath(filters: NewsFilters, offset: number): string {
  const params = new URLSearchParams();
  if (filters.category?.trim()) params.set("category", filters.category.trim());
  const q = filters.q.trim();
  if (q) params.set("q", q);
  const symbol = filters.symbol.trim().toUpperCase();
  if (symbol) params.set("symbol", symbol);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  params.set("limit", String(NEWS_PAGE_SIZE));
  params.set("offset", String(Math.max(0, offset)));
  return `/api/intelligence/news?${params.toString()}`;
}

interface FeedState {
  key: string;
  data: NewsIntelligenceResponse | null;
  items: NewsIntelligenceItem[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  error: string | null;
  loadMoreError: string | null;
  rangeError: string | null;
}

const EMPTY_STATE: FeedState = {
  key: "",
  data: null,
  items: [],
  total: 0,
  loading: true,
  loadingMore: false,
  error: null,
  loadMoreError: null,
  rangeError: null,
};

export interface NewsFeed extends Omit<FeedState, "key"> {
  /** Re-run the current query starting at offset 0. */
  reload: () => void;
  retry: () => void;
  loadMore: () => void;
  retryLoadMore: () => void;
}

function errorText(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  return String(cause);
}

function isAbort(cause: unknown): boolean {
  return (
    (cause instanceof DOMException || cause instanceof Error) &&
    cause.name === "AbortError"
  );
}

/**
 * Paginated reader for `GET /api/intelligence/news`.
 * - Keeps previously loaded items and appends the next page on load more.
 * - Clears items immediately when filters change so stale rows are never
 *   presented as matching the new query.
 * - 404/errors are surfaced verbatim; nothing is mocked or invented.
 */
export function useNewsFeed(filters: NewsFilters): NewsFeed {
  const key = useMemo(() => newsFilterKey(filters), [filters]);
  const rangeError = validateDateRange(filters.from, filters.to);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<FeedState>(EMPTY_STATE);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    const seq = ++seqRef.current;
    const currentFilters = filtersRef.current;
    const currentRangeError = validateDateRange(
      currentFilters.from,
      currentFilters.to,
    );

    if (currentRangeError) {
      setState({
        key,
        data: null,
        items: [],
        total: 0,
        loading: false,
        loadingMore: false,
        error: null,
        loadMoreError: null,
        rangeError: currentRangeError,
      });
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setState((previous) => ({
      key,
      // Keep the last category coverage visible while the new page loads so
      // the layout does not jump; items are cleared and never shown stale.
      data: previous.data,
      items: [],
      total: 0,
      loading: true,
      loadingMore: false,
      error: null,
      loadMoreError: null,
      rangeError: null,
    }));

    api<NewsIntelligenceResponse>(buildNewsPath(currentFilters, 0), {
      signal: controller.signal,
    })
      .then((response) => {
        if (seq !== seqRef.current) return;
        const items = Array.isArray(response.items) ? response.items : [];
        setState({
          key,
          data: { ...response, items },
          items,
          total:
            typeof response.total === "number" ? response.total : items.length,
          loading: false,
          loadingMore: false,
          error: null,
          loadMoreError: null,
          rangeError: null,
        });
      })
      .catch((cause: unknown) => {
        if (seq !== seqRef.current) return;
        if (isAbort(cause)) return;
        setState({
          key,
          data: null,
          items: [],
          total: 0,
          loading: false,
          loadingMore: false,
          error: errorText(cause),
          loadMoreError: null,
          rangeError: null,
        });
      });

    return () => {
      controller.abort();
      // Invalidate any load-more request started while this query was active
      // (for example when filters change or the panel unmounts).
      seqRef.current += 1;
      if (abortRef.current && abortRef.current !== controller) {
        abortRef.current.abort();
      }
    };
  }, [key, nonce]);

  const reload = useCallback(() => {
    setState((previous) => ({
      ...previous,
      loading: true,
      loadMoreError: null,
      error: null,
    }));
    setNonce((value) => value + 1);
  }, []);

  const loadMore = useCallback(() => {
    if (
      state.loading ||
      state.loadingMore ||
      state.error ||
      rangeError ||
      !state.data
    ) {
      return;
    }
    if (state.items.length >= state.total) return;

    const seq = seqRef.current;
    const offset = state.items.length;
    const currentFilters = filtersRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    setState((previous) => ({
      ...previous,
      loadingMore: true,
      loadMoreError: null,
    }));

    api<NewsIntelligenceResponse>(buildNewsPath(currentFilters, offset), {
      signal: controller.signal,
    })
      .then((response) => {
        if (seq !== seqRef.current) return;
        setState((previous) => {
          const seen = new Set(previous.items.map((item) => item.id));
          const incoming = (Array.isArray(response.items)
            ? response.items
            : []
          ).filter((item) => !seen.has(item.id));
          const merged = [...previous.items, ...incoming];
          return {
            ...previous,
            data: { ...response, items: merged },
            items: merged,
            total:
              typeof response.total === "number"
                ? response.total
                : previous.total,
            loadingMore: false,
            loadMoreError: null,
          };
        });
      })
      .catch((cause: unknown) => {
        if (seq !== seqRef.current) return;
        if (isAbort(cause)) return;
        setState((previous) => ({
          ...previous,
          loadingMore: false,
          loadMoreError: errorText(cause),
        }));
      });
  }, [
    state.loading,
    state.loadingMore,
    state.error,
    state.data,
    state.items.length,
    state.total,
    rangeError,
  ]);

  // Before the effect for a new filter key runs, present as loading with no
  // stale rows (the old category coverage may still be shown briefly).
  const stale = state.key !== key;
  if (stale && !rangeError) {
    return {
      data: state.data,
      items: [],
      total: 0,
      loading: true,
      loadingMore: false,
      error: null,
      loadMoreError: null,
      rangeError: null,
      reload,
      retry: reload,
      loadMore,
      retryLoadMore: loadMore,
    };
  }

  return {
    data: rangeError ? null : state.data,
    items: rangeError ? [] : state.items,
    total: rangeError ? 0 : state.total,
    loading: rangeError ? false : state.loading,
    loadingMore: state.loadingMore,
    error: rangeError ? null : state.error,
    loadMoreError: state.loadMoreError,
    rangeError: rangeError ?? state.rangeError,
    reload,
    retry: reload,
    loadMore,
    retryLoadMore: loadMore,
  };
}
