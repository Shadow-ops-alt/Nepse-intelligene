import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEVELOPMENT_POLICY, type MarketDataProvider } from "@stock/core";
import { createPersonalFreeProvider } from "@stock/providers";
import { PersonalStore } from "@stock/store";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AcquireResult } from "./acquire";
import {
  backupBeforeRefresh,
  runPersonalRefresh,
  type PersonalRefreshDependencies,
  type PersonalRefreshOptions,
} from "./refresh";
import type { SyncOptions, SyncResult } from "./sync";
import type { ImportValidationReport } from "./validate-import";
import type { BulkResult } from "./web/bulk";
import type { CompanyDetailsResult } from "./web/company-details";

const directories: string[] = [];

const NOW = new Date("2026-12-05T09:00:00.000Z");
const FROM = "2026-01-01";
const TO = "2026-12-05";
const PROVIDER_ID = "free-source";

function temporary(): string {
  const directory = mkdtempSync(join(tmpdir(), "stock-refresh-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  while (directories.length > 0) {
    rmSync(directories.pop()!, { recursive: true, force: true });
  }
});

/**
 * A directory with just enough canonical files for a real `syncPersonalData`
 * call: one company and two candles.
 */
function importFixture(): string {
  const directory = temporary();
  writeFileSync(
    join(directory, "companies.csv"),
    [
      "id,symbol,name,sector,instrumentType,status",
      "131,NABIL,Nabil Bank Limited,Commercial Banks,Equity,active",
      "",
    ].join("\n"),
    "utf8",
  );
  mkdirSync(join(directory, "ohlc"), { recursive: true });
  writeFileSync(
    join(directory, "ohlc", "NABIL.csv"),
    [
      "symbol,timeframe,timestamp,date,open,high,low,close,volume,turnover,trades,adjusted,adjustmentFactor",
      "NABIL,1day,2026-11-02T15:00:00+05:45,2026-11-02,540,548,538,545,12000,6540000,,false,1.0",
      "NABIL,1day,2026-11-03T15:00:00+05:45,2026-11-03,547,555,545,552,42360,23382720,,false,1.0",
      "",
    ].join("\n"),
    "utf8",
  );
  return directory;
}

function archiveResult(): AcquireResult {
  return {
    sourceId: "test-archive",
    sourceUrl: "https://example.test/archive.git",
    commit: "abc123def456",
    retrievedAt: NOW.toISOString(),
    cached: false,
    dataDir: "/tmp/archive",
    snapshotDir: "/tmp/archive/snapshot",
    reportPath: "/tmp/archive/report.json",
    totals: {
      symbols: 1,
      companies: 1,
      ordinaryListed: 1,
      ohlcFiles: 1,
      priceRows: 2,
      excludedRows: 0,
      indexRows: 2,
      indexExcludedRows: 0,
      quotes: 1,
      earliest: "2026-11-02",
      latest: "2026-11-03",
      latestSession: "2026-11-03",
    },
    files: [
      "companies.csv",
      "securities.csv",
      "ohlc/NABIL.csv",
      "indices/NEPSE.csv",
      "quotes.csv",
    ],
    warnings: [],
  };
}

function bulkResult(): BulkResult {
  return {
    generatedAt: NOW.toISOString(),
    marketSummary: true,
    indices: { count: 1, rows: 2, files: 1, added: 0 },
    sectorRows: 0,
    prices: { quotes: 1, quoteUpdates: 0, candles: 1, candleAdds: 0 },
    floorsheet: { date: null, trades: 0, added: 0 },
    news: { total: 0, added: 0 },
    ipos: { total: 0, added: 0 },
    mutualFunds: 0,
    conflicts: [],
    failureCount: 0,
    failures: [],
    skipped: [],
    // quotes.csv overlaps the archive; the first import must dedupe it.
    files: ["quotes.csv", "news.csv"],
    reportPath: "/tmp/bulk/report.json",
    rawSnapshots: [],
  };
}

function syncResult(overrides: Partial<SyncResult> = {}): SyncResult {
  return {
    providerId: PROVIDER_ID,
    status: "ok",
    companies: 1,
    equitySeries: 1,
    candleRows: 2,
    quotes: 1,
    snapshots: 0,
    fundamentals: 0,
    corporateActions: 0,
    ipos: 0,
    news: 0,
    floorsheetTrades: 0,
    brokerFlows: 0,
    written: true,
    failedSymbols: [],
    warnings: [],
    gaps: [],
    quarantinedCandles: 0,
    quarantinePath: null,
    ...overrides,
  };
}

