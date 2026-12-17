/**
 * Decision Board — pure state mapping, grouping, analysis and swing helpers.
 *
 * Everything here is deterministic and rule-based over stored EOD data. It
 * accepts plain row/facts objects so the API layer can wire cached scans
 * without duplicating thresholds or ordering rules.
 *
 * Honesty rules:
 * - Missing risk scores map to `Unknown`, never to Low risk. Missing
 *   fundamentals/valuation/reversal/bonus inputs exclude a symbol from lists
 *   that require them; nothing is fabricated.
 * - Menus and "predictions" are documented rule-based groupings over stored
 *   rows — not forecasts, win-rate claims or investment advice.
 * - Strategy priorities are proposed priorities, not a proven win-rate
 *   ranking. Evidence is shown only when real stored samples are supplied,
 *   and win rates below the minimum sample are withheld.
 * - Swing horizons are counted in stored EOD sessions only. Future NEPSE
 *   session dates are not stored and are never invented; no order is placed
 *   automatically (manual user action only).
 */

// ---------------------------------------------------------------------------
// States, risk levels and derivation
// ---------------------------------------------------------------------------

export type DecisionState =
  | "STRONG_BUY_SETUP"
  | "SWING_SUITABLE"
  | "WAIT"
  | "HIGH_RISK"
  | "AVOID"
  | "NO_SETUP";

export type RiskLevel = "Low" | "Medium" | "High" | "Unknown";
export type DecisionSide = "buy" | "sell" | "neutral";
export type DecisionTone = "good" | "warn" | "bad" | "info" | "neutral";

export interface DecisionStateDefinition {
  id: DecisionState;
  label: string;
  description: string;
  tone: DecisionTone;
}

/** Contract order for `states` and `stateCounts` keys. */
export const DECISION_STATE_IDS: readonly DecisionState[] = [
  "STRONG_BUY_SETUP",
  "SWING_SUITABLE",
  "WAIT",
  "HIGH_RISK",
  "AVOID",
  "NO_SETUP",
];

/** Board row sort priority: best opportunity first, risk states last. */
export const DECISION_STATE_SORT_ORDER: readonly DecisionState[] = [
  "STRONG_BUY_SETUP",
  "SWING_SUITABLE",
  "WAIT",
  "NO_SETUP",
  "AVOID",
  "HIGH_RISK",
];

export const DECISION_STATE_LABELS: Record<DecisionState, string> = {
  STRONG_BUY_SETUP: "Strong Buy Setup",
  SWING_SUITABLE: "Swing Suitable",
  WAIT: "Wait",
  HIGH_RISK: "High Risk",
  AVOID: "Avoid",
  NO_SETUP: "No Setup",
};

export const DECISION_STATES: readonly DecisionStateDefinition[] = [
  {
    id: "STRONG_BUY_SETUP",
    label: "Strong Buy Setup",
    description:
      "BUY WATCH verdict, buy side and Trade Quality Score ≥ 65, with risk not High. Rule-based precedence, not advice.",
    tone: "good",
  },
  {
    id: "SWING_SUITABLE",
    label: "Swing Suitable",
    description:
      "BUY WATCH or ACCUMULATION WATCH, buy side and score ≥ 45 (not already a strong setup), with risk not High.",
    tone: "good",
  },
  {
    id: "WAIT",
    label: "Wait",
    description:
      "Buy-side row below the setup score thresholds, or NEUTRAL with a detected/waiting setup; not yet a setup by the rules.",
    tone: "info",
  },
  {
    id: "HIGH_RISK",
    label: "High Risk",
    description:
      "Risk score ≥ 70 (High). Takes precedence over verdict, side and score.",
    tone: "bad",
  },
  {
    id: "AVOID",
    label: "Avoid",
    description:
      "SELL WATCH / DISTRIBUTION WATCH / AVOID verdict or sell side, with risk not High.",
    tone: "warn",
  },
  {
    id: "NO_SETUP",
    label: "No Setup",
    description:
      "No buy setup and no distribution/sell verdict under the rule precedence.",
    tone: "neutral",
  },
];

const STATE_SORT_RANK: Record<DecisionState, number> = {
  STRONG_BUY_SETUP: 0,
  SWING_SUITABLE: 1,
  WAIT: 2,
  NO_SETUP: 3,
  AVOID: 4,
  HIGH_RISK: 5,
};

export const RISK_LOW_BELOW = 40;
export const RISK_HIGH_AT = 70;
export const RISK_MEDIUM_AT = 40;

export const DECISION_STATE_DERIVATION_NOTE =
  "Risk level: null risk score → Unknown; ≥70 → High; ≥40 and <70 → Medium; otherwise Low. State precedence: HIGH_RISK (High risk) > AVOID (SELL WATCH / DISTRIBUTION WATCH / AVOID verdict or sell side) > STRONG_BUY_SETUP (BUY WATCH + buy side + score ≥65) > SWING_SUITABLE (BUY WATCH / ACCUMULATION WATCH + buy side + score ≥45) > WAIT (buy side, or NEUTRAL with a detected/waiting setup) > NO_SETUP. noTradeCount = HIGH_RISK + AVOID + NO_SETUP. Missing risk scores are Unknown, never Low.";

export const DECISION_BOARD_BASIS = {
  price: "Stored free-source EOD candles only; no live tick, order book or depth.",
  orderFlow:
    "EOD volume/money-flow proxies from closed candles only; no live order flow, market depth or bid-ask exists in stored data.",
  fundamentals:
    "Stored free-source ratios/statements only; missing fundamentals stay null and are excluded from fundamental lists.",
  note: "States, menus, rankings and analysis rows are deterministic rule-based groupings over stored data — not forecasts or advice. No real order is placed; any order requires manual user action outside this app.",
} as const;

