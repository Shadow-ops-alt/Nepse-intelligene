/**
 * Local view of the AI PRO 2 endpoints used by the rule-based Analysis
 * Assistant (docs/AI_PRO_2_CONTRACT.md §2–4). Kept inside
 * `intelligence/assistant/` so shared contract files are not edited.
 *
 * Everything is derived from stored EOD data. Missing inputs stay null /
 * Unknown / unavailable with a reason; the UI never estimates them.
 */

export type DecisionState =
  | "STRONG_BUY_SETUP"
  | "SWING_SUITABLE"
  | "WAIT"
  | "HIGH_RISK"
  | "AVOID"
  | "NO_SETUP";

export type RiskLevel = "Low" | "Medium" | "High" | "Unknown";

export interface BoardRow {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  score: number;
  riskScore: number | null;
  riskLevel: RiskLevel;
  state: DecisionState;
  stateLabel: string;
  verdict: string;
  side: "buy" | "sell" | "neutral";
  strategy: string | null;
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null;
  swingSuitable: boolean;
  reasons: string[];
}

export interface BoardMenu {
  id: string;
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

export interface BoardPrediction {
  id: string;
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

export interface DecisionBoardResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: {
    price: string;
    orderFlow: string;
    fundamentals: string;
    note: string;
  };
  scope: { activeEquities: number; scanned: number; rows: number };
  stateCounts: Record<DecisionState, number>;
  riskCounts: Record<RiskLevel, number>;
  noTradeCount: number;
  menus: BoardMenu[];
  predictions: BoardPrediction[];
  rows: BoardRow[];
  unavailable: Array<{ feature: string; reason: string }>;
}

export interface DecisionSummaryChainItem {
  key: string;
  label: string;
  value: string;
}

export interface DecisionAnalysisRow {
  key: string;
  label: string;
  value: string;
  tone: "good" | "warn" | "bad" | "info" | "neutral";
  note: string;
}

export interface SmartMoneyDetection {
  id: string;
  label: string;
  status: "detected" | "watch" | "absent";
  bias: "bullish" | "bearish" | "neutral";
  date: string | null;
  price: number | null;
  confidence: number | null;
  evidence: string;
  note: string;
}

export interface SupplyDemandBase {
  id: "rbr" | "dbr" | "dbd" | "rbd";
  label: string;
  bias: "bullish" | "bearish";
  low: number;
  high: number;
  baseStart: number;
  baseEnd: number;
  impulseIndex: number;
  date: string | null;
  confidence: number;
  note: string;
}

export interface ReversalSignal {
  id: string;
  label: string;
  bias: "bullish" | "bearish" | "neutral";
  status: "confirmed" | "watch" | "none";
  date: string | null;
  price: number | null;
  confidence: number | null;
  triggers: string[];
  note: string;
}

export interface SwingPlan {
  entry: number | null;
  entryZoneLow: number | null;
  entryZoneHigh: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  basis: string;
}

export interface SwingHorizon {
  sessions: 3 | 5 | 7 | 10;
  label: string;
  expiryDate: string | null;
  sessionsRemaining: number | null;
  status: "eligible" | "waiting" | "expired" | "unavailable";
  entryMode: string;
  note: string;
}

export interface ChartStrategySignal {
  id: string;
  label: string;
  side: "buy" | "sell";
  status: "detected" | "watch" | "none";
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  basis: string;
  note: string;
}

export interface DecisionDetailResponse {
  symbol: string;
  name: string;
  sector: string;
  latestSession: string | null;
  state: DecisionState;
  stateLabel: string;
  stateReason: string;
  score: number;
  riskScore: number | null;
  riskLevel: RiskLevel;
  verdict: string;
  side: "buy" | "sell" | "neutral";
  strategy: string | null;
  summaryChain: DecisionSummaryChainItem[];
  analysisTable: DecisionAnalysisRow[];
  smartMoney: SmartMoneyDetection[];
  smartMoneySummary: { detected: number; watch: number };
  supplyDemandBases: SupplyDemandBase[];
  reversals: ReversalSignal[];
  reversalSummary: { confirmed: number; watch: number };
  swing: {
    plan: SwingPlan;
    entryModes: Array<{
      id: string;
      label: string;
      description: string;
      active: boolean;
    }>;
    horizons: SwingHorizon[];
    journalLink: string;
    note: string;
  };
  chartStrategies: ChartStrategySignal[];
  unavailable: Array<{ feature: string; reason: string }>;
}

/* ------------------------------------------------------------------ fundamentals */

export type FundamentalRating =
  | "Excellent"
  | "Very Strong"
  | "Strong"
  | "Average"
  | "Weak"
  | "Very Weak"
  | "Unrated";

export type ValuationLabel = "Undervalued" | "Fair" | "Overvalued" | "Unknown";

export type CoverageStatus = "computed" | "partial" | "unavailable";

export interface FundamentalFlag {
  id: string;
  label: string;
  tone: "good" | "warn" | "bad" | "info";
}

export interface FundamentalCompany {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  marketCap: number | null;
  fundamentalScore: number | null;
  rating: FundamentalRating;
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
    fairValueLow: number | null;
    fairValueHigh: number | null;
    note: string;
  };
  growth: {
    available: boolean;
    epsGrowthPct: number | null;
    netProfitGrowthPct: number | null;
    basis: string;
  };
  dividend: { percent: number | null; yieldPct: number | null };
  bonus: {
    percent: number | null;
    capacity: "High" | "Medium" | "Low" | "None" | "Unknown";
    basis: string;
  };
  flags: FundamentalFlag[];
}

export interface FundamentalRanking {
  id: string;
  title: string;
  description: string;
  status: CoverageStatus;
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalFinderList {
  id: string;
  title: string;
  description: string;
  status: CoverageStatus;
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalOverviewResponse {
  providerId: string;
  generatedAt: string;
  basis: {
    ratios: string;
    statements: string;
    history: string;
    corporateActions: string;
    unavailable: Array<{ feature: string; reason: string }>;
  };
  universe: {
    activeEquities: number;
    ratioCoverage: number;
    statementCoverage: number;
    fyPairCoverage: number;
    excluded: number;
  };
  companies: FundamentalCompany[];
  finderLists: FundamentalFinderList[];
  rankings: FundamentalRanking[];
  unavailable: Array<{ feature: string; reason: string }>;
}

export interface FundamentalRedFlag {
  id: string;
  label: string;
  tone: "warn" | "bad";
  detail: string;
}

export interface FundamentalDetailResponse extends FundamentalCompany {
  redFlags: FundamentalRedFlag[];
  unavailable: Array<{ feature: string; reason: string }>;
  dividendHistory?: Array<{ period: string; percent: number }>;
  bonusHistory?: Array<{ period: string; percent: number }>;
}

/* ------------------------------------------------------------------ helpers */

export interface ResourceView<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}
