import type { Candle } from "@stock/core";
import { describe, expect, it } from "vitest";
import { keyLevelBreakouts, pivotLevels } from "./keyLevels";
import { screenCandles, type ScreenerRow } from "./portfolio";
import {
  TECHNICAL_SCREENS,
  screenMatches,
  summarizeScreens,
} from "./screens";
import { ichimoku } from "./technicals";

const base = {
  symbol: "TEST",
  lastClose: 100,
  changePercent: 1,
  rsi14: 50,
  rsiPrev: 49,
  volumeRatio: 1,
  trend: "up",
  signalRating: "bullish",
  patterns: [],
  aboveSma20: true,
  aboveSma50: true,
  aboveSma200: true,
  cross: null,
  adx14: 20,
  ichimokuBullish: false,
  macdState: "bullish",
  volumeBreakout: false,
  stochK: null,
  stochD: null,
  stochKPrev: null,
  stochDPrev: null,
  previousClose: 99,
  prevHigh: 100,
  prevLow: 90,
  lastOpen: 99,
  lastHigh: 101,
  lastLow: 95,
} as unknown as ScreenerRow;

const row = (overrides: Partial<ScreenerRow> = {}): ScreenerRow => ({
  ...base,
  ...overrides,
});

describe("technical screens", () => {
  it("ships the fifteen requested screens in four groups", () => {
    expect(TECHNICAL_SCREENS).toHaveLength(15);
    expect(new Set(TECHNICAL_SCREENS.map((screen) => screen.id)).size).toBe(15);
    expect(new Set(TECHNICAL_SCREENS.map((screen) => screen.group))).toEqual(
      new Set(["Trend", "Momentum", "Combo", "Pattern"]),
    );
  });

  it("counts each screen over the same rows", () => {
    const rows = [
      row({
        symbol: "AAA",
        cross: { type: "golden", sessionsAgo: 3 },
        rsi14: 25,
        signalRating: "strong-bullish",
      }),
      row({
        symbol: "BBB",
        cross: { type: "death", sessionsAgo: 2 },
        macdState: "bearish",
      }),
      row({ symbol: "CCC", rsi14: 75, aboveSma200: false }),
    ];
    const summary = summarizeScreens(rows);
    const byId = new Map(summary.map((screen) => [screen.id, screen.count]));

    expect(byId.get("golden-cross")).toBe(1);
    expect(byId.get("death-cross")).toBe(1);
    expect(byId.get("rsi-oversold")).toBe(1);
    expect(byId.get("rsi-overbought")).toBe(1);
    expect(byId.get("strong-buy-consensus")).toBe(1);
    expect(byId.get("macd-bullish")).toBe(2);
    expect(byId.get("above-all-mas")).toBe(2);
  });

  it("detects a stochastic oversold cross only when %K turns up", () => {
    const cross = row({
      stochK: 25,
      stochD: 20,
      stochKPrev: 15,
      stochDPrev: 18,
    });
    const alreadyUp = row({
      stochK: 28,
      stochD: 22,
      stochKPrev: 24,
      stochDPrev: 21,
    });
    const notOversold = row({
      stochK: 55,
      stochD: 50,
      stochKPrev: 45,
      stochDPrev: 48,
    });
    // The cross happened above 30 even though the current %D is below it.
    const crossedAboveThirty = row({
      stochK: 30,
      stochD: 29.08,
      stochKPrev: 33.33,
      stochDPrev: 38.65,
    });
    // Missing history cannot establish that a cross happened.
    const missingPrevious = row({
      stochK: 25,
      stochD: 20,
      stochKPrev: 15,
      stochDPrev: null,
    });
    const summary = (candidate: ScreenerRow) =>
      summarizeScreens([candidate]).find(
        (screen) => screen.id === "stochastic-oversold-cross",
      )!.count;

    expect(summary(cross)).toBe(1);
    expect(summary(alreadyUp)).toBe(0);
    expect(summary(notOversold)).toBe(0);
    expect(summary(crossedAboveThirty)).toBe(0);
    expect(summary(missingPrevious)).toBe(0);
  });

  it("returns display rows for one screen", () => {
    const matches = screenMatches(
      [
        row({
          symbol: "AAA",
          cross: { type: "golden", sessionsAgo: 1 },
        }),
        row({ symbol: "BBB" }),
      ],
      "golden-cross",
    );
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      symbol: "AAA",
      lastClose: 100,
      signalRating: "bullish",
    });
  });
});

