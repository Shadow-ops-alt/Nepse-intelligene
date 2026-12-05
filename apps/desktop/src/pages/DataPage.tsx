import { useEffect, useRef, useState, type ReactNode } from "react";
import { api } from "../api";
import {
  describeAge,
  nptDate,
  refreshPhaseLabel,
  sessionAgeDays,
  UPDATE_COMMAND,
} from "../lib";
import { useApi, useNow, useRefreshStatus } from "../hooks";
import type {
  Coverage,
  DatasetAvailability,
  ImportHistory,
  ImportPreview,
  ImportResult,
  ImportStatus,
  Meta,
  RefreshStatus,
  RefreshSummary,
} from "../types";
import {
  Badge,
  DataStateBadge,
  formatTimestamp,
  Notice,
  type BadgeTone,
} from "../components/ui";
import "../data-ui.css";

const CAPABILITY_LABELS: Record<string, string> = {
  companyList: "Company master",
  securityList: "Security master",
  sectors: "Sectors",
  indices: "Indices",
  dailyOhlc: "Daily OHLC",
  intradayOhlc: "Intraday OHLC",
  indexHistory: "Index history",
  liveQuotes: "Quotes (end-of-day closes)",
  marketSummary: "Market summary",
  sectorPerformance: "Sector performance",
  floorsheet: "Floorsheet",
  brokerFlows: "Broker flows",
  fundamentals: "Fundamentals",
  fundamentalsHistory: "Fundamentals history",
  corporateActions: "Corporate actions",
  ipos: "IPO pipeline",
  news: "News",
  mutualFundHoldings: "Mutual fund holdings",
};

/** Fields the API now exposes; kept local so this page typechecks alone. */
type DataOutcome = "success" | "partial" | "failed";

interface PhaseTiming {
  phase: string;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
}

interface DataRefreshSummary extends RefreshSummary {
  outcome?: "success" | "partial";
  durationMs?: number;
  phases?: PhaseTiming[];
  detailsIncluded?: boolean;
  detailsSynced?: boolean;
  warningMessages?: string[];
}

interface DataRefreshStatus extends RefreshStatus {
  lastOutcome?: DataOutcome | null;
  lastAttemptAt?: string | null;
  lastFailureAt?: string | null;
  firstImportAt?: string | null;
  phaseStartedAt?: string | null;
  lastProgressAt?: string | null;
  phases?: PhaseTiming[];
  elapsedMs?: number | null;
  stalled?: boolean;
  nextCheckKind?: "scheduled" | "retry" | "off";
  retryDelayMinutes?: number | null;
}

const PHASE_STEPS = [
  { label: "Archive", hint: "check the public archive" },
  { label: "Market data", hint: "indices, floorsheet, news, IPOs" },
  { label: "Price import", hint: "write prices and quotes" },
  { label: "Profiles", hint: "company profiles and fundamentals" },
] as const;

function isoToday(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

function defaultFrom(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  local.setFullYear(local.getFullYear() - 5);
  return local.toISOString().slice(0, 10);
}

function statusTone(status: string): BadgeTone {
  if (status === "ok") return "good";
  if (status === "partial") return "warn";
  if (status === "failed") return "bad";
  return "info";
}

function classificationTone(
  classification: string | null | undefined,
): BadgeTone {
  if (classification === "VERIFIED") return "good";
  if (classification === "UNVERIFIED") return "warn";
  if (classification === "DERIVED") return "info";
  if (classification === "DEMO") return "bad";
  return "neutral";
}

function classificationLabel(
  classification: string | null | undefined,
): string {
  if (classification === "VERIFIED") return "verified";
  if (classification === "UNVERIFIED") return "unofficial";
  if (classification === "DERIVED") return "derived";
  if (classification === "DEMO") return "demo";
  return "missing";
}

function plural(count: number, one: string, many: string): string {
  return `${count.toLocaleString()} ${count === 1 ? one : many}`;
}

function formatDuration(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return "—";
  if (ms < 1_000) return "<1 s";
  const seconds = Math.round(ms / 1_000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) {
    return rest > 0 ? `${minutes} min ${rest} s` : `${minutes} min`;
  }
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

function formatRelative(
  value: string | null | undefined,
  nowMs: number,
): string {
  if (!value) return "not yet";
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return value;
  const diff = ms - nowMs;
  const abs = Math.abs(diff);
  if (abs < 45_000) return diff < 0 ? "just now" : "in a moment";
  const minutes = Math.round(abs / 60_000);
  if (minutes < 60) {
    return diff < 0 ? `${minutes} min ago` : `in ${minutes} min`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) return diff < 0 ? `${hours} h ago` : `in ${hours} h`;
  const days = Math.round(hours / 24);
  return diff < 0 ? `${days} d ago` : `in ${days} d`;
}

function stepOfPhase(
  phase: string,
  entries: PhaseTiming[],
  index: number,
): number {
  if (phase === "checking" || phase === "archive") return 0;
  if (phase === "bulk") return 1;
  if (phase === "details") return 3;
  if (phase === "sync") {
    const detailsAt = entries.findIndex((entry) => entry.phase === "details");
    return detailsAt >= 0 && index > detailsAt ? 3 : 2;
  }
  return 0;
}

function groupPhases(entries: PhaseTiming[]): PhaseTiming[][] {
  const groups: PhaseTiming[][] = [[], [], [], []];
  entries.forEach((entry, index) => {
    groups[stepOfPhase(entry.phase, entries, index)]!.push(entry);
  });
  return groups;
}

function currentStep(entries: PhaseTiming[], phase: string): number {
  if (entries.length === 0) {
    if (phase === "bulk") return 1;
    if (phase === "sync") return 2;
    if (phase === "details") return 3;
    return 0;
  }
  const index = entries.length - 1;
  return stepOfPhase(entries[index]!.phase, entries, index);
}

type StepState = "done" | "active" | "failed" | "pending" | "skipped";

function stepState(
  index: number,
  refresh: DataRefreshStatus,
  entries: PhaseTiming[],
): StepState {
  const active = currentStep(entries, refresh.phase);
  const summary = refresh.lastResult as DataRefreshSummary | null;
  if (refresh.running) {
    if (index < active) return "done";
    if (index === active) return "active";
    return "pending";
  }
  const group = groupPhases(entries)[index] ?? [];
  if (refresh.lastOutcome === "failed" && index === active) return "failed";
  if (
    index === 3 &&
    group.length > 0 &&
    summary?.detailsIncluded &&
    summary?.detailsSynced === false
  ) {
    return "failed";
  }
  if (group.some((entry) => entry.finishedAt)) return "done";
  if (index === 3 && summary?.detailsIncluded === false) return "skipped";
  if (
    (refresh.lastOutcome === "success" || refresh.lastOutcome === "partial") &&
    group.length === 0
  ) {
    return "skipped";
  }
  return "pending";
}

function stepMeta(
  index: number,
  state: StepState,
  refresh: DataRefreshStatus,
  entries: PhaseTiming[],
  nowMs: number,
): string {
  const group = groupPhases(entries)[index] ?? [];
  if (state === "active") {
    const started = refresh.phaseStartedAt
      ? Date.parse(refresh.phaseStartedAt)
      : NaN;
    return Number.isFinite(started)
      ? `running · ${formatDuration(nowMs - started)}`
      : "running";
  }
  if (state === "done") {
    const duration = group.reduce(
      (sum, entry) => sum + (entry.durationMs ?? 0),
      0,
    );
    return duration > 0 ? `done · ${formatDuration(duration)}` : "done";
  }
  if (state === "failed") return "failed";
  if (state === "skipped") return index === 3 ? "not requested" : "not run";
  return "waiting";
}

function describeTriggerError(raw: string): string {
  if (/409|already running|already active/i.test(raw)) {
    return "Another import is already running. This page will update when it finishes.";
  }
  if (/403|free edition/i.test(raw)) {
    return "Updates run in the Free Edition. This build cannot fetch the public archive.";
  }
  if (/disabled/i.test(raw)) {
    return "Automatic updates are turned off. Turn them on before retrying.";
  }
  return raw.replace(/^\d{3}:\s*/, "");
}

function isMobileShell(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("mobile-shell")
  );
}

function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="data-skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <span key={index} />
      ))}
    </div>
  );
}