const VERDICT_BUY = "BUY WATCH";
const VERDICT_ACCUMULATION = "ACCUMULATION WATCH";
const VERDICT_SELL = "SELL WATCH";
const VERDICT_DISTRIBUTION = "DISTRIBUTION WATCH";
const VERDICT_AVOID = "AVOID";
const VERDICT_NEUTRAL = "NEUTRAL";

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fmt(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Uppercases and collapses whitespace on an existing verdict string. */
export function normalizeVerdict(verdict: string): string {
  return verdict.trim().replace(/\s+/g, " ").toUpperCase();
}

/** Side implied by the existing verdict labels. */
export function sideForVerdict(verdict: string): DecisionSide {
  const normalized = normalizeVerdict(verdict);
  if (normalized === VERDICT_BUY || normalized === VERDICT_ACCUMULATION) return "buy";
  if (normalized === VERDICT_SELL || normalized === VERDICT_DISTRIBUTION) return "sell";
  return "neutral";
}

/** Risk level from the existing risk score (0–100). Null/non-finite → Unknown. */
export function riskLevelFor(riskScore: number | null | undefined): RiskLevel {
  if (!isNum(riskScore)) return "Unknown";
  if (riskScore >= RISK_HIGH_AT) return "High";
  if (riskScore >= RISK_MEDIUM_AT) return "Medium";
  return "Low";
}

export interface DecisionStateInput {
  verdict: string;
  side: DecisionSide;
  /** Trade Quality Score 0–100. */
  score: number;
  riskScore?: number | null;
  /** Overrides the risk level derived from riskScore when supplied. */
  riskLevel?: RiskLevel;
  /** True when a detected or waiting setup exists (only used for NEUTRAL → WAIT). */
  hasSetup?: boolean;
}

/**
 * Maps row facts to a DecisionState by the exact contract precedence:
 * HIGH_RISK > AVOID > STRONG_BUY_SETUP > SWING_SUITABLE > WAIT > NO_SETUP.
 */
export function deriveDecisionState(input: DecisionStateInput): DecisionState {
  const verdict = normalizeVerdict(input.verdict);
  const side = input.side;
  const score = isNum(input.score) ? clamp(input.score, 0, 100) : 0;
  const riskLevel = input.riskLevel ?? riskLevelFor(input.riskScore);
  if (riskLevel === "High") return "HIGH_RISK";
  if (
    verdict === VERDICT_SELL ||
    verdict === VERDICT_DISTRIBUTION ||
    verdict === VERDICT_AVOID ||
    side === "sell"
  ) {
    return "AVOID";
  }
  if (verdict === VERDICT_BUY && side === "buy" && score >= 65) {
    return "STRONG_BUY_SETUP";
  }
  if (
    (verdict === VERDICT_BUY || verdict === VERDICT_ACCUMULATION) &&
    side === "buy" &&
    score >= 45
  ) {
    return "SWING_SUITABLE";
  }
  if (side === "buy" || (verdict === VERDICT_NEUTRAL && input.hasSetup === true)) {
    return "WAIT";
  }
  return "NO_SETUP";
}

/** Human-readable explanation of why the state was chosen. */
export function decisionStateReason(input: DecisionStateInput): string {
  const verdict = normalizeVerdict(input.verdict);
  const side = input.side;
  const score = isNum(input.score) ? round(clamp(input.score, 0, 100), 1) : 0;
  const riskLevel = input.riskLevel ?? riskLevelFor(input.riskScore);
  if (riskLevel === "High") {
    return `High Risk takes precedence: risk score ${isNum(input.riskScore) ? round(input.riskScore, 1) : "Unknown"} is ≥70 (High), overriding verdict ${verdict}, side ${side} and score ${score}.`;
  }
  if (
    verdict === VERDICT_SELL ||
    verdict === VERDICT_DISTRIBUTION ||
    verdict === VERDICT_AVOID ||
    side === "sell"
  ) {
    return `Avoid: verdict ${verdict} with side ${side} is distribution/sell risk, and risk is not High.`;
  }
  if (verdict === VERDICT_BUY && side === "buy" && score >= 65) {
    return `Strong Buy Setup: BUY WATCH, buy side and Trade Quality Score ${score} ≥65.`;
  }
  if (
    (verdict === VERDICT_BUY || verdict === VERDICT_ACCUMULATION) &&
    side === "buy" &&
    score >= 45
  ) {
    return `Swing Suitable: ${verdict}, buy side and score ${score} ≥45 (below the strong-setup rule or not BUY WATCH).`;
  }
  if (side === "buy") {
    return `Wait: buy side with score ${score} below the setup thresholds (Strong needs BUY WATCH ≥65; Swing needs BUY/ACCUMULATION WATCH ≥45).`;
  }
  if (verdict === VERDICT_NEUTRAL && input.hasSetup === true) {
    return "Wait: NEUTRAL verdict with a detected/waiting setup; not an active setup by the rules.";
  }
  return `No Setup: verdict ${verdict} with side ${side} and score ${score} does not meet any setup or distribution rule.`;
}

// ---------------------------------------------------------------------------
// Board rows
// ---------------------------------------------------------------------------

export type BoardSmartMoneyLevel = "High" | "Medium" | "Low" | "None";
export type BoardBreakoutLevel = "High" | "Medium" | "Low";

export interface BoardRow {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  /** Existing Trade Quality Score 0–100. */
  score: number;
  riskScore: number | null;
  riskLevel: RiskLevel;
  state: DecisionState;
  stateLabel: string;
  verdict: string;
  side: DecisionSide;
  strategy: string | null;
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  smartMoney: BoardSmartMoneyLevel;
  breakout: BoardBreakoutLevel;
  fundamentalScore: number | null;
  swingSuitable: boolean;
  /** Max 3 short rule reasons. */
  reasons: string[];
}

export interface BoardRowFacts {
  symbol: string;
  name: string;
  sector: string;
  price?: number | null;
  changePercent?: number | null;
  score: number;
  riskScore?: number | null;
  verdict: string;
  side?: DecisionSide | null;
  strategy?: string | null;
  entry?: number | null;
  stop?: number | null;
  targets?: readonly number[];
  riskReward?: number | null;
  smartMoney?: BoardSmartMoneyLevel | null;
  breakout?: BoardBreakoutLevel | null;
  fundamentalScore?: number | null;
  hasSetup?: boolean;
  reasons?: readonly string[];
}

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function finiteOrNull(value: number | null | undefined, decimals = 2): number | null {
  return isNum(value) ? round(value, decimals) : null;
}

/**
 * Builds one BoardRow from facts. Deterministic and total: side is derived
 * from verdict when omitted; state/label/riskLevel/swingSuitable are computed;
 * reasons are capped at 3 short strings.
 */
export function buildBoardRow(facts: BoardRowFacts): BoardRow {
  const verdict = normalizeVerdict(facts.verdict);
  const side: DecisionSide =
    facts.side === "buy" || facts.side === "sell" || facts.side === "neutral"
      ? facts.side
      : sideForVerdict(verdict);
  const score = isNum(facts.score) ? Math.round(clamp(facts.score, 0, 100)) : 0;
  const riskScore = finiteOrNull(facts.riskScore, 1);
  const riskLevel = riskLevelFor(riskScore);
  const strategy =
    typeof facts.strategy === "string" && facts.strategy.trim().length > 0
      ? facts.strategy.trim()
      : null;
  const hasSetup = facts.hasSetup ?? strategy !== null;
  const state = deriveDecisionState({
    verdict,
    side,
    score,
    riskScore,
    riskLevel,
    hasSetup,
  });
  const smartMoney: BoardSmartMoneyLevel =
    facts.smartMoney === "High" ||
    facts.smartMoney === "Medium" ||
    facts.smartMoney === "Low" ||
    facts.smartMoney === "None"
      ? facts.smartMoney
      : "None";
  const breakout: BoardBreakoutLevel =
    facts.breakout === "High" || facts.breakout === "Medium" || facts.breakout === "Low"
      ? facts.breakout
      : "Low";
  const targets = (facts.targets ?? [])
    .filter((value): value is number => isNum(value))
    .map((value) => round(value, 2));
  const riskReward = finiteOrNull(facts.riskReward, 2);
  const fundamentalScore = isNum(facts.fundamentalScore)
    ? round(clamp(facts.fundamentalScore, 0, 100), 1)
    : null;
  const riskLevelOut = riskLevel;
  const fallbackReasons = [
    `State ${DECISION_STATE_LABELS[state]} from verdict ${verdict}, side ${side} and score ${score}/100 (rule-based precedence).`,
    riskScore === null
      ? "Risk score unavailable (Unknown); never treated as Low risk."
      : `Risk score ${riskScore}/100 maps to ${riskLevelOut} (thresholds <40 Low, 40–69 Medium, ≥70 High).`,
    strategy
      ? `Strategy ${strategy}; R:R ${riskReward === null ? "unavailable" : `${riskReward}:1`}; smart money ${smartMoney}.`
      : `No matched strategy; operative smart money ${smartMoney}, breakout ${breakout}.`,
  ];
  const suppliedReasons = (facts.reasons ?? [])
    .map((reason) => reason.trim())
    .filter((reason) => reason.length > 0);
  const reasons = (suppliedReasons.length > 0 ? suppliedReasons : fallbackReasons).slice(0, 3);
  return {
    symbol: normalizeSymbol(facts.symbol),
    name: facts.name.trim(),
    sector: facts.sector.trim(),
    price: finiteOrNull(facts.price, 2),
    changePercent: finiteOrNull(facts.changePercent, 2),
    score,
    riskScore,
    riskLevel: riskLevelOut,
    state,
    stateLabel: DECISION_STATE_LABELS[state],
    verdict,
    side,
    strategy,
    entry: finiteOrNull(facts.entry, 2),
    stop: finiteOrNull(facts.stop, 2),
    targets,
    riskReward,
    smartMoney,
    breakout,
    fundamentalScore,
    swingSuitable: state === "STRONG_BUY_SETUP" || state === "SWING_SUITABLE",
    reasons,
  };
}

/** Sorts rows by state priority, then score desc, then symbol asc. */
export function sortBoardRows(rows: readonly BoardRow[]): BoardRow[] {
  return [...rows].sort(
    (a, b) =>
      STATE_SORT_RANK[a.state] - STATE_SORT_RANK[b.state] ||
      b.score - a.score ||
      a.symbol.localeCompare(b.symbol),
  );
}

export function buildBoardRows(facts: readonly BoardRowFacts[]): BoardRow[] {
  return sortBoardRows(facts.map((row) => buildBoardRow(row)));
}

export function countDecisionStates(
  rows: readonly BoardRow[],
): Record<DecisionState, number> {
  const counts: Record<DecisionState, number> = {
    STRONG_BUY_SETUP: 0,
    SWING_SUITABLE: 0,
    WAIT: 0,
    HIGH_RISK: 0,
    AVOID: 0,
    NO_SETUP: 0,
  };
  for (const row of rows) counts[row.state] += 1;
  return counts;
}

export function countRiskLevels(rows: readonly BoardRow[]): Record<RiskLevel, number> {
  const counts: Record<RiskLevel, number> = {
    Low: 0,
    Medium: 0,
    High: 0,
    Unknown: 0,
  };
  for (const row of rows) counts[row.riskLevel] += 1;
  return counts;
}

/** HIGH_RISK + AVOID + NO_SETUP. */
export function noTradeCountFromStates(
  counts: Record<DecisionState, number>,
): number {
  return counts.HIGH_RISK + counts.AVOID + counts.NO_SETUP;
}

export interface DecisionBoardSummary {
  rows: number;
  stateCounts: Record<DecisionState, number>;
  riskCounts: Record<RiskLevel, number>;
  noTradeCount: number;
}

/** Counts for the Decision Board response; stateCounts always sums to rows. */
export function summarizeDecisionBoard(
  rows: readonly BoardRow[],
): DecisionBoardSummary {
  const stateCounts = countDecisionStates(rows);
  const riskCounts = countRiskLevels(rows);
  return {
    rows: rows.length,
    stateCounts,
    riskCounts,
    noTradeCount: noTradeCountFromStates(stateCounts),
  };
}

// ---------------------------------------------------------------------------
// Strategy priority (proposed priorities + real evidence only when supplied)
// ---------------------------------------------------------------------------

export type StrategyPriorityId =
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

export const STRATEGY_PRIORITY_IDS: readonly StrategyPriorityId[] = [
  "trend-pullback",
  "smc-liquidity-bos",
  "wyckoff-spring",
  "breakout-retest",
  "multi-timeframe",
  "fibonacci-price-action",
  "macd-rsi-volume",
  "rsi-divergence",
  "bollinger-squeeze",
  "donchian-adx",
];

export interface StrategyPriorityDefinition {
  id: StrategyPriorityId;
  name: string;
  /** Proposed priority (95, 94, 92, 91, 90, 88, 87, 85, 84, 83). */
  priority: number;
  rank: number;
}

export const STRATEGY_PRIORITY_DEFS: readonly StrategyPriorityDefinition[] = [
  { id: "trend-pullback", name: "Trend Pullback", priority: 95, rank: 1 },
  { id: "smc-liquidity-bos", name: "SMC Liquidity + BOS", priority: 94, rank: 2 },
  { id: "wyckoff-spring", name: "Wyckoff Spring", priority: 92, rank: 3 },
  { id: "breakout-retest", name: "Breakout Retest", priority: 91, rank: 4 },
  { id: "multi-timeframe", name: "Multi-Timeframe Alignment", priority: 90, rank: 5 },
  { id: "fibonacci-price-action", name: "Fibonacci Price Action", priority: 88, rank: 6 },
  { id: "macd-rsi-volume", name: "MACD + RSI + Volume", priority: 87, rank: 7 },
  { id: "rsi-divergence", name: "RSI Divergence", priority: 85, rank: 8 },
  { id: "bollinger-squeeze", name: "Bollinger Squeeze", priority: 84, rank: 9 },
  { id: "donchian-adx", name: "Donchian + ADX", priority: 83, rank: 10 },
];

export const STRATEGY_PRIORITY_DISCLAIMER =
  "proposed priority, not a proven win-rate ranking";

/** Below this stored sample count no win rate is reported. */
export const STRATEGY_EVIDENCE_MIN_SAMPLE = 8;

export interface StrategyEvidenceSample {
  id: StrategyPriorityId;
  /** Optional label override; defaults to the strategy name. */
  label?: string;
  /** Number of stored setup samples. */
  sample: number;
  /** Optional wins count; winRate = wins / sample × 100 when winRate absent. */
  wins?: number;
  /** Optional win rate 0–100 (gross, overlapping samples are not independent). */
  winRate?: number | null;
}

export interface StrategyPriorityEvidence {
  label: string;
  sample: number;
  winRate: number | null;
}

export interface StrategyPriorityItem {
  id: StrategyPriorityId;
  rank: number;
  name: string;
  priority: number;
  evidence: StrategyPriorityEvidence | null;
  status: "measured" | "partial" | "priority-only";
  note: string;
}

/**
 * Builds the 10-item strategy priority list ordered by proposed rank.
 * `evidence` is optional real stored-sample data (e.g. setup-history/backtest
 * counts). Without it every item is `priority-only`. Every note contains the
 * disclaimer "proposed priority, not a proven win-rate ranking".
 */
export function buildStrategyPriority(
  evidence?: readonly StrategyEvidenceSample[] | null,
): StrategyPriorityItem[] {
  const byId = new Map<StrategyPriorityId, StrategyEvidenceSample>();
  for (const entry of evidence ?? []) {
    if (entry && STRATEGY_PRIORITY_IDS.includes(entry.id) && !byId.has(entry.id)) {
      byId.set(entry.id, entry);
    }
  }
  return STRATEGY_PRIORITY_DEFS.map((definition): StrategyPriorityItem => {
    const sample = byId.get(definition.id);
    const count = sample && isNum(sample.sample) ? Math.max(0, Math.trunc(sample.sample)) : 0;
    if (!sample || count === 0) {
      return {
        id: definition.id,
        rank: definition.rank,
        name: definition.name,
        priority: definition.priority,
        evidence: null,
        status: "priority-only",
        note: `Proposed priority ${definition.priority} (rank ${definition.rank}) — ${STRATEGY_PRIORITY_DISCLAIMER}. No stored sample evidence was supplied; priority is an opinionated rule order, not a measured edge.`,
      };
    }
    const label =
      typeof sample.label === "string" && sample.label.trim().length > 0
        ? sample.label.trim()
        : definition.name;
    let winRate: number | null = null;
    if (isNum(sample.winRate)) {
      winRate = round(clamp(sample.winRate, 0, 100), 1);
    } else if (isNum(sample.wins) && count > 0) {
      winRate = round(clamp((sample.wins / count) * 100, 0, 100), 1);
    }
    if (count >= STRATEGY_EVIDENCE_MIN_SAMPLE && winRate !== null) {
      return {
        id: definition.id,
        rank: definition.rank,
        name: definition.name,
        priority: definition.priority,
        evidence: { label, sample: count, winRate },
        status: "measured",
        note: `Measured on ${count} stored setup sample${count === 1 ? "" : "s"}: win rate ${winRate}% (gross of fees and slippage; overlapping signals are not independent). ${STRATEGY_PRIORITY_DISCLAIMER}.`,
      };
    }
    const reason =
      count < STRATEGY_EVIDENCE_MIN_SAMPLE
        ? `${count} stored sample${count === 1 ? "" : "s"} is below the minimum ${STRATEGY_EVIDENCE_MIN_SAMPLE}; win rate withheld.`
        : "No usable win rate was supplied for the stored sample.";
    return {
      id: definition.id,
      rank: definition.rank,
      name: definition.name,
      priority: definition.priority,
      evidence: { label, sample: count, winRate: null },
      status: "partial",
      note: `Partial evidence only: ${reason} ${STRATEGY_PRIORITY_DISCLAIMER}.`,
    };
  });
}

// ---------------------------------------------------------------------------
// 12 menus + 7 prediction/ranking groupings
// ---------------------------------------------------------------------------

export type BoardMenuId =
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

export const BOARD_MENU_IDS: readonly BoardMenuId[] = [
  "ai-best-stocks",
  "best-swing-stocks",
  "smart-money-stocks",
  "low-risk-stocks",
  "strong-fundamental-stocks",
  "breakout-stocks",
  "pullback-stocks",
  "undervalued-stocks",
  "high-momentum-stocks",
  "avoid-high-risk-stocks",
  "sector-leaders",
  "all-nepse-scanner",
];

export type BoardPredictionId =
  | "next-session-watchlist"
  | "swing-3-10-candidates"
  | "strongest-10"
  | "weakest-10"
  | "reversal-candidates"
  | "breakout-candidates"
  | "bonus-potential-ranking";

export const BOARD_PREDICTION_IDS: readonly BoardPredictionId[] = [
  "next-session-watchlist",
  "swing-3-10-candidates",
  "strongest-10",
  "weakest-10",
  "reversal-candidates",
  "breakout-candidates",
  "bonus-potential-ranking",
];

export type BoardValuationLabel =
  | "Undervalued"
  | "Fair"
  | "Overvalued"
  | "Unknown";
export type BoardBonusCapacity = "High" | "Medium" | "Low" | "None" | "Unknown";

export interface BoardReversalCounts {
  confirmed: number;
  watch: number;
}

/**
 * Optional factual inputs for menus/predictions that cannot be derived from
 * BoardRow alone. Missing maps/entries exclude symbols from those lists (never
 * guessed). Keys are matched case-insensitively on trimmed symbol.
 */
export interface BoardGroupingFacts {
  valuationBySymbol?: Readonly<Record<string, BoardValuationLabel>> | null;
  bonusCapacityBySymbol?: Readonly<Record<string, BoardBonusCapacity>> | null;
  reversalBySymbol?: Readonly<Record<string, BoardReversalCounts>> | null;
  momentumBySymbol?: Readonly<Record<string, number | null>> | null;
  pullbackBySymbol?: Readonly<Record<string, boolean>> | null;
}

export interface BoardMenu {
  id: BoardMenuId;
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

export interface BoardPrediction {
  id: BoardPredictionId;
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
}

function normalizeMap<T>(
  record: Readonly<Record<string, T>> | null | undefined,
): Map<string, T> {
  const map = new Map<string, T>();
  if (!record) return map;
  for (const [key, value] of Object.entries(record)) {
    map.set(normalizeSymbol(key), value);
  }
  return map;
}

function uniqueSymbols(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const symbol = normalizeSymbol(value);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push(symbol);
  }
  return out;
}

function byScoreThenSymbol(a: BoardRow, b: BoardRow): number {
  return b.score - a.score || a.symbol.localeCompare(b.symbol);
}

const MENU_TEXT: Record<BoardMenuId, { title: string; description: string }> = {
  "ai-best-stocks": {
    title: "AI Best Stocks",
    description:
      "Rows in STRONG_BUY_SETUP or SWING_SUITABLE state, sorted by Trade Quality Score.",
  },
  "best-swing-stocks": {
    title: "Best Swing Stocks",
    description:
      "Swing-suitable rows (STRONG_BUY_SETUP or SWING_SUITABLE) sorted by Trade Quality Score.",
  },
  "smart-money-stocks": {
    title: "Smart Money Stocks",
    description:
      "Rows with a High or Medium smart-money level from stored EOD detection counts; High first, then score.",
  },
  "low-risk-stocks": {
    title: "Low Risk Stocks",
    description:
      "Rows with Low risk score (<40) in a buy-side setup or wait state; Unknown risk is excluded.",
  },
  "strong-fundamental-stocks": {
    title: "Strong Fundamental Stocks",
    description:
      "Rows with a stored fundamental score of 60/100 or higher, sorted by fundamental score then Trade Quality Score.",
  },
  "breakout-stocks": {
    title: "Breakout Stocks",
    description:
      "Rows with a High breakout grade from stored EOD candle rules, sorted by Trade Quality Score.",
  },
  "pullback-stocks": {
    title: "Pullback Stocks",
    description:
      "Buy-side setup/wait rows trading at or below planned entry but above stop with R:R ≥ 1 (or a supplied pullback flag), sorted by score.",
  },
  "undervalued-stocks": {
    title: "Undervalued Stocks",
    description:
      "Rows with a stored fundamental valuation label of Undervalued (sector-multiple proxy), sorted by fundamental score; rows without a label are excluded.",
  },
  "high-momentum-stocks": {
    title: "High Momentum Stocks",
    description:
      "Non-risk rows with momentum ≥ 3% (supplied multi-session momentum else stored session change), sorted by momentum then score.",
  },
  "avoid-high-risk-stocks": {
    title: "Avoid / High Risk Stocks",
    description:
      "Rows in HIGH_RISK or AVOID state (or High risk), sorted by risk score then lowest score. Research/exit awareness only.",
  },
  "sector-leaders": {
    title: "Sector Leaders",
    description:
      "Top-scoring non-risk row scoring ≥45 per sector that has at least two scanned rows; sorted by score, then symbol.",
  },
  "all-nepse-scanner": {
    title: "All NEPSE Scanner",
    description:
      "Every board row in state-priority order (strong setups first, high risk last), then score and symbol.",
  },
};

/**
 * Builds exactly the 12 client menus in contract order over board rows and
 * optional grouping facts. Documented rules live in each description/note;
 * missing inputs exclude symbols rather than fabricating values.
 */
export function buildBoardMenus(
  rows: readonly BoardRow[],
  facts: BoardGroupingFacts = {},
): BoardMenu[] {
  const valuation = normalizeMap(facts.valuationBySymbol);
  const momentum = normalizeMap(facts.momentumBySymbol);
  const pullbackFlags = normalizeMap(facts.pullbackBySymbol);
  const sortedRows = sortBoardRows(rows);
  const build = (
    id: BoardMenuId,
    symbols: readonly string[],
    note: string | null,
  ): BoardMenu => {
    const unique = uniqueSymbols(symbols);
    return {
      id,
      title: MENU_TEXT[id].title,
      description: MENU_TEXT[id].description,
      note,
      symbols: unique,
      count: unique.length,
    };
  };

  const aiBest = sortedRows.filter(
    (row) => row.state === "STRONG_BUY_SETUP" || row.state === "SWING_SUITABLE",
  );
  const bestSwing = sortedRows.filter((row) => row.swingSuitable);
  const smartMoneyOrder: Record<BoardSmartMoneyLevel, number> = {
    High: 2,
    Medium: 1,
    Low: 0,
    None: -1,
  };
  const smartMoneyRows = [...rows]
    .filter((row) => row.smartMoney === "High" || row.smartMoney === "Medium")
    .sort(
      (a, b) =>
        smartMoneyOrder[b.smartMoney] - smartMoneyOrder[a.smartMoney] ||
        byScoreThenSymbol(a, b),
    );
  const lowRiskRows = sortedRows.filter(
    (row) =>
      row.riskLevel === "Low" &&
      (row.state === "STRONG_BUY_SETUP" ||
        row.state === "SWING_SUITABLE" ||
        row.state === "WAIT"),
  );
  const fundamentalRows = [...rows]
    .filter((row) => row.fundamentalScore !== null && row.fundamentalScore >= 60)
    .sort(
      (a, b) =>
        (b.fundamentalScore ?? -1) - (a.fundamentalScore ?? -1) ||
        byScoreThenSymbol(a, b),
    );
  const breakoutRows = sortedRows.filter((row) => row.breakout === "High");
  const pullbackRows = sortedRows.filter((row) => {
    if (row.side !== "buy") return false;
    if (
      row.state !== "STRONG_BUY_SETUP" &&
      row.state !== "SWING_SUITABLE" &&
      row.state !== "WAIT"
    ) {
      return false;
    }
    if (pullbackFlags.get(normalizeSymbol(row.symbol)) === true) return true;
    if (row.price === null || row.entry === null || row.stop === null) return false;
    return (
      row.price <= row.entry &&
      row.price > row.stop &&
      (row.riskReward === null || row.riskReward >= 1)
    );
  });
  const hasValuationInput = valuation.size > 0;
  const undervaluedRows = [...rows]
    .filter(
      (row) => valuation.get(normalizeSymbol(row.symbol)) === "Undervalued",
    )
    .sort(
      (a, b) =>
        (b.fundamentalScore ?? -1) - (a.fundamentalScore ?? -1) ||
        byScoreThenSymbol(a, b),
    );
  const momentumEntries = rows
    .map((row) => {
      const supplied = momentum.get(normalizeSymbol(row.symbol));
      const value = isNum(supplied) ? supplied : row.changePercent;
      return { row, value };
    })
    .filter(
      (entry): entry is { row: BoardRow; value: number } =>
        isNum(entry.value) &&
        entry.value >= 3 &&
        entry.row.state !== "HIGH_RISK" &&
        entry.row.state !== "AVOID",
    )
    .sort(
      (a, b) =>
        b.value - a.value ||
        byScoreThenSymbol(a.row, b.row),
    );
  const avoidRows = [...rows]
    .filter(
      (row) =>
        row.state === "HIGH_RISK" ||
        row.state === "AVOID" ||
        row.riskLevel === "High",
    )
    .sort(
      (a, b) =>
        (b.riskScore ?? -1) - (a.riskScore ?? -1) ||
        a.score - b.score ||
        a.symbol.localeCompare(b.symbol),
    );
  const sectorGroups = new Map<string, BoardRow[]>();
  for (const row of rows) {
    const sector = row.sector.trim();
    if (!sector) continue;
    const group = sectorGroups.get(sector);
    if (group) group.push(row);
    else sectorGroups.set(sector, [row]);
  }
  const sectorLeaders: BoardRow[] = [];
  let excludedSingletons = 0;
  for (const group of sectorGroups.values()) {
    if (group.length < 2) {
      excludedSingletons += 1;
      continue;
    }
    const leader = [...group]
      .filter(
        (row) =>
          row.state !== "HIGH_RISK" &&
          row.state !== "AVOID" &&
          row.riskLevel !== "High" &&
          row.score >= 45,
      )
      .sort(byScoreThenSymbol)[0];
    if (leader) sectorLeaders.push(leader);
  }
  sectorLeaders.sort(byScoreThenSymbol);

  return [
    build(
      "ai-best-stocks",
      aiBest.map((row) => row.symbol),
      aiBest.length === 0
        ? "No row is currently in STRONG_BUY_SETUP or SWING_SUITABLE state."
        : "Rule-based state grouping; not a forecast or advice.",
    ),
    build(
      "best-swing-stocks",
      bestSwing.map((row) => row.symbol),
      bestSwing.length === 0
        ? "No row is swing-suitable under the current rule-based states."
        : "Rule-based state grouping; swing horizon is counted in stored sessions only.",
    ),
    build(
      "smart-money-stocks",
      smartMoneyRows.map((row) => row.symbol),
      smartMoneyRows.length === 0
        ? "No row has a High or Medium smart-money level; None rows are excluded."
        : "Smart-money levels are EOD rule-based detection counts, not live order flow.",
    ),
    build(
      "low-risk-stocks",
      lowRiskRows.map((row) => row.symbol),
      lowRiskRows.length === 0
        ? "No buy-side setup/wait row has a Low risk score; Unknown risk rows are excluded."
        : "Low risk means stored risk score <40; Unknown risk is never treated as Low.",
    ),
    build(
      "strong-fundamental-stocks",
      fundamentalRows.map((row) => row.symbol),
      fundamentalRows.length === 0
        ? "No row has a stored fundamental score of 60 or higher; missing fundamentals are excluded."
        : "Fundamental scores come from stored free-source ratios/statements; missing scores are excluded.",
    ),
    build(
      "breakout-stocks",
      breakoutRows.map((row) => row.symbol),
      breakoutRows.length === 0
        ? "No row has a High breakout grade from stored candles."
        : "Breakout grade is rule-based from stored EOD candles, not a breakout forecast.",
    ),
    build(
      "pullback-stocks",
      pullbackRows.map((row) => row.symbol),
      pullbackRows.length === 0
        ? "No buy-side setup/wait row is at/below planned entry while above stop with R:R ≥ 1, and no pullback flag was supplied."
        : "Rule-based pullback geometry or supplied flag; rows missing price/entry/stop are excluded unless flagged.",
    ),
    build(
      "undervalued-stocks",
      undervaluedRows.map((row) => row.symbol),
      !hasValuationInput
        ? "Requires stored fundamental valuation labels; no valuation input was supplied, so no symbol is listed (not fabricated)."
        : undervaluedRows.length === 0
          ? "No row has a stored Undervalued valuation label; rows without a label are excluded."
          : "Valuation labels are sector-multiple proxies from stored fundamentals, not a fair-value target.",
    ),
    build(
      "high-momentum-stocks",
      momentumEntries.map((entry) => entry.row.symbol),
      momentumEntries.length === 0
        ? "No non-risk row has momentum ≥ 3% from supplied momentum or stored session change."
        : "Momentum uses supplied multi-session momentum when present, otherwise the stored session change; high-risk/avoid rows are excluded.",
    ),
    build(
      "avoid-high-risk-stocks",
      avoidRows.map((row) => row.symbol),
      avoidRows.length === 0
        ? "No row is in HIGH_RISK or AVOID state."
        : "Research and exit-awareness grouping only; not a sell recommendation or forecast.",
    ),
    build(
      "sector-leaders",
      sectorLeaders.map((row) => row.symbol),
      sectorLeaders.length === 0
        ? "No sector has at least two scanned rows with a qualifying non-risk row scoring ≥45." + (excludedSingletons > 0 ? ` ${excludedSingletons} single-row sector(s) excluded.` : "")
        : "Top non-risk row scoring ≥45 per sector with at least two scanned rows; single-row sectors are excluded."
          + (excludedSingletons > 0 ? ` ${excludedSingletons} single-row sector(s) excluded.` : ""),
    ),
    build(
      "all-nepse-scanner",
      sortedRows.map((row) => row.symbol),
      sortedRows.length === 0
        ? "No scored board rows were supplied."
        : "All board rows in state-priority order; missing optional inputs do not remove a row from the full scanner.",
    ),
  ];
}

/**
 * Builds exactly the 7 client prediction/ranking lists in contract order.
 * These are rule-based rankings over stored rows — not forecasts. Each list is
 * capped at 10 symbols.
 */
export function buildBoardPredictions(
  rows: readonly BoardRow[],
  facts: BoardGroupingFacts = {},
): BoardPrediction[] {
  const reversal = normalizeMap(facts.reversalBySymbol);
  const bonus = normalizeMap(facts.bonusCapacityBySymbol);
  const build = (
    id: BoardPredictionId,
    title: string,
    description: string,
    symbols: readonly string[],
    note: string | null,
  ): BoardPrediction => {
    const unique = uniqueSymbols(symbols).slice(0, 10);
    return {
      id,
      title,
      description,
      note,
      symbols: unique,
      count: unique.length,
    };
  };

  const watchRows = [...rows]
    .filter(
      (row) =>
        row.side === "buy" &&
        (row.state === "STRONG_BUY_SETUP" ||
          row.state === "SWING_SUITABLE" ||
          row.state === "WAIT"),
    )
    .sort(byScoreThenSymbol);
  const swingRows = [...rows]
    .filter(
      (row) =>
        row.swingSuitable &&
        (row.riskReward === null || row.riskReward >= 1.5),
    )
    .sort(
      (a, b) =>
        b.score - a.score ||
        (b.riskReward ?? -1) - (a.riskReward ?? -1) ||
        a.symbol.localeCompare(b.symbol),
    );
  const strongest = [...rows]
    .filter((row) => row.state !== "HIGH_RISK" && row.state !== "AVOID")
    .sort(byScoreThenSymbol);
  const weakest = [...rows].sort(
    (a, b) =>
      a.score - b.score ||
      (b.riskScore ?? -1) - (a.riskScore ?? -1) ||
      a.symbol.localeCompare(b.symbol),
  );
  const reversalEntries = rows
    .map((row) => {
      const counts = reversal.get(normalizeSymbol(row.symbol));
      const confirmed = counts ? Math.max(0, Math.trunc(counts.confirmed || 0)) : 0;
      const watch = counts ? Math.max(0, Math.trunc(counts.watch || 0)) : 0;
      return { row, confirmed, watch, score: confirmed * 2 + watch };
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.confirmed - a.confirmed ||
        b.watch - a.watch ||
        byScoreThenSymbol(a.row, b.row),
    );
  const breakoutRows = [...rows]
    .filter((row) => row.breakout === "High")
    .sort(byScoreThenSymbol);
  const bonusOrder: Record<BoardBonusCapacity, number> = {
    High: 3,
    Medium: 2,
    Low: 1,
    None: 0,
    Unknown: 0,
  };
  const bonusEntries = rows
    .map((row) => {
      const capacity = bonus.get(normalizeSymbol(row.symbol));
      return {
        row,
        capacity,
        rank: capacity ? bonusOrder[capacity] : 0,
      };
    })
    .filter(
      (entry): entry is { row: BoardRow; capacity: BoardBonusCapacity; rank: number } =>
        entry.capacity === "High" ||
        entry.capacity === "Medium" ||
        entry.capacity === "Low",
    )
    .sort(
      (a, b) =>
        b.rank - a.rank ||
        (b.row.fundamentalScore ?? -1) - (a.row.fundamentalScore ?? -1) ||
        b.row.score - a.row.score ||
        a.row.symbol.localeCompare(b.row.symbol),
    );

  return [
    build(
      "next-session-watchlist",
      "Next Session Watchlist",
      "Rule-based buy-side states (strong/swing/waiting) sorted by Trade Quality Score, top 10.",
      watchRows.map((row) => row.symbol),
      watchRows.length === 0
        ? "No buy-side strong/swing/wait row is available for the next stored session; this is not a forecast."
        : "Ranking for the next stored session from current rule-based states only; not a forecast of next-session returns.",
    ),
    build(
      "swing-3-10-candidates",
      "Swing 3–10 Session Candidates",
      "Swing-suitable rows with R:R ≥ 1.5 when a plan exists, sorted by score then R:R, top 10.",
      swingRows.map((row) => row.symbol),
      swingRows.length === 0
        ? "No swing-suitable row meets the R:R ≥ 1.5 rule (or no plan R:R is available)."
        : "3–10 session horizon is counted in stored sessions only; future NEPSE session dates are not forecast.",
    ),
    build(
      "strongest-10",
      "Strongest 10 (Rule-Based Score)",
      "Ten highest Trade Quality Scores among rows not in HIGH_RISK or AVOID.",
      strongest.map((row) => row.symbol),
      strongest.length === 0
        ? "No non-risk board rows were supplied."
        : "Rule-based score ranking, not a forecast or win-rate claim.",
    ),
    build(
      "weakest-10",
      "Weakest 10 (Rule-Based Score)",
      "Ten lowest Trade Quality Scores across all rows, including high-risk/avoid rows.",
      weakest.map((row) => row.symbol),
      weakest.length === 0
        ? "No board rows were supplied."
        : "Weakness ranking from stored rules, not a forecast that price will fall.",
    ),
    build(
      "reversal-candidates",
      "Reversal Candidates",
      "Rows ranked by stored reversal signal counts (confirmed ×2 + watch), top 10.",
      reversalEntries.map((entry) => entry.row.symbol),
      reversal.size === 0
        ? "Requires reversal signal counts (confirmed/watch from the 15 reversal rules); no reversal input was supplied, so the list is excluded (not fabricated)."
        : reversalEntries.length === 0
          ? "No row has a stored confirmed or watch reversal signal."
          : "Reversal counts come from the 15 rule-based EOD reversal signals; a watch is not a confirmed reversal and none of this is a forecast.",
    ),
    build(
      "breakout-candidates",
      "Breakout Candidates",
      "Rows with a High breakout grade from stored EOD candles, sorted by score, top 10.",
      breakoutRows.map((row) => row.symbol),
      breakoutRows.length === 0
        ? "No row has a High breakout grade from stored candles."
        : "Breakout grade is rule-based from stored EOD candles; not a forecast of future breakouts.",
    ),
    build(
      "bonus-potential-ranking",
      "Bonus Potential Ranking",
      "Rows with a derived bonus capacity of High, Medium or Low, ranked by capacity then fundamentals, top 10.",
      bonusEntries.map((entry) => entry.row.symbol),
      bonus.size === 0
        ? "Requires stored derived bonus capacity labels from fundamentals; no bonus-capacity input was supplied, so the list is excluded (not fabricated)."
        : bonusEntries.length === 0
          ? "No row has a High, Medium or Low derived bonus capacity; None/Unknown rows are excluded."
          : "Bonus capacity is a derived ratio-based probe, not a bonus announcement, official notice or forecast.",
    ),
  ];
}

/** Convenience wrapper returning both menus and predictions in contract order. */
export function buildBoardGroupings(
  rows: readonly BoardRow[],
  facts: BoardGroupingFacts = {},
): { menus: BoardMenu[]; predictions: BoardPrediction[] } {
  return {
    menus: buildBoardMenus(rows, facts),
    predictions: buildBoardPredictions(rows, facts),
  };
}

// ---------------------------------------------------------------------------
// AI analysis table (10 rows in contract order)
// ---------------------------------------------------------------------------

export type DecisionAnalysisKey =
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

export const DECISION_ANALYSIS_KEYS: readonly DecisionAnalysisKey[] = [
  "market-structure",
  "trend-strength",
  "smart-money",
  "volume",
  "momentum",
  "liquidity",
  "breakout",
  "risk",
  "swing-suitability",
  "final-signal",
];

export const DECISION_ANALYSIS_LABELS: Record<DecisionAnalysisKey, string> = {
  "market-structure": "Market structure",
  "trend-strength": "Trend strength",
  "smart-money": "Smart money",
  volume: "Volume",
  momentum: "Momentum",
  liquidity: "Liquidity",
  breakout: "Breakout",
  risk: "Risk",
  "swing-suitability": "Swing suitability",
  "final-signal": "Final signal",
};

export interface DecisionAnalysisRow {
  key: DecisionAnalysisKey;
  label: string;
  value: string;
  tone: DecisionTone;
  note: string;
}

export interface DecisionAnalysisStructureFact {
  label: string;
  bias: "bullish" | "bearish" | "neutral";
  detail?: string | null;
}

export interface DecisionAnalysisSmartMoneyFact {
  detected: number;
  watch: number;
  bias?: "bullish" | "bearish" | "neutral" | null;
}

export interface DecisionAnalysisFacts {
  state: DecisionState;
  score: number;
  riskScore: number | null;
  structure?: DecisionAnalysisStructureFact | null;
  /** 0–100 trend strength (e.g. ADX or trend score). */
  trendStrength?: number | null;
  trendBias?: "bullish" | "bearish" | "neutral" | null;
  smartMoney?: DecisionAnalysisSmartMoneyFact | null;
  volumeRatio?: number | null;
  volumeBreakout?: boolean | null;
  rsi14?: number | null;
  macdHistogram?: number | null;
  changePercent?: number | null;
  avgTurnover?: number | null;
  breakout?: BoardBreakoutLevel | null;
  swingSuitable?: boolean | null;
  strategy?: string | null;
  stateReason?: string | null;
  finalSignal?: { value?: string; tone?: DecisionTone; note?: string } | null;
}

const FINAL_SIGNAL_BY_STATE: Record<DecisionState, { value: string; tone: DecisionTone }> = {
  STRONG_BUY_SETUP: { value: "Strong buy setup (rule-based)", tone: "good" },
  SWING_SUITABLE: { value: "Swing suitable (rule-based)", tone: "good" },
  WAIT: { value: "Wait", tone: "info" },
  HIGH_RISK: { value: "High risk", tone: "bad" },
  AVOID: { value: "Avoid", tone: "bad" },
  NO_SETUP: { value: "No setup", tone: "neutral" },
};

/**
 * Builds the 10-row Decision detail AI analysis table. Every row states
 * `Unavailable`/`Unknown` with a reason when its input is missing; nothing is
 * inferred and no row claims a forecast.
 */
export function buildAnalysisTable(facts: DecisionAnalysisFacts): DecisionAnalysisRow[] {
  const rows: DecisionAnalysisRow[] = [];
  const push = (key: DecisionAnalysisKey, value: string, tone: DecisionTone, note: string) => {
    rows.push({ key, label: DECISION_ANALYSIS_LABELS[key], value, tone, note });
  };

  // 1. Market structure
  if (facts.structure && facts.structure.label.trim().length > 0) {
    const bias = facts.structure.bias;
    push(
      "market-structure",
      facts.structure.label.trim(),
      bias === "bullish" ? "good" : bias === "bearish" ? "bad" : "info",
      (facts.structure.detail?.trim() || "Derived from stored EOD swing structure (BOS/CHoCH); rule-based, not a forecast.") +
        ` Bias: ${bias}.`,
    );
  } else {
    push(
      "market-structure",
      "Unavailable",
      "neutral",
      "No stored market-structure summary was supplied.",
    );
  }

  // 2. Trend strength
  if (isNum(facts.trendStrength)) {
    const strength = round(clamp(facts.trendStrength, 0, 100), 1);
    const bias = facts.trendBias ?? null;
    const tone: DecisionTone =
      bias === "bullish" && strength >= 50
        ? "good"
        : bias === "bearish" && strength >= 50
          ? "bad"
          : bias === "bullish"
            ? "info"
            : bias === "bearish"
              ? "warn"
              : strength >= 50
                ? "info"
                : "neutral";
    push(
      "trend-strength",
      `${strength.toFixed(1)}/100${bias ? ` · ${bias}` : ""}`,
      tone,
      "Rule-based trend strength from a supplied 0–100 ADX/trend score; not a forecast.",
    );
  } else {
    push(
      "trend-strength",
      "Unavailable",
      "neutral",
      "No trend-strength input was supplied.",
    );
  }

  // 3. Smart money
  if (facts.smartMoney) {
    const detected = Math.max(0, Math.trunc(facts.smartMoney.detected || 0));
    const watch = Math.max(0, Math.trunc(facts.smartMoney.watch || 0));
    const bias = facts.smartMoney.bias ?? "neutral";
    const tone: DecisionTone =
      detected > 0 && bias === "bullish"
        ? "good"
        : detected > 0 && bias === "bearish"
          ? "bad"
          : detected > 0 || watch > 0
            ? "info"
            : "neutral";
    push(
      "smart-money",
      `${detected} detected · ${watch} watch`,
      tone,
      "Counts from the 12 rule-based EOD smart-money detections; no live order flow, depth or bid-ask exists in stored data.",
    );
  } else {
    push(
      "smart-money",
      "Unavailable",
      "neutral",
      "No smart-money detection summary was supplied.",
    );
  }

  // 4. Volume
  if (isNum(facts.volumeRatio)) {
    const ratio = round(facts.volumeRatio, 2);
    const breakout = facts.volumeBreakout;
    const tone: DecisionTone =
      breakout === true && ratio >= 1.5
        ? "good"
        : ratio >= 2
          ? "info"
          : ratio < 0.6
            ? "neutral"
            : "info";
    push(
      "volume",
      `${fmt(ratio)}× 20-session avg${breakout === true ? " · breakout" : breakout === false ? " · no breakout" : ""}`,
      tone,
      "Latest stored EOD volume versus the prior 20-session average.",
    );
  } else {
    push(
      "volume",
      "Unavailable",
      "neutral",
      "No volume-ratio input was supplied.",
    );
  }

  // 5. Momentum
  {
    const parts: string[] = [];
    let momentumScore = 0;
    if (isNum(facts.rsi14)) {
      parts.push(`RSI(14) ${round(facts.rsi14, 1)}`);
      if (facts.rsi14 >= 55) momentumScore += 1;
      else if (facts.rsi14 <= 45) momentumScore -= 1;
    }
    if (isNum(facts.macdHistogram)) {
      parts.push(`MACD hist ${round(facts.macdHistogram, 4)}`);
      if (facts.macdHistogram > 0) momentumScore += 1;
      else if (facts.macdHistogram < 0) momentumScore -= 1;
    }
    if (isNum(facts.changePercent)) {
      parts.push(`${round(facts.changePercent, 2)}% session change`);
      if (facts.changePercent > 0) momentumScore += 1;
      else if (facts.changePercent < 0) momentumScore -= 1;
    }
    if (parts.length === 0) {
      push(
        "momentum",
        "Unavailable",
        "neutral",
        "No RSI(14), MACD histogram or session-change input was supplied.",
      );
    } else {
      const tone: DecisionTone =
        momentumScore >= 2
          ? "good"
          : momentumScore <= -2
            ? "bad"
            : momentumScore >= 1
              ? "info"
              : momentumScore <= -1
                ? "warn"
                : "neutral";
      push(
        "momentum",
        parts.join(" · "),
        tone,
        "RSI(14), MACD histogram and session change from stored EOD history; rule-based, not a forecast.",
      );
    }
  }

  // 6. Liquidity
  if (isNum(facts.avgTurnover)) {
    const turnover = Math.max(0, facts.avgTurnover);
    const tone: DecisionTone =
      turnover >= 500_000 ? "good" : turnover >= 200_000 ? "info" : "warn";
    push(
      "liquidity",
      `NPR ${turnover.toLocaleString("en-US", { maximumFractionDigits: 0 })} 5-session avg turnover`,
      tone,
      "Stored 5-session turnover proxy; no live order book, depth or bid-ask exists.",
    );
  } else {
    push(
      "liquidity",
      "Unavailable",
      "neutral",
      "No stored average-turnover input was supplied.",
    );
  }

  // 7. Breakout
  if (facts.breakout === "High" || facts.breakout === "Medium" || facts.breakout === "Low") {
    const tone: DecisionTone =
      facts.breakout === "High" ? "good" : facts.breakout === "Medium" ? "info" : "neutral";
    push(
      "breakout",
      `${facts.breakout} breakout grade`,
      tone,
      "Rule-based breakout classification from stored EOD candles; missing evidence stays Low.",
    );
  } else {
    push(
      "breakout",
      "Unavailable",
      "neutral",
      "No breakout grade was supplied.",
    );
  }

  // 8. Risk
  {
    const riskLevel = riskLevelFor(facts.riskScore);
    const tone: DecisionTone =
      riskLevel === "Low"
        ? "good"
        : riskLevel === "Medium"
          ? "warn"
          : riskLevel === "High"
            ? "bad"
            : "neutral";
    push(
      "risk",
      `${riskLevel} · risk score ${isNum(facts.riskScore) ? round(facts.riskScore, 1).toFixed(1) : "Unknown"}`,
      tone,
      "Risk thresholds: <40 Low, 40–69 Medium, ≥70 High; null risk score is Unknown, never Low.",
    );
  }

  // 9. Swing suitability
  {
    const suitable =
      facts.swingSuitable === true ||
      (facts.swingSuitable !== false &&
        (facts.state === "STRONG_BUY_SETUP" || facts.state === "SWING_SUITABLE"));
    push(
      "swing-suitability",
      suitable ? "Swing-suitable (rule-based)" : "Not swing-suitable",
      suitable ? "good" : "neutral",
      "3–10 session applicability from the rule-based state; horizon countdown uses stored sessions only and no order is placed.",
    );
  }

  // 10. Final signal
  {
    const mapped = FINAL_SIGNAL_BY_STATE[facts.state] ?? FINAL_SIGNAL_BY_STATE.NO_SETUP;
    const value = facts.finalSignal?.value?.trim() || mapped.value;
    const tone = facts.finalSignal?.tone ?? mapped.tone;
    const reason = facts.stateReason?.trim();
    const strategy =
      typeof facts.strategy === "string" && facts.strategy.trim().length > 0
        ? facts.strategy.trim()
        : "none";
    const note =
      facts.finalSignal?.note?.trim() ||
      `${reason ?? `State ${DECISION_STATE_LABELS[facts.state]} by rule precedence.`} Score ${Math.round(clamp(isNum(facts.score) ? facts.score : 0, 0, 100))}/100; strategy ${strategy}; risk ${riskLevelFor(facts.riskScore)}. Rule-based output, not advice; no real order is placed.`;
    push("final-signal", value, tone, note);
  }

  return rows;
}

// ---------------------------------------------------------------------------
// Summary chain (9 items in client order)
// ---------------------------------------------------------------------------

export type SummaryChainKey =
  | "stock-name"
  | "strategy-matched"
  | "entry-zone"
  | "stop-loss"
  | "target-1"
  | "target-2"
  | "risk-reward"
  | "score"
  | "signal-status";

export const SUMMARY_CHAIN_KEYS: readonly SummaryChainKey[] = [
  "stock-name",
  "strategy-matched",
  "entry-zone",
  "stop-loss",
  "target-1",
  "target-2",
  "risk-reward",
  "score",
  "signal-status",
];

export const SUMMARY_CHAIN_LABELS: Record<SummaryChainKey, string> = {
  "stock-name": "Stock Name",
  "strategy-matched": "Strategy Matched",
  "entry-zone": "Entry Zone",
  "stop-loss": "Stop Loss",
  "target-1": "Target 1",
  "target-2": "Target 2",
  "risk-reward": "Risk/Reward",
  score: "Score",
  "signal-status": "Signal Status",
};

export interface SummaryChainItem {
  key: SummaryChainKey;
  label: string;
  value: string;
}

export interface SummaryChainInput {
  symbol: string;
  name: string;
  strategy: string | null;
  entry: number | null;
  entryZone?: { low: number; high: number } | null;
  stop: number | null;
  targets: readonly number[];
  riskReward: number | null;
  score: number;
  state: DecisionState;
}

function priceText(value: number): string {
  return `NPR ${fmt(value, 2)}`;
}

/**
 * Builds the 9-item Decision detail summary chain:
 * Stock Name → Strategy Matched → Entry Zone → Stop Loss → Target 1 →
 * Target 2 → Risk/Reward → Score → Signal Status. Missing levels show
 * "Unavailable" rather than a guessed number.
 */
export function buildSummaryChain(input: SummaryChainInput): SummaryChainItem[] {
  const symbol = normalizeSymbol(input.symbol);
  const name = input.name.trim();
  const strategy =
    typeof input.strategy === "string" && input.strategy.trim().length > 0
      ? input.strategy.trim()
      : null;
  let entryZoneText = "Unavailable";
  if (
    input.entryZone &&
    isNum(input.entryZone.low) &&
    isNum(input.entryZone.high)
  ) {
    const low = Math.min(input.entryZone.low, input.entryZone.high);
    const high = Math.max(input.entryZone.low, input.entryZone.high);
    entryZoneText =
      low === high
        ? priceText(low)
        : `${priceText(low)}–${priceText(high)}`;
  } else if (isNum(input.entry)) {
    entryZoneText = priceText(input.entry);
  }
  const targets = (input.targets ?? []).filter((value): value is number => isNum(value));
  const values: Record<SummaryChainKey, string> = {
    "stock-name": name ? `${name} (${symbol})` : symbol || "Unavailable",
    "strategy-matched": strategy ?? "None detected",
    "entry-zone": entryZoneText,
    "stop-loss": isNum(input.stop) ? priceText(input.stop) : "Unavailable",
    "target-1": targets[0] !== undefined ? priceText(targets[0]) : "Unavailable",
    "target-2": targets[1] !== undefined ? priceText(targets[1]) : "Unavailable",
    "risk-reward":
      isNum(input.riskReward) && input.riskReward > 0
        ? `${round(input.riskReward, 2).toFixed(2)} : 1`
        : "Unavailable",
    score: isNum(input.score)
      ? `${Math.round(clamp(input.score, 0, 100))}/100`
      : "Unavailable",
    "signal-status": DECISION_STATE_LABELS[input.state] ?? input.state,
  };
  return SUMMARY_CHAIN_KEYS.map((key) => ({
    key,
    label: SUMMARY_CHAIN_LABELS[key],
    value: values[key],
  }));
}

// ---------------------------------------------------------------------------
// Swing module helpers (3/5/7/10 stored-session horizons, entry modes, journal)
// ---------------------------------------------------------------------------

export type SwingEntryModeId = "early" | "confirmation" | "pullback" | "breakout" | "retest";
export type SwingEntryModeSelection = SwingEntryModeId | "none";

export const SWING_ENTRY_MODE_IDS: readonly SwingEntryModeId[] = [
  "early",
  "confirmation",
  "pullback",
  "breakout",
  "retest",
];

export interface SwingEntryMode {
  id: SwingEntryModeId;
  label: string;
  description: string;
  active: boolean;
}

const SWING_ENTRY_MODE_DEFS: ReadonlyArray<{
  id: SwingEntryModeId;
  label: string;
  description: string;
}> = [
  {
    id: "early",
    label: "Early",
    description:
      "Manual option near the planned zone before a confirming close; less confirmation, so higher uncertainty.",
  },
  {
    id: "confirmation",
    label: "Confirmation",
    description:
      "Wait for a stored session close that confirms the setup trigger before any manual action.",
  },
  {
    id: "pullback",
    label: "Pullback",
    description:
      "Wait for price to retrace into the planned demand/FVG/retest zone before any manual action.",
  },
  {
    id: "breakout",
    label: "Breakout",
    description:
      "Act on a close through the planned trigger level; no chase is assumed and no order is placed automatically.",
  },
  {
    id: "retest",
    label: "Retest",
    description:
      "Wait for the broken level or zone to be retested and hold before any manual action.",
  },
];

export const SWING_HORIZONS = [3, 5, 7, 10] as const;
export type SwingHorizonSessions = (typeof SWING_HORIZONS)[number];
export type SwingHorizonStatus = "eligible" | "waiting" | "expired" | "unavailable";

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

export interface SwingPlanInput {
  entry: number | null;
  entryZone?: { low: number; high: number } | null;
  stop: number | null;
  targets?: readonly number[] | null;
  confidence?: number | null;
  basis?: string | null;
}

export interface SwingHorizon {
  sessions: SwingHorizonSessions;
  label: string;
  /** Stored session date only once the Nth session exists at/before the current stored session; otherwise null. */
  expiryDate: string | null;
  sessionsRemaining: number | null;
  status: SwingHorizonStatus;
  entryMode: SwingEntryModeSelection;
  note: string;
}

export interface SwingHorizonInput {
  /** Stored session dates (any order; normalized to valid unique ascending YYYY-MM-DD). */
  storedSessions: readonly string[];
  /** Index in normalized stored sessions where the swing setup/plan started. Default last stored session. */
  referenceIndex?: number;
  /** Index in normalized stored sessions of the current/last stored session. Default last. */
  currentIndex?: number;
  /** Decision state controlling eligibility. Default SWING_SUITABLE when entry & stop exist, else WAIT. */
  state?: DecisionState | null;
  entry?: number | null;
  stop?: number | null;
  /** Active entry mode; defaults to confirmation for eligible states, none otherwise. */
  entryMode?: SwingEntryModeId | null;
}

export interface SwingModule {
  plan: SwingPlan;
  entryModes: SwingEntryMode[];
  horizons: SwingHorizon[];
  journalLink: string;
  note: string;
}

export interface SwingModuleInput {
  symbol: string;
  storedSessions: readonly string[];
  referenceIndex?: number;
  currentIndex?: number;
  state?: DecisionState | null;
  entryMode?: SwingEntryModeId | null;
  plan: SwingPlanInput;
}

const SWING_NOTE =
  "Rule-based swing plan from stored EOD sessions only; manual journal/order action by the user is required — no automatic order is placed and future session dates are not forecast.";

function isValidDay(day: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || date < 1 || date > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, date));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === date
  );
}

