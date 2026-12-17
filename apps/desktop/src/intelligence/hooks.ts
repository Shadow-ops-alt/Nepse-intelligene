import { useApi, type ApiState } from "../hooks";
import type {
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
} from "./types";

/** GET /api/intelligence — cached snapshot for the overview and its tabs. */
export function useIntelligenceOverview(): ApiState<IntelligenceOverviewResponse> {
  return useApi<IntelligenceOverviewResponse>("/api/intelligence");
}

export function stockDetailPath(symbol: string | null | undefined): string | null {
  const clean = (symbol ?? "").trim().toUpperCase();
  if (!clean) return null;
  return `/api/intelligence/stock?symbol=${encodeURIComponent(clean)}`;
}

/**
 * GET /api/intelligence/stock?symbol=… . Guards against showing the previous
 * symbol's detail while the next request is still in flight (useApi keeps the
 * last successful payload until the new request settles).
 */
export function useIntelligenceStockDetail(
  symbol: string | null | undefined,
): {
  state: ApiState<IntelligenceStockDetail>;
  detail: IntelligenceStockDetail | null;
} {
  const clean = (symbol ?? "").trim().toUpperCase();
  const state = useApi<IntelligenceStockDetail>(stockDetailPath(clean));
  const detail =
    clean && state.data && state.data.symbol.toUpperCase() === clean
      ? state.data
      : null;
  return { state, detail };
}
