import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  CHART_STRATEGY_IDS,
  CHART_STRATEGY_LABELS,
  detectChartStrategies,
  summarizeChartStrategies,
  type ChartStrategyConfluence,
  type ChartStrategyId,
} from "./strategyConfluence";
import { analyzeSmc } from "./smc";
import type { ChartPatternHit } from "./chartPatterns";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(
  index: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 1000,
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T15:00:00+05:45`,
    open,
    high,
    low,
    close,
    volume,
    adjusted: false,
  };
}

function flat(
  count: number,
  price = 100,
  wick = 0.5,
  start = 0,
): Candle[] {
  return Array.from({ length: count }, (_, k) =>
    bar(start + k, price, price + wick, price - wick, price),
  );
}

function ramp(
  count: number,
  from: number,
  to: number,
  start = 0,
  wick = 0.4,
  volume = 1000,
): Candle[] {
  const out: Candle[] = [];
  for (let k = 0; k < count; k += 1) {
    const open = from + ((to - from) * k) / count;
    const close = from + ((to - from) * (k + 1)) / count;
    out.push(
      bar(
        start + k,
        open,
        Math.max(open, close) + wick,
        Math.min(open, close) - wick,
        close,
        volume,
      ),
    );
  }
  return out;
}

function path(
  points: Array<[number, number]>,
  wick = 0.4,
  volume = 1000,
): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      const price = y0 + ((y1 - y0) * step) / steps;
      out.push(bar(out.length, price, price + wick, price - wick, price, volume));
    }
  }
  return out;
}

function pick(
  strategies: readonly ChartStrategyConfluence[],
  id: ChartStrategyId,
): ChartStrategyConfluence {
  const found = strategies.find((strategy) => strategy.id === id);
  if (!found) throw new Error(`missing strategy ${id}`);
  return found;
}

/** Triple-bottom path that the default chart-pattern detector confirms. */
function tripleBottomCandles(): Candle[] {
  return path(
    [
      [0, 120],
      [8, 100],
      [14, 110],
      [22, 99.5],
      [28, 110],
      [36, 100],
      [46, 116],
    ],
    0.4,
  );
}

function tripleTopCandles(): Candle[] {
  return path(
    [
      [0, 100],
      [8, 120],
      [14, 110],
      [22, 120.5],
      [28, 110],
      [36, 120],
      [46, 104],
    ],
    0.4,
  );
}

function cupCandles(): Candle[] {
  return path(
    [
      [0, 120],
      [8, 118],
      [16, 105],
      [30, 95],
      [45, 98],
      [60, 110],
      [75, 119],
      [82, 120],
      [86, 112],
      [90, 118],
      [95, 125],
    ],
    0.4,
  );
}

function fvgPullbackBuyCandles(): Candle[] {
  const candles: Candle[] = [];
  for (let i = 0; i < 20; i += 1) candles.push(bar(i, 100, 100.3, 99.7, 100));
  candles.push(...ramp(8, 100, 107.2, 20, 0.2));
  candles.push(bar(28, 107, 108.2, 106.8, 108));
  candles.push(bar(29, 108.6, 112, 108.4, 111.5));
  candles.push(bar(30, 111.8, 113, 110.5, 112.5));
  candles.push(bar(31, 112.5, 114.2, 112, 113.8));
  candles.push(bar(32, 113.8, 115.2, 113.2, 114.8));
  candles.push(bar(33, 115, 115, 110.4, 111.5, 1500));
  candles.push(bar(34, 111, 113.2, 110.8, 112.8, 1800));
  return candles;
}

function fvgPullbackSellCandles(): Candle[] {
  const candles: Candle[] = [];
  for (let i = 0; i < 20; i += 1) candles.push(bar(i, 112, 112.3, 111.7, 112));
  candles.push(...ramp(8, 112, 104.8, 20, 0.2));
  candles.push(bar(28, 105, 105.2, 103.6, 103.8));
  candles.push(bar(29, 103.4, 103.6, 100, 100.5));
  candles.push(bar(30, 100.2, 101.5, 99, 99.5));
  candles.push(bar(31, 99.5, 100, 98, 98.2));
  candles.push(bar(32, 98.2, 98.5, 97, 97.2));
  candles.push(bar(33, 97.2, 103, 97.1, 101.6, 1500));
  candles.push(bar(34, 101.6, 102, 99.5, 99.8, 1800));
  return candles;
}

function obDemandRbrCandles(): Candle[] {
  const baseline = flat(8, 100, 0.5, 0);
  const prior = ramp(8, 94, 106, 8, 0.4);
  const legEnd = prior[prior.length - 1]!;
  prior[prior.length - 1] = bar(15, legEnd.open, 108.5, legEnd.low, 106);
  const base = Array.from({ length: 4 }, (_, i) =>
    bar(16 + i, 106, 106.5, 105.5, 106 + (i % 2 === 0 ? 0.2 : -0.2)),
  );
  const impulse = bar(20, 106, 111.2, 105.9, 111);
  const continuation = bar(21, 111, 112, 110, 111.5);
  const pullback = bar(22, 111, 111.5, 105.8, 106.4, 1500);
  const reclaim = bar(23, 106.4, 112, 106.2, 111, 1800);
  return [...baseline, ...prior, ...base, impulse, continuation, pullback, reclaim];
}

function obSupplyDbdsCandles(): Candle[] {
  const baseline = flat(8, 118, 0.5, 0);
  const prior = ramp(8, 118, 106, 8, 0.4);
  const legEnd = prior[prior.length - 1]!;
  prior[prior.length - 1] = bar(15, legEnd.open, 119, 103.5, 106);
  const base = Array.from({ length: 4 }, (_, i) =>
    bar(16 + i, 106, 106.5, 105.5, 106 + (i % 2 === 0 ? -0.2 : 0.2)),
  );
  const impulse = bar(20, 106, 106.2, 100.8, 101);
  const continuation = bar(21, 101, 101.5, 100, 100.5);
  const pullback = bar(22, 100.5, 106.2, 100.4, 105.8, 1500);
  const reclaim = bar(23, 105.8, 106, 100.2, 100.5, 1800);
  return [...baseline, ...prior, ...base, impulse, continuation, pullback, reclaim];
}

const NOT_CLAIMING = /predict|guarant|sure shot/i;

describe("chart strategy confluences", () => {
  it("exports exactly the four client strategy ids in order with labels", () => {
    expect([...CHART_STRATEGY_IDS]).toEqual([
      "triple-bottom-fvg",
      "fvg-institutional-pullback",
      "ob-demand-rbr",
      "cup-handle",
    ]);
    expect(CHART_STRATEGY_LABELS["triple-bottom-fvg"]).toBe("Triple Bottom + FVG");
    expect(CHART_STRATEGY_LABELS["fvg-institutional-pullback"]).toBe("FVG Institutional Pullback");
    expect(CHART_STRATEGY_LABELS["ob-demand-rbr"]).toBe("OB + Demand (RBR)");
    expect(CHART_STRATEGY_LABELS["cup-handle"]).toBe("Cup & Handle");
  });

  it("returns all four as none with null levels on flat or insufficient candles", () => {
    for (const candles of [flat(10), flat(60)]) {
      const strategies = detectChartStrategies(candles);
      expect(strategies.map((strategy) => strategy.id)).toEqual([...CHART_STRATEGY_IDS]);
      for (const strategy of strategies) {
        expect(strategy.status).toBe("none");
        expect(strategy.side).toBe("buy");
        expect(strategy.entry).toBeNull();
        expect(strategy.stop).toBeNull();
        expect(strategy.targets).toEqual([]);
        expect(strategy.riskReward).toBeNull();
        expect(strategy.confidence).toBeNull();
        expect(strategy.evidence).toEqual([]);
        expect(strategy.basis.length).toBeGreaterThan(10);
        expect(strategy.note).toMatch(/not a forecast/i);
      }
      expect(summarizeChartStrategies(strategies)).toMatchObject({
        total: 4,
        detected: 0,
        watch: 0,
      });
    }
  });

  it("detects Triple Bottom + FVG (buy) and its Triple Top + bearish FVG analog (sell)", () => {
    const buy = pick(detectChartStrategies(tripleBottomCandles()), "triple-bottom-fvg");
    expect(buy.status).toBe("detected");
    expect(buy.side).toBe("buy");
    expect(buy.entry).toBeCloseTo(110.4, 2);
    expect(buy.stop).toBeLessThan(buy.entry!);
    expect(buy.targets.length).toBeGreaterThanOrEqual(1);
    for (const target of buy.targets) expect(target).toBeGreaterThan(buy.entry!);
    expect(buy.targets[0]).toBeCloseTo(121.7, 1);
    expect(buy.riskReward).toBeGreaterThan(0);
    expect(buy.confidence).toBeGreaterThanOrEqual(50);
    const kinds = buy.evidence.map((item) => item.kind);
    expect(kinds).toContain("pattern");
    expect(kinds).toContain("fvg");
    expect(kinds.some((kind) => kind === "bos" || kind === "choch")).toBe(true);
    expect(buy.basis).toMatch(/measured move/);
    expect(buy.basis).toMatch(/Targets derive only from measured move/);
    expect(buy.label).toBe("Triple Bottom + FVG");

    const sell = pick(detectChartStrategies(tripleTopCandles()), "triple-bottom-fvg");
    expect(sell.status).toBe("detected");
    expect(sell.side).toBe("sell");
    expect(sell.entry).toBeCloseTo(109.6, 2);
    expect(sell.stop).toBeGreaterThan(sell.entry!);
    for (const target of sell.targets) expect(target).toBeLessThan(sell.entry!);
    expect(sell.note).toMatch(/Bearish analog/);
  });

  it("does not match Triple Bottom + FVG when the pattern has no matching unfilled FVG", () => {
    // Inject the confirmed pattern onto a flat series that has no gaps.
    const patterns: ChartPatternHit[] = [
      {
        type: "triple-bottom",
        name: "Triple bottom",
        category: "reversal",
        bias: "bullish",
        status: "confirmed",
        startIndex: 5,
        endIndex: 30,
        neckline: 105,
        target: 112,
        confidence: 0.8,
        points: [
          { index: 10, price: 100, kind: "low" },
          { index: 20, price: 105, kind: "high" },
          { index: 30, price: 100, kind: "low" },
        ],
        description: "Injected triple bottom for a no-FVG control.",
      },
    ];
    const strategy = pick(
      detectChartStrategies(flat(60), { patterns }),
      "triple-bottom-fvg",
    );
    expect(strategy.status).toBe("none");
    expect(strategy.entry).toBeNull();
    expect(strategy.basis).toMatch(/no matching unfilled bullish FVG/);
  });

  it("detects the FVG institutional pullback in both directions and watches an unreclaimed retest", () => {
    const buy = pick(
      detectChartStrategies(fvgPullbackBuyCandles()),
      "fvg-institutional-pullback",
    );
    expect(buy.status).toBe("detected");
    expect(buy.side).toBe("buy");
    expect(buy.entry).toBeCloseTo(110.5, 2);
    expect(buy.stop).toBeLessThan(buy.entry!);
    for (const target of buy.targets) expect(target).toBeGreaterThan(buy.entry!);
    expect(buy.riskReward).toBeGreaterThan(0);
    expect(buy.evidence.map((item) => item.kind)).toContain("fvg");
    expect(buy.basis).toMatch(/FVG pullback rejected/);
    expect(buy.basis).toMatch(/retested at session 33 and reclaimed at session 34/);
    expect(buy.basis).toMatch(/measured move \(FVG impulse leg height\)/);

    const sell = pick(
      detectChartStrategies(fvgPullbackSellCandles()),
      "fvg-institutional-pullback",
    );
    expect(sell.status).toBe("detected");
    expect(sell.side).toBe("sell");
    expect(sell.entry).toBeCloseTo(101.5, 2);
    expect(sell.stop).toBeGreaterThan(sell.entry!);
    for (const target of sell.targets) expect(target).toBeLessThan(sell.entry!);
    expect(sell.note).toMatch(/Bearish analog/);

    // Truncate before the reclaim candle: pullback touched the gap but has
    // not closed back beyond it, so the strategy is a watch only.
    const unreclaimed = fvgPullbackBuyCandles().slice(0, 34);
    const watch = pick(
      detectChartStrategies(unreclaimed),
      "fvg-institutional-pullback",
    );
    expect(watch.status).toBe("watch");
    expect(watch.side).toBe("buy");
    expect(watch.basis).toMatch(/FVG pullback being monitored/);
  });

  it("detects OB + Demand (RBR) with a matching order block and retest, plus the supply analog", () => {
    const buy = pick(detectChartStrategies(obDemandRbrCandles()), "ob-demand-rbr");
    expect(buy.status).toBe("detected");
    expect(buy.side).toBe("buy");
    expect(buy.entry).toBeCloseTo(106.5, 2);
    expect(buy.stop).toBeLessThan(buy.entry!);
    expect(buy.stop).toBeCloseTo(104.86, 1);
    expect(buy.targets[0]).toBeCloseTo(112.2, 1);
    for (const target of buy.targets) expect(target).toBeGreaterThan(buy.entry!);
    expect(buy.riskReward).toBeCloseTo(3.48, 1);
    const kinds = buy.evidence.map((item) => item.kind);
    expect(kinds).toContain("demand");
    expect(kinds).toContain("ob");
    expect(buy.basis).toMatch(/Rally–Base–Rally \(RBR\) demand base/);
    expect(buy.basis).toMatch(/Retested and reclaimed/);

    const sell = pick(detectChartStrategies(obSupplyDbdsCandles()), "ob-demand-rbr");
    expect(sell.status).toBe("detected");
    expect(sell.side).toBe("sell");
    expect(sell.entry).toBeCloseTo(105.5, 2);
    expect(sell.stop).toBeGreaterThan(sell.entry!);
    for (const target of sell.targets) expect(target).toBeLessThan(sell.entry!);
    expect(sell.evidence.map((item) => item.kind)).toContain("supply");
    expect(sell.basis).toMatch(/Drop–Base–Drop \(DBD\) supply base/);

    // Same base candles but with no order blocks: the OB + Demand confluence
    // is not met and the strategy stays none.
    const smc = { ...analyzeSmc(obDemandRbrCandles()), orderBlocks: [] };
    const noOb = pick(
      detectChartStrategies(obDemandRbrCandles(), { smc }),
      "ob-demand-rbr",
    );
    expect(noOb.status).toBe("none");
    expect(noOb.basis).toMatch(/no matching bullish order block/);
  });

  it("detects Cup & Handle (buy) and its inverted bearish analog, and watches a forming cup", () => {
    const buy = pick(detectChartStrategies(cupCandles()), "cup-handle");
    expect(buy.status).toBe("detected");
    expect(buy.side).toBe("buy");
    expect(buy.entry).toBeCloseTo(122.9, 2);
    expect(buy.stop).toBeCloseTo(114.21, 1);
    expect(buy.targets[0]).toBeCloseTo(150.8, 1);
    for (const target of buy.targets) expect(target).toBeGreaterThan(buy.entry!);
    expect(buy.riskReward).toBeCloseTo(3.21, 1);
    expect(buy.evidence.map((item) => item.kind)).toContain("pattern");
    expect(buy.basis).toMatch(/Cup and handle \(confirmed\)/);
    expect(buy.basis).toMatch(/measured move \(cup depth projected from rim\)/);

    // Inverted cup & handle analog (pattern injected; existing detector emits
    // inverted cups only in its forming/failed states).
    const sources = tripleTopCandles();
    const inverted: ChartPatternHit[] = [
      {
        type: "inverted-cup-and-handle",
        name: "Inverted cup and handle",
        category: "reversal",
        bias: "bearish",
        status: "confirmed",
        startIndex: 4,
        endIndex: 42,
        neckline: 112,
        target: 89,
        confidence: 0.72,
        points: [
          { index: 8, price: 112, kind: "low" },
          { index: 25, price: 135, kind: "high" },
          { index: 35, price: 112, kind: "low" },
          { index: 42, price: 118, kind: "high" },
        ],
        description: "Rounded top above comparable rims with a shallow handle.",
      },
    ];
    const sell = pick(
      detectChartStrategies(sources, { patterns: inverted }),
      "cup-handle",
    );
    expect(sell.status).toBe("detected");
    expect(sell.side).toBe("sell");
    expect(sell.entry).toBeCloseTo(112, 2);
    expect(sell.stop).toBeGreaterThan(sell.entry!);
    expect(sell.targets[0]).toBeCloseTo(89, 1);
    for (const target of sell.targets) expect(target).toBeLessThan(sell.entry!);
    expect(sell.note).toMatch(/Bearish analog/);

    const forming: ChartPatternHit = {
      type: "cup-and-handle",
      name: "Cup and handle",
      category: "continuation",
      bias: "bullish",
      status: "forming",
      startIndex: 0,
      endIndex: 80,
      neckline: 122,
      target: 148,
      confidence: 0.7,
      points: [
        { index: 10, price: 120, kind: "high" },
        { index: 40, price: 95, kind: "low" },
        { index: 75, price: 120, kind: "high" },
        { index: 80, price: 112, kind: "low" },
      ],
      description: "Forming cup for a watch control.",
    };
    const watch = pick(
      detectChartStrategies(cupCandles(), { patterns: [forming] }),
      "cup-handle",
    );
    expect(watch.status).toBe("watch");
    expect(watch.side).toBe("buy");
  });

  it("only uses direction-valid targets and never claims prediction wording", () => {
    const sets = [
      tripleBottomCandles(),
      fvgPullbackBuyCandles(),
      obDemandRbrCandles(),
      cupCandles(),
    ];
    for (const candles of sets) {
      const strategies = detectChartStrategies(candles);
      for (const strategy of strategies) {
        if (strategy.status === "none") continue;
        expect(strategy.entry).not.toBeNull();
        expect(strategy.stop).not.toBeNull();
        expect(strategy.riskReward).not.toBeNull();
        expect(strategy.confidence).not.toBeNull();
        expect(strategy.targets.length).toBeGreaterThanOrEqual(1);
        expect(strategy.targets.length).toBeLessThanOrEqual(3);
        for (const target of strategy.targets) {
          if (strategy.side === "buy") expect(target).toBeGreaterThan(strategy.entry!);
          else expect(target).toBeLessThan(strategy.entry!);
        }
        expect(strategy.basis).toMatch(/Targets derive only from measured move/);
      }
      expect(JSON.stringify(strategies)).not.toMatch(NOT_CLAIMING);
    }
  });

  it("summarizes per-strategy statuses", () => {
    const strategies = detectChartStrategies(tripleBottomCandles());
    const summary = summarizeChartStrategies(strategies);
    expect(summary.total).toBe(4);
    expect(summary.detected).toBe(
      strategies.filter((strategy) => strategy.status === "detected").length,
    );
    expect(summary.watch).toBe(
      strategies.filter((strategy) => strategy.status === "watch").length,
    );
    expect(summary.byId["triple-bottom-fvg"]).toBe("detected");
  });
});
