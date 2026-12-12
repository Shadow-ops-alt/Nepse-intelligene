import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  detectTradeLevels,
  planFromChartPattern,
  type ChartPatternHit,
} from "./index";

function dayString(offset: number): string {
  const base = Date.parse("2025-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(index: number, price: number, wick = 0.8, volume = 1000): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: price,
    high: price + wick,
    low: price - wick,
    close: price,
    volume,
    adjusted: false,
  };
}

function flat(count: number, price = 100): Candle[] {
  return Array.from({ length: count }, (_, index) => bar(index, price, 0.6));
}

function pathSeries(points: Array<[number, number]>, wick = 0.8): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      out.push(bar(out.length, y0 + ((y1 - y0) * step) / steps, wick));
    }
  }
  return out;
}

function pattern(overrides: Partial<ChartPatternHit>): ChartPatternHit {
  return {
    type: "double-bottom",
    name: "Double bottom (W)",
    category: "reversal",
    bias: "bullish",
    status: "confirmed",
    startIndex: 5,
    endIndex: 20,
    neckline: 110,
    target: 122,
    confidence: 0.8,
    points: [
      { index: 5, price: 100, kind: "low" },
      { index: 12, price: 110, kind: "high" },
      { index: 20, price: 100.5, kind: "low" },
    ],
    description: "Two swing lows near 100 with a peak at 110.",
    ...overrides,
  };
}

describe("chart-pattern trade levels", () => {
  it("draws a bullish bottom with stop below and targets above", () => {
    const candles = flat(40, 106);
    const plan = planFromChartPattern(pattern({}), candles);
    expect(plan).not.toBeNull();
    expect(plan!.side).toBe("buy");
    expect(plan!.entry).toBe(110);
    expect(plan!.stop).toBeLessThan(plan!.entry);
    expect(plan!.targets[0]).toBe(122);
    expect(plan!.targetBases[0]).toBe("measured move");
    expect(plan!.targets.length).toBe(3);
    expect(plan!.targets[1]!).toBeGreaterThan(plan!.targets[0]!);
    expect(plan!.targets[2]!).toBeGreaterThan(plan!.targets[1]!);
    expect(plan!.riskReward).toBeGreaterThan(0);
    expect(plan!.entryZone.high).toBeGreaterThanOrEqual(plan!.entry);
  });

  it("draws a bearish top with stop above and targets below", () => {
    const candles = flat(40, 112);
    const plan = planFromChartPattern(
      pattern({
        type: "double-top",
        name: "Double top (M)",
        bias: "bearish",
        points: [
          { index: 5, price: 120, kind: "high" },
          { index: 12, price: 108, kind: "low" },
          { index: 20, price: 120.5, kind: "high" },
        ],
        neckline: 108,
        target: 96,
      }),
      candles,
    );
    expect(plan).not.toBeNull();
    expect(plan!.side).toBe("sell");
    expect(plan!.entry).toBe(108);
    expect(plan!.stop).toBeGreaterThan(plan!.entry);
    expect(plan!.targets[0]).toBe(96);
    expect(plan!.targets.length).toBe(3);
    expect(plan!.targets[1]!).toBeLessThan(plan!.targets[0]!);
    expect(plan!.targets[2]!).toBeLessThan(plan!.targets[1]!);
  });

  it("infers a side for neutral bilateral patterns from target vs neckline", () => {
    const candles = flat(40, 108);
    const plan = planFromChartPattern(
      pattern({
        type: "symmetrical-triangle",
        name: "Symmetrical triangle",
        bias: "neutral",
        category: "neutral",
        points: [
          { index: 5, price: 115, kind: "high" },
          { index: 12, price: 112.5, kind: "high" },
          { index: 20, price: 110, kind: "high" },
          { index: 5, price: 100, kind: "low" },
          { index: 12, price: 104, kind: "low" },
          { index: 20, price: 108, kind: "low" },
        ],
        neckline: 110,
        target: 120,
      }),
      candles,
    );
    expect(plan).not.toBeNull();
    expect(plan!.side).toBe("buy");
    expect(plan!.stop).toBeLessThan(plan!.entry);
    expect(plan!.targets[0]).toBe(120);
  });

  it("returns nothing when the detected setup has no usable geometry", () => {
    const candles = flat(40);
    expect(
      planFromChartPattern(
        pattern({ neckline: undefined, target: undefined }),
        candles,
      ),
    ).toBeNull();
    expect(planFromChartPattern(pattern({ status: "failed" }), candles)).toBeNull();
  });
});

describe("trade-level ranking", () => {
  it("returns an empty list when no actionable setup exists", () => {
    expect(detectTradeLevels(flat(25))).toEqual([]);
    expect(detectTradeLevels(flat(19))).toEqual([]);
  });

  it("keeps bullish and bearish plans direction-consistent", () => {
    const bullish = detectTradeLevels(
      pathSeries([
        [0, 120],
        [10, 100],
        [18, 110],
        [26, 99.5],
        [36, 116],
        [48, 122],
      ]),
    );
    expect(bullish.length).toBeGreaterThan(0);
    for (const plan of bullish) {
      if (plan.side === "buy") {
        expect(plan.stop).toBeLessThan(plan.entry);
        expect(plan.targets[0]).toBeGreaterThan(plan.entry);
      } else {
        expect(plan.stop).toBeGreaterThan(plan.entry);
        expect(plan.targets[0]).toBeLessThan(plan.entry);
      }
      expect(plan.targets.length).toBeGreaterThan(0);
      expect(plan.targets.length).toBeLessThanOrEqual(3);
      expect(plan.result.state).toBeDefined();
      if (plan.result.state !== "waiting") {
        // A sell is in profit when price falls, so points and percent share
        // the same sign.
        expect(Math.sign(plan.result.profitPoints)).toBe(
          Math.sign(plan.result.profitPercent),
        );
      }
    }

    const bearish = detectTradeLevels(
      pathSeries([
        [0, 100],
        [10, 120],
        [18, 110],
        [26, 120.5],
        [36, 104],
        [48, 98],
      ]),
    );
    expect(bearish.length).toBeGreaterThan(0);
    for (const plan of bearish) {
      if (plan.side === "buy") {
        expect(plan.stop).toBeLessThan(plan.entry);
      } else {
        expect(plan.stop).toBeGreaterThan(plan.entry);
        expect(plan.targets[0]).toBeLessThan(plan.entry);
      }
    }
  });
});
