import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import type { FeeSchedule } from "./fees";
import { normalizeStrategy, runBacktest, type StrategyKind } from "./backtest";

const ZERO_COSTS: Partial<FeeSchedule> = {
  commissionTiers: [{ upTo: null, ratePercent: 0 }],
  minCommission: 0,
  sebonFeePercent: 0,
  dpChargePerScrip: 0,
  nameTransferFee: 0,
  cgtIndividualShortTermPercent: 0,
  cgtIndividualLongTermPercent: 0,
  cgtInstitutionPercent: 0,
  longTermHoldingDays: 365,
  cashDividendTaxPercent: 0,
  bonusTaxPercent: 0,
};

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(
  index: number,
  price: number,
  options: { volume?: number; low?: number; high?: number } = {},
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: price,
    high: options.high ?? price + 0.6,
    low: options.low ?? price - 0.6,
    close: price,
    volume: options.volume ?? 10_000,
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
      out.push(bar(out.length, y0 + ((y1 - y0) * step) / steps));
    }
  }
  return out;
}

function run(kind: StrategyKind, candles: Candle[]) {
  return runBacktest({
    symbols: [{ symbol: "TEST", candles }],
    config: {
      strategy: { kind },
      initialCapital: 100_000,
      positionSizing: { mode: "fixed", amount: 100_000 },
      maxPositions: 1,
      costs: { schedule: ZERO_COSTS, slippageBps: 0 },
      closeAtEnd: true,
    },
  });
}

const SYSTEMS: Array<[StrategyKind, Candle[]]> = [
  [
    "chartPattern",
    pathSeries([
      [0, 120],
      [10, 100],
      [18, 110],
      [26, 99.5],
      [36, 116],
      [50, 130],
    ]),
  ],
  [
    "smc",
    (() => {
      const candles = pathSeries([
        [0, 105],
        [5, 103],
        [10, 100],
        [11, 101],
        [12, 102],
        [13, 103],
        [14, 104],
        [20, 106],
        [30, 112],
      ]);
      candles[14] = {
        ...bar(14, 103),
        low: 98,
        close: 101,
      };
      return candles;
    })(),
  ],
  [
    "vsa",
    (() => {
      const candles = pathSeries([
        [0, 100],
        [20, 100],
        [30, 110],
        [40, 118],
      ]);
      candles[20] = {
        ...bar(20, 103, { volume: 30_000, low: 98, high: 106 }),
        open: 105,
        close: 103,
      };
      return candles;
    })(),
  ],
  [
    "priceAction",
    pathSeries([
      [0, 100],
      [10, 110],
      [20, 105],
      [30, 115],
      [40, 108],
      [50, 125],
    ]),
  ],
  [
    "momentum",
    pathSeries([
      [0, 100],
      [40, 80],
      [70, 120],
      [100, 130],
    ]),
  ],
  [
    "meanReversion",
    pathSeries([
      [0, 100],
      [5, 112],
      [15, 80],
      [25, 105],
      [35, 115],
    ]),
  ],
  [
    "turtle",
    pathSeries([
      [0, 100],
      [60, 140],
    ]),
  ],
];

describe("new backtest systems", () => {
  it("normalizes turtle lookbacks to 55/20", () => {
    const turtle = normalizeStrategy({ kind: "turtle" });
    expect(turtle.breakoutEntryLookback).toBe(55);
    expect(turtle.breakoutExitLookback).toBe(20);
  });

  it.each(SYSTEMS)("runs %s and produces a completed trade", (kind, candles) => {
    const result = run(kind, candles);
    expect(result.strategy.kind).toBe(kind);
    expect(result.equityCurve.length).toBeGreaterThan(0);
    expect(result.trades.length).toBeGreaterThan(0);
    expect(result.trades.every((trade) => trade.symbol === "TEST")).toBe(true);
    expect(result.trades.some((trade) => trade.returnPercent !== 0)).toBe(true);
  });
});