describe("key levels", () => {
  it("computes the classic pivot ladder", () => {
    expect(pivotLevels(100, 90, 95)).toEqual({
      pivot: 95,
      r1: 100,
      r2: 105,
      r3: 110,
      s1: 90,
      s2: 85,
      s3: 80,
    });
  });

  it("reports the strongest resistance cleared", () => {
    const hits = keyLevelBreakouts([
      row({ symbol: "AAA", lastClose: 108 }),
      row({ symbol: "BBB", lastClose: 103 }),
      row({ symbol: "CCC", lastClose: 95 }),
    ]);
    expect(hits.resistance.map((hit) => [hit.symbol, hit.label])).toEqual([
      ["AAA", "R2"],
      ["BBB", "R1"],
    ]);
    expect(hits.resistance[0]).toMatchObject({
      level: 106.33,
      diffPercent: 1.57,
    });
  });

  it("does not call an exact level a breakout", () => {
    const hits = keyLevelBreakouts([
      row({
        symbol: "EXACT",
        previousClose: 9.02,
        prevHigh: 9.02,
        prevLow: 8.96,
        lastClose: 9.1,
      }),
    ]);
    expect(hits.resistance.map((hit) => hit.label)).toEqual(["R2"]);
    expect(hits.resistance.some((hit) => hit.label === "R3")).toBe(false);
  });

  it("reports the deepest support broken", () => {
    const hits = keyLevelBreakouts([
      row({ symbol: "AAA", lastClose: 84 }),
      row({ symbol: "BBB", lastClose: 88 }),
    ]);
    expect(hits.support.map((hit) => [hit.symbol, hit.label])).toEqual([
      ["AAA", "S2"],
      ["BBB", "S1"],
    ]);
    expect(hits.support[0]!.diffPercent).toBeLessThan(0);
  });

  it("skips rows without a complete last bar", () => {
    const hits = keyLevelBreakouts([
      row({ lastHigh: null, lastLow: null, lastClose: null }),
    ]);
    expect(hits.resistance).toEqual([]);
    expect(hits.support).toEqual([]);
  });
});

describe("Ichimoku screener field", () => {
  function candles(phase: number): Candle[] {
    const start = Date.parse("2024-01-01T09:15:00Z");
    return Array.from({ length: 150 }, (_, index) => {
      const close =
        120 + 18 * Math.sin(index / 5 + phase) + index * 0.15;
      return {
        symbol: "IC",
        timeframe: "1day",
        timestamp: new Date(start + index * 86_400_000).toISOString(),
        open: close - 0.5,
        high: close + 2,
        low: close - 2,
        close,
        volume: 1_000,
        adjusted: false,
      };
    });
  }

  it("uses the cloud visible on the latest session, not the future spans", () => {
    let compared = false;
    for (let phase = 0; phase < 20 && !compared; phase += 0.25) {
      const series = candles(phase);
      const row = screenCandles(series);
      const cloud = ichimoku(series);
      const last = series.length - 1;
      const visible = last - cloud.displacement;
      const spanA = cloud.spanA[visible];
      const spanB = cloud.spanB[visible];
      const futureA = cloud.spanA[last];
      const futureB = cloud.spanB[last];
      const conversion = cloud.conversion[last];
      const base = cloud.base[last];
      const close = row.lastClose;
      if (
        spanA == null ||
        spanB == null ||
        futureA == null ||
        futureB == null ||
        conversion == null ||
        base == null ||
        close == null
      ) {
        continue;
      }
      const expected = close > spanA && close > spanB && conversion > base;
      const future = close > futureA && close > futureB && conversion > base;
      if (expected !== future) {
        compared = true;
        expect(row.ichimokuBullish).toBe(expected);
      }
    }
    expect(compared).toBe(true);
  });
});
