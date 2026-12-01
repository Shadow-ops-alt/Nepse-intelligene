import type { Candle } from "@stock/core";
import { rsi, sma } from "./analysis";
import { atr, type PriceBar } from "./quant";
import { marketStructure, type StructureEvent } from "./technicals";

/**
 * The minimal daily-candle shape these helpers accept. It is deliberately
 * looser than the core `Candle` union so the desktop's JSON copy and stored
 * rows can both be aggregated without a cast.
 */
export type AggregatableCandle = PriceBar & {
  symbol: string;
  timeframe: string;
  adjusted: boolean;
  turnover?: number;
  trades?: number;
};

/**
 * Higher-timeframe aggregation for the SMC/ICT workflow.
 *
 * NEPSE traded Sunday–Thursday before 2026-04-10 and trades Monday–Friday
 * since. Anchoring the week to Sunday keeps the current Monday–Friday sessions
 * in one calendar-week bar and the older Sunday–Thursday sessions together.
 * A bar is stamped with the last session it contains, which keeps the chart's
 * right edge aligned with the most recent close. Monthly bars use the calendar
 * month. All readings are derived from stored daily candles.
 */

export type HigherTimeframe = "1week" | "1month";

function dayOf(candle: PriceBar): string {
  return candle.timestamp.slice(0, 10);
}

/** Sunday-anchored week key for a calendar day. */
function weekKey(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const weekday = date.getUTCDay(); // 0 = Sunday … 6 = Saturday
  const offset = weekday; // Monday–Saturday belong to the preceding Sunday
  return new Date(date.getTime() - offset * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

function monthKey(day: string): string {
  return day.slice(0, 7);
}

/**
 * Aggregates daily candles into weekly or monthly candles. Open is the first
 * session's open, high/low are the extremes, close is the last close, volume
 * and turnover are summed. Input is sorted ascending defensively; the output
 * keeps the first symbol/timeframe metadata and stamps each bar with the last
 * session it contains.
 */
export function aggregateCandles(
  candles: readonly AggregatableCandle[],
  timeframe: HigherTimeframe,
): Candle[] {
  if (candles.length === 0) return [];
  const sorted = [...candles].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
  const groups = new Map<string, AggregatableCandle[]>();
  for (const candle of sorted) {
    const key =
      timeframe === "1week" ? weekKey(dayOf(candle)) : monthKey(dayOf(candle));
    const bucket = groups.get(key);
    if (bucket) bucket.push(candle);
    else groups.set(key, [candle]);
  }
  const out: Candle[] = [];
  for (const bucket of groups.values()) {
    const first = bucket[0]!;
    const last = bucket.at(-1)!;
    const volume = bucket.reduce((sum, candle) => sum + candle.volume, 0);
    const hasTurnover = bucket.some((candle) => candle.turnover !== undefined);
    const turnover = hasTurnover
      ? bucket.reduce((sum, candle) => sum + (candle.turnover ?? 0), 0)
      : undefined;
    const trades = bucket.some((candle) => candle.trades !== undefined)
      ? bucket.reduce((sum, candle) => sum + (candle.trades ?? 0), 0)
      : undefined;
    out.push({
      symbol: first.symbol,
      timeframe,
      timestamp: last.timestamp,
      open: first.open,
      high: Math.max(...bucket.map((candle) => candle.high)),
      low: Math.min(...bucket.map((candle) => candle.low)),
      close: last.close,
      volume,
      ...(turnover !== undefined ? { turnover } : {}),
      ...(trades !== undefined ? { trades } : {}),
      adjusted: last.adjusted,
    });
  }
  return out;
}

export type TimeframeTrend = "up" | "down" | "sideways";

export interface TimeframeRead {
  timeframe: HigherTimeframe;
  bars: number;
  lastClose: number | null;
  fastSma: number | null;
  slowSma: number | null;
  trend: TimeframeTrend;
  rsi14: number | null;
  atrPercent: number | null;
  structure: StructureEvent | null;
  lastTimestamp: string | null;
}

function smaSettings(timeframe: HigherTimeframe): { fast: number; slow: number } {
  return timeframe === "1week" ? { fast: 10, slow: 30 } : { fast: 6, slow: 12 };
}

/**
 * Reads trend, momentum and the latest BOS/CHoCH on an aggregated series. The
 * trend is the close relative to a fast/slow SMA stack; no smoothing or
 * interpolation is applied.
 */
export function summarizeTimeframe(
  candles: readonly AggregatableCandle[],
  timeframe: HigherTimeframe,
): TimeframeRead {
  const bars = aggregateCandles(candles, timeframe);
  const closes = bars.map((candle) => candle.close);
  const settings = smaSettings(timeframe);
  const fastValue = sma(closes, settings.fast).at(-1) ?? null;
  const slowValue = sma(closes, settings.slow).at(-1) ?? null;
  const close = closes.at(-1) ?? null;
  let trend: TimeframeTrend = "sideways";
  if (
    close !== null &&
    fastValue !== null &&
    slowValue !== null &&
    close > fastValue &&
    fastValue > slowValue
  ) {
    trend = "up";
  } else if (
    close !== null &&
    fastValue !== null &&
    slowValue !== null &&
    close < fastValue &&
    fastValue < slowValue
  ) {
    trend = "down";
  }
  const atrValue = atr(bars, 14).at(-1) ?? null;
  const structure = marketStructure(bars, 3, 3).at(-1) ?? null;
  return {
    timeframe,
    bars: bars.length,
    lastClose: close,
    fastSma: fastValue,
    slowSma: slowValue,
    trend,
    rsi14: rsi(closes, 14).at(-1) ?? null,
    atrPercent:
      atrValue !== null && close !== null && close > 0
        ? (atrValue / close) * 100
        : null,
    structure,
    lastTimestamp: bars.at(-1)?.timestamp ?? null,
  };
}

export type TimeframeAlignment =
  | "aligned-up"
  | "aligned-down"
  | "mixed"
  | "unknown";

/** Compares daily, weekly and monthly trend reads. */
export function timeframeAlignment(
  daily: TimeframeTrend | null,
  weekly: TimeframeTrend | null,
  monthly: TimeframeTrend | null,
): TimeframeAlignment {
  if (!daily || !weekly || !monthly) return "unknown";
  if (daily === "up" && weekly === "up" && monthly === "up") return "aligned-up";
  if (daily === "down" && weekly === "down" && monthly === "down") {
    return "aligned-down";
  }
  return "mixed";
}
