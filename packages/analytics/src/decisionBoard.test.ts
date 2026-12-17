import { describe, expect, it } from "vitest";
import {
  BOARD_MENU_IDS,
  BOARD_PREDICTION_IDS,
  DECISION_ANALYSIS_KEYS,
  DECISION_ANALYSIS_LABELS,
  DECISION_BOARD_BASIS,
  DECISION_STATE_DERIVATION_NOTE,
  DECISION_STATE_IDS,
  DECISION_STATE_LABELS,
  DECISION_STATE_SORT_ORDER,
  DECISION_STATES,
  STRATEGY_EVIDENCE_MIN_SAMPLE,
  STRATEGY_PRIORITY_DEFS,
  STRATEGY_PRIORITY_DISCLAIMER,
  STRATEGY_PRIORITY_IDS,
  SUMMARY_CHAIN_KEYS,
  SUMMARY_CHAIN_LABELS,
  SWING_ENTRY_MODE_IDS,
  SWING_HORIZONS,
  buildAnalysisTable,
  buildBoardGroupings,
  buildBoardMenus,
  buildBoardPredictions,
  buildBoardRow,
  buildBoardRows,
  buildStrategyPriority,
  buildSummaryChain,
  buildSwingEntryModes,
  buildSwingHorizons,
  buildSwingModule,
  buildSwingPlan,
  countDecisionStates,
  countRiskLevels,
  decisionStateReason,
  deriveDecisionState,
  normalizeStoredSessions,
  normalizeVerdict,
  noTradeCountFromStates,
  riskLevelFor,
  sideForVerdict,
  sortBoardRows,
  summarizeDecisionBoard,
  type BoardRow,
  type BoardRowFacts,
  type DecisionState,
} from "./decisionBoard";

const NOT_CLAIMING = /predict|guarant|sure shot/i;

function makeRow(facts: Partial<BoardRowFacts> & Pick<BoardRowFacts, "symbol" | "score" | "verdict">): BoardRow {
  return buildBoardRow({
    name: `${facts.symbol} Limited`,
    sector: "Banking",
    price: 100,
    changePercent: 0,
    riskScore: 20,
    smartMoney: "None",
    breakout: "Low",
    targets: [],
    ...facts,
  });
}

/**
 * Eight-row board fixture covering every state and boundary:
 * ALPHA strong/low, BETA swing/medium, GAMMA no-setup/unknown,
 * DELTA avoid, EPSILON high-risk, ZETA neutral+setup wait,
 * THETA buy wait low, ETA buy wait low.
 */
function boardRows(): BoardRow[] {
  return buildBoardRows([
    {
      symbol: "ALPHA",
      name: "Alpha Bank",
      sector: "Banking",
      price: 100,
      changePercent: 4.5,
      score: 80,
      riskScore: 20,
      verdict: "BUY WATCH",
      strategy: "Trend Pullback",
      entry: 102,
      stop: 96,
      targets: [110, 118],
      riskReward: 2,
      smartMoney: "High",
      breakout: "High",
      fundamentalScore: 75,
    },
    {
      symbol: "BETA",
      name: "Beta Bank",
      sector: "Banking",
      price: 200,
      changePercent: 1.2,
      score: 50,
      riskScore: 45,
      verdict: "ACCUMULATION WATCH",
      strategy: "Wyckoff Spring",
      entry: 210,
      stop: 190,
      targets: [230],
      riskReward: 2.5,
      smartMoney: "Medium",
      breakout: "Medium",
      fundamentalScore: 55,
    },
    {
      symbol: "GAMMA",
      name: "Gamma Hydro",
      sector: "Hydropower",
      price: 300,
      changePercent: -2,
      score: 70,
      riskScore: null,
      verdict: "NEUTRAL",
      strategy: null,
      smartMoney: "Low",
      breakout: "Low",
      fundamentalScore: 65,
    },
    {
      symbol: "DELTA",
      name: "Delta Finance",
      sector: "Banking",
      price: 150,
      changePercent: -4,
      score: 30,
      riskScore: 55,
      verdict: "SELL WATCH",
      strategy: "Distribution",
      smartMoney: "None",
      breakout: "Low",
      fundamentalScore: null,
    },
    {
      symbol: "EPSILON",
      name: "Epsilon Hydro",
      sector: "Hydropower",
      price: 80,
      changePercent: 5,
      score: 55,
      riskScore: 75,
      verdict: "BUY WATCH",
      strategy: "Breakout Retest",
      entry: 82,
      stop: 78,
      targets: [90],
      riskReward: 2,
      smartMoney: "High",
      breakout: "High",
      fundamentalScore: 70,
    },
    {
      symbol: "ZETA",
      name: "Zeta Finance",
      sector: "Finance",
      price: 120,
      changePercent: 3.2,
      score: 60,
      riskScore: 25,
      verdict: "NEUTRAL",
      strategy: "Breakout Retest",
      hasSetup: true,
      entry: 125,
      stop: 115,
      targets: [135],
      riskReward: 1.8,
      smartMoney: "Low",
      breakout: "Low",
      fundamentalScore: null,
    },
    {
      symbol: "ETA",
      name: "Eta Trading",
      sector: "Finance",
      price: 90,
      changePercent: -1,
      score: 40,
      riskScore: 10,
      verdict: "BUY WATCH",
      strategy: null,
      smartMoney: "None",
      breakout: "Medium",
      fundamentalScore: 95,
    },
    {
      symbol: "THETA",
      name: "Theta Bank",
      sector: "Banking",
      price: 50,
      changePercent: 0,
      score: 44,
      riskScore: 39,
      verdict: "BUY WATCH",
      strategy: null,
      entry: 52,
      stop: 48,
      targets: [56],
      riskReward: 1.5,
      smartMoney: "None",
      breakout: "Low",
      fundamentalScore: 40,
    },
  ]);
}

function symbolsOf(
  list: readonly { symbols: string[]; count: number }[],
  id: string,
): string[] {
  const found = list.find((item) => (item as { id?: string }).id === id);
  if (!found) throw new Error(`missing list ${id}`);
  expect(found.count).toBe(found.symbols.length);
  return found.symbols;
}