function detailsResult(dataDir: string): CompanyDetailsResult {
  return {
    requested: 1,
    fetched: 1,
    companiesWithProfile: 1,
    fundamentalsFiles: 1,
    statementFiles: 0,
    statementRows: 0,
    companyEventRows: 1,
    corporateActionRows: 1,
    conflicts: [],
    failures: [],
    skipped: [],
    reportPath: join(dataDir, "reports", "company-details.json"),
    companyFile: join(dataDir, "companies.csv"),
    corporateActionsFile: join(dataDir, "corporate-actions.csv"),
    companyEventsFile: join(dataDir, "company-events.csv"),
  };
}

function validationReport(): ImportValidationReport {
  return {
    checkedAt: NOW.toISOString(),
    status: "ok",
    latestSession: "2026-11-03",
    counts: {
      candles: 2,
      companies: 1,
      activeEquities: 1,
      quotes: 0,
      candleSymbols: 1,
    },
    checks: {
      duplicates: { count: 0, samples: [] },
      ohlcViolations: { count: 0, samples: [] },
      quoteMismatches: {
        thresholdPercent: 0.005,
        skippedNewerQuotes: 0,
        count: 0,
        samples: [],
      },
      missingLatestSession: {
        activeSymbols: 1,
        tradedSymbols: 1,
        tradedShare: 1,
        count: 0,
        symbols: [],
      },
      archive: {
        empty: false,
        partial: false,
        activeSymbols: 1,
        candleSymbols: 1,
        coverage: 1,
      },
    },
    issues: [],
  };
}

function options(
  dataDir: string,
  store: PersonalStore,
  dependencies: PersonalRefreshDependencies,
  overrides: Partial<PersonalRefreshOptions> = {},
): PersonalRefreshOptions {
  return {
    dataDir,
    store,
    provider: {} as MarketDataProvider,
    policy: DEVELOPMENT_POLICY,
    from: FROM,
    to: TO,
    now: NOW,
    includeDetails: true,
    dependencies,
    ...overrides,
  };
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, resolve: release };
}

describe("pre-refresh backup", () => {
  it("writes a consistent SQLite backup and keeps the newest five", () => {
    const directory = temporary();
    const store = new PersonalStore(":memory:");
    try {
      for (let index = 0; index < 6; index += 1) {
        const now = new Date(Date.UTC(2026, 0, 1 + index));
        const path = backupBeforeRefresh(store, directory, now);
        expect(existsSync(path)).toBe(true);
      }
      const files = readdirSync(join(directory, "backups")).filter((name) =>
        name.startsWith("pre-refresh-"),
      );
      expect(files).toHaveLength(5);
    } finally {
      store.close();
    }
  });
});

