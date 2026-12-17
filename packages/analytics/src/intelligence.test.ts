import { describe, expect, it } from "vitest";
import {
  analyzeFundamentals,
  assessRisk,
  buildChecklist,
  buildCorporateAlerts,
  buildEarlyWarnings,
  buildFundamentalChangeAlerts,
  buildLearning,
  buildMarketAlerts,
  buildOrderFlowAlerts,
  buildRiskAlerts,
  buildSectorRotation,
  buildSetupAlerts,
  buildStockInvalidation,
  buildStockSummary,
  buildTradeResultAlerts,
  buildWatchlists,
  classifyLargeTrade,
  computeBreadth,
  eodPressureProxy,
  findFundamentalChanges,
  marketPsychology,
  mergeAlerts,
  priceVolumeFromCandles,
  priceVolumeScenarioFromChanges,
  scoreStockFacts,
  smartMoneyPillsFallback,
  type IntelligenceAlertItem,
  type IntelligenceStockFacts,
  type IntelligenceStockSummary,
  type IntelligenceWatchlist,
  type RiskAssessment,
} from "./intelligence";
import type { StoredFundamentalsSnapshot } from "./intelligence";

function facts(
  overrides: Partial<IntelligenceStockFacts> = {},
): IntelligenceStockFacts {
  return {
    symbol: "TEST",
    name: "Test Company",
    sector: "Commercial Banks",
    price: null,
    changePercent: null,
    bias: "neutral",
    trend: null,
    aboveSma20: null,
    aboveSma50: null,
    aboveSma200: null,
    sma20: null,
    sma50: null,
    rsi14: null,
    rsiPrev: null,
    volumeRatio: null,
    volumeBreakout: false,
    avgDailyTurnover: null,
    position52w: null,
    return1M: null,
    volatility3M: null,
    maxDrawdown1Y: null,
    atrPercent: null,
    avgAbsMove20: null,
    macdState: null,
    high: null,
    low: null,
    smartMoney: "None",
    accumulation: "Weak",
    distribution: "None",
    breakout: "Low",
    pillsAvailable: false,
    setup: null,
    wyckoff: null,
    signals: [],
    asOf: null,
    ...overrides,
  };
}

function lowRisk(): RiskAssessment {
  return {
    score: 20,
    level: "Low",
    categories: [],
  };
}

const strongSetup = {
  label: "Breakout",
  status: "confirmed",
  side: "buy" as const,
  entry: 100,
  stop: 95,
  targets: [110, 120],
  riskReward: 2.5,
  confidence: 85,
  reasons: ["Close above the range high"],
  targetBases: ["Detected setup target", "2× target-1 extension"],
};

function summary(overrides: Partial<IntelligenceStockSummary> = {}): IntelligenceStockSummary {
  return {
    symbol: "TEST",
    name: "Test Company",
    sector: "Commercial Banks",
    price: 100,
    changePercent: 1,
    score: 60,
    status: "Watch",
    verdict: "BUY WATCH",
    side: "buy",
    strategy: null,
    horizon: "3–10 day swing",
    entry: null,
    stop: null,
    targets: [],
    riskReward: null,
    confidence: null,
    rsi: 55,
    volumeRatio: 1,
    smartMoney: "None",
    accumulation: "Weak",
    distribution: "None",
    breakout: "Low",
    fundamentalScore: null,
    riskScore: null,
    reasons: [],
    ...overrides,
  };
}

describe("EOD pressure proxy", () => {
  it("derives buy/sell pressure from close location, volume and direction", () => {
    const result = eodPressureProxy({
      close: 108,
      high: 110,
      low: 100,
      changePercent: 4,
      volumeRatio: 2,
    });
    expect(result.closeLocation).toBeCloseTo(0.8, 4);
    expect(result.buyPressure).toBe(85);
    expect(result.sellPressure).toBe(37);
    expect(result.orderImbalance).toBe(48);
    expect(result.formula).toMatch(/EOD proxy/i);
  });

  it("keeps imbalance equal to buy minus sell and symmetric on a neutral bar", () => {
    const result = eodPressureProxy({
      close: 100,
      high: 110,
      low: 90,
      changePercent: 0,
      volumeRatio: 1,
    });
    expect(result.buyPressure).toBe(42.5);
    expect(result.sellPressure).toBe(42.5);
    expect(result.orderImbalance).toBe(0);
    expect(
      (result.buyPressure ?? 0) - (result.sellPressure ?? 0),
    ).toBeCloseTo(result.orderImbalance ?? 0, 2);
  });

  it("returns nulls when the candle range or close is missing", () => {
    const result = eodPressureProxy({
      close: null,
      high: 110,
      low: 100,
      changePercent: 1,
      volumeRatio: 1,
    });
    expect(result.buyPressure).toBeNull();
    expect(result.sellPressure).toBeNull();
    expect(result.orderImbalance).toBeNull();
  });
});