describe("decision board risk and state mapping", () => {
  it("maps risk levels exactly at the contract thresholds, with null → Unknown", () => {
    expect(riskLevelFor(null)).toBe("Unknown");
    expect(riskLevelFor(undefined)).toBe("Unknown");
    expect(riskLevelFor(Number.NaN)).toBe("Unknown");
    expect(riskLevelFor(0)).toBe("Low");
    expect(riskLevelFor(39.99)).toBe("Low");
    expect(riskLevelFor(40)).toBe("Medium");
    expect(riskLevelFor(69.99)).toBe("Medium");
    expect(riskLevelFor(70)).toBe("High");
    expect(riskLevelFor(100)).toBe("High");
  });

  it("derives states with the exact precedence: HIGH_RISK > AVOID > STRONG_BUY_SETUP > SWING_SUITABLE > WAIT > NO_SETUP", () => {
    // HIGH_RISK overrides everything.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 95, riskScore: 70 }),
    ).toBe("HIGH_RISK");
    expect(
      deriveDecisionState({ verdict: "SELL WATCH", side: "sell", score: 10, riskScore: 85 }),
    ).toBe("HIGH_RISK");
    expect(
      deriveDecisionState({ verdict: "AVOID", side: "neutral", score: 99, riskLevel: "High" }),
    ).toBe("HIGH_RISK");
    // Unknown risk is NOT High.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 65, riskScore: null }),
    ).toBe("STRONG_BUY_SETUP");

    // AVOID: sell/distribution/avoid verdict or sell side, risk not High.
    for (const verdict of ["SELL WATCH", "DISTRIBUTION WATCH", "AVOID"]) {
      expect(
        deriveDecisionState({ verdict, side: "neutral", score: 90, riskScore: 69 }),
      ).toBe("AVOID");
    }
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "sell", score: 90, riskScore: 10 }),
    ).toBe("AVOID");

    // STRONG_BUY_SETUP: BUY WATCH + buy + score ≥ 65.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 65, riskScore: 69.9 }),
    ).toBe("STRONG_BUY_SETUP");
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 64.9, riskScore: 10 }),
    ).toBe("SWING_SUITABLE");
    expect(
      deriveDecisionState({ verdict: "ACCUMULATION WATCH", side: "buy", score: 90, riskScore: 10 }),
    ).toBe("SWING_SUITABLE");

    // SWING_SUITABLE: BUY/ACCUMULATION WATCH + buy + score ≥ 45.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 45, riskScore: 40 }),
    ).toBe("SWING_SUITABLE");
    expect(
      deriveDecisionState({ verdict: "ACCUMULATION WATCH", side: "buy", score: 45, riskScore: 10 }),
    ).toBe("SWING_SUITABLE");
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 44.9, riskScore: 10 }),
    ).toBe("WAIT");
    expect(
      deriveDecisionState({ verdict: "ACCUMULATION WATCH", side: "buy", score: 44, riskScore: 10 }),
    ).toBe("WAIT");

    // WAIT: buy side below thresholds, or NEUTRAL with a detected/waiting setup.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "buy", score: 10, riskScore: 10 }),
    ).toBe("WAIT");
    expect(
      deriveDecisionState({ verdict: "NEUTRAL", side: "neutral", score: 90, riskScore: 10 }),
    ).toBe("NO_SETUP");
    expect(
      deriveDecisionState({
        verdict: "NEUTRAL",
        side: "neutral",
        score: 90,
        riskScore: 10,
        hasSetup: true,
      }),
    ).toBe("WAIT");
    expect(
      deriveDecisionState({ verdict: "NEUTRAL", side: "buy", score: 30, riskScore: 10 }),
    ).toBe("WAIT");

    // NO_SETUP: everything else. BUY WATCH with neutral side does not qualify.
    expect(
      deriveDecisionState({ verdict: "BUY WATCH", side: "neutral", score: 80, riskScore: 10 }),
    ).toBe("NO_SETUP");
    expect(
      deriveDecisionState({ verdict: "NEUTRAL", side: "neutral", score: 50, riskScore: null }),
    ).toBe("NO_SETUP");
  });

  it("explains the state reason and normalizes verdicts/sides", () => {
    expect(normalizeVerdict("  accumulation   watch ")).toBe("ACCUMULATION WATCH");
    expect(sideForVerdict("BUY WATCH")).toBe("buy");
    expect(sideForVerdict("accumulation watch")).toBe("buy");
    expect(sideForVerdict("SELL WATCH")).toBe("sell");
    expect(sideForVerdict("distribution watch")).toBe("sell");
    expect(sideForVerdict("NEUTRAL")).toBe("neutral");
    expect(sideForVerdict("AVOID")).toBe("neutral");
    expect(
      decisionStateReason({ verdict: "BUY WATCH", side: "buy", score: 80, riskScore: 75 }),
    ).toMatch(/^High Risk takes precedence/);
    expect(
      decisionStateReason({ verdict: "SELL WATCH", side: "sell", score: 20, riskScore: 10 }),
    ).toMatch(/^Avoid/);
    expect(
      decisionStateReason({ verdict: "BUY WATCH", side: "buy", score: 70, riskScore: 10 }),
    ).toMatch(/^Strong Buy Setup:.*≥65/);
    expect(
      decisionStateReason({ verdict: "ACCUMULATION WATCH", side: "buy", score: 50, riskScore: 10 }),
    ).toMatch(/^Swing Suitable/);
    expect(
      decisionStateReason({
        verdict: "NEUTRAL",
        side: "neutral",
        score: 50,
        riskScore: 10,
        hasSetup: true,
      }),
    ).toMatch(/^Wait: NEUTRAL/);
    expect(
      decisionStateReason({ verdict: "NEUTRAL", side: "neutral", score: 20, riskScore: null }),
    ).toMatch(/^No Setup/);
  });

  it("exports documented state definitions, ordering and honest basis notes", () => {
    expect([...DECISION_STATE_IDS]).toEqual([
      "STRONG_BUY_SETUP",
      "SWING_SUITABLE",
      "WAIT",
      "HIGH_RISK",
      "AVOID",
      "NO_SETUP",
    ]);
    expect(DECISION_STATES.map((state) => state.id)).toEqual([...DECISION_STATE_IDS]);
    for (const state of DECISION_STATES) {
      expect(state.label).toBe(DECISION_STATE_LABELS[state.id]);
      expect(state.description.length).toBeGreaterThan(15);
      expect(["good", "info", "warn", "bad", "neutral"]).toContain(state.tone);
    }
    expect([...DECISION_STATE_SORT_ORDER]).toEqual([
      "STRONG_BUY_SETUP",
      "SWING_SUITABLE",
      "WAIT",
      "NO_SETUP",
      "AVOID",
      "HIGH_RISK",
    ]);
    expect(DECISION_STATE_DERIVATION_NOTE).toMatch(/null risk score → Unknown/);
    expect(DECISION_STATE_DERIVATION_NOTE).toMatch(/HIGH_RISK.*>.*AVOID.*>.*STRONG_BUY_SETUP.*>.*SWING_SUITABLE.*>.*WAIT.*>.*NO_SETUP/);
    expect(DECISION_STATE_DERIVATION_NOTE).toMatch(/noTradeCount = HIGH_RISK \+ AVOID \+ NO_SETUP/);
    expect(JSON.stringify(DECISION_BOARD_BASIS)).toMatch(/no live order flow/i);
    expect(JSON.stringify(DECISION_BOARD_BASIS)).not.toMatch(NOT_CLAIMING);
  });
});

