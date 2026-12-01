import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { detectTradeSetups, structureSummary } from "./setupEngine";

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(index: number, price: number, volume = 10_000): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: price - 0.2,
    high: price + 0.5,
    low: price - 0.5,
    close: price,
    volume,
    adjusted: false,
  };
}

function path(points: Array<[number, number]>): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      out.push(bar(out.length, y0 + ((y1 - y0) * step) / steps));
    }
  }
  return out;
}

function expectGeometry(setups: ReturnType<typeof detectTradeSetups>): void {
  for (const setup of setups) {
    expect(setup.riskPerShare).toBeGreaterThan(0);
    expect(setup.rewardPerShare).toBeGreaterThan(0);
    expect(setup.riskReward).toBeGreaterThan(0);
    expect(setup.targets.length).toBeGreaterThan(0);
    if (setup.side === "buy") {
      expect(setup.stop).toBeLessThan(setup.entry);
      expect(setup.targets[0]).toBeGreaterThan(setup.entry);
    } else {
      expect(setup.stop).toBeGreaterThan(setup.entry);
      expect(setup.targets[0]).toBeLessThan(setup.entry);
    }
  }
}

describe("trade setup engine", () => {
  it("creates a breakout setup with entry, stop, targets and risk", () => {
    const candles = Array.from({ length: 30 }, (_, index) => bar(index, 100));
    candles.push({
      ...bar(30, 110),
      open: 100,
      high: 111,
      low: 99,
      close: 110,
      volume: 50_000,
    });
    const setups = detectTradeSetups(candles);
    const breakout = setups.find((setup) => setup.system === "breakout-retest");
    expect(breakout).toBeDefined();
    expect(breakout!.side).toBe("buy");
    expect(breakout!.label).toContain("breakout");
    expect(breakout!.reasons.join(" ")).toContain("volume");
    expectGeometry(setups);
  });

  it("creates an SMC liquidity-sweep setup", () => {
    const candles = path([
      [0, 105],
      [5, 103],
      [10, 100],
      [11, 101],
      [12, 102],
      [13, 103],
      [14, 104],
      [20, 106],
      [21, 107],
    ]);
    candles[14] = {
      ...bar(14, 103),
      low: 98,
      close: 101,
    };
    const setups = detectTradeSetups(candles);
    const sweep = setups.find(
      (setup) => setup.system === "smc" && setup.label.includes("sweep"),
    );
    expect(sweep).toBeDefined();
    expect(sweep!.side).toBe("buy");
    expect(sweep!.stop).toBeLessThan(sweep!.entry);
    expectGeometry(setups);
  });

  it("creates a trendline support bounce when a bullish candle has volume", () => {
    const candles = path([
      [0, 100],
      [5, 110],
      [10, 102],
      [15, 112],
      [20, 104],
      [25, 114],
      [30, 106],
      [35, 116],
      [40, 108],
      [41, 110],
    ]);
    candles[41] = {
      ...bar(41, 110, 30_000),
      open: 108,
      high: 110.6,
      low: 107.8,
      close: 110,
    };
    const setups = detectTradeSetups(candles);
    const trendline = setups.find((setup) => setup.system === "trendline");
    expect(trendline).toBeDefined();
    expect(trendline!.side).toBe("buy");
    expect(trendline!.reasons.join(" ")).toContain("touches");
    expectGeometry(setups);
  });

  it("creates a chart-pattern setup for a confirmed double bottom", () => {
    const candles = path([
      [0, 120],
      [10, 100],
      [18, 110],
      [26, 99.5],
      [36, 116],
      [45, 118],
    ]);
    const setups = detectTradeSetups(candles);
    const pattern = setups.find((setup) => setup.system === "chart-pattern");
    expect(pattern).toBeDefined();
    expect(pattern!.side).toBe("buy");
    expect(pattern!.patternType).toBeDefined();
    expectGeometry(setups);
  });

  it("summarizes HH/HL labels and trendlines", () => {
    const candles = path([
      [0, 100],
      [5, 110],
      [10, 102],
      [15, 112],
      [20, 104],
      [25, 114],
      [30, 106],
      [35, 116],
    ]);
    const summary = structureSummary(candles);
    expect(summary.swings.some((swing) => swing.label === "HH")).toBe(true);
    expect(summary.swings.some((swing) => swing.label === "HL")).toBe(true);
    expect(summary.trendlines.length).toBeGreaterThan(0);
  });

  it("returns no setups for a short series", () => {
    expect(detectTradeSetups([bar(0, 100), bar(1, 101)])).toEqual([]);
  });
});
