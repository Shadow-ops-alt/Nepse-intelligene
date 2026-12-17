import { formatNumber } from "../../api";
import type { BadgeTone } from "../../components/ui";
import type {
  DecisionDetailResponse,
  DecisionSide,
  DecisionState,
  DecisionStateInfo,
  DecisionTone,
  ReversalSignal,
  RiskLevel,
  SmartMoneyDetection,
  StrategyPriorityItem,
} from "./types";

// ---------------------------------------------------------------- constants

export const BOARD_PATH = "/api/intelligence/board";

export const DECISION_PATH = "/api/intelligence/decision";

/** Client order of the six decision states. */
export const STATE_ORDER: readonly DecisionState[] = [
  "STRONG_BUY_SETUP",
  "SWING_SUITABLE",
  "WAIT",
  "HIGH_RISK",
  "AVOID",
  "NO_SETUP",
];

/** Client order of the independent risk buckets. */
export const RISK_ORDER: readonly RiskLevel[] = [
  "Low",
  "Medium",
  "High",
  "Unknown",
];

/** Documented no-trade formula: HIGH_RISK + AVOID + NO_SETUP. */
export const NO_TRADE_STATE_IDS: readonly DecisionState[] = [
  "HIGH_RISK",
  "AVOID",
  "NO_SETUP",
];

export const MENU_COUNT = 12;
export const PREDICTION_COUNT = 7;
export const PRIORITY_COUNT = 10;
export const SUMMARY_CHAIN_COUNT = 9;
export const ANALYSIS_COUNT = 10;
export const SMART_MONEY_COUNT = 12;
export const REVERSAL_COUNT = 15;
export const SWING_ENTRY_MODE_COUNT = 5;
export const SWING_HORIZON_COUNT = 4;
export const CHART_STRATEGY_COUNT = 4;

export const BASE_PATTERN_IDS = ["rbr", "dbr", "dbd", "rbd"] as const;

export const PREDICTION_DISCLAIMER = "rule-based ranking, not a forecast";

export const STRATEGY_DISCLAIMER =
  "proposed priority, not a proven win-rate ranking";

export const MANUAL_JOURNAL_NOTE =
  "manual journal only — no automatic order placement";

export const HONESTY_FOOTNOTE =
  "Rule-based and derived from stored free-source EOD data only. Missing inputs are shown as — or Unknown with a reason and are never estimated. Not a forecast, not advice, and no orders are placed.";

export const RISK_RULES: Record<RiskLevel, string> = {
  Low: "risk score < 40",
  Medium: "risk score 40–69",
  High: "risk score ≥ 70",
  Unknown: "risk score not computed (null)",
};

/**
 * Documented derivation from the AI PRO 2 contract. Applied in this order so
 * higher-priority states win. Counts must sum to the number of rows.
 */
export const STATE_DERIVATION_RULES: readonly string[] = [
  "HIGH_RISK — risk level High (risk score ≥ 70; a null risk score stays Unknown and is never treated as Low).",
  "AVOID — verdict SELL WATCH, DISTRIBUTION WATCH or AVOID, or side sell.",
  "STRONG_BUY_SETUP — verdict BUY WATCH, side buy and Trade Quality Score ≥ 65.",
  "SWING_SUITABLE — verdict BUY WATCH or ACCUMULATION WATCH, side buy and Trade Quality Score ≥ 45.",
  "WAIT — side buy (or verdict NEUTRAL with a detected/waiting setup), and not already in a state above.",
  "NO_SETUP — everything else (no setup / neutral).",
];

export const NO_TRADE_FORMULA_TEXT =
  "no-trade = HIGH_RISK + AVOID + NO_SETUP";

/**
 * Fallback labels, descriptions and tones for the six states. Labels and
 * descriptions from the board response take precedence; this only fills a
 * field the response did not carry.
 */
