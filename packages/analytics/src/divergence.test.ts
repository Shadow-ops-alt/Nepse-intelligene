import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { divergences } from "./technicals";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(day: string, price: number, wick = 0.4): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${day}T15:00:00+05:45`,
    open: price,
    high: price + wick,
    low: price - wick,
    close: price,
    volume: 1000,
    adjusted: false,
  };
}

function pathSeries(points: Array<[number, number]>): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      out.push(bar(dayString(out.length), y0 + ((y1 - y0) * step) / steps));
    }
  }
  return out;
}

function oscillator(length: number, values: Record<number, number>): Array<number | null> {
  const out: Array<number | null> = new Array(length).fill(50);
  for (const [index, value] of Object.entries(values)) out[Number(index)] = value;
  return out;
}

describe("divergence classification", () => {
  it("labels a marginal price low with a large oscillator swing exaggerated", () => {
    const candles = pathSeries([
      [0, 110],
      [5, 100],
      [10, 110],
      [15, 99.5],
      [20, 110],
      [25, 99],
      [30, 110],
      [35, 98.8],
      [40, 110],
    ]);
    const osc = oscillator(candles.length, { 5: 30, 15: 45, 25: 50, 35: 90 });
    const found = divergences(candles, osc, 2, 2, 60);
    expect(found.some((item) => item.type === "regular-bullish")).toBe(true);
    expect(found.some((item) => item.type === "exaggerated-bullish")).toBe(true);
  });

  it("keeps hidden bull divergences when price rises but momentum falls", () => {
    const candles = pathSeries([
      [0, 110],
      [5, 100],
      [10, 110],
      [15, 101],
      [20, 110],
      [25, 102],
      [30, 110],
    ]);
    const osc = oscillator(candles.length, { 5: 30, 15: 25, 25: 20 });
    const found = divergences(candles, osc, 2, 2, 60);
    expect(found.some((item) => item.type === "hidden-bullish")).toBe(true);
  });

  it("ignores swings whose oscillator value is missing", () => {
    const candles = pathSeries([
      [0, 110],
      [5, 100],
      [10, 110],
      [15, 98],
      [20, 110],
    ]);
    const osc: Array<number | null> = new Array(candles.length).fill(null);
    expect(divergences(candles, osc, 2, 2, 60)).toEqual([]);
  });
});
