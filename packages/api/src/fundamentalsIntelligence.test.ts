import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  createMeta,
  type Candle,
  type Company,
  type DataEnvelope,
  type ProviderDescriptor,
  type Quote,
} from "@stock/core";
import { PersonalStore } from "@stock/store";
import { createApiServer } from "./app";

const directories: string[] = [];

const descriptor: ProviderDescriptor = {
  id: "free-source",
  name: "Personal free-source provider",
  sourceType: "unofficial",
  environment: "production",
  termsStatus: "unverified",
  productionReady: false,
  reliability: "low",
  priority: 900,
  capabilities: [
    "companyList",
    "dailyOhlc",
    "fundamentals",
    "fundamentalsHistory",
    "corporateActions",
    "liveQuotes",
  ],
  configRequired: [],
};

function envelope<T>(data: T): DataEnvelope<T> {
  return { data, meta: createMeta({ descriptor }) };
}

function mv(value: number, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { value, ...extra };
}

function snap(
  symbol: string,
  period: string,
  metrics: Record<string, unknown>,
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return { symbol, period, metrics, ...extra };
}

function makeCompany(
  id: string,
  symbol: string,
  name: string,
  sector: string,
  overrides: Partial<Company> = {},
): Company {
  return {
    id,
    symbol,
    name,
    sector,
    instrumentType: "Equity",
    status: "active",
    marketCap: 1_000_000,
    sharesOutstanding: 1000,
    paidUpValue: 100,
    ...overrides,
  };
}

function makeQuote(symbol: string, ltp: number): Quote {
  return {
    symbol,
    ltp,
    change: 1,
    changePercent: 0.2,
    open: ltp - 2,
    high: ltp + 5,
    low: ltp - 5,
    previousClose: ltp - 1,
    volume: 1000,
    turnover: 1000 * ltp,
    trades: 10,
    session: "eod",
    asOf: "2026-12-16T09:15:00.000Z",
  };
}

function bankSnapshot(symbol: string, eps: number, pe: number, bv: number, pb: number, dividend?: number, dividendFy?: string): Record<string, unknown> {
  return snap(
    symbol,
    "FY083-084",
    {
      eps: mv(eps, { unit: "currency", fiscalYear: "083-084", quarter: 1, reportedAt: "2026-12-01", source: "merolagani" }),
      peRatio: mv(pe, { unit: "ratio", reportedAt: "2026-12-01" }),
      bookValue: mv(bv, { unit: "currency", reportedAt: "2026-12-01" }),
      pbv: mv(pb, { unit: "ratio", reportedAt: "2026-12-01" }),
      marketCap: mv(150_000, { unit: "currency" }),
      sharesOutstanding: mv(1000, { unit: "shares" }),
      marketPrice: mv(eps * pe, { unit: "currency" }),
      ...(dividend !== undefined
        ? {
            dividendPercent: mv(dividend, {
              unit: "percent",
              fiscalYear: dividendFy,
              source: "merolagani",
            }),
            bonusPercent: mv(5, { unit: "percent", fiscalYear: dividendFy, source: "merolagani" }),
          }
        : {}),
    },
    { asOf: "2026-12-01T00:00:00.000Z", reportedAt: "2026-12-01" },
  );
}