describe("price and volume relationship", () => {
  it("maps the four directional combinations and flat cases", () => {
    expect(priceVolumeScenarioFromChanges(3, 20)?.scenario).toBe("up-up");
    expect(priceVolumeScenarioFromChanges(3, -20)?.scenario).toBe("up-down");
    expect(priceVolumeScenarioFromChanges(-3, 20)?.scenario).toBe("down-up");
    expect(priceVolumeScenarioFromChanges(-3, -20)?.scenario).toBe("down-down");
    expect(priceVolumeScenarioFromChanges(0.1, 20)?.scenario).toBe("flat");
    expect(priceVolumeScenarioFromChanges(3, null)).toBeNull();
    expect(priceVolumeScenarioFromChanges(-3, 20)?.conclusion).toBe(
      "Downtrend supported by volume — look for selling opportunities.",
    );
  });

  it("computes the 5-session price/volume change from stored bars", () => {
    const bars = Array.from({ length: 10 }, (_, index) => ({
      timestamp: `2026-01-${String(index + 1).padStart(2, "0")}`,
      close: index < 5 ? 100 : 100 + index,
      volume: index < 5 ? 1000 : 2000,
    }));
    const result = priceVolumeFromCandles(bars);
    expect(result?.scenario).toBe("up-up");
    expect(result?.label).toBe("Uptrend supported by volume");
    expect(priceVolumeFromCandles(bars.slice(0, 5))).toBeNull();
  });
});

describe("fundamentals extraction", () => {
  const latest: StoredFundamentalsSnapshot = {
    symbol: "TEST",
    asOf: "2026-11-14T00:00:00.000Z",
    period: "FY083-084",
    metrics: {
      eps: { metric: "eps", value: 33.89, unit: "currency" },
      peRatio: { metric: "peRatio", value: 14.5, unit: "ratio" },
      pbv: { metric: "pbv", value: 1.8, unit: "ratio" },
      "statement.roe": { metric: "statement.roe", value: 16, unit: "percent" },
      "statement.roa": { metric: "statement.roa", value: 2.5, unit: "percent" },
    },
  };

  it("reads stored metrics only and derives a score and valuation", () => {
    const analysis = analyzeFundamentals({ latest, history: [] });
    expect(analysis.hasSnapshot).toBe(true);
    expect(analysis.eps).toBe(33.89);
    expect(analysis.pe).toBe(14.5);
    expect(analysis.pb).toBe(1.8);
    expect(analysis.roe).toBe(16);
    expect(analysis.roa).toBe(2.5);
    expect(analysis.score).not.toBeNull();
    expect(analysis.rating).toBe("Strong");
    expect(analysis.valuation.label).toBe("Cheap");
  });

  it("keeps every ratio null and valuation Unknown without a snapshot", () => {
    const analysis = analyzeFundamentals({ latest: null, history: [] });
    expect(analysis.hasSnapshot).toBe(false);
    expect(analysis.score).toBeNull();
    expect(analysis.rating).toBe("Unknown");
    expect(analysis.pe).toBeNull();
    expect(analysis.valuation.label).toBe("Unknown");
  });

  it("detects changes between the last two stored snapshots", () => {
    const previous: StoredFundamentalsSnapshot = {
      symbol: "TEST",
      asOf: "2026-08-14T00:00:00.000Z",
      period: "FY082-083",
      metrics: {
        eps: { value: 30, unit: "currency" },
        "statement.roe": { value: 10, unit: "percent" },
      },
    };
    const changes = findFundamentalChanges({
      symbol: "TEST",
      latest,
      history: [previous],
    });
    expect(changes).toHaveLength(1);
    expect(changes[0]!.changes.map((change) => change.key)).toEqual(
      expect.arrayContaining(["eps", "roe"]),
    );
    expect(changes[0]!.date).toBe("2026-11-14");
    const alerts = buildFundamentalChangeAlerts(changes);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.tone).toBe("good");
    expect(alerts[0]!.category).toBe("fundamental");
    expect(alerts[0]!.date).toBe("2026-11-14");
  });
});