export const DEFAULT_STATE_META: Record<DecisionState, DecisionStateInfo> = {
  STRONG_BUY_SETUP: {
    id: "STRONG_BUY_SETUP",
    label: "Strong buy setup",
    description:
      "Verdict BUY WATCH, buy side and Trade Quality Score ≥ 65, with risk not High.",
    tone: "good",
  },
  SWING_SUITABLE: {
    id: "SWING_SUITABLE",
    label: "Swing suitable",
    description:
      "Verdict BUY WATCH or ACCUMULATION WATCH, buy side and score ≥ 45, and not a Strong buy setup.",
    tone: "info",
  },
  WAIT: {
    id: "WAIT",
    label: "Wait",
    description:
      "Buy side or a neutral detected/waiting setup that does not yet meet a stronger state's rule.",
    tone: "neutral",
  },
  HIGH_RISK: {
    id: "HIGH_RISK",
    label: "High risk",
    description:
      "Risk level High — stored risk score ≥ 70 on the 0–100 scale. Rule state, not a probability.",
    tone: "bad",
  },
  AVOID: {
    id: "AVOID",
    label: "Avoid",
    description:
      "SELL WATCH, DISTRIBUTION WATCH or AVOID verdict, or sell side, and not already High risk.",
    tone: "bad",
  },
  NO_SETUP: {
    id: "NO_SETUP",
    label: "No setup",
    description:
      "No qualifying rule fired — neutral or insufficient evidence for a setup.",
    tone: "neutral",
  },
};

// ---------------------------------------------------------------- text helpers

export function normalizeSymbol(raw: string | null | undefined): string {
  return (raw ?? "").trim().toUpperCase();
}

export function nonEmpty(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed === "" ? null : trimmed;
}

