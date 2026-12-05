import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MarketDataProvider, RuntimePolicy } from "@stock/core";
import type { PersonalStore } from "@stock/store";
import type {
  PersonalRefreshOptions,
  PersonalRefreshResult,
} from "@stock/personal";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createAutoRefresh,
  type AutoRefreshHandle,
  type AutoRefreshOptions,
} from "./refresh";

const directories: string[] = [];

function temporary(): string {
  const directory = mkdtempSync(join(tmpdir(), "stock-refresh-"));
  directories.push(directory);
  return directory;
}

afterEach(() => {
  vi.useRealTimers();
  while (directories.length > 0) {
    rmSync(directories.pop()!, { recursive: true, force: true });
  }
});

function refreshResult(
  overrides: {
    finishedAt?: string;
    latestSession?: string;
    bulkFailureCount?: number;
    detailsFailures?: number;
    details?: boolean;
    warnings?: string[];
    cached?: boolean;
    detailsSynced?: boolean;
  } = {},
): PersonalRefreshResult {
  const detailsIncluded = overrides.details !== false;
  return {
    startedAt: "2026-11-21T00:00:00.000Z",
    finishedAt: overrides.finishedAt ?? "2026-11-21T00:05:00.000Z",
    commit: "abc123def4567890",
    archive: {
      totals: { latestSession: overrides.latestSession ?? "2026-11-20" },
      cached: overrides.cached ?? false,
    },
    bulk: { failureCount: overrides.bulkFailureCount ?? 2 },
    details: detailsIncluded
      ? {
          failures: Array.from(
            { length: overrides.detailsFailures ?? 1 },
            (_, index) => `SYMBOL${index}`,
          ),
        }
      : null,
    detailsSync:
      detailsIncluded && overrides.detailsSynced !== false ? {} : null,
    sync: { companies: 471, candleRows: 481_627, quotes: 471 },
    warnings: overrides.warnings ?? ["one", "two"],
  } as unknown as PersonalRefreshResult;
}

function options(
  dataDir: string,
  runRefresh: AutoRefreshOptions["runRefresh"],
  overrides: Partial<AutoRefreshOptions> = {},
): AutoRefreshOptions {
  return {
    enabled: true,
    dataDir,
    store: {} as PersonalStore,
    provider: {} as MarketDataProvider,
    policy: {} as RuntimePolicy,
    intervalMinutes: 15,
    initialDelayMs: 10,
    // Keep tests hermetic: a developer shell with NEPSE_AUTO_DETAILS set must
    // not flip the first-run expectations.
    env: {},
    runRefresh,
    now: () => new Date("2026-11-21T00:00:00.000Z"),
    ...overrides,
  };
}

