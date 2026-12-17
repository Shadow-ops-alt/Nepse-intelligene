import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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
    "floorsheet",
    "news",
  ],
  configRequired: [],
};

const BASE_TS = Date.parse("2026-01-01T00:00:00Z");
const SESSIONS = 160;

function dayString(offset: number): string {
  return new Date(BASE_TS + offset * 86_400_000).toISOString().slice(0, 10);
}

function envelope<T>(data: T): DataEnvelope<T> {
  return { data, meta: createMeta({ descriptor }) };
}

function risingSeries(
  symbol: string,
  options: {
    start: number;
    step: number;
    volume: number;
    lastSpike?: boolean;
    amp?: number;
  },
): Candle[] {
  const amp = options.amp ?? 3;
  return Array.from({ length: SESSIONS }, (_, index) => {
    const base =
      options.start +
      options.step * index +
      Math.sin(index / 4) * amp;
    const close = Math.round(base * 100) / 100;
    const high = Math.round((close + 4) * 100) / 100;
    const low = Math.round((close - 4) * 100) / 100;
    const open = Math.round((close - 1) * 100) / 100;
    const last = index === SESSIONS - 1;
    if (last && options.lastSpike) {
      const spikeClose = Math.round((close + 8) * 100) / 100;
      return {
        symbol,
        timeframe: "1day" as const,
        timestamp: `${dayString(index)}T09:15:00.000Z`,
        open: Math.round((spikeClose - 12) * 100) / 100,
        high: Math.round((spikeClose + 1) * 100) / 100,
        low: Math.round((spikeClose - 20) * 100) / 100,
        close: spikeClose,
        volume: options.volume * 3,
        turnover: spikeClose * options.volume * 3,
        adjusted: false,
      };
    }
    return {
      symbol,
      timeframe: "1day" as const,
      timestamp: `${dayString(index)}T09:15:00.000Z`,
      open,
      high,
      low,
      close,
      volume: options.volume,
      turnover: close * options.volume,
      adjusted: false,
    };
  });
}

function indexSeries(): Candle[] {
  return Array.from({ length: 90 }, (_, index) => {
    const close = 2500 + index * 2.3 + Math.sin(index / 5) * 4;
    return {
      symbol: "NEPSE",
      timeframe: "1day" as const,
      timestamp: `${dayString(index + 60)}T09:15:00.000Z`,
      open: close - 2,
      high: close + 5,
      low: close - 5,
      close: Math.round(close * 100) / 100,
      volume: 0,
      adjusted: false,
    };
  });
}

