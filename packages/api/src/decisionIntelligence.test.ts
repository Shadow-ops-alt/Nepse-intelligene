import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  BOARD_MENU_IDS,
  BOARD_PREDICTION_IDS,
  CHART_STRATEGY_IDS,
  DECISION_ANALYSIS_KEYS,
  DECISION_STATE_IDS,
  DECISION_STATE_SORT_ORDER,
  REVERSAL_SIGNAL_IDS,
  SMART_MONEY_DETECTION_IDS,
  STRATEGY_PRIORITY_DEFS,
  STRATEGY_PRIORITY_DISCLAIMER,
  SUMMARY_CHAIN_KEYS,
  SWING_ENTRY_MODE_IDS,
  SWING_HORIZONS,
  type FundamentalOverviewResponse,
  type IntelligenceOverviewResponse,
  type IntelligenceStockDetail,
} from "@stock/analytics";
import {
  createMeta,
  type Candle,
  type Company,
  type DataEnvelope,
  type ProviderDescriptor,
} from "@stock/core";
import { PersonalStore } from "@stock/store";
import { createApiServer } from "./app";
import {
  createDecisionIntelligenceService,
  type DecisionBoardResponse,
  type DecisionDetailResponse,
} from "./decisionIntelligence";

const directories: string[] = [];
const BANNED = /predicts|guaranteed|sure shot/i;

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

const BASE_TS = Date.parse("2026-01-01T00:00:00Z");
const SESSIONS = 160;

function dayString(offset: number): string {
  return new Date(BASE_TS + offset * 86_400_000).toISOString().slice(0, 10);
}

function makeSeries(
  symbol: string,
  options: {
    start: number;
    step: number;
    volume: number;
    amp?: number;
    lastSpike?: boolean;
    bearish?: boolean;
  },
): Candle[] {
  const amp = options.amp ?? 3;
  return Array.from({ length: SESSIONS }, (_, index) => {
    const close = Math.round(
      (options.start + options.step * index + Math.sin(index / 4) * amp) * 100,
    ) / 100;
    if (index === SESSIONS - 1 && options.lastSpike) {
      const spikeClose = Math.round((close + 8) * 100) / 100;
      return candle(symbol, index, {
        open: Math.round((spikeClose - 12) * 100) / 100,
        high: Math.round((spikeClose + 1) * 100) / 100,
        low: Math.round((spikeClose - 20) * 100) / 100,
        close: spikeClose,
        volume: options.volume * 3,
      });
    }
    const open = options.bearish
      ? Math.round((close + 1) * 100) / 100
      : Math.round((close - 1) * 100) / 100;
    return candle(symbol, index, {
      open,
      high: Math.round((close + 4) * 100) / 100,
      low: Math.round((close - 4) * 100) / 100,
      close,
      volume: options.volume,
    });
  });
}

function candle(
  symbol: string,
  index: number,
  values: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  },
) {
  return {
    symbol,
    timeframe: "1day" as const,
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: values.open,
    high: values.high,
    low: values.low,
    close: values.close,
    volume: values.volume,
    turnover: values.close * values.volume,
    adjusted: false,
  };
}