describe("createAutoRefresh", () => {
  it("runs the refresh pipeline and records a persisted summary", async () => {
    const dataDir = temporary();
    const onChanged = vi.fn();
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(
      options(dataDir, runRefresh, { onChanged }),
    );

    const result = await handle.runNow("manual");

    expect(result.commit).toBe("abc123def4567890");
    expect(runRefresh).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);

    const status = handle.status();
    expect(status).toMatchObject({
      enabled: true,
      running: false,
      phase: "done",
      reason: "manual",
      lastSuccessAt: "2026-11-21T00:05:00.000Z",
      lastError: null,
      consecutiveFailures: 0,
      commit: "abc123def4567890",
      latestSession: "2026-11-20",
      intervalMinutes: 15,
      // The mocked refresh writes no company-events.csv, so the first-run
      // bootstrap stays enabled.
      detailsEnabled: true,
    });
    expect(status.lastResult).toMatchObject({
      companies: 471,
      candles: 481_627,
      quotes: 471,
      latestSession: "2026-11-20",
      bulkFailures: 2,
      detailsFailures: 1,
      warnings: 2,
    });

    const file = join(dataDir, "reports", "auto-refresh.json");
    expect(existsSync(file)).toBe(true);
    const persisted = JSON.parse(readFileSync(file, "utf8")) as {
      lastSuccessAt: string;
      commit: string;
    };
    expect(persisted).toMatchObject({
      lastSuccessAt: "2026-11-21T00:05:00.000Z",
      commit: "abc123def4567890",
    });
  });

  it("records a failure, increments the counter and schedules a retry", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () => {
        throw new Error("archive unreachable");
      }),
    );

    await expect(handle.runNow("manual")).rejects.toThrow(
      "archive unreachable",
    );

    const status = handle.status();
    expect(status).toMatchObject({
      running: false,
      phase: "error",
      lastError: "archive unreachable",
      consecutiveFailures: 1,
      lastSuccessAt: null,
    });
    expect(status.nextCheckAt).toBe("2026-11-21T00:15:00.000Z");
  });

  it("keeps the last success when a later run fails", async () => {
    const dataDir = temporary();
    let fail = false;
    const handle = createAutoRefresh(
      options(dataDir, async () => {
        if (fail) throw new Error("second run failed");
        return refreshResult();
      }),
    );

    await handle.runNow("manual");
    fail = true;
    await expect(handle.runNow("manual")).rejects.toThrow("second run failed");

    const status = handle.status();
    expect(status.lastSuccessAt).toBe("2026-11-21T00:05:00.000Z");
    expect(status.lastError).toBe("second run failed");
    expect(status.consecutiveFailures).toBe(1);
    expect(status.commit).toBe("abc123def4567890");
  });

  it("refuses to run when automatic updates are disabled", async () => {
    const dataDir = temporary();
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(
      options(dataDir, runRefresh, { enabled: false }),
    );

    await expect(handle.runNow("manual")).rejects.toThrow(
      /automatic updates are disabled/,
    );
    handle.start();
    expect(handle.status().nextCheckAt).toBeNull();
    expect(runRefresh).not.toHaveBeenCalled();
  });

  it("refuses to run while another import is active", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () => refreshResult(), {
        isBusy: () => true,
      }),
    );

    await expect(handle.runNow("manual")).rejects.toThrow(
      /another import is already running/,
    );
    expect(handle.status().running).toBe(false);
  });

  it("allows only one run at a time", async () => {
    const dataDir = temporary();
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    let handle: AutoRefreshHandle;
    const runRefresh = async (
      refreshOptions: PersonalRefreshOptions,
    ): Promise<PersonalRefreshResult> => {
      refreshOptions.onPhase?.("archive");
      expect(handle.status().phase).toBe("archive");
      await gate;
      return refreshResult();
    };
    handle = createAutoRefresh(options(dataDir, runRefresh));

    const first = handle.runNow("manual");
    await Promise.resolve();
    await expect(handle.runNow("manual")).rejects.toThrow(
      /already running/,
    );
    release?.();
    await first;

    expect(handle.status().phase).toBe("done");
    expect(handle.status().running).toBe(false);
  });

  it("loads the persisted status into a new instance", async () => {
    const dataDir = temporary();
    const first = createAutoRefresh(
      options(dataDir, async () => refreshResult()),
    );
    await first.runNow("manual");

    const second = createAutoRefresh(
      options(dataDir, async () => refreshResult()),
    );
    const status = second.status();
    expect(status.lastSuccessAt).toBe("2026-11-21T00:05:00.000Z");
    expect(status.commit).toBe("abc123def4567890");
    expect(status.latestSession).toBe("2026-11-20");
    expect(status.lastResult?.candles).toBe(481_627);
  });

  it("lets a manual run request the slow details pass", async () => {
    const dataDir = temporary();
    // Pretend the one-time events pass already produced rows.
    writeFileSync(
      join(dataDir, "company-events.csv"),
      "symbol,type,date,fiscalYear,title,detail,url,source,classification,notes,fetchedAt\n" +
        "NABIL,dividend,2026-01-01,2082/83,Test dividend,detail,https://example.com,sharesansar,unofficial,note,2026-11-21T00:00:00.000Z\n",
    );
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(options(dataDir, runRefresh));

    await handle.runNow("manual");
    expect(runRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeDetails: false }),
    );

    await handle.runNow("manual", { details: true });
    expect(runRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeDetails: true }),
    );
  });

  it("fetches company events once when they have never been written", async () => {
    const dataDir = temporary();
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(options(dataDir, runRefresh));

    await handle.runNow("manual");
    expect(runRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeDetails: true }),
    );

    writeFileSync(
      join(dataDir, "company-events.csv"),
      "symbol,type,date,fiscalYear,title,detail,url,source,classification,notes,fetchedAt\n" +
        "NABIL,dividend,2026-01-01,2082/83,Test dividend,detail,https://example.com,sharesansar,unofficial,note,2026-11-21T00:00:00.000Z\n",
    );

    await handle.runNow("manual");
    expect(runRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeDetails: false }),
    );
  });

  it("lets NEPSE_AUTO_DETAILS=0 disable the first-run details pass", async () => {
    const dataDir = temporary();
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(
      options(dataDir, runRefresh, { env: { NEPSE_AUTO_DETAILS: "0" } }),
    );

    await handle.runNow("manual");
    expect(runRefresh).toHaveBeenLastCalledWith(
      expect.objectContaining({ includeDetails: false }),
    );
  });

  it("enforces the minimum interval and reads the details flag", () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () => refreshResult(), {
        intervalMinutes: 1,
        env: { NEPSE_AUTO_DETAILS: "1" },
      }),
    );
    expect(handle.status().intervalMinutes).toBe(15);
    expect(handle.status().detailsEnabled).toBe(true);
  });

  it("starts on schedule and stops cleanly", async () => {
    vi.useFakeTimers();
    const dataDir = temporary();
    const runRefresh = vi.fn(async () => refreshResult());
    const handle = createAutoRefresh(options(dataDir, runRefresh));

    handle.start();
    expect(runRefresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(9);
    expect(runRefresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(runRefresh).toHaveBeenCalledTimes(1);
    expect(handle.status().phase).toBe("done");

    handle.stop();
    expect(handle.status().nextCheckAt).toBeNull();
  });

  it("in market mode schedules the 15:10 NPT close after current data", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(
        dataDir,
        async () =>
          refreshResult({
            finishedAt: "2026-11-20T09:01:00.000Z",
            latestSession: "2026-11-19",
          }),
        {
          scheduleMode: "market",
          now: () => new Date("2026-11-20T09:00:00.000Z"),
        },
      ),
    );

    await handle.runNow("manual");
    const status = handle.status();
    expect(status.scheduleMode).toBe("market");
    expect(status.latestSession).toBe("2026-11-19");
    // Friday 15:10 NPT = 09:25 UTC.
    expect(status.nextCheckAt).toBe("2026-11-20T09:25:00.000Z");
  });

  it("in market mode retries the next slot while the session is still stale", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(
        dataDir,
        async () =>
          refreshResult({
            finishedAt: "2026-11-20T10:00:00.000Z",
            latestSession: "2026-11-19",
          }),
        {
          scheduleMode: "market",
          now: () => new Date("2026-11-20T10:00:00.000Z"),
        },
      ),
    );

    await handle.runNow("manual");
    // After 15:10 NPT with Thursday data, retry at 16:30 NPT = 10:45 UTC.
    expect(handle.status().nextCheckAt).toBe("2026-11-20T10:45:00.000Z");
  });

  it("in market mode moves to the next trading day once today's session is in", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(
        dataDir,
        async () =>
          refreshResult({
            finishedAt: "2026-11-20T10:00:00.000Z",
            latestSession: "2026-11-20",
          }),
        {
          scheduleMode: "market",
          now: () => new Date("2026-11-20T10:00:00.000Z"),
        },
      ),
    );

    await handle.runNow("manual");
    // Friday's session is current; the next close is Monday 15:10 NPT.
    expect(handle.status().nextCheckAt).toBe("2026-11-23T09:25:00.000Z");
  });

  it("reports a clean run as a full success", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () =>
        refreshResult({
          bulkFailureCount: 0,
          detailsFailures: 0,
          warnings: [],
        }),
      ),
    );

    await handle.runNow("manual");
    const status = handle.status();
    expect(status.lastOutcome).toBe("success");
    expect(status.lastResult?.outcome).toBe("success");
    expect(status.lastResult?.warningMessages).toEqual([]);
    expect(status.lastResult?.detailsIncluded).toBe(true);
    expect(status.lastResult?.detailsSynced).toBe(true);
    expect(status.lastSuccessAt).toBe("2026-11-21T00:05:00.000Z");
  });

  it("reports a run with failed sub-sources as partial, not failed", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () =>
        refreshResult({
          bulkFailureCount: 2,
          detailsFailures: 1,
          warnings: [
            "2 public web source requests failed; the archive import continues",
            "1 company detail page failed; the import continues",
          ],
        }),
      ),
    );

    await handle.runNow("manual");
    const status = handle.status();
    expect(status.lastOutcome).toBe("partial");
    expect(status.lastError).toBeNull();
    expect(status.lastSuccessAt).not.toBeNull();
    expect(status.lastResult?.outcome).toBe("partial");
    expect(status.lastResult?.warningMessages).toHaveLength(2);
    expect(status.lastResult?.bulkFailures).toBe(2);
    expect(status.lastResult?.detailsFailures).toBe(1);
  });

  it("treats a cached archive and a missing details pass as partial", async () => {
    const dataDir = temporary();
    const cached = createAutoRefresh(
      options(dataDir, async () =>
        refreshResult({
          bulkFailureCount: 0,
          detailsFailures: 0,
          cached: true,
          warnings: [
            "Using cached data from 2026-11-20. No new history was added; the app will retry automatically.",
          ],
        }),
      ),
    );
    await cached.runNow("manual");
    expect(cached.status().lastOutcome).toBe("partial");
    expect(cached.status().lastResult?.cacheNote).toContain("Using cached data");
    // The remote check failed, so the scheduler retries sooner than the
    // normal interval even though the cached prices were imported.
    expect(cached.status().consecutiveFailures).toBe(1);
    expect(cached.status().nextCheckKind).toBe("retry");
    expect(cached.status().retryDelayMinutes).toBe(15);

    const noDetails = createAutoRefresh(
      options(dataDir, async () =>
        refreshResult({
          bulkFailureCount: 0,
          detailsFailures: 0,
          details: false,
          warnings: [],
        }),
      ),
    );
    await noDetails.runNow("manual");
    expect(noDetails.status().lastOutcome).toBe("partial");
    expect(noDetails.status().lastResult?.detailsSynced).toBe(false);
  });

  it("records a phase timeline and invalidates caches after the first import", async () => {
    const dataDir = temporary();
    const onChanged = vi.fn();
    let clock = new Date("2026-11-21T00:00:00.000Z");
    const now = () => new Date(clock.getTime());
    const advance = (ms: number) => {
      clock = new Date(clock.getTime() + ms);
    };
    const runRefresh = async (
      refreshOptions: PersonalRefreshOptions,
    ): Promise<PersonalRefreshResult> => {
      advance(1_000);
      refreshOptions.onPhase?.("archive");
      advance(2_000);
      refreshOptions.onProgress?.("fetching the public archive");
      refreshOptions.onPhase?.("bulk");
      advance(1_000);
      refreshOptions.onPhase?.("sync");
      advance(1_000);
      refreshOptions.onPhase?.("details");
      advance(1_000);
      refreshOptions.onPhase?.("sync");
      advance(1_000);
      return refreshResult({
        finishedAt: clock.toISOString(),
        bulkFailureCount: 0,
        detailsFailures: 0,
        warnings: [],
      });
    };
    const handle = createAutoRefresh(
      options(dataDir, runRefresh, { onChanged, now }),
    );

    await handle.runNow("manual");
    const status = handle.status();
    expect(status.phases.map((phase) => phase.phase)).toEqual([
      "checking",
      "archive",
      "bulk",
      "sync",
      "details",
      "sync",
    ]);
    expect(status.firstImportAt).toBe("2026-11-21T00:00:05.000Z");
    expect(status.lastResult?.phases).toHaveLength(6);
    expect(status.lastResult?.durationMs).toBe(7_000);
    // Once when the first import is visible, once after the details import.
    expect(onChanged).toHaveBeenCalledTimes(2);
  });

  it("keeps a friendly failure, retry timing and the last good data", async () => {
    const dataDir = temporary();
    let fail = false;
    const handle = createAutoRefresh(
      options(dataDir, async () => {
        if (fail) throw new Error("getaddrinfo ENOTFOUND github.com");
        return refreshResult({
          bulkFailureCount: 0,
          detailsFailures: 0,
          warnings: [],
        });
      }),
    );

    await handle.runNow("manual");
    fail = true;
    await expect(handle.runNow("manual")).rejects.toThrow(/ENOTFOUND/);

    const status = handle.status();
    expect(status.lastOutcome).toBe("failed");
    expect(status.lastError).toMatch(/could not reach the update server/i);
    expect(status.lastFailureAt).not.toBeNull();
    expect(status.nextCheckKind).toBe("retry");
    expect(status.retryDelayMinutes).toBe(15);
    // The previous successful import is still visible and reportable.
    expect(status.lastSuccessAt).toBe("2026-11-21T00:05:00.000Z");
    expect(status.lastResult?.outcome).toBe("success");
  });

  it("explains a missing archive address without hiding the cause", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () => {
        throw new Error(
          "Could not fetch the archive over HTTP (GitHub commit check returned HTTP 404)",
        );
      }),
    );

    await expect(handle.runNow("manual")).rejects.toThrow(/HTTP 404/);
    expect(handle.status().lastError).toMatch(
      /archive address was not found \(HTTP 404\)/i,
    );
  });

  it("turns a missing provider into an actionable error", async () => {
    const dataDir = temporary();
    const handle = createAutoRefresh(
      options(dataDir, async () => refreshResult(), {
        provider: null,
      }),
    );

    await expect(handle.runNow("manual")).rejects.toThrow(
      /provider is unavailable/,
    );
    expect(handle.status().lastError).toMatch(
      /free-source data provider is not configured/i,
    );
    expect(handle.status().lastOutcome).toBe("failed");
  });

  it("marks a silent running phase as stalled without cancelling it", async () => {
    const dataDir = temporary();
    let clock = new Date("2026-11-21T00:00:00.000Z");
    let release!: () => void;
    const gate = new Promise<void>((resolveGate) => {
      release = resolveGate;
    });
    const runRefresh = async (
      refreshOptions: PersonalRefreshOptions,
    ): Promise<PersonalRefreshResult> => {
      refreshOptions.onPhase?.("details");
      await gate;
      return refreshResult({
        bulkFailureCount: 0,
        detailsFailures: 0,
        warnings: [],
      });
    };
    const handle = createAutoRefresh(
      options(dataDir, runRefresh, {
        now: () => new Date(clock.getTime()),
      }),
    );

    const pending = handle.runNow("manual");
    expect(handle.status().phase).toBe("details");
    expect(handle.status().stalled).toBe(false);
    clock = new Date(clock.getTime() + 11 * 60_000);
    expect(handle.status().stalled).toBe(true);
    expect(handle.status().running).toBe(true);

    release();
    await pending;
    expect(handle.status().running).toBe(false);
    expect(handle.status().stalled).toBe(false);
  });

  it("persists the new outcome and timeline fields across restarts", async () => {
    const dataDir = temporary();
    const first = createAutoRefresh(
      options(dataDir, async () =>
        refreshResult({
          bulkFailureCount: 0,
          detailsFailures: 0,
          warnings: [],
        }),
      ),
    );
    await first.runNow("manual");

    const second = createAutoRefresh(
      options(dataDir, async () => refreshResult()),
    );
    const status = second.status();
    expect(status.lastOutcome).toBe("success");
    expect(status.lastAttemptAt).not.toBeNull();
    expect(status.firstImportAt).not.toBeNull();
    expect(status.lastResult?.phases.length).toBeGreaterThan(0);
    expect(status.lastResult?.outcome).toBe("success");
  });
});