describe("risk categories", () => {
  it("returns all 10 categories as Unknown with null scores when no data exists", () => {
    const risk = assessRisk({
      facts: facts(),
      fundamentals: null,
      market: null,
      news: null,
    });
    expect(risk.categories).toHaveLength(10);
    expect(risk.categories.map((category) => category.key)).toEqual([
      "fundamental",
      "debt-financial",
      "technical",
      "smart-money",
      "market",
      "promoter-insider",
      "news-regulatory",
      "volatility-crash",
      "liquidity-supply",
      "valuation",
    ]);
    for (const category of risk.categories) {
      expect(category.level).toBe("Unknown");
      expect(category.score).toBeNull();
      expect(category.note.length).toBeGreaterThan(0);
    }
    expect(risk.score).toBeNull();
    expect(risk.level).toBe("Unknown");
  });

  it("never turns a missing category into Low and scores available technical risk", () => {
    const risk = assessRisk({
      facts: facts({
        trend: "down",
        aboveSma20: false,
        aboveSma50: false,
        aboveSma200: false,
        rsi14: 25,
        macdState: "bearish",
        bias: "bearish",
        pillsAvailable: true,
        smartMoney: "None",
        accumulation: "Weak",
        distribution: "High",
      }),
      fundamentals: null,
      market: null,
      news: null,
    });
    const byKey = new Map(risk.categories.map((category) => [category.key, category]));
    expect(byKey.get("technical")?.level).not.toBe("Unknown");
    expect(byKey.get("technical")?.score).toBeGreaterThan(60);
    expect(byKey.get("promoter-insider")?.level).toBe("Unknown");
    expect(byKey.get("promoter-insider")?.score).toBeNull();
    expect(byKey.get("fundamental")?.level).toBe("Unknown");
    expect(byKey.get("valuation")?.level).toBe("Unknown");
    expect(risk.score).not.toBeNull();
    expect(risk.level).not.toBe("Low");
  });

  it("scores valuation from stored P/E and P/B only", () => {
    const highValuation = analyzeFundamentals({
      latest: {
        symbol: "TEST",
        period: "FY083-084",
        metrics: {
          peRatio: { value: 60, unit: "ratio" },
          pbv: { value: 12, unit: "ratio" },
        },
      },
    });
    const risk = assessRisk({
      facts: facts(),
      fundamentals: highValuation,
      market: null,
      news: null,
    });
    const valuation = risk.categories.find((category) => category.key === "valuation");
    expect(valuation?.level).toBe("High");
    expect(valuation?.score).toBeGreaterThan(66);
  });
});

describe("checklist", () => {
  it("returns the 12 contract items in order and marks missing inputs unknown", () => {
    const items = buildChecklist({
      facts: facts(),
      fundamentals: null,
      risk: null,
      market: null,
      news: null,
    });
    expect(items.map((item) => item.key)).toEqual([
      "market-trend",
      "stock-trend",
      "near-support",
      "volume-confirm",
      "breakout-pullback",
      "smart-money",
      "no-fundamental-problem",
      "risk-reward",
      "stop-reasonable",
      "no-negative-news",
      "liquidity",
      "entry-valid",
    ]);
    expect(items).toHaveLength(12);
    expect(items.every((item) => item.result === "unknown")).toBe(true);
  });

  it("marks the checks yes from real stored conditions", () => {
    const fundamentals = analyzeFundamentals({
      latest: {
        symbol: "TEST",
        period: "FY083-084",
        metrics: {
          eps: { value: 30, unit: "currency" },
          peRatio: { value: 18, unit: "ratio" },
          pbv: { value: 2, unit: "ratio" },
          "statement.roe": { value: 14, unit: "percent" },
          "statement.roa": { value: 3, unit: "percent" },
        },
      },
    });
    const baseFacts = facts({
      price: 101,
      changePercent: 1.5,
      bias: "bullish",
      trend: "up",
      aboveSma20: true,
      aboveSma50: true,
      aboveSma200: true,
      sma20: 99,
      rsi14: 58,
      rsiPrev: 56,
      volumeRatio: 1.5,
      volumeBreakout: true,
      avgDailyTurnover: 1_000_000,
      smartMoney: "High",
      accumulation: "Moderate",
      distribution: "None",
      pillsAvailable: true,
      setup: strongSetup,
    });
    const risk = assessRisk({
      facts: baseFacts,
      fundamentals,
      market: {
        indexChangePercent: 0.5,
        breadthRatio: 1.2,
        psychologyState: "Neutral",
        psychologyScore: 52,
      },
      news: { available: true, headlines: ["Company reports profit"] },
    });
    const items = buildChecklist({
      facts: baseFacts,
      fundamentals,
      risk,
      market: {
        indexChangePercent: 0.5,
        breadthRatio: 1.2,
        psychologyState: "Neutral",
        psychologyScore: 52,
      },
      news: { available: true, headlines: ["Company reports profit"] },
    });
    const byKey = new Map(items.map((item) => [item.key, item]));
    for (const item of items) {
      expect(item.result, item.key).toBe("yes");
    }
    expect(byKey.get("no-negative-news")?.note).toMatch(/keyword rule/);
  });

  it("flags a stored negative headline and unknown without any headline", () => {
    const negative = buildChecklist({
      facts: facts(),
      fundamentals: null,
      risk: null,
      market: null,
      news: { available: true, headlines: ["Regulator fines company after fraud probe"] },
    }).find((item) => item.key === "no-negative-news");
    expect(negative?.result).toBe("no");

    const noHeadline = buildChecklist({
      facts: facts(),
      fundamentals: null,
      risk: null,
      market: null,
      news: { available: true, headlines: [] },
    }).find((item) => item.key === "no-negative-news");
    expect(noHeadline?.result).toBe("unknown");
  });
});

