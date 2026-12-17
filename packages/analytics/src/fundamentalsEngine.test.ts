import { describe, expect, it } from "vitest";
import {
  FUNDAMENTAL_FINDER_IDS,
  FUNDAMENTAL_MODULE_IDS,
  FUNDAMENTAL_RANKING_IDS,
  FUNDAMENTAL_RATING_SCALE,
  buildFundamentalDetail,
  buildFundamentalOverview,
  buildSectorMedians,
  computeFundamentals,
  isActiveEquity,
  ratingForScore,
  type FundamentalCompanyInputData,
  type FundamentalMetricInput,
  type FundamentalSnapshotInput,
} from "./fundamentalsEngine";

function metric(
  value: number,
  extra: Record<string, unknown> = {},
): FundamentalMetricInput {
  return { value, ...extra } as FundamentalMetricInput;
}

function snapshot(
  symbol: string,
  period: string,
  metrics: Record<string, FundamentalMetricInput>,
  extra: Partial<FundamentalSnapshotInput> = {},
): FundamentalSnapshotInput {
  return { symbol, period, metrics, ...extra };
}

function company(
  symbol: string,
  sector: string,
  overrides: Partial<FundamentalCompanyInputData["company"]> = {},
): FundamentalCompanyInputData["company"] {
  return {
    symbol,
    name: `${symbol} Limited`,
    sector,
    instrumentType: "Equity",
    status: "active",
    marketCap: 1_000_000,
    sharesOutstanding: 1000,
    paidUpValue: 100,
    ...overrides,
  };
}

