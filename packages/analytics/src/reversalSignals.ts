import { rsi } from "./analysis";
import { macd, type PriceBar } from "./quant";
import { analyzeSmc, type SmcAnalysis } from "./smc";
import { analyzeVsa, type VsaSignal } from "./wyckoff";
import { smartTrendlines, type SmartTrendline } from "./structure";
import {
  crossEvents,
  divergences,
  marketStructure,
  obv,
  supportResistanceZones,
  type Divergence,
  type StructureEvent,
  type SupportResistanceZone,
} from "./technicals";

/**
 * Advanced Reversal Signal Engine — all 15 client reversal ids over stored
 * end-of-day candles only.
 *
 * Design rules:
 * - Every id is always returned in client order with an honest
 *   `confirmed` / `watch` / `none` status. Missing inputs or insufficient
 *   candles return `none` with null index/date/price/confidence and a reason.
 * - `confirmed` requires multiple independent stored inputs (for example a
 *   geometric event plus volume, close-location, follow-through, trend
 *   context or an indicator turn). A single clue is at most `watch`.
 * - Everything is deterministic and derived from stored EOD OHLCV. There is
 *   no live order book, depth, bid-ask or order-flow feed. These rules
 *   describe past price/volume behaviour and are not a forecast or advice.
 */

export type ReversalSignalId =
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

export type ReversalSignalStatus = "confirmed" | "watch" | "none";
export type ReversalBias = "bullish" | "bearish" | "neutral";

export interface ReversalSignal {
  id: ReversalSignalId;
  label: string;
  bias: ReversalBias;
  status: ReversalSignalStatus;
  /** Candle index of the evidence session, or null for `none`. */
  index: number | null;
  /** Session date (YYYY-MM-DD) of the evidence session, or null. */
  date: string | null;
  /** Close price of the evidence session, or null. */
  price: number | null;
  /** Rule-based confidence 0–100, or null for `none`. */
  confidence: number | null;
  triggers: string[];
  note: string;
}

export interface ReversalOptions {
  /** Recent sessions for immediate probe/rejection scans. Default 5. */
  recentSessions?: number;
  /** Wider window for sweeps, divergences, structure and exhaustion. Default 10. */
  eventWindow?: number;
  /** Volume baseline and indicator window. Default 20. */
  volumePeriod?: number;
  /** Optional precomputed SMC analysis. */
  smc?: SmcAnalysis | null;
  /** Optional precomputed VSA signals. */
  vsa?: readonly VsaSignal[] | null;
  /** Optional precomputed smart trendlines. */
  trendlines?: readonly SmartTrendline[] | null;
  /** Optional precomputed S/R zones. */
  zones?: readonly SupportResistanceZone[] | null;
}

export interface ReversalSummary {
  confirmed: number;
  watch: number;
}

export const REVERSAL_SIGNAL_IDS: readonly ReversalSignalId[] = [
  "bullish-reversal-early-warning",
  "bearish-reversal-early-warning",
  "failed-breakdown-reversal",
  "failed-breakout-reversal",
  "selling-exhaustion",
  "buying-exhaustion",
  "climax-reversal",
  "rsi-volume-reversal",
  "macd-price-reversal",
  "trendline-reversal",
  "liquidity-sweep-reversal",
  "support-rejection-reversal",
  "divergence-confirmation",
  "market-structure-reversal",
  "failed-auction-reversal",
];

export const REVERSAL_SIGNAL_LABELS: Record<ReversalSignalId, string> = {
  "bullish-reversal-early-warning": "Bullish reversal early warning",
  "bearish-reversal-early-warning": "Bearish reversal early warning",
  "failed-breakdown-reversal": "Failed breakdown reversal",
  "failed-breakout-reversal": "Failed breakout reversal",
  "selling-exhaustion": "Selling exhaustion",
  "buying-exhaustion": "Buying exhaustion",
  "climax-reversal": "Climax reversal",
  "rsi-volume-reversal": "RSI + volume reversal",
  "macd-price-reversal": "MACD + price reversal",
  "trendline-reversal": "Trendline reversal",
  "liquidity-sweep-reversal": "Liquidity sweep reversal",
  "support-rejection-reversal": "Support/resistance rejection reversal",
  "divergence-confirmation": "Divergence confirmation",
  "market-structure-reversal": "Market structure reversal (CHoCH)",
  "failed-auction-reversal": "Failed auction reversal",
};

const MIN_CANDLES = 20;
const DEFAULT_RECENT = 5;
const DEFAULT_EVENT_WINDOW = 10;
const DEFAULT_VOLUME_PERIOD = 20;

type NumSeries = Array<number | null>;

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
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