describe("scoring, verdict and status consistency", () => {
  it("produces a Strong BUY WATCH for a clean bullish setup", () => {
    const baseFacts = facts({
      price: 101,
      changePercent: 2,
      bias: "bullish",
      trend: "up",
      aboveSma20: true,
      aboveSma50: true,
      aboveSma200: true,
      sma20: 99,
      sma50: 96,
      rsi14: 60,
      volumeRatio: 2,
      volumeBreakout: true,
      avgDailyTurnover: 2_000_000,
      smartMoney: "High",
      accumulation: "Strong",
      distribution: "None",
      pillsAvailable: true,
      setup: strongSetup,
    });
    const fundamentals = analyzeFundamentals({
      latest: {
        symbol: "TEST",
        period: "FY083-084",
        metrics: {
          eps: { value: 30, unit: "currency" },
          peRatio: { value: 14, unit: "ratio" },
          pbv: { value: 1.8, unit: "ratio" },
          "statement.roe": { value: 16, unit: "percent" },
          "statement.roa": { value: 4, unit: "percent" },
        },
      },
    });
    const risk = lowRisk();
    const scored = scoreStockFacts(baseFacts, fundamentals, risk);
    expect(scored.score).toBeGreaterThanOrEqual(75);
    expect(scored.score).toBeLessThanOrEqual(100);
    expect(scored.status).toBe("Strong");
    expect(scored.verdict).toBe("BUY WATCH");
    expect(scored.side).toBe("buy");
    expect(scored.reasons.some((reason) => /weighted sum/i.test(reason))).toBe(true);
    expect(scored.reasons.some((reason) => /risk penalty/i.test(reason))).toBe(true);

    const summaryResult = buildStockSummary(baseFacts, fundamentals, risk);
    expect(summaryResult.strategy).toBe("Breakout");
    expect(summaryResult.horizon).toBe("3–10 day swing");
    expect(summaryResult.targets).toHaveLength(2);
    expect(summaryResult.fundamentalScore).toBe(fundamentals.score);
    expect(summaryResult.riskScore).toBe(20);
  });

  it("makes a bearish setup a SELL WATCH with Risk status and sell side", () => {
    const baseFacts = facts({
      bias: "bearish",
      trend: "down",
      aboveSma20: false,
      aboveSma50: false,
      aboveSma200: false,
      volumeRatio: 1.8,
      smartMoney: "Medium",
      accumulation: "Weak",
      distribution: "High",
      pillsAvailable: true,
      setup: {
        ...strongSetup,
        label: "Double top",
        side: "sell",
        entry: 100,
        stop: 105,
        targets: [90, 80],
        riskReward: 2,
        confidence: 75,
      },
    });
    const scored = scoreStockFacts(baseFacts, null, lowRisk());
    expect(scored.verdict).toBe("SELL WATCH");
    expect(scored.status).toBe("Risk");
    expect(scored.side).toBe("sell");
  });

  it("marks a high risk score AVOID/Risk with neutral side even for a bullish setup", () => {
    const baseFacts = facts({
      bias: "bullish",
      trend: "up",
      aboveSma20: true,
      aboveSma50: true,
      aboveSma200: true,
      volumeRatio: 2,
      pillsAvailable: true,
      smartMoney: "High",
      accumulation: "Strong",
      setup: strongSetup,
    });
    const scored = scoreStockFacts(
      baseFacts,
      null,
      { score: 82, level: "High", categories: [] },
    );
    expect(scored.verdict).toBe("AVOID");
    expect(scored.status).toBe("Risk");
    expect(scored.side).toBe("neutral");
    expect(scored.score).toBeLessThan(90);
    expect(scored.reasons.some((reason) => /risk penalty -/.test(reason))).toBe(true);
  });

  it("uses DISTRIBUTION WATCH for a bearish distribution without a setup", () => {
    const scored = scoreStockFacts(
      facts({
        bias: "bearish",
        distribution: "High",
        pillsAvailable: true,
        smartMoney: "Low",
        accumulation: "Weak",
      }),
      null,
      lowRisk(),
    );
    expect(scored.verdict).toBe("DISTRIBUTION WATCH");
    expect(scored.status).toBe("Risk");
    expect(scored.side).toBe("sell");
  });

  it("returns AVOID/Avoid/neutral when no evidence is available", () => {
    const scored = scoreStockFacts(facts(), null, null);
    expect(scored.score).toBe(0);
    expect(scored.verdict).toBe("AVOID");
    expect(scored.status).toBe("Avoid");
    expect(scored.side).toBe("neutral");
  });
});

