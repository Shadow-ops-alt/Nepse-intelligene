import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  aggregateCandles,
  summarizeTimeframe,
  timeframeAlignment,
} from "./timeframes";

function bar(
  day: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 1000,
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${day}T09:15:00.000Z`,
    open,
    high,
    low,
    close,
    volume,
    adjusted: false,
  };
}

describe("higher-timeframe aggregation", () => {
  it("groups NEPSE Sunday–Thursday sessions into one weekly bar", () => {
    const candles = [
      bar("2026-01-04", 100, 103, 99, 102),
      bar("2026-01-05", 102, 106, 101, 105),
      bar("2026-01-06", 105, 107, 103, 104),
      bar("2026-01-07", 104, 108, 102, 107),
      bar("2026-01-08", 107, 109, 105, 108),
      bar("2026-01-11", 108, 112, 107, 111),
    ];
    const weekly = aggregateCandles(candles, "1week");
    expect(weekly).toHaveLength(2);
    const first = weekly[0]!;
    expect(first.timestamp).toBe("2026-01-08T09:15:00.000Z");
    expect(first.open).toBe(100);
    expect(first.high).toBe(109);
    expect(first.low).toBe(99);
    expect(first.close).toBe(108);
    expect(first.volume).toBe(5000);
    expect(first.timeframe).toBe("1week");
  });

  it("groups calendar months and stamps the last session", () => {
    const candles = [
      bar("2026-01-29", 100, 102, 99, 101),
      bar("2026-01-30", 101, 103, 100, 102),
      bar("2026-02-01", 102, 105, 101, 104),
    ];
    const monthly = aggregateCandles(candles, "1month");
    expect(monthly).toHaveLength(2);
    expect(monthly[0]!.timestamp).toBe("2026-01-30T09:15:00.000Z");
    expect(monthly[1]!.open).toBe(102);
    expect(monthly[1]!.close).toBe(104);
  });

  it("reads an upward weekly stack", () => {
    const candles: Candle[] = [];
    // 40 weeks of rising prices, five sessions per week (Sunday–Thursday).
    for (let week = 0; week < 40; week += 1) {
      for (let session = 0; session < 5; session += 1) {
        const index = week * 5 + session;
        const price = 100 + index * 0.8;
        const day = new Date(
          Date.parse("2026-01-04T00:00:00Z") + (week * 7 + session) * 86_400_000,
        )
          .toISOString()
          .slice(0, 10);
        candles.push(bar(day, price, price + 1, price - 1, price));
      }
    }
    const read = summarizeTimeframe(candles, "1week");
    expect(read.bars).toBe(40);
    expect(read.trend).toBe("up");
    expect(read.rsi14).toBeGreaterThan(50);
    expect(read.fastSma).toBeGreaterThan(read.slowSma!);
    expect(read.atrPercent).toBeGreaterThan(0);
  });

  it("classifies alignment", () => {
    expect(timeframeAlignment("up", "up", "up")).toBe("aligned-up");
    expect(timeframeAlignment("down", "down", "down")).toBe("aligned-down");
    expect(timeframeAlignment("up", "down", "up")).toBe("mixed");
    expect(timeframeAlignment(null, "up", "up")).toBe("unknown");
  });
});