describe("board rows, sorting and counts", () => {
  it("builds a row with derived side, state, defaults, rounded levels and max 3 reasons", () => {
    const row = makeRow({
      symbol: " nabil ",
      name: "Nabil Bank",
      sector: "Banking",
      price: 500.126,
      changePercent: 1.234,
      score: 72.4,
      riskScore: 65.44,
      verdict: "buy watch",
      strategy: "  Trend Pullback  ",
      entry: 501.234,
      stop: 490.555,
      targets: [520.556, 540.111],
      riskReward: 2.345,
      smartMoney: "High",
      breakout: "Medium",
      fundamentalScore: 68.44,
    });
    expect(row.symbol).toBe("NABIL");
    expect(row.verdict).toBe("BUY WATCH");
    expect(row.side).toBe("buy");
    expect(row.score).toBe(72);
    expect(row.riskScore).toBe(65.4);
    expect(row.riskLevel).toBe("Medium");
    expect(row.state).toBe("STRONG_BUY_SETUP");
    expect(row.stateLabel).toBe("Strong Buy Setup");
    expect(row.strategy).toBe("Trend Pullback");
    expect(row.price).toBe(500.13);
    expect(row.changePercent).toBe(1.23);
    expect(row.entry).toBe(501.23);
    expect(row.stop).toBe(490.56);
    expect(row.targets).toEqual([520.56, 540.11]);
    expect(row.riskReward).toBe(2.35);
    expect(row.fundamentalScore).toBe(68.4);
    expect(row.smartMoney).toBe("High");
    expect(row.breakout).toBe("Medium");
    expect(row.swingSuitable).toBe(true);
    expect(row.reasons.length).toBeGreaterThanOrEqual(1);
    expect(row.reasons.length).toBeLessThanOrEqual(3);
    expect(row.reasons.join(" | ")).toMatch(/State Strong Buy Setup/);

    const supplied = makeRow({
      symbol: "X",
      score: 20,
      verdict: "NEUTRAL",
      side: "neutral",
      reasons: ["one", "two", "three", "four"],
    });
    expect(supplied.reasons).toEqual(["one", "two", "three"]);
    expect(supplied.riskLevel).toBe("Low");
    expect(supplied.swingSuitable).toBe(false);
    expect(supplied.targets).toEqual([]);
    expect(supplied.entry).toBeNull();
    expect(supplied.stop).toBeNull();
    expect(supplied.riskReward).toBeNull();
    expect(supplied.smartMoney).toBe("None");
    expect(supplied.breakout).toBe("Low");
    expect(supplied.strategy).toBeNull();
  });

  it("derives Unknown risk without inventing a low risk level", () => {
    const row = makeRow({
      symbol: "UNK",
      score: 50,
      verdict: "BUY WATCH",
      riskScore: null,
      strategy: "X",
    });
    expect(row.riskScore).toBeNull();
    expect(row.riskLevel).toBe("Unknown");
    expect(row.state).toBe("SWING_SUITABLE");
    expect(row.reasons.join(" ")).toMatch(/Risk score unavailable \(Unknown\)/);
  });

  it("builds every state from the fixture and sorts by state priority, score, symbol", () => {
    const rows = boardRows();
    const bySymbol = new Map(rows.map((row) => [row.symbol, row]));
    expect(bySymbol.get("ALPHA")!.state).toBe("STRONG_BUY_SETUP");
    expect(bySymbol.get("BETA")!.state).toBe("SWING_SUITABLE");
    expect(bySymbol.get("GAMMA")!.state).toBe("NO_SETUP");
    expect(bySymbol.get("DELTA")!.state).toBe("AVOID");
    expect(bySymbol.get("EPSILON")!.state).toBe("HIGH_RISK");
    expect(bySymbol.get("ZETA")!.state).toBe("WAIT");
    expect(bySymbol.get("ETA")!.state).toBe("WAIT");
    expect(bySymbol.get("THETA")!.state).toBe("WAIT");
    expect(rows.map((row) => row.symbol)).toEqual([
      "ALPHA",
      "BETA",
      "ZETA",
      "THETA",
      "ETA",
      "GAMMA",
      "DELTA",
      "EPSILON",
    ]);
    // Score desc then symbol asc inside the same state.
    const waitSorted = sortBoardRows(rows.filter((row) => row.state === "WAIT"));
    expect(waitSorted.map((row) => row.symbol)).toEqual(["ZETA", "THETA", "ETA"]);
  });

  it("counts states, risk levels and no-trade rows consistently", () => {
    const rows = boardRows();
    const summary = summarizeDecisionBoard(rows);
    expect(summary.rows).toBe(8);
    expect(summary.stateCounts).toEqual({
      STRONG_BUY_SETUP: 1,
      SWING_SUITABLE: 1,
      WAIT: 3,
      HIGH_RISK: 1,
      AVOID: 1,
      NO_SETUP: 1,
    });
    expect(Object.values(summary.stateCounts).reduce((sum, value) => sum + value, 0)).toBe(
      rows.length,
    );
    expect(summary.riskCounts).toEqual({ Low: 4, Medium: 2, High: 1, Unknown: 1 });
    expect(Object.values(summary.riskCounts).reduce((sum, value) => sum + value, 0)).toBe(
      rows.length,
    );
    expect(summary.noTradeCount).toBe(3);
    const counts = countDecisionStates(rows);
    expect(noTradeCountFromStates(counts)).toBe(
      counts.HIGH_RISK + counts.AVOID + counts.NO_SETUP,
    );
    expect(countRiskLevels(rows).Unknown).toBe(1);
    expect(countDecisionStates([])).toEqual({
      STRONG_BUY_SETUP: 0,
      SWING_SUITABLE: 0,
      WAIT: 0,
      HIGH_RISK: 0,
      AVOID: 0,
      NO_SETUP: 0,
    });
  });
});

