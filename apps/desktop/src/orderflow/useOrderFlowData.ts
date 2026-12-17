import { useMemo } from "react";
import { useApi, type ApiState } from "../hooks";
import type {
  BrokerFlowsResponse,
  CompaniesResponse,
  FloorsheetResponse,
  IposResponse,
  MutualFundsResponse,
} from "../types";
import type {
  CompanyEventsResponse,
  CorporateActionsAllResponse,
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
} from "./types";
import {
  computeSymbolFloorsheet,
  summarizeBrokerFlows,
  type BrokerFlowsSummary,
  type SymbolFloorsheetSummary,
} from "../orderflow-intelligence";

export interface OrderFlowData {
  overview: ApiState<IntelligenceOverviewResponse>;
  companies: ApiState<CompaniesResponse>;
  stock: ApiState<IntelligenceStockDetail>;
  /** Stock detail only when it matches the currently selected symbol. */
  stockData: IntelligenceStockDetail | null;
  floorsheet: ApiState<FloorsheetResponse>;
  symbolFloorsheet: SymbolFloorsheetSummary | null;
  brokerFlows: ApiState<BrokerFlowsResponse>;
  brokerFlowsSummary: BrokerFlowsSummary | null;
}

/**
 * Data hooks for the Order Flow page.
 *
 * - `/api/intelligence` and `/api/intelligence/stock` follow the 0.9.6
 *   contract; a 404 is surfaced by the panels as an honest unavailable state.
 * - The stored floorsheet day and broker-flows totals load only once a symbol
 *   is selected, and only feed displayed stored data (never a live feed).
 */
export function useOrderFlowData(symbol: string): OrderFlowData {
  const normalized = symbol.trim().toUpperCase();
  const overview = useApi<IntelligenceOverviewResponse>("/api/intelligence");
  const companies = useApi<CompaniesResponse>("/api/companies");
  const stock = useApi<IntelligenceStockDetail>(
    normalized
      ? `/api/intelligence/stock?symbol=${encodeURIComponent(normalized)}`
      : null,
  );
  const stockData = useMemo(() => {
    const data = stock.data;
    if (!data || !normalized) return null;
    return String(data.symbol ?? "").toUpperCase() === normalized ? data : null;
  }, [stock.data, normalized]);

  const floorsheet = useApi<FloorsheetResponse>(
    normalized ? "/api/floorsheet" : null,
  );
  const symbolFloorsheet = useMemo(
    () => computeSymbolFloorsheet(floorsheet.data, normalized),
    [floorsheet.data, normalized],
  );
  const floorsheetDate = floorsheet.data?.date ?? null;
  const brokerFlows = useApi<BrokerFlowsResponse>(
    normalized
      ? floorsheetDate
        ? `/api/broker-flows?date=${encodeURIComponent(floorsheetDate)}`
        : "/api/broker-flows"
      : null,
  );
  const brokerFlowsSummary = useMemo(
    () => summarizeBrokerFlows(brokerFlows.data),
    [brokerFlows.data],
  );

  return {
    overview,
    companies,
    stock,
    stockData,
    floorsheet,
    symbolFloorsheet,
    brokerFlows,
    brokerFlowsSummary,
  };
}

export interface CorporateData {
  actions: ApiState<CorporateActionsAllResponse>;
  ipos: ApiState<IposResponse>;
  events: ApiState<CompanyEventsResponse>;
}

/** Lazy-load the existing stored corporate-action / IPO / event endpoints. */
export function useCorporateData(enabled: boolean): CorporateData {
  const actions = useApi<CorporateActionsAllResponse>(
    enabled ? "/api/corporate-actions/all" : null,
  );
  const ipos = useApi<IposResponse>(enabled ? "/api/ipos" : null);
  const events = useApi<CompanyEventsResponse>(
    enabled ? "/api/company-events?limit=5000" : null,
  );
  return { actions, ipos, events };
}

/** Lazy-load the stored mutual-fund NAV snapshot. */
export function useMutualFunds(enabled: boolean): ApiState<MutualFundsResponse> {
  return useApi<MutualFundsResponse>(enabled ? "/api/mutual-funds" : null);
}
