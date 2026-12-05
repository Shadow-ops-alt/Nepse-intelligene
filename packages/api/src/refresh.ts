import {
  existsSync,
  mkdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import type { MarketDataProvider, RuntimePolicy } from "@stock/core";
import type { PersonalStore } from "@stock/store";
import {
  runPersonalRefresh,
  type PersonalRefreshResult,
  type RefreshPhase,
} from "@stock/personal";
import { isStale, marketCheckDelay } from "./marketSchedule";

/**
 * Background refresh for the packaged desktop app.
 *
 * The client should never have to run `pnpm personal:update` or copy CSV
 * files. This service checks the public archive on startup and then every
 * few hours while the app is open, imports any new end-of-day sessions, and
 * exposes its state over the local API. It is deliberately conservative:
 * one run at a time, no run while a manual import is active, exponential
 * backoff after failures, and no timer when automatic updates are disabled.
 */

export type AutoRefreshPhase = RefreshPhase | "idle" | "done" | "error";

/** A finished run is a full success or a success with failed sub-sources. */
export type RefreshOutcome = "success" | "partial";

/** One step of the refresh pipeline, timed so the UI can show a timeline. */
export interface RefreshPhaseTiming {
  phase: RefreshPhase;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
}

export interface RefreshSummary {
  startedAt: string;
  finishedAt: string;
  commit: string;
  companies: number;
  candles: number;
  quotes: number;
  latestSession: string | null;
  bulkFailures: number;
  detailsFailures: number;
  warnings: number;
  /** Pre-import backup written by the refresh pipeline. */
  backupPath: string | null;
  /** Candle rows rejected by the import guard. */
  quarantinedCandles: number;
  /** True when the archive came from the checkout on disk, not a fresh fetch. */
  cached: boolean;
  /** Clear "using cached data" sentence when the remote could not be checked. */
  cacheNote: string | null;
  /** "partial" means prices were imported but at least one source failed. */
  outcome: RefreshOutcome;
  /** Wall-clock duration of the whole run. */
  durationMs: number;
  /** Timed pipeline steps, in execution order. */
  phases: RefreshPhaseTiming[];
  /** Whether this run was asked to fetch profiles and fundamentals. */
  detailsIncluded: boolean;
  /** Whether the slower profile/fundamentals import also completed. */
  detailsSynced: boolean;
  /** First few warning sentences, capped so the status file stays small. */
  warningMessages: string[];
}

export interface RefreshStatus {
  enabled: boolean;
  running: boolean;
  phase: AutoRefreshPhase;
  reason: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  nextCheckAt: string | null;
  consecutiveFailures: number;
  intervalMinutes: number;
  /** "market" checks after the NEPSE close; "interval" uses a fixed timer. */
  scheduleMode: "interval" | "market";
  commit: string | null;
  latestSession: string | null;
  detailsEnabled: boolean;
  lastProgress: string | null;
  lastResult: RefreshSummary | null;
  /** Outcome of the most recent attempt; null before the first run. */
  lastOutcome: RefreshOutcome | "failed" | null;
  /** When the most recent attempt started. */
  lastAttemptAt: string | null;
  /** When the most recent attempt failed. */
  lastFailureAt: string | null;
  /** When archive + bulk data became visible in the store during the last run. */
  firstImportAt: string | null;
  /** When the current phase started; null while idle. */
  phaseStartedAt: string | null;
  /** Last time the pipeline reported progress. */
  lastProgressAt: string | null;
  /** Live phases for the current (or most recent) run. */
  phases: RefreshPhaseTiming[];
  /** Elapsed time of the running attempt, or duration of the last run. */
  elapsedMs: number | null;
  /** True when a running phase has not reported progress for ten minutes. */
  stalled: boolean;
  /** Why the next check is scheduled. */
  nextCheckKind: "scheduled" | "retry" | "off";
  /** Backoff in minutes when the next check is a retry. */
  retryDelayMinutes: number | null;
}

export interface AutoRefreshOptions {
  enabled: boolean;
  dataDir: string;
  store: PersonalStore;
  provider: MarketDataProvider | null;
  policy: RuntimePolicy;
  env?: NodeJS.ProcessEnv;
  /** Minutes between successful refreshes in interval mode. Default 360. */
  intervalMinutes?: number;
  /**
   * "market" (default in the desktop app) checks after the 15:10 NPT close and
   * retries until the session is published. "interval" is the fixed timer used
   * by the library and tests.
   */
  scheduleMode?: "interval" | "market";
  /** Delay before the first check after the API starts. Default 8 s. */
  initialDelayMs?: number;
  /** Include the slower profile/fundamentals pass. Default false. */
  details?: boolean;
  /** Called after a successful import so caches can be invalidated. */
  onChanged?: () => void;
  /** Returns true while a manual import is writing to the same store. */
  isBusy?: () => boolean;
  /** Injectable for tests. */
  runRefresh?: typeof runPersonalRefresh;
  now?: () => Date;
}

export interface AutoRefreshHandle {
  start: () => void;
  stop: () => void;
  status: () => RefreshStatus;
  runNow: (
    reason: string,
    options?: { force?: boolean; details?: boolean },
  ) => Promise<PersonalRefreshResult>;
}

interface PersistedRefresh {
  lastSuccessAt?: string | null;
  lastError?: string | null;
  finishedAt?: string | null;
  consecutiveFailures?: number;
  commit?: string | null;
  latestSession?: string | null;
  lastResult?: RefreshSummary | null;
  lastOutcome?: RefreshOutcome | "failed" | null;
  lastAttemptAt?: string | null;
  lastFailureAt?: string | null;
  firstImportAt?: string | null;
}

const STATUS_FILE = "auto-refresh.json";
const MIN_INTERVAL_MINUTES = 15;
const MAX_BACKOFF_MINUTES = 6 * 60;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Turn a low-level refresh failure into a sentence a client can act on.
 * Unknown messages are returned unchanged so the real cause is not hidden.
 */
function friendlyError(error: unknown): string {
  const raw = message(error).trim();
  if (raw === "") return "the update failed for an unknown reason";
  const lower = raw.toLowerCase();
  if (/automatic updates are disabled/.test(lower)) {
    return "automatic updates are turned off. Open the Data page to turn them on, or set NEPSE_AUTO_REFRESH=1.";
  }
  if (/already running|another import is already active/.test(lower)) {
    return "another import is already running. Wait for it to finish, then try again.";
  }
  if (
    /enotfound|eai_again|econnrefused|econnreset|etimedout|fetch failed|network|getaddrinfo/.test(
      lower,
    )
  ) {
    return "could not reach the update server. Check the internet connection; the app will retry automatically.";
  }
  if (/http 429|rate limit|too many requests/.test(lower)) {
    return "the public update server is rate limiting requests. The app will retry automatically later.";
  }
  if (/http 404/.test(lower)) {
    return "the public archive address was not found (HTTP 404). The source may have moved; the app will retry later.";
  }
  if (/http 403/.test(lower)) {
    return "the public update server refused the request (HTTP 403). The app will retry later.";
  }
  if (/http 5\d\d/.test(lower)) {
    return "the public update server returned a server error. The app will retry automatically.";
  }
  if (/timed? ?out|timeout|aborted/.test(lower)) {
    return "the update timed out. The app will retry automatically.";
  }
  if (/free-source provider is unavailable|provider is not configured|provider unavailable/.test(lower)) {
    return "the free-source data provider is not configured. Restart the app in the Free Edition, then try again.";
  }
  if (/enospc|no space left/.test(lower)) {
    return "the disk is full, so the update could not be written. Free some space, then retry.";
  }
  if (/eacces|eperm|permission denied|read-only file system|erofs/.test(lower)) {
    return "the app cannot write to its data folder. Check the folder permissions, then retry.";
  }
  if (/git is not installed|spawn git enoent|enoent.*git/.test(lower)) {
    return "the archive could not be fetched and git is not installed. Check the internet connection, then retry; the app normally uses HTTPS.";
  }
  if (/pre-refresh backup failed|backup failed/.test(lower)) {
    return "the update stopped before importing because the safety backup could not be written. Check free disk space, then retry.";
  }
  return raw;
}

function positiveNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Warnings that mean part of the pipeline did not run, as opposed to data
 * quality notes (a validation issue or a blank index volume) which still
 * describe a complete import.
 */
function isPartialWarning(warning: string): boolean {
  return (
    /^Using cached data/i.test(warning) ||
    /public web datasets unavailable/i.test(warning) ||
    /public web source request.*failed/i.test(warning) ||
    /company details unavailable/i.test(warning) ||
    /company details import failed/i.test(warning) ||
    /company detail page.*failed/i.test(warning)
  );
}

function summarize(
  result: PersonalRefreshResult,
  phases: RefreshPhaseTiming[],
  detailsRequested: boolean,
): RefreshSummary {
  const warnings = result.warnings ?? [];
  const bulkFailures = result.bulk?.failureCount ?? 0;
  const detailsFailures = result.details?.failures.length ?? 0;
  const cacheNote =
    result.archive.cached === true
      ? (warnings.find((warning) => /^Using cached data/i.test(warning)) ?? null)
      : null;
  const partial =
    bulkFailures > 0 ||
    result.bulk === null ||
    detailsFailures > 0 ||
    cacheNote !== null ||
    (detailsRequested && result.details === null) ||
    warnings.some(isPartialWarning);
  const started = Date.parse(result.startedAt);
  const finished = Date.parse(result.finishedAt);
  return {
    startedAt: result.startedAt,
    finishedAt: result.finishedAt,
    commit: result.commit,
    companies: result.sync.companies,
    candles: result.sync.candleRows,
    quotes: result.sync.quotes,
    latestSession: result.archive.totals.latestSession,
    bulkFailures,
    detailsFailures,
    warnings: warnings.length,
    backupPath: result.backupPath ?? null,
    quarantinedCandles: result.sync?.quarantinedCandles ?? 0,
    cached: result.archive.cached === true,
    cacheNote,
    outcome: partial ? "partial" : "success",
    durationMs:
      Number.isFinite(started) && Number.isFinite(finished)
        ? Math.max(0, finished - started)
        : 0,
    phases,
    detailsIncluded: detailsRequested,
    detailsSynced: result.detailsSync != null,
    warningMessages: warnings.slice(0, 5).map((warning) =>
      warning.length > 240 ? `${warning.slice(0, 237)}…` : warning,
    ),
  };
}

/**
 * Status files written by older builds do not have the newer summary fields.
 * Fill them in so the Data page can render a persisted run without guards on
 * every field.
 */
function normalizeSummary(
  summary: RefreshSummary | null | undefined,
): RefreshSummary | null {
  if (!summary) return null;
  const value = summary as Partial<RefreshSummary>;
  const started = Date.parse(summary.startedAt);
  const finished = Date.parse(summary.finishedAt);
  return {
    ...summary,
    outcome: value.outcome ?? "success",
    durationMs:
      value.durationMs ??
      (Number.isFinite(started) && Number.isFinite(finished)
        ? Math.max(0, finished - started)
        : 0),
    phases: value.phases ?? [],
    detailsIncluded: value.detailsIncluded ?? false,
    detailsSynced: value.detailsSynced ?? false,
    warningMessages: value.warningMessages ?? [],
    backupPath: value.backupPath ?? null,
    quarantinedCandles: value.quarantinedCandles ?? 0,
    cached: value.cached ?? false,
    cacheNote: value.cacheNote ?? null,
  };
}

export function createAutoRefresh(
  options: AutoRefreshOptions,
): AutoRefreshHandle {
  const env = options.env ?? process.env;
  const dataDir = options.dataDir;
  const statusPath = join(dataDir, "reports", STATUS_FILE);
  const now = options.now ?? (() => new Date());
  const intervalMinutes = Math.max(
    MIN_INTERVAL_MINUTES,
    options.intervalMinutes ??
      positiveNumber(env.NEPSE_AUTO_REFRESH_INTERVAL_MINUTES, 360),
  );
  const intervalMs = intervalMinutes * 60_000;
  const initialDelayMs = Math.max(
    0,
    options.initialDelayMs ??
      positiveNumber(env.NEPSE_AUTO_REFRESH_INITIAL_DELAY_MS, 8_000),
  );
  const detailsOverride =
    options.details ??
    (env.NEPSE_AUTO_DETAILS === "1"
      ? true
      : env.NEPSE_AUTO_DETAILS === "0"
        ? false
        : undefined);

  /**
   * The first check fetches the slow per-company events pass when it has never
   * produced data, so a new install fills the Events/Company pages without the
   * client pressing anything. Afterwards routine checks skip it; a manual run
   * or NEPSE_AUTO_DETAILS=1/0 still decides explicitly. The details pass writes
   * a header even when every page fails, so a header-only file counts as
   * missing and the next run retries.
   */
  const detailsBootstrapNeeded = (): boolean => {
    if (detailsOverride !== undefined) return detailsOverride;
    try {
      return statSync(join(options.dataDir, "company-events.csv")).size <= 128;
    } catch {
      return true;
    }
  };
  const scheduleMode = options.scheduleMode ?? "interval";
  const runRefresh = options.runRefresh ?? runPersonalRefresh;

  let persisted: PersistedRefresh = {};
  try {
    if (existsSync(statusPath)) {
      persisted = JSON.parse(readFileSync(statusPath, "utf8")) as PersistedRefresh;
    }
  } catch {
    // A damaged status file must not stop the app from starting.
  }

  let running = false;
  // Set by stop() so a run that finishes after the server closed cannot
  // schedule a new timer against a closed store.
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let nextCheckAt: string | null = null;
  let lastProgress: string | null = null;
  // Phase timing for the current (or most recently finished) run. Reset at
  // the start of every run so a retry never inherits the failed run's steps.
  let phases: RefreshPhaseTiming[] = [];
  let activePhase: RefreshPhaseTiming | null = null;
  const state = {
    phase: "idle" as AutoRefreshPhase,
    reason: null as string | null,
    startedAt: null as string | null,
    finishedAt: persisted.finishedAt ?? null,
    lastSuccessAt: persisted.lastSuccessAt ?? null,
    lastError: persisted.lastError ?? null,
    consecutiveFailures: Math.max(0, persisted.consecutiveFailures ?? 0),
    commit: persisted.commit ?? null,
    latestSession: persisted.latestSession ?? null,
    lastResult: normalizeSummary(persisted.lastResult),
    lastOutcome: persisted.lastOutcome ?? null,
    lastAttemptAt: persisted.lastAttemptAt ?? null,
    lastFailureAt: persisted.lastFailureAt ?? null,
    firstImportAt: persisted.firstImportAt ?? null,
    phaseStartedAt: null as string | null,
    lastProgressAt: null as string | null,
  };

  const persist = (): void => {
    try {
      mkdirSync(dirname(statusPath), { recursive: true });
      writeFileSync(
        statusPath,
        `${JSON.stringify(
          {
            lastSuccessAt: state.lastSuccessAt,
            lastError: state.lastError,
            finishedAt: state.finishedAt,
            consecutiveFailures: state.consecutiveFailures,
            commit: state.commit,
            latestSession: state.latestSession,
            lastResult: state.lastResult,
            lastOutcome: state.lastOutcome,
            lastAttemptAt: state.lastAttemptAt,
            lastFailureAt: state.lastFailureAt,
            firstImportAt: state.firstImportAt,
          } satisfies PersistedRefresh,
          null,
          2,
        )}\n`,
        "utf8",
      );
    } catch {
      // Status persistence is best effort; the live status stays in memory.
    }
  };

  const backoffMs = (): number =>
    Math.min(
      intervalMs,
      Math.min(
        MAX_BACKOFF_MINUTES,
        15 * 2 ** Math.min(Math.max(0, state.consecutiveFailures - 1), 5),
      ) * 60_000,
    );

  const status = (): RefreshStatus => {
    const nowMs = now().getTime();
    const startedMs = state.startedAt ? Date.parse(state.startedAt) : NaN;
    const since = state.lastProgressAt ?? state.phaseStartedAt;
    const sinceMs = since ? Date.parse(since) : NaN;
    const stalled =
      running &&
      Number.isFinite(sinceMs) &&
      nowMs - sinceMs > 10 * 60_000;
    return {
      enabled: options.enabled,
      running,
      phase: state.phase,
      reason: state.reason,
      startedAt: state.startedAt,
      finishedAt: state.finishedAt,
      lastSuccessAt: state.lastSuccessAt,
      lastError: state.lastError,
      nextCheckAt,
      consecutiveFailures: state.consecutiveFailures,
      intervalMinutes,
      scheduleMode,
      commit: state.commit,
      latestSession: state.latestSession,
      detailsEnabled: options.enabled && detailsBootstrapNeeded(),
      lastProgress,
      lastResult: state.lastResult,
      lastOutcome: state.lastOutcome,
      lastAttemptAt: state.lastAttemptAt,
      lastFailureAt: state.lastFailureAt,
      firstImportAt: state.firstImportAt,
      phaseStartedAt: state.phaseStartedAt,
      lastProgressAt: state.lastProgressAt,
      phases: [...phases],
      elapsedMs:
        running && Number.isFinite(startedMs)
          ? Math.max(0, nowMs - startedMs)
          : (state.lastResult?.durationMs ?? null),
      stalled,
      nextCheckKind:
        !options.enabled || !nextCheckAt
          ? "off"
          : state.consecutiveFailures > 0
            ? "retry"
            : "scheduled",
      retryDelayMinutes:
        state.consecutiveFailures > 0
          ? Math.max(1, Math.round(backoffMs() / 60_000))
          : null,
    };
  };

  const schedule = (delayMs: number): void => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (!options.enabled || stopped) {
      nextCheckAt = null;
      return;
    }
    const wait = Math.max(0, delayMs);
    nextCheckAt = new Date(now().getTime() + wait).toISOString();
    timer = setTimeout(() => {
      timer = null;
      void tick();
    }, wait);
    // A background refresh must never keep the API process alive by itself.
    timer.unref?.();
  };

  const dueInMs = (): number => {
    const reference =
      state.consecutiveFailures > 0 ? state.finishedAt : state.lastSuccessAt;
    if (!reference) return 0;
    const referenceMs = Date.parse(reference);
    if (!Number.isFinite(referenceMs)) return 0;
    const wait = state.consecutiveFailures > 0 ? backoffMs() : intervalMs;
    return Math.max(0, wait - (now().getTime() - referenceMs));
  };

  const runNow = async (
    reason: string,
    runOptions: { force?: boolean; details?: boolean } = {},
  ): Promise<PersonalRefreshResult> => {
    if (!options.enabled) {
      throw new Error(
        "automatic updates are disabled (set NEPSE_AUTO_REFRESH=1 to enable)",
      );
    }
    if (running) {
      throw new Error("an automatic update is already running");
    }
    if (options.isBusy?.()) {
      throw new Error("another import is already running");
    }
    if (!options.provider) {
      const error = new Error("the free-source provider is unavailable");
      phases = [];
      activePhase = null;
      state.phase = "error";
      state.finishedAt = now().toISOString();
      state.lastError = friendlyError(error);
      state.lastOutcome = "failed";
      state.lastAttemptAt = state.finishedAt;
      state.lastFailureAt = state.finishedAt;
      state.phaseStartedAt = null;
      state.consecutiveFailures += 1;
      persist();
      throw error;
    }

    const detailsRequested =
      runOptions.details ?? detailsBootstrapNeeded();

    running = true;
    state.phase = "checking";
    state.reason = reason;
    state.startedAt = now().toISOString();
    state.finishedAt = null;
    state.lastError = null;
    state.lastOutcome = null;
    state.lastAttemptAt = state.startedAt;
    state.firstImportAt = null;
    state.phaseStartedAt = null;
    state.lastProgressAt = null;
    lastProgress = null;
    nextCheckAt = null;
    phases = [];
    activePhase = null;
    let firstImportNotified = false;
    let firstImportNotifiedBeforeSuccess = false;

    const closeActivePhase = (at: string): void => {
      if (!activePhase || activePhase.finishedAt) return;
      activePhase.finishedAt = at;
      const start = Date.parse(activePhase.startedAt);
      const end = Date.parse(at);
      activePhase.durationMs =
        Number.isFinite(start) && Number.isFinite(end)
          ? Math.max(0, end - start)
          : null;
    };
    const beginPhase = (phase: RefreshPhase): void => {
      const at = now().toISOString();
      closeActivePhase(at);
      activePhase = {
        phase,
        startedAt: at,
        finishedAt: null,
        durationMs: null,
      };
      phases.push(activePhase);
      state.phase = phase;
      state.phaseStartedAt = at;
    };
    /**
     * The archive + bulk import has finished. Caches may now be invalidated
     * while the slow details pass keeps running; the UI can say that prices
     * are already visible instead of waiting for the whole run.
     */
    const notifyFirstImport = (at: string): void => {
      if (firstImportNotified) return;
      firstImportNotified = true;
      state.firstImportAt = at;
      try {
        options.onChanged?.();
      } catch {
        // Cache invalidation is best effort; it must never fail the run.
      }
    };
    const finishPhases = (): void => {
      closeActivePhase(now().toISOString());
      activePhase = null;
      state.phaseStartedAt = null;
    };
    beginPhase("checking");

    try {
      const result = await runRefresh({
        dataDir,
        store: options.store,
        provider: options.provider,
        policy: options.policy,
        ...(runOptions.force ? { force: true } : {}),
        includeDetails: detailsRequested,
        onPhase: (phase) => {
          beginPhase(phase);
          // runPersonalRefresh emits "details" immediately after the first
          // import is safely written, before the slow company pass starts.
          if (phase === "details") {
            notifyFirstImport(now().toISOString());
            firstImportNotifiedBeforeSuccess = true;
          }
        },
        onProgress: (line) => {
          lastProgress = line;
          state.lastProgressAt = now().toISOString();
        },
        now: now(),
      });
      const summary = summarize(result, [...phases], detailsRequested);
      finishPhases();
      state.phase = "done";
      state.finishedAt = result.finishedAt;
      state.lastSuccessAt = result.finishedAt;
      state.commit = result.commit;
      state.latestSession = result.archive.totals.latestSession;
      state.lastError = null;
      state.lastFailureAt = null;
      // A cached archive means the remote check itself failed. Prices were
      // still imported, but keep backing off and retry sooner than the normal
      // interval so a recovered connection refreshes the archive promptly.
      state.consecutiveFailures =
        summary.cacheNote !== null
          ? Math.max(1, state.consecutiveFailures + 1)
          : 0;
      state.lastResult = summary;
      state.lastOutcome = summary.outcome;
      state.lastAttemptAt = state.startedAt;
      if (!firstImportNotified) notifyFirstImport(result.finishedAt);
      // The details import writes profiles/fundamentals after the first
      // cache invalidation, so notify once more when it ran. When the whole
      // run completed without an observed details phase, the single success
      // notification above already covers it.
      if (
        firstImportNotifiedBeforeSuccess &&
        detailsRequested &&
        result.detailsSync
      ) {
        try {
          options.onChanged?.();
        } catch {
          // Best effort, as above.
        }
      }
      lastProgress = null;
      state.lastProgressAt = null;
      persist();
      return result;
    } catch (error) {
      finishPhases();
      state.phase = "error";
      state.finishedAt = now().toISOString();
      state.lastError = friendlyError(error);
      state.lastOutcome = "failed";
      state.lastAttemptAt = state.startedAt;
      state.lastFailureAt = state.finishedAt;
      state.consecutiveFailures += 1;
      persist();
      throw error;
    } finally {
      running = false;
      if (scheduleMode === "market") {
        schedule(marketCheckDelay(now(), state.latestSession));
      } else {
        schedule(
          state.consecutiveFailures > 0 ? backoffMs() : intervalMs,
        );
      }
    }
  };

  const tick = async (): Promise<void> => {
    if (!options.enabled || stopped) return;
    if (running) {
      schedule(
        scheduleMode === "market"
          ? marketCheckDelay(now(), state.latestSession)
          : intervalMs,
      );
      return;
    }
    if (options.isBusy?.()) {
      schedule(60_000);
      return;
    }
    if (scheduleMode === "market") {
      if (!isStale(now(), state.latestSession)) {
        schedule(marketCheckDelay(now(), state.latestSession));
        return;
      }
    } else {
      const due = dueInMs();
      if (due > 0) {
        schedule(due);
        return;
      }
    }
    try {
      await runNow("scheduled");
    } catch {
      // The status object carries the failure and the next retry time.
    }
    if (!timer) {
      schedule(
        scheduleMode === "market"
          ? marketCheckDelay(now(), state.latestSession)
          : state.consecutiveFailures > 0
            ? backoffMs()
            : intervalMs,
      );
    }
  };

  return {
    start: () => {
      stopped = false;
      if (!options.enabled || timer) return;
      if (scheduleMode === "market") {
        schedule(
          isStale(now(), state.latestSession)
            ? initialDelayMs
            : marketCheckDelay(now(), state.latestSession),
        );
        return;
      }
      schedule(initialDelayMs);
    },
    stop: () => {
      stopped = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      nextCheckAt = null;
    },
    status,
    runNow,
  };
}
