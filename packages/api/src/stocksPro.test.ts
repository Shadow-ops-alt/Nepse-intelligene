import { describe, expect, it } from "vitest";
import type { ScreenerRow } from "@stock/analytics";
import type { SignalDeskRow } from "./signalDesk";
import { buildStocksPro } from "./stocksPro";

function signalRow(overrides: Partial<SignalDeskRow> = {}): SignalDeskRow {
  return {
    symbol: "TEST",
    asOf: "2026-12-04",
    ageSessions: 0,
    stale: false,
    price: 100,
    changePercent: 2,
    trend: "up",
    score: 80,
    bias: "bullish",
    grade: "A",
    setup: {
      kind: "chart-pattern",
      label: "Breakout",
      status: "confirmed",
      entry: 100,
      stop: 95,
      target: 110,
      riskReward: 2,
      distancePercent: 0,
      signalSystem: null,
      signalLabel: null,
      reasons: ["Close above the range high"],
    },
    actionable: true,
    signals: ["Bullish order block", "Liquidity sweep below equal lows"],
    wyckoff: "Accumulation",
    htf: { weekly: "up", monthly: "up" },
    liquidity: {
      turnover5d: 1_000_000,
      avgDailyTurnover: 200_000,
      avgVolume20: 10_000,
    },
    corporateAction: "none",
    expectancy: null,
    ...overrides,
  };
}

function screenRow(overrides: Partial<ScreenerRow> = {}): ScreenerRow {
  return {
    symbol: "TEST",
    from: "2025-01-01",
    to: "2026-12-04",
    observations: 400,
    lastClose: 100,
    sma20: 98,
    sma50: 96,
    sma200: 90,
    ema20: 99,
    rsi14: 55,
    high52w: 120,
    low52w: 80,
    returnPercent: 12,
    averageVolume20: 10_000,
    volumeRatio: 2,
    distanceFromHigh52w: 16.67,
    aboveSma20: true,
    aboveSma50: true,
    aboveSma200: true,
    trend: "up",
    rsiZone: "neutral",
    return1M: 3,
    return3M: 8,
    return1Y: 20,
    volatility3M: 18,
    atrPercent: 2,
    macdHistogram: 0.5,
    macdState: "bullish",
    maxDrawdown1Y: -12,
    position52w: 50,
    cross: null,
    patterns: [],
    signalScore: 70,
    signalRating: "bullish",
    return1W: 1,
    return2W: 2,
    lastVolume: 20_000,
    avgVolume20: 10_000,
    volume3d: 50_000,
    volume3dRatio: 1.6,
    volume5d: 80_000,
    turnover5d: 8_000_000,
    priceChange3d: 3,
    upDays3: 2,
    volumeBreakout: false,
    avgAbsMove20: 1.5,
    supertrendDir: 1,
    vwap20: 98,
    aboveVwap20: true,
    heikinDirection: "bullish",
    heikinStreak: 3,
    adx14: 25,
    rsiPrev: 52,
    lastOpen: 98,
    lastHigh: 101,
    lastLow: 97,
    previousClose: 98,
    prevHigh: 100,
    prevLow: 96,
    changePercent: 2,
    stochK: 60,
    stochD: 55,
    stochKPrev: 58,
    stochDPrev: 54,
    ichimokuBullish: true,
    events: [],
    ...overrides,
  };
}

const companies = new Map([
  [
    "TEST",
    {
      name: "Test Company Limited",
      sector: "Commercial Bank",
      instrumentType: "Equity",
      status: "active",
    },
  ],
]);

describe("Stocks Pro board", () => {
  it("derives smart-money, accumulation and breakout pills from stored rules", () => {
    const result = buildStocksPro(
      [signalRow()],
      new Map([["TEST", screenRow()]]),
      companies,
      "2026-12-04",
      1,
    );
    expect(result.cards).toHaveLength(1);
    const card = result.cards[0]!;
    expect(card.ai.signal).toBe("Positive");
    expect(card.ai.smartMoney).toBe("High");
    expect(card.ai.accumulation).toBe("Strong");
    expect(card.ai.distribution).toBe("None");
    expect(card.ai.breakout).toBe("Medium");
    expect(card.ai.phase).toBe("ACCUMULATION");
    expect(card.high52w).toBe(120);
    expect(card.low52w).toBe(80);
    expect(card.ai.rsi).toBe(55);
    expect(card.sector).toBe("Commercial Bank");
    expect(result.sectors[0]!.strength).toBeGreaterThan(0);
    expect(result.sectors[0]!.strength).toBeLessThanOrEqual(100);
  });

  it("puts positive cards before risk cards regardless of raw score", () => {
    const positive = signalRow({ symbol: "GOOD", score: 20 });
    const risk = signalRow({
      symbol: "BAD",
      score: 99,
      bias: "bearish",
      grade: "A",
      signals: ["Bearish order block", "BOS"],
      wyckoff: "Distribution",
      setup: {
        kind: "chart-pattern",
        label: "Head and shoulders",
        status: "confirmed",
        entry: 100,
        stop: 108,
        target: 88,
        riskReward: 1.5,
        distancePercent: 0,
        signalSystem: null,
        signalLabel: null,
        reasons: ["Neckline broke"],
      },
    });
    const result = buildStocksPro(
      [risk, positive],
      new Map([
        ["GOOD", screenRow({ symbol: "GOOD" })],
        ["BAD", screenRow({ symbol: "BAD", aboveSma20: false })],
      ]),
      new Map([
        ...companies,
        [
          "GOOD",
          {
            name: "Good Company",
            sector: "Commercial Bank",
            instrumentType: "Equity",
            status: "active",
          },
        ],
        [
          "BAD",
          {
            name: "Bad Company",
            sector: "Commercial Bank",
            instrumentType: "Equity",
            status: "active",
          },
        ],
      ]),
      "2026-12-04",
      2,
    );
    expect(result.cards.map((card) => card.symbol)).toEqual(["GOOD", "BAD"]);
    expect(result.cards[0]!.group).toBe("positive");
    expect(result.cards[1]!.group).toBe("risk");
  });

  it("flags abnormal up and down moves without inventing a setup", () => {
    const result = buildStocksPro(
      [
        signalRow({
          symbol: "PUMP",
          changePercent: 9.8,
          setup: null,
          bias: "neutral",
        }),
        signalRow({
          symbol: "DUMP",
          changePercent: -9.8,
          setup: null,
          bias: "neutral",
        }),
      ],
      new Map([
        ["PUMP", screenRow({ symbol: "PUMP", changePercent: 9.8 })],
        ["DUMP", screenRow({ symbol: "DUMP", changePercent: -9.8 })],
      ]),
      new Map([
        ...companies,
        [
          "PUMP",
          {
            name: "Pump Company",
            sector: "Finance",
            instrumentType: "Equity",
            status: "active",
          },
        ],
        [
          "DUMP",
          {
            name: "Dump Company",
            sector: "Finance",
            instrumentType: "Equity",
            status: "active",
          },
        ],
      ]),
      "2026-12-04",
      2,
    );
    const pump = result.cards.find((card) => card.symbol === "PUMP")!;
    const dump = result.cards.find((card) => card.symbol === "DUMP")!;
    expect(pump.ai.pump).toBe(true);
    expect(pump.ai.dump).toBe(false);
    expect(dump.ai.dump).toBe(true);
    expect(dump.ai.pump).toBe(false);
  });
});