describe("watchlists", () => {
  it("builds all fixed IDs plus sector lists, sorted and deduplicated", () => {
    const summaries: IntelligenceStockSummary[] = [
      summary({ symbol: "AAA", score: 82, status: "Strong", verdict: "BUY WATCH", side: "buy", sector: "Commercial Banks", riskScore: 20, fundamentalScore: 75 }),
      summary({ symbol: "BBB", score: 60, status: "Watch", verdict: "BUY WATCH", side: "buy", sector: "Commercial Banks", riskScore: 73, fundamentalScore: 70 }),
      summary({ symbol: "CCC", score: 55, status: "Risk", verdict: "SELL WATCH", side: "sell", sector: "Hydropower", riskScore: 30 }),
      summary({ symbol: "DDD", score: 45, status: "Watch", verdict: "ACCUMULATION WATCH", side: "buy", sector: "Hydropower" }),
    ];
    const factsBySymbol = new Map<string, IntelligenceStockFacts>([
      [
        "AAA",
        facts({
          symbol: "AAA",
          breakout: "High",
          volumeBreakout: true,
          accumulation: "Strong",
          smartMoney: "High",
          pillsAvailable: true,
          price: 101,
          setup: strongSetup,
          aboveSma20: true,
          aboveSma200: false,
          return1M: 5,
        }),
      ],
      [
        "BBB",
        facts({
          symbol: "BBB",
          accumulation: "Moderate",
          smartMoney: "Medium",
          pillsAvailable: true,
          price: 100,
          aboveSma20: true,
          aboveSma200: true,
        }),
      ],
      ["CCC", facts({ symbol: "CCC", distribution: "High", pillsAvailable: true })],
      ["DDD", facts({ symbol: "DDD", price: 100, setup: strongSetup })],
    ]);
    const lists = buildWatchlists({
      summaries,
      factsBySymbol,
      dividendSymbols: new Set(["AAA", "AAA"]),
      bonusSymbols: new Set(["BBB"]),
    });
    const ids = lists.map((list) => list.id);
    for (const id of [
      "best-buy",
      "best-sell",
      "breakout",
      "accumulation",
      "swing",
      "fundamental",
      "dividend",
      "bonus",
      "high-risk",
      "recovery",
      "sector-commercial-banks",
      "sector-hydropower",
    ]) {
      expect(ids).toContain(id);
    }
    for (const list of lists) {
      expect(new Set(list.symbols).size).toBe(list.symbols.length);
      expect(list.title.length).toBeGreaterThan(0);
      expect(list.description.length).toBeGreaterThan(0);
    }
    const byId = new Map<string, IntelligenceWatchlist>(lists.map((list) => [list.id, list]));
    expect(byId.get("best-buy")?.symbols).toEqual(["AAA", "BBB"]);
    expect(byId.get("best-sell")?.symbols).toEqual(["CCC"]);
    expect(byId.get("breakout")?.symbols).toContain("AAA");
    expect(byId.get("accumulation")?.symbols).toEqual(expect.arrayContaining(["AAA", "BBB"]));
    expect(byId.get("swing")?.symbols).toEqual(expect.arrayContaining(["AAA", "DDD"]));
    expect(byId.get("fundamental")?.symbols).toEqual(["AAA", "BBB"]);
    expect(byId.get("dividend")?.symbols).toEqual(["AAA"]);
    expect(byId.get("bonus")?.symbols).toEqual(["BBB"]);
    expect(byId.get("high-risk")?.symbols).toEqual(["BBB"]);
    expect(byId.get("recovery")?.symbols).toEqual(["AAA"]);
    expect(byId.get("sector-commercial-banks")?.symbols).toEqual(["AAA", "BBB"]);
  });
});

