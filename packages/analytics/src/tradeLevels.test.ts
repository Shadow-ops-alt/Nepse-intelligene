import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  detectTradeLevels,
  planFromChartPattern,
  type ChartPatternHit,
  type ChartPatternType,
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

describe("trade geometry for the new pattern families", () => {
  interface NewPatternCase {
    type: ChartPatternType;
    bias: ChartPatternHit["bias"];
    neckline: number;
    target: number;
    points: ChartPatternHit["points"];
    side: "buy" | "sell";
  }

  const CASES: NewPatternCase[] = [
    {
      type: "rectangle",
      bias: "neutral",
      neckline: 110,
      target: 120,
      side: "buy",
      points: [
        { index: 5, price: 110, kind: "high" },
        { index: 25, price: 110, kind: "high" },
        { index: 10, price: 100, kind: "low" },
        { index: 20, price: 100, kind: "low" },
      ],
    },
    {
      type: "rectangle",
      bias: "neutral",
      neckline: 100,
      target: 90,
      side: "sell",
      points: [
        { index: 5, price: 110, kind: "high" },
        { index: 25, price: 110, kind: "high" },
        { index: 10, price: 100, kind: "low" },
        { index: 20, price: 100, kind: "low" },
      ],
    },
    {
      type: "ascending-channel",
      bias: "neutral",
      neckline: 124,
      target: 136,
      side: "buy",
      points: [
        { index: 5, price: 112, kind: "high" },
        { index: 12, price: 118, kind: "high" },
        { index: 20, price: 124, kind: "high" },
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 106, kind: "low" },
        { index: 20, price: 112, kind: "low" },
      ],
    },
    {
      type: "descending-channel",
      bias: "neutral",
      neckline: 108,
      target: 96,
      side: "sell",
      points: [
        { index: 5, price: 128, kind: "high" },
        { index: 12, price: 122, kind: "high" },
        { index: 20, price: 116, kind: "high" },
        { index: 5, price: 120, kind: "low" },
        { index: 12, price: 114, kind: "low" },
        { index: 20, price: 108, kind: "low" },
      ],
    },
    {
      type: "high-tight-flag",
      bias: "bullish",
      neckline: 124,
      target: 140,
      side: "buy",
      points: [
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 125, kind: "high" },
        { index: 20, price: 124, kind: "high" },
        { index: 25, price: 118, kind: "low" },
      ],
    },
    {
      type: "flat-base",
      bias: "bullish",
      neckline: 110,
      target: 120,
      side: "buy",
      points: [
        { index: 10, price: 100, kind: "low" },
        { index: 25, price: 110, kind: "high" },
      ],
    },
    {
      type: "three-weeks-tight",
      bias: "bullish",
      neckline: 101,
      target: 110,
      side: "buy",
      points: [
        { index: 10, price: 99, kind: "low" },
        { index: 25, price: 101, kind: "high" },
      ],
    },
    {
      type: "breakaway-gap",
      bias: "bullish",
      neckline: 100.4,
      target: 106,
      side: "buy",
      points: [
        { index: 24, price: 100.4, kind: "high" },
        { index: 25, price: 102, kind: "low" },
      ],
    },
    {
      type: "runaway-gap",
      bias: "bullish",
      neckline: 100.4,
      target: 106,
      side: "buy",
      points: [
        { index: 24, price: 100.4, kind: "high" },
        { index: 25, price: 102, kind: "low" },
      ],
    },
    {
      type: "exhaustion-gap",
      bias: "bullish",
      neckline: 100.4,
      target: 106,
      side: "buy",
      points: [
        { index: 24, price: 100.4, kind: "high" },
        { index: 25, price: 102, kind: "low" },
      ],
    },
    {
      type: "gap-up",
      bias: "bullish",
      neckline: 100.4,
      target: 106,
      side: "buy",
      points: [
        { index: 24, price: 100.4, kind: "high" },
        { index: 25, price: 102, kind: "low" },
      ],
    },
    {
      type: "gap-down",
      bias: "bearish",
      neckline: 99.6,
      target: 94,
      side: "sell",
      points: [
        { index: 24, price: 99.6, kind: "low" },
        { index: 25, price: 98.2, kind: "high" },
      ],
    },
    {
      type: "v-top",
      bias: "bearish",
      neckline: 105,
      target: 90,
      side: "sell",
      points: [
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 120, kind: "high" },
        { index: 19, price: 105, kind: "low" },
      ],
    },
    {
      type: "v-bottom",
      bias: "bullish",
      neckline: 115,
      target: 130,
      side: "buy",
      points: [
        { index: 5, price: 120, kind: "high" },
        { index: 12, price: 100, kind: "low" },
        { index: 19, price: 115, kind: "high" },
      ],
    },
    {
      type: "diamond-top",
      bias: "bearish",
      neckline: 105,
      target: 90,
      side: "sell",
      points: [
        { index: 5, price: 110, kind: "high" },
        { index: 12, price: 130, kind: "high" },
        { index: 20, price: 105, kind: "low" },
      ],
    },
    {
      type: "diamond-bottom",
      bias: "bullish",
      neckline: 120,
      target: 135,
      side: "buy",
      points: [
        { index: 5, price: 120, kind: "high" },
        { index: 12, price: 100, kind: "low" },
        { index: 20, price: 120, kind: "high" },
      ],
    },
    {
      type: "ascending-broadening-wedge",
      bias: "bearish",
      neckline: 112,
      target: 100,
      side: "sell",
      points: [
        { index: 5, price: 110, kind: "high" },
        { index: 12, price: 118, kind: "high" },
        { index: 20, price: 128, kind: "high" },
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 106, kind: "low" },
        { index: 20, price: 114, kind: "low" },
      ],
    },
    {
      type: "descending-broadening-wedge",
      bias: "bullish",
      neckline: 130,
      target: 148,
      side: "buy",
      points: [
        { index: 5, price: 128, kind: "high" },
        { index: 12, price: 120, kind: "high" },
        { index: 20, price: 114, kind: "high" },
        { index: 5, price: 116, kind: "low" },
        { index: 12, price: 104, kind: "low" },
        { index: 20, price: 94, kind: "low" },
      ],
    },
    {
      type: "right-angled-ascending-broadening",
      bias: "bearish",
      neckline: 102,
      target: 92,
      side: "sell",
      points: [
        { index: 5, price: 112, kind: "high" },
        { index: 12, price: 120, kind: "high" },
        { index: 20, price: 128, kind: "high" },
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 100, kind: "low" },
        { index: 20, price: 100, kind: "low" },
      ],
    },
    {
      type: "right-angled-descending-broadening",
      bias: "bullish",
      neckline: 120,
      target: 134,
      side: "buy",
      points: [
        { index: 5, price: 120, kind: "high" },
        { index: 12, price: 120, kind: "high" },
        { index: 20, price: 120, kind: "high" },
        { index: 5, price: 112, kind: "low" },
        { index: 12, price: 104, kind: "low" },
        { index: 20, price: 96, kind: "low" },
      ],
    },
    {
      type: "big-w",
      bias: "bullish",
      neckline: 118,
      target: 136,
      side: "buy",
      points: [
        { index: 10, price: 100, kind: "low" },
        { index: 20, price: 118, kind: "high" },
        { index: 30, price: 100.5, kind: "low" },
      ],
    },
    {
      type: "big-m",
      bias: "bearish",
      neckline: 102,
      target: 84,
      side: "sell",
      points: [
        { index: 10, price: 120, kind: "high" },
        { index: 20, price: 102, kind: "low" },
        { index: 30, price: 120.4, kind: "high" },
      ],
    },
    {
      type: "three-rising-valleys",
      bias: "bullish",
      neckline: 120.5,
      target: 141,
      side: "buy",
      points: [
        { index: 5, price: 100, kind: "low" },
        { index: 12, price: 120, kind: "high" },
        { index: 20, price: 106, kind: "low" },
        { index: 26, price: 121, kind: "high" },
        { index: 32, price: 112, kind: "low" },
      ],
    },
    {
      type: "three-falling-peaks",
      bias: "bearish",
      neckline: 100.25,
      target: 80,
      side: "sell",
      points: [
        { index: 5, price: 120, kind: "high" },
        { index: 12, price: 100, kind: "low" },
        { index: 20, price: 114, kind: "high" },
        { index: 26, price: 100.5, kind: "low" },
        { index: 32, price: 108, kind: "high" },
      ],
    },
    {
      type: "measured-move",
      bias: "bullish",
      neckline: 120,
      target: 130,
      side: "buy",
      points: [
        { index: 5, price: 100, kind: "low" },
        { index: 15, price: 120, kind: "high" },
        { index: 25, price: 110, kind: "low" },
      ],
    },
    {
      type: "measured-move",
      bias: "bearish",
      neckline: 100,
      target: 90,
      side: "sell",
      points: [
        { index: 5, price: 120, kind: "high" },
        { index: 15, price: 100, kind: "low" },
        { index: 25, price: 110, kind: "high" },
      ],
    },
    {
      type: "island-reversal",
      bias: "bearish",
      neckline: 108,
      target: 104,
      side: "sell",
      points: [
        { index: 5, price: 110, kind: "high" },
        { index: 8, price: 114, kind: "high" },
        { index: 8, price: 108, kind: "low" },
        { index: 12, price: 100, kind: "low" },
      ],
    },
    {
      type: "island-reversal",
      bias: "bullish",
      neckline: 92,
      target: 96,
      side: "buy",
      points: [
        { index: 5, price: 90, kind: "low" },
        { index: 8, price: 86, kind: "low" },
        { index: 8, price: 92, kind: "high" },
        { index: 12, price: 100, kind: "high" },
      ],
    },
  ];

  it("produces direction-consistent entry, stop and targets for every new type", () => {
    const candles = flat(40, 108);
    for (const item of CASES) {
      const plan = planFromChartPattern(
        pattern({
          type: item.type,
          name: item.type,
          bias: item.bias,
          category: item.type.includes("gap")
            ? "gap"
            : item.bias === "neutral"
              ? "neutral"
              : "reversal",
          status: "confirmed",
          startIndex: 5,
          endIndex: Math.max(...item.points.map((point) => point.index)),
          neckline: item.neckline,
          target: item.target,
          points: item.points,
        }),
        candles,
      );
      expect(plan, item.type).not.toBeNull();
      expect(plan!.side, item.type).toBe(item.side);
      if (item.side === "buy") {
        expect(plan!.stop, item.type).toBeLessThan(plan!.entry);
        expect(plan!.targets[0], item.type).toBeGreaterThan(plan!.entry);
      } else {
        expect(plan!.stop, item.type).toBeGreaterThan(plan!.entry);
        expect(plan!.targets[0], item.type).toBeLessThan(plan!.entry);
      }
      expect(plan!.targets[0], item.type).toBe(item.target);
      expect(plan!.targets.length, item.type).toBe(3);
      expect(plan!.patternType, item.type).toBe(item.type);
    }
  });

  it("never emits failed or geometry-less plan targets", () => {
    const candles = flat(40, 108);
    expect(
      planFromChartPattern(
        pattern({ type: "rectangle", status: "failed", neckline: 110, target: 120 }),
        candles,
      ),
    ).toBeNull();
    expect(
      planFromChartPattern(
        pattern({
          type: "rectangle",
          category: "neutral",
          bias: "neutral",
          neckline: 110,
          target: 110,
        }),
        candles,
      ),
    ).toBeNull();
  });
});