function bankStatement(symbol: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return snap(
    symbol,
    "1st Quarter 2083/2084",
    {
      "statement.eps": mv(5, { unit: "currency", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar", notes: "Basic Earnings Per Share (canonical alias of km.basic_earnings_per_share)" }),
      "statement.roe": mv(14, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar", notes: "Return on Equity (canonical alias of km.return_on_equity)" }),
      "statement.roa": mv(2, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar" }),
      "statement.npl": mv(1.5, { unit: "percent", quarter: 1, reportedAt: "2026-12-05", source: "sharesansar" }),
      "bs.total_assets": mv(100_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Total Assets · Amount in Rs. '000 as displayed in the unaudited quarterly statement. · Balance sheet as displayed by ShareSansar." }),
      "bs.share_capital": mv(20_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Share Capital · Amount in Rs. '000" }),
      "bs.reserves": mv(6000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Reserves · Amount in Rs. '000" }),
      "bs.retained_earnings": mv(2000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Retained Earnings · Amount in Rs. '000" }),
      "bs.total_equity": mv(28_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Total Equity · Amount in Rs. '000" }),
      "bs.borrowings": mv(10_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Borrowings · Amount in Rs. '000" }),
      "pl.profit_for_the_period": mv(1200, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Profit for the period · Amount in Rs. '000" }),
      "km.current_ratio": mv(1.6, { unit: "ratio", quarter: 1, source: "sharesansar", notes: "Current Ratio" }),
      ...overrides,
    },
    { asOf: "2026-12-05T00:00:00.000Z", reportedAt: "2026-12-05" },
  );
}

function hydroStatement(symbol: string): Record<string, unknown> {
  return snap(
    symbol,
    "1st Quarter 2083/2084",
    {
      "bs.paid_up_capital": mv(340_000, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Paid Up Capital · Amount in Rs. '000" }),
      "bs.reserve_surplus": mv(-75_704, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Reserve & Surplus · Amount in Rs. '000" }),
      "bs.application_of_fund_assets": mv(1_106_767.15, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Application of Fund/Assets · Amount in Rs. '000" }),
      "pl.net_profit": mv(33_879, { unit: "currency", quarter: 1, source: "sharesansar", notes: "Net Profit · Amount in Rs. '000" }),
      "km.current_ratio": mv(0.37, { unit: "ratio", quarter: 1, source: "sharesansar", notes: "Current Ratio (Liquidity Ratio)" }),
    },
    { asOf: "2026-12-05T00:00:00.000Z", reportedAt: "2026-12-05" },
  );
}

async function createFixture(withData = true) {
  const directory = mkdtempSync(join(tmpdir(), "stock-fund-api-"));
  directories.push(directory);
  const dbPath = join(directory, "personal.db");
  const dataDir = join(directory, "data");
  mkdirSync(dataDir, { recursive: true });
  const store = new PersonalStore(dbPath);
  const namespace = "free-source";

  if (withData) {
    const companies: Company[] = [
      makeCompany("1", "NABIL", "Nabil Bank Limited", "Commercial Bank"),
      makeCompany("2", "ADBL", "Agricultural Development Bank Limited", "Commercial Bank"),
      makeCompany("3", "AHL", "Asian Hydropower Limited", "Hydropower"),
      makeCompany("4", "EDGE", "Edge No Fundamentals Limited", "Unclassified"),
      makeCompany("5", "NGF", "Nabil Growth Fund", "Mutual Fund", {
        instrumentType: "Mutual Fund",
      }),
      makeCompany("6", "OLD", "Old Delisted Limited", "Commercial Bank", {
        status: "delisted",
      }),
    ];
    store.upsertCompanies(envelope(companies));
    store.upsertQuotes(
      envelope([
        makeQuote("NABIL", 500),
        makeQuote("ADBL", 400),
        makeQuote("EDGE", 100),
        makeQuote("NGF", 10),
      ]),
    );
    const candle: Candle = {
      symbol: "AHL",
      timeframe: "1day",
      timestamp: "2026-12-16T09:15:00.000Z",
      open: 590,
      high: 610,
      low: 580,
      close: 600,
      volume: 2000,
      adjusted: false,
    };
    store.upsertCandles(envelope([candle]), "equity");

    store.upsertSnapshot(
      "fundamentals",
      "NABIL",
      envelope(bankSnapshot("NABIL", 40, 12, 250, 1.5, 10, "082-083")),
    );
    store.upsertSnapshot(
      "fundamentalsHistory",
      "NABIL",
      envelope([
        snap("NABIL", "FY082-083", {
          eps: mv(25, { unit: "currency", quarter: 4, reportedAt: "2026-11-14", source: "merolagani" }),
          peRatio: mv(15, { unit: "ratio" }),
          bookValue: mv(220, { unit: "currency" }),
          pbv: mv(2, { unit: "ratio" }),
          sharesOutstanding: mv(1000, { unit: "shares" }),
        }, { asOf: "2026-11-14T00:00:00.000Z", reportedAt: "2026-11-14" }),
        bankStatement("NABIL"),
      ]),
    );
    store.upsertSnapshot(
      "fundamentals",
      "ADBL",
      envelope(bankSnapshot("ADBL", 20, 20, 100, 3, 4, "081-082")),
    );
    store.upsertSnapshot(
      "fundamentalsHistory",
      "ADBL",
      envelope([
        snap("ADBL", "FY082-083", {
          eps: mv(18, { unit: "currency", quarter: 4 }),
          sharesOutstanding: mv(2000, { unit: "shares" }),
        }, { asOf: "2026-11-14T00:00:00.000Z", reportedAt: "2026-11-14" }),
        bankStatement("ADBL", {
          "statement.roe": mv(8, { unit: "percent", quarter: 1, source: "sharesansar" }),
          "statement.roa": mv(1, { unit: "percent", quarter: 1, source: "sharesansar" }),
          "statement.npl": mv(4, { unit: "percent", quarter: 1, source: "sharesansar" }),
          "bs.total_assets": mv(200_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
          "bs.share_capital": mv(25_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
          "bs.reserves": mv(5000, { unit: "currency", quarter: 1, source: "sharesansar" }),
          "bs.total_equity": mv(30_000, { unit: "currency", quarter: 1, source: "sharesansar" }),
          "pl.profit_for_the_period": mv(500, { unit: "currency", quarter: 1, source: "sharesansar" }),
        }),
      ]),
    );
    store.upsertSnapshot(
      "fundamentals",
      "AHL",
      envelope(
        snap(
          "AHL",
          "FY083-084",
          {
            eps: mv(30, { unit: "currency", quarter: 1 }),
            peRatio: mv(20, { unit: "ratio" }),
            bookValue: mv(80, { unit: "currency" }),
            pbv: mv(2, { unit: "ratio" }),
            sharesOutstanding: mv(1000, { unit: "shares" }),
            marketPrice: mv(600, { unit: "currency" }),
          },
          { asOf: "2026-12-01T00:00:00.000Z", reportedAt: "2026-12-01" },
        ),
      ),
    );
    store.upsertSnapshot(
      "fundamentalsHistory",
      "AHL",
      envelope([hydroStatement("AHL")]),
    );
    store.upsertSnapshot(
      "corporateActions",
      "NABIL",
      envelope([
        {
          symbol: "NABIL",
          type: "cashDividend",
          ratio: "10%",
          value: 10,
          paidUpValue: 100,
          notes: "FY 082-083; percentage of paid-up value (unofficial)",
        },
        {
          symbol: "NABIL",
          type: "bonusShare",
          ratio: "5%",
          value: 5,
          notes: "FY 082-083; bonus share",
        },
      ]),
    );
  }
  store.close();

  const handle = createApiServer({
    dbPath,
    dataDir,
    env: {
      NODE_ENV: "production",
      DATA_EDITION: "free",
      PERSONAL_DATA_DIR: dataDir,
    },
  });
  await new Promise<void>((resolve) => handle.server.listen(0, "127.0.0.1", resolve));
  const { port } = handle.server.address() as AddressInfo;
  return { handle, base: `http://127.0.0.1:${port}`, namespace };
}

async function closeFixture(handle: Awaited<ReturnType<typeof createFixture>>["handle"]) {
  handle.server.closeAllConnections?.();
  await new Promise<void>((resolve) => handle.server.close(() => resolve()));
}

function rawRequest(
  port: number,
  path: string,
): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, method: "GET", path },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode ?? 0));
      },
    );
    req.on("error", reject);
    req.end();
  });
}

afterEach(() => {
  while (directories.length > 0) {
    rmSync(directories.pop()!, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  }
});

describe("fundamentals intelligence API", () => {
  it("serves the overview with exact module/finder/ranking shapes and honest statuses", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(`${fixture.base}/api/intelligence/fundamentals`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown> & {
        providerId: string;
        generatedAt: string;
        basis: { ratios: string; statements: string; history: string; corporateActions: string; unavailable: unknown[] };
        ratingScale: Array<{ min: number; max: number; label: string }>;
        universe: {
          activeEquities: number;
          ratioCoverage: number;
          statementCoverage: number;
          fyPairCoverage: number;
          excluded: number;
        };
        modules: Array<{ id: string; status: string; coverage: number }>;
        companies: Array<{
          symbol: string;
          rating: string;
          fundamentalScore: number | null;
          coverage: number;
          valuation: { label: string; fairValueLow: number | null; fairValueHigh: number | null };
          growth: { available: boolean; epsGrowthPct: number | null };
        }>;
        finderLists: Array<{ id: string; status: string; reason: string | null; symbols: string[]; count: number }>;
        rankings: Array<{ id: string; status: string; reason: string | null; symbols: string[]; count: number }>;
        sectors: Array<{ name: string; count: number; medianPe: number | null; medianPb: number | null; medianRoe: number | null; medianEps: number | null }>;
        unavailable: Array<{ feature: string; reason: string }>;
      };

      expect(body.providerId).toBe("free-source");
      expect(typeof body.generatedAt).toBe("string");
      expect(body.basis.ratios).toMatch(/Merolagani key-ratio/i);
      expect(body.basis.statements).toMatch(/quarter/i);
      expect(body.basis.history).toMatch(/no multi-year/i);
      expect(body.basis.corporateActions).toMatch(/cash dividend/i);
      expect(body.basis.unavailable.length).toBeGreaterThan(0);
      expect(body.ratingScale.map((band) => band.label)).toEqual([
        "Excellent",
        "Very Strong",
        "Strong",
        "Average",
        "Weak",
        "Very Weak",
        "Unrated",
      ]);
      expect(body.universe).toEqual({
        activeEquities: 4,
        ratioCoverage: 3,
        statementCoverage: 3,
        fyPairCoverage: 2,
        excluded: 2,
      });
      expect(body.modules.map((m) => m.id)).toEqual([
        "statement-analyzer",
        "profitability",
        "growth",
        "balance-sheet",
        "cash-flow",
        "dividend-bonus",
        "valuation",
        "sector-wise",
        "management-governance",
        "moat",
        "red-flags",
        "peer-comparison",
        "ranking-scoring",
        "growth-outlook",
        "stock-finder",
      ]);
      expect(body.finderLists.map((f) => f.id)).toEqual([
        "fundamentally-strong",
        "high-growth",
        "consistent-profit",
        "high-eps",
        "high-roe",
        "undervalued",
        "dividend-potential",
        "bonus-capacity",
        "low-debt",
        "strong-cash-flow",
        "strong-management",
        "financially-distressed",
        "overvalued",
        "turnaround",
        "sector-leaders",
      ]);
      expect(body.rankings.map((r) => r.id)).toEqual([
        "best-fundamental",
        "best-growth",
        "best-value",
        "best-dividend",
        "best-bonus-potential",
        "best-cash-flow",
        "best-financial-health",
        "best-sector-leaders",
        "turnaround",
        "financial-warning",
      ]);
      for (const list of [...body.finderLists, ...body.rankings]) {
        expect(list.count).toBe(list.symbols.length);
        if (list.status !== "computed") expect(list.reason).toBeTruthy();
      }
      const cashFlowFinder = body.finderLists.find((f) => f.id === "strong-cash-flow")!;
      expect(cashFlowFinder).toMatchObject({ status: "unavailable", symbols: [], count: 0 });
      expect(cashFlowFinder.reason).toMatch(/No cash-flow statement/i);
      const managementFinder = body.finderLists.find((f) => f.id === "strong-management")!;
      expect(managementFinder).toMatchObject({ status: "unavailable", symbols: [], count: 0 });
      expect(managementFinder.reason).toMatch(/management/i);
      const highGrowth = body.finderLists.find((f) => f.id === "high-growth")!;
      expect(highGrowth.status).toBe("partial");
      expect(highGrowth.reason).toMatch(/Bounded to 2 active equities/);
      expect(highGrowth.symbols).toEqual(["NABIL"]);
      const turnaround = body.finderLists.find((f) => f.id === "turnaround")!;
      expect(turnaround.status).toBe("partial");
      expect(turnaround.reason).toMatch(/Bounded to 2 active equities/);
      const cashFlowRanking = body.rankings.find((r) => r.id === "best-cash-flow")!;
      expect(cashFlowRanking).toMatchObject({ status: "unavailable", symbols: [], count: 0 });
      expect(cashFlowRanking.reason).toMatch(/No cash-flow statement/i);

      const symbols = body.companies.map((c) => c.symbol);
      expect(symbols).not.toContain("NGF");
      expect(symbols).not.toContain("OLD");
      expect(symbols.sort()).toEqual(["ADBL", "AHL", "EDGE", "NABIL"]);
      const scored = body.companies.filter((c) => c.fundamentalScore !== null);
      expect(scored.length).toBe(3);
      for (let index = 1; index < scored.length; index += 1) {
        expect(scored[index - 1]!.fundamentalScore!).toBeGreaterThanOrEqual(
          scored[index]!.fundamentalScore!,
        );
      }
      expect(body.companies[body.companies.length - 1]!.symbol).toBe("EDGE");
      expect(body.companies[body.companies.length - 1]!.rating).toBe("Unrated");
      expect(body.companies.find((c) => c.symbol === "NABIL")!.growth).toMatchObject({
        available: true,
        epsGrowthPct: 60,
      });
      expect(body.companies.find((c) => c.symbol === "NABIL")!.valuation.label).toBe(
        "Undervalued",
      );
      expect(body.companies.find((c) => c.symbol === "EDGE")!.coverage).toBe(0);
      expect(body.companies.find((c) => c.symbol === "EDGE")!.valuation.label).toBe("Unknown");
      expect(body.companies.find((c) => c.symbol === "EDGE")!.valuation.fairValueLow).toBeNull();

      const commercial = body.sectors.find((s) => s.name === "Commercial Bank")!;
      expect(commercial).toEqual({
        name: "Commercial Bank",
        count: 2,
        medianPe: 16,
        medianPb: 2.25,
        medianRoe: 11,
        medianEps: 30,
      });
      expect(body.sectors.find((s) => s.name === "Hydropower")?.count).toBe(1);
      expect(body.sectors.find((s) => s.name === "Unclassified")?.count).toBe(1);
      expect(body.unavailable.map((item) => item.feature)).toEqual(
        expect.arrayContaining([
          "cash-flow-statement",
          "management-governance",
          "forward-estimates",
          "economic-calendar",
        ]),
      );
      expect(JSON.stringify(body)).not.toMatch(/\bpredicts?\b|guaranteed|sure shot/i);

      // Second request is served from the provider + data-version cache.
      const second = (await (
        await fetch(`${fixture.base}/api/intelligence/fundamentals`)
      ).json()) as { generatedAt: string };
      expect(second.generatedAt).toBe(body.generatedAt);

      // Namespace parameter isolates the universe and returns an honest empty set.
      const other = (await (
        await fetch(`${fixture.base}/api/intelligence/fundamentals?provider=other`)
      ).json()) as {
        providerId: string;
        universe: { activeEquities: number };
        companies: unknown[];
        finderLists: Array<{ status: string; reason: string | null; symbols: string[] }>;
      };
      expect(other.providerId).toBe("other");
      expect(other.universe.activeEquities).toBe(0);
      expect(other.companies).toEqual([]);
      for (const list of other.finderLists) {
        expect(list.status).toBe("unavailable");
        expect(list.symbols).toEqual([]);
        expect(list.reason).toBeTruthy();
      }
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("serves bank, hydro and no-statement fundamental details with peers, history and statement metrics", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=NABIL`,
      );
      expect(response.status).toBe(200);
      const nabil = (await response.json()) as Record<string, unknown> & {
        symbol: string;
        fundamentalScore: number | null;
        rating: string;
        price: number | null;
        growth: { available: boolean; epsGrowthPct: number | null; basis: string };
        dividend: { percent: number | null; yieldPct: number | null };
        bonus: { percent: number | null; capacity: string; basis: string };
        fairValue: { low: number; high: number; basis: string; note: string } | null;
        peers: Array<{ symbol: string; name: string; pe: number | null; pb: number | null; fundamentalScore: number | null }>;
        redFlags: Array<{ id: string; tone: string; detail: string }>;
        dividendHistory: Array<{ period: string; percent: number }>;
        bonusHistory: Array<{ period: string; percent: number }>;
        history: Array<{ period: string; asOf: string | null; quarter: number | null; eps: number | null; netProfit: number | null }>;
        statementMetrics: Array<{ key: string; label: string; value: number; unit: string; period: string; source: string }>;
        modules: Array<{ id: string; status: string; score: number | null; summary: string; inputs: string[]; unavailableReason: string | null; metrics: unknown[] }>;
        unavailable: Array<{ feature: string; reason: string }>;
      };
      expect(nabil.symbol).toBe("NABIL");
      expect(nabil.price).toBe(500);
      expect(nabil.fundamentalScore).toBe(81);
      expect(nabil.rating).toBe("Very Strong");
      expect(nabil.growth).toMatchObject({ available: true, epsGrowthPct: 60 });
      expect(nabil.growth.basis).toMatch(/FY082-083 → FY083-084/);
      expect(nabil.dividend).toEqual({ percent: 10, yieldPct: 2 });
      expect(nabil.bonus.capacity).toBe("Medium");
      expect(nabil.bonus.basis).toMatch(/not a forecast/i);
      expect(nabil.fairValue).toMatchObject({
        low: 562.5,
        high: 640,
        basis: "Sector median P/E × EPS and median P/B × BVPS; indicative, not a target",
      });
      expect(nabil.fairValue?.note).toMatch(/not a target or forecast/i);
      expect(nabil.peers.map((peer) => peer.symbol)).toEqual(["ADBL"]);
      expect(nabil.peers[0]).toMatchObject({ name: "Agricultural Development Bank Limited", pe: 20, pb: 3 });
      expect(nabil.dividendHistory).toEqual([{ period: "FY082-083", percent: 10 }]);
      expect(nabil.bonusHistory).toEqual([{ period: "FY082-083", percent: 5 }]);
      expect(nabil.history.map((row) => row.period)).toEqual([
        "1st Quarter 2083/2084",
        "FY083-084",
        "FY082-083",
      ]);
      expect(nabil.history[0]).toMatchObject({ quarter: 1, eps: 5, netProfit: 1200 });
      expect(nabil.history[1]).toMatchObject({ period: "FY083-084", eps: 40, netProfit: null });
      expect(nabil.history[2]).toMatchObject({ period: "FY082-083", eps: 25, netProfit: null });
      expect(nabil.statementMetrics.find((m) => m.key === "bs.total_assets")).toMatchObject({
        label: "Total Assets",
        value: 100_000,
        unit: "currency",
        period: "1st Quarter 2083/2084",
        source: "sharesansar",
      });
      expect(nabil.statementMetrics.every((m) => /Quarter/i.test(m.period))).toBe(true);
      expect(nabil.redFlags.every((flag) => flag.tone === "warn" || flag.tone === "bad")).toBe(true);
      expect(nabil.modules.map((m) => m.id)).toEqual([
        "statement-analyzer",
        "profitability",
        "growth",
        "balance-sheet",
        "cash-flow",
        "dividend-bonus",
        "valuation",
        "sector-wise",
        "management-governance",
        "moat",
        "red-flags",
        "peer-comparison",
        "ranking-scoring",
        "growth-outlook",
        "stock-finder",
      ]);
      expect(nabil.modules.find((m) => m.id === "cash-flow")).toMatchObject({
        status: "unavailable",
        score: null,
      });
      expect(
        nabil.modules.find((m) => m.id === "management-governance")?.unavailableReason,
      ).toMatch(/management/i);
      expect(nabil.modules.find((m) => m.id === "growth")?.status).toBe("computed");
      expect(nabil.modules.find((m) => m.id === "moat")?.summary).toMatch(/derived MOAT proxy/i);
      expect(nabil.unavailable.map((item) => item.feature)).toEqual(
        expect.arrayContaining(["cash-flow-statement", "management-governance"]),
      );
      expect(JSON.stringify(nabil)).not.toMatch(/\bpredicts?\b|guaranteed|sure shot/i);

      const hydroResponse = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=ahl`,
      );
      expect(hydroResponse.status).toBe(200);
      const ahl = (await hydroResponse.json()) as {
        symbol: string;
        price: number | null;
        rating: string;
        valuation: { roe: number | null; label: string; fairValueLow: number | null };
        bonus: { capacity: string; basis: string };
        growth: { available: boolean };
        peers: unknown[];
        fairValue: { low: number; high: number; basis: string } | null;
        redFlags: Array<{ id: string; tone: string }>;
        statementMetrics: Array<{ key: string; period: string }>;
        modules: Array<{ id: string; status: string; summary: string; unavailableReason: string | null }>;
      };
      expect(ahl.symbol).toBe("AHL");
      expect(ahl.price).toBe(600); // no quote stored; derived from the last stored EOD candle close
      expect(ahl.rating).toBe("Average");
      expect(ahl.valuation.roe).toBeNull();
      expect(ahl.valuation.label).toBe("Fair");
      expect(ahl.fairValue).toMatchObject({ low: 160, high: 600 });
      expect(ahl.bonus.capacity).toBe("None");
      expect(ahl.bonus.basis).toMatch(/not a forecast/i);
      expect(ahl.growth.available).toBe(false);
      expect(ahl.peers).toEqual([]);
      expect(ahl.statementMetrics.map((m) => m.key)).toEqual(
        expect.arrayContaining(["bs.paid_up_capital", "bs.reserve_surplus", "pl.net_profit"]),
      );
      expect(ahl.statementMetrics.every((m) => /Quarter/i.test(m.period))).toBe(true);
      expect(ahl.redFlags.some((flag) => flag.id === "low-current-ratio")).toBe(true);
      expect(ahl.modules.find((m) => m.id === "statement-analyzer")?.summary).toMatch(/hydropower/i);

      const edgeResponse = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=EDGE`,
      );
      expect(edgeResponse.status).toBe(200);
      const edge = (await edgeResponse.json()) as {
        symbol: string;
        fundamentalScore: number | null;
        rating: string;
        coverage: number;
        price: number | null;
        growth: { available: boolean; basis: string };
        bonus: { capacity: string };
        valuation: { label: string; pe: number | null };
        fairValue: unknown;
        peers: unknown[];
        redFlags: unknown[];
        dividendHistory: unknown[];
        bonusHistory: unknown[];
        history: unknown[];
        statementMetrics: unknown[];
        modules: Array<{ id: string; status: string; unavailableReason: string | null }>;
        unavailable: Array<{ feature: string; reason: string }>;
      };
      expect(edge).toMatchObject({
        symbol: "EDGE",
        fundamentalScore: null,
        rating: "Unrated",
        coverage: 0,
        price: 100,
        bonus: { capacity: "Unknown" },
        valuation: { label: "Unknown", pe: null },
        fairValue: null,
        peers: [],
        redFlags: [],
        dividendHistory: [],
        bonusHistory: [],
        history: [],
        statementMetrics: [],
      });
      expect(edge.growth.available).toBe(false);
      expect(edge.growth.basis).toMatch(/unavailable, not zero/i);
      expect(edge.modules.find((m) => m.id === "statement-analyzer")).toMatchObject({
        status: "unavailable",
      });
      expect(edge.modules.find((m) => m.id === "cash-flow")?.unavailableReason).toMatch(
        /cash-flow statement/i,
      );
      expect(edge.unavailable.map((item) => item.feature)).toEqual(
        expect.arrayContaining([
          "quarterly-statement",
          "fy-pair-growth",
          "fair-value-band",
          "stored-fundamentals",
        ]),
      );

      // 404 for unknown and non-active-equity symbols; 400 for a missing symbol.
      const unknown = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=NOPE`,
      );
      expect(unknown.status).toBe(404);
      const fund = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=NGF`,
      );
      expect(fund.status).toBe(404);
      const delisted = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=OLD`,
      );
      expect(delisted.status).toBe(404);
      const missing = await fetch(`${fixture.base}/api/intelligence/fundamental`);
      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: "symbol is required" });
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("keeps the endpoints honest on an empty store", async () => {
    const fixture = await createFixture(false);
    try {
      const overviewResponse = await fetch(
        `${fixture.base}/api/intelligence/fundamentals`,
      );
      expect(overviewResponse.status).toBe(200);
      const overview = (await overviewResponse.json()) as {
        providerId: string;
        universe: Record<string, number>;
        companies: unknown[];
        sectors: unknown[];
        modules: Array<{ id: string; status: string }>;
        finderLists: Array<{ status: string; reason: string | null; symbols: string[]; count: number }>;
        rankings: Array<{ status: string; reason: string | null; symbols: string[]; count: number }>;
      };
      expect(overview.providerId).toBe("free-source");
      expect(overview.universe).toEqual({
        activeEquities: 0,
        ratioCoverage: 0,
        statementCoverage: 0,
        fyPairCoverage: 0,
        excluded: 0,
      });
      expect(overview.companies).toEqual([]);
      expect(overview.sectors).toEqual([]);
      expect(overview.modules).toHaveLength(15);
      expect(overview.finderLists).toHaveLength(15);
      expect(overview.rankings).toHaveLength(10);
      for (const list of [...overview.finderLists, ...overview.rankings]) {
        expect(list.status).toBe("unavailable");
        expect(list.symbols).toEqual([]);
        expect(list.count).toBe(0);
        expect(list.reason).toBeTruthy();
      }
      const detail = await fetch(
        `${fixture.base}/api/intelligence/fundamental?symbol=NABIL`,
      );
      expect(detail.status).toBe(404);
      const missing = await rawRequest(
        (fixture.handle.server.address() as AddressInfo).port,
        "/api/intelligence/fundamental",
      );
      expect(missing).toBe(400);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);
});
