/**
 * Local mirror of the 0.9.6 `/api/intelligence` contract
 * (`docs/INTELLIGENCE_CONTRACT.md`) plus the company-events response shape.
 *
 * These types live in the Order Flow feature folder because `src/types.ts` is
 * outside this workstream's ownership. They describe what the API returns;
 * values that the free feed cannot supply stay null / "Unknown" and are listed
 * in `unavailable`. Nothing here is mocked.
 */
import type { DataStateSummary, Provenance } from "../types";

export interface IntelligenceBasis {
  /** e.g. "stored EOD candles" */
  price: string;
  /** e.g. "EOD pressure proxy; no live order book/depth" */
  orderFlow: string;
  fundamentals: string;
  floorsheet: string;
  liveDepth: "unavailable";
}

export interface IntelligenceSignalItem {
  tone: "good" | "warn" | "bad" | "info";
  label: string;
  value: string;
  detail?: string;
}

export interface IntelligenceEarlyWarning {
  level: "info" | "warn" | "risk";
  title: string;
  detail: string;
  symbols: string[];
}

export interface IntelligenceSectorRotationItem {
  name: string;
  count: number;
  avgChange: number | null;
  strength: number;
  quadrant: "leading" | "improving" | "weakening" | "lagging" | "unknown";
}

export interface IntelligencePriceVolume {
  scenario: "up-up" | "up-down" | "down-up" | "down-down" | "flat";
  label: string;
  conclusion: string;
}

export interface IntelligenceStockSummary {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  /** Trade Quality Score, 0-100. */
  score: number;
  status: "Strong" | "Watch" | "Risk" | "Avoid";
  verdict:
    | "BUY WATCH"
    | "ACCUMULATION WATCH"
    | "NEUTRAL"
    | "DISTRIBUTION WATCH"
    | "SELL WATCH"
    | "AVOID";
  side: "buy" | "sell" | "neutral";
  strategy: string | null;
  horizon: "3–10 day swing";
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  rsi: number | null;
  volumeRatio: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  accumulation: "Strong" | "Moderate" | "Weak";
  distribution: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null;
  /** 0-100, higher = riskier. */
  riskScore: number | null;
  reasons: string[];
}

export interface IntelligenceWatchlist {
  id: string;
  title: string;
  description: string;
  symbols: string[];
}

export type IntelligenceAlertCategory =
  | "signal"
  | "trade"
  | "corporate"
  | "fundamental"
  | "risk"
  | "psychology"
  | "order-flow";

export interface IntelligenceAlertItem {
  id: string;
  category: IntelligenceAlertCategory;
  type: string;
  symbol: string | null;
  title: string;
  detail: string;
  date: string | null;
  tone: "good" | "warn" | "bad" | "info";
}

export interface IntelligenceLearningStrategy {
  id: string;
  label: string;
  sample: number;
  winRate: number | null;
  avgReturn: number | null;
  note: string;
}

export interface IntelligenceUnavailableItem {
  feature: string;
  reason: string;
}

export interface IntelligenceOverviewResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: IntelligenceBasis;
  counts: { scanned: number; strong: number; watch: number; risk: number; avoid: number };
  market: {
    index: { symbol: "NEPSE"; value: number | null; changePercent: number | null };
    breadth: { advancing: number; declining: number; unchanged: number; ratio: number | null };
    /** 0-100 EOD proxy. */
    buyPressure: number | null;
    /** 0-100 EOD proxy. */
    sellPressure: number | null;
    /** -100..100 = buy − sell proxy. */
    orderImbalance: number | null;
    smartMoney: "Active" | "Mixed" | "Quiet" | "Unknown";
    psychology: {
      state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown";
      score: number | null;
      label: string;
    };
    earlyWarning: IntelligenceEarlyWarning[];
    sectorRotation: IntelligenceSectorRotationItem[];
    signals: IntelligenceSignalItem[];
    priceVolume: IntelligencePriceVolume | null;
  };
  topStocks: IntelligenceStockSummary[];
  watchlists: IntelligenceWatchlist[];
  alerts: IntelligenceAlertItem[];
  learning: {
    strategies: IntelligenceLearningStrategy[];
    notes: string[];
  };
  unavailable: IntelligenceUnavailableItem[];
}

