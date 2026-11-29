import type { PriceBar } from "./quant";
import { swingPoints } from "./technicals";

/**
 * Volume-spread analysis (VSA) and a lightweight Wyckoff phase read.
 *
 * Both are deterministic descriptions of past volume and price behaviour. They
 * are deliberately conservative: a signal needs a wide/narrow bar, a volume
 * ratio and a close position that agree. None of it is a forecast or advice.
 */

export type VsaSignalType =
  | "stopping-volume"
  | "climactic-volume"
  | "no-demand"
  | "no-supply"
  | "upthrust"
  | "spring"
  | "test"
  | "absorption";

export type VsaBias = "bullish" | "bearish" | "neutral";

export interface VsaSignal {
  type: VsaSignalType;
  bias: VsaBias;
  index: number;
  price: number;
  /** Session volume ÷ its trailing 20-session average. */
  volumeRatio: number;
  description: string;
}

export interface VsaOptions {
  lookback?: number;
  volumePeriod?: number;
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function average(values: number[]): number {
  return values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length;
}

function closePosition(candle: PriceBar): number {
  const range = candle.high - candle.low;
  return range === 0 ? 0.5 : (candle.close - candle.low) / range;
}

function priorExtreme(
  candles: readonly PriceBar[],
  index: number,
  period: number,
  side: "high" | "low",
): number {
  let best = side === "high" ? -Infinity : Infinity;
  for (let j = Math.max(0, index - period); j < index; j += 1) {
    const candle = candles[j]!;
    if (side === "high" ? candle.high > best : candle.low < best) {
      best = side === "high" ? candle.high : candle.low;
    }
  }
  return best;
}

/**
 * Detects VSA signals over the trailing `lookback` sessions. Bars that span no
 * range or trade no volume never produce a signal.
 */
export function analyzeVsa(
  candles: readonly PriceBar[],
  options: VsaOptions = {},
): VsaSignal[] {
  const sorted = ascending(candles);
  const volumePeriod = options.volumePeriod ?? 20;
  const lookback = options.lookback ?? 260;
  const from = Math.max(volumePeriod, sorted.length - lookback);
  const out: VsaSignal[] = [];
  const seen = new Set<string>();

  for (let index = from; index < sorted.length; index += 1) {
    const candle = sorted[index]!;
    const range = candle.high - candle.low;
    if (!(range > 0) || candle.volume <= 0) continue;
    const volumes: number[] = [];
    const ranges: number[] = [];
    for (let j = index - volumePeriod; j < index; j += 1) {
      volumes.push(sorted[j]!.volume);
      ranges.push(sorted[j]!.high - sorted[j]!.low);
    }
    const averageVolume = average(volumes);
    const averageRange = average(ranges);
    if (!(averageVolume > 0) || !(averageRange > 0)) continue;
    const volumeRatio = candle.volume / averageVolume;
    const wide = range >= averageRange * 1.3;
    const narrow = range <= averageRange * 0.7;
    const position = closePosition(candle);
    const bullishBar = candle.close >= candle.open;
    const push = (type: VsaSignalType, bias: VsaBias, description: string) => {
      const key = `${type}:${index}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ type, bias, index, price: candle.close, volumeRatio, description });
    };

    if (!bullishBar && volumeRatio >= 1.8 && wide && position >= 0.6) {
      push(
        "stopping-volume",
        "bullish",
        `Sell-off on ${volumeRatio.toFixed(1)}× average volume closed near the high — buyers absorbed the supply.`,
      );
    }
    if (volumeRatio >= 2.5 && wide) {
      push(
        "climactic-volume",
        position >= 0.5 ? "bullish" : "bearish",
        `Climactic ${volumeRatio.toFixed(1)}× volume on a wide bar; the session closed ${position >= 0.5 ? "strong" : "weak"}.`,
      );
    }
    if (bullishBar && narrow && volumeRatio <= 0.6) {
      push(
        "no-demand",
        "bearish",
        `Narrow up-bar on only ${volumeRatio.toFixed(2)}× average volume — no professional demand appeared.`,
      );
    }
    if (!bullishBar && narrow && volumeRatio <= 0.6) {
      push(
        "no-supply",
        "bullish",
        `Narrow down-bar on only ${volumeRatio.toFixed(2)}× average volume — sellers did not press.`,
      );
    }
    const priorHigh = priorExtreme(sorted, index, 20, "high");
    const priorLow = priorExtreme(sorted, index, 20, "low");
    if (candle.high > priorHigh && candle.close < priorHigh && volumeRatio >= 1.5) {
      push(
        "upthrust",
        "bearish",
        `High above the prior 20-session high at ${priorHigh.toFixed(2)} rejected back below it on ${volumeRatio.toFixed(1)}× volume.`,
      );
    }
    if (candle.low < priorLow && candle.close > priorLow && volumeRatio >= 1.2) {
      push(
        "spring",
        "bullish",
        `Low below the prior 20-session low at ${priorLow.toFixed(2)} reclaimed on ${volumeRatio.toFixed(1)}× volume.`,
      );
    }
    if (narrow && volumeRatio <= 0.7) {
      if (Math.abs(candle.low - priorLow) / priorLow <= 0.005 && position >= 0.5) {
        push("test", "bullish", "Low-volume test of support held.");
      } else if (Math.abs(candle.high - priorHigh) / priorHigh <= 0.005 && position <= 0.5) {
        push("test", "bearish", "Low-volume test of resistance failed.");
      }
    }
    if (volumeRatio >= 2 && narrow) {
      push(
        "absorption",
        "neutral",
        `Heavy ${volumeRatio.toFixed(1)}× volume on a narrow bar — one side absorbed the other.`,
      );
    }
  }
  return out;
}

export type WyckoffPhase =
  | "accumulation"
  | "markup"
  | "distribution"
  | "markdown"
  | "unknown";

export interface WyckoffEvent {
  type: "spring" | "upthrust" | "test" | "sign-of-strength" | "sign-of-weakness" | "climax";
  bias: VsaBias;
  index: number;
  price: number;
  description: string;
}

export interface WyckoffAnalysis {
  phase: WyckoffPhase;
  confidence: number;
  range: { high: number; low: number } | null;
  events: WyckoffEvent[];
}

/**
 * Reads a Wyckoff phase from the trailing range, trend and volume. The read is
 * a coarse classification, not a cycle forecast: accumulation and distribution
 * require a range after a prior trend, while markup/markdown require price to
 * have left the range in the trend direction.
 */
export function analyzeWyckoff(
  candles: readonly PriceBar[],
  options: { lookback?: number; rangePeriod?: number } = {},
): WyckoffAnalysis {
  const sorted = ascending(candles);
  const lookback = options.lookback ?? 160;
  const rangePeriod = options.rangePeriod ?? 50;
  const window = sorted.slice(Math.max(0, sorted.length - lookback));
  if (window.length < rangePeriod + 20) {
    return { phase: "unknown", confidence: 0, range: null, events: [] };
  }
  const recent = window.slice(-rangePeriod);
  const prior = window.slice(-rangePeriod * 2, -rangePeriod);
  const recentHigh = Math.max(...recent.map((candle) => candle.high));
  const recentLow = Math.min(...recent.map((candle) => candle.low));
  const priorHigh = Math.max(...prior.map((candle) => candle.high));
  const priorLow = Math.min(...prior.map((candle) => candle.low));
  const close = recent.at(-1)!.close;
  const priorTrend =
    prior.length >= 2
      ? (prior.at(-1)!.close - prior[0]!.close) / prior[0]!.close
      : 0;
  const rangeWidth = recentHigh - recentLow;
  const priorWidth = priorHigh - priorLow;
  const contracting = priorWidth > 0 && rangeWidth / priorWidth <= 0.85;
  const aboveRange = close > recentHigh * 0.995 && priorTrend > 0;
  const belowRange = close < recentLow * 1.005 && priorTrend < 0;

  let phase: WyckoffPhase = "unknown";
  let confidence = 0.3;
  if (aboveRange) {
    phase = "markup";
    confidence = 0.55 + Math.min(0.3, Math.abs(priorTrend));
  } else if (belowRange) {
    phase = "markdown";
    confidence = 0.55 + Math.min(0.3, Math.abs(priorTrend));
  } else if (contracting && priorTrend < -0.03) {
    phase = "accumulation";
    confidence = 0.45 + Math.min(0.3, Math.abs(priorTrend));
  } else if (contracting && priorTrend > 0.03) {
    phase = "distribution";
    confidence = 0.45 + Math.min(0.3, Math.abs(priorTrend));
  }

  const vsa = analyzeVsa(sorted, { lookback: rangePeriod * 2 });
  const events: WyckoffEvent[] = vsa
    .filter((signal) =>
      ["spring", "upthrust", "test", "climactic-volume"].includes(signal.type),
    )
    .map((signal) => ({
      type:
        signal.type === "climactic-volume"
          ? "climax"
          : (signal.type as WyckoffEvent["type"]),
      bias: signal.bias,
      index: signal.index,
      price: signal.price,
      description: signal.description,
    }));
  const latest = vsa.at(-1);
  if (latest && phase === "accumulation" && latest.type === "spring") {
    confidence = Math.min(1, confidence + 0.15);
  }
  if (latest && phase === "distribution" && latest.type === "upthrust") {
    confidence = Math.min(1, confidence + 0.15);
  }

  // A close through the range on heavy volume is the sign-of-strength/weakness.
  const rangeBreakHigh = swingPoints(sorted, 3, 3)
    .filter((swing) => swing.type === "high" && swing.index >= sorted.length - lookback)
    .at(-1);
  if (rangeBreakHigh && close > rangeBreakHigh.price) {
    events.push({
      type: "sign-of-strength",
      bias: "bullish",
      index: sorted.length - 1,
      price: close,
      description: `Close ${close.toFixed(2)} above the last swing high ${rangeBreakHigh.price.toFixed(2)}.`,
    });
  }
  const rangeBreakLow = swingPoints(sorted, 3, 3)
    .filter((swing) => swing.type === "low" && swing.index >= sorted.length - lookback)
    .at(-1);
  if (rangeBreakLow && close < rangeBreakLow.price) {
    events.push({
      type: "sign-of-weakness",
      bias: "bearish",
      index: sorted.length - 1,
      price: close,
      description: `Close ${close.toFixed(2)} below the last swing low ${rangeBreakLow.price.toFixed(2)}.`,
    });
  }

  return {
    phase,
    confidence: Math.max(0, Math.min(1, confidence)),
    range: { high: recentHigh, low: recentLow },
    events: events.slice(-12),
  };
}
