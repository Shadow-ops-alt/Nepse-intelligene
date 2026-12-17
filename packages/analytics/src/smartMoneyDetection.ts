import { atr, type PriceBar } from "./quant";
import {
  analyzeSmc,
  type OrderBlock,
  type SmcAnalysis,
  type SmartMoneyLevel,
} from "./smc";
import {
  analyzeVsa,
  analyzeWyckoff,
  type VsaSignal,
  type WyckoffAnalysis,
} from "./wyckoff";
import { cmf, type IndicatorSeries } from "./indicators";
import { divergences, obv } from "./technicals";

/**
 * Smart Money Detection System — all 12 client detection ids over stored
 * end-of-day candles only.
 *
 * Honesty rules baked into this module:
 * - Everything is derived from stored EOD OHLCV and, optionally, an existing
 *   `SmcAnalysis`, `WyckoffAnalysis`, VSA signals, relative-strength read or
 *   stored benchmark candles.
 * - There is no live order book, depth, bid-ask, holdings or institutional
 *   order-flow feed in the stored data. `selling-pressure` is an explicit EOD
 *   volume/money-flow proxy, never live order flow.
 * - Every one of the 12 ids is always returned in client order with an honest
 *   `detected` / `watch` / `absent` status. Insufficient candles or missing
 *   inputs return `absent` with null index/date/price/confidence and a reason;
 *   nothing is fabricated.
 * - Statuses describe geometric or volume evidence in stored data. They are
 *   rule-based, not a forecast, not proof of institutional activity and not
 *   investment advice.
 */

export type SmartMoneyDetectionId =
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

export type SmartMoneyDetectionStatus = "detected" | "watch" | "absent";
export type SmartMoneyBias = "bullish" | "bearish" | "neutral";

export interface SmartMoneyDetection {
  id: SmartMoneyDetectionId;
  label: string;
  status: SmartMoneyDetectionStatus;
  bias: SmartMoneyBias;
  /** Candle index into the ascending-sorted input candles, or null when absent. */
  index: number | null;
  /** Session date (YYYY-MM-DD) of the evidence candle, or null when absent. */
  date: string | null;
  /** Close price of the evidence candle, or null when absent. */
  price: number | null;
  /** Rule-based confidence 0–100, or null when absent. */
  confidence: number | null;
  evidence: string;
  note: string;
}

/** Caller-supplied relative-strength read; returns are percentages (e.g. 4.2 = +4.2%). */
export interface SmartMoneyRelativeStrength {
  symbol?: string | null;
  benchmarkSymbol?: string | null;
  /** Asset return over the measured window, in percent. */
  assetReturnPct?: number | null;
  /** Benchmark return over the same window, in percent. */
  benchmarkReturnPct?: number | null;
  /** Asset minus benchmark return, in percentage points. */
  relativeStrengthPct?: number | null;
  /** Directional read when only a boolean is available. */
  outperforming?: boolean | null;
  /** Number of common stored sessions used, when available. */
  observations?: number | null;
  lookbackSessions?: number | null;
  basis?: string | null;
}

export interface SmartMoneyDetectionOptions {
  /** Recent sessions considered for event detectors (unusual volume, breakout, OB retest). Default 5. */
  recentSessions?: number;
  /** Sessions used for the volume baseline. Default 20. */
  volumePeriod?: number;
  /** Wider window for sweeps, gaps, springs and sign of strength. Default 10. */
  eventWindow?: number;
  /** Optional precomputed SMC analysis of the same candles. */
  smc?: SmcAnalysis | null;
  /** Optional precomputed Wyckoff analysis of the same candles. */
  wyckoff?: WyckoffAnalysis | null;
  /** Optional precomputed VSA signals of the same candles. */
  vsa?: readonly VsaSignal[] | null;
  /** Optional precomputed relative-strength read. */
  relativeStrength?: SmartMoneyRelativeStrength | null;
  /** Optional stored benchmark candles (e.g. the NEPSE index) for relative strength. */
  benchmark?: readonly PriceBar[] | null;
  /** Sessions used for the benchmark-relative return. Default 20. */
  relativeLookback?: number;
}

export interface SmartMoneySummary {
  detected: number;
  watch: number;
}

export const SMART_MONEY_DETECTION_IDS: readonly SmartMoneyDetectionId[] = [
  "unusual-volume",
  "price-volume-divergence",
  "accumulation-zone",
  "selling-pressure",
  "liquidity-sweep",
  "volume-breakout",
  "large-candle",
  "ob-retest",
  "fvg-formation",
  "wyckoff-spring",
  "sos-confirmation",
  "relative-strength",
];

export const SMART_MONEY_DETECTION_LABELS: Record<SmartMoneyDetectionId, string> = {
  "unusual-volume": "Unusual volume",
  "price-volume-divergence": "Price–volume divergence",
  "accumulation-zone": "Accumulation zone",
  "selling-pressure": "Selling pressure (EOD proxy)",
  "liquidity-sweep": "Liquidity sweep",
  "volume-breakout": "Volume breakout",
  "large-candle": "Large candle",
  "ob-retest": "Order block retest",
  "fvg-formation": "Fair-value gap formation",
  "wyckoff-spring": "Wyckoff spring",
  "sos-confirmation": "Sign-of-strength confirmation",
  "relative-strength": "Relative strength",
};

const MIN_CANDLES = 15;
const DEFAULT_RECENT = 5;
const DEFAULT_VOLUME_PERIOD = 20;
const DEFAULT_EVENT_WINDOW = 10;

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

