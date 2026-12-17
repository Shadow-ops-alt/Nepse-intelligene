/**
 * Local view of the AI PRO 2 Decision Board, Reversal and Swing contracts
 * (docs/AI_PRO_2_CONTRACT.md). Kept inside `src/intelligence/decision/` so
 * shared files are not edited by this workstream.
 *
 * Every number here is produced by deterministic rules over stored free-source
 * EOD data. Missing inputs stay `null` / `"Unknown"` / unavailable with a
 * reason — this module never holds sample or fallback market data.
 */

export type DecisionState =
  | "STRONG_BUY_SETUP"
  | "SWING_SUITABLE"
  | "WAIT"
  | "HIGH_RISK"
  | "AVOID"
  | "NO_SETUP";

export type RiskLevel = "Low" | "Medium" | "High" | "Unknown";

export type DecisionTone = "good" | "info" | "warn" | "bad" | "neutral";

export type DecisionSide = "buy" | "sell" | "neutral";

export interface UnavailableItem {
  feature: string;
  reason: string;
}

// ------------------------------------------------------------------ board

export interface BoardRow {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  /** Existing Trade Quality Score, 0-100. */
  score: number;
  /** null when the risk inputs are missing, never treated as Low. */
  riskScore: number | null;
  riskLevel: RiskLevel;
  state: DecisionState;
  stateLabel: string;
  /** Existing verdict string: BUY WATCH / ACCUMULATION WATCH / NEUTRAL / DISTRIBUTION WATCH / SELL WATCH / AVOID. */
  verdict: string;
  side: DecisionSide;
  strategy: string | null;
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null;
  swingSuitable: boolean;
  /** Up to 3 short rule reasons. */
  reasons: string[];
}

export interface DecisionStateInfo {
  id: DecisionState;
  label: string;
  description: string;
  tone: DecisionTone;
}

export interface DecisionMenu {
  id:
    | "ai-best-stocks"
    | "best-swing-stocks"
    | "smart-money-stocks"
    | "low-risk-stocks"
    | "strong-fundamental-stocks"
    | "breakout-stocks"
    | "pullback-stocks"
    | "undervalued-stocks"
    | "high-momentum-stocks"
    | "avoid-high-risk-stocks"
    | "sector-leaders"
    | "all-nepse-scanner";
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

export interface DecisionPrediction {
  id:
    | "next-session-watchlist"
    | "swing-3-10-candidates"
    | "strongest-10"
    | "weakest-10"
    | "reversal-candidates"
    | "breakout-candidates"
    | "bonus-potential-ranking";
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

export interface StrategyPriorityEvidence {
  label: string;
  sample: number;
  winRate: number | null;
}

export interface StrategyPriorityItem {
  id:
    | "trend-pullback"
    | "smc-liquidity-bos"
    | "wyckoff-spring"
    | "breakout-retest"
    | "multi-timeframe"
    | "fibonacci-price-action"
    | "macd-rsi-volume"
    | "rsi-divergence"
    | "bollinger-squeeze"
    | "donchian-adx";
  rank: number;
  name: string;
  /** Proposed priority, not a measured win rate. */
  priority: number;
  evidence: StrategyPriorityEvidence | null;
  status: "measured" | "partial" | "priority-only";
  note: string;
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
  scope: {
    activeEquities: number;
    scanned: number;
    rows: number;
  };
  /** Sum must equal rows.length. */
  stateCounts: Record<DecisionState, number>;
  /** Independent over all rows. */
  riskCounts: Record<RiskLevel, number>;
  /** HIGH_RISK + AVOID + NO_SETUP. */
  noTradeCount: number;
  states: DecisionStateInfo[];
  /** Exactly the 12 client menus, in client order. */
  menus: DecisionMenu[];
  /** Exactly the 7 client prediction/ranking lists, in client order. */
  predictions: DecisionPrediction[];
  /** Ordered by rank. */
  strategyPriority: StrategyPriorityItem[];
  rows: BoardRow[];
  unavailable: UnavailableItem[];
}

// ------------------------------------------------------------------ decision detail

export interface SummaryChainItem {
  key: string;
  label: string;
  value: string;
}

export interface AnalysisTableRow {
  key:
    | "market-structure"
    | "trend-strength"
    | "smart-money"
    | "volume"
    | "momentum"
    | "liquidity"
    | "breakout"
    | "risk"
    | "swing-suitability"
    | "final-signal";
  label: string;
  value: string;
  tone: DecisionTone;
  note: string;
}

export interface SmartMoneyDetection {
  id:
    | "unusual-volume"
    | "price-volume-divergence"
    | "accumulation-zone"
    | "selling-pressure"
    | "liquidity-sweep"
    | "volume-breakout"
    | "large-candle"
    | "ob-retest"
    | "fvg-formation"
    | "wyckoff-spring"
    | "sos-confirmation"
    | "relative-strength";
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
  id:
    | "bullish-reversal-early-warning"
    | "bearish-reversal-early-warning"
    | "failed-breakdown-reversal"
    | "failed-breakout-reversal"
    | "selling-exhaustion"
    | "buying-exhaustion"
    | "climax-reversal"
    | "rsi-volume-reversal"
    | "macd-price-reversal"
    | "trendline-reversal"
    | "liquidity-sweep-reversal"
    | "support-rejection-reversal"
    | "divergence-confirmation"
    | "market-structure-reversal"
    | "failed-auction-reversal";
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

export type SwingEntryModeId =
  | "early"
  | "confirmation"
  | "pullback"
  | "breakout"
  | "retest";

export interface SwingEntryMode {
  id: SwingEntryModeId;
  label: string;
  description: string;
  active: boolean;
}

export interface SwingHorizon {
  sessions: 3 | 5 | 7 | 10;
  label: string;
  expiryDate: string | null;
  sessionsRemaining: number | null;
  status: "eligible" | "waiting" | "expired" | "unavailable";
  entryMode: SwingEntryModeId | "none";
  note: string;
}

export interface SwingModule {
  plan: SwingPlan;
  entryModes: SwingEntryMode[];
  horizons: SwingHorizon[];
  /** Relative app hash, e.g. "#/journal?symbol=NABIL". */
  journalLink: string;
  note: string;
}

export interface ChartStrategy {
  id:
    | "triple-bottom-fvg"
    | "fvg-institutional-pullback"
    | "ob-demand-rbr"
    | "cup-handle";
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
  side: DecisionSide;
  strategy: string | null;
  summaryChain: SummaryChainItem[];
  analysisTable: AnalysisTableRow[];
  smartMoney: SmartMoneyDetection[];
  smartMoneySummary: { detected: number; watch: number };
  supplyDemandBases: SupplyDemandBase[];
  reversals: ReversalSignal[];
  reversalSummary: { confirmed: number; watch: number };
  swing: SwingModule;
  chartStrategies: ChartStrategy[];
  unavailable: UnavailableItem[];
}
