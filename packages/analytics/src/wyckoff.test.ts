import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { analyzeVsa, analyzeWyckoff } from "./wyckoff";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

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
    timestamp: `${day}T15:00:00+05:45`,
    open,
    high,
    low,
    close,
    volume,
    adjusted: false,
  };
}

function flat(count: number): Candle[] {
  return Array.from({ length: count }, (_, index) =>
    bar(dayString(index), 100, 100.5, 99.5, 100),
  );
}

describe("VSA", () => {
  it("flags stopping volume when a sell-off closes near its high on heavy volume", () => {
    const candles = [...flat(20), bar(dayString(20), 105, 106, 98, 103, 3000)];
    const signals = analyzeVsa(candles);
    const stopping = signals.find((signal) => signal.type === "stopping-volume");
    expect(stopping).toBeDefined();
    expect(stopping!.bias).toBe("bullish");
    expect(stopping!.volumeRatio).toBeGreaterThan(1.8);
  });

  it("flags no demand on a narrow up-bar with light volume", () => {
    const candles = [...flat(20), bar(dayString(20), 100, 100.5, 99.9, 100.4, 300)];
    const signals = analyzeVsa(candles);
    const noDemand = signals.find((signal) => signal.type === "no-demand");
    expect(noDemand).toBeDefined();
    expect(noDemand!.bias).toBe("bearish");
    expect(noDemand!.volumeRatio).toBeLessThan(0.7);
  });

  it("ignores bars with no range or no volume", () => {
    const candles = [
      ...flat(20),
      bar(dayString(20), 100, 100, 100, 100, 5000),
      bar(dayString(21), 100, 101, 99, 100.5, 0),
    ];
    const signals = analyzeVsa(candles);
    expect(signals.every((signal) => signal.index >= 20)).toBe(true);
  });
});

describe("Wyckoff", () => {
  it("reads a markup when price closes above a rising prior range", () => {
    const candles = Array.from({ length: 160 }, (_, index) => {
      const price = 100 + index * 0.6;
      return bar(dayString(index), price, price + 0.4, price - 0.4, price);
    });
    const analysis = analyzeWyckoff(candles);
    expect(analysis.phase).toBe("markup");
    expect(analysis.range).not.toBeNull();
    expect(analysis.confidence).toBeGreaterThan(0);
    expect(analysis.confidence).toBeLessThanOrEqual(1);
  });

  it("returns unknown rather than guessing on too little history", () => {
    const analysis = analyzeWyckoff(flat(30));
    expect(analysis.phase).toBe("unknown");
    expect(analysis.range).toBeNull();
  });
});
