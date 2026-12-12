import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { analyzeSmc, smartMoneyRead } from "./smc";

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

function pathSeries(points: Array<[number, number]>, wick = 0.4): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      const price = y0 + ((y1 - y0) * step) / steps;
      out.push(bar(dayString(out.length), price, price + wick, price - wick, price));
    }
  }
  return out;
}

describe("SMC / ICT detection", () => {
  it("finds the last opposing candle before a displacement as an order block", () => {
    const candles: Candle[] = [];
    for (let index = 0; index < 24; index += 1) {
      // Flat 100–101 baseline so ATR is about one point.
      candles.push(bar(dayString(index), 100.5, 101, 100, 100.5));
    }
    candles.push(bar(dayString(24), 101, 101.2, 98.8, 99)); // bearish candle
    candles.push(bar(dayString(25), 99, 110.5, 98.9, 110)); // bullish displacement
    const analysis = analyzeSmc(candles, { lookback: 60 });
    const block = analysis.orderBlocks.find((item) => item.kind === "bullish");
    expect(block).toBeDefined();
    expect(block!.low).toBeCloseTo(98.8, 5);
    expect(block!.high).toBeCloseTo(101.2, 5);
    expect(block!.strength).toBeGreaterThan(1.5);
  });

  it("detects a three-candle fair value gap and whether it filled", () => {
    const candles = [
      bar(dayString(0), 99, 100, 98.5, 99.5),
      bar(dayString(1), 100, 107, 100, 106),
      bar(dayString(2), 106, 108, 105, 107),
      bar(dayString(3), 107, 108, 99.5, 101), // trades fully through the gap
    ];
    const analysis = analyzeSmc(candles, { lookback: 20 });
    const gap = analysis.fairValueGaps.find((item) => item.kind === "bullish");
    expect(gap).toBeDefined();
    expect(gap!.low).toBeCloseTo(100, 5);
    expect(gap!.high).toBeCloseTo(105, 5);
    expect(gap!.filled).toBe(true);
  });

  it("clusters equal highs into buy-side liquidity", () => {
    const candles = pathSeries([
      [0, 110],
      [10, 120],
      [20, 112],
      [30, 120.1],
      [40, 112],
    ]);
    const analysis = analyzeSmc(candles, { lookback: 80, liquidityTolerance: 0.005 });
    const pool = analysis.liquidityPools.find((item) => item.kind === "buy-side");
    expect(pool).toBeDefined();
    expect(pool!.indexes.length).toBeGreaterThanOrEqual(2);
    expect(pool!.swept).toBe(false);
  });

  it("detects a wick below a swing low that closes back above it", () => {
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
    // Replace bar 14 with a long lower wick that reclaims the swing low.
    candles[14] = bar(dayString(14), 103, 104.5, 98, 101);
    const analysis = analyzeSmc(candles, { lookback: 40 });
    const sweep = analysis.sweeps.find((item) => item.kind === "bullish");
    expect(sweep).toBeDefined();
    expect(sweep!.level).toBeCloseTo(99.6, 5);
    expect(sweep!.extreme).toBeCloseTo(98, 5);
  });

  it("reports the dealing range and premium/discount position", () => {
    const candles = pathSeries([
      [0, 100],
      [30, 120],
      [60, 112],
    ]);
    const analysis = analyzeSmc(candles, { lookback: 80, rangeLookback: 80 });
    expect(analysis.dealingRange).not.toBeNull();
    const range = analysis.dealingRange!;
    expect(range.high).toBeCloseTo(120.4, 5);
    expect(range.low).toBeCloseTo(99.6, 5);
    expect(range.equilibrium).toBeCloseTo((range.high + range.low) / 2, 5);
    expect(range.zone).toBe("premium");
    expect(range.oteBuyLow).toBeLessThan(range.oteBuyHigh);
    expect(range.oteSellLow).toBeLessThan(range.oteSellHigh);
  });

  it("returns BOS/CHoCH structure alongside the zones", () => {
    const candles = pathSeries([
      [0, 100],
      [10, 110],
      [20, 105],
      [30, 115],
      [40, 108],
    ]);
    const analysis = analyzeSmc(candles, { lookback: 60 });
    expect(Array.isArray(analysis.structure)).toBe(true);
    expect(analysis.structure.some((event) => event.type === "BOS")).toBe(true);
  });
});

describe("smartMoneyRead", () => {
  it("needs enough candles to form a read", () => {
    expect(smartMoneyRead(pathSeries([[0, 100], [10, 101]]))).toBeNull();
  });

  it("puts the buy target at or below and the sell target at or above the close", () => {
    const candles = pathSeries([
      [0, 100],
      [30, 120],
      [60, 112],
    ]);
    const close = candles.at(-1)!.close;
    const analysis = analyzeSmc(candles, { lookback: 80, rangeLookback: 80 });
    const read = smartMoneyRead(candles, analysis);
    expect(read).not.toBeNull();
    expect(read!.buyTarget).toBeLessThanOrEqual(close);
    expect(read!.sellTarget).toBeGreaterThanOrEqual(close);
    expect(read!.buyZone.low).toBeLessThanOrEqual(read!.buyZone.high);
    expect(read!.sellZone.low).toBeLessThanOrEqual(read!.sellZone.high);
    expect(["High", "Medium", "Low", "None"]).toContain(read!.level);
    expect(["buy", "sell", "neutral"]).toContain(read!.bias);
  });

  it("falls back to an ATR band when there is no structural level", () => {
    const candles = Array.from({ length: 20 }, (_, index) =>
      bar(dayString(index), 100, 100, 100, 100),
    );
    const read = smartMoneyRead(candles);
    expect(read).not.toBeNull();
    expect(read!.level).toBe("None");
    expect(read!.buyBasis).toBe("ATR volatility band");
    expect(read!.sellBasis).toBe("ATR volatility band");
    expect(read!.buyTarget).toBeLessThan(100);
    expect(read!.sellTarget).toBeGreaterThan(100);
  });
});