describe("market psychology and early warnings", () => {
  it("computes breadth from stored changes", () => {
    const breadth = computeBreadth([2, -1, 0, null, 3]);
    expect(breadth).toMatchObject({
      advancing: 2,
      declining: 1,
      unchanged: 1,
      ratio: 2,
      avgChangePercent: 1,
    });
    expect(computeBreadth([null, null])).toMatchObject({
      advancing: 0,
      declining: 0,
      unchanged: 0,
      ratio: null,
      avgChangePercent: null,
    });
  });

  it("classifies greed, fear and unknown psychology", () => {
    const greed = marketPsychology({
      advancing: 10,
      declining: 2,
      unchanged: 0,
      avgChangePercent: 2,
      rsis: [75, 70],
      volatility3M: [15, 20],
    });
    expect(greed.state).toBe("Greed");
    expect(greed.score).not.toBeNull();
    expect(greed.label).toMatch(/rule-based proxy/i);

    const fear = marketPsychology({
      advancing: 1,
      declining: 9,
      unchanged: 0,
      avgChangePercent: -2,
      rsis: [30, 35],
      volatility3M: [45, 50],
    });
    expect(fear.state).toBe("Fear");

    const unknown = marketPsychology({
      advancing: 0,
      declining: 0,
      unchanged: 0,
      avgChangePercent: null,
      rsis: [],
      volatility3M: [],
    });
    expect(unknown).toMatchObject({ state: "Unknown", score: null });
  });

  it("raises breadth, index, volatility and risk-cluster warnings only from stored values", () => {
    const warnings = buildEarlyWarnings({
      advancing: 1,
      declining: 9,
      unchanged: 0,
      advancesDeclinesRatio: 0.11,
      indexClose: 2500,
      indexSma20: 2600,
      indexSma50: 2700,
      indexChangePercent: -2,
      avgVolatility3M: 40,
      avgAtrPercent: 4,
      riskySymbols: ["AAA", "BBB"],
      scanned: 5,
      topDecliners: ["AAA", "BBB"],
      highVolSymbols: ["AAA"],
    });
    const titles = warnings.map((warning) => warning.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "Breadth collapse",
        "NEPSE below 20-session average",
        "NEPSE below 50-session average",
        "NEPSE sharp decline",
        "Volatility spike",
        "High-risk cluster",
      ]),
    );
    expect(warnings.find((warning) => warning.title === "Breadth collapse")?.level).toBe("risk");
    expect(warnings.every((warning) => warning.detail.length > 0)).toBe(true);

    expect(
      buildEarlyWarnings({
        advancing: 5,
        declining: 5,
        unchanged: 0,
        advancesDeclinesRatio: 1,
        indexClose: null,
        indexSma20: null,
        indexSma50: null,
        indexChangePercent: null,
        avgVolatility3M: null,
        avgAtrPercent: null,
        riskySymbols: [],
        scanned: 0,
        topDecliners: [],
      }),
    ).toEqual([]);
  });

  it("builds sector rotation quadrants from stored sector stats", () => {
    const rotation = buildSectorRotation(
      [
        { name: "Strong", count: 4, avgChange: 2, avgScore: 70 },
        { name: "Improving", count: 3, avgChange: 0.8, avgScore: 35, strength: 45 },
        { name: "Weakening", count: 2, avgChange: -0.5, avgScore: 65, strength: 60 },
        { name: "Lagging", count: 5, avgChange: -2, avgScore: 30 },
        { name: "NoData", count: 1, avgChange: null },
      ],
      0,
    );
    const byName = new Map(rotation.map((item) => [item.name, item]));
    expect(byName.get("Strong")?.quadrant).toBe("leading");
    expect(byName.get("Improving")?.quadrant).toBe("improving");
    expect(byName.get("Weakening")?.quadrant).toBe("weakening");
    expect(byName.get("Lagging")?.quadrant).toBe("lagging");
    expect(byName.get("NoData")?.quadrant).toBe("unknown");
    expect(byName.get("Strong")?.strength).toBeGreaterThanOrEqual(55);
  });
});