/** A bank with a stored FY082-083 -> FY083-084 pair and a Q1 statement. */
function bankA(): FundamentalCompanyInputData {
  const latest = snapshot(
    "NABIL",
    "FY083-084",
    {
      eps: metric(40, { unit: "currency", fiscalYear: "083-084", quarter: 1, reportedAt: "2026-12-01", source: "merolagani" }),
      peRatio: metric(12, { unit: "ratio", reportedAt: "2026-12-01" }),
      bookValue: metric(250, { unit: "currency", reportedAt: "2026-12-01" }),
      pbv: metric(1.5, { unit: "ratio", reportedAt: "2026-12-01" }),
      marketCap: metric(150_000, { unit: "currency" }),
      sharesOutstanding: metric(1000, { unit: "shares" }),
      marketPrice: metric(480, { unit: "currency" }),
      dividendPercent: metric(10, { unit: "percent", fiscalYear: "082-083", source: "merolagani" }),
      bonusPercent: metric(5, { unit: "percent", fiscalYear: "082-083", source: "merolagani" }),
    },
    { asOf: "2026-12-01T00:00:00.000Z", reportedAt: "2026-12-01" },
  );
  const history = [
    snapshot(
      "NABIL",
      "FY082-083",
      {
        eps: metric(25, { unit: "currency", fiscalYear: "082-083", quarter: 4, reportedAt: "2026-11-14", source: "merolagani" }),
        peRatio: metric(15, { unit: "ratio", reportedAt: "2026-11-14" }),
        bookValue: metric(220, { unit: "currency" }),
        pbv: metric(2, { unit: "ratio" }),
        sharesOutstanding: metric(1000, { unit: "shares" }),
        marketCap: metric(130_000, { unit: "currency" }),
      },
      { asOf: "2026-11-14T00:00:00.000Z", reportedAt: "2026-11-14" },
    ),
    snapshot(
      "NABIL",
      "1st Quarter 2083/2084",
      {
        "statement.eps": metric(5, { unit: "currency", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar", notes: "Basic Earnings Per Share (canonical alias of km.basic_earnings_per_share)" }),
        "statement.roe": metric(14, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar", notes: "Return on Equity (canonical alias of km.return_on_equity)" }),
        "statement.roa": metric(2, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar" }),
        "statement.npl": metric(1.5, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar" }),
        "bs.total_assets": metric(100_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Total Assets · Amount in Rs. '000 as displayed in the unaudited quarterly statement. · Balance sheet as displayed by ShareSansar." }),
        "bs.share_capital": metric(20_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Share Capital · Amount in Rs. '000" }),
        "bs.reserves": metric(6000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Reserves · Amount in Rs. '000" }),
        "bs.retained_earnings": metric(2000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Retained Earnings · Amount in Rs. '000" }),
        "bs.total_equity": metric(28_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Total Equity · Amount in Rs. '000" }),
        "bs.borrowings": metric(10_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Borrowings · Amount in Rs. '000" }),
        "pl.profit_for_the_period": metric(1200, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Profit for the period · Amount in Rs. '000" }),
        "km.current_ratio": metric(1.6, { unit: "ratio", quarter: 1, source: "sharesansar", notes: "Current Ratio" }),
      },
      { asOf: "2026-12-05T00:00:00.000Z", reportedAt: "2026-12-05" },
    ),
  ];
  return {
    company: company("NABIL", "Commercial Bank"),
    latest,
    history,
    price: 500,
    corporateActions: [
      {
        symbol: "NABIL",
        type: "cashDividend",
        ratio: "10%",
        value: 10,
        notes: "FY 082-083; percentage of paid-up value (unofficial)",
        paidUpValue: 100,
      },
      {
        symbol: "NABIL",
        type: "bonusShare",
        ratio: "5%",
        value: 5,
        notes: "FY 082-083; bonus share",
      },
    ],
  };
}

function bankB(): FundamentalCompanyInputData {
  return {
    company: company("ADBL", "Commercial Bank"),
    latest: snapshot("ADBL", "FY083-084", {
      eps: metric(20, { unit: "currency", quarter: 1 }),
      peRatio: metric(20, { unit: "ratio" }),
      bookValue: metric(100, { unit: "currency" }),
      pbv: metric(3, { unit: "ratio" }),
      sharesOutstanding: metric(2000, { unit: "shares" }),
      dividendPercent: metric(4, { unit: "percent", fiscalYear: "081-082" }),
    }, { asOf: "2026-12-01T00:00:00.000Z", reportedAt: "2026-12-01" }),
    history: [
      snapshot("ADBL", "FY082-083", {
        eps: metric(18, { unit: "currency", quarter: 4 }),
      }, { asOf: "2026-11-14T00:00:00.000Z", reportedAt: "2026-11-14" }),
      snapshot("ADBL", "1st Quarter 2083/2084", {
        "statement.roe": metric(8, { unit: "percent", quarter: 1, source: "sharesansar" }),
        "statement.roa": metric(1, { unit: "percent", quarter: 1, source: "sharesansar" }),
        "statement.npl": metric(4, { unit: "percent", quarter: 1, source: "sharesansar" }),
        "bs.total_assets": metric(200_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
        "bs.share_capital": metric(25_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
        "bs.reserves": metric(5000, { unit: "currency", quarter: 1, source: "sharesansar" }),
        "bs.total_equity": metric(30_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
        "pl.profit_for_the_period": metric(500, { unit: "currency", quarter: 1, source: "sharesansar" }),
      }, { asOf: "2026-12-05T00:00:00.000Z", reportedAt: "2026-12-05" }),
    ],
    price: 400,
  };
}

/** Hydropower company with a hydro-schema statement and no FY pair. */
function hydro(): FundamentalCompanyInputData {
  return {
    company: company("AHL", "Hydropower"),
    latest: snapshot(
      "AHL",
      "FY083-084",
      {
        eps: metric(30, { unit: "currency", quarter: 1 }),
        peRatio: metric(20, { unit: "ratio" }),
        bookValue: metric(80, { unit: "currency" }),
        pbv: metric(2, { unit: "ratio" }),
        sharesOutstanding: metric(1000, { unit: "shares" }),
        marketPrice: metric(600, { unit: "currency" }),
      },
      { asOf: "2026-12-01T00:00:00.000Z", reportedAt: "2026-12-01" },
    ),
    history: [
      snapshot(
        "AHL",
        "1st Quarter 2083/2084",
        {
          "bs.paid_up_capital": metric(340_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Paid Up Capital · Amount in Rs. '000" }),
          "bs.reserve_surplus": metric(-75_704, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Reserve & Surplus · Amount in Rs. '000" }),
          "bs.application_of_fund_assets": metric(1_106_767.15, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Application of Fund/Assets · Amount in Rs. '000" }),
          "pl.net_profit": metric(33_879, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Net Profit · Amount in Rs. '000" }),
          "km.current_ratio": metric(0.37, { unit: "ratio", quarter: 1, source: "sharesansar", notes: "Current Ratio (Liquidity Ratio)" }),
        },
        { asOf: "2026-12-05T00:00:00.000Z", reportedAt: "2026-12-05" },
      ),
    ],
    price: 600,
  };
}

function edge(): FundamentalCompanyInputData {
  return {
    company: company("EDGE", "Unclassified"),
    latest: null,
    history: [],
    corporateActions: [],
    price: 100,
  };
}

describe("fundamental rating scale and coverage gate", () => {
  it("maps integer scores to the seven-label scale and keeps Unrated for null", () => {
    expect(FUNDAMENTAL_RATING_SCALE.map((band) => band.label)).toEqual([
      "Excellent",
      "Very Strong",
      "Strong",
      "Average",
      "Weak",
      "Very Weak",
      "Unrated",
    ]);
    expect(ratingForScore(100)).toBe("Excellent");
    expect(ratingForScore(85)).toBe("Excellent");
    expect(ratingForScore(84)).toBe("Very Strong");
    expect(ratingForScore(75)).toBe("Very Strong");
    expect(ratingForScore(74)).toBe("Strong");
    expect(ratingForScore(65)).toBe("Strong");
    expect(ratingForScore(64)).toBe("Average");
    expect(ratingForScore(45)).toBe("Average");
    expect(ratingForScore(44)).toBe("Weak");
    expect(ratingForScore(30)).toBe("Weak");
    expect(ratingForScore(29)).toBe("Very Weak");
    expect(ratingForScore(0)).toBe("Very Weak");
    expect(ratingForScore(null)).toBe("Unrated");
    expect(ratingForScore(Number.NaN)).toBe("Unrated");
    for (const band of FUNDAMENTAL_RATING_SCALE) {
      expect(band.min).toBeGreaterThanOrEqual(0);
      expect(band.max).toBeLessThanOrEqual(100);
      expect(band.min).toBeLessThanOrEqual(band.max);
    }
  });

  it("marks low-coverage companies Unrated with null score instead of zero", () => {
    const low = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("LOW", "Hydropower"),
          latest: snapshot("LOW", "FY083-084", {
            eps: metric(10),
            peRatio: metric(10),
            bookValue: metric(100),
          }),
        },
      ],
    }).overview.companies[0]!;
    expect(low.coverage).toBe(0.3);
    expect(low.fundamentalScore).toBeNull();
    expect(low.rating).toBe("Unrated");
    expect(low.scores.profitability).not.toBeNull();
    expect(low.scores.growth).toBeNull();
    expect(low.scores.financialHealth).toBeNull();
    expect(low.growth.available).toBe(false);
    expect(low.growth.epsGrowthPct).toBeNull();
    expect(low.bonus.capacity).toBe("Unknown");
    expect(low.dividend).toEqual({ percent: null, yieldPct: null });
    expect(low.flags.some((flag) => flag.id === "unrated")).toBe(true);
  });

  it("rates at the coverage threshold when at least three components are available", () => {
    const rated = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("THRESH", "Hydropower"),
          latest: snapshot("THRESH", "FY083-084", {
            eps: metric(20),
            peRatio: metric(10),
            bookValue: metric(100),
            pbv: metric(1),
          }),
          price: 200,
        },
      ],
    }).overview.companies[0]!;
    expect(rated.coverage).toBe(0.4);
    expect(rated.fundamentalScore).not.toBeNull();
    expect(["Excellent", "Very Strong", "Strong", "Average", "Weak", "Very Weak"]).toContain(
      rated.rating,
    );
  });

  it("treats absent components as null, never as zero or low scores", () => {
    const empty = computeFundamentals({
      providerId: "free-source",
      companies: [edge()],
    }).overview.companies[0]!;
    expect(empty.coverage).toBe(0);
    expect(empty.fundamentalScore).toBeNull();
    expect(empty.rating).toBe("Unrated");
    expect(empty.scores).toEqual({
      profitability: null,
      growth: null,
      balanceSheet: null,
      valuation: null,
      dividendBonus: null,
      financialHealth: null,
    });
    expect(empty.valuation.label).toBe("Unknown");
    expect(empty.valuation.pe).toBeNull();
    expect(empty.valuation.pb).toBeNull();
    expect(empty.valuation.fairValueLow).toBeNull();
    expect(empty.valuation.fairValueHigh).toBeNull();
    expect(empty.bonus).toMatchObject({ percent: null, capacity: "Unknown" });
    expect(empty.price).toBe(100);
    expect(empty.marketCap).toBe(1_000_000);
  });
});

describe("bank, hydro and edge company fundamentals", () => {
  const input = {
    providerId: "free-source",
    generatedAt: "2026-12-17T00:00:00.000Z",
    companies: [bankA(), bankB(), hydro(), edge()],
  };
  const result = computeFundamentals(input);
  const overview = result.overview;

  it("filters to active equities and computes universe coverage", () => {
    expect(isActiveEquity({ instrumentType: "Equity", status: "active" })).toBe(true);
    expect(isActiveEquity({ instrumentType: "Mutual Fund", status: "active" })).toBe(false);
    expect(isActiveEquity({ instrumentType: "Equity", status: "delisted" })).toBe(false);
    expect(overview.universe).toEqual({
      activeEquities: 4,
      ratioCoverage: 3,
      statementCoverage: 3,
      fyPairCoverage: 2,
      excluded: 0,
    });
    expect(overview.companies.map((c) => c.symbol).sort()).toEqual([
      "AHL",
      "EDGE",
      "NABIL",
      "ADBL",
    ].sort());
    expect(overview.companies.filter((c) => c.symbol === "NABIL")).toHaveLength(1);
    expect(overview.companies.find((c) => c.symbol === "EDGE")?.fundamentalScore).toBeNull();
    const withFund = computeFundamentals({
      providerId: "free-source",
      companies: [
        bankA(),
        {
          company: company("NGF", "Mutual Fund", { instrumentType: "Mutual Fund" }),
        },
        {
          company: company("OLD", "Commercial Bank", { status: "delisted" }),
        },
      ],
    }).overview;
    expect(withFund.universe).toMatchObject({
      activeEquities: 1,
      excluded: 2,
    });
    expect(withFund.companies.map((c) => c.symbol)).toEqual(["NABIL"]);
  });

  it("emits the 15 modules, 15 finder lists and 10 rankings in client order", () => {
    expect(overview.modules.map((m) => m.id)).toEqual([...FUNDAMENTAL_MODULE_IDS]);
    expect(overview.finderLists.map((f) => f.id)).toEqual([...FUNDAMENTAL_FINDER_IDS]);
    expect(overview.rankings.map((r) => r.id)).toEqual([...FUNDAMENTAL_RANKING_IDS]);
    for (const module of overview.modules) {
      expect(module.title.length).toBeGreaterThan(0);
      expect(module.note.length).toBeGreaterThan(0);
      expect(module.coverage).toBeGreaterThanOrEqual(0);
      expect(module.coverage).toBeLessThanOrEqual(1);
      expect(["computed", "partial", "unavailable"]).toContain(module.status);
    }
    const cashFlow = overview.modules.find((m) => m.id === "cash-flow")!;
    const governance = overview.modules.find((m) => m.id === "management-governance")!;
    expect(cashFlow.status).toBe("unavailable");
    expect(cashFlow.note).toMatch(/no cash-flow statement/i);
    expect(governance.status).toBe("unavailable");
    expect(governance.note).toMatch(/management/i);
    for (const list of [...overview.finderLists, ...overview.rankings]) {
      expect(list.count).toBe(list.symbols.length);
      if (list.status !== "computed") {
        expect(list.reason).toBeTruthy();
      }
    }
    const noCashFinder = overview.finderLists.find((f) => f.id === "strong-cash-flow")!;
    expect(noCashFinder.status).toBe("unavailable");
    expect(noCashFinder.symbols).toEqual([]);
    expect(noCashFinder.reason).toMatch(/no cash-flow statement/i);
    const noMgmtFinder = overview.finderLists.find((f) => f.id === "strong-management")!;
    expect(noMgmtFinder.status).toBe("unavailable");
    expect(noMgmtFinder.symbols).toEqual([]);
    expect(overview.rankings.find((r) => r.id === "best-cash-flow")).toMatchObject({
      status: "unavailable",
      symbols: [],
    });
  });

  it("scores the bank from available weighted inputs and keeps honest notes", () => {
    const nabil = overview.companies.find((c) => c.symbol === "NABIL")!;
    expect(nabil.coverage).toBe(1);
    expect(nabil.scores).toEqual({
      profitability: 73,
      growth: 98,
      balanceSheet: 76,
      valuation: 88,
      dividendBonus: 83,
      financialHealth: 74,
    });
    expect(nabil.fundamentalScore).toBe(81);
    expect(nabil.rating).toBe("Very Strong");
    expect(nabil.price).toBe(500);
    expect(nabil.marketCap).toBe(150_000);
    expect(nabil.valuation).toMatchObject({
      label: "Undervalued",
      pe: 12,
      pb: 1.5,
      roe: 14,
      eps: 40,
      sectorPe: 16,
      sectorPb: 2.25,
      fairValueLow: 562.5,
      fairValueHigh: 640,
    });
    expect(nabil.valuation.note).toMatch(/sector median/i);
    expect(nabil.valuation.note).toMatch(/not a target/i);
    expect(nabil.growth).toMatchObject({
      available: true,
      epsGrowthPct: 60,
      netProfitGrowthPct: 60,
    });
    expect(nabil.growth.basis).toMatch(/FY082-083 → FY083-084/);
    expect(nabil.growth.basis).toMatch(/not a forecast|not a forward/i);
    expect(nabil.dividend.percent).toBe(10);
    expect(nabil.dividend.yieldPct).toBe(2);
    expect(nabil.bonus.percent).toBe(5);
    expect(nabil.bonus.capacity).toBe("Medium");
    expect(nabil.bonus.basis).toMatch(/Derived capacity \(not a forecast\)/i);
    expect(nabil.bonus.basis).toMatch(/bs\.reserves \+/);
    expect(nabil.flags.some((flag) => flag.id === "statement-stored")).toBe(true);
    expect(nabil.flags.every((flag) => ["good", "warn", "bad", "info"].includes(flag.tone))).toBe(true);
  });

  it("derives the hydro company from its own statement schema without inventing ROE", () => {
    const ahl = overview.companies.find((c) => c.symbol === "AHL")!;
    expect(ahl.coverage).toBe(0.5);
    expect(ahl.scores.profitability).toBe(70);
    expect(ahl.scores.balanceSheet).toBe(68);
    expect(ahl.scores.valuation).toBe(65);
    expect(ahl.scores.financialHealth).toBe(54);
    expect(ahl.scores.growth).toBeNull();
    expect(ahl.scores.dividendBonus).toBeNull();
    expect(ahl.fundamentalScore).toBe(64);
    expect(ahl.rating).toBe("Average");
    expect(ahl.valuation.label).toBe("Fair");
    expect(ahl.valuation.roe).toBeNull();
    expect(ahl.valuation.fairValueLow).toBe(160);
    expect(ahl.valuation.fairValueHigh).toBe(600);
    expect(ahl.growth.available).toBe(false);
    expect(ahl.growth.epsGrowthPct).toBeNull();
    expect(ahl.growth.basis).toMatch(/unavailable, not zero/i);
    expect(ahl.bonus.capacity).toBe("None");
    expect(ahl.dividend).toEqual({ percent: null, yieldPct: null });
  });

  it("computes sector medians from positive multiples and finite returns only", () => {
    const medians = buildSectorMedians(input.companies);
    const bank = medians.find((row) => row.name === "Commercial Bank")!;
    expect(bank).toEqual({
      name: "Commercial Bank",
      count: 2,
      medianPe: 16,
      medianPb: 2.25,
      medianRoe: 11,
      medianEps: 30,
    });
    const hydroRow = medians.find((row) => row.name === "Hydropower")!;
    expect(hydroRow).toEqual({
      name: "Hydropower",
      count: 1,
      medianPe: 20,
      medianPb: 2,
      medianRoe: null,
      medianEps: 30,
    });
    expect(overview.sectors).toEqual(medians);

    const medians3 = buildSectorMedians([
      {
        company: company("A", "TestSector"),
        latest: snapshot("A", "FY083-084", {
          eps: metric(10),
          peRatio: metric(10),
          pbv: metric(1),
          roe: metric(5),
        }),
      },
      {
        company: company("B", "TestSector"),
        latest: snapshot("B", "FY083-084", {
          eps: metric(20),
          peRatio: metric(30),
          pbv: metric(2),
          roe: metric(15),
        }),
      },
      {
        company: company("C", "TestSector"),
        latest: snapshot("C", "FY083-084", {
          eps: metric(-5),
          peRatio: metric(-4),
          pbv: metric(3),
          roe: metric(-1),
        }),
      },
    ]);
    expect(medians3[0]).toEqual({
      name: "TestSector",
      count: 3,
      medianPe: 20,
      medianPb: 2,
      medianRoe: 5,
      medianEps: 10,
    });
  });

  it("produces the detailed bank response with history, statement metrics and peers", () => {
    const detail = result.detail("NABIL")!;
    expect(detail.symbol).toBe("NABIL");
    expect(detail.modules.map((m) => m.id)).toEqual([...FUNDAMENTAL_MODULE_IDS]);
    expect(detail.peers).toEqual([
      {
        symbol: "ADBL",
        name: "ADBL Limited",
        pe: 20,
        pb: 3,
        roe: 8,
        eps: 20,
        fundamentalScore: expect.any(Number),
      },
    ]);
    expect(detail.fairValue).toMatchObject({
      low: 562.5,
      high: 640,
      basis:
        "Sector median P/E × EPS and median P/B × BVPS; indicative, not a target",
    });
    expect(detail.fairValue?.note).toMatch(/not a target or forecast/i);
    expect(detail.dividendHistory).toEqual([{ period: "FY082-083", percent: 10 }]);
    expect(detail.bonusHistory).toEqual([{ period: "FY082-083", percent: 5 }]);
    expect(detail.history.map((row) => row.period)).toEqual([
      "1st Quarter 2083/2084",
      "FY083-084",
      "FY082-083",
    ]);
    const q1 = detail.history[0]!;
    expect(q1).toMatchObject({
      quarter: 1,
      eps: 5,
      netProfit: 1200,
    });
    expect(q1.period).toMatch(/Quarter/i);
    const fyNew = detail.history.find((row) => row.period === "FY083-084")!;
    expect(fyNew).toMatchObject({ eps: 40, netProfit: null });
    const fyOld = detail.history.find((row) => row.period === "FY082-083")!;
    expect(fyOld).toMatchObject({ eps: 25, netProfit: null });

    const totalAssets = detail.statementMetrics.find(
      (row) => row.key === "bs.total_assets",
    )!;
    expect(totalAssets).toMatchObject({
      label: "Total Assets",
      value: 100_000,
      unit: "currency",
      period: "1st Quarter 2083/2084",
      source: "sharesansar",
    });
    expect(detail.statementMetrics.every((row) => /Quarter/i.test(row.period))).toBe(true);
    expect(detail.statementMetrics.some((row) => row.key === "pl.profit_for_the_period")).toBe(true);
    expect(detail.redFlags.every((flag) => flag.tone === "warn" || flag.tone === "bad")).toBe(true);
    expect(detail.unavailable.some((item) => item.feature === "cash-flow-statement")).toBe(true);
    expect(detail.unavailable.some((item) => item.feature === "management-governance")).toBe(true);
    const module = (id: string) => detail.modules.find((m) => m.id === id)!;
    expect(module("growth").status).toBe("computed");
    expect(module("growth").metrics.find((m) => m.label === "EPS growth")?.value).toBe(60);
    expect(module("growth").summary).not.toMatch(/Quarter/i);
    expect(module("cash-flow").status).toBe("unavailable");
    expect(module("cash-flow").unavailableReason).toMatch(/cash-flow statement/i);
    expect(module("management-governance").unavailableReason).toMatch(/management/i);
    expect(module("moat").status).toBe("partial");
    expect(module("moat").summary).toMatch(/derived MOAT proxy/i);
    expect(module("valuation").metrics.some((m) => m.label === "Sector median P/E")).toBe(true);
    expect(module("stock-finder").inputs).toContain("fundamentally-strong");

    const ahlDetail = result.detail("AHL")!;
    expect(ahlDetail.peers).toEqual([]);
    expect(ahlDetail.statementMetrics.map((row) => row.key)).toEqual(
      expect.arrayContaining(["bs.paid_up_capital", "bs.reserve_surplus", "pl.net_profit"]),
    );
    expect(ahlDetail.statementMetrics.some((row) => row.key.includes("roe"))).toBe(false);
    expect(ahlDetail.redFlags.map((flag) => flag.id)).toContain("low-current-ratio");
    expect(ahlDetail.fairValue?.low).toBe(160);
    expect(ahlDetail.fairValue?.high).toBe(600);

    const edgeDetail = result.detail("EDGE")!;
    expect(edgeDetail.fundamentalScore).toBeNull();
    expect(edgeDetail.rating).toBe("Unrated");
    expect(edgeDetail.peers).toEqual([]);
    expect(edgeDetail.history).toEqual([]);
    expect(edgeDetail.statementMetrics).toEqual([]);
    expect(edgeDetail.fairValue).toBeNull();
    expect(edgeDetail.dividendHistory).toEqual([]);
    expect(edgeDetail.bonusHistory).toEqual([]);
    expect(edgeDetail.unavailable.map((item) => item.feature)).toEqual(
      expect.arrayContaining([
        "quarterly-statement",
        "fy-pair-growth",
        "fair-value-band",
        "peer-comparison",
        "stored-fundamentals",
      ]),
    );
    expect(edgeDetail.modules.find((m) => m.id === "statement-analyzer")?.status).toBe(
      "unavailable",
    );
    expect(edgeDetail.modules.find((m) => m.id === "stock-finder")?.status).toBe(
      "unavailable",
    );
    expect(result.detail("NOPE")).toBeNull();
    expect(result.detail("")).toBeNull();
  });
});

describe("growth, valuation, red flags and helper builders", () => {
  it("bounds growth to comparable FY pairs and never uses Q1 statements as FY figures", () => {
    const missingPair = computeFundamentals({
      providerId: "free-source",
      companies: [hydro()],
    }).overview.companies[0]!;
    expect(missingPair.growth).toMatchObject({
      available: false,
      epsGrowthPct: null,
      netProfitGrowthPct: null,
    });
    expect(missingPair.growth.basis).toMatch(/No comparable FY082-083 → FY083-084/i);

    const negativeBase = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("NEG", "Hydropower"),
          latest: snapshot("NEG", "FY083-084", { eps: metric(5), peRatio: metric(10), bookValue: metric(10), pbv: metric(1) }),
          history: [snapshot("NEG", "FY082-083", { eps: metric(-2) })],
          price: 50,
        },
      ],
    }).overview.companies[0]!;
    expect(negativeBase.growth.available).toBe(false);
    expect(negativeBase.growth.epsGrowthPct).toBeNull();
    expect(negativeBase.growth.basis).toMatch(/zero or negative/i);
    // Turnaround uses the raw stored pair even when base EPS is negative.
    const turnaround = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("NEG", "Hydropower"),
          latest: snapshot("NEG", "FY083-084", { eps: metric(5), peRatio: metric(10), bookValue: metric(10), pbv: metric(1) }),
          history: [snapshot("NEG", "FY082-083", { eps: metric(-2) })],
          price: 50,
        },
        hydro(),
      ],
    }).overview.finderLists.find((list) => list.id === "turnaround")!;
    expect(turnaround.status).toBe("partial");
    expect(turnaround.symbols).toEqual(["NEG"]);
    expect(turnaround.reason).toMatch(/Bounded to 1 active equities/);

    const netProxyMissing = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("PAIR", "Hydropower", { sharesOutstanding: null }),
          latest: snapshot("PAIR", "FY083-084", { eps: metric(30), peRatio: metric(10), bookValue: metric(100), pbv: metric(1) }),
          history: [snapshot("PAIR", "FY082-083", { eps: metric(20) })],
          price: 300,
        },
      ],
    }).overview.companies[0]!;
    expect(netProxyMissing.growth).toMatchObject({
      available: true,
      epsGrowthPct: 50,
      netProfitGrowthPct: null,
    });
    expect(netProxyMissing.growth.basis).toMatch(/shares outstanding/i);
  });

  it("derives bonus capacity from reserves/paid-up and labels it as a capacity only", () => {
    const cases: Array<[string, number, string]> = [
      ["HIGH", 120_000, "High"],
      ["MED", 50_000, "Medium"],
      ["LOW", 5000, "Low"],
      ["NONE", 0, "None"],
    ];
    for (const [symbol, reserves, expected] of cases) {
      const result = computeFundamentals({
        providerId: "free-source",
        companies: [
          {
            company: company(symbol, "Hydropower"),
            latest: snapshot(symbol, "FY083-084", { eps: metric(1), peRatio: metric(10), bookValue: metric(10), pbv: metric(1) }),
            history: [
              snapshot(symbol, "1st Quarter 2083/2084", {
                "bs.paid_up_capital": metric(100_000),
                "bs.reserve_surplus": metric(reserves),
                "bs.application_of_fund_assets": metric(500_000),
                "pl.net_profit": metric(1000),
              }),
            ],
          },
        ],
      });
      const summary = result.overview.companies[0]!;
      expect(summary.bonus.capacity, symbol).toBe(expected);
      expect(summary.bonus.basis).toMatch(/Derived capacity \(not a forecast\)/);
      expect(summary.bonus.basis).toMatch(/not a forecast/i);
    }

    const historyOnly = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("HIST", "Hydropower"),
          latest: snapshot("HIST", "FY083-084", {
            eps: metric(1),
            peRatio: metric(10),
            bookValue: metric(10),
            pbv: metric(1),
            bonusPercent: metric(25, { fiscalYear: "082-083" }),
          }),
        },
      ],
    }).overview.companies[0]!;
    expect(historyOnly.bonus.percent).toBe(25);
    expect(historyOnly.bonus.capacity).toBe("Medium");
    expect(historyOnly.bonus.basis).toMatch(/bonus history only/i);

    const unknown = computeFundamentals({
      providerId: "free-source",
      companies: [edge()],
    }).overview.companies[0]!;
    expect(unknown.bonus.capacity).toBe("Unknown");
    expect(unknown.bonus.basis).toMatch(/not zero/i);
  });

  it("derives fair value only from positive sector multiples and inputs", () => {
    const result = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("A", "TestSector"),
          latest: snapshot("A", "FY083-084", { eps: metric(10), peRatio: metric(10), bookValue: metric(100), pbv: metric(1) }),
          price: 100,
        },
        {
          company: company("B", "TestSector"),
          latest: snapshot("B", "FY083-084", { eps: metric(20), peRatio: metric(30), bookValue: metric(50), pbv: metric(3) }),
          price: 600,
        },
      ],
    });
    const a = result.overview.companies.find((c) => c.symbol === "A")!;
    expect(a.valuation).toMatchObject({
      label: "Undervalued",
      sectorPe: 20,
      sectorPb: 2,
      fairValueLow: 200,
      fairValueHigh: 200,
    });
    const b = result.overview.companies.find((c) => c.symbol === "B")!;
    expect(b.valuation.label).toBe("Overvalued");
    expect(b.valuation.fairValueLow).toBe(100);
    expect(b.valuation.fairValueHigh).toBe(400);

    const noInputs = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("C", "NoSector"),
          latest: snapshot("C", "FY083-084", { eps: metric(-5), peRatio: metric(-4), bookValue: metric(-10), pbv: metric(-1) }),
          price: 10,
        },
      ],
    });
    const c = noInputs.overview.companies[0]!;
    expect(c.valuation.label).toBe("Unknown");
    expect(c.valuation.pe).toBeNull();
    expect(c.valuation.pb).toBeNull();
    expect(c.valuation.fairValueLow).toBeNull();
    expect(c.valuation.fairValueHigh).toBeNull();
    expect(c.scores.valuation).toBeNull();
    expect(noInputs.detail("C")?.fairValue).toBeNull();
  });

  it("flags distressed stored metrics honestly and marks finder/ranking bounds", () => {
    const result = computeFundamentals({
      providerId: "free-source",
      companies: [
        {
          company: company("BAD", "Unclassified"),
          latest: snapshot("BAD", "FY083-084", {
            eps: metric(-5),
            peRatio: metric(-2),
            bookValue: metric(-10),
            pbv: metric(-1),
          }),
          history: [
            snapshot("BAD", "FY082-083", { eps: metric(-2) }),
            snapshot("BAD", "1st Quarter 2083/2084", {
              "bs.total_assets": metric(1000),
              "bs.share_capital": metric(100),
              "bs.reserves": metric(0),
              "bs.total_equity": metric(-50),
              "bs.borrowings": metric(800),
              "pl.net_profit": metric(-100),
              "statement.npl": metric(12, { unit: "percent" }),
              "km.current_ratio": metric(0.4),
            }),
          ],
          price: 10,
        },
        hydro(),
        edge(),
      ],
    });
    const bad = result.overview.companies.find((c) => c.symbol === "BAD")!;
    expect(bad.rating).not.toBe("Unrated");
    const flagIds = bad.flags.map((flag) => flag.id);
    expect(flagIds).toEqual(
      expect.arrayContaining([
        "negative-eps",
        "loss-making",
        "negative-book-value",
        "negative-equity",
        "high-npl",
        "elevated-leverage",
        "low-current-ratio",
      ]),
    );
    const detail = result.detail("BAD")!;
    expect(detail.redFlags.every((flag) => flag.tone === "warn" || flag.tone === "bad")).toBe(true);
    expect(detail.redFlags.map((flag) => flag.id)).toContain("negative-eps");
    expect(detail.redFlags.map((flag) => flag.id)).toContain("high-npl");
    expect(detail.fairValue).toBeNull();
    expect(
      result.overview.finderLists.find((list) => list.id === "financially-distressed")!
        .symbols,
    ).toContain("BAD");
    const warning = result.overview.rankings.find((r) => r.id === "financial-warning")!;
    expect(warning.symbols[0]).toBe("BAD");
    expect(warning.status).not.toBe("computed");
    expect(warning.reason).toBeTruthy();
  });

  it("returns empty arrays with reasons for an empty universe and never invents symbols", () => {
    const empty = computeFundamentals({ providerId: "empty", companies: [] });
    expect(empty.overview.universe).toEqual({
      activeEquities: 0,
      ratioCoverage: 0,
      statementCoverage: 0,
      fyPairCoverage: 0,
      excluded: 0,
    });
    expect(empty.overview.companies).toEqual([]);
    expect(empty.overview.sectors).toEqual([]);
    expect(empty.overview.modules.map((m) => m.id)).toEqual([...FUNDAMENTAL_MODULE_IDS]);
    expect(empty.overview.finderLists).toHaveLength(15);
    expect(empty.overview.rankings).toHaveLength(10);
    for (const list of [...empty.overview.finderLists, ...empty.overview.rankings]) {
      expect(list.status).toBe("unavailable");
      expect(list.symbols).toEqual([]);
      expect(list.count).toBe(0);
      expect(list.reason).toBeTruthy();
    }
    expect(empty.detail("NABIL")).toBeNull();
    expect(buildFundamentalOverview({ providerId: "empty", companies: [] }).companies).toEqual([]);
    expect(buildFundamentalDetail({ providerId: "empty", companies: [], symbol: "NABIL" })).toBeNull();
  });

  it("never uses forecast/guarantee wording in any response text", () => {
    const input = {
      providerId: "free-source",
      companies: [bankA(), bankB(), hydro(), edge()],
    };
    const result = computeFundamentals(input);
    const text = JSON.stringify(result.overview) + JSON.stringify(result.detail("NABIL"));
    expect(text).not.toMatch(/\bpredicts?\b|guaranteed|sure shot/i);
    expect(text).toMatch(/rule-based|derived/i);
    expect(text).toMatch(/not a forecast|not a target/i);
  });
});