function dateOf(candle: PriceBar | undefined): string | null {
  if (!candle) return null;
  const day = candle.timestamp.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function closePosition(candle: PriceBar): number {
  const range = candle.high - candle.low;
  return range > 0 ? (candle.close - candle.low) / range : 0.5;
}

function lastDefined(series: NumSeries): number | null {
  for (let index = series.length - 1; index >= 0; index -= 1) {
    const value = series[index];
    if (isNum(value)) return value;
  }
  return null;
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Session volume ÷ mean volume of the prior `period` sessions (excluding itself). */
function volumeRatioAt(
  candles: readonly PriceBar[],
  index: number,
  period: number,
): number | null {
  if (index < period) return null;
  let sum = 0;
  for (let j = index - period; j < index; j += 1) sum += candles[j]!.volume;
  const baseline = sum / period;
  if (!(baseline > 0)) return null;
  return candles[index]!.volume / baseline;
}

/** Mean high−low range of the prior `period` sessions (excluding `index`). */
function averageRangeAt(
  candles: readonly PriceBar[],
  index: number,
  period: number,
): number | null {
  if (index < period) return null;
  let sum = 0;
  for (let j = index - period; j < index; j += 1) {
    const candle = candles[j]!;
    sum += candle.high - candle.low;
  }
  const value = sum / period;
  return value > 0 ? value : null;
}

function priorExtreme(
  candles: readonly PriceBar[],
  index: number,
  period: number,
  side: "high" | "low",
): number | null {
  if (index < period) return null;
  let best = side === "high" ? -Infinity : Infinity;
  for (let j = index - period; j < index; j += 1) {
    const candle = candles[j]!;
    if (side === "high" ? candle.high > best : candle.low < best) {
      best = side === "high" ? candle.high : candle.low;
    }
  }
  return Number.isFinite(best) ? best : null;
}

/** Percent change from `lookback` sessions before `endIndex` to `endIndex`. */
function changePctAt(closes: readonly number[], endIndex: number, lookback: number): number | null {
  const startIndex = endIndex - lookback;
  if (startIndex < 0) return null;
  const start = closes[startIndex]!;
  if (!(start > 0)) return null;
  return ((closes[endIndex]! - start) / start) * 100;
}

/** Percent change ending on the session before `index` (the trend into an event). */
function trendInto(closes: readonly number[], index: number, lookback: number): number | null {
  if (index < lookback + 1) return null;
  const end = closes[index - 1]!;
  const start = closes[index - 1 - lookback]!;
  if (!(start > 0)) return null;
  return ((end - start) / start) * 100;
}

function divergenceBias(type: string): ReversalBias {
  if (type.includes("bullish")) return "bullish";
  if (type.includes("bearish")) return "bearish";
  return "neutral";
}

function isStrongDivergence(type: string): boolean {
  return (
    type === "regular-bullish" ||
    type === "regular-bearish" ||
    type === "exaggerated-bullish" ||
    type === "exaggerated-bearish"
  );
}

interface Context {
  candles: PriceBar[];
  n: number;
  lastIndex: number;
  last: PriceBar;
  closes: number[];
  rsi14: NumSeries;
  macdLine: NumSeries;
  signalLine: NumSeries;
  histogram: NumSeries;
  smc: SmcAnalysis;
  vsa: readonly VsaSignal[];
  trendlines: readonly SmartTrendline[];
  zones: readonly SupportResistanceZone[];
  structure: StructureEvent[];
  rsiDivergences: Divergence[];
  macdDivergences: Divergence[];
  obvDivergences: Divergence[];
  recent: number;
  eventWindow: number;
  volumePeriod: number;
}

function noneSignal(id: ReversalSignalId, reason: string): ReversalSignal {
  return {
    id,
    label: REVERSAL_SIGNAL_LABELS[id],
    bias: "neutral",
    status: "none",
    index: null,
    date: null,
    price: null,
    confidence: null,
    triggers: [],
    note: reason,
  };
}

function buildSignal(
  ctx: Context,
  id: ReversalSignalId,
  status: ReversalSignalStatus,
  bias: ReversalBias,
  index: number,
  confidence: number,
  triggers: string[],
  note: string,
): ReversalSignal {
  const candle = ctx.candles[index];
  return {
    id,
    label: REVERSAL_SIGNAL_LABELS[id],
    bias,
    status,
    index,
    date: dateOf(candle),
    price: candle ? round(candle.close) : null,
    confidence: Math.round(clamp(confidence, 0, 100)),
    triggers,
    note,
  };
}

// ---------------------------------------------------------------------------
// 1–2. Early warnings
// ---------------------------------------------------------------------------

function earlyWarning(ctx: Context, bullish: boolean): ReversalSignal {
  const id: ReversalSignalId = bullish
    ? "bullish-reversal-early-warning"
    : "bearish-reversal-early-warning";
  const note = bullish
    ? "Rule-based oversold/bounce clues from stored EOD RSI, close location and volume; an early warning is not a forecast."
    : "Rule-based overbought/rejection clues from stored EOD RSI, close location and volume; an early warning is not a forecast.";
  const { last, lastIndex } = ctx;
  const rsiNow = ctx.rsi14[lastIndex] ?? null;
  const rsiPrev = ctx.rsi14[lastIndex - 1] ?? null;
  const change20 = changePctAt(ctx.closes, lastIndex, 20);
  const volRatio = volumeRatioAt(ctx.candles, lastIndex, ctx.volumePeriod);
  const pos = closePosition(last);
  const prev = ctx.candles[lastIndex - 1]!;
  const triggers: string[] = [];
  let score = 0;

  const contextMet = bullish
    ? (rsiNow !== null && rsiNow <= 38) || (change20 !== null && change20 <= -3)
    : (rsiNow !== null && rsiNow >= 62) || (change20 !== null && change20 >= 3);
  if (!contextMet) {
    return noneSignal(
      id,
      bullish
        ? `No oversold condition: RSI(14) ${rsiNow === null ? "unavailable" : fmt(rsiNow, 1)} and 20-session change ${change20 === null ? "unavailable" : `${fmt(change20, 1)}%`} are not in oversold/decline territory.`
        : `No overbought condition: RSI(14) ${rsiNow === null ? "unavailable" : fmt(rsiNow, 1)} and 20-session change ${change20 === null ? "unavailable" : `${fmt(change20, 1)}%`} are not in overbought/rally territory.`,
    );
  }

  if (bullish) {
    if (rsiNow !== null && rsiNow <= 38) {
      score += 1;
      triggers.push(`RSI(14) ${fmt(rsiNow, 1)} is oversold (≤38)`);
    }
    if (change20 !== null && change20 <= -3) {
      score += 1;
      triggers.push(`20-session decline of ${fmt(Math.abs(change20), 1)}%`);
    }
    if (rsiNow !== null && rsiPrev !== null && rsiNow > rsiPrev) {
      score += 1;
      triggers.push(`RSI(14) turning up from ${fmt(rsiPrev, 1)} to ${fmt(rsiNow, 1)}`);
    }
    if (last.close > last.open && pos >= 0.5) {
      score += 1;
      triggers.push(
        `Bullish candle closed in the upper ${fmt((1 - pos) * 100, 0)}% of its range`,
      );
    }
    if (last.close > prev.high) {
      score += 1;
      triggers.push(`Close ${fmt(last.close)} above the prior session high ${fmt(prev.high)}`);
    }
    if (volRatio !== null && volRatio >= 1.3 && last.close > last.open) {
      score += 1;
      triggers.push(`Up-session volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
    }
    if (hasRecentDivergence(ctx.rsiDivergences, ctx, "bullish")) {
      score += 1;
      triggers.push("Recent regular bullish RSI divergence");
    }
  } else {
    if (rsiNow !== null && rsiNow >= 62) {
      score += 1;
      triggers.push(`RSI(14) ${fmt(rsiNow, 1)} is overbought (≥62)`);
    }
    if (change20 !== null && change20 >= 3) {
      score += 1;
      triggers.push(`20-session rally of ${fmt(change20, 1)}%`);
    }
    if (rsiNow !== null && rsiPrev !== null && rsiNow < rsiPrev) {
      score += 1;
      triggers.push(`RSI(14) turning down from ${fmt(rsiPrev, 1)} to ${fmt(rsiNow, 1)}`);
    }
    if (last.close < last.open && pos <= 0.5) {
      score += 1;
      triggers.push(
        `Bearish candle closed in the lower ${fmt(pos * 100, 0)}% of its range`,
      );
    }
    if (last.close < prev.low) {
      score += 1;
      triggers.push(`Close ${fmt(last.close)} below the prior session low ${fmt(prev.low)}`);
    }
    if (volRatio !== null && volRatio >= 1.3 && last.close < last.open) {
      score += 1;
      triggers.push(`Down-session volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
    }
    if (hasRecentDivergence(ctx.rsiDivergences, ctx, "bearish")) {
      score += 1;
      triggers.push("Recent regular bearish RSI divergence");
    }
  }

  const status: ReversalSignalStatus =
    score >= 4 ? "confirmed" : score >= 2 ? "watch" : "none";
  if (status === "none") {
    return noneSignal(
      id,
      `Only one early clue (${triggers[0] ?? "oversold/overbought context"}) is present; at least two are required even for a watch.`,
    );
  }
  return buildSignal(
    ctx,
    id,
    status,
    bullish ? "bullish" : "bearish",
    lastIndex,
    35 + score * 9,
    triggers,
    note,
  );
}

function hasRecentDivergence(
  divergencesList: readonly Divergence[],
  ctx: Context,
  bias: "bullish" | "bearish",
): boolean {
  return divergencesList.some((divergence) => {
    const confirmIndex = Math.min(ctx.lastIndex, divergence.toIndex + 3);
    return (
      divergenceBias(divergence.type) === bias &&
      isStrongDivergence(divergence.type) &&
      ctx.lastIndex - confirmIndex <= ctx.eventWindow
    );
  });
}

// ---------------------------------------------------------------------------
// 3–4. Failed breakdown / failed breakout
// ---------------------------------------------------------------------------

function failedBreak(
  ctx: Context,
  bullish: boolean,
): ReversalSignal {
  const id: ReversalSignalId = bullish
    ? "failed-breakdown-reversal"
    : "failed-breakout-reversal";
  const note = bullish
    ? "Failed breakdown: a wick below the prior 20-session low reclaimed, with stored close/volume confirmation; rule-based, not a forecast."
    : "Failed breakout: a wick above the prior 20-session high rejected, with stored close/volume confirmation; rule-based, not a forecast.";
  const { candles, lastIndex, recent } = ctx;
  const from = Math.max(20, lastIndex - recent + 1);
  let confirmed: { index: number; supporting: number; triggers: string[] } | null = null;
  let watch: { index: number; supporting: number; triggers: string[] } | null = null;

  for (let index = lastIndex; index >= from; index -= 1) {
    const candle = candles[index]!;
    const prev = candles[index - 1]!;
    const prior = priorExtreme(candles, index, 20, bullish ? "low" : "high");
    if (prior === null) continue;
    const base = bullish
      ? candle.low < prior && candle.close > prior
      : candle.high > prior && candle.close < prior;
    if (!base) continue;
    const supportingTriggers: string[] = [];
    const pos = closePosition(candle);
    if (bullish ? pos >= 0.55 : pos <= 0.45) {
      supportingTriggers.push(
        `Close at ${fmt(pos * 100, 0)}% of the session range (${bullish ? "upper" : "lower"} half)`,
      );
    }
    const volRatio = volumeRatioAt(candles, index, ctx.volumePeriod);
    if (volRatio !== null && volRatio >= 1.2) {
      supportingTriggers.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
    }
    if (bullish ? candle.close > prev.close : candle.close < prev.close) {
      supportingTriggers.push(`Close ${bullish ? "above" : "below"} the prior close ${fmt(prev.close)}`);
    }
    const rsiAt = ctx.rsi14[index] ?? null;
    const trend = trendInto(ctx.closes, index, 20);
    if (
      bullish
        ? (rsiAt !== null && rsiAt <= 45) || (trend !== null && trend <= -3)
        : (rsiAt !== null && rsiAt >= 55) || (trend !== null && trend >= 3)
    ) {
      supportingTriggers.push(
        rsiAt !== null
          ? `RSI(14) ${fmt(rsiAt, 1)} at the probe`
          : `Prior 20-session ${bullish ? "decline" : "rally"} ${fmt(Math.abs(trend ?? 0), 1)}%`,
      );
    }
    const triggers = [
      bullish
        ? `Wick below the prior 20-session low ${fmt(prior)} reclaimed with close ${fmt(candle.close)}`
        : `Wick above the prior 20-session high ${fmt(prior)} rejected with close ${fmt(candle.close)}`,
      ...supportingTriggers,
    ];
    const candidate = { index, supporting: supportingTriggers.length, triggers };
    if (candidate.supporting >= 2) {
      confirmed = candidate;
      break;
    }
    if (!watch) watch = candidate;
  }

  const chosen = confirmed ?? watch;
  if (!chosen) {
    return noneSignal(
      id,
      `No session in the last ${recent} probed beyond the prior 20-session ${bullish ? "low" : "high"} and closed back inside.`,
    );
  }
  const status: ReversalSignalStatus = chosen.supporting >= 2 ? "confirmed" : "watch";
  const confidence =
    status === "confirmed" ? 55 + Math.min(30, chosen.supporting * 9) : 42 + chosen.supporting * 4;
  return buildSignal(
    ctx,
    id,
    status,
    bullish ? "bullish" : "bearish",
    chosen.index,
    confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 5–6. Selling / buying exhaustion
// ---------------------------------------------------------------------------

function exhaustion(ctx: Context, bullish: boolean): ReversalSignal {
  const id: ReversalSignalId = bullish ? "selling-exhaustion" : "buying-exhaustion";
  const note = bullish
    ? "Selling exhaustion is an EOD volume/close-location proxy for possible seller depletion; no live order flow is stored and it is not a forecast."
    : "Buying exhaustion is an EOD volume/close-location proxy for possible buyer depletion; no live order flow is stored and it is not a forecast.";
  const { candles, lastIndex, last, eventWindow } = ctx;
  const from = Math.max(20, lastIndex - eventWindow + 1);
  let confirmed: { index: number; triggers: string[]; score: number } | null = null;
  let watch: { index: number; triggers: string[]; score: number } | null = null;

  for (let index = lastIndex; index >= from; index -= 1) {
    const candle = candles[index]!;
    const prev = candles[index - 1]!;
    const volRatio = volumeRatioAt(candles, index, ctx.volumePeriod);
    if (volRatio === null || volRatio < 1.8) continue;
    const pos = closePosition(candle);
    const downSession = candle.close < candle.open || candle.close < prev.close;
    const upSession = candle.close > candle.open || candle.close > prev.close;
    if (bullish && !downSession) continue;
    if (!bullish && !upSession) continue;
    if (bullish ? pos < 0.45 : pos > 0.55) continue;

    const rsiAt = ctx.rsi14[index] ?? null;
    const trend = trendInto(ctx.closes, index, 20);
    const contextMet = bullish
      ? (rsiAt !== null && rsiAt <= 40) || (trend !== null && trend <= -4)
      : (rsiAt !== null && rsiAt >= 60) || (trend !== null && trend >= 4);
    const followThrough = bullish
      ? index < lastIndex && last.close >= candle.close
      : index < lastIndex && last.close <= candle.close;
    const supporting: string[] = [];
    if (contextMet) {
      supporting.push(
        rsiAt !== null
          ? `RSI(14) ${fmt(rsiAt, 1)} at the climactic session`
          : `Prior 20-session ${bullish ? "decline" : "rally"} ${fmt(Math.abs(trend ?? 0), 1)}%`,
      );
    }
    if (bullish ? pos >= 0.55 : pos <= 0.45) {
      supporting.push(`Closed at ${fmt(pos * 100, 0)}% of the range, off the ${bullish ? "low" : "high"}`);
    }
    if (volRatio >= 2.5) {
      supporting.push(`Volume ${fmt(volRatio)}× average`);
    }
    if (followThrough) {
      supporting.push(`Subsequent close ${fmt(last.close)} held ${bullish ? "above" : "below"} the exhaustion close`);
    }
    const triggers = [
      `${bullish ? "Down" : "Up"} session on ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average volume`,
      ...supporting,
    ];
    const candidate = { index, triggers, score: supporting.length };
    if (contextMet && followThrough) {
      confirmed = candidate;
      break;
    }
    if (!watch) watch = candidate;
  }

  const chosen = confirmed ?? watch;
  if (!chosen) {
    return noneSignal(
      id,
      `No ${bullish ? "down" : "up"} session with ≥1.8× average volume that closed back off its ${bullish ? "low" : "high"} within the last ${eventWindow} stored sessions.`,
    );
  }
  const status: ReversalSignalStatus = confirmed ? "confirmed" : "watch";
  return buildSignal(
    ctx,
    id,
    status,
    bullish ? "bullish" : "bearish",
    chosen.index,
    status === "confirmed" ? 60 + Math.min(20, chosen.score * 6) : 42 + Math.min(10, chosen.score * 4),
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 7. Climax reversal
// ---------------------------------------------------------------------------

function climaxReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "climax-reversal";
  const note =
    "Climax reversal is a rule-based wide-bar/high-volume exhaustion pattern in stored EOD data; it can fail and is not a forecast.";
  const { candles, lastIndex, last, eventWindow } = ctx;
  const from = Math.max(22, lastIndex - eventWindow + 1);
  let confirmed: { index: number; bias: "bullish" | "bearish"; triggers: string[]; confidence: number } | null = null;
  let watch: { index: number; bias: "bullish" | "bearish"; triggers: string[]; confidence: number } | null = null;

  const evaluate = (index: number, bias: "bullish" | "bearish", trendPct: number, volRatio: number, rangeRatio: number) => {
    const candle = candles[index]!;
    const pos = closePosition(candle);
    const followThrough =
      bias === "bullish"
        ? index < lastIndex && last.close >= candle.close
        : index < lastIndex && last.close <= candle.close;
    const extreme = bias === "bullish" ? pos >= 0.6 : pos <= 0.4;
    const supporting = [
      followThrough,
      extreme,
      volRatio >= 2.5,
      Math.abs(trendPct) >= 4,
    ].filter(Boolean).length;
    const triggers = [
      `Wide bar range ${fmt(rangeRatio)}× the prior 20-session average range`,
      `Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`,
      `Prior 20-session ${trendPct < 0 ? "drop" : "rally"} of ${fmt(Math.abs(trendPct), 1)}%`,
      `Close at ${fmt(pos * 100, 0)}% of the range`,
    ];
    if (followThrough) {
      triggers.push(`Follow-through close ${fmt(last.close)}`);
    }
    const entry = {
      index,
      bias,
      triggers,
      confidence: followThrough && supporting >= 2 ? 58 + Math.min(24, supporting * 7) : 46 + supporting * 3,
    };
    if (followThrough && supporting >= 2) {
      if (!confirmed) confirmed = entry;
    } else if (!watch) {
      watch = entry;
    }
  };

  for (let index = lastIndex; index >= from; index -= 1) {
    const candle = candles[index]!;
    const avgRange = averageRangeAt(candles, index, 20);
    const volRatio = volumeRatioAt(candles, index, ctx.volumePeriod);
    if (avgRange === null || volRatio === null) continue;
    const range = candle.high - candle.low;
    const rangeRatio = range / avgRange;
    if (rangeRatio < 1.8 || volRatio < 2.0) continue;
    const trendPct = trendInto(ctx.closes, index, 20);
    if (trendPct === null) continue;
    const pos = closePosition(candle);
    if (trendPct <= -2 && pos >= 0.5) {
      evaluate(index, "bullish", trendPct, volRatio, rangeRatio);
    } else if (trendPct >= 2 && pos <= 0.5) {
      evaluate(index, "bearish", trendPct, volRatio, rangeRatio);
    }
  }

  // VSA climactic-volume fallback when direct geometry did not qualify.
  if (!confirmed && !watch) {
    const vsaClimax = ctx.vsa
      .filter(
        (signal) =>
          signal.type === "climactic-volume" &&
          signal.bias !== "neutral" &&
          lastIndex - signal.index <= eventWindow,
      )
      .sort((a, b) => b.index - a.index)[0];
    if (vsaClimax) {
      const bias: "bullish" | "bearish" = vsaClimax.bias === "bullish" ? "bullish" : "bearish";
      const candle = candles[vsaClimax.index]!;
      const followThrough =
        bias === "bullish"
          ? vsaClimax.index < lastIndex && last.close >= candle.close
          : vsaClimax.index < lastIndex && last.close <= candle.close;
      const entry = {
        index: vsaClimax.index,
        bias,
        triggers: [vsaClimax.description, `Volume ${fmt(vsaClimax.volumeRatio)}× average`],
        confidence: followThrough ? 60 : 46,
      };
      if (followThrough) confirmed = entry;
      else watch = entry;
    }
  }

  const chosen = confirmed ?? watch;
  if (!chosen) {
    return noneSignal(
      id,
      `No wide (≥1.8× average range) high-volume (≥2× average) session at a 20-session trend extreme within the last ${eventWindow} stored sessions.`,
    );
  }
  const status: ReversalSignalStatus = confirmed ? "confirmed" : "watch";
  return buildSignal(
    ctx,
    id,
    status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 8. RSI + volume reversal
// ---------------------------------------------------------------------------

interface ReversalCandidate {
  bias: "bullish" | "bearish";
  status: "confirmed" | "watch";
  index: number;
  confidence: number;
  triggers: string[];
}

function pickCandidate(candidates: readonly ReversalCandidate[]): ReversalCandidate | null {
  if (candidates.length === 0) return null;
  return [...candidates].sort(
    (a, b) =>
      (a.status === "confirmed" ? 0 : 1) - (b.status === "confirmed" ? 0 : 1) ||
      b.confidence - a.confidence ||
      b.index - a.index,
  )[0]!;
}

function rsiVolumeReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "rsi-volume-reversal";
  const note =
    "RSI divergence or threshold reclaim combined with stored volume confirmation; rule-based EOD indicator evidence, not a forecast.";
  const { lastIndex, last, volumePeriod, eventWindow } = ctx;
  const volRatio = volumeRatioAt(ctx.candles, lastIndex, volumePeriod);
  const volumeConfirmed = volRatio !== null && volRatio >= 1.2;
  const volumeTrigger =
    volRatio !== null && volRatio >= 1.2
      ? `Latest volume ${fmt(volRatio)}× the ${volumePeriod}-session average`
      : null;
  const candidates: ReversalCandidate[] = [];

  for (const divergence of ctx.rsiDivergences) {
    const confirmIndex = Math.min(lastIndex, divergence.toIndex + 3);
    if (lastIndex - confirmIndex > eventWindow) continue;
    const bias = divergenceBias(divergence.type);
    if (bias === "neutral") continue;
    const strong = isStrongDivergence(divergence.type);
    const triggers = [
      `RSI(14) ${divergence.type} divergence between swings ${divergence.fromIndex} and ${divergence.toIndex} (confirmed at session ${confirmIndex})`,
    ];
    if (volumeTrigger) triggers.push(volumeTrigger);
    candidates.push({
      bias,
      status: strong && volumeConfirmed ? "confirmed" : "watch",
      index: confirmIndex,
      confidence: strong && volumeConfirmed ? 68 + (divergence.type.startsWith("exaggerated") ? 4 : 0) : 46,
      triggers,
    });
  }

  // RSI reclaiming 30 from below / rejecting 70 from above on expanding volume.
  for (const cross of crossEvents(ctx.rsi14, 30)) {
    if (cross.direction !== "up" || cross.index < lastIndex - 2) continue;
    const ratio = volumeRatioAt(ctx.candles, cross.index, volumePeriod);
    const triggers = [`RSI(14) crossed back above 30 at session ${cross.index}`];
    if (ratio !== null && ratio >= 1.3) triggers.push(`Volume ${fmt(ratio)}× average at the cross`);
    candidates.push({
      bias: "bullish",
      status: ratio !== null && ratio >= 1.3 ? "confirmed" : "watch",
      index: cross.index,
      confidence: ratio !== null && ratio >= 1.3 ? 65 : 44,
      triggers,
    });
  }
  for (const cross of crossEvents(ctx.rsi14, 70)) {
    if (cross.direction !== "down" || cross.index < lastIndex - 2) continue;
    const ratio = volumeRatioAt(ctx.candles, cross.index, volumePeriod);
    const triggers = [`RSI(14) crossed back below 70 at session ${cross.index}`];
    if (ratio !== null && ratio >= 1.3) triggers.push(`Volume ${fmt(ratio)}× average at the cross`);
    candidates.push({
      bias: "bearish",
      status: ratio !== null && ratio >= 1.3 ? "confirmed" : "watch",
      index: cross.index,
      confidence: ratio !== null && ratio >= 1.3 ? 65 : 44,
      triggers,
    });
  }

  const rsiNow = ctx.rsi14[lastIndex] ?? null;
  const rsiPrev = ctx.rsi14[lastIndex - 1] ?? null;
  if (rsiNow !== null && rsiPrev !== null) {
    if (rsiNow <= 32 && rsiNow > rsiPrev) {
      const triggers = [`RSI(14) ${fmt(rsiNow, 1)} oversold and turning up from ${fmt(rsiPrev, 1)}`];
      if (volumeTrigger) triggers.push(volumeTrigger);
      candidates.push({
        bias: "bullish",
        status: volumeConfirmed ? "confirmed" : "watch",
        index: lastIndex,
        confidence: volumeConfirmed ? 62 : 44,
        triggers,
      });
    }
    if (rsiNow >= 68 && rsiNow < rsiPrev) {
      const triggers = [`RSI(14) ${fmt(rsiNow, 1)} overbought and turning down from ${fmt(rsiPrev, 1)}`];
      if (volumeTrigger) triggers.push(volumeTrigger);
      candidates.push({
        bias: "bearish",
        status: volumeConfirmed ? "confirmed" : "watch",
        index: lastIndex,
        confidence: volumeConfirmed ? 62 : 44,
        triggers,
      });
    }
  }

  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(
      id,
      `No recent RSI divergence, RSI 30/70 reclaim or oversold/overbought turn within the last ${eventWindow} stored sessions.`,
    );
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 9. MACD + price reversal
// ---------------------------------------------------------------------------

function macdPriceReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "macd-price-reversal";
  const note =
    "MACD/price divergence or MACD signal cross filtered by RSI context over stored EOD closes; indicator signals can fail and are not a forecast.";
  const { lastIndex, last } = ctx;
  const histNow = ctx.histogram[lastIndex] ?? null;
  const histPrev = ctx.histogram[lastIndex - 1] ?? null;
  const candidates: ReversalCandidate[] = [];

  for (const divergence of ctx.macdDivergences) {
    const confirmIndex = Math.min(lastIndex, divergence.toIndex + 3);
    if (lastIndex - confirmIndex > ctx.eventWindow) continue;
    const bias = divergenceBias(divergence.type);
    if (bias === "neutral") continue;
    const strong = isStrongDivergence(divergence.type);
    const turn =
      histNow !== null && histPrev !== null
        ? bias === "bullish"
          ? histNow > histPrev
          : histNow < histPrev
        : false;
    const triggers = [
      `MACD ${divergence.type} divergence between swings ${divergence.fromIndex} and ${divergence.toIndex} (confirmed at session ${confirmIndex})`,
    ];
    if (turn && histNow !== null && histPrev !== null) {
      triggers.push(`MACD histogram turning ${bias} from ${fmt(histPrev, 4)} to ${fmt(histNow, 4)}`);
    }
    candidates.push({
      bias,
      status: strong && turn ? "confirmed" : "watch",
      index: confirmIndex,
      confidence: strong && turn ? 68 : 44,
      triggers,
    });
  }

  for (const cross of crossEvents(ctx.macdLine, ctx.signalLine)) {
    if (cross.index < lastIndex - 5) continue;
    const age = lastIndex - cross.index;
    const bias = cross.direction === "up" ? "bullish" : "bearish";
    const rsiAt = ctx.rsi14[cross.index] ?? null;
    if (rsiAt === null) continue;
    if (bias === "bullish" ? rsiAt > 52 : rsiAt < 48) continue;
    const crossClose = ctx.closes[cross.index]!;
    const followThrough =
      bias === "bullish"
        ? last.close > crossClose && last.close >= last.open
        : last.close < crossClose && last.close <= last.open;
    const triggers = [
      `MACD line crossed ${cross.direction === "up" ? "above" : "below"} its signal at session ${cross.index}`,
      `RSI(14) ${fmt(rsiAt, 1)} at the cross`,
    ];
    if (followThrough) {
      triggers.push(`Close ${fmt(last.close)} held ${bias === "bullish" ? "above" : "below"} the cross close ${fmt(crossClose)}`);
    }
    candidates.push({
      bias,
      status: age <= 3 && followThrough ? "confirmed" : "watch",
      index: cross.index,
      confidence: age <= 3 && followThrough ? 62 : 42,
      triggers,
    });
  }

  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(
      id,
      `No recent MACD/price divergence and no MACD signal cross with matching RSI context within the last ${ctx.eventWindow} stored sessions.`,
    );
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 10. Trendline reversal
// ---------------------------------------------------------------------------

function trendlineReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "trendline-reversal";
  const note =
    "Trendline touch/reclaim from fitted stored EOD swing pivots; rule-based geometry, not a forecast.";
  const { last, lastIndex } = ctx;
  const volRatio = volumeRatioAt(ctx.candles, lastIndex, ctx.volumePeriod);
  const volumeConfirmed = volRatio !== null && volRatio >= 1.2;
  const candidates: ReversalCandidate[] = [];

  for (const line of ctx.trendlines) {
    if (line.touches < 2) continue;
    const recentBreak =
      line.broken &&
      line.breakIndex !== null &&
      lastIndex - line.breakIndex <= 3;
    let actionable = false;
    let action = "";
    if (line.kind === "support") {
      const hold =
        !line.broken &&
        line.nearPrice &&
        last.close >= line.currentPrice &&
        last.close > last.open;
      const reclaim = recentBreak && last.close > line.currentPrice;
      if (hold) {
        actionable = true;
        action = `Close ${fmt(last.close)} rejected the support line at ${fmt(line.currentPrice)}`;
      } else if (reclaim) {
        actionable = true;
        action = `Support line at ${fmt(line.currentPrice)} was reclaimed after a recent break (session ${line.breakIndex})`;
      }
    } else {
      const hold =
        !line.broken &&
        line.nearPrice &&
        last.close <= line.currentPrice &&
        last.close < last.open;
      const reclaim = recentBreak && last.close < line.currentPrice;
      if (hold) {
        actionable = true;
        action = `Close ${fmt(last.close)} rejected the resistance line at ${fmt(line.currentPrice)}`;
      } else if (reclaim) {
        actionable = true;
        action = `Resistance line at ${fmt(line.currentPrice)} was reclaimed to the downside after a recent break (session ${line.breakIndex})`;
      }
    }
    if (!actionable) continue;
    const triggers = [
      `${line.kind === "support" ? "Support" : "Resistance"} trendline with ${line.touches} stored touches projected at ${fmt(line.currentPrice)}`,
      action,
    ];
    if (volumeConfirmed && volRatio !== null) {
      triggers.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
    }
    const bias: "bullish" | "bearish" = line.kind === "support" ? "bullish" : "bearish";
    candidates.push({
      bias,
      status: volumeConfirmed ? "confirmed" : "watch",
      index: lastIndex,
      confidence: volumeConfirmed
        ? 55 + Math.min(18, line.touches * 4) + 5
        : 42 + Math.min(10, line.touches * 2),
      triggers,
    });
  }

  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(
      id,
      "No support/resistance trendline with at least two stored touches is being rejected or reclaimed near the last close.",
    );
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 11. Liquidity sweep reversal
// ---------------------------------------------------------------------------

function liquiditySweepReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "liquidity-sweep-reversal";
  const note =
    "Wick-through-and-reclaim of a confirmed swing in stored EOD candles; a geometric sweep label, not live liquidity data and not a forecast.";
  const { candles, lastIndex, eventWindow } = ctx;
  const candidates: ReversalCandidate[] = [];
  const sweeps = ctx.smc.sweeps
    .filter((sweep) => lastIndex - sweep.index <= eventWindow && sweep.index >= 0)
    .sort((a, b) => b.index - a.index);
  for (const sweep of sweeps) {
    const candle = candles[sweep.index]!;
    const age = lastIndex - sweep.index;
    const bias: "bullish" | "bearish" = sweep.kind === "bullish" ? "bullish" : "bearish";
    const volRatio = volumeRatioAt(candles, sweep.index, ctx.volumePeriod);
    const volumeConfirmed = volRatio !== null && volRatio >= 1.2;
    const pos = closePosition(candle);
    const positionConfirmed = bias === "bullish" ? pos >= 0.6 : pos <= 0.4;
    const triggers = [
      `${bias === "bullish" ? "Sell-side" : "Buy-side"} liquidity swept at ${fmt(sweep.level)} (wick extreme ${fmt(sweep.extreme)}) and closed back inside`,
      `Close at ${fmt(pos * 100, 0)}% of the sweep session range`,
    ];
    if (volRatio !== null && volRatio >= 1.2) {
      triggers.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
    }
    const fresh = age <= 3;
    const supporting = (volumeConfirmed ? 1 : 0) + (positionConfirmed ? 1 : 0) + (fresh ? 1 : 0);
    candidates.push({
      bias,
      status: fresh && supporting >= 2 ? "confirmed" : "watch",
      index: sweep.index,
      confidence: fresh && supporting >= 2 ? 55 + supporting * 7 : 42 + supporting * 3,
      triggers,
    });
  }
  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(
      id,
      `No sweep of a confirmed swing with a close back inside within the last ${eventWindow} stored sessions.`,
    );
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 12. Support / resistance rejection reversal
// ---------------------------------------------------------------------------

function supportRejectionReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "support-rejection-reversal";
  const note =
    "Support/resistance zone rejection from clustered stored swing pivots; rule-based geometry, not a forecast.";
  const { candles, lastIndex, recent } = ctx;
  if (ctx.zones.length === 0) {
    return noneSignal(
      id,
      "No clustered support/resistance zones were found in the stored lookback.",
    );
  }
  const from = Math.max(1, lastIndex - recent + 1);
  interface ZoneCandidate {
    zone: SupportResistanceZone;
    index: number;
    supporting: string[];
    triggers: string[];
  }
  const candidates: ZoneCandidate[] = [];

  for (const zone of ctx.zones) {
    for (let index = lastIndex; index >= from; index -= 1) {
      const candle = candles[index]!;
      const prev = candles[index - 1]!;
      const pos = closePosition(candle);
      const volRatio = volumeRatioAt(candles, index, ctx.volumePeriod);
      let touched = false;
      let rejected = false;
      const supporting: string[] = [];
      if (zone.kind === "support") {
        touched =
          candle.low <= zone.high * 1.005 &&
          candle.high >= zone.low &&
          candle.low >= zone.low * 0.98;
        rejected = candle.close >= zone.mid && (candle.close > candle.open || pos >= 0.5);
        if (!touched || !rejected) continue;
        if (volRatio !== null && volRatio >= 1.2) {
          supporting.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
        }
        if (candle.close > candle.open) supporting.push("Bullish close at the zone");
        if (candle.close > prev.close) supporting.push(`Close above the prior close ${fmt(prev.close)}`);
        if (zone.touches >= 3) supporting.push(`${zone.touches} stored touches strengthen the zone`);
        if (candle.close >= zone.high) supporting.push("Closed above the zone's upper edge");
      } else {
        touched =
          candle.high >= zone.low * 0.995 &&
          candle.high <= zone.high * 1.02 &&
          candle.low <= zone.high;
        rejected = candle.close <= zone.mid && (candle.close < candle.open || pos <= 0.5);
        if (!touched || !rejected) continue;
        if (volRatio !== null && volRatio >= 1.2) {
          supporting.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
        }
        if (candle.close < candle.open) supporting.push("Bearish close at the zone");
        if (candle.close < prev.close) supporting.push(`Close below the prior close ${fmt(prev.close)}`);
        if (zone.touches >= 3) supporting.push(`${zone.touches} stored touches strengthen the zone`);
        if (candle.close <= zone.low) supporting.push("Closed below the zone's lower edge");
      }
      const triggers = [
        `${zone.kind === "support" ? "Support" : "Resistance"} zone [${fmt(zone.low)}, ${fmt(zone.high)}] with ${zone.touches} stored touches (mid ${fmt(zone.mid)})`,
        `Session ${index} wick tested the zone and closed at ${fmt(candle.close)}`,
        ...supporting,
      ];
      candidates.push({ zone, index, supporting, triggers });
      break;
    }
  }

  if (candidates.length === 0) {
    return noneSignal(
      id,
      `No stored support/resistance zone was tested and rejected within the last ${recent} sessions.`,
    );
  }
  const sorted = candidates.sort((a, b) => {
    const statusA = a.supporting.length >= 2 ? 0 : 1;
    const statusB = b.supporting.length >= 2 ? 0 : 1;
    return statusA - statusB || b.index - a.index || b.supporting.length - a.supporting.length;
  });
  const chosen = sorted[0]!;
  const confirmed = chosen.supporting.length >= 2;
  const bias: "bullish" | "bearish" = chosen.zone.kind === "support" ? "bullish" : "bearish";
  return buildSignal(
    ctx,
    id,
    confirmed ? "confirmed" : "watch",
    bias,
    chosen.index,
    confirmed ? 50 + chosen.supporting.length * 9 : 42 + chosen.supporting.length * 4,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 13. Divergence confirmation
// ---------------------------------------------------------------------------

function divergenceConfirmation(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "divergence-confirmation";
  const note =
    "RSI/OBV divergence with stored price confirmation; indicator divergences can fail and are not a forecast.";
  const { last, lastIndex, closes } = ctx;
  const candidates: Array<ReversalCandidate & { confirmIndex: number }> = [];

  const addDivergences = (
    list: readonly Divergence[],
    source: "RSI(14)" | "OBV",
  ) => {
    for (const divergence of list) {
      const confirmIndex = Math.min(lastIndex, divergence.toIndex + 3);
      if (lastIndex - confirmIndex > ctx.eventWindow) continue;
      const bias = divergenceBias(divergence.type);
      if (bias === "neutral") continue;
      const strong = isStrongDivergence(divergence.type);
      const swingClose = closes[divergence.toIndex]!;
      const lastCandle = ctx.candles[lastIndex]!;
      const priceConfirmation =
        bias === "bullish"
          ? last.close > swingClose &&
            (last.close > lastCandle.open || last.close > closes[lastIndex - 1]!)
          : last.close < swingClose &&
            (last.close < lastCandle.open || last.close < closes[lastIndex - 1]!);
      const triggers = [
        `${source} ${divergence.type} divergence between swings ${divergence.fromIndex} and ${divergence.toIndex} (confirmed at session ${confirmIndex})`,
      ];
      if (priceConfirmation) {
        triggers.push(
          `Price confirmation: close ${fmt(last.close)} is ${bias === "bullish" ? "above" : "below"} the swing close ${fmt(swingClose)}`,
        );
      }
      const otherBiasMatches =
        source === "RSI(14)"
          ? ctx.obvDivergences.some(
              (other) =>
                divergenceBias(other.type) === bias &&
                lastIndex - Math.min(lastIndex, other.toIndex + 3) <= ctx.eventWindow,
            )
          : ctx.rsiDivergences.some(
              (other) =>
                divergenceBias(other.type) === bias &&
                lastIndex - Math.min(lastIndex, other.toIndex + 3) <= ctx.eventWindow,
            );
      if (otherBiasMatches) triggers.push("RSI and OBV divergence point the same way");
      const status: "confirmed" | "watch" = strong && priceConfirmation ? "confirmed" : "watch";
      candidates.push({
        bias,
        status,
        index: confirmIndex,
        confirmIndex,
        confidence:
          status === "confirmed"
            ? 62 + (divergence.type.startsWith("exaggerated") ? 4 : 0) + (otherBiasMatches ? 6 : 0)
            : 44 + (otherBiasMatches ? 4 : 0),
        triggers,
      });
    }
  };
  addDivergences(ctx.rsiDivergences, "RSI(14)");
  addDivergences(ctx.obvDivergences, "OBV");

  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(
      id,
      `No RSI or OBV divergence was confirmed within the last ${ctx.eventWindow} stored sessions.`,
    );
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 14. Market structure reversal (CHoCH)
// ---------------------------------------------------------------------------

function marketStructureReversalSignal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "market-structure-reversal";
  const note =
    "Change of character (CHoCH) from stored EOD fractal swings with volume/close/context confirmation; rule-based geometry, not a forecast.";
  const { candles, last, lastIndex, eventWindow } = ctx;
  const events = ctx.structure
    .filter((event) => event.type === "CHoCH" && lastIndex - event.index <= eventWindow)
    .sort((a, b) => b.index - a.index);
  if (events.length === 0) {
    return noneSignal(
      id,
      `No CHoCH swing-structure break was confirmed within the last ${eventWindow} stored sessions.`,
    );
  }
  const candidates: ReversalCandidate[] = [];
  for (const event of events) {
    const bias: "bullish" | "bearish" = event.direction;
    const candle = candles[event.index]!;
    const age = lastIndex - event.index;
    const supporting: string[] = [];
    const volRatio = volumeRatioAt(candles, event.index, ctx.volumePeriod);
    if (volRatio !== null && volRatio >= 1.2) {
      supporting.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average at the break`);
    }
    const followThrough =
      bias === "bullish" ? last.close > event.level : last.close < event.level;
    if (followThrough) {
      supporting.push(`Last close ${fmt(last.close)} remains ${bias === "bullish" ? "above" : "below"} the broken level ${fmt(event.level)}`);
    }
    const pos = closePosition(candle);
    if (bias === "bullish" ? pos >= 0.55 : pos <= 0.45) {
      supporting.push(`Break candle closed in the ${bias === "bullish" ? "upper" : "lower"} half of its range`);
    }
    const trend = trendInto(ctx.closes, event.index, 20);
    if (
      trend !== null &&
      (bias === "bullish" ? trend <= -1 : trend >= 1)
    ) {
      supporting.push(`Prior 20-session ${bias === "bullish" ? "decline" : "rally"} of ${fmt(Math.abs(trend), 1)}%`);
    }
    const triggers = [
      `${event.type} ${event.direction} at session ${event.index} breaking swing level ${fmt(event.level)} (swing at ${event.swingIndex})`,
      ...supporting,
    ];
    candidates.push({
      bias,
      status: age <= 5 && supporting.length >= 2 ? "confirmed" : "watch",
      index: event.index,
      confidence:
        age <= 5 && supporting.length >= 2
          ? 52 + supporting.length * 9
          : 42 + supporting.length * 4,
      triggers,
    });
  }
  const chosen = pickCandidate(candidates);
  if (!chosen) {
    return noneSignal(id, "No qualifying CHoCH was found.");
  }
  return buildSignal(
    ctx,
    id,
    chosen.status,
    chosen.bias,
    chosen.index,
    chosen.confidence,
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// 15. Failed auction reversal
// ---------------------------------------------------------------------------

function failedAuctionReversal(ctx: Context): ReversalSignal {
  const id: ReversalSignalId = "failed-auction-reversal";
  const note =
    "Failed auction: a probe beyond a prior 10-session extreme that closed back inside, with stored volume/location/follow-through confirmation; rule-based, not a forecast.";
  const { candles, last, lastIndex, eventWindow } = ctx;
  const from = Math.max(10, lastIndex - eventWindow + 1);
  let confirmed: { index: number; bias: "bullish" | "bearish"; triggers: string[]; supporting: number } | null = null;
  let watch: { index: number; bias: "bullish" | "bearish"; triggers: string[]; supporting: number } | null = null;

  for (let index = lastIndex; index >= from; index -= 1) {
    const candle = candles[index]!;
    const pos = closePosition(candle);
    const volRatio = volumeRatioAt(candles, index, ctx.volumePeriod);
    const trend = trendInto(ctx.closes, index, 20);
    const priorLow = priorExtreme(candles, index, 10, "low");
    const priorHigh = priorExtreme(candles, index, 10, "high");

    for (const bias of ["bullish", "bearish"] as const) {
      const prior = bias === "bullish" ? priorLow : priorHigh;
      if (prior === null) continue;
      const base =
        bias === "bullish"
          ? candle.low < prior && candle.close > prior
          : candle.high > prior && candle.close < prior;
      if (!base) continue;
      const supporting: string[] = [];
      if (bias === "bullish" ? pos >= 0.55 : pos <= 0.45) {
        supporting.push(`Probe candle closed at ${fmt(pos * 100, 0)}% of its range, rejecting the extreme`);
      }
      if (volRatio !== null && volRatio >= 1.2) {
        supporting.push(`Volume ${fmt(volRatio)}× the ${ctx.volumePeriod}-session average`);
      }
      const followThrough =
        index < lastIndex &&
        (bias === "bullish" ? last.close > candle.close : last.close < candle.close);
      if (followThrough) {
        supporting.push(`Subsequent close ${fmt(last.close)} confirmed the reversal`);
      }
      if (
        trend !== null &&
        (bias === "bullish" ? trend <= -1.5 : trend >= 1.5)
      ) {
        supporting.push(`Prior 20-session ${bias === "bullish" ? "decline" : "rally"} of ${fmt(Math.abs(trend), 1)}%`);
      }
      const triggers = [
        bias === "bullish"
          ? `Auction below the prior 10-session low ${fmt(prior)} failed; close ${fmt(candle.close)} back inside`
          : `Auction above the prior 10-session high ${fmt(prior)} failed; close ${fmt(candle.close)} back inside`,
        ...supporting,
      ];
      const entry = { index, bias, triggers, supporting: supporting.length };
      if (supporting.length >= 2 && !confirmed) confirmed = entry;
      else if (!watch) watch = entry;
    }
  }

  const chosen = confirmed ?? watch;
  if (!chosen) {
    return noneSignal(
      id,
      `No session in the last ${eventWindow} probed beyond its prior 10-session ${"low/high"} and closed back inside.`,
    );
  }
  const status: ReversalSignalStatus = confirmed ? "confirmed" : "watch";
  return buildSignal(
    ctx,
    id,
    status,
    chosen.bias,
    chosen.index,
    status === "confirmed"
      ? 52 + Math.min(30, chosen.supporting * 9)
      : 42 + Math.min(10, chosen.supporting * 4),
    chosen.triggers,
    note,
  );
}

// ---------------------------------------------------------------------------
// Public detector
// ---------------------------------------------------------------------------

/**
 * Runs all 15 reversal-signal rules, always returning every id in client
 * order. Conservative: confirmed needs multiple independent stored inputs;
 * missing inputs return `none` with null index/date/price/confidence.
 */
export function detectReversalSignals(
  candles: readonly PriceBar[],
  options: ReversalOptions = {},
): ReversalSignal[] {
  const sorted = ascending(candles);
  if (sorted.length < MIN_CANDLES) {
    const reason = `Only ${sorted.length} stored EOD session${sorted.length === 1 ? "" : "s"}; at least ${MIN_CANDLES} are needed for reversal rules.`;
    return REVERSAL_SIGNAL_IDS.map((id) => noneSignal(id, reason));
  }
  const n = sorted.length;
  const lastIndex = n - 1;
  const closes = sorted.map((candle) => candle.close);
  const rsi14 = rsi(closes, 14);
  const macdValues = macd(closes, 12, 26, 9);
  const smc = options.smc ?? analyzeSmc(sorted);
  const recent = Math.max(1, Math.trunc(options.recentSessions ?? DEFAULT_RECENT));
  const eventWindow = Math.max(
    recent,
    Math.trunc(options.eventWindow ?? DEFAULT_EVENT_WINDOW),
  );
  const volumePeriod = Math.max(
    2,
    Math.trunc(options.volumePeriod ?? DEFAULT_VOLUME_PERIOD),
  );
  const vsa =
    options.vsa ??
    analyzeVsa(sorted, { lookback: Math.max(60, eventWindow * 3) });
  const trendlines =
    options.trendlines ??
    smartTrendlines(sorted, { left: 3, right: 3, lookback: 240, perSide: 3 });
  const zones =
    options.zones ??
    supportResistanceZones(sorted, {
      left: 2,
      right: 2,
      tolerancePct: 1.5,
      lookback: 120,
      maxZones: 8,
    });
  const ctx: Context = {
    candles: sorted,
    n,
    lastIndex,
    last: sorted[lastIndex]!,
    closes,
    rsi14,
    macdLine: macdValues.macd,
    signalLine: macdValues.signal,
    histogram: macdValues.histogram,
    smc,
    vsa,
    trendlines,
    zones,
    structure: marketStructure(sorted, 3, 3),
    rsiDivergences: divergences(sorted, rsi14, 3, 3, 40),
    macdDivergences: divergences(sorted, macdValues.macd, 3, 3, 40),
    obvDivergences: divergences(sorted, obv(sorted), 3, 3, 40),
    recent,
    eventWindow,
    volumePeriod,
  };

  return [
    earlyWarning(ctx, true),
    earlyWarning(ctx, false),
    failedBreak(ctx, true),
    failedBreak(ctx, false),
    exhaustion(ctx, true),
    exhaustion(ctx, false),
    climaxReversal(ctx),
    rsiVolumeReversal(ctx),
    macdPriceReversal(ctx),
    trendlineReversal(ctx),
    liquiditySweepReversal(ctx),
    supportRejectionReversal(ctx),
    divergenceConfirmation(ctx),
    marketStructureReversalSignal(ctx),
    failedAuctionReversal(ctx),
  ];
}

export function summarizeReversalSignals(
  signals: readonly ReversalSignal[],
): ReversalSummary {
  let confirmed = 0;
  let watch = 0;
  for (const signal of signals) {
    if (signal.status === "confirmed") confirmed += 1;
    else if (signal.status === "watch") watch += 1;
  }
  return { confirmed, watch };
}