describe("alerts", () => {
  it("builds setup and corporate alerts with stored dates only", () => {
    const setupAlerts = buildSetupAlerts([
      { symbol: "NABIL", setup: strongSetup, date: "2026-11-13" },
    ]);
    expect(setupAlerts).toHaveLength(1);
    expect(setupAlerts[0]).toMatchObject({
      category: "trade",
      type: "trade-buy",
      symbol: "NABIL",
      date: "2026-11-13",
      tone: "good",
    });
    expect(setupAlerts[0]!.detail).toMatch(/not advice/i);

    const corporate = buildCorporateAlerts({
      actions: [
        {
          symbol: "NABIL",
          type: "cashDividend",
          value: 10,
          currency: "NPR",
          exDate: "2026-12-01",
        },
        {
          symbol: "NABIL",
          type: "bonusShare",
          ratio: "5%",
          exDate: "2026-01-01",
        },
        { symbol: "NABIL", type: "rightShare", ratio: "1:1", exDate: null },
      ],
      ledger: [
        {
          symbol: "NABIL",
          kind: "dividend",
          exDate: "2026-12-05",
          amount: 12,
          createdAt: "2026-11-14T00:00:00.000Z",
        },
      ],
      referenceDate: "2026-11-13",
    });
    expect(corporate.map((alert) => alert.type)).toEqual(
      expect.arrayContaining(["cash-dividend", "right-share"]),
    );
    expect(corporate).toHaveLength(3);
    expect(corporate.some((alert) => alert.date === "2026-01-01")).toBe(false);
    expect(corporate.every((alert) => alert.category === "corporate")).toBe(true);
  });

  it("emits target-hit and stopped trade alerts from setup geometry", () => {
    const alerts = buildTradeResultAlerts([
      {
        symbol: "NABIL",
        planId: "plan-1",
        name: "Breakout",
        side: "buy",
        entry: 100,
        stop: 95,
        targets: [110, 120],
        state: "target-hit",
        exitDate: "2026-11-12",
        exitPrice: 110,
        hitTargetIndex: 0,
        profitPercent: 10,
      },
      {
        symbol: "NABIL",
        planId: "plan-2",
        name: "Double top",
        side: "sell",
        entry: 100,
        stop: 105,
        targets: [90],
        state: "stopped",
        exitDate: "2026-11-13",
        exitPrice: 105,
        hitTargetIndex: null,
        profitPercent: -5,
      },
      {
        symbol: "NABIL",
        planId: "plan-3",
        name: "Open plan",
        side: "buy",
        entry: 100,
        stop: 95,
        targets: [110],
        state: "open",
        exitDate: null,
        exitPrice: null,
        hitTargetIndex: null,
        profitPercent: 1,
      },
    ]);
    expect(alerts).toHaveLength(2);
    expect(alerts.map((alert) => alert.type)).toEqual(["trade-tp1-hit", "trade-stop-hit"]);
    expect(alerts[1]).toMatchObject({ tone: "bad", date: "2026-11-13" });
  });

  it("builds risk, market and order-flow alerts with honest proxy wording", () => {
    const risk = buildRiskAlerts([
      {
        symbol: "NABIL",
        riskScore: 78,
        riskLevel: "High",
        categories: [
          { key: "technical", label: "Technical trend", level: "High", score: 80, note: "down" },
        ],
        date: "2026-11-13",
      },
      { symbol: "LOW", riskScore: 20, riskLevel: "Low", categories: [], date: "2026-11-13" },
    ]);
    expect(risk).toHaveLength(1);
    expect(risk[0]!.category).toBe("risk");

    const market = buildMarketAlerts({
      latestSession: "2026-11-13",
      psychology: { state: "Fear", score: 30, label: "Fear (30/100)" },
      earlyWarnings: [
        {
          level: "risk",
          title: "Breadth collapse",
          detail: "1 up vs 9 down",
          symbols: ["AAA"],
        },
      ],
    });
    expect(market.map((alert) => alert.category)).toEqual(
      expect.arrayContaining(["psychology", "risk"]),
    );

    const flow = buildOrderFlowAlerts({
      rows: [
        {
          symbol: "NABIL",
          buyPressure: 85,
          sellPressure: 37,
          orderImbalance: 48,
          volumeRatio: 1.8,
          date: "2026-11-13",
        },
      ],
      largeTrades: [
        {
          symbol: "NABIL",
          date: "2026-11-13",
          status: "High",
          threshold: 50000,
          largeCount: 1,
          tradeCount: 5,
        },
      ],
    });
    expect(flow).toHaveLength(2);
    expect(flow.every((alert) => alert.category === "order-flow")).toBe(true);
    expect(flow[0]!.detail).toMatch(/not live order flow/i);
  });

  it("deduplicates and caps merged alerts", () => {
    const alert: IntelligenceAlertItem = {
      id: "a",
      category: "signal",
      type: "setup",
      symbol: "AAA",
      title: "A",
      detail: "Detail",
      date: "2026-11-13",
      tone: "info",
    };
    const merged = mergeAlerts([alert, alert, { ...alert, id: "b", date: null }], 1);
    expect(merged).toHaveLength(1);
    expect(merged[0]!.id).toBe("a");
  });
});

