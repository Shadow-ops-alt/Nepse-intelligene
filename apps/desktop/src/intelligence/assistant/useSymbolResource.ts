import { useCallback, useEffect, useState } from "react";
import { api } from "../../api";
import type { ResourceView } from "./types";

interface SymbolState<T> {
  key: string;
  data: T | null;
  error: string | null;
  loading: boolean;
}

/**
 * Fetch a symbol-scoped resource and only ever return data for the symbol
 * currently requested. Switching symbols immediately reports loading instead
 * of showing the previous company's data while the next request is in flight.
 */
export function useSymbolResource<T extends { symbol: string }>(
  path: string | null,
  symbol: string | null,
): ResourceView<T> & { reload: () => void } {
  const cleanSymbol = (symbol ?? "").trim().toUpperCase();
  const key = path && cleanSymbol ? `${path}\u0001${cleanSymbol}` : "";
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<SymbolState<T>>({
    key: "",
    data: null,
    error: null,
    loading: false,
  });

  useEffect(() => {
    if (!path || !cleanSymbol) {
      setState({ key: "", data: null, error: null, loading: false });
      return;
    }
    let cancelled = false;
    const controller = new AbortController();
    setState({ key, data: null, error: null, loading: true });

    api<T>(path, { signal: controller.signal })
      .then((response) => {
        if (cancelled) return;
        const responseSymbol = (response?.symbol ?? "").trim().toUpperCase();
        if (responseSymbol !== cleanSymbol) {
          setState({
            key,
            data: null,
            error: `Response symbol "${response?.symbol ?? "Unknown"}" does not match requested ${cleanSymbol}.`,
            loading: false,
          });
          return;
        }
        setState({ key, data: response, error: null, loading: false });
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (
          (cause instanceof DOMException || cause instanceof Error) &&
          cause.name === "AbortError"
        ) {
          return;
        }
        setState({
          key,
          data: null,
          error: cause instanceof Error ? cause.message : String(cause),
          loading: false,
        });
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [key, nonce, path, cleanSymbol]);

  const reload = useCallback(() => {
    setState({ key, data: null, error: null, loading: true });
    setNonce((value) => value + 1);
  }, [key]);

  if (!path || !cleanSymbol) {
    return { data: null, loading: false, error: null, reload };
  }
  if (state.key !== key) {
    return { data: null, loading: true, error: null, reload };
  }
  return { data: state.data, loading: state.loading, error: state.error, reload };
}
