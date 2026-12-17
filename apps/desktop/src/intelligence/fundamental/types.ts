/**
 * Local view of the AI PRO 2 Fundamental Engine contract
 * (`docs/AI_PRO_2_CONTRACT.md` §1–2). Kept inside
 * `src/intelligence/fundamental/` so shared types are not edited by this
 * workstream. Everything here is derived from stored free-source EOD data;
 * missing inputs stay null / Unknown / unavailable and are never invented.
 */

export type FundamentalRating =
  | "Excellent"
  | "Very Strong"
  | "Strong"
  | "Average"
  | "Weak"
  | "Very Weak"
  | "Unrated";

export type ValuationLabel =
  | "Undervalued"
  | "Fair"
  | "Overvalued"
  | "Unknown";

export type CoverageStatus = "computed" | "partial" | "unavailable";

export type FundamentalModuleId =
  | "statement-analyzer"
  | "profitability"
  | "growth"
  | "balance-sheet"
  | "cash-flow"
  | "dividend-bonus"
  | "valuation"
  | "sector-wise"
  | "management-governance"
  | "moat"
  | "red-flags"
  | "peer-comparison"
  | "ranking-scoring"
  | "growth-outlook"
  | "stock-finder";

export type FinderListId =
  | "fundamentally-strong"
  | "high-growth"
  | "consistent-profit"
  | "high-eps"
  | "high-roe"
  | "undervalued"
  | "dividend-potential"
  | "bonus-capacity"
  | "low-debt"
  | "strong-cash-flow"
  | "strong-management"
  | "financially-distressed"
  | "overvalued"
  | "turnaround"
  | "sector-leaders";

export type RankingSystemId =
  | "best-fundamental"
  | "best-growth"
  | "best-value"
  | "best-dividend"
  | "best-bonus-potential"
  | "best-cash-flow"
  | "best-financial-health"
  | "best-sector-leaders"
  | "turnaround"
  | "financial-warning";

export interface FundamentalFlag {
  id: string;
  label: string;
  tone: "good" | "warn" | "bad" | "info";
}

export interface FundamentalUnavailableItem {
  feature: string;
  reason: string;
}

export interface FundamentalBasis {
  ratios: string;
  statements: string;
  history: string;
  corporateActions: string;
  unavailable: FundamentalUnavailableItem[];
}

export interface FundamentalModuleInfo {
  id: FundamentalModuleId;
  title: string;
  status: CoverageStatus;
  /** Fraction (0–1) of inputs present. */
  coverage: number;
  note: string;
}

export interface FundamentalCompany {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  marketCap: number | null;
  /** 0–100; null when coverage is too low. */
  fundamentalScore: number | null;
  rating: FundamentalRating;
  /** Fraction (0–1). */
  coverage: number;
  scores: {
    profitability: number | null;
    growth: number | null;
    balanceSheet: number | null;
    valuation: number | null;
    dividendBonus: number | null;
    financialHealth: number | null;
  };
  valuation: {
    label: ValuationLabel;
    pe: number | null;
    pb: number | null;
    roe: number | null;
    eps: number | null;
    sectorPe: number | null;
    sectorPb: number | null;
    /** Indicative sector-multiple band only; null if not derivable. */
    fairValueLow: number | null;
    fairValueHigh: number | null;
    note: string;
  };
  growth: {
    /** True only when a comparable FY082-083 -> FY083-084 pair exists. */
    available: boolean;
    epsGrowthPct: number | null;
    netProfitGrowthPct: number | null;
    basis: string;
  };
  dividend: {
    percent: number | null;
    yieldPct: number | null;
  };
  bonus: {
    percent: number | null;
    /** Derived capacity, not a forecast. */
    capacity: "High" | "Medium" | "Low" | "None" | "Unknown";
    basis: string;
  };
  flags: FundamentalFlag[];
}

export interface FundamentalFinderList {
  id: FinderListId;
  title: string;
  description: string;
  status: CoverageStatus;
  /** Required when unavailable/partial. */
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalRanking {
  id: RankingSystemId;
  title: string;
  description: string;
  status: CoverageStatus;
  /** Required when unavailable/partial. */
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalSector {
  name: string;
  count: number;
  medianPe: number | null;
  medianPb: number | null;
  medianRoe: number | null;
  medianEps: number | null;
}

export interface FundamentalRatingBand {
  min: number;
  max: number;
  label: FundamentalRating;
}

export interface FundamentalOverviewResponse {
  providerId: string;
  generatedAt: string;
  basis: FundamentalBasis;
  ratingScale: FundamentalRatingBand[];
  universe: {
    activeEquities: number;
    ratioCoverage: number;
    statementCoverage: number;
    fyPairCoverage: number;
    excluded: number;
  };
  /** The 15 client modules in order, with honest status. */
  modules: FundamentalModuleInfo[];
  /** Active equities, score desc then symbol. */
  companies: FundamentalCompany[];
  /** Exactly the 15 client finder lists, in order. */
  finderLists: FundamentalFinderList[];
  /** Exactly the 10 client ranking systems, in order. */
  rankings: FundamentalRanking[];
  sectors: FundamentalSector[];
  unavailable: FundamentalUnavailableItem[];
}

export interface FundamentalModuleMetric {
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
}

export interface FundamentalModuleDetail extends FundamentalModuleInfo {
  score: number | null;
  summary: string;
  inputs: string[];
  unavailableReason: string | null;
  metrics: FundamentalModuleMetric[];
}

export interface FundamentalPeer {
  symbol: string;
  name: string;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  eps: number | null;
  fundamentalScore: number | null;
}

export interface FundamentalRedFlag {
  id: string;
  label: string;
  tone: "warn" | "bad";
  detail: string;
}

export interface FundamentalDividendHistoryRow {
  period: string;
  percent: number;
}

export interface FundamentalBonusHistoryRow {
  period: string;
  percent: number;
}

export interface FundamentalHistoryRow {
  period: string;
  asOf: string | null;
  quarter: number | null;
  eps: number | null;
  netProfit: number | null;
}

export interface FundamentalStatementMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  period: string;
}

export interface FundamentalFairValueBand {
  low: number | null;
  high: number | null;
  basis: string;
  note: string;
}

export interface FundamentalDetailResponse extends FundamentalCompany {
  /** All 15 modules, in client order. */
  modules: FundamentalModuleDetail[];
  fairValue: FundamentalFairValueBand | null;
  /** Same-sector active equities, max 12, symbol asc. */
  peers: FundamentalPeer[];
  redFlags: FundamentalRedFlag[];
  dividendHistory: FundamentalDividendHistoryRow[];
  bonusHistory: FundamentalBonusHistoryRow[];
  history: FundamentalHistoryRow[];
  statementMetrics: FundamentalStatementMetric[];
  unavailable: FundamentalUnavailableItem[];
}