/** Normalizes stored sessions to valid, unique, ascending YYYY-MM-DD dates. */
export function normalizeStoredSessions(sessions: readonly string[]): string[] {
  const set = new Set<string>();
  for (const raw of sessions) {
    if (typeof raw !== "string") continue;
    const day = raw.trim().slice(0, 10);
    if (isValidDay(day)) set.add(day);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Returns the 5 entry-mode options in client order with `active` on the chosen mode. */
export function buildSwingEntryModes(
  activeMode: SwingEntryModeSelection | null | undefined = null,
): SwingEntryMode[] {
  return SWING_ENTRY_MODE_DEFS.map((mode) => ({
    ...mode,
    active: activeMode === mode.id,
  }));
}

function resolveSwingEntryMode(
  state: DecisionState | null | undefined,
  explicit: SwingEntryModeId | null | undefined,
): SwingEntryModeSelection {
  if (explicit && SWING_ENTRY_MODE_IDS.includes(explicit)) return explicit;
  if (state === "STRONG_BUY_SETUP" || state === "SWING_SUITABLE") return "confirmation";
  return "none";
}

/** Builds the plan levels from supplied geometry; never invents missing levels. */
export function buildSwingPlan(input: SwingPlanInput): SwingPlan {
  const entry = finiteOrNull(input.entry, 2);
  const stop = finiteOrNull(input.stop, 2);
  const targets = (input.targets ?? [])
    .filter((value): value is number => isNum(value))
    .slice(0, 3)
    .map((value) => round(value, 2));
  let entryZoneLow: number | null = null;
  let entryZoneHigh: number | null = null;
  if (
    input.entryZone &&
    isNum(input.entryZone.low) &&
    isNum(input.entryZone.high)
  ) {
    entryZoneLow = round(Math.min(input.entryZone.low, input.entryZone.high), 2);
    entryZoneHigh = round(Math.max(input.entryZone.low, input.entryZone.high), 2);
  } else if (entry !== null) {
    entryZoneLow = entry;
    entryZoneHigh = entry;
  }
  let riskReward: number | null = null;
  const firstTarget = targets[0];
  if (entry !== null && stop !== null && firstTarget !== undefined) {
    const risk = Math.abs(entry - stop);
    const reward = Math.abs(firstTarget - entry);
    const longPlan = firstTarget > entry && stop < entry;
    const shortPlan = firstTarget < entry && stop > entry;
    if (risk > 0 && reward > 0 && (longPlan || shortPlan)) {
      riskReward = round(reward / risk, 2);
    }
  }
  const confidence = isNum(input.confidence)
    ? Math.round(clamp(input.confidence, 0, 100))
    : null;
  const defaultBasis =
    "Derived from the stored setup geometry; entry, stop and targets are rule-based levels from stored EOD candles, not a forecast. No automatic order is placed.";
  const suppliedBasis =
    typeof input.basis === "string" && input.basis.trim().length > 0
      ? input.basis.trim()
      : null;
  const basis =
    (suppliedBasis ?? defaultBasis) +
    (entry === null || stop === null
      ? " Entry or stop is unavailable, so the plan is incomplete."
      : "");
  return {
    entry,
    entryZoneLow,
    entryZoneHigh,
    stop,
    targets,
    riskReward,
    confidence,
    basis,
  };
}

/**
 * Builds the 3/5/7/10 stored-session horizons for a swing plan. Expiry dates
 * are only reported when the Nth session after the setup reference already
 * exists in stored sessions at/before `currentIndex`; future NEPSE session
 * dates are not stored and are left null.
 */
export function buildSwingHorizons(input: SwingHorizonInput): SwingHorizon[] {
  const sessions = normalizeStoredSessions(input.storedSessions);
  const lastIndex = sessions.length - 1;
  const referenceIndex = input.referenceIndex ?? lastIndex;
  const currentIndex = input.currentIndex ?? lastIndex;
  const planComplete = isNum(input.entry) && isNum(input.stop);
  const state = input.state ?? null;
  const activeMode = resolveSwingEntryMode(state, input.entryMode ?? null);

  const unavailable = (reason: string): SwingHorizon[] =>
    SWING_HORIZONS.map((horizon) => ({
      sessions: horizon,
      label: `${horizon} sessions`,
      expiryDate: null,
      sessionsRemaining: null,
      status: "unavailable",
      entryMode: "none",
      note: reason,
    }));

  if (sessions.length === 0) {
    return unavailable(
      "No valid stored EOD sessions were supplied, so no swing horizon can be counted.",
    );
  }
  if (
    !Number.isInteger(referenceIndex) ||
    referenceIndex < 0 ||
    referenceIndex > lastIndex
  ) {
    return unavailable(
      `Setup reference index ${referenceIndex} is outside the ${sessions.length} stored session(s).`,
    );
  }
  if (
    !Number.isInteger(currentIndex) ||
    currentIndex < 0 ||
    currentIndex > lastIndex
  ) {
    return unavailable(
      `Current session index ${currentIndex} is outside the ${sessions.length} stored session(s).`,
    );
  }
  if (currentIndex < referenceIndex) {
    return unavailable(
      "Current stored session precedes the setup reference; horizons cannot be counted.",
    );
  }
  if (!planComplete) {
    return unavailable(
      "Swing plan entry or stop is unavailable; horizons are not counted without a complete plan.",
    );
  }
  if (state === "HIGH_RISK" || state === "AVOID" || state === "NO_SETUP") {
    return unavailable(
      `State ${DECISION_STATE_LABELS[state]} does not support a swing plan.`,
    );
  }

  const elapsed = currentIndex - referenceIndex;
  return SWING_HORIZONS.map((horizon): SwingHorizon => {
    const expiryIndex = referenceIndex + horizon;
    const reached = expiryIndex <= currentIndex && expiryIndex < sessions.length;
    const expiryDate = reached ? sessions[expiryIndex]! : null;
    const expired = elapsed >= horizon;
    const sessionsRemaining = expired ? 0 : horizon - elapsed;
    let status: SwingHorizonStatus;
    let note: string;
    if (expired) {
      status = "expired";
      note = `Expired: ${elapsed} stored session(s) have elapsed since the setup reference; the horizon completed at stored session ${expiryDate ?? "(not in stored range)"}.`;
    } else if (state === "WAIT" || activeMode === "none") {
      status = "waiting";
      note = `Waiting: state ${state ? DECISION_STATE_LABELS[state] : "unspecified"} / entry mode ${activeMode}; ${sessionsRemaining} of ${horizon} stored session(s) remain at the current session. Expiry date is null until the horizon session is stored.`;
    } else {
      status = "eligible";
      note = `Eligible: setup reference is stored session ${referenceIndex}; ${sessionsRemaining} of ${horizon} stored session(s) remain at the current session. Future NEPSE session dates are not stored, so expiryDate stays null until reached.`;
    }
    return {
      sessions: horizon,
      label: `${horizon} sessions`,
      expiryDate,
      sessionsRemaining,
      status,
      entryMode: status === "expired" ? "none" : activeMode,
      note,
    };
  });
}

function journalLinkFor(symbol: string): string {
  const normalized = normalizeSymbol(symbol);
  if (!normalized) return "#/journal";
  return `#/journal?symbol=${encodeURIComponent(normalized)}`;
}

/**
 * Builds the complete Decision detail `swing` object: plan, 5 entry modes,
 * 3/5/7/10 stored-session horizons, journal link and honest note.
 */
export function buildSwingModule(input: SwingModuleInput): SwingModule {
  const plan = buildSwingPlan(input.plan);
  const state = input.state ?? null;
  const activeMode = resolveSwingEntryMode(state, input.entryMode ?? null);
  const entryModes = buildSwingEntryModes(activeMode);
  const horizons =
    plan.entry === null || plan.stop === null
      ? buildSwingHorizons({
          storedSessions: input.storedSessions,
          referenceIndex: input.referenceIndex,
          currentIndex: input.currentIndex,
          state: state ?? "NO_SETUP",
          entry: null,
          stop: null,
          entryMode: input.entryMode ?? null,
        })
      : buildSwingHorizons({
          storedSessions: input.storedSessions,
          referenceIndex: input.referenceIndex,
          currentIndex: input.currentIndex,
          state: state ?? "SWING_SUITABLE",
          entry: plan.entry,
          stop: plan.stop,
          entryMode: input.entryMode ?? null,
        });
  return {
    plan,
    entryModes,
    horizons,
    journalLink: journalLinkFor(input.symbol),
    note: SWING_NOTE,
  };
}