afterEach(() => {
  while (directories.length > 0) {
    try {
      rmSync(directories.pop()!, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    } catch {
      // Windows can still hold the SQLite file briefly after a failed test;
      // the OS temp cleaner removes the fixture later. Do not mask the test
      // result with a cleanup error.
    }
  }
});

async function createFixture() {
  const directory = mkdtempSync(join(tmpdir(), "stock-api-intelligence-"));
  directories.push(directory);
  const dbPath = join(directory, "personal.db");
  const dataDir = join(directory, "data");
  mkdirSync(dataDir, { recursive: true });
  const store = new PersonalStore(dbPath);

  const companies: Company[] = [
    {
      id: "131",
      symbol: "NABIL",
      name: "Nabil Bank Limited",
      sector: "Commercial Banks",
      instrumentType: "Equity",
      status: "active",
    },
    {
      id: "132",
      symbol: "NGF",
      name: "Nabil Growth Fund",
      sector: "Mutual Fund",
      instrumentType: "Equity",
      status: "active",
    },
  ];
  store.upsertCompanies(envelope(companies));
  store.upsertCandles(
    envelope(risingSeries("NABIL", { start: 400, step: 1.2, volume: 100_000, lastSpike: true })),
    "equity",
  );
  store.upsertCandles(
    envelope(risingSeries("NGF", { start: 90, step: 0.1, volume: 60_000 })),
    "equity",
  );
  store.upsertCandles(envelope(indexSeries()), "index");
  store.upsertSnapshot(
    "indices",
    "all",
    envelope([{ symbol: "NEPSE", name: "NEPSE Index", isSector: false }]),
  );
  store.upsertSnapshot(
    "fundamentals",
    "NABIL",
    envelope({
      symbol: "NABIL",
      asOf: "2026-06-08T00:00:00.000Z",
      period: "FY083-084",
      metrics: {
        eps: { metric: "eps", value: 33.89, unit: "currency", currency: "NPR" },
        peRatio: { metric: "peRatio", value: 14.5, unit: "ratio" },
        pbv: { metric: "pbv", value: 1.8, unit: "ratio" },
        "statement.roe": { metric: "statement.roe", value: 16, unit: "percent" },
        "statement.roa": { metric: "statement.roa", value: 2.5, unit: "percent" },
        dividendPercent: { metric: "dividendPercent", value: 10, unit: "percent" },
      },
    }),
  );
  store.upsertSnapshot(
    "fundamentalsHistory",
    "NABIL",
    envelope([
      {
        symbol: "NABIL",
        asOf: "2026-02-01T00:00:00.000Z",
        period: "FY082-083",
        metrics: {
          eps: { metric: "eps", value: 25, unit: "currency" },
          peRatio: { metric: "peRatio", value: 18, unit: "ratio" },
          pbv: { metric: "pbv", value: 2.2, unit: "ratio" },
          "statement.roe": { metric: "statement.roe", value: 12, unit: "percent" },
          "statement.roa": { metric: "statement.roa", value: 1.8, unit: "percent" },
        },
      },
    ]),
  );
  store.upsertSnapshot(
    "corporateActions",
    "NABIL",
    envelope([
      {
        symbol: "NABIL",
        type: "cashDividend",
        ratio: "10.8%",
        value: 10.8,
        currency: "NPR",
        exDate: "2026-06-20",
      },
      {
        symbol: "NABIL",
        type: "bonusShare",
        ratio: "5%",
        value: 5,
        exDate: "2026-07-01",
      },
    ]),
  );
  store.addCorporateLedgerEntry({
    symbol: "NABIL",
    kind: "dividend",
    exDate: "2026-06-25",
    amount: 12,
    notes: "Test ledger dividend",
  });
  store.upsertSnapshot(
    "floorsheet",
    dayString(SESSIONS - 1),
    envelope([
      {
        contractId: "2026060900001",
        businessDate: dayString(SESSIONS - 1),
        symbol: "NABIL",
        buyerBroker: "58",
        sellerBroker: "40",
        quantity: 1650,
        rate: 606.06,
        amount: 1_000_000,
      },
      {
        contractId: "2026060900002",
        businessDate: dayString(SESSIONS - 1),
        symbol: "NABIL",
        buyerBroker: "58",
        sellerBroker: "40",
        quantity: 20,
        rate: 500,
        amount: 10_000,
      },
      {
        contractId: "2026060900003",
        businessDate: dayString(SESSIONS - 1),
        symbol: "NABIL",
        buyerBroker: "58",
        sellerBroker: "40",
        quantity: 20,
        rate: 500,
        amount: 10_000,
      },
    ]),
  );
  store.upsertSnapshot(
    "news",
    "latest",
    envelope([
      {
        id: "news-1",
        title: "Nabil Bank reports higher profit",
        url: "https://example.com/news/1",
        publishedAt: "2026-06-08T10:00:00.000Z",
        source: "sharesansar",
        symbols: ["NABIL"],
      },
    ]),
  );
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
  await new Promise<void>((resolve) =>
    handle.server.listen(0, "127.0.0.1", resolve),
  );
  const { port } = handle.server.address() as AddressInfo;
  return { handle, base: `http://127.0.0.1:${port}` };
}

async function closeFixture(handle: Awaited<ReturnType<typeof createFixture>>["handle"]) {
  handle.server.closeAllConnections?.();
  await new Promise<void>((resolve) => handle.server.close(() => resolve()));
}

describe("intelligence API", () => {
  it("serves a cached overview with honest derived fields and watchlists", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(`${fixture.base}/api/intelligence`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown> & {
        providerId: string;
        generatedAt: string;
        latestSession: string | null;
        basis: {
          price: string;
          orderFlow: string;
          fundamentals: string;
          floorsheet: string;
          liveDepth: "unavailable";
        };
        counts: {
          scanned: number;
          strong: number;
          watch: number;
          risk: number;
          avoid: number;
        };
        market: {
          index: { symbol: string; value: number | null; changePercent: number | null };
          breadth: {
            advancing: number;
            declining: number;
            unchanged: number;
            ratio: number | null;
          };
          buyPressure: number | null;
          sellPressure: number | null;
          orderImbalance: number | null;
          smartMoney: string;
          psychology: { state: string; score: number | null; label: string };
          earlyWarning: unknown[];
          sectorRotation: Array<{
            name: string;
            count: number;
            avgChange: number | null;
            strength: number;
            quadrant: string;
          }>;
          signals: Array<{ tone: string; label: string; value: string }>;
          priceVolume: { scenario: string; label: string; conclusion: string } | null;
        };
        topStocks: Array<{
          symbol: string;
          score: number;
          status: string;
          verdict: string;
          side: string;
          horizon: string;
          fundamentalScore: number | null;
          riskScore: number | null;
          reasons: string[];
        }>;
        watchlists: Array<{ id: string; title: string; description: string; symbols: string[] }>;
        alerts: Array<{
          id: string;
          category: string;
          type: string;
          symbol: string | null;
          title: string;
          detail: string;
          date: string | null;
          tone: string;
        }>;
        learning: {
          strategies: Array<{
            id: string;
            label: string;
            sample: number;
            winRate: number | null;
            avgReturn: number | null;
            note: string;
          }>;
          notes: string[];
        };
        unavailable: Array<{ feature: string; reason: string }>;
      };

      expect(body.providerId).toBe("free-source");
      expect(body.latestSession).toBe(dayString(SESSIONS - 1));
      expect(body.basis.price).toMatch(/stored EOD candles/i);
      expect(body.basis.orderFlow).toMatch(/EOD pressure proxy/i);
      expect(body.basis.orderFlow).toMatch(/no live order book/i);
      expect(body.basis.liveDepth).toBe("unavailable");

      expect(body.counts.scanned).toBe(2);
      expect(
        body.counts.strong +
          body.counts.watch +
          body.counts.risk +
          body.counts.avoid,
      ).toBe(body.counts.scanned);
      expect(body.topStocks).toHaveLength(2);
      expect(body.topStocks.length).toBeLessThanOrEqual(25);
      for (let index = 1; index < body.topStocks.length; index += 1) {
        expect(body.topStocks[index - 1]!.score).toBeGreaterThanOrEqual(
          body.topStocks[index]!.score,
        );
      }
      const nabil = body.topStocks.find((stock) => stock.symbol === "NABIL")!;
      const ngf = body.topStocks.find((stock) => stock.symbol === "NGF")!;
      expect(nabil).toBeDefined();
      expect(ngf).toBeDefined();
      expect(nabil.horizon).toBe("3–10 day swing");
      expect(["Strong", "Watch", "Risk", "Avoid"]).toContain(nabil.status);
      expect([
        "BUY WATCH",
        "ACCUMULATION WATCH",
        "NEUTRAL",
        "DISTRIBUTION WATCH",
        "SELL WATCH",
        "AVOID",
      ]).toContain(nabil.verdict);
      if (nabil.side === "buy") {
        expect(["BUY WATCH", "ACCUMULATION WATCH"]).toContain(nabil.verdict);
      } else if (nabil.side === "sell") {
        expect(["SELL WATCH", "DISTRIBUTION WATCH"]).toContain(nabil.verdict);
      } else {
        expect(["NEUTRAL", "AVOID"]).toContain(nabil.verdict);
      }
      expect(nabil.fundamentalScore).not.toBeNull();
      expect(ngf.fundamentalScore).toBeNull();
      expect(nabil.reasons.length).toBeGreaterThan(0);
      expect(nabil.reasons.some((reason) => /weighted sum/i.test(reason))).toBe(true);

      expect(body.market.index.symbol).toBe("NEPSE");
      expect(body.market.index.value).not.toBeNull();
      expect(body.market.index.changePercent).not.toBeNull();
      expect(body.market.breadth.advancing + body.market.breadth.declining).toBeGreaterThan(0);
      expect(body.market.buyPressure).not.toBeNull();
      expect(body.market.sellPressure).not.toBeNull();
      expect(body.market.orderImbalance).toBeCloseTo(
        (body.market.buyPressure ?? 0) - (body.market.sellPressure ?? 0),
        2,
      );
      expect(["Active", "Mixed", "Quiet", "Unknown"]).toContain(body.market.smartMoney);
      expect(["Fear", "Greed", "Neutral", "Panic", "Euphoria", "Unknown"]).toContain(
        body.market.psychology.state,
      );
      expect(body.market.psychology.state).not.toBe("Unknown");
      expect(typeof body.market.psychology.label).toBe("string");
      expect(Array.isArray(body.market.earlyWarning)).toBe(true);
      const sectorNames = body.market.sectorRotation.map((sector) => sector.name);
      expect(sectorNames).toEqual(expect.arrayContaining(["Commercial Banks", "Mutual Fund"]));
      for (const sector of body.market.sectorRotation) {
        expect(["leading", "improving", "weakening", "lagging", "unknown"]).toContain(
          sector.quadrant,
        );
        expect(sector.strength).toBeGreaterThanOrEqual(0);
        expect(sector.strength).toBeLessThanOrEqual(100);
      }
      expect(body.market.signals.length).toBeGreaterThan(0);
      if (body.market.priceVolume) {
        expect(["up-up", "up-down", "down-up", "down-down", "flat"]).toContain(
          body.market.priceVolume.scenario,
        );
      }

      const watchlistIds = body.watchlists.map((list) => list.id);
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
        "sector-mutual-fund",
      ]) {
        expect(watchlistIds).toContain(id);
      }
      for (const list of body.watchlists) {
        expect(new Set(list.symbols).size).toBe(list.symbols.length);
        expect(list.description.length).toBeGreaterThan(0);
      }
      expect(
        body.watchlists.find((list) => list.id === "dividend")?.symbols,
      ).toContain("NABIL");
      expect(
        body.watchlists.find((list) => list.id === "bonus")?.symbols,
      ).toContain("NABIL");
      expect(
        body.watchlists.find((list) => list.id === "fundamental")?.symbols,
      ).toContain("NABIL");

      for (const alert of body.alerts) {
        expect(alert.title.length).toBeGreaterThan(0);
        expect(alert.detail.length).toBeGreaterThan(0);
        expect(["good", "warn", "bad", "info"]).toContain(alert.tone);
        expect([
          "signal",
          "trade",
          "corporate",
          "fundamental",
          "risk",
          "psychology",
          "order-flow",
        ]).toContain(alert.category);
        expect(alert.date === null || /^\d{4}-\d{2}-\d{2}$/.test(alert.date)).toBe(true);
      }
      expect(
        body.alerts.some(
          (alert) =>
            alert.category === "corporate" &&
            alert.symbol === "NABIL" &&
            alert.date === "2026-06-20",
        ),
      ).toBe(true);
      expect(
        body.alerts.some(
          (alert) =>
            alert.category === "fundamental" &&
            alert.symbol === "NABIL" &&
            alert.date === "2026-06-08",
        ),
      ).toBe(true);
      const flowAlert = body.alerts.find(
        (alert) =>
          alert.category === "order-flow" &&
          alert.symbol === "NABIL" &&
          alert.type === "buy-pressure-proxy",
      );
      expect(flowAlert).toBeDefined();
      expect(flowAlert!.detail).toMatch(/not live order flow/i);
      expect(
        body.alerts.some(
          (alert) =>
            alert.category === "order-flow" &&
            alert.symbol === "NABIL" &&
            alert.type === "large-trade",
        ),
      ).toBe(true);

      expect(body.learning.strategies).toHaveLength(5);
      for (const strategy of body.learning.strategies) {
        if (strategy.sample < 8) {
          expect(strategy.winRate).toBeNull();
          expect(strategy.avgReturn).toBeNull();
          expect(strategy.note).toMatch(/insufficient sample/i);
        } else {
          expect(typeof strategy.winRate).toBe("number");
          expect(typeof strategy.avgReturn).toBe("number");
        }
      }
      expect(body.learning.notes.join(" ")).toMatch(/below 8/i);

      const featureText = body.unavailable.map((item) => item.feature).join(" | ");
      expect(featureText).toMatch(/order book/i);
      expect(featureText).toMatch(/bid\/ask/i);
      expect(featureText).toMatch(/cancel/i);
      expect(featureText).toMatch(/broker order flow/i);
      expect(featureText).toMatch(/promoter/i);
      expect(featureText).toMatch(/delivery/i);
      expect(featureText).toMatch(/sentiment/i);

      // No banned claims anywhere in the payload.
      const text = JSON.stringify(body);
      expect(text).not.toMatch(/\bpredicts?\b|guaranteed|sure shot|AI prediction/i);

      // Cached by provider + data version.
      const second = (await (
        await fetch(`${fixture.base}/api/intelligence`)
      ).json()) as { generatedAt: string };
      expect(second.generatedAt).toBe(body.generatedAt);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("serves one-symbol detail with floorsheet, fundamentals, risk and 404 for unknown", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(
        `${fixture.base}/api/intelligence/stock?symbol=NABIL`,
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown> & {
        symbol: string;
        horizon: string;
        holdingPeriod: string;
        score: number;
        status: string;
        verdict: string;
        side: string;
        targets: number[];
        buyPressure: number | null;
        sellPressure: number | null;
        orderImbalance: number | null;
        volumeVsAverage: number | null;
        largeTrade: string;
        fundamental: {
          score: number | null;
          rating: string;
          pe: number | null;
          pb: number | null;
          roe: number | null;
          roa: number | null;
          eps: number | null;
          latestPeriod: string | null;
          notes: string[];
        };
        risk: {
          score: number | null;
          level: string;
          categories: Array<{
            key: string;
            label: string;
            level: string;
            score: number | null;
            note: string;
          }>;
        };
        checklist: Array<{
          key: string;
          label: string;
          result: string;
          note: string;
        }>;
        conclusion: string[];
        invalidation: string | null;
        valuation: { label: string; note: string };
        priceVolume: { scenario: string; label: string; conclusion: string } | null;
        sectorCompare: {
          sector: string;
          sectorAvgChange: number | null;
          stockChange: number | null;
          rankInSector: number | null;
          sectorCount: number;
          relStrength: number | null;
        };
        targetsBasis: string[];
        alerts: Array<{ category: string; type: string; symbol: string | null; date: string | null }>;
        unavailable: Array<{ feature: string; reason: string }>;
      };

      expect(body.symbol).toBe("NABIL");
      expect(body.horizon).toBe("3–10 day swing");
      expect(body.holdingPeriod).toBe("3–10 days");
      expect(body.score).toBeGreaterThanOrEqual(0);
      expect(body.score).toBeLessThanOrEqual(100);
      expect(["Strong", "Watch", "Risk", "Avoid"]).toContain(body.status);
      if (body.side === "buy") {
        expect(["BUY WATCH", "ACCUMULATION WATCH"]).toContain(body.verdict);
      } else if (body.side === "sell") {
        expect(["SELL WATCH", "DISTRIBUTION WATCH"]).toContain(body.verdict);
      } else {
        expect(["NEUTRAL", "AVOID"]).toContain(body.verdict);
      }
      expect(body.targets.length).toBeLessThanOrEqual(3);
      expect(body.buyPressure).not.toBeNull();
      expect(body.sellPressure).not.toBeNull();
      expect(body.orderImbalance).toBeCloseTo(
        (body.buyPressure ?? 0) - (body.sellPressure ?? 0),
        2,
      );
      expect(body.volumeVsAverage).not.toBeNull();
      expect(body.largeTrade).toBe("High");
      expect(body.fundamental).toMatchObject({
        score: expect.any(Number),
        rating: expect.any(String),
        pe: 14.5,
        pb: 1.8,
        roe: 16,
        roa: 2.5,
        eps: 33.89,
        latestPeriod: "FY083-084",
      });
      expect(body.fundamental.notes.length).toBeGreaterThan(0);
      expect(body.valuation.label).toBe("Cheap");
      expect(body.risk.categories).toHaveLength(10);
      const promoter = body.risk.categories.find(
        (category) => category.key === "promoter-insider",
      );
      expect(promoter).toMatchObject({ level: "Unknown", score: null });
      expect(promoter!.note.length).toBeGreaterThan(0);
      expect(body.risk.score).not.toBeNull();
      expect(["Low", "Medium", "High"]).toContain(body.risk.level);

      expect(body.checklist).toHaveLength(12);
      expect(body.checklist.map((item) => item.key)).toEqual([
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
      expect(
        body.checklist.find((item) => item.key === "no-fundamental-problem")
          ?.result,
      ).toBe("yes");
      expect(
        body.checklist.find((item) => item.key === "no-negative-news")?.result,
      ).toBe("yes");

      expect(body.conclusion.length).toBeGreaterThan(0);
      expect(body.conclusion.join(" ")).toMatch(/EOD pressure proxy/i);
      expect(body.conclusion.join(" ")).toMatch(/not live order flow/i);
      expect(body.conclusion.join(" ")).toMatch(/floorsheet/i);
      expect(body.invalidation === null || /invalidated/i.test(body.invalidation)).toBe(
        true,
      );
      expect(body.sectorCompare.sector).toBe("Commercial Banks");
      expect(body.sectorCompare.sectorCount).toBe(1);
      expect(body.sectorCompare.rankInSector).toBe(1);
      expect(Array.isArray(body.targetsBasis)).toBe(true);
      if (body.priceVolume) {
        expect(["up-up", "up-down", "down-up", "down-down", "flat"]).toContain(
          body.priceVolume.scenario,
        );
      }
      expect(
        body.alerts.some(
          (alert) =>
            alert.category === "corporate" && alert.symbol === "NABIL",
        ),
      ).toBe(true);
      expect(
        body.alerts.some(
          (alert) =>
            alert.category === "order-flow" && alert.type === "large-trade",
        ),
      ).toBe(true);
      expect(
        body.unavailable.some((item) => /order book/i.test(item.feature)),
      ).toBe(true);
      expect(JSON.stringify(body)).not.toMatch(
        /\bpredicts?\b|guaranteed|sure shot|AI prediction/i,
      );

      // A second symbol with no fundamentals/floorsheet/news must stay unknown.
      const ngfResponse = await fetch(
        `${fixture.base}/api/intelligence/stock?symbol=NGF`,
      );
      expect(ngfResponse.status).toBe(200);
      const ngf = (await ngfResponse.json()) as typeof body;
      expect(ngf.symbol).toBe("NGF");
      expect(ngf.fundamental.score).toBeNull();
      expect(ngf.fundamental.rating).toBe("Unknown");
      expect(ngf.fundamental.pe).toBeNull();
      expect(ngf.valuation.label).toBe("Unknown");
      expect(ngf.largeTrade).toBe("Unknown");
      for (const key of ["fundamental", "debt-financial", "promoter-insider", "news-regulatory", "valuation"]) {
        const category = ngf.risk.categories.find((item) => item.key === key);
        expect(category, key).toMatchObject({ level: "Unknown", score: null });
      }
      expect(
        ngf.checklist.find((item) => item.key === "no-fundamental-problem")
          ?.result,
      ).toBe("unknown");
      expect(
        ngf.checklist.find((item) => item.key === "no-negative-news")?.result,
      ).toBe("unknown");
      expect(ngf.conclusion.join(" ")).toMatch(/No stored fundamentals snapshot/i);
      expect(
        ngf.unavailable.some(
          (item) =>
            /Stored fundamentals snapshot/i.test(item.feature) &&
            /Unknown/i.test(item.reason),
        ),
      ).toBe(true);
      expect(
        ngf.unavailable.some((item) => /Floorsheet large-trade/i.test(item.feature)),
      ).toBe(true);

      const unknown = await fetch(
        `${fixture.base}/api/intelligence/stock?symbol=NOPE`,
      );
      expect(unknown.status).toBe(404);
      const missing = await fetch(`${fixture.base}/api/intelligence/stock`);
      expect(missing.status).toBe(400);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);
});