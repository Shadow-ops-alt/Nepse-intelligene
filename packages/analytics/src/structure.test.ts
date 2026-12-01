import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { labeledSwings, latestStructureLabel, smartTrendlines } from "./structure";

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(index: number, price: number): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: price,
    high: price + 0.4,
    low: price - 0.4,
    close: price,
    volume: 10_000,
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

describe("market structure labels", () => {
  it("labels rising highs and lows as HH and HL", () => {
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
    const swings = labeledSwings(candles, 2, 2);
    const highs = swings.filter((swing) => swing.type === "high");
    const lows = swings.filter((swing) => swing.type === "low");
    expect(highs.map((swing) => swing.label)).toEqual(["HH", "HH", "HH"]);
    expect(lows.map((swing) => swing.label)).toEqual(["HL", "HL", "HL"]);
    expect(latestStructureLabel(candles, 2, 2)?.label).toBe("HL");
  });

  it("labels falling highs and lows as LH and LL", () => {
    const candles = path([
      [0, 120],
      [5, 110],
      [10, 118],
      [15, 108],
      [20, 116],
      [25, 106],
      [30, 114],
    ]);
    const swings = labeledSwings(candles, 2, 2);
    expect(
      swings.filter((swing) => swing.type === "high").map((swing) => swing.label),
    ).toEqual(["HH", "LH"]);
    expect(
      swings.filter((swing) => swing.type === "low").map((swing) => swing.label),
    ).toEqual(["HL", "LL", "LL"]);
  });
});

describe("smart trendlines", () => {
  it("finds a support line with several real touches", () => {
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
    const lines = smartTrendlines(candles, { left: 2, right: 2 });
    const support = lines.find((line) => line.kind === "support");
    expect(support).toBeDefined();
    expect(support!.touches).toBeGreaterThanOrEqual(3);
    expect(support!.broken).toBe(false);
    expect(support!.nearPrice || support!.distancePercent > 0).toBe(true);
    const resistance = lines.find((line) => line.kind === "resistance");
    expect(resistance).toBeDefined();
    expect(resistance!.touches).toBeGreaterThanOrEqual(3);
  });

  it("marks a support line broken when a close goes through it", () => {
    const candles = path([
      [0, 100],
      [5, 110],
      [10, 102],
      [15, 112],
      [20, 104],
      [25, 114],
      [30, 106],
      [35, 116],
      [40, 100],
    ]);
    const lines = smartTrendlines(candles, { left: 2, right: 2 });
    const support = lines.find((line) => line.kind === "support");
    expect(support).toBeDefined();
    expect(support!.broken).toBe(true);
    expect(support!.breakIndex).not.toBeNull();
  });

  it("returns nothing for a series too short to have structure", () => {
    expect(smartTrendlines([bar(0, 100), bar(1, 101)])).toEqual([]);
  });
});
