import type { PriceBar } from "./quant";

/**
 * Heikin Ashi transformation. The candles are derived from the stored OHLC;
 * volume is carried through unchanged. The transformation is causal — each bar
 * uses only its own prices and the previous transformed bar.
 */
export function heikinAshi<T extends PriceBar>(candles: readonly T[]): T[] {
  const sorted = [...candles].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
  const out: T[] = [];
  let previousOpen: number | null = null;
  let previousClose: number | null = null;
  for (const candle of sorted) {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4;
    const open: number =
      previousOpen === null || previousClose === null
        ? (candle.open + candle.close) / 2
        : (previousOpen + previousClose) / 2;
    out.push({
      ...candle,
      open,
      high: Math.max(candle.high, open, close),
      low: Math.min(candle.low, open, close),
      close,
    });
    previousOpen = open;
    previousClose = close;
  }
  return out;
}

export interface HeikinTrend {
  direction: "bullish" | "bearish" | "neutral";
  /** Consecutive same-direction Heikin candles ending at the last bar. */
  streak: number;
}

/** Direction and streak of the transformed candles. */
export function heikinTrend(
  candles: readonly PriceBar[],
  lookback = 10,
): HeikinTrend {
  const bars = heikinAshi(candles).slice(-Math.max(1, lookback));
  let direction: HeikinTrend["direction"] = "neutral";
  let streak = 0;
  for (let index = bars.length - 1; index >= 0; index -= 1) {
    const bar = bars[index]!;
    const current =
      bar.close > bar.open ? "bullish" : bar.close < bar.open ? "bearish" : "neutral";
    if (current === "neutral") break;
    if (direction === "neutral") direction = current;
    if (current !== direction) break;
    streak += 1;
  }
  return { direction, streak };
}