function dateOf(candle: PriceBar | undefined): string | null {
  if (!candle) return null;
  const day = candle.timestamp.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function closePosition(candle: PriceBar): number {
  const range = candle.high - candle.low;
  return range > 0 ? (candle.close - candle.low) / range : 0.5;
}

function candleBias(candle: PriceBar): SmartMoneyBias {
  if (candle.close > candle.open) return "bullish";
  if (candle.close < candle.open) return "bearish";
  const position = closePosition(candle);
  if (position > 0.55) return "bullish";
  if (position < 0.45) return "bearish";
  return "neutral";
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function lastDefined(series: IndicatorSeries): number | null {
  for (let index = series.length - 1; index >= 0; index -= 1) {
    const value = series[index];
    if (isNum(value)) return value;
  }
  return null;
}

interface PriorStats {
  averageVolume: number | null;
  highestHigh: number | null;
  lowestLow: number | null;
}

function priorStats(
  candles: readonly PriceBar[],
  index: number,
  period: number,
): PriorStats {
  if (index < period) {
    return { averageVolume: null, highestHigh: null, lowestLow: null };
  }
  let volumeSum = 0;
  let highest = -Infinity;
  let lowest = Infinity;
  for (let j = index - period; j < index; j += 1) {
    const candle = candles[j]!;
    volumeSum += candle.volume;
    if (candle.high > highest) highest = candle.high;
    if (candle.low < lowest) lowest = candle.low;
  }
  return {
    averageVolume: volumeSum / period,
    highestHigh: highest,
    lowestLow: lowest,
  };
}

function absent(
  id: SmartMoneyDetectionId,
  evidence: string,
  note: string,
): SmartMoneyDetection {
  return {
    id,
    label: SMART_MONEY_DETECTION_LABELS[id],
    status: "absent",
    bias: "neutral",
    index: null,
    date: null,
    price: null,
    confidence: null,
    evidence,
    note,
  };
}

function hit(
  id: SmartMoneyDetectionId,
  candles: readonly PriceBar[],
  status: SmartMoneyDetectionStatus,
  bias: SmartMoneyBias,
  index: number,
  confidence: number,
  evidence: string,
  note: string,
): SmartMoneyDetection {
  const candle = candles[index];
  return {
    id,
    label: SMART_MONEY_DETECTION_LABELS[id],
    status,
    bias,
    index,
    date: dateOf(candle),
    price: candle ? round(candle.close) : null,
    confidence: Math.round(clamp(confidence, 0, 100)),
    evidence,
    note,
  };
}

function fmt(value: number, digits = 2): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function insufficient(candles: readonly PriceBar[]): SmartMoneyDetection[] {
  const count = candles.length;
  const reason = `Only ${count} stored EOD session${count === 1 ? "" : "s"}; at least ${MIN_CANDLES} are needed for conservative rule-based detection.`;
  const note = "Insufficient stored candles; no detection is attempted and nothing is inferred.";
  return SMART_MONEY_DETECTION_IDS.map((id) => absent(id, reason, note));
}

// ---------------------------------------------------------------------------
// Individual detectors
// ---------------------------------------------------------------------------

function detectUnusualVolume(
  candles: readonly PriceBar[],
  recent: number,
  volumePeriod: number,
): SmartMoneyDetection {
  const note =
    "EOD volume expansion versus the prior average; a participation clue only, not proof of institutional activity or live order flow.";
  const lastIndex = candles.length - 1;
  const from = Math.max(volumePeriod, lastIndex - recent + 1);
  let watch: { index: number; ratio: number } | null = null;
  for (let index = lastIndex; index >= from; index -= 1) {
    const stats = priorStats(candles, index, volumePeriod);
    const average = stats.averageVolume;
    if (!isNum(average) || average <= 0) continue;
    const ratio = candles[index]!.volume / average;
    if (ratio >= 2) {
      const candle = candles[index]!;
      const bias = candleBias(candle);
      return hit(
        "unusual-volume",
        candles,
        "detected",
        bias,
        index,
        55 + (ratio - 2) * 12 + (bias !== "neutral" ? 5 : 0),
        `${fmt(ratio)}× the prior ${volumePeriod}-session average volume (${fmt(candle.volume, 0)} vs ${fmt(average, 0)}); close ${bias}.`,
        note,
      );
    }
    if (ratio >= 1.5 && watch === null) watch = { index, ratio };
  }
  if (watch) {
    const candle = candles[watch.index]!;
    return hit(
      "unusual-volume",
      candles,
      "watch",
      candleBias(candle),
      watch.index,
      35 + (watch.ratio - 1.5) * 20,
      `${fmt(watch.ratio)}× the prior ${volumePeriod}-session average volume (${fmt(candle.volume, 0)} vs ${fmt(priorStats(candles, watch.index, volumePeriod).averageVolume ?? 0, 0)}); below the 2× detection threshold.`,
      note,
    );
  }
  return absent(
    "unusual-volume",
    `No session in the last ${recent} traded at ≥1.5× its prior ${volumePeriod}-session average volume.`,
    note,
  );
}

function divergenceBias(type: string): SmartMoneyBias {
  if (type.includes("bullish")) return "bullish";
  if (type.includes("bearish")) return "bearish";
  return "neutral";
}

function detectPriceVolumeDivergence(
  candles: readonly PriceBar[],
  eventWindow: number,
): SmartMoneyDetection {
  const note =
    "Derived price/OBV comparison on stored EOD candles; not a live order-flow or fund-flow measurement.";
  const n = candles.length;
  const lastIndex = n - 1;
  const obvSeries = obv(candles);
  const found = divergences(candles, obvSeries, 3, 3, 40)
    .map((divergence) => ({
      ...divergence,
      confirmIndex: Math.min(lastIndex, divergence.toIndex + 3),
    }))
    .filter((divergence) => lastIndex - divergence.confirmIndex <= eventWindow)
    .sort((a, b) => b.toIndex - a.toIndex);
  const latest = found[0];
  if (latest) {
    const bias = divergenceBias(latest.type);
    if (bias !== "neutral") {
      const strong =
        latest.type === "regular-bullish" ||
        latest.type === "regular-bearish" ||
        latest.type === "exaggerated-bullish" ||
        latest.type === "exaggerated-bearish";
      return hit(
        "price-volume-divergence",
        candles,
        strong ? "detected" : "watch",
        bias,
        latest.confirmIndex,
        strong ? (latest.type.startsWith("exaggerated") ? 70 : 65) : 45,
        `OBV ${latest.type} divergence between price swings ${latest.fromIndex} and ${latest.toIndex}, confirmed at session ${latest.confirmIndex} (${dateOf(candles[latest.confirmIndex]) ?? "undated"}).`,
        note,
      );
    }
  }
  // Conservative fallback: ten-session price direction vs OBV direction.
  const lookback = Math.min(10, lastIndex);
  if (lookback >= 5) {
    const baseIndex = lastIndex - lookback;
    const base = candles[baseIndex]!;
    const last = candles[lastIndex]!;
    const baseObv = obvSeries[baseIndex];
    const lastObv = obvSeries[lastIndex];
    if (
      base.close > 0 &&
      isNum(baseObv) &&
      isNum(lastObv) &&
      Math.abs(lastObv - baseObv) > 0
    ) {
      const priceChangePct = ((last.close - base.close) / base.close) * 100;
      const obvChange = lastObv - baseObv;
      if (priceChangePct >= 2 && obvChange < 0) {
        return hit(
          "price-volume-divergence",
          candles,
          "watch",
          "bearish",
          lastIndex,
          40,
          `Price rose ${fmt(priceChangePct)}% over ${lookback} sessions while OBV fell by ${fmt(Math.abs(obvChange), 0)}; a bearish volume-price divergence watch.`,
          note,
        );
      }
      if (priceChangePct <= -2 && obvChange > 0) {
        return hit(
          "price-volume-divergence",
          candles,
          "watch",
          "bullish",
          lastIndex,
          40,
          `Price fell ${fmt(Math.abs(priceChangePct))}% over ${lookback} sessions while OBV rose by ${fmt(obvChange, 0)}; a bullish volume-price divergence watch.`,
          note,
        );
      }
    }
  }
  return absent(
    "price-volume-divergence",
    `No recent OBV/price swing divergence and no opposite ${Math.min(10, lastIndex)}-session price/OBV move of at least 2%.`,
    note,
  );
}

function detectAccumulationZone(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  wyckoff: WyckoffAnalysis,
  vsa: readonly VsaSignal[],
  recent: number,
  eventWindow: number,
): SmartMoneyDetection {
  const note =
    "EOD accumulation proxy from range tightness, Chaikin money flow, VSA/Wyckoff-style evidence and stored candles; no live order book, holdings or fund-flow data.";
  const n = candles.length;
  const lastIndex = n - 1;
  const close = candles[lastIndex]!.close;
  const parts: string[] = [];
  let score = 0;
  let evidenceIndex = lastIndex;

  if (wyckoff.phase === "accumulation") {
    score += 2;
    parts.push(`Wyckoff phase accumulation (confidence ${fmt(wyckoff.confidence)})`);
  } else if (wyckoff.phase === "distribution") {
    score -= 2;
    parts.push("Wyckoff phase distribution");
  }

  const cmfSeries = cmf(candles, 20);
  const lastCmf = lastDefined(cmfSeries);
  if (lastCmf !== null) {
    if (lastCmf >= 0.08) {
      score += 2;
      parts.push(`CMF(20) ${fmt(lastCmf)} (positive money-flow proxy)`);
    } else if (lastCmf >= 0.03) {
      score += 1;
      parts.push(`CMF(20) ${fmt(lastCmf)} (mildly positive)`);
    } else if (lastCmf <= -0.08) {
      score -= 1;
      parts.push(`CMF(20) ${fmt(lastCmf)} (negative)`);
    }
  }

  const bullishVsa = vsa
    .filter(
      (signal) =>
        lastIndex - signal.index <= eventWindow &&
        signal.type !== "climactic-volume" &&
        signal.type !== "test" &&
        signal.bias === "bullish" &&
        (signal.type === "spring" ||
          signal.type === "stopping-volume" ||
          signal.type === "no-supply" ||
          signal.type === "absorption"),
    )
    .sort((a, b) => b.index - a.index);
  const latestVsa = bullishVsa[0];
  if (latestVsa) {
    score += latestVsa.type === "spring" || latestVsa.type === "stopping-volume" ? 2 : 1;
    evidenceIndex = latestVsa.index;
    parts.push(`${latestVsa.type} VSA clue at session ${latestVsa.index}`);
  }

  const rangeWindow = Math.min(20, n - 1);
  if (rangeWindow >= 10) {
    const window = candles.slice(-rangeWindow);
    const highest = Math.max(...window.map((candle) => candle.high));
    const lowest = Math.min(...window.map((candle) => candle.low));
    const width = close > 0 ? (highest - lowest) / close : 1;
    const priorStart = candles[Math.max(0, n - 1 - rangeWindow * 2)]!;
    const priorEnd = candles[Math.max(0, n - 1 - rangeWindow)]!;
    const priorChangePct =
      priorStart.close > 0
        ? ((priorEnd.close - priorStart.close) / priorStart.close) * 100
        : 0;
    if (width <= 0.1 && priorChangePct <= -3) {
      score += 2;
      parts.push(
        `${rangeWindow}-session range only ${fmt(width * 100, 1)}% wide after a ${fmt(priorChangePct, 1)}% prior decline`,
      );
    } else if (width <= 0.08) {
      score += 1;
      parts.push(`${rangeWindow}-session range tight at ${fmt(width * 100, 1)}% wide`);
    }
  }

  // A recent bullish order block being defended is supporting evidence.
  const recentBlocks = smc.orderBlocks.filter(
    (block) =>
      block.kind === "bullish" &&
      !block.invalidated &&
      lastIndex - block.displacementIndex <= eventWindow,
  );
  if (recentBlocks.length > 0) {
    score += 1;
    parts.push(
      `${recentBlocks.length} recent bullish order block${recentBlocks.length === 1 ? "" : "s"}`,
    );
    evidenceIndex = Math.max(evidenceIndex, recentBlocks.at(-1)!.displacementIndex);
  }

  if (score < 2) {
    return absent(
      "accumulation-zone",
      "Fewer than two accumulation clues (tight base after decline, positive CMF, accumulation phase or bullish VSA absorption) are present in stored data.",
      note,
    );
  }
  const status: SmartMoneyDetectionStatus = score >= 4 ? "detected" : "watch";
  const confidence = clamp(35 + score * 8, 35, 88);
  return hit(
    "accumulation-zone",
    candles,
    status,
    "bullish",
    evidenceIndex,
    confidence,
    `Accumulation proxy score ${score}: ${parts.join("; ")}.`,
    note,
  );
}

function detectSellingPressure(
  candles: readonly PriceBar[],
  wyckoff: WyckoffAnalysis,
  pressureWindow: number,
): SmartMoneyDetection {
  const note =
    "EOD proxy only: down-day volume share, CMF and trend from stored closed candles — not live order flow, order book, depth or bid-ask data.";
  const n = candles.length;
  const lastIndex = n - 1;
  const start = Math.max(1, n - pressureWindow);
  let downVolume = 0;
  let totalVolume = 0;
  for (let index = start; index < n; index += 1) {
    const candle = candles[index]!;
    const previous = candles[index - 1]!;
    totalVolume += candle.volume;
    if (candle.close < previous.close) downVolume += candle.volume;
  }
  if (!(totalVolume > 0)) {
    return absent(
      "selling-pressure",
      "No stored volume in the recent pressure window; selling pressure cannot be proxied.",
      note,
    );
  }
  const downShare = downVolume / totalVolume;
  const parts: string[] = [`down-day volume share ${fmt(downShare * 100, 1)}% over ${pressureWindow} sessions`];
  let score = 0;
  if (downShare >= 0.65) {
    score += 2;
  } else if (downShare >= 0.55) {
    score += 1;
  } else if (downShare <= 0.35) {
    score -= 1;
  }

  const lastCmf = lastDefined(cmf(candles, 20));
  if (lastCmf !== null) {
    if (lastCmf <= -0.1) {
      score += 2;
      parts.push(`CMF(20) ${fmt(lastCmf)}`);
    } else if (lastCmf <= -0.04) {
      score += 1;
      parts.push(`CMF(20) ${fmt(lastCmf)}`);
    }
  }
  if (wyckoff.phase === "distribution") {
    score += 2;
    parts.push("Wyckoff phase distribution");
  }
  if (n >= 20) {
    const averageClose = mean(candles.slice(-20).map((candle) => candle.close));
    if (isNum(averageClose) && candles[lastIndex]!.close < averageClose) {
      score += 1;
      parts.push(`last close below the 20-session average (${fmt(averageClose)})`);
    }
  }
  const ranges = atr([...candles], 14);
  for (let index = lastIndex; index >= Math.max(1, lastIndex - 2); index -= 1) {
    const candle = candles[index]!;
    const reference = ranges[index - 1];
    if (!isNum(reference) || reference <= 0) continue;
    const body = candle.open - candle.close;
    if (body >= reference * 1.2) {
      score += 1;
      parts.push(`large down candle body ${fmt(body / reference)}× ATR14 at session ${index}`);
      break;
    }
  }

  if (score < 2) {
    return absent(
      "selling-pressure",
      `No concentrated EOD selling-pressure proxy in the last ${pressureWindow} stored sessions (${parts[0]}).`,
      note,
    );
  }
  const status: SmartMoneyDetectionStatus = score >= 4 ? "detected" : "watch";
  return hit(
    "selling-pressure",
    candles,
    status,
    "bearish",
    lastIndex,
    35 + score * 8,
    `Selling-pressure EOD proxy score ${score}: ${parts.join("; ")}. Not live order flow.`,
    note,
  );
}

function detectLiquiditySweep(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  eventWindow: number,
): SmartMoneyDetection {
  const note =
    "Wick-through-and-reclaim of a confirmed swing on stored EOD candles; a geometric sweep label, not a live liquidity or order-book read.";
  const lastIndex = candles.length - 1;
  const sweeps = smc.sweeps
    .filter((sweep) => lastIndex - sweep.index <= eventWindow && sweep.index >= 0)
    .sort((a, b) => b.index - a.index);
  const sweep = sweeps[0];
  if (!sweep) {
    return absent(
      "liquidity-sweep",
      `No wick-through-and-reclaim of a confirmed swing within the last ${eventWindow} stored sessions.`,
      note,
    );
  }
  const age = lastIndex - sweep.index;
  const status: SmartMoneyDetectionStatus = age <= 3 ? "detected" : "watch";
  const confidence = status === "detected" ? 66 + (3 - age) * 2 : 48;
  return hit(
    "liquidity-sweep",
    candles,
    status,
    sweep.kind === "bullish" ? "bullish" : "bearish",
    sweep.index,
    confidence,
    `${sweep.kind === "bullish" ? "Sell-side" : "Buy-side"} liquidity swept at ${fmt(sweep.level)} with wick extreme ${fmt(sweep.extreme)} and close back inside; ${age} stored session${age === 1 ? "" : "s"} old.`,
    note,
  );
}

interface BreakoutCandidate {
  index: number;
  priorHigh: number;
  ratio: number;
  closePosition: number;
}

function detectVolumeBreakout(
  candles: readonly PriceBar[],
  recent: number,
  volumePeriod: number,
): SmartMoneyDetection {
  const note =
    "Stored EOD close above the prior 20-session high with volume expansion; breakout geometry can fail and is not a forecast.";
  const lastIndex = candles.length - 1;
  const from = Math.max(volumePeriod, lastIndex - recent + 1);
  let watch: { index: number; ratio: number; priorHigh: number; broke: boolean } | null = null;
  for (let index = lastIndex; index >= from; index -= 1) {
    const stats = priorStats(candles, index, volumePeriod);
    if (!isNum(stats.averageVolume) || stats.averageVolume <= 0 || !isNum(stats.highestHigh)) {
      continue;
    }
    const candle = candles[index]!;
    const ratio = candle.volume / stats.averageVolume;
    const broke = candle.close > stats.highestHigh;
    if (broke && ratio >= 1.5) {
      return hit(
        "volume-breakout",
        candles,
        "detected",
        "bullish",
        index,
        55 + Math.min(25, (ratio - 1.5) * 12),
        `Close ${fmt(candle.close)} above the prior ${volumePeriod}-session high ${fmt(stats.highestHigh)} on ${fmt(ratio)}× the prior average volume.`,
        note,
      );
    }
    if (watch === null && broke) {
      watch = { index, ratio, priorHigh: stats.highestHigh, broke: true };
    } else if (watch === null && ratio >= 2 && candle.close > candle.open) {
      watch = { index, ratio, priorHigh: stats.highestHigh, broke: false };
    }
  }
  if (watch) {
    const candle = candles[watch.index]!;
    return hit(
      "volume-breakout",
      candles,
      "watch",
      "bullish",
      watch.index,
      watch.broke ? 48 : 40,
      watch.broke
        ? `Close ${fmt(candle.close)} above the prior ${volumePeriod}-session high ${fmt(watch.priorHigh)} but volume was only ${fmt(watch.ratio)}× average (detection needs ≥1.5×).`
        : `Heavy ${fmt(watch.ratio)}× average volume on an up close, but close ${fmt(candle.close)} did not clear the prior ${volumePeriod}-session high ${fmt(watch.priorHigh)}.`,
      note,
    );
  }
  return absent(
    "volume-breakout",
    `No close above the prior ${volumePeriod}-session high with ≥1.5× volume expansion in the last ${recent} stored sessions.`,
    note,
  );
}

function detectLargeCandle(
  candles: readonly PriceBar[],
  ranges: IndicatorSeries,
): SmartMoneyDetection {
  const note =
    "One-session expansion in stored EOD data; direction is the candle's own close-versus-open, not a forecast.";
  const lastIndex = candles.length - 1;
  let watch: { index: number; ratio: number } | null = null;
  for (let index = lastIndex; index >= Math.max(1, lastIndex - 2); index -= 1) {
    const candle = candles[index]!;
    const reference = ranges[index - 1];
    if (!isNum(reference) || reference <= 0) continue;
    const body = Math.abs(candle.close - candle.open);
    const ratio = body / reference;
    if (ratio >= 2) {
      const bias: SmartMoneyBias =
        candle.close > candle.open ? "bullish" : candle.close < candle.open ? "bearish" : "neutral";
      return hit(
        "large-candle",
        candles,
        "detected",
        bias,
        index,
        55 + Math.min(30, (ratio - 2) * 12),
        `Body ${fmt(body)} is ${fmt(ratio)}× the prior session ATR14 (${fmt(reference)}) with a ${bias} close.`,
        note,
      );
    }
    if (ratio >= 1.5 && watch === null) watch = { index, ratio };
  }
  if (watch) {
    const candle = candles[watch.index]!;
    const bias: SmartMoneyBias =
      candle.close > candle.open ? "bullish" : candle.close < candle.open ? "bearish" : "neutral";
    return hit(
      "large-candle",
      candles,
      "watch",
      bias,
      watch.index,
      38 + (watch.ratio - 1.5) * 20,
      `Body is ${fmt(watch.ratio)}× the prior session ATR14, below the 2× detection threshold.`,
      note,
    );
  }
  return absent(
    "large-candle",
    "No session in the last 3 has a body of at least 1.5× the prior session ATR14.",
    note,
  );
}

function overlaps(candle: PriceBar, block: OrderBlock): boolean {
  return candle.low <= block.high && candle.high >= block.low;
}

function detectObRetest(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  recent: number,
): SmartMoneyDetection {
  const note =
    "Order block and retest are geometric labels from stored EOD candles; not proof of institutional orders and not a forecast.";
  const lastIndex = candles.length - 1;
  interface Candidate {
    block: OrderBlock;
    index: number;
    detected: boolean;
    earlierTouch: boolean;
  }
  const candidates: Candidate[] = [];
  const blocks = smc.orderBlocks
    .filter((block) => !block.invalidated)
    .sort((a, b) => b.candleIndex - a.candleIndex);
  for (const block of blocks) {
    const first = Math.max(block.displacementIndex + 1, lastIndex - recent + 1);
    for (let index = lastIndex; index >= first; index -= 1) {
      const candle = candles[index]!;
      if (!overlaps(candle, block)) continue;
      let earlierTouch = false;
      for (let j = block.displacementIndex + 1; j < index; j += 1) {
        if (overlaps(candles[j]!, block)) {
          earlierTouch = true;
          break;
        }
      }
      let detected = false;
      let watch = false;
      if (block.kind === "bullish") {
        if (candle.close > block.high) detected = true;
        else if (candle.close >= block.low) watch = true;
      } else {
        if (candle.close < block.low) detected = true;
        else if (candle.close <= block.high) watch = true;
      }
      if (detected || watch) {
        candidates.push({ block, index, detected, earlierTouch });
        break;
      }
    }
  }
  const detected = candidates
    .filter((candidate) => candidate.detected)
    .sort((a, b) => b.index - a.index || b.block.candleIndex - a.block.candleIndex)[0];
  const watch = candidates
    .filter((candidate) => !candidate.detected)
    .sort((a, b) => b.index - a.index || b.block.candleIndex - a.block.candleIndex)[0];
  const chosen = detected ?? watch;
  if (!chosen) {
    return absent(
      "ob-retest",
      `No non-invalidated order block was retested within the last ${recent} stored sessions.`,
      note,
    );
  }
  const candle = candles[chosen.index]!;
  const confidence = chosen.detected
    ? 68 - (chosen.earlierTouch ? 12 : 0) + (chosen.index === lastIndex ? 4 : 0)
    : 45 - (chosen.earlierTouch ? 10 : 0);
  return hit(
    "ob-retest",
    candles,
    chosen.detected ? "detected" : "watch",
    chosen.block.kind,
    chosen.index,
    confidence,
    `${chosen.block.kind} order block [${fmt(chosen.block.low)}, ${fmt(chosen.block.high)}] from session ${chosen.block.candleIndex} retested on session ${chosen.index} (${dateOf(candle) ?? "undated"}): ${chosen.detected ? "close beyond the zone" : `close ${fmt(candle.close)} still inside/at the zone`}${chosen.earlierTouch ? "; zone had an earlier touch" : "; first retest"}.`,
    note,
  );
}

function detectFvgFormation(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  detectWindow: number,
  watchWindow: number,
): SmartMoneyDetection {
  const note =
    "Three-candle imbalance from stored EOD candles; an unfilled gap may still be traded through and is not a forecast.";
  const lastIndex = candles.length - 1;
  const unfilled = smc.fairValueGaps
    .filter((gap) => !gap.filled)
    .sort((a, b) => b.index - a.index);
  const gap = unfilled[0];
  if (!gap) {
    const filledCount = smc.fairValueGaps.length;
    return absent(
      "fvg-formation",
      filledCount > 0
        ? `All ${filledCount} stored fair-value gap${filledCount === 1 ? "" : "s"} in the analysed lookback are filled; none remain unfilled.`
        : "No three-candle fair-value gap is present in the analysed lookback.",
      note,
    );
  }
  const age = lastIndex - gap.index;
  if (age > watchWindow) {
    return absent(
      "fvg-formation",
      `The most recent unfilled fair-value gap formed ${age} stored sessions ago, older than the ${watchWindow}-session watch window.`,
      note,
    );
  }
  const status: SmartMoneyDetectionStatus = age <= detectWindow ? "detected" : "watch";
  const bias: SmartMoneyBias = gap.kind === "bullish" ? "bullish" : "bearish";
  const confidence =
    status === "detected" ? 62 + Math.min(12, gap.sizePct * 6) : 45;
  return hit(
    "fvg-formation",
    candles,
    status,
    bias,
    gap.index,
    confidence,
    `${gap.kind} fair-value gap [${fmt(gap.low)}, ${fmt(gap.high)}] (${fmt(gap.sizePct)}% of the middle close) formed at session ${gap.index} and remains unfilled (${age} stored session${age === 1 ? "" : "s"} old).`,
    note,
  );
}

function detectWyckoffSpring(
  candles: readonly PriceBar[],
  wyckoff: WyckoffAnalysis,
  vsa: readonly VsaSignal[],
): SmartMoneyDetection {
  const note =
    "Rule-based VSA/Wyckoff spring pattern on stored EOD candles; springs can fail and this is not a forecast.";
  const lastIndex = candles.length - 1;
  interface SpringCandidate {
    index: number;
    description: string;
    volumeRatio: number | null;
  }
  const byIndex = new Map<number, SpringCandidate>();
  for (const signal of vsa) {
    if (signal.type === "spring" && signal.bias === "bullish" && signal.index <= lastIndex) {
      const existing = byIndex.get(signal.index);
      if (!existing || signal.volumeRatio > existing.volumeRatio!) {
        byIndex.set(signal.index, {
          index: signal.index,
          description: signal.description,
          volumeRatio: signal.volumeRatio,
        });
      }
    }
  }
  for (const event of wyckoff.events) {
    if (event.type === "spring" && event.bias === "bullish" && event.index <= lastIndex) {
      if (!byIndex.has(event.index)) {
        byIndex.set(event.index, {
          index: event.index,
          description: event.description,
          volumeRatio: null,
        });
      }
    }
  }
  const candidates = [...byIndex.values()]
    .filter((candidate) => lastIndex - candidate.index <= 15)
    .sort((a, b) => b.index - a.index);
  const spring = candidates[0];
  if (!spring) {
    return absent(
      "wyckoff-spring",
      "No spring (a low below the prior 20-session low reclaimed on above-average volume) within the last 15 stored sessions.",
      note,
    );
  }
  const age = lastIndex - spring.index;
  const status: SmartMoneyDetectionStatus = age <= 5 ? "detected" : "watch";
  const confidence = status === "detected" ? 70 - age * 2 : 45 - Math.max(0, age - 6);
  const ratioNote =
    spring.volumeRatio !== null ? ` Volume ${fmt(spring.volumeRatio)}× average.` : "";
  return hit(
    "wyckoff-spring",
    candles,
    status,
    "bullish",
    spring.index,
    confidence,
    `Spring: ${spring.description}${ratioNote} ${age} stored session${age === 1 ? "" : "s"} old.`,
    note,
  );
}

function detectSosConfirmation(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  wyckoff: WyckoffAnalysis,
  recent: number,
  eventWindow: number,
  volumePeriod: number,
): SmartMoneyDetection {
  const note =
    "Sign of strength requires a stored close above the prior 20-session high, an upper-half close and ≥1.5× average volume; rule-based, not a forecast.";
  const n = candles.length;
  const lastIndex = n - 1;
  const from = Math.max(volumePeriod, lastIndex - eventWindow + 1);
  for (let index = lastIndex; index >= from; index -= 1) {
    const stats = priorStats(candles, index, volumePeriod);
    if (!isNum(stats.averageVolume) || stats.averageVolume <= 0 || !isNum(stats.highestHigh)) {
      continue;
    }
    const candle = candles[index]!;
    const ratio = candle.volume / stats.averageVolume;
    const position = closePosition(candle);
    if (candle.close > stats.highestHigh && position >= 0.6 && ratio >= 1.5) {
      const age = lastIndex - index;
      const status: SmartMoneyDetectionStatus = age <= recent ? "detected" : "watch";
      const confidence =
        status === "detected"
          ? 60 + Math.min(15, (ratio - 1.5) * 10) + (position - 0.6) * 15
          : 48;
      return hit(
        "sos-confirmation",
        candles,
        status,
        "bullish",
        index,
        confidence,
        `Session ${index} closed at ${fmt(candle.close)} above the prior ${volumePeriod}-session high ${fmt(stats.highestHigh)}, in the upper ${fmt((1 - position) * 100, 0)}% of its range, on ${fmt(ratio)}× average volume; ${age} stored session${age === 1 ? "" : "s"} old.`,
        note,
      );
    }
  }
  const signOfStrength = wyckoff.events
    .filter(
      (event) =>
        event.type === "sign-of-strength" && event.bias === "bullish" && lastIndex - event.index <= recent,
    )
    .sort((a, b) => b.index - a.index)[0];
  if (signOfStrength) {
    return hit(
      "sos-confirmation",
      candles,
      "watch",
      "bullish",
      signOfStrength.index,
      45,
      `${signOfStrength.description} Volume was not confirmed as ≥1.5× average, so this is a watch only.`,
      note,
    );
  }
  const structure = smc.structure
    .filter(
      (event) =>
        event.direction === "bullish" && lastIndex - event.index <= recent,
    )
    .sort((a, b) => b.index - a.index)[0];
  if (structure) {
    return hit(
      "sos-confirmation",
      candles,
      "watch",
      "bullish",
      structure.index,
      40,
      `Bullish ${structure.type} at session ${structure.index} above ${fmt(structure.level)}; no volume-qualified sign-of-strength bar was found.`,
      note,
    );
  }
  return absent(
    "sos-confirmation",
    `No volume-qualified close above the prior ${volumePeriod}-session high and no recent bullish BOS/CHoCH within the last ${eventWindow} stored sessions.`,
    note,
  );
}

const RS_DETECT_PCT = 5;
const RS_WATCH_PCT = 1.5;

function relativeStrengthDetection(
  candles: readonly PriceBar[],
  read: SmartMoneyRelativeStrength,
): SmartMoneyDetection {
  const note =
    "Relative strength compares stored returns over the stated window; it is a derived comparison, not a forecast.";
  const lastIndex = candles.length - 1;
  const asset = isNum(read.assetReturnPct) ? read.assetReturnPct : null;
  const benchmark = isNum(read.benchmarkReturnPct) ? read.benchmarkReturnPct : null;
  const diff =
    isNum(read.relativeStrengthPct)
      ? read.relativeStrengthPct
      : asset !== null && benchmark !== null
        ? asset - benchmark
        : null;
  const windowLabel = isNum(read.lookbackSessions)
    ? `${read.lookbackSessions}-session`
    : isNum(read.observations)
      ? `${read.observations}-observation`
      : "measured";
  if (diff === null) {
    if (read.outperforming === true) {
      return hit(
        "relative-strength",
        candles,
        "watch",
        "bullish",
        lastIndex,
        40,
        `Supplied relative-strength read says outperforming (${windowLabel}${read.basis ? `, ${read.basis}` : ""}); no numeric return difference was supplied.`,
        note,
      );
    }
    if (read.outperforming === false) {
      return hit(
        "relative-strength",
        candles,
        "watch",
        "bearish",
        lastIndex,
        40,
        `Supplied relative-strength read says underperforming (${windowLabel}${read.basis ? `, ${read.basis}` : ""}); no numeric return difference was supplied.`,
        note,
      );
    }
    return absent(
      "relative-strength",
      "Relative-strength input contained neither a numeric difference nor a directional outperforming flag.",
      note,
    );
  }
  const returns =
    asset !== null && benchmark !== null
      ? ` Asset ${fmt(asset)}% vs benchmark ${fmt(benchmark)}%;`
      : "";
  if (Math.abs(diff) < RS_WATCH_PCT) {
    return absent(
      "relative-strength",
      `Relative performance is in line with the benchmark (${fmt(diff)} percentage points${returns ? `;${returns}` : ""} ${windowLabel} window).`,
      note,
    );
  }
  const strong = Math.abs(diff) >= RS_DETECT_PCT;
  const status: SmartMoneyDetectionStatus = strong ? "detected" : "watch";
  const confidence = strong
    ? clamp(50 + Math.abs(diff) * 3, 55, 85)
    : clamp(35 + Math.abs(diff) * 4, 38, 52);
  return hit(
    "relative-strength",
    candles,
    status,
    diff > 0 ? "bullish" : "bearish",
    lastIndex,
    confidence,
    `${diff > 0 ? "Outperforming" : "Underperforming"} the benchmark by ${fmt(Math.abs(diff))} percentage points over the ${windowLabel} window.${returns}${read.basis ? ` Basis: ${read.basis}.` : ""}`,
    note,
  );
}

function detectRelativeStrength(
  candles: readonly PriceBar[],
  options: SmartMoneyDetectionOptions,
): SmartMoneyDetection {
  const note =
    "Relative strength compares stored returns on common sessions; it is a derived comparison, not a forecast or recommendation.";
  if (options.relativeStrength) {
    return relativeStrengthDetection(candles, options.relativeStrength);
  }
  if (!options.benchmark || options.benchmark.length === 0) {
    return absent(
      "relative-strength",
      "No relative-strength read or benchmark candle series was supplied.",
      note,
    );
  }
  const benchmarkByDay = new Map<string, number>();
  for (const bar of ascending(options.benchmark)) {
    const day = dateOf(bar);
    if (day && bar.close > 0) benchmarkByDay.set(day, bar.close);
  }
  const aligned: Array<{ asset: number; benchmark: number }> = [];
  for (const candle of candles) {
    const day = dateOf(candle);
    if (!day) continue;
    const benchmark = benchmarkByDay.get(day);
    if (benchmark !== undefined && candle.close > 0) {
      aligned.push({ asset: candle.close, benchmark });
    }
  }
  if (aligned.length < 3) {
    return absent(
      "relative-strength",
      `Benchmark has only ${aligned.length} common stored session${aligned.length === 1 ? "" : "s"} with this symbol; at least 3 are needed.`,
      note,
    );
  }
  const last = aligned[aligned.length - 1]!;
  const lookback = Math.min(options.relativeLookback ?? 20, aligned.length - 1);
  const base = aligned[aligned.length - 1 - lookback]!;
  const assetReturnPct = (last.asset / base.asset - 1) * 100;
  const benchmarkReturnPct = (last.benchmark / base.benchmark - 1) * 100;
  return relativeStrengthDetection(candles, {
    assetReturnPct,
    benchmarkReturnPct,
    observations: aligned.length,
    lookbackSessions: lookback,
    basis: "derived from stored common sessions",
  });
}

/**
 * Runs all 12 smart-money detections over stored EOD candles, always returning
 * every id in client order. Missing inputs and insufficient history return
 * `absent` with a reason; nothing is fabricated.
 */
export function detectSmartMoneyDetections(
  candles: readonly PriceBar[],
  options: SmartMoneyDetectionOptions = {},
): SmartMoneyDetection[] {
  const sorted = ascending(candles);
  if (sorted.length < MIN_CANDLES) return insufficient(sorted);

  const recent = Math.max(1, Math.trunc(options.recentSessions ?? DEFAULT_RECENT));
  const volumePeriod = Math.max(2, Math.trunc(options.volumePeriod ?? DEFAULT_VOLUME_PERIOD));
  const eventWindow = Math.max(recent, Math.trunc(options.eventWindow ?? DEFAULT_EVENT_WINDOW));
  const smc = options.smc ?? analyzeSmc(sorted);
  const wyckoff = options.wyckoff ?? analyzeWyckoff(sorted);
  const vsa =
    options.vsa ??
    analyzeVsa(sorted, { lookback: Math.max(60, eventWindow * 3) });
  const ranges = atr(sorted, 14);

  return [
    detectUnusualVolume(sorted, recent, volumePeriod),
    detectPriceVolumeDivergence(sorted, eventWindow),
    detectAccumulationZone(sorted, smc, wyckoff, vsa, recent, eventWindow),
    detectSellingPressure(sorted, wyckoff, 10),
    detectLiquiditySweep(sorted, smc, eventWindow),
    detectVolumeBreakout(sorted, recent, volumePeriod),
    detectLargeCandle(sorted, ranges),
    detectObRetest(sorted, smc, recent),
    detectFvgFormation(sorted, smc, eventWindow, Math.max(30, eventWindow * 3)),
    detectWyckoffSpring(sorted, wyckoff, vsa),
    detectSosConfirmation(sorted, smc, wyckoff, recent, eventWindow, volumePeriod),
    detectRelativeStrength(sorted, options),
  ];
}

/** Summary counts for the Decision detail `smartMoneySummary` field. */
export function summarizeSmartMoneyDetections(
  detections: readonly SmartMoneyDetection[],
): SmartMoneySummary {
  let detected = 0;
  let watch = 0;
  for (const detection of detections) {
    if (detection.status === "detected") detected += 1;
    else if (detection.status === "watch") watch += 1;
  }
  return { detected, watch };
}

/**
 * Optional helper for the Decision Board: maps the 12 detections to the
 * existing Stocks Pro `SmartMoneyLevel` pill (High/Medium/Low/None). It is a
 * count-based label over stored EOD evidence, not a live flow measure.
 */
export function smartMoneyLevelFromDetections(
  detections: readonly SmartMoneyDetection[],
): SmartMoneyLevel {
  const { detected, watch } = summarizeSmartMoneyDetections(detections);
  if (detected >= 4 || (detected >= 3 && watch >= 2)) return "High";
  if (detected >= 2 || detected + watch >= 4) return "Medium";
  if (detected >= 1 || watch >= 2) return "Low";
  return "None";
}