describe("large trade classification and fallback pills", () => {
  it("classifies floorsheet rows with a stated turnover-derived threshold", () => {
    expect(classifyLargeTrade([]).status).toBe("Unknown");
    const concentrated = classifyLargeTrade([
      { amount: 1_000_000 },
      { amount: 10_000 },
      { amount: 10_000 },
    ]);
    expect(concentrated.status).toBe("High");
    expect(concentrated.threshold).toBe(50_000);
    expect(concentrated.largeCount).toBe(1);

    const spread = classifyLargeTrade(
      Array.from({ length: 100 }, () => ({ amount: 10_000 })),
    );
    expect(spread.threshold).toBe(50_000);
    expect(spread.status).toBe("Normal");
  });

  it("derives fallback pills only when a structural read exists", () => {
    expect(smartMoneyPillsFallback({}).pillsAvailable).toBe(false);
    const pills = smartMoneyPillsFallback({
      readLevel: "High",
      readBias: "buy",
      wyckoffPhase: "accumulation",
      volumeRatio: 1.6,
      aboveSma20: true,
      rsi14: 58,
      macdState: "bullish",
    });
    expect(pills.pillsAvailable).toBe(true);
    expect(pills.smartMoney).toBe("High");
    expect(pills.accumulation).toBe("Strong");
  });

  it("builds invalidation only from a captured setup stop", () => {
    expect(buildStockInvalidation(facts())).toBeNull();
    expect(
      buildStockInvalidation(facts({ setup: strongSetup })),
    ).toMatch(/close below NPR 95/);
  });
});

describe("learning", () => {
  it("reports insufficient sample and null rates for small or empty samples", () => {
    const learning = buildLearning([
      { id: "setup-smc", label: "SMC", sample: 0, wins: 0, returnSum: 0, symbols: 0 },
      { id: "setup-vsa", label: "VSA", sample: 5, wins: 4, returnSum: 10, symbols: 2 },
    ]);
    expect(learning.strategies).toHaveLength(2);
    for (const strategy of learning.strategies) {
      expect(strategy.winRate).toBeNull();
      expect(strategy.avgReturn).toBeNull();
      expect(strategy.note).toMatch(/insufficient sample/i);
    }
    expect(learning.notes.join(" ")).toMatch(/below 8/i);
  });

  it("reports real win rate and average return once the sample is at least 8", () => {
    const learning = buildLearning([
      {
        id: "setup-smc",
        label: "SMC",
        sample: 10,
        wins: 6,
        returnSum: 20,
        symbols: 3,
      },
    ]);
    expect(learning.strategies[0]).toMatchObject({
      sample: 10,
      winRate: 60,
      avgReturn: 2,
    });
    expect(learning.strategies[0]!.note).toMatch(/gross of fees/i);
  });
});