export function humanizeState(state: string): string {
  const words = state.replace(/_/g, " ").toLowerCase().trim();
  if (!words) return "Unknown state";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function sideLabel(side: DecisionSide): string {
  if (side === "buy") return "Buy side";
  if (side === "sell") return "Sell side";
  return "Neutral side";
}

export function biasLabel(bias: "bullish" | "bearish" | "neutral"): string {
  if (bias === "bullish") return "Bullish";
  if (bias === "bearish") return "Bearish";
  return "Neutral";
}

export function detectionStatusLabel(
  status: SmartMoneyDetection["status"],
): string {
  if (status === "detected") return "Detected";
  if (status === "watch") return "Watch";
  return "Absent";
}

export function reversalStatusLabel(
  status: ReversalSignal["status"],
): string {
  if (status === "confirmed") return "Confirmed";
  if (status === "watch") return "Watch";
  return "None";
}

export function entryModeLabel(mode: string): string {
  switch (mode) {
    case "early":
      return "Early";
    case "confirmation":
      return "Confirmation";
    case "pullback":
      return "Pullback";
    case "breakout":
      return "Breakout";
    case "retest":
      return "Retest";
    case "none":
      return "No active mode";
    default:
      return mode || "Unknown";
  }
}

export function strategyStatusLabel(
  status: StrategyPriorityItem["status"],
): string {
  if (status === "measured") return "Measured evidence";
  if (status === "partial") return "Partial evidence";
  return "Priority-only";
}

export function chartStatusLabel(
  status: "detected" | "watch" | "none",
): string {
  if (status === "detected") return "Detected";
  if (status === "watch") return "Watch";
  return "None";
}

// ---------------------------------------------------------------- formatting

/** Prices are stored EOD values; null stays an em dash, never zero. */
export function fmtPrice(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return formatNumber(value, 2);
}

/** 0–100 scores and confidences. */
export function fmtScore(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return formatNumber(value, Number.isInteger(value) ? 0 : 1);
}

/** Whole counts, ranks and priorities. */
export function fmtCount(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  if (Number.isInteger(value)) return value.toLocaleString("en-US");
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtRr(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(2)}×`;
}

export function fmtWinRate(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(1)}%`;
}

export function fmtConfidence(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${fmtScore(value)}/100`;
}

// ---------------------------------------------------------------- tone maps

export function stateMetaFor(state: DecisionState): DecisionStateInfo {
  const known = DEFAULT_STATE_META[state];
  if (known) return known;
  return {
    id: state,
    label: humanizeState(String(state)),
    description: "No rule description was returned for this state.",
    tone: "neutral",
  };
}

/**
 * Merge the response's state metadata over the documented fallback. All six
 * states always have a card; missing response fields are filled with the
 * documented rule text rather than invented descriptions.
 */
export function mergeStateMeta(
  states: DecisionStateInfo[] | null | undefined,
): Record<DecisionState, DecisionStateInfo> {
  const merged: Record<DecisionState, DecisionStateInfo> = {
    ...DEFAULT_STATE_META,
  };
  for (const item of states ?? []) {
    if (!item || !STATE_ORDER.includes(item.id)) continue;
    const fallback = DEFAULT_STATE_META[item.id];
    merged[item.id] = {
      id: item.id,
      label: nonEmpty(item.label) ?? fallback.label,
      description: nonEmpty(item.description) ?? fallback.description,
      tone: item.tone ?? fallback.tone,
    };
  }
  return merged;
}

export function riskLevelTone(level: RiskLevel): DecisionTone {
  if (level === "Low") return "good";
  if (level === "Medium") return "warn";
  if (level === "High") return "bad";
  return "neutral";
}

export function verdictTone(verdict: string): DecisionTone {
  const normalized = verdict.trim().toUpperCase();
  if (normalized === "BUY WATCH" || normalized === "ACCUMULATION WATCH") {
    return "good";
  }
  if (normalized === "DISTRIBUTION WATCH") return "warn";
  if (normalized === "SELL WATCH" || normalized === "AVOID") return "bad";
  return "neutral";
}

export function sideTone(side: DecisionSide): DecisionTone {
  if (side === "buy") return "good";
  if (side === "sell") return "bad";
  return "neutral";
}

export function smartMoneyTone(
  value: "High" | "Medium" | "Low" | "None",
): DecisionTone {
  if (value === "High") return "good";
  if (value === "Medium") return "info";
  return "neutral";
}

export function breakoutTone(value: "High" | "Medium" | "Low"): DecisionTone {
  if (value === "High") return "good";
  if (value === "Medium") return "info";
  return "neutral";
}

/**
 * Rule status tones describe whether a rule fired, not whether the stock is
 * good or bad — direction is carried separately by the bias badge.
 */
export function detectionStatusTone(
  status: SmartMoneyDetection["status"],
): DecisionTone {
  if (status === "detected") return "info";
  if (status === "watch") return "warn";
  return "neutral";
}

export function reversalStatusTone(
  status: ReversalSignal["status"],
): DecisionTone {
  if (status === "confirmed") return "info";
  if (status === "watch") return "warn";
  return "neutral";
}

export function biasTone(bias: "bullish" | "bearish" | "neutral"): DecisionTone {
  if (bias === "bullish") return "good";
  if (bias === "bearish") return "bad";
  return "neutral";
}

export function horizonStatusTone(
  status: "eligible" | "waiting" | "expired" | "unavailable",
): DecisionTone {
  if (status === "eligible") return "good";
  if (status === "waiting") return "warn";
  return "neutral";
}

export function horizonStatusLabel(
  status: "eligible" | "waiting" | "expired" | "unavailable",
): string {
  if (status === "eligible") return "Eligible";
  if (status === "waiting") return "Waiting";
  if (status === "expired") return "Expired";
  return "Unavailable";
}

export function strategyStatusTone(
  status: StrategyPriorityItem["status"],
): DecisionTone {
  if (status === "measured") return "good";
  if (status === "partial") return "warn";
  return "neutral";
}

export function chartStatusTone(
  status: "detected" | "watch" | "none",
): DecisionTone {
  if (status === "detected") return "info";
  if (status === "watch") return "warn";
  return "neutral";
}

export function toneClass(tone: DecisionTone): string {
  return `dec-tone-${tone}`;
}

/** BadgeTone and DecisionTone are the same union; kept explicit for clarity. */
export function badgeTone(tone: DecisionTone): BadgeTone {
  return tone;
}

// ---------------------------------------------------------------- navigation

export function isNotFoundError(error: string | null | undefined): boolean {
  if (!error) return false;
  return /^\s*(404|501)\b/.test(error);
}

/** Normalise a relative app hash such as "#/journal?symbol=NABIL". */
export function toAppHash(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) return "#/";
  if (trimmed.startsWith("#")) return trimmed;
  if (trimmed.startsWith("/")) return `#${trimmed}`;
  return `#/${trimmed}`;
}

export function journalHash(symbol: string, link?: string | null): string {
  const provided = nonEmpty(link);
  if (provided) return toAppHash(provided);
  return `#/journal?symbol=${encodeURIComponent(symbol)}`;
}

export function tradePlanHash(symbol: string): string {
  return `#/trade-plan?symbol=${encodeURIComponent(symbol)}`;
}

// ---------------------------------------------------------------- response guards

/** Safe accessors used by the UI so a malformed/partial response never crashes it. */
export function rowsOf<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

export function boardSymbol(
  detail: DecisionDetailResponse | null | undefined,
): string {
  return normalizeSymbol(detail?.symbol);
}