describe("runPersonalRefresh ordering", () => {
  it("imports archive and bulk data while a slow details pass is still running", async () => {
    const dataDir = importFixture();
    const store = new PersonalStore(":memory:");
    const detailsStarted = deferred();
    const releaseDetails = deferred();
    try {
      const order: string[] = [];
      const acquireDetails = vi.fn(async () => {
        order.push("details:start");
        detailsStarted.resolve();
        await releaseDetails.promise;
        order.push("details:done");
        return detailsResult(dataDir);
      });
      // No sync dependency here: the real import runs against the fixture.
      const refresh = runPersonalRefresh({
        ...options(dataDir, store, {
          acquireArchive: async () => archiveResult(),
          acquireBulk: async () => bulkResult(),
          acquireDetails,
          validate: () => validationReport(),
        }),
        provider: createPersonalFreeProvider({ dataDir }),
        policy: { ...DEVELOPMENT_POLICY, allowUnofficial: true },
      });

      await detailsStarted.promise;

      // The details pass is deliberately blocked here. The archive/bulk
      // import has nonetheless already been written, and real rows are
      // visible to the app before details finishes.
      expect(
        store.getCompanies(PROVIDER_ID).map((company) => company.symbol),
      ).toEqual(["NABIL"]);
      expect(
        store.getCandles({
          providerId: PROVIDER_ID,
          kind: "equity",
          symbol: "NABIL",
        }),
      ).toHaveLength(2);
      expect(order).toEqual(["details:start"]);

      releaseDetails.resolve();
      const result = await refresh;

      expect(result.details).not.toBeNull();
      expect(result.detailsSync).not.toBeNull();
      expect(result.sync.companies).toBe(1);
    } finally {
      releaseDetails.resolve();
      store.close();
    }
  });

  it("resolves and keeps the archive import when the details pass throws", async () => {
    const dataDir = importFixture();
    const store = new PersonalStore(":memory:");
    try {
      const acquireDetails = vi.fn(async () => {
        throw new Error("company pages blocked");
      });
      const result = await runPersonalRefresh({
        ...options(dataDir, store, {
          acquireArchive: async () => archiveResult(),
          acquireBulk: async () => bulkResult(),
          acquireDetails,
          validate: () => validationReport(),
        }),
        provider: createPersonalFreeProvider({ dataDir }),
        policy: { ...DEVELOPMENT_POLICY, allowUnofficial: true },
      });

      expect(acquireDetails).toHaveBeenCalledTimes(1);
      expect(result.details).toBeNull();
      expect(result.detailsSync ?? null).toBeNull();
      expect(result.sync.companies).toBe(1);
      expect(result.warnings).toContain(
        "company details unavailable: company pages blocked; prices and market data were already imported",
      );
      // The first import stands, even though details never produced files.
      expect(
        store.getCompanies(PROVIDER_ID).map((company) => company.symbol),
      ).toEqual(["NABIL"]);
      expect(result.backupPath).not.toBeNull();
      expect(existsSync(result.backupPath!)).toBe(true);
    } finally {
      store.close();
    }
  });

  it("imports the details files in a second sync after the details pass succeeds", async () => {
    const dataDir = temporary();
    const store = new PersonalStore(":memory:");
    try {
      const order: string[] = [];
      const calls: SyncOptions[] = [];
      const first = syncResult({ companies: 471 });
      const second = syncResult({ companies: 471, fundamentals: 3 });
      const acquireDetails = vi.fn(async () => {
        order.push("details");
        return detailsResult(dataDir);
      });
      const sync = vi.fn(async (syncOptions: SyncOptions) => {
        order.push("sync");
        calls.push(syncOptions);
        return calls.length === 1 ? first : second;
      });

      const result = await runPersonalRefresh({
        ...options(dataDir, store, {
          acquireArchive: async () => archiveResult(),
          acquireBulk: async () => bulkResult(),
          acquireDetails,
          sync,
          validate: () => validationReport(),
        }),
      });

      expect(order).toEqual(["sync", "details", "sync"]);
      expect(calls).toHaveLength(2);
      expect(calls[0]!.files).not.toContain(join(dataDir, "company-events.csv"));
      expect(calls[1]!.files).toEqual([
        join(dataDir, "companies.csv"),
        join(dataDir, "corporate-actions.csv"),
        join(dataDir, "company-events.csv"),
      ]);
      expect(result.details).not.toBeNull();
      expect(result.sync).toBe(first);
      expect(result.detailsSync).toBe(second);
    } finally {
      store.close();
    }
  });

  it("keeps the first import when the details import itself fails", async () => {
    const dataDir = temporary();
    const store = new PersonalStore(":memory:");
    try {
      const first = syncResult({ companies: 471 });
      let calls = 0;
      const sync = vi.fn(async () => {
        calls += 1;
        if (calls === 2) throw new Error("store is busy");
        return first;
      });

      const result = await runPersonalRefresh({
        ...options(dataDir, store, {
          acquireArchive: async () => archiveResult(),
          acquireBulk: async () => bulkResult(),
          acquireDetails: async () => detailsResult(dataDir),
          sync,
          validate: () => validationReport(),
        }),
      });

      expect(sync).toHaveBeenCalledTimes(2);
      expect(result.sync).toBe(first);
      expect(result.details).not.toBeNull();
      expect(result.detailsSync ?? null).toBeNull();
      expect(result.warnings).toContain(
        "company details import failed: store is busy; prices and market data were already imported",
      );
    } finally {
      store.close();
    }
  });

  it("creates the pre-refresh backup once, before the imports, and retains it", async () => {
    const dataDir = temporary();
    const store = new PersonalStore(":memory:");
    try {
      const order: string[] = [];
      let backupPath: string | null = null;
      const backup = vi.fn(
        (target: PersonalStore, directory: string, at: Date) => {
          order.push("backup");
          const path = backupBeforeRefresh(target, directory, at);
          backupPath = path;
          return path;
        },
      );
      const sync = vi.fn(async () => {
        order.push("sync");
        // The safety net must exist before the first write.
        expect(backupPath).not.toBeNull();
        expect(existsSync(backupPath!)).toBe(true);
        return syncResult();
      });

      const result = await runPersonalRefresh({
        ...options(dataDir, store, {
          acquireArchive: async () => archiveResult(),
          acquireBulk: async () => bulkResult(),
          acquireDetails: async () => detailsResult(dataDir),
          sync,
          validate: () => validationReport(),
          backup,
        }),
      });

      expect(backup).toHaveBeenCalledTimes(1);
      expect(order).toEqual(["backup", "sync", "sync"]);
      expect(result.backupPath).toBe(backupPath);
      expect(existsSync(result.backupPath!)).toBe(true);
      expect(
        readdirSync(join(dataDir, "backups")).filter((name) =>
          name.startsWith("pre-refresh-"),
        ),
      ).toHaveLength(1);
    } finally {
      store.close();
    }
  });
});
