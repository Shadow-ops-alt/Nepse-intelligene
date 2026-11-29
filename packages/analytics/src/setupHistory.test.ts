import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  collectSetupSignals,
  setupHistory,
  signalStats,
  type EvaluatedSetupSignal,
} from "./setupHistory";

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(
  day: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 10_000,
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

function pathSeries(points: Array<[number, number]>, spread = 0.6): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      const price = y0 + ((y1 - y0) * step) / steps;
      out.push(
        bar(
          dayString(out.length),
          price - spread / 2,
          price + spread,
          price - spread,
          price,
        ),
      );
    }
  }
  return out;
}

describe("setup history", () => {
  it("collects turtle breakout signals and measures forward returns", () => {
    const candles = pathSeries([
      [0, 100],
      [60, 140],
    ]);
    const history = setupHistory(candles, "turtle");
    expect(history.signals.length).toBeGreaterThan(5);
    const five = history.stats.find((stats) => stats.horizon === 5)!;
    expect(five.sample).toBeGreaterThan(5);
    expect(five.winRate).toBe(100);
    expect(five.avgReturn).toBeGreaterThan(0);
    expect(five.winRateLow).toBeGreaterThan(0);
    expect(five.winRateHigh).toBeLessThanOrEqual(100);
  });

  it("collects mean-reversion signals around RSI extremes", () => {
    const candles = pathSeries([
      [0, 100],
      [5, 112],
      [15, 80],
      [25, 105],
    ]);
    const signals = collectSetupSignals(candles, "mean-reversion");
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.some((signal) => signal.bias === "bullish")).toBe(true);
  });

  it("collects MACD momentum cross signals", () => {
    const candles = pathSeries([
      [0, 100],
      [40, 80],
      [70, 120],
      [100, 110],
    ]);
    const signals = collectSetupSignals(candles, "momentum");
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.some((signal) => signal.bias === "bullish")).toBe(true);
  });

  it("collects chart-pattern breakout signals", () => {
    const candles = pathSeries([
      [0, 100],
      [10, 120],
      [18, 110],
      [26, 120.5],
      [36, 104],
    ]);
    const history = setupHistory(candles, "chart-pattern");
    expect(history.signals.length).toBeGreaterThan(0);
    expect(history.signals.some((signal) => signal.bias === "bearish")).toBe(true);
    expect(history.labels.length).toBeGreaterThan(0);
  });

  it("collects SMC sweep and structure signals", () => {
    const candles = pathSeries([
      [0, 105],
      [5, 103],
      [10, 100],
      [11, 101],
      [12, 102],
      [13, 103],
      [14, 104],
      [20, 106],
    ]);
    candles[14] = bar(dayString(14), 103, 104.5, 98, 101);
    const signals = collectSetupSignals(candles, "smc");
    expect(signals.some((signal) => signal.label.includes("sweep"))).toBe(true);
  });

  it("evaluates a bearish signal with inverted directional return", () => {
    const signals: EvaluatedSetupSignal[] = [
      {
        system: "turtle",
        label: "20-session breakdown",
        bias: "bearish",
        index: 0,
        timestamp: "2026-01-01T09:15:00.000Z",
        close: 100,
        outcomes: [
          {
            horizon: 5,
            returnPercent: -10,
            directionalReturn: 10,
            win: true,
            mfe: 12,
            mae: 2,
          },
        ],
      },
    ];
    const stats = signalStats(signals, [5])[0]!;
    expect(stats.winRate).toBe(100);
    expect(stats.avgReturn).toBe(10);
    expect(stats.avgMfe).toBe(12);
  });

  it("returns an empty history rather than throwing on a short series", () => {
    const candles = pathSeries([
      [0, 100],
      [3, 102],
    ]);
    const history = setupHistory(candles, "chart-pattern");
    expect(history.signals).toEqual([]);
    expect(history.stats.every((stats) => stats.sample === 0)).toBe(true);
  });
});