describe("strategy priority table", () => {
  const expectedIds = [
    "trend-pullback",
    "smc-liquidity-bos",
    "wyckoff-spring",
    "breakout-retest",
    "multi-timeframe",
    "fibonacci-price-action",
    "macd-rsi-volume",
    "rsi-divergence",
    "bollinger-squeeze",
    "donchian-adx",
  ];
  const expectedPriorities = [95, 94, 92, 91, 90, 88, 87, 85, 84, 83];

  it("exports the exact 10 ids, priorities and ranks with the disclaimer in every note", () => {
    expect([...STRATEGY_PRIORITY_IDS]).toEqual(expectedIds);
    expect(STRATEGY_PRIORITY_DEFS.map((def) => def.id)).toEqual(expectedIds);
    expect(STRATEGY_PRIORITY_DEFS.map((def) => def.priority)).toEqual(expectedPriorities);
    expect(STRATEGY_PRIORITY_DEFS.map((def) => def.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(STRATEGY_PRIORITY_DISCLAIMER).toBe("proposed priority, not a proven win-rate ranking");
    const items = buildStrategyPriority();
    expect(items.map((item) => item.id)).toEqual(expectedIds);
    expect(items.map((item) => item.priority)).toEqual(expectedPriorities);
    expect(items.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    for (const item of items) {
      expect(item.status).toBe("priority-only");
      expect(item.evidence).toBeNull();
      expect(item.note).toContain(STRATEGY_PRIORITY_DISCLAIMER);
      expect(item.note).toMatch(/not a measured edge/);
    }
  });

  it("attaches real evidence only at/above the minimum sample and withholds thin-sample win rates", () => {
    expect(STRATEGY_EVIDENCE_MIN_SAMPLE).toBe(8);
    const items = buildStrategyPriority([
      { id: "trend-pullback", sample: 12, winRate: 62.5 },
      { id: "wyckoff-spring", label: "Spring samples", sample: 4, wins: 3 },
      { id: "rsi-divergence", sample: 10, wins: 7 },
      { id: "rsi-divergence", sample: 50, winRate: 99 },
      { id: "macd-rsi-volume", sample: 9 },
      { id: "bollinger-squeeze", sample: 0, winRate: 50 },
    ]);
    const byId = new Map(items.map((item) => [item.id, item]));

    const trend = byId.get("trend-pullback")!;
    expect(trend.status).toBe("measured");
    expect(trend.evidence).toEqual({
      label: "Trend Pullback",
      sample: 12,
      winRate: 62.5,
    });
    expect(trend.note).toContain("Measured on 12 stored setup samples");
    expect(trend.note).toContain(STRATEGY_PRIORITY_DISCLAIMER);

    const spring = byId.get("wyckoff-spring")!;
    expect(spring.status).toBe("partial");
    expect(spring.evidence).toEqual({
      label: "Spring samples",
      sample: 4,
      winRate: null,
    });
    expect(spring.note).toMatch(/below the minimum 8; win rate withheld/);
    expect(spring.note).toContain(STRATEGY_PRIORITY_DISCLAIMER);

    const rsi = byId.get("rsi-divergence")!;
    expect(rsi.status).toBe("measured");
    expect(rsi.evidence).toEqual({ label: "RSI Divergence", sample: 10, winRate: 70 });

    const macd = byId.get("macd-rsi-volume")!;
    expect(macd.status).toBe("partial");
    expect(macd.evidence).toEqual({
      label: "MACD + RSI + Volume",
      sample: 9,
      winRate: null,
    });
    expect(macd.note).toMatch(/No usable win rate/);

    const squeeze = byId.get("bollinger-squeeze")!;
    expect(squeeze.status).toBe("priority-only");
    expect(squeeze.evidence).toBeNull();

    const smc = byId.get("smc-liquidity-bos")!;
    expect(smc.status).toBe("priority-only");
    expect(smc.evidence).toBeNull();
    for (const item of items) {
      expect(item.note).toContain(STRATEGY_PRIORITY_DISCLAIMER);
    }
  });
});

describe("12 menus and 7 prediction groupings", () => {
  it("exports exact ids in client order", () => {
    expect([...BOARD_MENU_IDS]).toEqual([
      "ai-best-stocks",
      "best-swing-stocks",
      "smart-money-stocks",
      "low-risk-stocks",
      "strong-fundamental-stocks",
      "breakout-stocks",
      "pullback-stocks",
      "undervalued-stocks",
      "high-momentum-stocks",
      "avoid-high-risk-stocks",
      "sector-leaders",
      "all-nepse-scanner",
    ]);
    expect([...BOARD_PREDICTION_IDS]).toEqual([
      "next-session-watchlist",
      "swing-3-10-candidates",
      "strongest-10",
      "weakest-10",
      "reversal-candidates",
      "breakout-candidates",
      "bonus-potential-ranking",
    ]);
  });

  it("groups board rows into the 12 menus by documented rules", () => {
    const rows = boardRows();
    const menus = buildBoardMenus(rows, {
      valuationBySymbol: {
        alpha: "Undervalued",
        BETA: "Fair",
        GAMMA: "Overvalued",
        epsilon: "Undervalued",
      },
      momentumBySymbol: { BETA: 5.5, ALPHA: null },
      pullbackBySymbol: {},
    });
    expect(menus.map((menu) => menu.id)).toEqual([...BOARD_MENU_IDS]);
    expect(symbolsOf(menus, "ai-best-stocks")).toEqual(["ALPHA", "BETA"]);
    expect(symbolsOf(menus, "best-swing-stocks")).toEqual(["ALPHA", "BETA"]);
    expect(symbolsOf(menus, "smart-money-stocks")).toEqual(["ALPHA", "EPSILON", "BETA"]);
    expect(symbolsOf(menus, "low-risk-stocks")).toEqual(["ALPHA", "ZETA", "THETA", "ETA"]);
    expect(symbolsOf(menus, "strong-fundamental-stocks")).toEqual([
      "ETA",
      "ALPHA",
      "EPSILON",
      "GAMMA",
    ]);
    expect(symbolsOf(menus, "breakout-stocks")).toEqual(["ALPHA", "EPSILON"]);
    expect(symbolsOf(menus, "pullback-stocks")).toEqual(["ALPHA", "BETA", "THETA"]);
    expect(symbolsOf(menus, "undervalued-stocks")).toEqual(["ALPHA", "EPSILON"]);
    expect(symbolsOf(menus, "high-momentum-stocks")).toEqual(["BETA", "ALPHA", "ZETA"]);
    expect(symbolsOf(menus, "avoid-high-risk-stocks")).toEqual(["EPSILON", "DELTA"]);
    expect(symbolsOf(menus, "sector-leaders")).toEqual(["ALPHA", "GAMMA", "ZETA"]);
    expect(symbolsOf(menus, "all-nepse-scanner")).toEqual([
      "ALPHA",
      "BETA",
      "ZETA",
      "THETA",
      "ETA",
      "GAMMA",
      "DELTA",
      "EPSILON",
    ]);
    for (const menu of menus) {
      expect(menu.title.length).toBeGreaterThan(2);
      expect(menu.description.length).toBeGreaterThan(10);
      expect(menu.note).not.toBeNull();
      expect(menu.count).toBe(menu.symbols.length);
      expect(new Set(menu.symbols).size).toBe(menu.symbols.length);
    }
  });

  it("excludes missing valuation/momentum inputs and honours pullback flags", () => {
    const rows = boardRows();
    const menus = buildBoardMenus(rows);
    expect(symbolsOf(menus, "undervalued-stocks")).toEqual([]);
    expect(menus.find((menu) => menu.id === "undervalued-stocks")!.note).toMatch(
      /no valuation input was supplied/,
    );
    // Without momentumBySymbol, the stored session change is used (ALPHA 4.5, ZETA 3.2).
    expect(symbolsOf(menus, "high-momentum-stocks")).toEqual(["ALPHA", "ZETA"]);

    const flagged = makeRow({
      symbol: "FLAG",
      score: 50,
      verdict: "BUY WATCH",
      price: 200,
      entry: 100,
      stop: 90,
      riskReward: 3,
      strategy: "Pullback",
    });
    const withFlag = buildBoardMenus([flagged], {
      pullbackBySymbol: { flag: true },
    });
    expect(symbolsOf(withFlag, "pullback-stocks")).toEqual(["FLAG"]);
    // Geometry alone (price above entry) does not qualify.
    expect(symbolsOf(buildBoardMenus([flagged]), "pullback-stocks")).toEqual([]);
  });

  it("excludes single-row sectors and sub-45 rows from sector leaders", () => {
    const rows = [
      makeRow({ symbol: "SOLO", sector: "Trading", score: 90, verdict: "BUY WATCH", strategy: "X" }),
      makeRow({ symbol: "LOW1", sector: "Insurance", score: 30, verdict: "BUY WATCH" }),
      makeRow({ symbol: "LOW2", sector: "Insurance", score: 40, verdict: "BUY WATCH" }),
      makeRow({ symbol: "LEAD1", sector: "Hotels", score: 55, verdict: "BUY WATCH", strategy: "X" }),
      makeRow({ symbol: "LEAD2", sector: "Hotels", score: 48, verdict: "ACCUMULATION WATCH", strategy: "X" }),
    ];
    const menus = buildBoardMenus(rows);
    expect(symbolsOf(menus, "sector-leaders")).toEqual(["LEAD1"]);
    expect(menus.find((menu) => menu.id === "sector-leaders")!.note).toMatch(
      /single-row sector/,
    );
  });

  it("groups rows into the 7 prediction/ranking lists and excludes missing inputs", () => {
    const rows = boardRows();
    const facts = {
      reversalBySymbol: {
        ALPHA: { confirmed: 0, watch: 1 },
        GAMMA: { confirmed: 2, watch: 0 },
        DELTA: { confirmed: 1, watch: 1 },
        BETA: { confirmed: 0, watch: 0 },
      },
      bonusCapacityBySymbol: {
        ALPHA: "High",
        BETA: "Medium",
        GAMMA: "High",
        DELTA: "Low",
        ETA: "Unknown",
        EPSILON: "None",
      },
    } as const;
    const predictions = buildBoardPredictions(rows, facts);
    expect(predictions.map((prediction) => prediction.id)).toEqual([
      ...BOARD_PREDICTION_IDS,
    ]);
    expect(symbolsOf(predictions, "next-session-watchlist")).toEqual([
      "ALPHA",
      "BETA",
      "THETA",
      "ETA",
    ]);
    expect(symbolsOf(predictions, "swing-3-10-candidates")).toEqual(["ALPHA", "BETA"]);
    expect(symbolsOf(predictions, "strongest-10")).toEqual([
      "ALPHA",
      "GAMMA",
      "ZETA",
      "BETA",
      "THETA",
      "ETA",
    ]);
    expect(symbolsOf(predictions, "weakest-10")).toEqual([
      "DELTA",
      "ETA",
      "THETA",
      "BETA",
      "EPSILON",
      "ZETA",
      "GAMMA",
      "ALPHA",
    ]);
    expect(symbolsOf(predictions, "reversal-candidates")).toEqual([
      "GAMMA",
      "DELTA",
      "ALPHA",
    ]);
    expect(symbolsOf(predictions, "breakout-candidates")).toEqual(["ALPHA", "EPSILON"]);
    expect(symbolsOf(predictions, "bonus-potential-ranking")).toEqual([
      "ALPHA",
      "GAMMA",
      "BETA",
      "DELTA",
    ]);
    for (const prediction of predictions) {
      expect(prediction.title.length).toBeGreaterThan(2);
      expect(prediction.description.length).toBeGreaterThan(10);
      expect(prediction.note).not.toBeNull();
      expect(prediction.symbols.length).toBeLessThanOrEqual(10);
      expect(prediction.count).toBe(prediction.symbols.length);
    }

    const bare = buildBoardPredictions(rows);
    expect(symbolsOf(bare, "reversal-candidates")).toEqual([]);
    expect(bare.find((item) => item.id === "reversal-candidates")!.note).toMatch(
      /no reversal input was supplied/,
    );
    expect(symbolsOf(bare, "bonus-potential-ranking")).toEqual([]);
    expect(bare.find((item) => item.id === "bonus-potential-ranking")!.note).toMatch(
      /no bonus-capacity input was supplied/,
    );
  });

  it("caps prediction lists at 10 symbols and orders strongest/weakest deterministically", () => {
    const rows = Array.from({ length: 12 }, (_, index) =>
      makeRow({
        symbol: `S${String(index + 1).padStart(2, "0")}`,
        score: 60 + index,
        verdict: "NEUTRAL",
        side: "neutral",
        riskScore: 10,
      }),
    );
    const predictions = buildBoardPredictions(rows);
    const strongest = symbolsOf(predictions, "strongest-10");
    expect(strongest).toHaveLength(10);
    expect(strongest[0]).toBe("S12");
    expect(strongest[9]).toBe("S03");
    const weakest = symbolsOf(predictions, "weakest-10");
    expect(weakest).toHaveLength(10);
    expect(weakest[0]).toBe("S01");
    expect(weakest[9]).toBe("S10");
  });

  it("returns menus and predictions through the grouping wrapper and avoids prediction wording", () => {
    const rows = boardRows();
    const groupings = buildBoardGroupings(rows, {
      valuationBySymbol: { ALPHA: "Undervalued" },
      bonusCapacityBySymbol: { ALPHA: "High" },
      reversalBySymbol: { ALPHA: { confirmed: 1, watch: 0 } },
    });
    expect(groupings.menus).toHaveLength(12);
    expect(groupings.predictions).toHaveLength(7);
    for (const item of [...groupings.menus, ...groupings.predictions]) {
      expect(
        `${item.title} ${item.description} ${item.note ?? ""} ${item.symbols.join(" ")}`,
      ).not.toMatch(NOT_CLAIMING);
    }
  });
});

describe("AI analysis table", () => {
  it("builds the 10 rows in contract order from supplied facts", () => {
    const rows = buildAnalysisTable({
      state: "SWING_SUITABLE",
      score: 78,
      riskScore: 35,
      strategy: "Trend Pullback",
      stateReason: "Swing Suitable: BUY WATCH, buy side and score 78 ≥45.",
      structure: {
        label: "HH/HL with bullish BOS",
        bias: "bullish",
        detail: "Stored swing structure above the prior high.",
      },
      trendStrength: 72,
      trendBias: "bullish",
      smartMoney: { detected: 3, watch: 2, bias: "bullish" },
      volumeRatio: 2.5,
      volumeBreakout: true,
      rsi14: 61,
      macdHistogram: 0.42,
      changePercent: 2.1,
      avgTurnover: 750_000,
      breakout: "High",
    });
    expect(rows.map((row) => row.key)).toEqual([...DECISION_ANALYSIS_KEYS]);
    expect(rows.map((row) => row.label)).toEqual([
      DECISION_ANALYSIS_LABELS["market-structure"],
      DECISION_ANALYSIS_LABELS["trend-strength"],
      DECISION_ANALYSIS_LABELS["smart-money"],
      DECISION_ANALYSIS_LABELS.volume,
      DECISION_ANALYSIS_LABELS.momentum,
      DECISION_ANALYSIS_LABELS.liquidity,
      DECISION_ANALYSIS_LABELS.breakout,
      DECISION_ANALYSIS_LABELS.risk,
      DECISION_ANALYSIS_LABELS["swing-suitability"],
      DECISION_ANALYSIS_LABELS["final-signal"],
    ]);
    const byKey = new Map(rows.map((row) => [row.key, row]));

    expect(byKey.get("market-structure")).toMatchObject({
      value: "HH/HL with bullish BOS",
      tone: "good",
    });
    expect(byKey.get("market-structure")!.note).toMatch(/Stored swing structure/);
    expect(byKey.get("trend-strength")).toMatchObject({
      value: "72.0/100 · bullish",
      tone: "good",
    });
    expect(byKey.get("smart-money")).toMatchObject({
      value: "3 detected · 2 watch",
      tone: "good",
    });
    expect(byKey.get("smart-money")!.note).toMatch(/no live order flow/i);
    expect(byKey.get("volume")).toMatchObject({
      value: "2.50× 20-session avg · breakout",
      tone: "good",
    });
    expect(byKey.get("momentum")!.value).toMatch(/RSI\(14\) 61/);
    expect(byKey.get("momentum")!.value).toMatch(/MACD hist 0\.42/);
    expect(byKey.get("momentum")!.value).toMatch(/2\.1% session change/);
    expect(byKey.get("momentum")!.tone).toBe("good");
    expect(byKey.get("liquidity")).toMatchObject({
      value: "NPR 750,000 5-session avg turnover",
      tone: "good",
    });
    expect(byKey.get("liquidity")!.note).toMatch(/no live order book/);
    expect(byKey.get("breakout")).toMatchObject({
      value: "High breakout grade",
      tone: "good",
    });
    expect(byKey.get("risk")).toMatchObject({
      value: "Low · risk score 35.0",
      tone: "good",
    });
    expect(byKey.get("swing-suitability")).toMatchObject({
      value: "Swing-suitable (rule-based)",
      tone: "good",
    });
    expect(byKey.get("final-signal")).toMatchObject({
      value: "Swing suitable (rule-based)",
      tone: "good",
    });
    expect(byKey.get("final-signal")!.note).toMatch(
      /Swing Suitable: BUY WATCH, buy side and score 78 ≥45\./,
    );
    expect(byKey.get("final-signal")!.note).toMatch(/no real order is placed/);
    expect(JSON.stringify(rows)).not.toMatch(NOT_CLAIMING);
  });

  it("returns explicit Unavailable/Unknown rows with reasons when inputs are missing", () => {
    const rows = buildAnalysisTable({
      state: "NO_SETUP",
      score: 20,
      riskScore: null,
    });
    expect(rows).toHaveLength(10);
    const byKey = new Map(rows.map((row) => [row.key, row]));
    for (const key of [
      "market-structure",
      "trend-strength",
      "smart-money",
      "volume",
      "momentum",
      "liquidity",
      "breakout",
    ] as const) {
      expect(byKey.get(key)!.value).toBe("Unavailable");
      expect(byKey.get(key)!.tone).toBe("neutral");
      expect(byKey.get(key)!.note).toMatch(/No .* (was supplied|input was supplied)/);
    }
    expect(byKey.get("risk")).toMatchObject({
      value: "Unknown · risk score Unknown",
      tone: "neutral",
    });
    expect(byKey.get("risk")!.note).toMatch(/never Low/);
    expect(byKey.get("swing-suitability")).toMatchObject({
      value: "Not swing-suitable",
      tone: "neutral",
    });
    expect(byKey.get("final-signal")).toMatchObject({
      value: "No setup",
      tone: "neutral",
    });
    expect(byKey.get("final-signal")!.note).toMatch(/Score 20\/100/);
    expect(byKey.get("final-signal")!.note).toMatch(/strategy none/);
    expect(JSON.stringify(rows)).not.toMatch(NOT_CLAIMING);
  });

  it("respects a finalSignal override and derives swing suitability from state", () => {
    const rows = buildAnalysisTable({
      state: "STRONG_BUY_SETUP",
      score: 80,
      riskScore: 80,
      swingSuitable: null,
      finalSignal: { value: "Custom", tone: "info", note: "Custom note." },
      rsi14: 30,
      macdHistogram: -0.2,
      changePercent: -3,
    });
    const byKey = new Map(rows.map((row) => [row.key, row]));
    expect(byKey.get("final-signal")).toMatchObject({
      value: "Custom",
      tone: "info",
      note: "Custom note.",
    });
    expect(byKey.get("swing-suitability")!.value).toBe("Swing-suitable (rule-based)");
    expect(byKey.get("risk")!.tone).toBe("bad");
    expect(byKey.get("momentum")!.tone).toBe("bad");
  });
});

describe("summary chain", () => {
  it("builds the 9-item chain in client order with formatted values and honest gaps", () => {
    const chain = buildSummaryChain({
      symbol: "nabil",
      name: "Nabil Bank",
      strategy: "Trend Pullback",
      entry: 500,
      entryZone: { low: 495, high: 505 },
      stop: 480,
      targets: [540, 570],
      riskReward: 2.5,
      score: 78,
      state: "STRONG_BUY_SETUP",
    });
    expect(chain.map((item) => item.key)).toEqual([...SUMMARY_CHAIN_KEYS]);
    expect(chain.map((item) => item.label)).toEqual([
      "Stock Name",
      "Strategy Matched",
      "Entry Zone",
      "Stop Loss",
      "Target 1",
      "Target 2",
      "Risk/Reward",
      "Score",
      "Signal Status",
    ]);
    expect(chain.map((item) => item.value)).toEqual([
      "Nabil Bank (NABIL)",
      "Trend Pullback",
      "NPR 495.00–NPR 505.00",
      "NPR 480.00",
      "NPR 540.00",
      "NPR 570.00",
      "2.50 : 1",
      "78/100",
      "Strong Buy Setup",
    ]);
    for (const key of SUMMARY_CHAIN_KEYS) {
      expect(SUMMARY_CHAIN_LABELS[key]).toBe(
        chain.find((item) => item.key === key)!.label,
      );
    }

    const missing = buildSummaryChain({
      symbol: "NABIL",
      name: "Nabil Bank",
      strategy: null,
      entry: null,
      stop: null,
      targets: [],
      riskReward: null,
      score: 50,
      state: "WAIT",
    });
    const byKey = new Map(missing.map((item) => [item.key, item.value]));
    expect(byKey.get("strategy-matched")).toBe("None detected");
    expect(byKey.get("entry-zone")).toBe("Unavailable");
    expect(byKey.get("stop-loss")).toBe("Unavailable");
    expect(byKey.get("target-1")).toBe("Unavailable");
    expect(byKey.get("target-2")).toBe("Unavailable");
    expect(byKey.get("risk-reward")).toBe("Unavailable");
    expect(byKey.get("score")).toBe("50/100");
    expect(byKey.get("signal-status")).toBe("Wait");

    const single = buildSummaryChain({
      symbol: "ABC",
      name: "",
      strategy: " ",
      entry: 123.456,
      stop: 120,
      targets: [130.5],
      riskReward: 1.8,
      score: 70,
      state: "SWING_SUITABLE",
    });
    const singleByKey = new Map(single.map((item) => [item.key, item.value]));
    expect(singleByKey.get("stock-name")).toBe("ABC");
    expect(singleByKey.get("entry-zone")).toBe("NPR 123.46");
    expect(singleByKey.get("target-1")).toBe("NPR 130.50");
    expect(singleByKey.get("target-2")).toBe("Unavailable");
    expect(singleByKey.get("risk-reward")).toBe("1.80 : 1");
  });
});

describe("swing helpers", () => {
  it("normalizes stored sessions and rejects invalid dates", () => {
    expect(
      normalizeStoredSessions([
        "2026-01-03",
        "2026-01-01",
        "2026-01-03",
        "0001-11-30",
        "2026-02-30",
        "2026-01-02T15:00:00+05:45",
        "garbage",
      ]),
    ).toEqual(["2026-01-01", "2026-01-02", "2026-01-03"]);
    expect(normalizeStoredSessions([])).toEqual([]);
    expect([...SWING_HORIZONS]).toEqual([3, 5, 7, 10]);
    expect([...SWING_ENTRY_MODE_IDS]).toEqual([
      "early",
      "confirmation",
      "pullback",
      "breakout",
      "retest",
    ]);
  });

  it("builds the 5 entry modes with only the selected one active", () => {
    const none = buildSwingEntryModes(null);
    expect(none.map((mode) => mode.id)).toEqual([...SWING_ENTRY_MODE_IDS]);
    expect(none.every((mode) => mode.active === false)).toBe(true);
    for (const mode of none) {
      expect(mode.label.length).toBeGreaterThan(2);
      expect(mode.description.length).toBeGreaterThan(15);
    }
    const pullback = buildSwingEntryModes("pullback");
    expect(pullback.filter((mode) => mode.active).map((mode) => mode.id)).toEqual([
      "pullback",
    ]);
  });

  it("counts 3/5/7/10 stored-session horizons, expiry dates only when reached, and statuses", () => {
    const days = Array.from({ length: 10 }, (_, index) =>
      `2026-01-${String(index + 1).padStart(2, "0")}`,
    );
    // Setup at index 2, current session index 9 (7 stored sessions elapsed).
    const elapsed = buildSwingHorizons({
      storedSessions: days,
      referenceIndex: 2,
      state: "SWING_SUITABLE",
      entry: 100,
      stop: 95,
    });
    expect(elapsed.map((horizon) => horizon.sessions)).toEqual([3, 5, 7, 10]);
    expect(elapsed.map((horizon) => horizon.label)).toEqual([
      "3 sessions",
      "5 sessions",
      "7 sessions",
      "10 sessions",
    ]);
    expect(elapsed[0]).toMatchObject({
      status: "expired",
      expiryDate: days[5],
      sessionsRemaining: 0,
      entryMode: "none",
    });
    expect(elapsed[1]).toMatchObject({
      status: "expired",
      expiryDate: days[7],
      sessionsRemaining: 0,
      entryMode: "none",
    });
    expect(elapsed[2]).toMatchObject({
      status: "expired",
      expiryDate: days[9],
      sessionsRemaining: 0,
      entryMode: "none",
    });
    expect(elapsed[3]).toMatchObject({
      status: "eligible",
      expiryDate: null,
      sessionsRemaining: 3,
      entryMode: "confirmation",
    });
    expect(elapsed[3]!.note).toMatch(/3 of 10 stored session\(s\) remain/);

    // 3-session horizon just completed at current index 9.
    const reached = buildSwingHorizons({
      storedSessions: days,
      referenceIndex: 6,
      state: "SWING_SUITABLE",
      entry: 100,
      stop: 95,
    });
    expect(reached[0]).toMatchObject({
      status: "expired",
      expiryDate: days[9],
      sessionsRemaining: 0,
      entryMode: "none",
    });
    expect(reached[1]).toMatchObject({
      status: "eligible",
      expiryDate: null,
      sessionsRemaining: 2,
    });

    // No future dates are invented for horizons not yet reached in stored sessions.
    const early = buildSwingHorizons({
      storedSessions: days,
      referenceIndex: 8,
      currentIndex: 9,
      state: "WAIT",
      entry: 100,
      stop: 95,
      entryMode: "early",
    });
    for (const horizon of early) {
      expect(horizon.expiryDate).toBeNull();
      expect(horizon.status).toBe("waiting");
      expect(horizon.entryMode).toBe("early");
    }
    expect(early.map((horizon) => horizon.sessionsRemaining)).toEqual([2, 4, 6, 9]);

    // Eligible swing with no explicit mode defaults to confirmation.
    const defaultMode = buildSwingHorizons({
      storedSessions: days,
      referenceIndex: 9,
      state: "SWING_SUITABLE",
      entry: 100,
      stop: 95,
    });
    expect(defaultMode.every((horizon) => horizon.status === "eligible")).toBe(true);
    expect(defaultMode.every((horizon) => horizon.entryMode === "confirmation")).toBe(true);
    expect(defaultMode.map((horizon) => horizon.sessionsRemaining)).toEqual([3, 5, 7, 10]);
    expect(defaultMode.every((horizon) => horizon.expiryDate === null)).toBe(true);
  });

  it("returns unavailable horizons for missing sessions, invalid indices, incomplete plans or non-swing states", () => {
    const days = ["2026-01-01", "2026-01-02", "2026-01-03"];
    const cases = [
      buildSwingHorizons({ storedSessions: [], entry: 100, stop: 95 }),
      buildSwingHorizons({ storedSessions: days, referenceIndex: 9, entry: 100, stop: 95 }),
      buildSwingHorizons({
        storedSessions: days,
        referenceIndex: 2,
        currentIndex: 1,
        entry: 100,
        stop: 95,
      }),
      buildSwingHorizons({ storedSessions: days, entry: null, stop: 95 }),
      buildSwingHorizons({
        storedSessions: days,
        state: "HIGH_RISK",
        entry: 100,
        stop: 95,
      }),
      buildSwingHorizons({
        storedSessions: days,
        state: "NO_SETUP",
        entry: 100,
        stop: 95,
      }),
    ];
    for (const horizons of cases) {
      expect(horizons).toHaveLength(4);
      for (const horizon of horizons) {
        expect(horizon.status).toBe("unavailable");
        expect(horizon.expiryDate).toBeNull();
        expect(horizon.sessionsRemaining).toBeNull();
        expect(horizon.entryMode).toBe("none");
        expect(horizon.note.length).toBeGreaterThan(10);
      }
    }
  });

  it("builds a swing plan with risk/reward from geometry and honest gaps", () => {
    const long = buildSwingPlan({
      entry: 100,
      entryZone: { low: 98, high: 102 },
      stop: 95,
      targets: [110, 118, 130, 140],
      confidence: 78.6,
    });
    expect(long.entry).toBe(100);
    expect(long.entryZoneLow).toBe(98);
    expect(long.entryZoneHigh).toBe(102);
    expect(long.stop).toBe(95);
    expect(long.targets).toEqual([110, 118, 130]);
    expect(long.riskReward).toBe(2);
    expect(long.confidence).toBe(79);
    expect(long.basis).toMatch(/stored setup geometry/);
    expect(long.basis).toMatch(/not a forecast/);
    expect(long.basis).toMatch(/No automatic order/);

    const short = buildSwingPlan({ entry: 100, stop: 105, targets: [90] });
    expect(short.riskReward).toBe(2);
    expect(short.entryZoneLow).toBe(100);
    expect(short.entryZoneHigh).toBe(100);

    const incomplete = buildSwingPlan({ entry: null, stop: null, targets: [] });
    expect(incomplete.entry).toBeNull();
    expect(incomplete.entryZoneLow).toBeNull();
    expect(incomplete.stop).toBeNull();
    expect(incomplete.targets).toEqual([]);
    expect(incomplete.riskReward).toBeNull();
    expect(incomplete.confidence).toBeNull();
    expect(incomplete.basis).toMatch(/incomplete/);
  });

  it("builds the complete swing module with journal link, no auto order and stored-session horizons", () => {
    const days = Array.from({ length: 10 }, (_, index) =>
      `2026-01-${String(index + 1).padStart(2, "0")}`,
    );
    const swing = buildSwingModule({
      symbol: "nabil",
      storedSessions: days,
      referenceIndex: 7,
      currentIndex: 9,
      state: "SWING_SUITABLE",
      entryMode: "pullback",
      plan: {
        entry: 500,
        entryZone: { low: 495, high: 505 },
        stop: 480,
        targets: [540, 570],
        confidence: 70,
      },
    });
    expect(swing.journalLink).toBe("#/journal?symbol=NABIL");
    expect(swing.note).toMatch(/manual journal\/order action/);
    expect(swing.note).toMatch(/no automatic order is placed/);
    expect(swing.note).toMatch(/stored EOD sessions only/);
    expect(swing.plan).toMatchObject({
      entry: 500,
      entryZoneLow: 495,
      entryZoneHigh: 505,
      stop: 480,
      targets: [540, 570],
      riskReward: 2,
      confidence: 70,
    });
    expect(swing.entryModes.map((mode) => mode.id)).toEqual([...SWING_ENTRY_MODE_IDS]);
    expect(swing.entryModes.filter((mode) => mode.active).map((mode) => mode.id)).toEqual([
      "pullback",
    ]);
    expect(swing.horizons.map((horizon) => horizon.sessions)).toEqual([3, 5, 7, 10]);
    expect(swing.horizons.map((horizon) => horizon.status)).toEqual([
      "eligible",
      "eligible",
      "eligible",
      "eligible",
    ]);
    expect(swing.horizons.map((horizon) => horizon.sessionsRemaining)).toEqual([1, 3, 5, 8]);
    expect(swing.horizons.every((horizon) => horizon.expiryDate === null)).toBe(true);
    expect(swing.horizons.every((horizon) => horizon.entryMode === "pullback")).toBe(true);
    expect(JSON.stringify(swing)).not.toMatch(NOT_CLAIMING);

    const waiting = buildSwingModule({
      symbol: "ABC",
      storedSessions: days,
      referenceIndex: 8,
      currentIndex: 9,
      state: "WAIT",
      entryMode: "early",
      plan: { entry: 100, stop: 95, targets: [110] },
    });
    expect(waiting.entryModes.filter((mode) => mode.active).map((mode) => mode.id)).toEqual([
      "early",
    ]);
    expect(waiting.horizons.every((horizon) => horizon.status === "waiting")).toBe(true);
    expect(waiting.horizons.every((horizon) => horizon.entryMode === "early")).toBe(true);

    const incomplete = buildSwingModule({
      symbol: "",
      storedSessions: days,
      state: "SWING_SUITABLE",
      plan: { entry: null, stop: null, targets: [] },
    });
    expect(incomplete.journalLink).toBe("#/journal");
    expect(incomplete.horizons.every((horizon) => horizon.status === "unavailable")).toBe(true);
    expect(incomplete.plan.basis).toMatch(/incomplete/);
  });

  it("keeps every state key represented in state and risk count helpers", () => {
    const states: DecisionState[] = [
      "STRONG_BUY_SETUP",
      "SWING_SUITABLE",
      "WAIT",
      "HIGH_RISK",
      "AVOID",
      "NO_SETUP",
    ];
    expect(states).toEqual([...DECISION_STATE_IDS]);
  });
});