export type IntelligenceRiskKey =
  | "fundamental"
  | "debt-financial"
  | "technical"
  | "smart-money"
  | "market"
  | "promoter-insider"
  | "news-regulatory"
  | "volatility-crash"
  | "liquidity-supply"
  | "valuation";

export interface IntelligenceRiskCategory {
  key: IntelligenceRiskKey;
  label: string;
  level: "Low" | "Medium" | "High" | "Unknown";
  /** 0-100, higher = riskier; null when no stored input. */
  score: number | null;
  note: string;
}

export interface IntelligenceChecklistItem {
  key: string;
  label: string;
  result: "yes" | "no" | "unknown";
  note: string;
}

export interface IntelligenceSectorCompare {
  sector: string;
  sectorAvgChange: number | null;
  stockChange: number | null;
  rankInSector: number | null;
  sectorCount: number;
  relStrength: number | null;
}

export interface IntelligenceStockDetail extends IntelligenceStockSummary {
  /** 0-100 EOD proxy. */
  buyPressure: number | null;
  /** 0-100 EOD proxy. */
  sellPressure: number | null;
  /** -100..100 = buy − sell proxy. */
  orderImbalance: number | null;
  volumeVsAverage: number | null;
  largeTrade: "High" | "Normal" | "Unknown";
  fundamental: {
    score: number | null;
    rating: "Strong" | "Average" | "Weak" | "Unknown";
    pe: number | null;
    pb: number | null;
    roe: number | null;
    roa: number | null;
    eps: number | null;
    latestPeriod: string | null;
    notes: string[];
  };
  risk: {
    score: number | null;
    level: "Low" | "Medium" | "High" | "Unknown";
    categories: IntelligenceRiskCategory[];
  };
  checklist: IntelligenceChecklistItem[];
  conclusion: string[];
  invalidation: string | null;
  valuation: { label: "Cheap" | "Fair" | "Expensive" | "Unknown"; note: string };
  priceVolume: IntelligencePriceVolume | null;
  sectorCompare: IntelligenceSectorCompare;
  targetsBasis: string[];
  holdingPeriod: "3–10 days";
  alerts: IntelligenceAlertItem[];
  unavailable: IntelligenceUnavailableItem[];
}

/* ------------------------------------------------------------------ */
/* Existing stored-data endpoints used by the scanner tabs             */
/* ------------------------------------------------------------------ */

/**
 * `GET /api/corporate-actions/all` returns the stored ledger rows. The API's
 * `CorporateAction` type is a subset; enrichment fields such as
 * `bookClosureDate` / `fiscalYear` may be present on stored rows and are kept
 * optional here rather than assumed.
 */
export interface CorporateActionRecord {
  symbol: string;
  type: string;
  ratio?: string;
  value?: number;
  currency?: string;
  announcedAt?: string;
  exDate?: string;
  recordDate?: string;
  sourceUrl?: string;
  notes?: string;
  fiscalYear?: string;
  bookClosureDate?: string;
  dividendPerShare?: number;
  dateBasis?: string;
}

export interface CorporateActionsAllResponse {
  providerId: string;
  actions: CorporateActionRecord[];
  provenance: Provenance | null;
  dataState: DataStateSummary;
}

/** One row of `GET /api/company-events` (from `company-events.csv`). */
export interface CompanyEventRow {
  symbol: string;
  type: string;
  date: string | null;
  fiscalYear: string | null;
  title: string;
  detail: string | null;
  url: string | null;
  source: string | null;
  classification: string;
  fetchedAt: string | null;
}

export interface CompanyEventsResponse {
  providerId: string;
  symbol: string | null;
  types: string[];
  events: CompanyEventRow[];
  total?: number;
  source: { file: string; modifiedAt: string } | null;
  unavailableReason?: string | null;
  dataState: DataStateSummary;
}