function indexSeries() {
  return Array.from({ length: 90 }, (_, index) => {
    const close = 2500 + index * 2.3 + Math.sin(index / 5) * 4;
    return candle("NEPSE", index + 60, {
      open: close - 2,
      high: close + 5,
      low: close - 5,
      close: Math.round(close * 100) / 100,
      volume: 0,
    });
  });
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

function cleanDirectories(): void {
  while (directories.length > 0) {
    try {
      rmSync(directories.pop()!, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    } catch {
      // Windows can keep SQLite files briefly open; do not mask test results.
    }
  }
}

afterEach(cleanDirectories, 30_000);

async function createFixture() {
  const directory = mkdtempSync(join(tmpdir(), "stock-api-decision-"));
  directories.push(directory);
  const dbPath = join(directory, "personal.db");
  const dataDir = join(directory, "data");
  mkdirSync(dataDir, { recursive: true });
  const store = new PersonalStore(dbPath);

  store.upsertCompanies(
    envelope([
      makeCompany("1", "NABIL", "Nabil Bank Limited", "Commercial Bank"),
      makeCompany("2", "AHL", "Asian Hydropower Limited", "Hydropower"),
      makeCompany("3", "ADBL", "Agricultural Development Bank Limited", "Commercial Bank"),
      makeCompany("4", "NGF", "Nabil Growth Fund", "Mutual Fund", {
        instrumentType: "Mutual Fund",
      }),
      makeCompany("5", "OLD", "Old Delisted Limited", "Commercial Bank", {
        status: "delisted",
      }),
    ]),
  );
  // TINY is an active equity with only three stored sessions; included in the
  // board, honest absent/none detections on detail.
  store.upsertCompanies(
    envelope([
      makeCompany("6", "TINY", "Tiny History Limited", "Hydropower"),
    ]),
  );
  store.upsertCandles(
    envelope([
      ...makeSeries("NABIL", {
        start: 400,
        step: 1.2,
        volume: 100_000,
        lastSpike: true,
      }),
      ...makeSeries("AHL", {
        start: 520,
        step: -1.1,
        volume: 90_000,
        amp: 2,
        bearish: true,
      }),
    ]),
    "equity",
  );
  store.upsertCandles(
    envelope([
      candle("TINY", 0, { open: 100, high: 104, low: 98, close: 102, volume: 1000 }),
      candle("TINY", 1, { open: 102, high: 105, low: 99, close: 103, volume: 1200 }),
      candle("TINY", 2, { open: 103, high: 106, low: 100, close: 101, volume: 900 }),
    ]),
    "equity",
  );
  store.upsertCandles(envelope(indexSeries()), "index");

  const metric = (value: number, unit: string) => ({ value, unit });
  store.upsertSnapshot(
    "fundamentals",
    "NABIL",
    envelope({
      symbol: "NABIL",
      period: "FY083-084",
      asOf: "2026-06-01T00:00:00.000Z",
      reportedAt: "2026-06-01",
      metrics: {
        eps: metric(40, "currency"),
        peRatio: metric(12, "ratio"),
        bookValue: metric(250, "currency"),
        pbv: metric(1.5, "ratio"),
        marketPrice: metric(480, "currency"),
        sharesOutstanding: metric(1000, "shares"),
        dividendPercent: metric(10, "percent"),
        bonusPercent: metric(5, "percent"),
        "statement.roe": metric(16, "percent"),
        "statement.roa": metric(2.2, "percent"),
        "statement.npl": metric(1.4, "percent"),
      },
    }),
  );
  store.upsertSnapshot(
    "fundamentals",
    "AHL",
    envelope({
      symbol: "AHL",
      period: "FY083-084",
      asOf: "2026-06-01T00:00:00.000Z",
      reportedAt: "2026-06-01",
      metrics: {
        eps: metric(20, "currency"),
        peRatio: metric(22, "ratio"),
        bookValue: metric(80, "currency"),
        pbv: metric(2.6, "ratio"),
        marketPrice: metric(440, "currency"),
        sharesOutstanding: metric(1000, "shares"),
        bonusPercent: metric(8, "percent"),
        "statement.roe": metric(7, "percent"),
      },
    }),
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
  return { handle, base: `http://127.0.0.1:${port}`, dbPath };
}

async function closeFixture(handle: Awaited<ReturnType<typeof createFixture>>["handle"]) {
  handle.server.closeAllConnections?.();
  await new Promise<void>((resolve) => handle.server.close(() => resolve()));
}

function countStates(rows: DecisionBoardResponse["rows"]): Record<string, number> {
  const counts: Record<string, number> = {
    STRONG_BUY_SETUP: 0,
    SWING_SUITABLE: 0,
    WAIT: 0,
    HIGH_RISK: 0,
    AVOID: 0,
    NO_SETUP: 0,
  };
  for (const row of rows) counts[row.state] = (counts[row.state] ?? 0) + 1;
  return counts;
}

function countRisks(rows: DecisionBoardResponse["rows"]): Record<string, number> {
  const counts: Record<string, number> = {
    Low: 0,
    Medium: 0,
    High: 0,
    Unknown: 0,
  };
  for (const row of rows) counts[row.riskLevel] = (counts[row.riskLevel] ?? 0) + 1;
  return counts;
}

describe("decision intelligence API", () => {
  it("serves the Decision Board for active equities with exact state counts and groupings", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(`${fixture.base}/api/intelligence/board`);
      expect(response.status).toBe(200);
      const body = (await response.json()) as DecisionBoardResponse;

      expect(body.providerId).toBe("free-source");
      expect(body.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(body.latestSession === null || /^\d{4}-\d{2}-\d{2}$/.test(body.latestSession)).toBe(true);
      expect(body.basis.price).toMatch(/stored/i);
      expect(body.basis.orderFlow).toMatch(/no live order flow/i);
      expect(body.basis.fundamentals).toMatch(/missing fundamentals stay null/i);
      expect(body.basis.note).toMatch(/manual user action/i);

      // Active equities only: NABIL, AHL, ADBL, TINY; NGF (fund) and OLD
      // (delisted) are excluded.
      const symbols = body.rows.map((row) => row.symbol).sort();
      expect(symbols).toEqual(["ADBL", "AHL", "NABIL", "TINY"]);
      expect(body.scope).toEqual({ activeEquities: 4, scanned: 4, rows: 4 });
      expect(body.rows).toHaveLength(4);
      expect(body.rows.some((row) => row.symbol === "NGF")).toBe(false);
      expect(body.rows.some((row) => row.symbol === "OLD")).toBe(false);

      for (const row of body.rows) {
        expect(DECISION_STATE_IDS).toContain(row.state);
        expect(row.stateLabel.length).toBeGreaterThan(0);
        expect(["buy", "sell", "neutral"]).toContain(row.side);
        expect(["High", "Medium", "Low", "None"]).toContain(row.smartMoney);
        expect(["High", "Medium", "Low"]).toContain(row.breakout);
        expect(row.reasons.length).toBeLessThanOrEqual(3);
        expect(row.reasons.every((reason) => typeof reason === "string" && reason.length > 0)).toBe(true);
        const expectedRisk =
          row.riskScore === null
            ? "Unknown"
            : row.riskScore >= 70
              ? "High"
              : row.riskScore >= 40
                ? "Medium"
                : "Low";
        expect(row.riskLevel).toBe(expectedRisk);
      }

      // Row order: state priority, then score desc, then symbol asc.
      for (let index = 1; index < body.rows.length; index += 1) {
        const previous = body.rows[index - 1]!;
        const current = body.rows[index]!;
        const stateA = DECISION_STATE_SORT_ORDER.indexOf(previous.state);
        const stateB = DECISION_STATE_SORT_ORDER.indexOf(current.state);
        expect(stateA).toBeLessThanOrEqual(stateB);
        if (stateA === stateB) {
          expect(previous.score).toBeGreaterThanOrEqual(current.score);
          if (previous.score === current.score) {
            expect(previous.symbol.localeCompare(current.symbol)).toBeLessThanOrEqual(0);
          }
        }
      }

      const expectedStates = countStates(body.rows);
      expect(body.stateCounts).toEqual(expectedStates);
      expect(body.stateCounts).toEqual({
        STRONG_BUY_SETUP: expectedStates.STRONG_BUY_SETUP,
        SWING_SUITABLE: expectedStates.SWING_SUITABLE,
        WAIT: expectedStates.WAIT,
        HIGH_RISK: expectedStates.HIGH_RISK,
        AVOID: expectedStates.AVOID,
        NO_SETUP: expectedStates.NO_SETUP,
      });
      expect(Object.values(body.stateCounts).reduce((sum, value) => sum + value, 0)).toBe(body.rows.length);
      expect(body.riskCounts).toEqual(countRisks(body.rows));
      expect(Object.values(body.riskCounts).reduce((sum, value) => sum + value, 0)).toBe(body.rows.length);
      expect(body.noTradeCount).toBe(
        body.stateCounts.HIGH_RISK + body.stateCounts.AVOID + body.stateCounts.NO_SETUP,
      );

      expect(body.states.map((state) => state.id)).toEqual([...DECISION_STATE_IDS]);
      expect(body.states.every((state) => state.label.length > 0 && state.description.length > 0)).toBe(true);

      expect(body.menus.map((menu) => menu.id)).toEqual([...BOARD_MENU_IDS]);
      expect(body.menus).toHaveLength(12);
      for (const menu of body.menus) {
        expect(menu.count).toBe(menu.symbols.length);
        expect(menu.description.length).toBeGreaterThan(0);
        expect(menu.symbols.every((symbol) => symbols.includes(symbol))).toBe(true);
      }
      expect(body.predictions.map((item) => item.id)).toEqual([...BOARD_PREDICTION_IDS]);
      expect(body.predictions).toHaveLength(7);
      for (const prediction of body.predictions) {
        expect(prediction.count).toBe(prediction.symbols.length);
        expect(prediction.symbols.length).toBeLessThanOrEqual(10);
        expect(prediction.description).not.toMatch(BANNED);
        if (prediction.note !== null) expect(prediction.note).not.toMatch(BANNED);
      }

      expect(body.strategyPriority).toHaveLength(10);
      expect(body.strategyPriority.map((item) => item.id)).toEqual(
        STRATEGY_PRIORITY_DEFS.map((definition) => definition.id),
      );
      expect(body.strategyPriority.map((item) => item.priority)).toEqual([
        95, 94, 92, 91, 90, 88, 87, 85, 84, 83,
      ]);
      expect(body.strategyPriority.map((item) => item.rank)).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
      ]);
      for (const item of body.strategyPriority) {
        expect(item.note).toContain(STRATEGY_PRIORITY_DISCLAIMER);
        expect(["measured", "partial", "priority-only"]).toContain(item.status);
        if (item.evidence !== null) {
          expect(item.evidence.sample).toBeGreaterThan(0);
          expect(item.evidence.label.length).toBeGreaterThan(0);
        } else {
          expect(item.status).toBe("priority-only");
        }
      }

      expect(body.unavailable.length).toBeGreaterThanOrEqual(6);
      expect(body.unavailable.some((item) => /order[- ]book/i.test(item.feature))).toBe(true);
      expect(JSON.stringify(body)).not.toMatch(BANNED);

      // Cached by provider + data version: an immediate repeat returns the
      // same cached response timestamp.
      const second = (await (
        await fetch(`${fixture.base}/api/intelligence/board`)
      ).json()) as DecisionBoardResponse;
      expect(second.generatedAt).toBe(body.generatedAt);
      expect(second).toEqual(body);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("serves the Decision detail chain, analysis, detections, swing and cache", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(
        `${fixture.base}/api/intelligence/decision?symbol=nabil`,
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as DecisionDetailResponse;
      const board = (await (
        await fetch(`${fixture.base}/api/intelligence/board`)
      ).json()) as DecisionBoardResponse;
      const boardRow = board.rows.find((row) => row.symbol === "NABIL");
      expect(boardRow).toBeDefined();

      expect(body.symbol).toBe("NABIL");
      expect(body.name).toMatch(/Nabil Bank/i);
      expect(body.sector).toBe("Commercial Bank");
      expect(body.latestSession === null || /^\d{4}-\d{2}-\d{2}$/.test(body.latestSession)).toBe(true);
      expect(DECISION_STATE_IDS).toContain(body.state);
      expect(body.stateLabel.length).toBeGreaterThan(0);
      expect(body.stateReason.length).toBeGreaterThan(0);
      expect(body.state).toBe(boardRow!.state);
      expect(body.riskScore).toBe(boardRow!.riskScore);
      expect(body.riskLevel).toBe(boardRow!.riskLevel);
      expect(body.score).toBe(boardRow!.score);
      expect(body.verdict).toBe(boardRow!.verdict);
      expect(body.side).toBe(boardRow!.side);
      expect(["buy", "sell", "neutral"]).toContain(body.side);

      expect(body.summaryChain.map((item) => item.key)).toEqual([...SUMMARY_CHAIN_KEYS]);
      expect(body.summaryChain).toHaveLength(9);
      for (const item of body.summaryChain) {
        expect(item.label.length).toBeGreaterThan(0);
        expect(typeof item.value).toBe("string");
        expect(item.value.length).toBeGreaterThan(0);
      }
      expect(body.summaryChain[0]!.value).toMatch(/NABIL/);

      expect(body.analysisTable.map((row) => row.key)).toEqual([...DECISION_ANALYSIS_KEYS]);
      expect(body.analysisTable).toHaveLength(10);
      for (const row of body.analysisTable) {
        expect(row.label.length).toBeGreaterThan(0);
        expect(typeof row.value).toBe("string");
        expect(typeof row.note).toBe("string");
        expect(["good", "warn", "bad", "info", "neutral"]).toContain(row.tone);
      }

      expect(body.smartMoney.map((item) => item.id)).toEqual([
        ...SMART_MONEY_DETECTION_IDS,
      ]);
      expect(body.smartMoney).toHaveLength(12);
      for (const item of body.smartMoney) {
        expect(item.label.length).toBeGreaterThan(0);
        expect(["detected", "watch", "absent"]).toContain(item.status);
        expect(["bullish", "bearish", "neutral"]).toContain(item.bias);
        expect(item.evidence.length).toBeGreaterThan(0);
        expect(item.note.length).toBeGreaterThan(0);
        if (item.status === "absent") {
          expect(item.date).toBeNull();
          expect(item.price).toBeNull();
          expect(item.confidence).toBeNull();
        }
      }
      expect(body.smartMoneySummary).toEqual({
        detected: body.smartMoney.filter((item) => item.status === "detected").length,
        watch: body.smartMoney.filter((item) => item.status === "watch").length,
      });

      expect(body.reversals.map((item) => item.id)).toEqual([...REVERSAL_SIGNAL_IDS]);
      expect(body.reversals).toHaveLength(15);
      for (const item of body.reversals) {
        expect(item.label.length).toBeGreaterThan(0);
        expect(["confirmed", "watch", "none"]).toContain(item.status);
        expect(["bullish", "bearish", "neutral"]).toContain(item.bias);
        expect(Array.isArray(item.triggers)).toBe(true);
        expect(item.note.length).toBeGreaterThan(0);
        if (item.status === "none") {
          expect(item.date).toBeNull();
          expect(item.confidence).toBeNull();
        }
      }
      expect(body.reversalSummary).toEqual({
        confirmed: body.reversals.filter((item) => item.status === "confirmed").length,
        watch: body.reversals.filter((item) => item.status === "watch").length,
      });

      expect(Array.isArray(body.supplyDemandBases)).toBe(true);
      for (const base of body.supplyDemandBases) {
        expect(["rbr", "dbr", "dbd", "rbd"]).toContain(base.id);
        expect(["bullish", "bearish"]).toContain(base.bias);
        expect(base.high).toBeGreaterThanOrEqual(base.low);
        expect(base.baseEnd).toBeGreaterThanOrEqual(base.baseStart);
        expect(base.impulseIndex).toBeGreaterThan(base.baseEnd);
        expect(base.confidence).toBeGreaterThanOrEqual(0);
        expect(base.confidence).toBeLessThanOrEqual(100);
        expect(base.note.length).toBeGreaterThan(0);
      }

      expect(body.swing.entryModes.map((mode) => mode.id)).toEqual([
        ...SWING_ENTRY_MODE_IDS,
      ]);
      expect(body.swing.entryModes).toHaveLength(5);
      expect(body.swing.entryModes.filter((mode) => mode.active).length).toBeLessThanOrEqual(1);
      expect(body.swing.horizons.map((horizon) => horizon.sessions)).toEqual([
        ...SWING_HORIZONS,
      ]);
      for (const horizon of body.swing.horizons) {
        expect(["eligible", "waiting", "expired", "unavailable"]).toContain(horizon.status);
        expect(horizon.expiryDate === null || /^\d{4}-\d{2}-\d{2}$/.test(horizon.expiryDate)).toBe(true);
        expect(horizon.sessionsRemaining === null || horizon.sessionsRemaining >= 0).toBe(true);
        expect(horizon.note.length).toBeGreaterThan(0);
      }
      expect(body.swing.journalLink).toBe("#/journal?symbol=NABIL");
      expect(body.swing.note).toMatch(/manual/i);
      expect(body.swing.note).toMatch(/no automatic order/i);
      expect(body.swing.plan.basis.length).toBeGreaterThan(0);

      expect(body.chartStrategies.map((item) => item.id)).toEqual([
        ...CHART_STRATEGY_IDS,
      ]);
      expect(body.chartStrategies).toHaveLength(4);
      for (const strategy of body.chartStrategies) {
        expect(["buy", "sell"]).toContain(strategy.side);
        expect(["detected", "watch", "none"]).toContain(strategy.status);
        expect(strategy.basis.length).toBeGreaterThan(0);
        expect(strategy.note.length).toBeGreaterThan(0);
        expect(Array.isArray(strategy.targets)).toBe(true);
      }

      expect(body.unavailable.length).toBeGreaterThanOrEqual(6);
      expect(body.unavailable.some((item) => /order[- ]book/i.test(item.feature))).toBe(true);
      expect(JSON.stringify(body)).not.toMatch(BANNED);

      // Cached repeat is identical.
      const repeat = (await (
        await fetch(`${fixture.base}/api/intelligence/decision?symbol=NABIL`)
      ).json()) as DecisionDetailResponse;
      expect(repeat).toEqual(body);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("keeps insufficient history honest and returns 400/404 for missing or ineligible symbols", async () => {
    const fixture = await createFixture();
    try {
      const missing = await fetch(`${fixture.base}/api/intelligence/decision`);
      expect(missing.status).toBe(400);
      expect(await missing.json()).toEqual({ error: "symbol is required" });
      const blank = await fetch(
        `${fixture.base}/api/intelligence/decision?symbol=%20`,
      );
      expect(blank.status).toBe(400);

      for (const symbol of ["ZZZZ", "NGF", "OLD"]) {
        const response = await fetch(
          `${fixture.base}/api/intelligence/decision?symbol=${symbol}`,
        );
        expect(response.status).toBe(404);
        const body = (await response.json()) as Record<string, unknown>;
        expect(body.symbol).toBe(symbol);
        expect(typeof body.error).toBe("string");
      }

      const tinyResponse = await fetch(
        `${fixture.base}/api/intelligence/decision?symbol=TINY`,
      );
      expect(tinyResponse.status).toBe(200);
      const tiny = (await tinyResponse.json()) as DecisionDetailResponse;
      expect(tiny.symbol).toBe("TINY");
      expect(tiny.smartMoney).toHaveLength(12);
      expect(tiny.smartMoney.every((item) => item.status === "absent")).toBe(true);
      expect(tiny.smartMoneySummary).toEqual({ detected: 0, watch: 0 });
      expect(tiny.reversals).toHaveLength(15);
      expect(tiny.reversals.every((item) => item.status === "none")).toBe(true);
      expect(tiny.reversalSummary).toEqual({ confirmed: 0, watch: 0 });
      expect(tiny.supplyDemandBases).toEqual([]);
      expect(tiny.chartStrategies).toHaveLength(4);
      expect(tiny.chartStrategies.every((item) => item.status === "none")).toBe(true);
      expect(tiny.unavailable.some((item) => /20/.test(item.reason))).toBe(true);
      expect(tiny.swing.horizons.every((horizon) => horizon.status === "unavailable")).toBe(true);
      expect(JSON.stringify(tiny)).not.toMatch(BANNED);

      // Active equity with no stored candles still returns a detail document
      // with null/unavailable values rather than fabricated numbers.
      const adblResponse = await fetch(
        `${fixture.base}/api/intelligence/decision?symbol=ADBL`,
      );
      expect(adblResponse.status).toBe(200);
      const adbl = (await adblResponse.json()) as DecisionDetailResponse;
      expect(adbl.symbol).toBe("ADBL");
      expect(adbl.latestSession).toBeNull();
      expect(adbl.smartMoney.every((item) => item.status === "absent")).toBe(true);
      expect(adbl.reversals.every((item) => item.status === "none")).toBe(true);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);
});

// ---------------------------------------------------------------------------
// Service-level cache tests (mock Intelligence / Fundamentals counters)
// ---------------------------------------------------------------------------

function fakeCompany(id: string, symbol: string, sector: string): Company {
  return {
    id,
    symbol,
    name: `${symbol} Limited`,
    sector,
    instrumentType: "Equity",
    status: "active",
    marketCap: 1_000_000,
    sharesOutstanding: 1000,
    paidUpValue: 100,
  };
}

function fakeDetail(symbol: string): IntelligenceStockDetail {
  return {
    symbol,
    name: `${symbol} Limited`,
    sector: "Commercial Bank",
    price: 102,
    changePercent: 1.25,
    score: 80,
    status: "Strong",
    verdict: "BUY WATCH",
    side: "buy",
    strategy: "Double bottom",
    horizon: "3–10 day swing",
    entry: 100,
    stop: 90,
    targets: [120, 130],
    riskReward: 2,
    confidence: 75,
    rsi: 58,
    volumeRatio: 1.8,
    smartMoney: "High",
    accumulation: "Moderate",
    distribution: "None",
    breakout: "High",
    fundamentalScore: 70,
    riskScore: 20,
    reasons: ["Rule-based setup reason one", "Rule-based setup reason two"],
  } as unknown as IntelligenceStockDetail;
}

function fakeOverview(): IntelligenceOverviewResponse {
  return {
    latestSession: "2026-06-09",
    learning: {
      strategies: [
        {
          id: "setup-smc",
          label: "SMC order blocks & sweeps",
          sample: 20,
          winRate: 60,
          avgReturn: 1.2,
          note: "stored samples",
        },
        {
          id: "setup-wyckoff",
          label: "Wyckoff phases",
          sample: 3,
          winRate: null,
          avgReturn: null,
          note: "insufficient sample",
        },
      ],
      notes: [],
    },
  } as unknown as IntelligenceOverviewResponse;
}

function fakeFundamentals(companies: string[] = ["AAA"]): FundamentalOverviewResponse {
  return {
    companies: companies.map((symbol) => ({
      symbol,
      valuation: { label: "Undervalued" },
      bonus: { capacity: "High" },
    })),
  } as unknown as FundamentalOverviewResponse;
}

function createMockService() {
  const directory = mkdtempSync(join(tmpdir(), "stock-decision-service-"));
  directories.push(directory);
  const store = new PersonalStore(join(directory, "personal.db"));
  store.upsertCompanies(envelope([fakeCompany("1", "AAA", "Commercial Bank")]));
  let detailCalls = 0;
  let overviewCalls = 0;
  let fundamentalsCalls = 0;
  let summaryCalls = 0;
  const service = createDecisionIntelligenceService({
    store,
    providerId: "free-source",
    intelligence: {
      async getOverview() {
        overviewCalls += 1;
        return fakeOverview();
      },
      async getStockDetail(_namespace, symbol) {
        detailCalls += 1;
        return fakeDetail(symbol);
      },
      async getSummaries() {
        summaryCalls += 1;
        return store
          .getCompanies("free-source")
          .map((company) => fakeDetail(company.symbol));
      },
    },
    fundamentals: {
      async getOverview() {
        fundamentalsCalls += 1;
        return fakeFundamentals(["AAA"]);
      },
    },
  });
  return {
    store,
    service,
    counts: () => ({ detailCalls, overviewCalls, fundamentalsCalls, summaryCalls }),
  };
}

describe("decision intelligence service cache", () => {
  it("caches the board per provider + data version and uses real learning samples only", async () => {
    const fixture = createMockService();
    try {
      const first = await fixture.service.getBoard("free-source");
      expect(fixture.counts()).toEqual({
        detailCalls: 0,
        overviewCalls: 1,
        fundamentalsCalls: 1,
        summaryCalls: 1,
      });
      expect(first.rows).toHaveLength(1);
      expect(first.rows[0]!.state).toBe("STRONG_BUY_SETUP");
      expect(first.scope).toEqual({ activeEquities: 1, scanned: 1, rows: 1 });

      // Groupings from supplied valuation/bonus facts.
      const undervalued = first.menus.find((menu) => menu.id === "undervalued-stocks");
      expect(undervalued?.symbols).toEqual(["AAA"]);
      const bonus = first.predictions.find(
        (prediction) => prediction.id === "bonus-potential-ranking",
      );
      expect(bonus?.symbols).toEqual(["AAA"]);
      const reversals = first.predictions.find(
        (prediction) => prediction.id === "reversal-candidates",
      );
      // No reversal input was supplied, so this list is honestly empty.
      expect(reversals?.symbols).toEqual([]);
      expect(reversals?.note).toMatch(/no reversal input/i);

      const smc = first.strategyPriority.find(
        (item) => item.id === "smc-liquidity-bos",
      );
      expect(smc?.status).toBe("measured");
      expect(smc?.evidence).toEqual({
        label: "SMC order blocks & sweeps system (stored setup-history, 5-session horizon)",
        sample: 20,
        winRate: 60,
      });
      const wyckoff = first.strategyPriority.find(
        (item) => item.id === "wyckoff-spring",
      );
      expect(wyckoff?.status).toBe("partial");
      expect(wyckoff?.evidence?.sample).toBe(3);
      expect(wyckoff?.evidence?.winRate).toBeNull();
      const trend = first.strategyPriority.find(
        (item) => item.id === "trend-pullback",
      );
      expect(trend?.status).toBe("priority-only");
      expect(trend?.evidence).toBeNull();
      expect(
        first.strategyPriority.every((item) =>
          item.note.includes(STRATEGY_PRIORITY_DISCLAIMER),
        ),
      ).toBe(true);

      const second = await fixture.service.getBoard("free-source");
      expect(second).toEqual(first);
      expect(fixture.counts()).toEqual({
        detailCalls: 0,
        overviewCalls: 1,
        fundamentalsCalls: 1,
        summaryCalls: 1,
      });

      // A store data-version / summary change invalidates the cache.
      fixture.store.upsertCompanies(
        envelope([fakeCompany("2", "BBB", "Hydropower")]),
      );
      const third = await fixture.service.getBoard("free-source");
      expect(third.scope.activeEquities).toBe(2);
      expect(third.rows.map((row) => row.symbol).sort()).toEqual(["AAA", "BBB"]);
      expect(fixture.counts().overviewCalls).toBe(2);
      expect(fixture.counts().fundamentalsCalls).toBe(2);
      expect(fixture.counts().summaryCalls).toBe(2);
      expect(fixture.counts().detailCalls).toBe(0);
    } finally {
      fixture.store.close();
    }
  });

  it("caches per-symbol detail and handles unknown/inactive symbols", async () => {
    const fixture = createMockService();
    try {
      const first = await fixture.service.getDecisionDetail("free-source", "aaa");
      expect(first?.symbol).toBe("AAA");
      expect(first?.summaryChain.map((item) => item.key)).toEqual([...SUMMARY_CHAIN_KEYS]);
      expect(first?.smartMoney.map((item) => item.id)).toEqual([
        ...SMART_MONEY_DETECTION_IDS,
      ]);
      expect(first?.reversals.map((item) => item.id)).toEqual([
        ...REVERSAL_SIGNAL_IDS,
      ]);
      expect(first?.chartStrategies.map((item) => item.id)).toEqual([
        ...CHART_STRATEGY_IDS,
      ]);
      expect(first?.swing.horizons.map((horizon) => horizon.sessions)).toEqual([
        ...SWING_HORIZONS,
      ]);
      expect(fixture.counts().detailCalls).toBe(1);

      const second = await fixture.service.getDecisionDetail("free-source", "AAA");
      expect(second).toEqual(first);
      expect(fixture.counts().detailCalls).toBe(1);

      expect(await fixture.service.getDecisionDetail("free-source", "ZZZZ")).toBeNull();
      expect(fixture.counts().detailCalls).toBe(1);

      // Store summary change invalidates the cached detail.
      fixture.store.upsertCompanies(
        envelope([fakeCompany("2", "BBB", "Hydropower")]),
      );
      await fixture.service.getDecisionDetail("free-source", "AAA");
      expect(fixture.counts().detailCalls).toBe(2);
    } finally {
      fixture.store.close();
    }
  });
});
