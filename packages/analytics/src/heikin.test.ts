import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { heikinAshi, heikinTrend } from "./heikin";

function bar(index: number, open: number, high: number, low: number, close: number): Candle {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${new Date(base + index * 86_400_000).toISOString().slice(0, 10)}T09:15:00.000Z`,
    open,
    high,
    low,
    close,
    volume: 1000,
    adjusted: false,
  };
}

describe("Heikin Ashi", () => {
  it("transforms the first candle from its own OHLC", () => {
    const [first] = heikinAshi([bar(0, 100, 111, 99, 110)]);
    expect(first!.open).toBe(105);
    expect(first!.close).toBe(105);
    expect(first!.high).toBe(111);
    expect(first!.low).toBe(99);
  });

  it("uses the previous transformed bar for the next open", () => {
    const bars = heikinAshi([
      bar(0, 100, 111, 99, 110),
      bar(1, 110, 116, 108, 112),
    ]);
    // previous ha open/close = 105/105 → open = 105
    expect(bars[1]!.open).toBe(105);
    // close = (110 + 116 + 108 + 112) / 4 = 111.5
    expect(bars[1]!.close).toBe(111.5);
    expect(bars[1]!.high).toBe(116);
    expect(bars[1]!.low).toBe(105);
  });

  it("reports a bullish or bearish streak", () => {
    const rising = [
      bar(0, 100, 101, 99, 100),
      bar(1, 100, 103, 100, 102),
      bar(2, 102, 106, 102, 105),
    ];
    expect(heikinTrend(rising).direction).toBe("bullish");
    expect(heikinTrend(rising).streak).toBeGreaterThan(0);
    const falling = [
      bar(0, 110, 111, 109, 110),
      bar(1, 110, 110, 105, 106),
      bar(2, 106, 106, 100, 101),
    ];
    expect(heikinTrend(falling).direction).toBe("bearish");
  });
});