function Panel({
  title,
  subtitle,
  action,
  children,
  className = "",
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`data-panel ${className}`.trim()}>
      <header className="data-panel-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Fact({
  label,
  value,
  title,
}: {
  label: string;
  value: ReactNode;
  title?: string;
}) {
  return (
    <div title={title}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function statusTitle(
  refresh: DataRefreshStatus | null,
  loading: boolean,
): string {
  if (!refresh) {
    return loading ? "Reading update status" : "Update status unavailable";
  }
  if (!refresh.enabled) return "Automatic updates are off";
  if (refresh.running) {
    if (refresh.phase === "details") return "Refreshing company profiles";
    if (refresh.phase === "sync") return "Importing market data";
    return "Checking for updates";
  }
  if (refresh.lastError) return "Update failed";
  if (refresh.lastOutcome === "partial") return "Up to date, with warnings";
  if (refresh.lastSuccessAt) return "Up to date";
  return "Waiting for the first check";
}

function statusToneName(
  refresh: DataRefreshStatus | null,
): "neutral" | "good" | "info" | "warn" | "bad" {
  if (!refresh) return "neutral";
  if (!refresh.enabled) return "neutral";
  if (refresh.running) return "info";
  if (refresh.lastError) return "bad";
  if (refresh.lastOutcome === "partial") return "warn";
  if (refresh.lastSuccessAt) return "good";
  return "neutral";
}

function scheduleText(refresh: DataRefreshStatus): string {
  if (refresh.scheduleMode === "market") {
    return "on launch and after the NEPSE close";
  }
  const minutes = refresh.intervalMinutes;
  return `on launch and every ${
    minutes >= 60 ? `${Math.round(minutes / 60)} hours` : `${minutes} minutes`
  }`;
}

function statusSubtitle(
  refresh: DataRefreshStatus | null,
  nowMs: number,
): string {
  if (!refresh) {
    return "The local API did not answer. Stored data is still usable; retry the status check or start an update.";
  }
  if (!refresh.enabled) {
    return "This build does not fetch the public archive. Use the offline CSV import below, or launch the Free Edition.";
  }
  if (refresh.running) {
    return `${refreshPhaseLabel(refresh.phase)}…`;
  }
  if (refresh.lastError) {
    const good = refresh.lastSuccessAt
      ? `The last good import was ${formatRelative(refresh.lastSuccessAt, nowMs)}.`
      : "No import has completed yet.";
    return `${good} The app will retry automatically.`;
  }
  if (refresh.lastOutcome === "partial") {
    const issues =
      (refresh.lastResult?.bulkFailures ?? 0) +
      (refresh.lastResult?.detailsFailures ?? 0);
    if (issues > 0) {
      return `Prices and market data were imported. ${plural(
        issues,
        "source issue was",
        "source issues were",
      )} recorded; see the last import below.`;
    }
    return "Prices and market data were imported, but part of the update used cached data or a slower pass did not finish. See the last import below.";
  }
  if (refresh.lastSuccessAt) {
    return `Last check ${formatRelative(
      refresh.lastSuccessAt,
      nowMs,
    )}. The app checks ${scheduleText(refresh)}.`;
  }
  return `The app checks the public archive ${scheduleText(
    refresh,
  )}, then imports new end-of-day sessions.`;
}

function DatasetHealthPanel({
  coverage,
  loading,
}: {
  coverage: Coverage | null;
  loading: boolean;
}) {
  const datasets = coverage?.datasets ?? [];
  const available = datasets.filter((dataset) => dataset.available).length;
  const derived = datasets.filter(
    (dataset) => dataset.classification === "DERIVED",
  ).length;
  const missing = datasets.filter(
    (dataset) => dataset.classification === "MISSING",
  ).length;
  const sorted = [...datasets].sort(
    (a, b) =>
      Number(b.available) - Number(a.available) ||
      a.capability.localeCompare(b.capability),
  );

  function sessionLabel(dataset: DatasetAvailability): string {
    if (dataset.session === "eod") return "end-of-day";
    if (dataset.session === "static") return "reference";
    return "—";
  }

  function basis(dataset: DatasetAvailability): {
    label: string;
    tone: BadgeTone;
  } {
    if (dataset.classification === "DERIVED") {
      return { label: "derived", tone: "info" };
    }
    if (dataset.classification === "MISSING") {
      return { label: "missing", tone: "neutral" };
    }
    if (dataset.classification === "DEMO") {
      return { label: "demo", tone: "bad" };
    }
    return { label: "source", tone: "good" };
  }

  return (
    <Panel
      title="Dataset health"
      subtitle="What is stored in this database, separate from what the source could publish."
      action={
        datasets.length > 0 ? (
          <Badge tone={missing > 0 ? "warn" : "good"}>
            {available}/{datasets.length} stored
          </Badge>
        ) : undefined
      }
    >
      {loading && !coverage ? (
        <SkeletonRows rows={6} />
      ) : !coverage ? (
        <p className="data-empty">
          Dataset coverage is unavailable. The rest of this page still works.
        </p>
      ) : datasets.length > 0 ? (
        <>
          <div className="data-dataset-summary">
            <span>
              <strong>{available}</strong> stored
            </span>
            <span>
              <strong>{derived}</strong> derived
            </span>
            <span>
              <strong>{missing}</strong> missing
            </span>
            <span>
              <strong>{datasets.length - available}</strong> unavailable
            </span>
          </div>
          <ul className="data-datasets">
            {sorted.map((dataset) => {
              const kind = basis(dataset);
              return (
                <li
                  className={`data-dataset ${
                    dataset.available ? "is-on" : ""
                  }`}
                  key={dataset.capability}
                >
                  <div className="data-dataset-name">
                    <strong>
                      {CAPABILITY_LABELS[dataset.capability] ??
                        dataset.capability}
                    </strong>
                    <span>
                      {dataset.note ??
                        dataset.unavailableReason ??
                        (dataset.implemented
                          ? "Provider implements this dataset."
                          : "Provider does not implement this dataset.")}
                    </span>
                  </div>
                  <div className="data-dataset-meta">
                    <span className="data-dataset-meta-label">Session</span>
                    {sessionLabel(dataset)}
                  </div>
                  <div className="data-dataset-meta">
                    <span className="data-dataset-meta-label">Basis</span>
                    <Badge tone={kind.tone}>{kind.label}</Badge>
                  </div>
                  <div className="data-dataset-meta">
                    <span className="data-dataset-meta-label">Stored</span>
                    <Badge tone={dataset.available ? "good" : "neutral"}>
                      {dataset.available ? "yes" : "no"}
                    </Badge>
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="data-fine">
            Source = published by the public pages. Derived = computed from
            stored end-of-day closes. Missing = not published by this source
            and never filled with mock or inferred values.
          </p>
        </>
      ) : (
        <div className="chips">
          {[...coverage.available, ...coverage.missing].map((capability) => {
            const isAvailable = coverage.available.includes(capability);
            return (
              <span
                key={capability}
                className={`chip ${isAvailable ? "chip-on" : "chip-off"}`}
                title={
                  isAvailable
                    ? "Implemented by this provider; check the dataset rows for stored data"
                    : "Not implemented by this provider"
                }
              >
                {CAPABILITY_LABELS[capability] ?? capability}
              </span>
            );
          })}
        </div>
      )}
    </Panel>
  );
}

function SnapshotPanel({
  meta,
  summary,
  title = "Local database",
}: {
  meta: Meta;
  summary: DataRefreshSummary | null;
  title?: string;
}) {
  const session = nptDate(meta.dataState.lastAsOf);
  const ageDays = sessionAgeDays(meta.dataState.lastAsOf);
  return (
    <Panel
      title={title}
      subtitle={`${
        meta.edition === "free" ? "Free Edition" : "Licensed edition"
      } · end-of-day data`}
      action={
        <DataStateBadge
          state={meta.dataState.state}
          classification={meta.dataState.classification}
        />
      }
    >
      <div className="data-metrics">
        <div>
          <span>Companies</span>
          <strong>{meta.store.companies.toLocaleString()}</strong>
        </div>
        <div>
          <span>Candles</span>
          <strong>{meta.store.candles.toLocaleString()}</strong>
        </div>
        <div>
          <span>Quotes</span>
          <strong>{meta.store.quotes.toLocaleString()}</strong>
        </div>
        <div>
          <span>Latest session</span>
          <strong>{session ?? "—"}</strong>
        </div>
      </div>
      <p className="data-fine">
        {ageDays === null
          ? "No stored session date is available."
          : `Stored session is ${describeAge(ageDays)}.`}{" "}
        Quotes are end-of-day closes, not live prices.
        {summary?.latestSession && summary.latestSession !== session
          ? ` The last import reported session ${summary.latestSession}.`
          : ""}
      </p>
    </Panel>
  );
}

function SourcePanel({ meta }: { meta: Meta }) {
  return (
    <Panel
      title="Source"
      subtitle="Where this data comes from."
      action={
        <Badge tone={classificationTone(meta.dataState.classification)}>
          {classificationLabel(meta.dataState.classification)}
        </Badge>
      }
    >
      {meta.provider ? (
        <dl className="data-facts">
          <Fact label="Provider" value={meta.provider.name} />
          <Fact label="Reliability" value={meta.provider.reliability} />
          <Fact
            label="Production ready"
            value={
              <Badge tone={meta.provider.productionReady ? "good" : "warn"}>
                {meta.provider.productionReady ? "yes" : "no"}
              </Badge>
            }
          />
          <Fact
            label="Mode"
            value={meta.edition === "free" ? "Free Edition" : "Licensed"}
          />
        </dl>
      ) : (
        <p className="data-empty">
          {meta.providerError ?? "No provider is configured."}
        </p>
      )}
      <p className="data-fine">
        The archive is unofficial: figures are scraped from public NEPSE and
        ShareSansar pages and imported as unverified. Verify against NEPSE
        before trading.
      </p>
    </Panel>
  );
}

function LimitsPanel() {
  return (
    <Panel
      title="Known limits"
      subtitle="What this data cannot support, stated plainly."
    >
      <ul className="data-limits">
        <li>
          No audited fundamentals history; key ratios are the latest values the
          public pages display.
        </li>
        <li>
          No historical floorsheet or broker-flow archive; only the latest
          public trading day is stored.
        </li>
        <li>
          No historical intraday archive; session-only candles can be built
          from live snapshots while the app is open.
        </li>
        <li>
          No mutual-fund portfolio holdings; only the published NAV series.
        </li>
        <li>
          No corporate-action adjustment; long-window indicators are flagged.
        </li>
        <li>
          No delisted-securities history, so backtests are
          survivorship-biased.
        </li>
        <li>Free sources can change or disappear without notice.</li>
        <li>
          Redistribution rights for the public web sources are not granted; do
          not publish a database containing this data.
        </li>
      </ul>
    </Panel>
  );
}

export function DataPage({
  meta,
  onDataChanged,
}: {
  meta: Meta | null;
  onDataChanged?: () => void;
}) {
  const [mobileShell] = useState(isMobileShell);
  const coverageState = useApi<Coverage>("/api/coverage");
  // The phone shell does not import CSVs or keep a desktop import history.
  const importState = useApi<ImportStatus>(
    mobileShell ? null : "/api/import/status",
  );
  const historyState = useApi<ImportHistory>(
    mobileShell ? null : "/api/import/history",
  );
  const refreshState = useRefreshStatus(!mobileShell);
  const refresh = (refreshState.data ??
    (meta?.refresh as DataRefreshStatus | undefined) ??
    null) as DataRefreshStatus | null;
  const summary = (refresh?.lastResult as DataRefreshSummary | null) ?? null;
  const nowMs = useNow(15_000);
  const [from, setFrom] = useState(defaultFrom);
  const [to, setTo] = useState(isoToday);
  const [busy, setBusy] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [triggering, setTriggering] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // A later automatic success clears a stale manual-retry error.
  useEffect(() => {
    if (refresh?.lastSuccessAt || refresh?.running) setRefreshError(null);
  }, [refresh?.lastSuccessAt, refresh?.running]);

  // Reload the coverage and import tables when the first import lands, not
  // only when the whole run (including the slow profile pass) finishes. This
  // is what makes newly imported prices visible while profiles still update.
  const refreshKeyRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const key = `${refresh?.firstImportAt ?? ""}|${
      refresh?.lastSuccessAt ?? ""
    }`;
    if (refreshKeyRef.current === undefined) {
      refreshKeyRef.current = key;
      return;
    }
    if (
      key !== refreshKeyRef.current &&
      (refresh?.firstImportAt || refresh?.lastSuccessAt)
    ) {
      coverageState.reload();
      importState.reload();
      historyState.reload();
      onDataChanged?.();
    }
    refreshKeyRef.current = key;
  }, [
    refresh?.firstImportAt,
    refresh?.lastSuccessAt,
    coverageState.reload,
    importState.reload,
    historyState.reload,
    onDataChanged,
  ]);

  const importStatus = importState.data;
  const history = historyState.data?.entries ?? [];
  const coverage = coverageState.data;

  async function copyPath() {
    if (!importStatus) return;
    try {
      await navigator.clipboard.writeText(importStatus.dataDir);
      setCopied(true);
      setTimeout(() => setCopied(false), 1_500);
    } catch {
      setCopied(false);
    }
  }

  async function triggerRefresh(force: boolean, details = false) {
    setTriggering(true);
    setRefreshError(null);
    // The API acknowledges a run with 202 immediately. If it does not answer,
    // clear the "Starting…" state instead of leaving the page stuck.
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      await api("/api/refresh/run", {
        method: "POST",
        signal: controller.signal,
        body: JSON.stringify({
          ...(force ? { force: true } : {}),
          ...(details ? { details: true } : {}),
        }),
      });
      refreshState.reload();
    } catch (cause) {
      const raw =
        cause instanceof Error && cause.name === "AbortError"
          ? "The local API did not answer within 15 seconds. Check that the app is still running, then retry."
          : cause instanceof Error
            ? cause.message
            : String(cause);
      setRefreshError(describeTriggerError(raw));
    } finally {
      window.clearTimeout(timeout);
      setTriggering(false);
    }
  }

  async function runPreview() {
    setPreviewing(true);
    setError(null);
    setPreview(null);
    try {
      const response = await api<ImportPreview>(
        `/api/import/preview?from=${encodeURIComponent(
          from,
        )}&to=${encodeURIComponent(to)}`,
      );
      setPreview(response);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPreviewing(false);
    }
  }

  async function runImport() {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const response = await api<ImportResult>("/api/import/run", {
        method: "POST",
        body: JSON.stringify({ from, to }),
      });
      setResult(response);
      coverageState.reload();
      importState.reload();
      historyState.reload();
      onDataChanged?.();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
      historyState.reload();
    } finally {
      setBusy(false);
    }
  }

  if (!meta) {
    return (
      <div className="data-page">
        <section className="data-status data-status-neutral">
          <p className="data-eyebrow">Data &amp; updates</p>
          <h1 className="data-title">Reading the local database</h1>
          <p className="data-subtitle">
            Opening the store and the latest import status.
          </p>
          <SkeletonRows rows={4} />
        </section>
        <div className="data-layout">
          <div className="data-column">
            <Panel title="Last import">
              <SkeletonRows rows={4} />
            </Panel>
            <Panel title="Dataset health">
              <SkeletonRows rows={6} />
            </Panel>
          </div>
          <aside className="data-column">
            <Panel title="Local database">
              <SkeletonRows rows={4} />
            </Panel>
            <Panel title="Source">
              <SkeletonRows rows={3} />
            </Panel>
          </aside>
        </div>
      </div>
    );
  }

  const timeline =
    refresh?.phases && refresh.phases.length > 0
      ? refresh.phases
      : (summary?.phases ?? []);
  const activeStep = refresh
    ? currentStep(timeline, refresh.phase)
    : 0;
  const progressPercent =
    refresh?.phase === "done"
      ? 100
      : refresh?.phase === "error"
        ? Math.round((activeStep / PHASE_STEPS.length) * 100)
        : Math.min(
            95,
            Math.round(((activeStep + 0.35) / PHASE_STEPS.length) * 100),
          );
  const actionsDisabled =
    triggering ||
    refresh?.running === true ||
    (refresh ? !refresh.enabled : meta.edition !== "free");

  if (mobileShell) {
    return (
      <div className="data-page data-page-mobile">
        <SnapshotPanel meta={meta} summary={summary} title="Snapshot" />
        <DatasetHealthPanel
          coverage={coverage}
          loading={coverageState.loading}
        />
        <Panel
          title="Offline limits"
          subtitle="This build runs from a data pack, not a live feed."
        >
          <ul className="data-limits">
            <li>
              Market pages read the bundled snapshot. The Live market page
              reads ShareSansar when the phone is online and keeps the last
              values with a warning when it cannot.
            </li>
            <li>
              No intraday history, backtests or archive imports on the phone.
            </li>
            <li>
              Update the pack from the app menu (⋮) → Check for data updates.
            </li>
          </ul>
        </Panel>
        <SourcePanel meta={meta} />
        <LimitsPanel />
      </div>
    );
  }

  const tone = statusToneName(refresh);
  const canRun = !actionsDisabled;

  return (
    <div className="data-page">
      <section
        className={`data-status data-status-${tone}`}
        aria-busy={refresh?.running === true}
      >
        <div className="data-status-top">
          <div className="data-status-copy">
            <h1 className="data-title">
              {statusTitle(refresh, refreshState.loading)}
            </h1>
            <p className="data-subtitle" role="status" aria-live="polite">
              {!refresh && refreshState.loading
                ? "Reading the latest import status…"
                : statusSubtitle(refresh, nowMs)}
            </p>
          </div>
          <div className="data-status-actions">
            <button
              className="button"
              disabled={!canRun}
              onClick={() => void triggerRefresh(false)}
              title={
                refresh && !refresh.enabled
                  ? "Automatic updates are off in this build"
                  : "Check the public archive and import new sessions"
              }
            >
              {refresh?.running
                ? "Updating…"
                : triggering
                  ? "Starting…"
                  : refresh?.lastError
                    ? "Retry now"
                    : "Check for updates"}
            </button>
          </div>
        </div>

        <details className="data-advanced">
          <summary>Advanced update options</summary>
          <div className="data-advanced-body">
            <button
              className="button button-ghost"
              disabled={!canRun}
              onClick={() => void triggerRefresh(false, true)}
              title="Also fetch company profiles, fundamentals and company events from the public pages. This slower pass can take 10 to 25 minutes; prices are imported first."
            >
              Company profiles
            </button>
            <button
              className="button button-ghost button-small"
              disabled={!canRun}
              onClick={() => void triggerRefresh(true)}
              title="Download the archive again even when its commit has not changed"
            >
              Re-download archive
            </button>
            <p className="data-action-note">
              Prices, indices, floorsheet, news and IPOs import first. The
              company profile and fundamentals pass is slower (10–25 minutes)
              and can be run separately.
            </p>
          </div>
        </details>

        {refresh?.running && (
          <>
            <div className="data-progress" aria-hidden="true">
              <span style={{ width: `${progressPercent}%` }} />
            </div>
            <div className="data-progress-note">
              <span>
                {refresh.lastProgress ??
                  refreshPhaseLabel(refresh.phase)}
              </span>
              <span>{formatDuration(refresh.elapsedMs)}</span>
            </div>
            {refresh.stalled && (
              <p className="data-stalled">
                No progress reported for a while.{" "}
                {refresh.phase === "details"
                  ? "The company-profile pass can take 10–25 minutes; prices and market data are already visible when the price-import step is done."
                  : "The update may be waiting on the network. The last good data stays visible and the app will retry automatically."}
              </p>
            )}
          </>
        )}

        {!refresh && refreshState.loading ? (
          <SkeletonRows rows={4} />
        ) : (
          <>
            <dl className="data-status-facts">
              <Fact
                label="Last check"
                value={formatRelative(
                  refresh?.lastAttemptAt ?? refresh?.lastSuccessAt,
                  nowMs,
                )}
                title={
                  refresh?.lastAttemptAt
                    ? formatTimestamp(refresh.lastAttemptAt)
                    : refresh?.lastSuccessAt
                      ? formatTimestamp(refresh.lastSuccessAt)
                      : undefined
                }
              />
              <Fact
                label="Last success"
                value={formatRelative(refresh?.lastSuccessAt, nowMs)}
                title={
                  refresh?.lastSuccessAt
                    ? formatTimestamp(refresh.lastSuccessAt)
                    : undefined
                }
              />
              <Fact
                label="Next check"
                value={
                  !refresh || !refresh.enabled
                    ? "off"
                    : refresh.nextCheckAt
                      ? `${formatRelative(refresh.nextCheckAt, nowMs)}${
                          refresh.nextCheckKind === "retry" ? " · retry" : ""
                        }`
                      : refresh.running
                        ? "after this run"
                        : "soon"
                }
                title={
                  refresh?.nextCheckAt
                    ? formatTimestamp(refresh.nextCheckAt)
                    : undefined
                }
              />
              <Fact
                label="Latest session"
                value={
                  refresh?.latestSession ??
                  nptDate(meta.dataState.lastAsOf) ??
                  "—"
                }
              />
              <Fact
                label="Prices visible"
                value={formatRelative(
                  refresh?.firstImportAt ?? refresh?.lastSuccessAt,
                  nowMs,
                )}
                title={
                  refresh?.firstImportAt
                    ? `Imported at ${formatTimestamp(refresh.firstImportAt)}`
                    : undefined
                }
              />
            </dl>

            <ol className="data-steps">
              {PHASE_STEPS.map((step, index) => {
                const state = refresh
                  ? stepState(index, refresh, timeline)
                  : "pending";
                return (
                  <li
                    className={`data-step is-${state}`}
                    key={step.label}
                    title={step.hint}
                  >
                    <span className="data-step-label">
                      <span className="data-step-dot" />
                      {step.label}
                    </span>
                    <span className="data-step-meta">
                      {refresh
                        ? stepMeta(index, state, refresh, timeline, nowMs)
                        : "waiting"}
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        )}

        {refresh?.running && refresh.firstImportAt && (
          <Notice tone="info">
            <strong>Prices and market data are already visible.</strong> The
            slower company-profile pass is still running. You can keep using
            the app; this page will update when it finishes.
          </Notice>
        )}

        {!refresh?.running && refresh?.lastError && (
          <Notice tone="error">
            <strong>{refresh.lastError}</strong>
            {refresh.nextCheckAt && (
              <>
                {" "}
                Next automatic retry{" "}
                {formatRelative(refresh.nextCheckAt, nowMs)}.
              </>
            )}
            {refresh.lastSuccessAt && (
              <>
                {" "}
                Your last good data from{" "}
                {formatTimestamp(refresh.lastSuccessAt)} is still visible.
              </>
            )}
          </Notice>
        )}

        {!refresh?.running &&
          !refresh?.lastError &&
          summary?.cacheNote && <Notice tone="warn">{summary.cacheNote}</Notice>}

        {!refresh?.running &&
          !refresh?.lastError &&
          refresh?.lastOutcome === "partial" && (
            <Notice tone="warn">
              <strong>The import completed with source warnings.</strong> Prices
              were written; failed sources are listed under the last import.
              The app will try again on the next check.
            </Notice>
          )}

        {!refresh?.enabled && refresh && (
          <Notice tone="warn">
            {meta.edition === "free" ? (
              <>
                Automatic updates are turned off. Set{" "}
                <code>NEPSE_AUTO_REFRESH=1</code> before launching the app to
                turn them back on, or use the offline CSV import below.
              </>
            ) : (
              <>
                This is the Licensed edition, so background updates are off.
                Use the offline CSV import below, or launch a Free Edition
                build.
              </>
            )}
          </Notice>
        )}

        {refreshError && (
          <Notice tone="error">
            {refreshError}{" "}
            <button
              className="linklike"
              onClick={() => void triggerRefresh(false)}
            >
              Try again
            </button>
          </Notice>
        )}

        {refreshState.error && refresh && (
          <p className="data-fine data-stale">
            Status may be stale: {refreshState.error}.{" "}
            {refreshState.updatedAt
              ? `Last read ${formatRelative(
                  new Date(refreshState.updatedAt).toISOString(),
                  nowMs,
                )}.`
              : ""}{" "}
            <button className="linklike" onClick={refreshState.reload}>
              Retry status
            </button>
          </p>
        )}

        {!refresh && !refreshState.loading && (
          <p className="data-fine data-stale">
            The status endpoint did not answer. You can still start a check
            with the button above, or retry the status read.{" "}
            <button className="linklike" onClick={refreshState.reload}>
              Retry status
            </button>
          </p>
        )}
      </section>

      <div className="data-layout">
        <div className="data-column">
          <Panel
            title="Last import"
            subtitle="What the most recent completed run wrote."
            action={
              summary ? (
                <Badge
                  tone={summary.outcome === "partial" ? "warn" : "good"}
                >
                  {summary.outcome === "partial" ? "partial" : "complete"}
                </Badge>
              ) : undefined
            }
          >
            {!summary ? (
              <p className="data-empty">
                No completed import yet. The first automatic check fills the
                database; you can also start one above.
              </p>
            ) : (
              <>
                <dl className="data-facts">
                  <Fact
                    label="Finished"
                    value={formatTimestamp(summary.finishedAt)}
                  />
                  <Fact
                    label="Duration"
                    value={formatDuration(summary.durationMs)}
                  />
                  <Fact
                    label="Session"
                    value={summary.latestSession ?? "—"}
                  />
                  <Fact
                    label="Companies"
                    value={summary.companies.toLocaleString()}
                  />
                  <Fact
                    label="Candles"
                    value={summary.candles.toLocaleString()}
                  />
                  <Fact
                    label="Quotes"
                    value={summary.quotes.toLocaleString()}
                  />
                  <Fact
                    label="Profiles"
                    value={
                      summary.detailsIncluded
                        ? summary.detailsSynced
                          ? "imported"
                          : "did not finish"
                        : "not requested"
                    }
                  />
                  <Fact
                    label="Archive commit"
                    value={
                      <code className="data-inline-code">
                        {summary.commit ? summary.commit.slice(0, 10) : "—"}
                      </code>
                    }
                    title={summary.commit}
                  />
                </dl>

                {summary.bulkFailures > 0 && (
                  <p className="data-fine">
                    {plural(
                      summary.bulkFailures,
                      "public web request failed",
                      "public web requests failed",
                    )}
                    . The archive import still completed; details are in the
                    source report.
                  </p>
                )}
                {summary.warningMessages?.some((warning) =>
                  /public web datasets unavailable/i.test(warning),
                ) && (
                  <p className="data-fine">
                    The public market datasets (indices, floorsheet, news,
                    IPOs) were unavailable. Prices from the archive were still
                    imported.
                  </p>
                )}
                {summary.detailsIncluded && !summary.detailsSynced && (
                  <p className="data-fine">
                    Company profiles were requested but did not finish. Prices
                    and market data were still imported and remain usable.
                  </p>
                )}
                {(summary.quarantinedCandles ?? 0) > 0 && (
                  <p className="data-fine">
                    {plural(
                      summary.quarantinedCandles ?? 0,
                      "suspicious candle row was",
                      "suspicious candle rows were",
                    )}{" "}
                    quarantined before import.
                  </p>
                )}

                {summary.warnings > 0 && (
                  <details className="data-warnings">
                    <summary>
                      {plural(summary.warnings, "warning", "warnings")} recorded
                    </summary>
                    <ul>
                      {(summary.warningMessages ?? []).map((warning, index) => (
                        <li key={`${index}-${warning}`}>{warning}</li>
                      ))}
                    </ul>
                    {summary.warnings >
                      (summary.warningMessages?.length ?? 0) && (
                      <p className="data-fine">
                        {summary.warnings -
                          (summary.warningMessages?.length ?? 0)}{" "}
                        more warning(s) are in the reports folder.
                      </p>
                    )}
                  </details>
                )}

                {summary.backupPath && (
                  <p className="data-fine">
                    Safety backup:{" "}
                    <code className="data-inline-code">
                      {summary.backupPath}
                    </code>
                  </p>
                )}
              </>
            )}
          </Panel>

          <DatasetHealthPanel
            coverage={coverage}
            loading={coverageState.loading}
          />

          <details className="data-panel data-disclosure data-desktop-only">
            <summary>
              <span>Offline CSV import (fallback)</span>
              <span className="data-summary-meta">
                {importStatus?.canImport
                  ? "Free Edition"
                  : "import disabled"}
              </span>
            </summary>
            <div className="data-disclosure-body">
              {importState.loading && !importStatus ? (
                <SkeletonRows rows={5} />
              ) : !importStatus ? (
                <p className="data-empty">
                  Import status is unavailable.{" "}
                  {importState.error ?? "Check the local API."}{" "}
                  <button className="linklike" onClick={importState.reload}>
                    Retry
                  </button>
                </p>
              ) : (
                <>
                  <p className="data-fine">
                    Automatic updates are the normal path. Use this only when
                    you are offline or need to import operator-supplied CSVs.
                    Put the files in the data folder, then preview or run the
                    import. Minimum useful set:{" "}
                    <code>companies.csv</code> plus{" "}
                    <code>ohlc/&lt;SYMBOL&gt;.csv</code>.
                  </p>

                  {!importStatus.ready && (
                    <Notice tone="warn">
                      Still missing:{" "}
                      {importStatus.missing.map((item) => (
                        <code key={item}>{item}</code>
                      ))}
                      . Add those files to <code>{importStatus.dataDir}</code>,
                      press <strong>Refresh</strong>, then run the import.
                    </Notice>
                  )}

                  <dl className="data-facts">
                    <Fact
                      label="Data directory"
                      value={
                        <>
                          <code className="data-inline-code">
                            {importStatus.dataDir}
                          </code>
                          <button
                            className="button button-ghost button-small"
                            onClick={() => void copyPath()}
                          >
                            {copied ? "Copied" : "Copy path"}
                          </button>
                        </>
                      }
                    />
                    <Fact label="OHLC files" value={importStatus.ohlc.length} />
                    <Fact
                      label="Index files"
                      value={importStatus.indices.length}
                    />
                    <Fact
                      label="Last import"
                      value={
                        meta.store.lastFetchedAt
                          ? formatTimestamp(meta.store.lastFetchedAt)
                          : "never"
                      }
                    />
                  </dl>

                  <div className="file-list">
                    {importStatus.files.map((file) => (
                      <div className="file-row" key={file.name}>
                        <span>
                          <code>{file.name}</code>
                          {file.required && (
                            <span className="req">required</span>
                          )}
                        </span>
                        <Badge
                          tone={
                            file.exists
                              ? "good"
                              : file.required
                                ? "bad"
                                : "neutral"
                          }
                        >
                          {file.exists
                            ? `${(file.bytes / 1024).toFixed(1)} KB`
                            : file.required
                              ? "missing"
                              : "optional"}
                        </Badge>
                      </div>
                    ))}
                  </div>

                  <p className="data-fine">
                    OHLC files detected:{" "}
                    {importStatus.ohlc.length > 0
                      ? importStatus.ohlc
                          .map((name) => name.replace(/\.csv$/i, ""))
                          .slice(0, 12)
                          .join(", ") +
                        (importStatus.ohlc.length > 12 ? " …" : "")
                      : "none yet"}
                  </p>

                  <div className="form-grid import-run">
                    <label>
                      <span>History from</span>
                      <input
                        type="date"
                        value={from}
                        onChange={(event) => setFrom(event.target.value)}
                      />
                    </label>
                    <label>
                      <span>History to</span>
                      <input
                        type="date"
                        value={to}
                        onChange={(event) => setTo(event.target.value)}
                      />
                    </label>
                    <div className="form-actions">
                      <button
                        className="button button-ghost"
                        disabled={
                          busy ||
                          previewing ||
                          !importStatus.canImport ||
                          !importStatus.ready
                        }
                        onClick={() => void runPreview()}
                      >
                        {previewing ? "Validating…" : "Preview (no writes)"}
                      </button>
                      <button
                        className="button"
                        disabled={
                          busy ||
                          previewing ||
                          !importStatus.canImport ||
                          !importStatus.ready
                        }
                        onClick={() => void runImport()}
                      >
                        {busy ? "Importing…" : "Run import"}
                      </button>
                    </div>
                  </div>

                  <p className="data-fine">
                    This reads files already in the folder above and never
                    touches your watchlist, portfolio or notes.
                  </p>

                  {error && <p className="form-error">{error}</p>}

                  {preview && (
                    <Notice tone="info">
                      <strong>Preview — nothing written.</strong>{" "}
                      {preview.preview.companies} companies,{" "}
                      {preview.preview.equitySeries} equity series,{" "}
                      {preview.preview.candleRows} candles,{" "}
                      {preview.preview.quotes} quotes.
                      {preview.preview.gaps.length > 0 && (
                        <>
                          {" "}
                          {preview.preview.gaps.length} possible trading-day
                          gap
                          {preview.preview.gaps.length === 1 ? "" : "s"}{" "}
                          detected (holidays unknown; nothing is filled).
                        </>
                      )}
                      {preview.preview.warnings.length > 0 && (
                        <ul className="limits">
                          {preview.preview.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      )}
                    </Notice>
                  )}

                  {result && (
                    <Notice
                      tone={result.result.status === "ok" ? "info" : "warn"}
                    >
                      Imported {result.result.companies} companies,{" "}
                      {result.result.equitySeries} equity series,{" "}
                      {result.result.candleRows} candles,{" "}
                      {result.result.quotes} quotes.
                      {result.result.failedSymbols.length > 0 && (
                        <>
                          {" "}
                          Skipped: {result.result.failedSymbols.join(", ")}.
                        </>
                      )}
                      {result.result.gaps.length > 0 && (
                        <>
                          {" "}
                          {result.result.gaps.length} possible gap
                          {result.result.gaps.length === 1 ? "" : "s"}{" "}
                          reported.
                        </>
                      )}
                      {result.result.warnings.length > 0 && (
                        <ul className="limits">
                          {result.result.warnings.map((warning) => (
                            <li key={warning}>{warning}</li>
                          ))}
                        </ul>
                      )}
                    </Notice>
                  )}
                </>
              )}
            </div>
          </details>

          <details className="data-panel data-disclosure data-desktop-only">
            <summary>
              <span>Import history</span>
              <span className="data-summary-meta">
                {history.length === 0
                  ? "no runs"
                  : plural(history.length, "run", "runs")}
              </span>
            </summary>
            <div className="data-disclosure-body">
              {historyState.loading && !historyState.data ? (
                <SkeletonRows rows={4} />
              ) : history.length === 0 ? (
                <p className="data-empty">No imports recorded yet.</p>
              ) : (
                <div className="table-scroll">
                  <table className="table">
                    <thead>
                      <tr>
                        <th>Started</th>
                        <th>Status</th>
                        <th className="right">Companies</th>
                        <th className="right">Candles</th>
                        <th className="right">Quotes</th>
                        <th className="right">Failed</th>
                        <th>Warnings</th>
                      </tr>
                    </thead>
                    <tbody>
                      {history.map((entry) => (
                        <tr key={entry.id}>
                          <td className="muted">
                            {formatTimestamp(entry.startedAt)}
                          </td>
                          <td>
                            <Badge tone={statusTone(entry.status)}>
                              {entry.status}
                            </Badge>
                          </td>
                          <td className="right">
                            {entry.counts.companies ?? 0}
                          </td>
                          <td className="right">
                            {entry.counts.candleRows ?? 0}
                          </td>
                          <td className="right">
                            {entry.counts.quotes ?? 0}
                          </td>
                          <td className="right">
                            {entry.counts.failedSymbols ?? 0}
                          </td>
                          <td className="muted small">
                            {entry.warnings.length === 0
                              ? "—"
                              : plural(
                                  entry.warnings.length,
                                  "warning",
                                  "warnings",
                                )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </details>
        </div>

        <aside className="data-column">
          <SnapshotPanel meta={meta} summary={summary} />
          <SourcePanel meta={meta} />
          <details className="data-panel data-disclosure">
            <summary>
              <span>Operator commands</span>
              <span className="data-summary-meta">one-off refresh</span>
            </summary>
            <div className="data-disclosure-body">
              <p className="data-fine">
                The app uses the same pipeline as this command:
              </p>
              <div className="code-block">
                <div>{UPDATE_COMMAND}</div>
              </div>
              <p className="data-fine">Other operator commands:</p>
              <div className="code-block">
                <div>
                  pnpm personal:sync --data-dir{" "}
                  {importStatus?.dataDir ?? "<data directory>"}
                </div>
                <div>pnpm personal:backup --out backup.db</div>
                <div>pnpm personal:restore --from backup.db --force</div>
              </div>
              <p className="data-fine">
                Set <code>NEPSE_AUTO_REFRESH=0</code> to disable background
                checks, <code>NEPSE_AUTO_REFRESH_INTERVAL_MINUTES</code> to
                change the interval (minimum 15), and{" "}
                <code>NEPSE_AUTO_DETAILS=1</code> to include the slow
                company-profile pass every run.
              </p>
            </div>
          </details>
          <LimitsPanel />
        </aside>
      </div>
    </div>
  );
}
