import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
} from "node:fs";
import { extname, resolve, sep } from "node:path";
import {
  AggregateProviderError,
  CapabilitySchema,
  classificationForSourceType,
  computeDataState,
  createMeta,
  ageInSeconds,
  freshnessRuleFor,
  policyFromEnv,
  type Capability,
  type Candle,
  type DataEdition,
  type DataState,
  type MarketDataProvider,
} from "@stock/core";
import { createProvider, PERSONAL_PROVIDER_ID } from "@stock/providers";
import {
  PersonalStore,
  type CorporateLedgerKind,
  type JournalInput,
  type JournalPatch,
  type NewPortfolioTransaction,
  type StoredProvenance,
  type TradePlanInput,
  type TradePlanPatch,
} from "@stock/store";
import {
  adjustCandles,
  aiOutlook,
  analyzeCandles,
  computePortfolio,
  detectTradeSetups,
  normalizeExDate,
  normalizeStrategy,
  resolveCorporateActions,
  runBacktest,
  screenCandles,
  xirr,
  type BacktestConfig,
  type FeeSchedule,
  type InvestorType,
  type PositionSizing,
  type ResolvedCorporateAction,
  type ScreenerRow,
  type SignalEvent,
  type StrategyConfig,
  type TradeInput,
} from "@stock/analytics";
import { syncPersonalData } from "@stock/personal";
import { createLiveService, liveEnabledFromEnv, LIVE_DISCLAIMER, LIVE_SOURCE } from "./live";
import { createAutoRefresh, type AutoRefreshHandle } from "./refresh";
import { parseCsvRecords } from "./csv";
import {
  computeSignalDesk,
  type SignalDeskOptions,
  type SignalDeskResult,
} from "./signalDesk";
import { computeSetupScan, type SetupScanResult } from "./setups";
import { buildStocksPro } from "./stocksPro";
import { createIntelligenceService } from "./intelligence";
import { createFundamentalsIntelligenceService } from "./fundamentalsIntelligence";
import { createDecisionIntelligenceService } from "./decisionIntelligence";
import {
  createNewsIntelligenceService,
  parseNewsQuery,
} from "./newsIntelligence";

export interface ApiConfig {
  dbPath: string;
  dataDir: string;
  webDir?: string;
  env?: NodeJS.ProcessEnv;
  /**
   * Start the background data refresher. Off by default so library and test
   * callers never touch the network; the desktop shell and dev server set it.
   */
  autoRefresh?: boolean;
}

export interface ApiHandle {
  server: Server;
  store: PersonalStore;
  providerId: string;
  edition: DataEdition;
  refresh: AutoRefreshHandle;
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function sendJson(
  response: import("node:http").ServerResponse,
  status: number,
  body: unknown,
): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "content-length": Buffer.byteLength(payload),
  });
  response.end(payload);
}

/**
 * Journal bodies can carry a chart snapshot: 1.5 MB of image becomes about
 * 2 MB of base64, so this route needs more room than the 64 KB default.
 */
const JOURNAL_BODY_LIMIT = 3 * 1024 * 1024;

function readBody(
  request: IncomingMessage,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  return new Promise((resolveBody, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new Error("request body too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (chunks.length === 0) {
        resolveBody({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolveBody(
          parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : {},
        );
      } catch {
        reject(new Error("invalid JSON body"));
      }
    });
    request.on("error", reject);
  });
}

interface ProvenanceView extends StoredProvenance {
  state: DataState;
  stale: boolean;
  maxAgeSeconds: number;
  ageSeconds: number | null;
}

interface DataStateSummary {
  state: DataState;
  stale: boolean;
  total: number;
  counts: Record<DataState, number>;
  lastAsOf: string | null;
}

const STATE_RANK: Record<DataState, number> = {
  unavailable: 5,
  stale: 4,
  delayed: 3,
  eod: 2,
  live: 1,
};

/**
 * Attach a computed freshness state to stored provenance. This is the only
 * place the API decides whether a stored record is live/delayed/eod/stale.
 */
function provenanceView(
  provenance: StoredProvenance,
  capability: Capability,
  fallbackAsOf?: string | null,
): ProvenanceView {
  const rule = freshnessRuleFor(capability);
  const asOf = fallbackAsOf ?? provenance.asOf ?? provenance.fetchedAt;
  const state = computeDataState({
    asOf,
    fetchedAt: provenance.fetchedAt,
    maxAgeSeconds: rule.maxAgeSeconds,
    mode: rule.mode,
  });
  return {
    ...provenance,
    asOf,
    state,
    stale: state === "stale",
    maxAgeSeconds: rule.maxAgeSeconds,
    ageSeconds: asOf ? ageInSeconds(asOf) : null,
  };
}

/**
 * End-of-day quotes use the daily freshness window, not the 15-minute live
 * window. Otherwise a correct previous-session close would be mislabelled
 * "stale" as though a live feed had stopped.
 */
function quoteCapability(
  session: "live" | "eod" | undefined,
  edition: DataEdition | undefined,
): Capability {
  // The Free Edition has no live feed at all, so a quote is end-of-day
  // whatever its file claims. Elsewhere only an explicit "live" session gets
  // the 15-minute live window; a missing session never upgrades to live.
  if (edition === "free") return "dailyOhlc";
  return session === "live" ? "liveQuotes" : "dailyOhlc";
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

function isLoopback(hostWithPort: string | undefined): boolean {
  if (!hostWithPort) return false;
  const host = hostWithPort.startsWith("[")
    ? hostWithPort.slice(0, hostWithPort.indexOf("]") + 1)
    : hostWithPort.split(":")[0]!;
  return LOOPBACK_HOSTS.has(host.toLowerCase());
}

/**
 * The API is a local, single-user service. Reject requests whose Host is not
 * loopback (DNS rebinding) and state-changing requests from a foreign Origin
 * or without a JSON body type (a cross-site form or text/plain POST can be
 * sent without a CORS preflight; application/json cannot).
 */
function rejectUnsafeRequest(request: IncomingMessage): string | null {
  if (!isLoopback(request.headers.host)) {
    return "requests must be addressed to the local loopback host";
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.origin;
    if (origin && origin !== "null") {
      let originHost: string | undefined;
      try {
        originHost = new URL(origin).host;
      } catch {
        originHost = undefined;
      }
      if (!isLoopback(originHost)) {
        return "cross-origin requests are not allowed";
      }
    }
    const type = String(request.headers["content-type"] ?? "").toLowerCase();
    // A cross-site form cannot issue DELETE (it is not a simple method and a
    // fetch would need a preflight), so a bodyless same-origin DELETE is safe.
    if (request.method === "DELETE" && type === "") {
      return null;
    }
    if (!type.startsWith("application/json")) {
      return "state-changing requests must send content-type: application/json";
    }
  }
  return null;
}

function summarizeProvenance(views: ProvenanceView[]): DataStateSummary {
  const counts: Record<DataState, number> = {
    live: 0,
    delayed: 0,
    eod: 0,
    stale: 0,
    unavailable: 0,
  };
  let worst: DataState = views.length === 0 ? "unavailable" : "live";
  let lastAsOf: string | null = null;

  for (const view of views) {
    counts[view.state] += 1;
    if (STATE_RANK[view.state] > STATE_RANK[worst]) worst = view.state;
    if (view.asOf && (!lastAsOf || view.asOf > lastAsOf)) {
      lastAsOf = view.asOf;
    }
  }

  return {
    state: worst,
    stale: worst === "stale",
    total: views.length,
    counts,
    lastAsOf,
  };
}

function emptyDataState(
  classification: StoredProvenance["classification"],
): DataStateSummary & { classification: StoredProvenance["classification"] } {
  return {
    state: "unavailable",
    stale: false,
    total: 0,
    counts: { live: 0, delayed: 0, eod: 0, stale: 0, unavailable: 0 },
    lastAsOf: null,
    classification,
  };
}

function serveStatic(
  response: import("node:http").ServerResponse,
  webDir: string,
  pathname: string,
): void {
  const root = resolve(webDir);
  const requested = resolve(root, `.${pathname}`);
  if (requested !== root && !requested.startsWith(root + sep)) {
    sendJson(response, 403, { error: "forbidden" });
    return;
  }

  let filePath = requested;
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = resolve(root, "index.html");
  }
  if (!existsSync(filePath)) {
    sendJson(response, 404, { error: "not found" });
    return;
  }

  const body = readFileSync(filePath);
  const extension = extname(filePath);
  // Hashed Vite assets can be cached forever; the shell, service worker and
  // manifest must be revalidated so a new build is picked up.
  const revalidate =
    extension === ".html" ||
    extension === ".webmanifest" ||
    filePath.endsWith(`${sep}sw.js`);
  response.writeHead(200, {
    "content-type": CONTENT_TYPES[extension] ?? "application/octet-stream",
    "cache-control": revalidate
      ? "no-cache"
      : filePath.includes(`${sep}assets${sep}`)
        ? "public, max-age=31536000, immutable"
        : "public, max-age=3600",
    "content-length": body.length,
  });
  response.end(body);
}

interface DataDirInspection {
  dataDir: string;
  files: Array<{
    name: string;
    required: boolean;
    exists: boolean;
    bytes: number;
  }>;
  ohlc: string[];
  indices: string[];
  ready: boolean;
  missing: string[];
  presentFiles: string[];
}

function inspectDataDir(dataDir: string): DataDirInspection {
  const listed = (directory: string): string[] => {
    if (!existsSync(directory)) return [];
    return readdirSync(directory)
      .filter((name) => name.toLowerCase().endsWith(".csv"))
      .sort();
  };
  const fileStatus = (name: string, required: boolean) => {
    const filePath = resolve(dataDir, name);
    const exists = existsSync(filePath);
    return {
      name,
      required,
      exists,
      bytes: exists ? statSync(filePath).size : 0,
    };
  };
  const ohlc = listed(resolve(dataDir, "ohlc"));
  const indices = listed(resolve(dataDir, "indices"));
  const files = [
    fileStatus("companies.csv", true),
    fileStatus("securities.csv", false),
    fileStatus("indices.csv", false),
    fileStatus("quotes.csv", false),
    fileStatus("market-summary.csv", false),
    fileStatus("sector-performance.csv", false),
    fileStatus("corporate-actions.csv", false),
    fileStatus("ipos.csv", false),
    fileStatus("news.csv", false),
  ];
  const missing = [
    ...(existsSync(resolve(dataDir, "companies.csv"))
      ? []
      : ["companies.csv"]),
    ...(ohlc.length > 0 ? [] : ["ohlc/<SYMBOL>.csv"]),
  ];
  return {
    dataDir,
    files,
    ohlc,
    indices,
    ready: missing.length === 0,
    missing,
    presentFiles: [
      ...files.filter((file) => file.exists).map((file) => file.name),
      ...ohlc.map((name) => `ohlc/${name}`),
      ...indices.map((name) => `indices/${name}`),
    ],
  };
}

/** One row of `<dataDir>/company-events.csv` (written by `personal:details`). */
export interface CompanyEvent {
  symbol: string;
  type: string;
  date: string | null;
  fiscalYear: string | null;
  title: string;
  detail: string | null;
  url: string | null;
  source: string | null;
  classification: string;
  fetchedAt: string | null;
}

interface CompanyEventsFile {
  path: string;
  modifiedAt: string;
  mtimeMs: number;
  size: number;
  events: CompanyEvent[];
  types: string[];
  /** Newest `fetchedAt` in the file, if any row carries one. */
  lastFetchedAt: string | null;
}

const COMPANY_EVENTS_FILE = "company-events.csv";

function optionalText(value: string | undefined): string | null {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
}

/** Newest date first (undated last), then symbol, then type. */
function compareCompanyEvents(a: CompanyEvent, b: CompanyEvent): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? 1 : -1;
  }
  return a.symbol.localeCompare(b.symbol) || a.type.localeCompare(b.type);
}

/**
 * Reads and parses company-events.csv, re-parsing only when the file's mtime
 * or size changes. A missing or unreadable file is `null`, never an error.
 */
function createCompanyEventsReader(dataDir: string) {
  const path = resolve(dataDir, COMPANY_EVENTS_FILE);
  let cached: CompanyEventsFile | null = null;
  return (): CompanyEventsFile | null => {
    let stats: ReturnType<typeof statSync>;
    let text: string;
    try {
      stats = statSync(path);
      if (!stats.isFile()) return null;
      if (
        cached &&
        cached.mtimeMs === Number(stats.mtimeMs) &&
        cached.size === Number(stats.size)
      ) {
        return cached;
      }
      text = readFileSync(path, "utf8");
    } catch {
      return null;
    }
    const events: CompanyEvent[] = [];
    const types = new Set<string>();
    let lastFetchedAt: string | null = null;
    for (const record of parseCsvRecords(text)) {
      const symbol = (record.symbol ?? "").trim().toUpperCase();
      if (!symbol) continue;
      const event: CompanyEvent = {
        symbol,
        type: (record.type ?? "").trim(),
        date: optionalText(record.date),
        fiscalYear: optionalText(record.fiscalYear),
        title: (record.title ?? "").trim(),
        detail: optionalText(record.detail),
        url: optionalText(record.url),
        source: optionalText(record.source),
        // Scraped rows are unofficial: an unlabelled row stays UNVERIFIED.
        classification: optionalText(record.classification) ?? "UNVERIFIED",
        fetchedAt: optionalText(record.fetchedAt),
      };
      if (event.type) types.add(event.type);
      if (event.fetchedAt && (!lastFetchedAt || event.fetchedAt > lastFetchedAt)) {
        lastFetchedAt = event.fetchedAt;
      }
      events.push(event);
    }
    events.sort(compareCompanyEvents);
    cached = {
      path,
      modifiedAt: new Date(Number(stats.mtimeMs)).toISOString(),
      mtimeMs: Number(stats.mtimeMs),
      size: Number(stats.size),
      events,
      types: [...types].sort(),
      lastFetchedAt,
    };
    return cached;
  };
}

/** Screener row as computed (provenance is attached per request). */
interface CachedScreenerEntry {
  row: ScreenerRow;
  provenance: StoredProvenance;
  asOf: string;
}

interface ScreenerComputation {
  key: string;
  generatedAt: string;
  durationMs: number;
  entries: CachedScreenerEntry[];
  /** Events of each series' last SIGNAL_MAX_LOOKBACK sessions, newest first. */
  signals: Array<SignalEvent & { symbol: string }>;
  /** Distinct market session dates (YYYY-MM-DD), newest first, at most SIGNAL_MAX_LOOKBACK. */
  sessions: string[];
}

/** Sessions of signal events kept on each screener row. */
const SCREENER_EVENT_LOOKBACK = 5;
/** Largest `/api/signals` lookback; events are computed once for this many sessions. */
const SIGNAL_MAX_LOOKBACK = 20;
/** Series screened between event-loop yields during a cold computation. */
const SCREENER_CHUNK = 8;

function compareSignals(
  a: SignalEvent & { symbol: string },
  b: SignalEvent & { symbol: string },
): number {
  if (a.timestamp !== b.timestamp) return a.timestamp < b.timestamp ? 1 : -1;
  return a.symbol.localeCompare(b.symbol);
}

function integerParam(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed)) return null;
  return Math.min(max, Math.max(min, parsed));
}

function numberParam(
  value: string | null,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (value === null || value.trim() === "") return fallback;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(max, Math.max(min, parsed));
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function bodyNumber(value: unknown): number {
  if (value === null || value === undefined || value === "") return Number.NaN;
  return Number(value);
}

/** `undefined` when absent, `null` when explicitly null/blank, else a number. */
function bodyOptionalNumber(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  return Number(value);
}

function bodyTargets(value: unknown): number[] {
  return Array.isArray(value)
    ? value.map((target) => Number(target))
    : (value as number[]);
}

function bodyText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function planInputFromBody(body: Record<string, unknown>): TradePlanInput {
  return {
    symbol: String(body.symbol ?? ""),
    side: String(body.side ?? "").toLowerCase() as TradePlanInput["side"],
    entry: bodyNumber(body.entry),
    stop: bodyNumber(body.stop),
    targets: bodyTargets(body.targets),
    quantity: bodyNumber(body.quantity),
    riskAmount: bodyOptionalNumber(body.riskAmount),
    riskPercent: bodyOptionalNumber(body.riskPercent),
    rewardRisk: bodyOptionalNumber(body.rewardRisk),
    fees: bodyOptionalNumber(body.fees),
    notes: bodyText(body.notes),
  };
}

function planPatchFromBody(body: Record<string, unknown>): TradePlanPatch {
  const patch: TradePlanPatch = {};
  if ("symbol" in body) patch.symbol = String(body.symbol ?? "");
  if ("side" in body) {
    patch.side = String(body.side ?? "").toLowerCase() as TradePlanInput["side"];
  }
  if ("entry" in body) patch.entry = bodyNumber(body.entry);
  if ("stop" in body) patch.stop = bodyNumber(body.stop);
  if ("targets" in body) patch.targets = bodyTargets(body.targets);
  if ("quantity" in body) patch.quantity = bodyNumber(body.quantity);
  if ("riskAmount" in body) patch.riskAmount = bodyOptionalNumber(body.riskAmount);
  if ("riskPercent" in body) {
    patch.riskPercent = bodyOptionalNumber(body.riskPercent);
  }
  if ("rewardRisk" in body) {
    patch.rewardRisk = bodyOptionalNumber(body.rewardRisk);
  }
  if ("fees" in body) patch.fees = bodyOptionalNumber(body.fees);
  if ("notes" in body) patch.notes = bodyText(body.notes);
  return patch;
}

function journalInputFromBody(body: Record<string, unknown>): JournalInput {
  return {
    planId:
      body.planId === undefined || body.planId === null
        ? null
        : bodyNumber(body.planId),
    symbol: String(body.symbol ?? ""),
    side: String(body.side ?? "").toLowerCase() as JournalInput["side"],
    paper: body.paper === true,
    plannedEntry: bodyOptionalNumber(body.plannedEntry) ?? null,
    plannedStop: bodyOptionalNumber(body.plannedStop) ?? null,
    plannedTarget: bodyOptionalNumber(body.plannedTarget) ?? null,
    actualEntry: bodyOptionalNumber(body.actualEntry) ?? null,
    actualExit: bodyOptionalNumber(body.actualExit) ?? null,
    quantity: bodyOptionalNumber(body.quantity) ?? null,
    fees: bodyOptionalNumber(body.fees) ?? null,
    pnl: bodyOptionalNumber(body.pnl) ?? null,
    reason: bodyText(body.reason),
    mistakes: bodyText(body.mistakes),
    tags: Array.isArray(body.tags)
      ? body.tags.map((tag) => String(tag))
      : (body.tags as string[] | undefined),
    snapshot: body.snapshot,
    snapshotImage: journalSnapshotFromBody(body),
    openedAt: bodyText(body.openedAt),
    closedAt: bodyText(body.closedAt),
  };
}

/** `undefined` when absent, `null` when explicitly null, else the data URL. */
function journalSnapshotFromBody(
  body: Record<string, unknown>,
): string | null | undefined {
  if (!("snapshotImage" in body)) return undefined;
  const value = body.snapshotImage;
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new Error("snapshotImage must be a data URL string or null");
  }
  return value;
}

function journalPatchFromBody(body: Record<string, unknown>): JournalPatch {
  const patch: JournalPatch = {};
  if ("planId" in body) patch.planId = bodyOptionalNumber(body.planId) ?? null;
  if ("symbol" in body) patch.symbol = String(body.symbol ?? "");
  if ("side" in body) {
    patch.side = String(body.side ?? "").toLowerCase() as JournalInput["side"];
  }
  if ("paper" in body) patch.paper = body.paper === true;
  if ("plannedEntry" in body) {
    patch.plannedEntry = bodyOptionalNumber(body.plannedEntry) ?? null;
  }
  if ("plannedStop" in body) {
    patch.plannedStop = bodyOptionalNumber(body.plannedStop) ?? null;
  }
  if ("plannedTarget" in body) {
    patch.plannedTarget = bodyOptionalNumber(body.plannedTarget) ?? null;
  }
  if ("actualEntry" in body) {
    patch.actualEntry = bodyOptionalNumber(body.actualEntry) ?? null;
  }
  if ("actualExit" in body) {
    patch.actualExit = bodyOptionalNumber(body.actualExit) ?? null;
  }
  if ("quantity" in body) {
    patch.quantity = bodyOptionalNumber(body.quantity) ?? null;
  }
  if ("fees" in body) patch.fees = bodyOptionalNumber(body.fees) ?? null;
  if ("pnl" in body) patch.pnl = bodyOptionalNumber(body.pnl) ?? null;
  if ("reason" in body) patch.reason = bodyText(body.reason);
  if ("mistakes" in body) patch.mistakes = bodyText(body.mistakes);
  if ("tags" in body) {
    patch.tags = Array.isArray(body.tags)
      ? body.tags.map((tag) => String(tag))
      : (body.tags as string[]);
  }
  if ("snapshot" in body) patch.snapshot = body.snapshot;
  if ("snapshotImage" in body) {
    patch.snapshotImage = journalSnapshotFromBody(body) ?? null;
  }
  if ("openedAt" in body) patch.openedAt = bodyText(body.openedAt);
  if ("closedAt" in body) patch.closedAt = bodyText(body.closedAt);
  return patch;
}

/** Broker CSV rows for reconciliation; throws with the row number on error. */
function parseReconciliationRows(csv: string): NewPortfolioTransaction[] {
  const rows: NewPortfolioTransaction[] = [];
  parseCsvRecords(csv).forEach((record, index) => {
    const line = index + 2;
    const symbol = String(record.symbol ?? "").trim().toUpperCase();
    if (!symbol) throw new Error(`row ${line}: symbol is required`);
    const side = String(record.side ?? "").trim().toLowerCase();
    if (side !== "buy" && side !== "sell") {
      throw new Error(`row ${line}: side must be buy or sell`);
    }
    const quantity = Number(record.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error(`row ${line}: quantity must be positive`);
    }
    // A short or blank price cell must not be read as "free": Number("") is 0.
    const rawPrice = record.price;
    if (rawPrice === undefined || String(rawPrice).trim() === "") {
      throw new Error(`row ${line}: price is required`);
    }
    const price = Number(rawPrice);
    if (!Number.isFinite(price) || price < 0) {
      throw new Error(`row ${line}: price must be zero or positive`);
    }
    const tradedAt = String(record.traded_at ?? record.tradedAt ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}/.test(tradedAt)) {
      throw new Error(`row ${line}: traded_at must start with YYYY-MM-DD`);
    }
    const rawFees = record.fees;
    const fees =
      rawFees === undefined || String(rawFees).trim() === ""
        ? 0
        : Number(rawFees);
    if (!Number.isFinite(fees) || fees < 0) {
      throw new Error(`row ${line}: fees must be zero or positive`);
    }
    rows.push({
      symbol,
      side,
      quantity,
      price,
      fees,
      tradedAt,
      kind: optionalText(record.kind) ?? "trade",
      externalId: optionalText(record.external_id ?? record.externalId),
      notes: optionalText(record.notes),
    });
  });
  return rows;
}

function roundTo(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/**
 * Nepal Time calendar date. Ex-dates are exchange dates, so "today" must be the
 * NPT day, not the UTC day, or a dividend is excluded for the 5h45m after NPT
 * midnight.
 */
// ---------------------------------------------------------------------------
// backtesting coverage and request parsing
// ---------------------------------------------------------------------------

/** A symbol covered by the backtest gate, with every blocking reason spelled out. */
export interface BacktestCoverageAction {
  type: string;
  fiscalYear: string | null;
  exDate: string | null;
  /** `book-closure` marks a derived, approximate ex-date. */
  dateBasis: "explicit" | "book-closure" | null;
  status: "resolved" | "unresolved";
  reason: string | null;
  cashPerShare: number | null;
  ratio: number | null;
  issuePrice: number | null;
  sourceUrl: string | null;
}

export interface BacktestCoverageSymbol {
  symbol: string;
  eligible: boolean;
  reasons: string[];
  bars: number;
  firstBar: string | null;
  lastBar: string | null;
  actionsStored: number;
  resolvedActions: number;
  unresolvedActions: number;
  bookClosureDates: number;
  explicitDates: number;
  hasActionSnapshot: boolean;
  adjustedSeriesValid: boolean;
  actions: BacktestCoverageAction[];
}

export interface BacktestCoverage {
  providerId: string;
  generatedAt: string;
  from: string | null;
  to: string | null;
  symbols: BacktestCoverageSymbol[];
  summary: {
    requested: number;
    eligible: number;
    ineligible: number;
    resolvedActions: number;
    unresolvedActions: number;
    /** Resolved actions whose ex-date is a derived book-closure date. */
    bookClosureDates: number;
    /** Resolved actions whose ex-date is explicit in the stored data. */
    explicitDates: number;
    symbolsWithStoredActions: number;
    symbolsWithoutStoredActions: number;
    sessions: number;
    seriesValidated: number;
    allEligible: boolean;
  };
}

const MAX_COVERAGE_SYMBOLS = 50;
const MAX_BACKTEST_SYMBOLS = 25;
const MAX_BACKTEST_BARS_PER_SYMBOL = 8000;
const MAX_BACKTEST_BARS = 100_000;

/**
 * Resolve every symbol's corporate actions and validate its adjusted series.
 * A symbol is eligible only when a corporate-action snapshot is stored, every
 * action in it is resolved to an ex-date, and the adjusted series validates.
 * A missing snapshot is unknown coverage, not proof that no action exists.
 */
function computeBacktestCoverage(
  store: PersonalStore,
  providerId: string,
  symbols: readonly string[],
  from: string | null,
  to: string | null,
): BacktestCoverage {
  const companies = new Map(
    store.getCompanies(providerId).map((company) => [
      company.symbol.toUpperCase(),
      company,
    ]),
  );
  const rows = symbols.map((symbol): BacktestCoverageSymbol => {
    const snapshot = store.getSnapshotWithProvenance<unknown[]>(
      providerId,
      "corporateActions",
      symbol,
    );
    const usableSnapshot = snapshot !== undefined && Array.isArray(snapshot.data);
    const resolution = resolveCorporateActions(
      usableSnapshot ? snapshot.data : null,
      {
        symbol,
        ...(companies.get(symbol)?.paidUpValue !== undefined
          ? { parValue: companies.get(symbol)!.paidUpValue }
          : {}),
      },
    );
    const candles = store
      .getCandleSeries(providerId, symbol)
      .candles.filter((candle) => {
        const day = candle.timestamp.slice(0, 10);
        return (!from || day >= from) && (!to || day <= to);
      });
    const reasons: string[] = [];
    if (!snapshot) {
      reasons.push(
        "no corporate-action snapshot is stored for this symbol; the series cannot be confirmed action-free",
      );
    } else if (!usableSnapshot) {
      reasons.push("the stored corporate-action snapshot is not a list of actions");
    }
    for (const action of resolution.unresolved.slice(0, 12)) {
      reasons.push(
        `${action.rawType || "action"} ${action.fiscalYear ?? ""}: ${action.reason}`.trim(),
      );
    }
    if (resolution.unresolved.length > 12) {
      reasons.push(
        `and ${resolution.unresolved.length - 12} more unresolved actions`,
      );
    }
    let adjustedSeriesValid = false;
    if (candles.length < 2) {
      reasons.push(
        `fewer than two stored sessions in the requested range (${candles.length})`,
      );
    } else {
      const adjusted = adjustCandles(candles, resolution.resolved, {
        mode: "price",
        symbol,
      });
      adjustedSeriesValid = adjusted.validation.ok;
      for (const issue of adjusted.validation.issues.slice(0, 12)) {
        reasons.push(`adjusted series: ${issue}`);
      }
    }
    const first = candles[0];
    const last = candles.at(-1);
    const bookClosureDates = resolution.resolved.filter(
      (action) => action.dateBasis === "book-closure",
    ).length;
    if (bookClosureDates > 0) {
      reasons.push(
        `${bookClosureDates} action${bookClosureDates === 1 ? "" : "s"} use book-closure dates as approximate ex-dates (not exchange-published); results may shift by one session`,
      );
    }
    const actionViews: BacktestCoverageAction[] = [
      ...resolution.resolved.map((action) => ({
        type: action.type,
        fiscalYear: action.fiscalYear ?? null,
        exDate: action.exDate,
        dateBasis: action.dateBasis ?? "explicit",
        status: "resolved" as const,
        reason: null,
        cashPerShare: action.dividendPerShare ?? null,
        ratio:
          action.ratio ??
          action.splitRatio ??
          action.bonusPercent ??
          action.percent ??
          null,
        issuePrice: action.issuePrice ?? null,
        sourceUrl: action.sourceUrl ?? null,
      })),
      ...resolution.unresolved.map((action) => ({
        type: action.rawType || "unknown",
        fiscalYear: action.fiscalYear ?? null,
        exDate: null,
        dateBasis: null,
        status: "unresolved" as const,
        reason: action.reason,
        cashPerShare: null,
        ratio: null,
        issuePrice: null,
        sourceUrl: action.sourceUrl ?? null,
      })),
    ];
    return {
      symbol,
      eligible:
        usableSnapshot &&
        resolution.unresolved.length === 0 &&
        candles.length >= 2 &&
        adjustedSeriesValid,
      reasons,
      bars: candles.length,
      firstBar: first ? first.timestamp.slice(0, 10) : null,
      lastBar: last ? last.timestamp.slice(0, 10) : null,
      actionsStored: usableSnapshot ? snapshot.data.length : 0,
      resolvedActions: resolution.resolved.length,
      unresolvedActions: resolution.unresolved.length,
      bookClosureDates,
      explicitDates: resolution.resolved.length - bookClosureDates,
      hasActionSnapshot: snapshot !== undefined,
      adjustedSeriesValid,
      actions: actionViews,
    };
  });

  const eligible = rows.filter((row) => row.eligible);
  return {
    providerId,
    generatedAt: new Date().toISOString(),
    from,
    to,
    symbols: rows,
    summary: {
      requested: rows.length,
      eligible: eligible.length,
      ineligible: rows.length - eligible.length,
      resolvedActions: rows.reduce((sum, row) => sum + row.resolvedActions, 0),
      unresolvedActions: rows.reduce((sum, row) => sum + row.unresolvedActions, 0),
      bookClosureDates: rows.reduce((sum, row) => sum + row.bookClosureDates, 0),
      explicitDates: rows.reduce((sum, row) => sum + row.explicitDates, 0),
      symbolsWithStoredActions: rows.filter((row) => row.hasActionSnapshot).length,
      symbolsWithoutStoredActions: rows.filter((row) => !row.hasActionSnapshot).length,
      sessions: rows.reduce((sum, row) => sum + row.bars, 0),
      seriesValidated: rows.filter((row) => row.adjustedSeriesValid).length,
      allEligible: rows.length > 0 && rows.every((row) => row.eligible),
    },
  };
}

function parseBacktestSymbols(value: unknown, max: number): string[] {
  const raw = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : [];
  const symbols = [
    ...new Set(
      raw
        .map((entry) => String(entry).trim().toUpperCase())
        .filter((entry) => entry.length > 0),
    ),
  ];
  if (symbols.length === 0) {
    throw new RangeError("at least one symbol is required");
  }
  if (symbols.length > max) {
    throw new RangeError(`at most ${max} symbols are allowed`);
  }
  return symbols;
}

function strategyFromBody(value: unknown): StrategyConfig {
  const source =
    typeof value === "string"
      ? { kind: value }
      : value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : null;
  if (!source) throw new RangeError("strategy is required");
  const strategy = { kind: String(source.kind ?? "") } as StrategyConfig;
  const numericKeys = [
    "fastPeriod",
    "slowPeriod",
    "rsiPeriod",
    "rsiBuyBelow",
    "rsiSellAbove",
    "macdFast",
    "macdSlow",
    "macdSignal",
    "breakoutEntryLookback",
    "breakoutExitLookback",
  ] as const;
  const writable = strategy as unknown as Record<string, number>;
  for (const key of numericKeys) {
    const raw = source[key];
    if (raw !== undefined && raw !== null && raw !== "") {
      writable[key] = Number(raw);
    }
  }
  normalizeStrategy(strategy);
  return strategy;
}

function costsFromBody(
  body: Record<string, unknown>,
): {
  schedule?: Partial<FeeSchedule>;
  investor: InvestorType;
  slippageBps: number;
  dividendTaxPercent?: number;
} {
  const costs =
    body.costs && typeof body.costs === "object"
      ? (body.costs as Record<string, unknown>)
      : {};
  const schedule =
    costs.schedule && typeof costs.schedule === "object"
      ? (costs.schedule as Partial<FeeSchedule>)
      : undefined;
  const investor: InvestorType =
    costs.investor === "institution" ? "institution" : "individual";
  const rawSlippage =
    body.slippageBps !== undefined ? body.slippageBps : costs.slippageBps;
  const slippageBps =
    rawSlippage === undefined || rawSlippage === null || rawSlippage === ""
      ? 0
      : Number(rawSlippage);
  if (!Number.isFinite(slippageBps) || slippageBps < 0 || slippageBps > 1000) {
    throw new RangeError("slippageBps must be between 0 and 1000");
  }
  const rawDividendTax = costs.dividendTaxPercent;
  const dividendTaxPercent =
    rawDividendTax === undefined || rawDividendTax === null || rawDividendTax === ""
      ? undefined
      : Number(rawDividendTax);
  if (
    dividendTaxPercent !== undefined &&
    (!Number.isFinite(dividendTaxPercent) || dividendTaxPercent < 0)
  ) {
    throw new RangeError("dividendTaxPercent must be zero or greater");
  }
  return {
    ...(schedule ? { schedule } : {}),
    investor,
    slippageBps,
    ...(dividendTaxPercent !== undefined ? { dividendTaxPercent } : {}),
  };
}

function nptDate(now = new Date()): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60_000)
    .toISOString()
    .slice(0, 10);
}

export function createApiServer(config: ApiConfig): ApiHandle {
  const env = config.env ?? process.env;
  const policy = policyFromEnv(env);
  const store = new PersonalStore(config.dbPath);

  let provider: MarketDataProvider | undefined;
  let providerError: string | undefined;
  try {
    provider = createProvider("personal", {
      ...env,
      PERSONAL_DATA_DIR: config.dataDir,
    });
  } catch (error) {
    providerError = error instanceof Error ? error.message : String(error);
  }

  const providerId = provider?.descriptor.id ?? PERSONAL_PROVIDER_ID;
  const allCapabilities = CapabilitySchema.options as Capability[];
  // Unofficial live LTP (nepalstock.com via the nepseman-api token method).
  // On by default in the Free Edition; NEPSE_LIVE=0 turns it off. The strict
  // licensed edition only enables it when unofficial data is explicitly allowed.
  const live = createLiveService({
    env,
    enabled:
      liveEnabledFromEnv(env) &&
      ((policy.edition ?? "licensed") === "free" || policy.allowUnofficial),
  });

  /**
   * Persist the latest-session intraday bars. They go to their own table so
   * the end-of-day series, screeners and indicators never see minute bars.
   */
  const rememberIntraday = (
    feed: Awaited<ReturnType<typeof live.intraday>>,
  ): number => {
    if (!provider || feed.series.length === 0) {
      return 0;
    }
    const candles: Candle[] = [];
    for (const series of feed.series) {
      for (const bar of series.bars) {
        candles.push({
          symbol: feed.symbol,
          timeframe: series.timeframe as Candle["timeframe"],
          timestamp: bar.timestamp,
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
          volume: bar.volume ?? 0,
          ...(bar.turnover !== null ? { turnover: bar.turnover } : {}),
          adjusted: false,
        });
      }
    }
    if (candles.length === 0) return 0;
    const rule = freshnessRuleFor("intradayOhlc");
    const meta = createMeta({
      descriptor: provider.descriptor,
      ...(feed.asOf ? { asOf: feed.asOf } : {}),
      maxAgeSeconds: rule.maxAgeSeconds,
      stateMode: rule.mode,
      warnings: feed.lastError ? [feed.lastError] : undefined,
    });
    store.upsertIntradayCandles({ data: candles, meta }, feed.kind);
    return candles.length;
  };
  // One writer at a time: a manual CSV import and the background refresher
  // share this gate so they can never import into the store concurrently.
  const syncGate = {
    inFlight: false,
    reason: null as string | null,
  };
  const readCompanyEvents = createCompanyEventsReader(config.dataDir);
  const sourceClassification = () =>
    provider ? classificationForSourceType(provider.descriptor.sourceType) : "MISSING";

  // The full screener computation (all series) is cached per provider
  // namespace and keyed by a store data version, so /api/screener and
  // /api/signals share one pass and an external re-sync is picked up.
  const screenerCache = new Map<string, ScreenerComputation>();
  const screenerInFlight = new Map<string, Promise<ScreenerComputation>>();
  // The Signal Desk is a heavier pass over a pre-filtered slice of the same
  // universe. It is cached separately so opening it never slows /api/screener.
  const signalDeskCache = new Map<string, SignalDeskResult>();
  const signalDeskInFlight = new Map<string, Promise<SignalDeskResult>>();
  // The setup scan is the per-system feed used by the Signal Scanner and the
  // setup-alert poller. It is cached by data version and filter combination.
  const setupScanCache = new Map<string, SetupScanResult>();
  const setupScanInFlight = new Map<string, Promise<SetupScanResult>>();
  // The AI outlook fits a small logistic model per symbol; cache it by data
  // version so a chart tab switch does not retrain on every request.
  const aiCache = new Map<string, ReturnType<typeof aiOutlook>>();
  // summary() scans the candle table (~0.1 s on a full archive), so it is
  // re-run only when another connection has committed (SQLite data_version)
  // or this process imported (generation); otherwise the last key stands.
  const screenerKeyMemo = new Map<
    string,
    { dataVersion: number; generation: number; key: string }
  >();
  let screenerGeneration = 0;

  // Backtest coverage reads every symbol's corporate-action snapshot and runs
  // the adjustment validator. It is keyed by the store's data version so a
  // re-sync or a manual import invalidates it automatically.
  const backtestCoverageCache = new Map<string, BacktestCoverage>();
  const backtestCoverage = (
    symbols: readonly string[],
    from: string | null,
    to: string | null,
  ): BacktestCoverage => {
    const key = [
      providerId,
      store.dataVersion(),
      from ?? "",
      to ?? "",
      [...symbols].sort().join(","),
    ].join("|");
    const cached = backtestCoverageCache.get(key);
    if (cached) return cached;
    const computed = computeBacktestCoverage(store, providerId, symbols, from, to);
    if (backtestCoverageCache.size >= 32) backtestCoverageCache.clear();
    backtestCoverageCache.set(key, computed);
    return computed;
  };

  const screenerKey = (namespace: string): string => {
    const dataVersion = store.dataVersion();
    const memo = screenerKeyMemo.get(namespace);
    if (
      memo &&
      memo.dataVersion === dataVersion &&
      memo.generation === screenerGeneration
    ) {
      return memo.key;
    }
    const summary = store.summary(namespace);
    const key = [
      namespace,
      screenerGeneration,
      summary.companies,
      summary.candles,
      summary.quotes,
      summary.snapshots,
      summary.syncRuns,
      summary.lastFetchedAt ?? "",
    ].join("|");
    screenerKeyMemo.set(namespace, {
      dataVersion,
      generation: screenerGeneration,
      key,
    });
    return key;
  };

  const invalidateScreener = (): void => {
    screenerGeneration += 1;
    screenerCache.clear();
    screenerKeyMemo.clear();
    signalDeskCache.clear();
    setupScanCache.clear();
    aiCache.clear();
  };

  const autoRefresh = createAutoRefresh({
    enabled:
      config.autoRefresh === true &&
      (policy.edition ?? "licensed") === "free" &&
      Boolean(provider),
    dataDir: config.dataDir,
    store,
    provider: provider ?? null,
    policy,
    env,
    scheduleMode:
      env.NEPSE_REFRESH_SCHEDULE === "interval" ? "interval" : "market",
    isBusy: () => syncGate.inFlight,
    onChanged: () => invalidateScreener(),
  });

  const computeScreener = async (
    namespace: string,
    key: string,
  ): Promise<ScreenerComputation> => {
    const started = performance.now();
    const symbols = store.getSymbolsWithCandles(namespace);
    const entries: CachedScreenerEntry[] = [];
    const signals: Array<SignalEvent & { symbol: string }> = [];
    const sessionDates = new Set<string>();
    for (let index = 0; index < symbols.length; index += 1) {
      // Yield between chunks so a cold computation does not stall other requests.
      if (index > 0 && index % SCREENER_CHUNK === 0) {
        await new Promise<void>((resolveYield) => setImmediate(resolveYield));
      }
      const symbol = symbols[index]!;
      const { candles, latest } = store.getCandleSeries(namespace, symbol);
      const last = candles.at(-1);
      if (!last || !latest) continue;
      const screened = screenCandles(candles, {
        signalLookback: SIGNAL_MAX_LOOKBACK,
      });
      // Filtering the 20-session events to the last 5 sessions is identical
      // to signalEvents(candles, 5): ids and order do not depend on lookback.
      const recentFrom = screened.observations - SCREENER_EVENT_LOOKBACK;
      entries.push({
        row: {
          ...screened,
          events: screened.events.filter((event) => event.index >= recentFrom),
        },
        provenance: latest.provenance,
        asOf: last.timestamp,
      });
      for (const event of screened.events) signals.push({ ...event, symbol });
      for (const candle of candles.slice(-SIGNAL_MAX_LOOKBACK)) {
        sessionDates.add(candle.timestamp.slice(0, 10));
      }
    }
    signals.sort(compareSignals);
    return {
      key,
      generatedAt: new Date().toISOString(),
      durationMs: Math.round(performance.now() - started),
      entries,
      signals,
      // Every one of the market's last N sessions is within the last N
      // sessions of some series, so the top N of this union are exactly the
      // market's last N session dates.
      sessions: [...sessionDates].sort().reverse().slice(0, SIGNAL_MAX_LOOKBACK),
    };
  };

  const screenerData = (namespace: string): Promise<ScreenerComputation> => {
    const key = screenerKey(namespace);
    const cached = screenerCache.get(namespace);
    if (cached && cached.key === key) return Promise.resolve(cached);
    const pending = screenerInFlight.get(key);
    if (pending) return pending;
    const generation = screenerGeneration;
    const work = computeScreener(namespace, key)
      .then((result) => {
        // An import that finished meanwhile invalidated this generation.
        if (generation === screenerGeneration) {
          screenerCache.set(namespace, result);
        }
        return result;
      })
      .finally(() => {
        screenerInFlight.delete(key);
      });
    screenerInFlight.set(key, work);
    return work;
  };

  const signalDeskData = async (
    namespace: string,
    options: SignalDeskOptions,
  ): Promise<{ result: SignalDeskResult; screener: ScreenerComputation }> => {
    const screener = await screenerData(namespace);
    const key = [
      namespace,
      screener.key,
      options.limit,
      options.minTurnover,
      options.includeStale ? 1 : 0,
      options.expectancyLimit,
      options.minObservations,
    ].join("|");
    const cached = signalDeskCache.get(key);
    if (cached) return { result: cached, screener };
    const pending = signalDeskInFlight.get(key);
    if (pending) return { result: await pending, screener };
    const work = computeSignalDesk(
      store,
      namespace,
      {
        latestSession: screener.sessions[0] ?? null,
        sessions: screener.sessions,
        entries: screener.entries.map((entry) => ({
          symbol: entry.row.symbol,
          asOf: entry.asOf,
          row: entry.row,
        })),
      },
      options,
    )
      .then((result) => {
        if (signalDeskCache.size >= 8) signalDeskCache.clear();
        signalDeskCache.set(key, result);
        return result;
      })
      .finally(() => {
        signalDeskInFlight.delete(key);
      });
    signalDeskInFlight.set(key, work);
    return { result: await work, screener };
  };

  const setupScanData = async (
    namespace: string,
    options: {
      limit: number;
      minConfidence: number;
      minRiskReward: number;
      perSymbol: number;
      maxSetups: number;
      symbols: string[] | null;
    },
  ): Promise<{ result: SetupScanResult; screener: ScreenerComputation | null }> => {
    let symbols = options.symbols;
    let screener: ScreenerComputation | null = null;
    if (!symbols) {
      screener = await screenerData(namespace);
      const sessionIndex = new Map(
        screener.sessions.map((session, index) => [session, index]),
      );
      symbols = screener.entries
        .filter(
          (entry) =>
            entry.row.lastClose !== null && entry.row.observations >= 120,
        )
        .filter((entry) => (entry.row.turnover5d ?? 0) / 5 >= 200_000)
        .filter((entry) => {
          const age = sessionIndex.get(entry.asOf.slice(0, 10)) ?? 99;
          return age <= 3;
        })
        .sort((a, b) => {
          const score = (b.row.signalScore ?? -1) - (a.row.signalScore ?? -1);
          if (score !== 0) return score;
          return (b.row.turnover5d ?? 0) - (a.row.turnover5d ?? 0);
        })
        .slice(0, options.limit)
        .map((entry) => entry.row.symbol);
    }
    const key = [
      namespace,
      store.dataVersion(),
      options.limit,
      options.minConfidence,
      options.minRiskReward,
      options.perSymbol,
      options.maxSetups,
      symbols.join(","),
    ].join("|");
    const cached = setupScanCache.get(key);
    if (cached) return { result: cached, screener };
    const pending = setupScanInFlight.get(key);
    if (pending) return { result: await pending, screener };
    const work = computeSetupScan(store, namespace, symbols, {
      minConfidence: options.minConfidence,
      minRiskReward: options.minRiskReward,
      perSymbol: options.perSymbol,
      maxSetups: options.maxSetups,
    })
      .then((result) => {
        if (setupScanCache.size >= 8) setupScanCache.clear();
        setupScanCache.set(key, result);
        return result;
      })
      .finally(() => {
        setupScanInFlight.delete(key);
      });
    setupScanInFlight.set(key, work);
    return { result: await work, screener };
  };

  // Rule-based AI Intelligence derives from the same cached screener / stocks
  // pro passes and is keyed by provider + data version.
  const intelligence = createIntelligenceService({
    store,
    providerId,
    screenerData: (namespace) => screenerData(namespace),
    signalDeskData: (namespace, options) => signalDeskData(namespace, options),
  });

  // Fundamental Master Engine: pure analytics over stored EOD ratios,
  // quarterly statements, corporate actions, companies and quotes/candles.
  const fundamentalsIntelligence = createFundamentalsIntelligenceService({
    store,
    providerId,
  });

  // Decision Board / detail composes the cached Intelligence universe with the
  // pure decision, smart-money, base-pattern, reversal and chart-strategy
  // detectors over stored EOD candles (cached by provider + data version).
  const decisionIntelligence = createDecisionIntelligenceService({
    store,
    providerId,
    intelligence,
    fundamentals: fundamentalsIntelligence,
  });

  // News Intelligence reuses the existing company-events CSV reader and the
  // stored news / corporate-action / IPO snapshots (cached by provider +
  // data version + events-file identity).
  const newsIntelligence = createNewsIntelligenceService({
    store,
    providerId,
    readCompanyEvents,
  });

  const server = createServer((request, response) => {
    void (async () => {
      const url = new URL(
        request.url ?? "/",
        `http://${request.headers.host ?? "127.0.0.1"}`,
      );

      if (!url.pathname.startsWith("/api/")) {
        if (config.webDir) {
          serveStatic(response, config.webDir, url.pathname);
        } else {
          sendJson(response, 404, {
            error: "web build not configured; use the Vite dev server",
          });
        }
        return;
      }

      const unsafe = rejectUnsafeRequest(request);
      if (unsafe) {
        sendJson(response, 403, { error: unsafe });
        return;
      }

      try {
        if (request.method === "GET" && (await live.handle(url, response))) {
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/health") {
          sendJson(response, 200, {
            ok: true,
            edition: policy.edition ?? "licensed",
            providerId,
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/meta") {
          const storeSummary = store.summary(providerId);
          const classification = provider
            ? classificationForSourceType(provider.descriptor.sourceType)
            : "MISSING";
          // Base the store state on the newest stored market timestamp, never
          // on the import time. Importing an old file must still look old.
          const marketAsOf = store.latestMarketAsOf(providerId);
          const dataState =
            marketAsOf === null
              ? emptyDataState(classification)
              : {
                  ...summarizeProvenance([
                    provenanceView(
                      {
                        providerId,
                        sourceType: provider?.descriptor.sourceType ?? "manual",
                        termsStatus: provider?.descriptor.termsStatus ?? "unverified",
                        productionReady: provider?.descriptor.productionReady ?? false,
                        fetchedAt: storeSummary.lastFetchedAt ?? marketAsOf,
                        asOf: marketAsOf,
                        classification,
                      },
                      "dailyOhlc",
                    ),
                  ]),
                  classification,
                };
          sendJson(response, 200, {
            edition: policy.edition ?? "licensed",
            environment: policy.environment,
            providerId,
            provider: provider?.descriptor ?? null,
            providerError: providerError ?? null,
            policy: {
              allowUnofficial: policy.allowUnofficial,
              requireVerifiedTerms: policy.requireVerifiedTerms,
              requireProductionReady: policy.requireProductionReady,
            },
            store: storeSummary,
            dataState,
            refresh: autoRefresh.status(),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/coverage") {
          const available = provider?.descriptor.capabilities ?? [];
          const classification = provider
            ? classificationForSourceType(provider.descriptor.sourceType)
            : "MISSING";
          const summary = store.summary(providerId);
          const indexSymbols = store.getSymbolsWithCandles(providerId, "index");
          const marketSnapshot = store.getSnapshotWithProvenance(
            providerId,
            "marketSummary",
            "latest",
          );
          const sectorSnapshot = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "sectorPerformance",
            "latest",
          );
          const ipoSnapshot = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "ipos",
            "all",
          );
          const newsSnapshot = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "news",
            "latest",
          );
          const floorsheetDays = store.countSnapshots(providerId, "floorsheet");
          const brokerFlowDays = store.countSnapshots(providerId, "brokerFlows");
          const fundamentalKeys = store.countSnapshots(providerId, "fundamentals");
          const historyKeys = store.countSnapshots(
            providerId,
            "fundamentalsHistory",
          );
          const corporateActionKeys = store.countSnapshots(
            providerId,
            "corporateActions",
          );
          const derivedFromMaster = new Set<Capability>(["sectors", "indices"]);
          // "available" above is what the provider can read. "datasets" is what
          // is actually stored, so a capability is never mistaken for data.
          const datasets = allCapabilities.map((capability) => {
            let present = false;
            let session: "eod" | "static" | null = null;
            let note: string | null = null;
            switch (capability) {
              case "companyList":
              case "securityList":
                present = summary.companies > 0;
                session = "static";
                break;
              case "sectors":
                present = summary.companies > 0;
                session = "static";
                note = "derived from the company master";
                break;
              case "indices":
                present = indexSymbols.length > 0;
                session = "static";
                note = "derived list of stored index series";
                break;
              case "dailyOhlc":
                present = summary.candles > 0;
                session = "eod";
                break;
              case "indexHistory":
                present = indexSymbols.length > 0;
                session = "eod";
                break;
              case "liveQuotes":
                present = summary.quotes > 0;
                session = "eod";
                note = "end-of-day closes only; there is no live feed";
                break;
              case "marketSummary":
                present = Boolean(marketSnapshot);
                session = present ? "eod" : null;
                break;
              case "sectorPerformance":
                present =
                  Array.isArray(sectorSnapshot?.data) &&
                  sectorSnapshot.data.length > 0;
                session = present ? "eod" : null;
                break;
              case "floorsheet":
                present = floorsheetDays > 0;
                session = present ? "eod" : null;
                note = present
                  ? `${floorsheetDays} stored trading day${floorsheetDays === 1 ? "" : "s"}`
                  : "only the latest public floorsheet page is available";
                break;
              case "brokerFlows":
                present = brokerFlowDays > 0;
                session = present ? "eod" : null;
                note = "derived from the stored floorsheet";
                break;
              case "fundamentals":
                present = fundamentalKeys > 0;
                session = present ? "eod" : null;
                note = present
                  ? "latest displayed key ratios per company (not audited history)"
                  : null;
                break;
              case "fundamentalsHistory":
                present = historyKeys > 0;
                session = present ? "eod" : null;
                note = present
                  ? "only the periods the public pages display"
                  : null;
                break;
              case "corporateActions":
                present = corporateActionKeys > 0;
                session = present ? "eod" : null;
                note = "dividend/bonus/right history as displayed by Merolagani";
                break;
              case "ipos":
                present =
                  Array.isArray(ipoSnapshot?.data) && ipoSnapshot.data.length > 0;
                session = present ? "eod" : null;
                note = "ShareSansar upcoming/past issue list";
                break;
              case "news":
                present =
                  Array.isArray(newsSnapshot?.data) && newsSnapshot.data.length > 0;
                session = present ? "eod" : null;
                break;
              case "intradayOhlc":
                session = null;
                note = "no free historical intraday source";
                break;
              case "mutualFundHoldings":
                session = null;
                note = "portfolio holdings are only published as PDFs";
                break;
              default:
                present = false;
            }
            const implemented = available.includes(capability);
            return {
              capability,
              implemented,
              available: present,
              session,
              classification: present
                ? derivedFromMaster.has(capability)
                  ? "DERIVED"
                  : classification
                : "MISSING",
              unavailableReason: present
                ? null
                : implemented
                  ? "the provider can read this dataset, but the source does not publish it and nothing is stored"
                  : "not provided by this source",
              note,
            };
          });
          sendJson(response, 200, {
            providerId,
            classification,
            available,
            missing: allCapabilities.filter(
              (capability) => !available.includes(capability),
            ),
            datasets,
            store: summary,
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/backtest/coverage"
        ) {
          let symbols: string[];
          try {
            symbols = parseBacktestSymbols(
              url.searchParams.get("symbols"),
              MAX_COVERAGE_SYMBOLS,
            );
          } catch (error) {
            sendJson(response, 400, { error: errorText(error) });
            return;
          }
          const fromText = url.searchParams.get("from");
          const toText = url.searchParams.get("to");
          const from = fromText ? normalizeExDate(fromText) : null;
          const to = toText ? normalizeExDate(toText) : null;
          if (fromText && !from) {
            sendJson(response, 400, { error: "from must be a YYYY-MM-DD date" });
            return;
          }
          if (toText && !to) {
            sendJson(response, 400, { error: "to must be a YYYY-MM-DD date" });
            return;
          }
          if (from && to && from > to) {
            sendJson(response, 400, { error: "from must not be after to" });
            return;
          }
          const coverage = backtestCoverage(symbols, from, to);
          sendJson(response, 200, {
            ...coverage,
            generatedAt: new Date().toISOString(),
          });
          return;
        }

        if (
          request.method === "POST" &&
          url.pathname === "/api/backtest/run"
        ) {
          const body = await readBody(request);
          try {
            const symbols = parseBacktestSymbols(
              body.symbols,
              MAX_BACKTEST_SYMBOLS,
            );
            const fromText = bodyText(body.from);
            const toText = bodyText(body.to);
            const from = fromText ? normalizeExDate(fromText) : null;
            const to = toText ? normalizeExDate(toText) : null;
            if (fromText && !from) {
              throw new RangeError("from must be a YYYY-MM-DD date");
            }
            if (toText && !to) {
              throw new RangeError("to must be a YYYY-MM-DD date");
            }
            if (from && to && from > to) {
              throw new RangeError("from must not be after to");
            }
            const strategy = strategyFromBody(body.strategy);
            const capital = bodyNumber(body.capital);
            if (!Number.isFinite(capital) || capital <= 0) {
              throw new RangeError("capital must be greater than zero");
            }
            let positionSizing: PositionSizing;
            if (
              body.positionAmount !== undefined &&
              body.positionAmount !== null &&
              body.positionAmount !== ""
            ) {
              const amount = bodyNumber(body.positionAmount);
              if (!Number.isFinite(amount) || amount <= 0) {
                throw new RangeError("positionAmount must be greater than zero");
              }
              positionSizing = { mode: "fixed", amount };
            } else {
              const percent =
                body.positionPercent === undefined ||
                body.positionPercent === null ||
                body.positionPercent === ""
                  ? 20
                  : bodyNumber(body.positionPercent);
              if (!Number.isFinite(percent) || percent <= 0 || percent > 100) {
                throw new RangeError(
                  "positionPercent must be greater than 0 and at most 100",
                );
              }
              positionSizing = { mode: "percent", percent };
            }
            const maxPositions =
              body.maxPositions === undefined ||
              body.maxPositions === null ||
              body.maxPositions === ""
                ? 5
                : bodyNumber(body.maxPositions);
            if (
              !Number.isInteger(maxPositions) ||
              maxPositions < 1 ||
              maxPositions > 50
            ) {
              throw new RangeError(
                "maxPositions must be an integer between 1 and 50",
              );
            }
            const costs = costsFromBody(body);
            const stopLossPercent = bodyOptionalNumber(body.stopLossPercent);
            if (
              stopLossPercent !== undefined &&
              stopLossPercent !== null &&
              (!Number.isFinite(stopLossPercent) ||
                stopLossPercent <= 0 ||
                stopLossPercent >= 100)
            ) {
              throw new RangeError(
                "stopLossPercent must be greater than 0 and below 100",
              );
            }
            const takeProfitPercent = bodyOptionalNumber(body.takeProfitPercent);
            if (
              takeProfitPercent !== undefined &&
              takeProfitPercent !== null &&
              (!Number.isFinite(takeProfitPercent) || takeProfitPercent <= 0)
            ) {
              throw new RangeError(
                "takeProfitPercent must be greater than zero",
              );
            }

            const coverage = backtestCoverage(symbols, from, to);
            if (!coverage.summary.allEligible) {
              const blocked = coverage.symbols
                .filter((row) => !row.eligible)
                .map((row) => row.symbol);
              sendJson(response, 400, {
                error: `backtest gate refused: ${blocked.join(", ")} has unresolved or missing corporate-action coverage`,
                coverage,
              });
              return;
            }

            const companies = new Map(
              store.getCompanies(providerId).map((company) => [
                company.symbol.toUpperCase(),
                company,
              ]),
            );
            const seriesInputs: Array<{
              symbol: string;
              candles: Candle[];
              actions: ResolvedCorporateAction[];
            }> = [];
            let totalBars = 0;
            for (const symbol of symbols) {
              const candles = store.getCandleSeries(providerId, symbol).candles;
              const inRange = candles.filter((candle) => {
                const day = candle.timestamp.slice(0, 10);
                return (!from || day >= from) && (!to || day <= to);
              });
              if (inRange.length > MAX_BACKTEST_BARS_PER_SYMBOL) {
                throw new RangeError(
                  `${symbol}: ${inRange.length} sessions exceed the per-symbol limit of ${MAX_BACKTEST_BARS_PER_SYMBOL}; narrow the date range`,
                );
              }
              totalBars += inRange.length;
              const snapshot = store.getSnapshotWithProvenance<unknown[]>(
                providerId,
                "corporateActions",
                symbol,
              );
              const company = companies.get(symbol);
              const resolution = resolveCorporateActions(
                snapshot && Array.isArray(snapshot.data) ? snapshot.data : null,
                {
                  symbol,
                  ...(company?.paidUpValue !== undefined
                    ? { parValue: company.paidUpValue }
                    : {}),
                },
              );
              if (resolution.unresolved.length > 0) {
                throw new RangeError(
                  `${symbol}: corporate-action coverage is incomplete: ${resolution.unresolved[0]?.reason ?? "unresolved action"}`,
                );
              }
              seriesInputs.push({
                symbol,
                candles,
                actions: resolution.resolved,
              });
            }
            if (totalBars > MAX_BACKTEST_BARS) {
              throw new RangeError(
                `${totalBars} sessions exceed the total limit of ${MAX_BACKTEST_BARS}; narrow the range or use fewer symbols`,
              );
            }

            const benchmarkSymbol = (
              bodyText(body.benchmarkSymbol) ?? "NEPSE"
            ).toUpperCase();
            const benchmarkCandles = store.getCandleSeries(
              providerId,
              benchmarkSymbol,
              "index",
            ).candles;
            const config: BacktestConfig = {
              strategy,
              initialCapital: capital,
              positionSizing,
              maxPositions,
              ...(from ? { from } : {}),
              ...(to ? { to } : {}),
              costs,
              ...(stopLossPercent !== undefined && stopLossPercent !== null
                ? { stopLossPercent }
                : {}),
              ...(takeProfitPercent !== undefined && takeProfitPercent !== null
                ? { takeProfitPercent }
                : {}),
              benchmark:
                benchmarkCandles.length >= 2
                  ? { symbol: benchmarkSymbol, candles: benchmarkCandles }
                  : null,
            };
            const result = runBacktest({ symbols: seriesInputs, config });
            sendJson(response, 200, { result });
          } catch (error) {
            sendJson(response, 400, { error: errorText(error) });
          }
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/companies") {
          const entries = store.getCompaniesWithProvenance(providerId);
          const views = entries.map((entry) => ({
            symbol: entry.data.symbol,
            ...provenanceView(entry.provenance, "companyList"),
          }));
          sendJson(response, 200, {
            providerId,
            companies: entries.map((entry) => entry.data),
            provenance: Object.fromEntries(
              views.map((view) => [view.symbol, view]),
            ),
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/quotes") {
          const entries = store.getQuotesWithProvenance(providerId);
          const views = entries.map((entry) => ({
            symbol: entry.data.symbol,
            ...provenanceView(
              entry.provenance,
              quoteCapability(entry.data.session, policy.edition),
              entry.data.asOf,
            ),
          }));
          sendJson(response, 200, {
            providerId,
            quotes: entries.map((entry) => entry.data),
            provenance: Object.fromEntries(
              views.map((view) => [view.symbol, view]),
            ),
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/indices") {
          const snapshot = store.getSnapshotWithProvenance<
            Array<{ symbol: string; name: string; isSector: boolean }>
          >(providerId, "indices", "all");
          const listed =
            snapshot?.data ??
            store.getSymbolsWithCandles(providerId, "index").map((symbol) => ({
              symbol,
              name: symbol,
              isSector: false,
            }));
          const indices = listed.map((index) => {
            const entries = store.getCandlesWithProvenance({
              providerId,
              kind: "index",
              symbol: index.symbol,
            });
            const latest = entries.at(-1);
            const previous = entries.at(-2);
            const view = latest
              ? provenanceView(
                  latest.provenance,
                  "indexHistory",
                  latest.data.timestamp,
                )
              : null;
            const value = latest?.data.close ?? null;
            const previousClose = previous?.data.close ?? null;
            const change =
              value !== null && previousClose !== null
                ? Math.round((value - previousClose) * 10_000) / 10_000
                : null;
            const changePercent =
              change !== null && previousClose !== null && previousClose !== 0
                ? Math.round((change / previousClose) * 1_000_000) / 10_000
                : null;
            return {
              ...index,
              value,
              previousClose,
              change,
              changePercent,
              asOf: latest?.data.timestamp ?? null,
              provenance: view,
            };
          });
          const views = indices
            .map((index) => index.provenance)
            .filter((view): view is ProvenanceView => view !== null);
          sendJson(response, 200, {
            providerId,
            indices,
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/summary") {
          const summaryEntry = store.getSnapshotWithProvenance(
            providerId,
            "marketSummary",
            "latest",
          );
          const sectorEntry = store.getSnapshotWithProvenance<
            unknown[]
          >(providerId, "sectorPerformance", "latest");
          // An empty snapshot is not market data. Older imports may have left
          // one behind; ignore it rather than reporting a populated capability.
          const sectorData =
            Array.isArray(sectorEntry?.data) && sectorEntry.data.length > 0
              ? sectorEntry.data
              : null;
          const summaryView = summaryEntry
            ? provenanceView(summaryEntry.provenance, "marketSummary")
            : null;
          const sectorView = sectorData
            ? provenanceView(sectorEntry!.provenance, "sectorPerformance")
            : null;
          sendJson(response, 200, {
            providerId,
            summary: summaryEntry?.data ?? null,
            sectors: sectorData,
            provenance: {
              summary: summaryView,
              sectors: sectorView,
            },
            dataState: summarizeProvenance(
              [summaryView, sectorView].filter(
                (view): view is ProvenanceView => view !== null,
              ),
            ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/news") {
          const entry = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "news",
            "latest",
          );
          const view = entry
            ? provenanceView(entry.provenance, "news")
            : null;
          sendJson(response, 200, {
            providerId,
            news: entry?.data ?? [],
            provenance: view,
            dataState: summarizeProvenance(view ? [view] : []),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/ipos") {
          const entry = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "ipos",
            "all",
          );
          const view = entry ? provenanceView(entry.provenance, "ipos") : null;
          sendJson(response, 200, {
            providerId,
            ipos: entry?.data ?? [],
            provenance: view,
            dataState: summarizeProvenance(view ? [view] : []),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/fundamentals/latest"
        ) {
          const entries = store.listSnapshotsWithProvenance<{ symbol?: string }>(
            providerId,
            "fundamentals",
          );
          const views = entries.map((entry) =>
            provenanceView(entry.provenance, "fundamentals"),
          );
          const newest = views.reduce<ProvenanceView | null>(
            (best, view) => (!best || view.fetchedAt > best.fetchedAt ? view : best),
            null,
          );
          // The stored "latest" snapshot is one period (e.g. Merolagani key
          // ratios), so statement-only metrics such as ROE/ROA/NPL from a
          // quarterly report would be missing. Fill each metric the latest
          // lacks from the newest history period that has it; every filled
          // value keeps its own period so nothing is relabelled.
          type Metric = { period?: string; reportedAt?: string } & Record<string, unknown>;
          type Snapshot = {
            symbol?: string;
            period?: string;
            asOf?: string;
            reportedAt?: string;
            metrics?: Record<string, Metric>;
          };
          const histories = new Map<string, Snapshot[]>();
          for (const entry of store.listSnapshotsWithProvenance<Snapshot[]>(
            providerId,
            "fundamentalsHistory",
          )) {
            if (Array.isArray(entry.data)) histories.set(entry.naturalKey, entry.data);
          }
          const rank = (snapshot: Snapshot) => snapshot.reportedAt ?? snapshot.asOf ?? "";
          const rows = entries.map((entry) => {
            const base = entry.data as Snapshot;
            const symbol = base.symbol ?? entry.naturalKey;
            const metrics: Record<string, Metric> = {};
            for (const [key, metric] of Object.entries(base.metrics ?? {})) {
              metrics[key] = { ...metric, period: metric.period ?? base.period };
            }
            const history = [...(histories.get(entry.naturalKey) ?? [])].sort((a, b) =>
              rank(b).localeCompare(rank(a)),
            );
            const filled: string[] = [];
            for (const snapshot of history) {
              for (const [key, metric] of Object.entries(snapshot.metrics ?? {})) {
                if (metrics[key] || metric === null || metric.value === null) continue;
                metrics[key] = { ...metric, period: metric.period ?? snapshot.period };
                filled.push(key);
              }
            }
            return {
              ...base,
              symbol,
              metrics,
              ...(filled.length > 0 ? { filledFromHistory: filled } : {}),
            };
          });
          sendJson(response, 200, {
            providerId,
            rows,
            provenance: newest,
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/corporate-actions/all"
        ) {
          const entries = store.listSnapshotsWithProvenance<unknown>(
            providerId,
            "corporateActions",
          );
          const views = entries.map((entry) =>
            provenanceView(entry.provenance, "corporateActions"),
          );
          const newest = views.reduce<ProvenanceView | null>(
            (best, view) => (!best || view.fetchedAt > best.fetchedAt ? view : best),
            null,
          );
          const actions = entries.flatMap((entry) =>
            Array.isArray(entry.data)
              ? (entry.data as Array<Record<string, unknown>>).map((action) => ({
                  ...action,
                  symbol:
                    typeof action.symbol === "string" && action.symbol
                      ? action.symbol
                      : entry.naturalKey,
                }))
              : [],
          );
          sendJson(response, 200, {
            providerId,
            actions,
            provenance: newest,
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/company-events"
        ) {
          const symbol =
            (url.searchParams.get("symbol") ?? "").trim().toUpperCase() || null;
          const type = (url.searchParams.get("type") ?? "").trim().toLowerCase();
          const limit = integerParam(url.searchParams.get("limit"), 200, 1, 5000);
          if (limit === null) {
            sendJson(response, 400, { error: "limit must be an integer" });
            return;
          }
          const file = readCompanyEvents();
          if (!file) {
            sendJson(response, 200, {
              providerId,
              symbol,
              types: [],
              events: [],
              total: 0,
              source: null,
              unavailableReason: `${COMPANY_EVENTS_FILE} has not been written to the data folder yet (run personal:details)`,
              dataState: emptyDataState("MISSING"),
            });
            return;
          }
          const matched = file.events.filter(
            (event) =>
              (symbol === null || event.symbol === symbol) &&
              (!type || event.type.toLowerCase() === type),
          );
          const fetchedAt = file.lastFetchedAt ?? file.modifiedAt;
          const classification = sourceClassification();
          const view =
            file.events.length > 0
              ? provenanceView(
                  {
                    providerId,
                    sourceType: provider?.descriptor.sourceType ?? "unofficial",
                    termsStatus: provider?.descriptor.termsStatus ?? "unverified",
                    productionReady: false,
                    fetchedAt,
                    asOf: fetchedAt,
                    classification,
                  },
                  "corporateActions",
                )
              : null;
          sendJson(response, 200, {
            providerId,
            symbol,
            types: file.types,
            events: matched.slice(0, limit),
            total: matched.length,
            source: { file: file.path, modifiedAt: file.modifiedAt },
            unavailableReason:
              file.events.length === 0 ? `${COMPANY_EVENTS_FILE} has no event rows` : null,
            dataState: view
              ? { ...summarizeProvenance([view]), classification }
              : emptyDataState("MISSING"),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/fundamentals"
        ) {
          const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
          if (!symbol) {
            sendJson(response, 200, {
              providerId,
              symbols: store.listSnapshotKeys(providerId, "fundamentals"),
            });
            return;
          }
          const latest = store.getSnapshotWithProvenance(
            providerId,
            "fundamentals",
            symbol,
          );
          const history = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "fundamentalsHistory",
            symbol,
          );
          if (!latest && !history) {
            sendJson(response, 404, {
              providerId,
              symbol,
              error: "no stored fundamentals for this symbol",
            });
            return;
          }
          const latestView = latest
            ? provenanceView(latest.provenance, "fundamentals")
            : null;
          const historyView = history
            ? provenanceView(history.provenance, "fundamentalsHistory")
            : null;
          sendJson(response, 200, {
            providerId,
            symbol,
            latest: latest?.data ?? null,
            history: history?.data ?? [],
            provenance: { latest: latestView, history: historyView },
            dataState: summarizeProvenance(
              [latestView, historyView].filter(
                (view): view is ProvenanceView => view !== null,
              ),
            ),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/corporate-actions"
        ) {
          const symbol = (url.searchParams.get("symbol") ?? "").toUpperCase();
          if (!symbol) {
            sendJson(response, 200, {
              providerId,
              symbols: store.listSnapshotKeys(providerId, "corporateActions"),
            });
            return;
          }
          const entry = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "corporateActions",
            symbol,
          );
          const view = entry
            ? provenanceView(entry.provenance, "corporateActions")
            : null;
          sendJson(response, 200, {
            providerId,
            symbol,
            actions: entry?.data ?? [],
            provenance: view,
            dataState: summarizeProvenance(view ? [view] : []),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/floorsheet"
        ) {
          const dates = store.listSnapshotKeys(providerId, "floorsheet");
          const date = url.searchParams.get("date") ?? dates[0];
          if (!date) {
            sendJson(response, 200, {
              providerId,
              date: null,
              trades: [],
              availableDates: [],
              dataState: summarizeProvenance([]),
            });
            return;
          }
          const entry = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "floorsheet",
            date,
          );
          const view = entry
            ? provenanceView(entry.provenance, "floorsheet")
            : null;
          sendJson(response, 200, {
            providerId,
            date,
            trades: entry?.data ?? [],
            availableDates: dates,
            provenance: view,
            dataState: summarizeProvenance(view ? [view] : []),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/broker-flows"
        ) {
          const dates = store.listSnapshotKeys(providerId, "brokerFlows");
          const date = url.searchParams.get("date") ?? dates[0];
          if (!date) {
            sendJson(response, 200, {
              providerId,
              date: null,
              flows: [],
              availableDates: [],
              dataState: summarizeProvenance([]),
            });
            return;
          }
          const entry = store.getSnapshotWithProvenance<unknown[]>(
            providerId,
            "brokerFlows",
            date,
          );
          const view = entry
            ? provenanceView(entry.provenance, "brokerFlows")
            : null;
          sendJson(response, 200, {
            providerId,
            date,
            flows: entry?.data ?? [],
            availableDates: dates,
            provenance: view,
            dataState: summarizeProvenance(view ? [view] : []),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/mutual-funds"
        ) {
          const symbols = store.listSnapshotKeys(providerId, "fundamentals");
          const funds = symbols
            .map((symbol) => {
              const entry = store.getSnapshotWithProvenance<{
                asOf?: string;
                period?: string;
                metrics?: Record<
                  string,
                  { value?: number; unit?: string; reportedAt?: string }
                >;
              }>(providerId, "fundamentals", symbol);
              const metrics = entry?.data?.metrics ?? {};
              const navMetrics = Object.fromEntries(
                Object.entries(metrics).filter(([name]) =>
                  [
                    "nav",
                    "navDaily",
                    "navWeekly",
                    "navMonthly",
                    "close",
                    "fundSize",
                    "premiumDiscountPercent",
                  ].includes(name),
                ),
              );
              if (Object.keys(navMetrics).length === 0) return null;
              return {
                symbol,
                asOf: entry?.data?.asOf ?? null,
                period: entry?.data?.period ?? null,
                metrics: navMetrics,
              };
            })
            .filter((fund): fund is NonNullable<typeof fund> => fund !== null);
          sendJson(response, 200, { providerId, funds });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/intraday") {
          const symbol = url.searchParams.get("symbol");
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const kind =
            url.searchParams.get("kind") === "index" ? "index" : "equity";
          const timeframe = url.searchParams.get("timeframe") ?? "1min";
          const session = url.searchParams.get("session") ?? undefined;
          const refresh = url.searchParams.get("refresh") !== "0";

          let feed: Awaited<ReturnType<typeof live.intraday>> | null = null;
          if (refresh) {
            feed = await live.intraday(symbol, kind);
            if (feed.series.length > 0) rememberIntraday(feed);
          }

          const candles = store.getIntradayCandles({
            providerId,
            kind,
            symbol,
            timeframe,
            ...(session ? { session } : {}),
            limit: 2_000,
          });
          const sessions = store.listIntradaySessions(providerId, kind, symbol);
          const summary = store.getIntradaySummary(
            providerId,
            kind,
            symbol,
            timeframe,
          );
          sendJson(response, 200, {
            providerId,
            symbol: symbol.toUpperCase(),
            kind,
            timeframe,
            session: session ?? feed?.session ?? sessions[0] ?? null,
            sessions,
            points: feed?.points ?? summary.count,
            asOf: summary.asOf,
            fetchedAt: summary.fetchedAt,
            candles,
            live: feed
              ? {
                  enabled: feed.enabled,
                  asOf: feed.asOf,
                  fetchedAt: feed.fetchedAt,
                  points: feed.points,
                  lastError: feed.lastError,
                }
              : null,
            source: feed?.source ?? LIVE_SOURCE,
            disclaimer: feed?.disclaimer ?? LIVE_DISCLAIMER,
            classification: "UNVERIFIED",
            note:
              "Latest-session price points from NEPSE's public graph endpoint, resampled into bars. The source publishes no volume, so volume is zero and bars exist only where the price changed.",
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/candles") {
          const symbol = url.searchParams.get("symbol");
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const kind =
            url.searchParams.get("kind") === "index" ? "index" : "equity";
          const namespace =
            url.searchParams.get("provider") ?? providerId;
          const entries = store.getCandlesWithProvenance({
            providerId: namespace,
            kind,
            symbol,
            timeframe: url.searchParams.get("timeframe") ?? "1day",
            ...(url.searchParams.get("from")
              ? { from: url.searchParams.get("from")! }
              : {}),
            ...(url.searchParams.get("to")
              ? { to: url.searchParams.get("to")! }
              : {}),
          });
          const latest = entries.at(-1);
          const seriesView = latest
            ? provenanceView(
                latest.provenance,
                kind === "index" ? "indexHistory" : "dailyOhlc",
                latest.data.timestamp,
              )
            : null;
          const rawCandles = entries.map((entry) => entry.data);
          let candles = rawCandles;
          let adjustment: {
            classification: "DERIVED";
            applied: number;
            unresolved: number;
            validation: { ok: boolean; issues: string[]; warnings: string[] };
          } | null = null;
          if (url.searchParams.get("adjusted") === "1") {
            try {
              const actionEntry = store.getSnapshotWithProvenance<unknown[]>(
                providerId,
                "corporateActions",
                symbol.toUpperCase(),
              );
              const resolved = resolveCorporateActions(actionEntry?.data ?? [], {
                symbol: symbol.toUpperCase(),
              });
              const result = adjustCandles(rawCandles, resolved.resolved, {
                mode: "price",
                symbol: symbol.toUpperCase(),
              });
              candles = result.candles;
              adjustment = {
                classification: "DERIVED",
                applied: result.actions.filter(
                  (action) => action.status === "applied",
                ).length,
                unresolved: resolved.unresolved.length,
                validation: result.validation,
              };
            } catch (error) {
              adjustment = {
                classification: "DERIVED",
                applied: 0,
                unresolved: 0,
                validation: {
                  ok: false,
                  issues: [errorText(error)],
                  warnings: [],
                },
              };
            }
          }
          sendJson(response, 200, {
            providerId: namespace,
            symbol: symbol.toUpperCase(),
            kind,
            candles,
            ...(adjustment ? { adjustment } : {}),
            provenance: seriesView,
            dataState: seriesView
              ? summarizeProvenance([seriesView])
              : emptyDataState(
                  provider
                    ? classificationForSourceType(provider.descriptor.sourceType)
                    : "MISSING",
                ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/analysis") {
          const symbol = url.searchParams.get("symbol");
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const namespace =
            url.searchParams.get("provider") ?? providerId;
          const entries = store.getCandlesWithProvenance({
            providerId: namespace,
            kind: "equity",
            symbol,
            ...(url.searchParams.get("from")
              ? { from: url.searchParams.get("from")! }
              : {}),
            ...(url.searchParams.get("to")
              ? { to: url.searchParams.get("to")! }
              : {}),
          });
          const candles = entries.map((entry) => entry.data);
          const latest = entries.at(-1);
          const seriesView = latest
            ? provenanceView(
                latest.provenance,
                "dailyOhlc",
                latest.data.timestamp,
              )
            : null;
          sendJson(response, 200, {
            providerId: namespace,
            symbol: symbol.toUpperCase(),
            analysis: candles.length > 0 ? analyzeCandles(candles) : null,
            provenance: seriesView,
            dataState: seriesView
              ? summarizeProvenance([seriesView])
              : emptyDataState(
                  provider
                    ? classificationForSourceType(provider.descriptor.sourceType)
                    : "MISSING",
                ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/ai/outlook") {
          const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const horizon = integerParam(url.searchParams.get("horizon"), 1, 1, 20);
          if (horizon === null) {
            sendJson(response, 400, { error: "horizon must be an integer between 1 and 20" });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const entries = store.getCandlesWithProvenance({
            providerId: namespace,
            kind: "equity",
            symbol,
            timeframe: "1day",
          });
          const candles = entries.map((entry) => entry.data);
          const key = `${namespace}|${symbol}|${horizon}|${store.dataVersion()}`;
          let outlook = aiCache.get(key);
          if (!outlook) {
            outlook = aiOutlook(candles, {
              horizon,
              rangeHorizon: Math.max(5, horizon),
            });
            if (aiCache.size >= 128) aiCache.clear();
            aiCache.set(key, outlook);
          }
          const latest = entries.at(-1);
          const seriesView = latest
            ? provenanceView(
                latest.provenance,
                "dailyOhlc",
                latest.data.timestamp,
              )
            : null;
          sendJson(response, 200, {
            providerId: namespace,
            symbol,
            outlook,
            provenance: seriesView,
            dataState: seriesView
              ? summarizeProvenance([seriesView])
              : emptyDataState(
                  provider
                    ? classificationForSourceType(provider.descriptor.sourceType)
                    : "MISSING",
                ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/screener") {
          const namespace =
            url.searchParams.get("provider") ?? providerId;
          const data = await screenerData(namespace);
          // Freshness depends on the clock, so provenance is attached per request.
          const views: ProvenanceView[] = [];
          const rows = data.entries.map((entry) => {
            const view = provenanceView(entry.provenance, "dailyOhlc", entry.asOf);
            views.push(view);
            return { ...entry.row, provenance: view };
          });
          sendJson(response, 200, {
            providerId: namespace,
            generatedAt: data.generatedAt,
            rows,
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/signal-desk") {
          const limit = integerParam(url.searchParams.get("limit"), 150, 20, 300);
          const minTurnover = numberParam(
            url.searchParams.get("minTurnover"),
            500_000,
            0,
            100_000_000,
          );
          const expectancyLimit = integerParam(
            url.searchParams.get("expectancyLimit"),
            12,
            0,
            30,
          );
          const minObservations = integerParam(
            url.searchParams.get("minObservations"),
            120,
            30,
            3000,
          );
          if (
            limit === null ||
            minTurnover === null ||
            expectancyLimit === null ||
            minObservations === null
          ) {
            sendJson(response, 400, {
              error:
                "limit, minTurnover, expectancyLimit and minObservations must be numbers",
            });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const { result, screener } = await signalDeskData(namespace, {
            limit,
            minTurnover,
            includeStale: url.searchParams.get("includeStale") === "1",
            expectancyLimit,
            minObservations,
          });
          const bySymbol = new Map(
            screener.entries.map((entry) => [entry.row.symbol, entry]),
          );
          const views: ProvenanceView[] = [];
          const rows = result.rows.map((row) => {
            const entry = bySymbol.get(row.symbol);
            if (!entry) return row;
            const view = provenanceView(
              entry.provenance,
              "dailyOhlc",
              entry.asOf,
            );
            views.push(view);
            return { ...row, provenance: view };
          });
          sendJson(response, 200, {
            providerId: namespace,
            ...result,
            rows,
            dataState: summarizeProvenance(views),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/stocks-pro") {
          const namespace = url.searchParams.get("provider") ?? providerId;
          const { result, screener } = await signalDeskData(namespace, {
            limit: 300,
            minTurnover: 500_000,
            includeStale: false,
            // The board needs the ranked rows and setup geometry, not the
            // expensive per-symbol expectancy table.
            expectancyLimit: 0,
            minObservations: 120,
          });
          const screenBySymbol = new Map(
            screener.entries.map((entry) => [entry.row.symbol, entry.row]),
          );
          const companyBySymbol = new Map(
            store
              .getCompanies(namespace)
              .map((company) => [company.symbol, company]),
          );
          sendJson(response, 200, {
            providerId: namespace,
            ...buildStocksPro(
              result.rows,
              screenBySymbol,
              companyBySymbol,
              result.latestSession,
              result.scanned,
            ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/intelligence") {
          const namespace = url.searchParams.get("provider") ?? providerId;
          const overview = await intelligence.getOverview(namespace);
          sendJson(response, 200, overview);
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/intelligence/stock"
        ) {
          const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const detail = await intelligence.getStockDetail(namespace, symbol);
          if (!detail) {
            sendJson(response, 404, {
              providerId: namespace,
              symbol,
              error: "symbol is not in the stored universe",
            });
            return;
          }
          sendJson(response, 200, detail);
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/intelligence/fundamentals"
        ) {
          const namespace = url.searchParams.get("provider") ?? providerId;
          const overview = await fundamentalsIntelligence.getOverview(namespace);
          sendJson(response, 200, overview);
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/intelligence/fundamental"
        ) {
          const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const detail = await fundamentalsIntelligence.getFundamentalDetail(
            namespace,
            symbol,
          );
          if (!detail) {
            sendJson(response, 404, {
              providerId: namespace,
              symbol,
              error: "symbol is not an active equity in the stored universe",
            });
            return;
          }
          sendJson(response, 200, detail);
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/intelligence/board") {
          const namespace = url.searchParams.get("provider") ?? providerId;
          const board = await decisionIntelligence.getBoard(namespace);
          sendJson(response, 200, board);
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/intelligence/decision"
        ) {
          const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const detail = await decisionIntelligence.getDecisionDetail(
            namespace,
            symbol,
          );
          if (!detail) {
            sendJson(response, 404, {
              providerId: namespace,
              symbol,
              error: "symbol is not an active equity in the stored universe",
            });
            return;
          }
          sendJson(response, 200, detail);
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/intelligence/news") {
          const parsed = parseNewsQuery(url.searchParams);
          if ("error" in parsed) {
            sendJson(response, 400, { error: parsed.error });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const news = await newsIntelligence.getNews(namespace, parsed.query);
          sendJson(response, 200, news);
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/setups") {
          const symbol = (url.searchParams.get("symbol") ?? "").trim().toUpperCase();
          if (!symbol) {
            sendJson(response, 400, { error: "symbol is required" });
            return;
          }
          const limit = integerParam(url.searchParams.get("limit"), 30, 1, 100);
          const minConfidence = integerParam(
            url.searchParams.get("minConfidence"),
            0,
            0,
            100,
          );
          const minRiskReward = numberParam(
            url.searchParams.get("minRiskReward"),
            0,
            0,
            20,
          );
          if (limit === null || minConfidence === null || minRiskReward === null) {
            sendJson(response, 400, { error: "invalid setup filters" });
            return;
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const entries = store.getCandlesWithProvenance({
            providerId: namespace,
            kind: "equity",
            symbol,
            timeframe: "1day",
          });
          const candles = entries.map((entry) => entry.data);
          const setups =
            candles.length > 0
              ? detectTradeSetups(candles.slice(-600), {
                  symbol,
                  limit,
                  minConfidence,
                  minRiskReward,
                })
              : [];
          const latest = entries.at(-1);
          const view = latest
            ? provenanceView(latest.provenance, "dailyOhlc", latest.data.timestamp)
            : null;
          sendJson(response, 200, {
            providerId: namespace,
            symbol,
            setups,
            provenance: view,
            dataState: view
              ? summarizeProvenance([view])
              : emptyDataState(
                  provider
                    ? classificationForSourceType(provider.descriptor.sourceType)
                    : "MISSING",
                ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/setups/scan") {
          const limit = integerParam(url.searchParams.get("limit"), 120, 10, 300);
          const minConfidence = integerParam(
            url.searchParams.get("minConfidence"),
            35,
            0,
            100,
          );
          const minRiskReward = numberParam(
            url.searchParams.get("minRiskReward"),
            1.2,
            0,
            20,
          );
          const perSymbol = integerParam(url.searchParams.get("perSymbol"), 8, 1, 20);
          const maxSetups = integerParam(
            url.searchParams.get("maxSetups"),
            200,
            1,
            500,
          );
          if (
            limit === null ||
            minConfidence === null ||
            minRiskReward === null ||
            perSymbol === null ||
            maxSetups === null
          ) {
            sendJson(response, 400, { error: "invalid setup scan filters" });
            return;
          }
          const rawSymbols = url.searchParams.get("symbols");
          let symbols: string[] | null = null;
          if (rawSymbols !== null) {
            symbols = [
              ...new Set(
                rawSymbols
                  .split(",")
                  .map((item) => item.trim().toUpperCase())
                  .filter(Boolean),
              ),
            ].slice(0, 60);
            if (symbols.length === 0) {
              sendJson(response, 400, { error: "symbols must contain at least one symbol" });
              return;
            }
          }
          const namespace = url.searchParams.get("provider") ?? providerId;
          const { result, screener } = await setupScanData(namespace, {
            limit,
            minConfidence,
            minRiskReward,
            perSymbol,
            maxSetups,
            symbols,
          });
          const latestSession =
            screener?.sessions[0] ??
            (result.setups.length > 0
              ? result.setups
                  .map((setup) => setup.asOf.slice(0, 10))
                  .sort()
                  .at(-1) ?? null
              : null);
          sendJson(response, 200, {
            providerId: namespace,
            latestSession,
            ...result,
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/signals") {
          const lookback = integerParam(
            url.searchParams.get("lookback"),
            SCREENER_EVENT_LOOKBACK,
            1,
            SIGNAL_MAX_LOOKBACK,
          );
          if (lookback === null) {
            sendJson(response, 400, {
              error: `lookback must be an integer between 1 and ${SIGNAL_MAX_LOOKBACK}`,
            });
            return;
          }
          const namespace =
            url.searchParams.get("provider") ?? providerId;
          const data = await screenerData(namespace);
          // The last `lookback` MARKET sessions: a symbol whose own last
          // sessions are weeks old does not surface old events as recent.
          const cutoff =
            data.sessions[Math.min(lookback, data.sessions.length) - 1] ?? null;
          sendJson(response, 200, {
            providerId: namespace,
            generatedAt: data.generatedAt,
            latestSession: data.sessions[0] ?? null,
            lookback,
            events:
              cutoff === null
                ? []
                : data.signals.filter(
                    (event) => event.timestamp.slice(0, 10) >= cutoff,
                  ),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/portfolio") {
          const transactions = store.getPortfolioTransactions();
          const priceBySymbol = new Map(
            store
              .getQuotesWithProvenance(providerId)
              .map((entry) => [
                entry.data.symbol.toUpperCase(),
                {
                  symbol: entry.data.symbol,
                  price: entry.data.ltp,
                  asOf: entry.data.asOf,
                  view: provenanceView(
                    entry.provenance,
                    quoteCapability(entry.data.session, policy.edition),
                    entry.data.asOf,
                  ),
                },
              ]),
          );

          let candleFallbacks = 0;
          for (const symbol of new Set(
            transactions.map((transaction) => transaction.symbol),
          )) {
            if (priceBySymbol.has(symbol)) continue;
            const latest = store.getLatestCandleWithProvenance(
              providerId,
              symbol,
            );
            if (!latest) continue;
            candleFallbacks += 1;
            priceBySymbol.set(symbol, {
              symbol,
              price: latest.data.close,
              asOf: latest.data.timestamp,
              view: provenanceView(
                latest.provenance,
                "dailyOhlc",
                latest.data.timestamp,
              ),
            });
          }

          const portfolio = computePortfolio(
            transactions.map(
              (transaction): TradeInput => ({
                symbol: transaction.symbol,
                side: transaction.side,
                quantity: transaction.quantity,
                price: transaction.price,
                fees: transaction.fees,
                tradedAt: transaction.tradedAt,
              }),
            ),
            [...priceBySymbol.values()],
          );

          if (candleFallbacks > 0) {
            portfolio.warnings.push(
              `${candleFallbacks} position${candleFallbacks === 1 ? " uses" : "s use"} the latest stored daily close because no quote is stored`,
            );
          }

          const pricedViews = portfolio.positions
            .map((position) =>
              position.marketPrice === null
                ? null
                : priceBySymbol.get(position.symbol)?.view ?? null,
            )
            .filter((view): view is ProvenanceView => view !== null);
          const stalePriced = pricedViews.filter(
            (view) => view.state === "stale",
          ).length;
          if (stalePriced > 0) {
            portfolio.warnings.push(
              `${stalePriced} priced position${stalePriced === 1 ? " uses" : "s use"} stale prices; market value is not a current valuation`,
            );
          }

          sendJson(response, 200, {
            providerId,
            transactions,
            ...portfolio,
            positions: portfolio.positions.map((position) => ({
              ...position,
              valuation:
                position.marketPrice === null
                  ? null
                  : priceBySymbol.get(position.symbol)?.view ?? null,
            })),
            dataState: summarizeProvenance(pricedViews),
          });
          return;
        }

        if (
          request.method === "POST" &&
          url.pathname === "/api/portfolio/transactions"
        ) {
          const body = await readBody(request);
          const rawSide = String(body.side ?? "")
            .trim()
            .toLowerCase();
          if (rawSide !== "buy" && rawSide !== "sell") {
            sendJson(response, 400, { error: "side must be buy or sell" });
            return;
          }
          const quantity = Number(body.quantity);
          const price = Number(body.price);
          const fees = body.fees === undefined ? 0 : Number(body.fees);
          if (!Number.isFinite(quantity) || quantity <= 0) {
            sendJson(response, 400, { error: "quantity must be positive" });
            return;
          }
          if (!Number.isFinite(price) || price < 0) {
            sendJson(response, 400, { error: "price must be zero or positive" });
            return;
          }
          if (!Number.isFinite(fees) || fees < 0) {
            sendJson(response, 400, { error: "fees must be zero or positive" });
            return;
          }
          const tradedAt = String(
            body.tradedAt ?? new Date().toISOString().slice(0, 10),
          );
          if (!/^\d{4}-\d{2}-\d{2}/.test(tradedAt)) {
            sendJson(response, 400, {
              error: "tradedAt must start with YYYY-MM-DD",
            });
            return;
          }
          try {
            const transaction = store.addPortfolioTransaction({
              symbol: String(body.symbol ?? ""),
              side: rawSide,
              quantity,
              price,
              fees,
              tradedAt,
              notes:
                body.notes === undefined ? null : String(body.notes),
            });
            sendJson(response, 201, { transaction });
          } catch (error) {
            sendJson(response, 400, {
              error: error instanceof Error ? error.message : String(error),
            });
          }
          return;
        }

        if (
          request.method === "POST" &&
          url.pathname === "/api/portfolio/transactions/remove"
        ) {
          const body = await readBody(request);
          const id = Number(body.id);
          if (!Number.isInteger(id) || id <= 0) {
            sendJson(response, 400, { error: "invalid transaction id" });
            return;
          }
          sendJson(response, 200, {
            removed: store.removePortfolioTransaction(id),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/import/status") {
          const inspection = inspectDataDir(config.dataDir);
          sendJson(response, 200, {
            dataDir: config.dataDir,
            edition: policy.edition ?? "licensed",
            canImport: (policy.edition ?? "licensed") === "free",
            files: inspection.files,
            ohlc: inspection.ohlc,
            indices: inspection.indices,
            ready: inspection.ready,
            missing: inspection.missing,
            syncing: syncGate.inFlight,
            syncReason: syncGate.reason,
            store: store.summary(providerId),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/import/history") {
          sendJson(response, 200, {
            providerId,
            entries: store.getImportAudit(20),
          });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/refresh/status") {
          sendJson(response, 200, autoRefresh.status());
          return;
        }

        if (request.method === "POST" && url.pathname === "/api/refresh/run") {
          if ((policy.edition ?? "licensed") !== "free") {
            sendJson(response, 403, {
              error:
                "automatic updates are only enabled in the Free Edition (DATA_EDITION=free)",
            });
            return;
          }
          if (!provider) {
            sendJson(response, 500, {
              error: providerError ?? "free-source provider unavailable",
            });
            return;
          }
          if (!autoRefresh.status().enabled) {
            sendJson(response, 409, {
              error:
                "automatic updates are disabled (set NEPSE_AUTO_REFRESH=1 to enable)",
            });
            return;
          }
          if (autoRefresh.status().running || syncGate.inFlight) {
            sendJson(response, 409, { error: "an import is already running" });
            return;
          }
          const body = await readBody(request);
          // An omitted `details` must fall through to the first-run bootstrap
          // and NEPSE_AUTO_DETAILS; only an explicit boolean overrides it.
          const details =
            typeof body.details === "boolean" ? body.details : undefined;
          // Start the run and return immediately; the UI polls the status.
          void autoRefresh
            .runNow("manual", {
              force: body.force === true,
              ...(details !== undefined ? { details } : {}),
            })
            .catch(() => {
              // The failure is recorded in the status object.
            });
          // runNow sets `running` synchronously before its first await, so a
          // false value here means the run was rejected (for example a
          // scheduled refresh started during readBody) and did not begin.
          if (!autoRefresh.status().running) {
            sendJson(response, 409, { error: "an import is already running" });
            return;
          }
          sendJson(response, 202, { started: true, status: autoRefresh.status() });
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/import/preview") {
          if ((policy.edition ?? "licensed") !== "free") {
            sendJson(response, 403, {
              error: "imports are only enabled in the Free Edition (DATA_EDITION=free)",
            });
            return;
          }
          if (!provider) {
            sendJson(response, 500, {
              error: providerError ?? "free-source provider unavailable",
            });
            return;
          }
          const inspection = inspectDataDir(config.dataDir);
          if (!inspection.ready) {
            sendJson(response, 400, {
              error: `Nothing to preview. Missing ${inspection.missing.join(" and ")} in ${config.dataDir}.`,
            });
            return;
          }
          const now = new Date();
          const from =
            url.searchParams.get("from") ??
            new Date(
              Date.UTC(
                now.getUTCFullYear() - 5,
                now.getUTCMonth(),
                now.getUTCDate(),
              ),
            )
              .toISOString()
              .slice(0, 10);
          const to = url.searchParams.get("to") ?? now.toISOString().slice(0, 10);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) {
            sendJson(response, 400, { error: "from/to must be YYYY-MM-DD" });
            return;
          }
          try {
            const result = await syncPersonalData({
              provider,
              policy,
              store,
              from,
              to,
              dryRun: true,
              files: inspection.presentFiles,
              dataDir: config.dataDir,
            });
            sendJson(response, 200, {
              preview: result,
              files: inspection.files,
              ohlc: inspection.ohlc,
              indices: inspection.indices,
            });
          } catch (error) {
            const detail =
              error instanceof AggregateProviderError
                ? error.errors.map((inner) => inner.message).filter(Boolean).join("; ")
                : error instanceof Error
                  ? error.message
                  : String(error);
            sendJson(response, 400, { error: detail || "preview failed" });
          }
          return;
        }

        if (request.method === "POST" && url.pathname === "/api/import/run") {
          if ((policy.edition ?? "licensed") !== "free") {
            sendJson(response, 403, {
              error:
                "imports are only enabled in the Free Edition (DATA_EDITION=free)",
            });
            return;
          }
          if (!provider) {
            sendJson(response, 500, {
              error: providerError ?? "free-source provider unavailable",
            });
            return;
          }
          // The background refresher also writes this store and data folder.
          // Refuse while it is running so two imports never overlap.
          if (syncGate.inFlight || autoRefresh.status().running) {
            sendJson(response, 409, { error: "a sync is already running" });
            return;
          }

          const inspection = inspectDataDir(config.dataDir);
          if (!inspection.ready) {
            sendJson(response, 400, {
              error: `Nothing to import. Missing ${inspection.missing.join(" and ")} in ${config.dataDir}. Add companies.csv and at least one ohlc/<SYMBOL>.csv file, then try again.`,
            });
            return;
          }

          const body = await readBody(request);
          const now = new Date();
          const from = String(
            body.from ??
              new Date(
                Date.UTC(
                  now.getUTCFullYear() - 5,
                  now.getUTCMonth(),
                  now.getUTCDate(),
                ),
              )
                .toISOString()
                .slice(0, 10),
          );
          const to = String(body.to ?? now.toISOString().slice(0, 10));
          if (
            !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(to)
          ) {
            sendJson(response, 400, { error: "from/to must be YYYY-MM-DD" });
            return;
          }

          // Re-check after the body await: a scheduled refresh may have
          // started while the request body streamed in.
          if (syncGate.inFlight || autoRefresh.status().running) {
            sendJson(response, 409, { error: "a sync is already running" });
            return;
          }

          syncGate.inFlight = true;
          syncGate.reason = "manual import";
          try {
            const result = await syncPersonalData({
              provider,
              policy,
              store,
              from,
              to,
              files: inspection.presentFiles,
              dataDir: config.dataDir,
              ...(typeof body.index === "string" &&
              /^[A-Za-z0-9_-]{1,32}$/.test(body.index)
                ? { indexSymbol: body.index }
                : {}),
            });
            sendJson(response, 200, { result, store: store.summary(providerId) });
          } catch (error) {
            const detail =
              error instanceof AggregateProviderError
                ? error.errors
                    .map((inner) => inner.message)
                    .filter(Boolean)
                    .join("; ")
                : error instanceof Error
                  ? error.message
                  : String(error);
            sendJson(response, 400, {
              error: detail || "import failed",
            });
          } finally {
            syncGate.inFlight = false;
            syncGate.reason = null;
            invalidateScreener();
          }
          return;
        }

        if (request.method === "GET" && url.pathname === "/api/watchlist") {
          sendJson(response, 200, { symbols: store.getWatchlist() });
          return;
        }

        if (request.method === "POST" && url.pathname === "/api/watchlist") {
          const body = await readBody(request);
          const symbol = String(body.symbol ?? "")
            .trim()
            .toUpperCase();
          if (!/^[A-Z0-9._-]{1,24}$/.test(symbol)) {
            sendJson(response, 400, { error: "invalid symbol" });
            return;
          }
          if (body.action === "remove") {
            store.removeFromWatchlist(symbol);
          } else {
            store.addToWatchlist(symbol);
          }
          sendJson(response, 200, { symbols: store.getWatchlist() });
          return;
        }

        // --- trade plans -------------------------------------------------
        const tradePlanMatch = /^\/api\/trade-plans(?:\/(\d+))?$/.exec(
          url.pathname,
        );
        if (tradePlanMatch) {
          const idText = tradePlanMatch[1];
          if (idText === undefined) {
            if (request.method === "GET") {
              try {
                const symbol = url.searchParams.get("symbol") ?? undefined;
                sendJson(response, 200, {
                  plans: store.getTradePlans(symbol),
                });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
            if (request.method === "POST") {
              const body = await readBody(request);
              try {
                const plan = store.addTradePlan(planInputFromBody(body));
                sendJson(response, 201, { plan });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
          } else {
            const id = Number(idText);
            if (request.method === "PATCH") {
              const body = await readBody(request);
              try {
                const plan = store.updateTradePlan(id, planPatchFromBody(body));
                if (!plan) {
                  sendJson(response, 404, { error: "not found" });
                  return;
                }
                sendJson(response, 200, { plan });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
            if (request.method === "DELETE") {
              if (!store.removeTradePlan(id)) {
                sendJson(response, 404, { error: "not found" });
                return;
              }
              sendJson(response, 200, { deleted: true });
              return;
            }
          }
          sendJson(response, 405, { error: "method not allowed" });
          return;
        }

        // --- trade journal ----------------------------------------------
        const journalSnapshotMatch = /^\/api\/journal\/(\d+)\/snapshot$/.exec(
          url.pathname,
        );
        if (journalSnapshotMatch) {
          if (request.method !== "GET") {
            sendJson(response, 405, { error: "method not allowed" });
            return;
          }
          const snapshot = store.getJournalSnapshot(
            Number(journalSnapshotMatch[1]),
          );
          if (!snapshot) {
            sendJson(response, 404, { error: "not found" });
            return;
          }
          response.writeHead(200, {
            "content-type": snapshot.mime,
            "cache-control": "no-store",
            "content-length": snapshot.data.length,
          });
          response.end(snapshot.data);
          return;
        }

        const journalMatch = /^\/api\/journal(?:\/(\d+))?$/.exec(url.pathname);
        if (journalMatch) {
          const idText = journalMatch[1];
          if (idText === undefined) {
            if (request.method === "GET") {
              try {
                const symbol = url.searchParams.get("symbol") ?? undefined;
                const from = url.searchParams.get("from") ?? undefined;
                const to = url.searchParams.get("to") ?? undefined;
                sendJson(response, 200, {
                  entries: store.getJournalEntries({ symbol, from, to }),
                });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
            if (request.method === "POST") {
              const body = await readBody(request, JOURNAL_BODY_LIMIT);
              try {
                const entry = store.addJournalEntry(
                  journalInputFromBody(body),
                );
                sendJson(response, 201, { entry });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
          } else {
            const id = Number(idText);
            if (request.method === "PATCH") {
              const body = await readBody(request, JOURNAL_BODY_LIMIT);
              try {
                const entry = store.updateJournalEntry(
                  id,
                  journalPatchFromBody(body),
                );
                if (!entry) {
                  sendJson(response, 404, { error: "not found" });
                  return;
                }
                sendJson(response, 200, { entry });
              } catch (error) {
                sendJson(response, 400, { error: errorText(error) });
              }
              return;
            }
            if (request.method === "DELETE") {
              if (!store.removeJournalEntry(id)) {
                sendJson(response, 404, { error: "not found" });
                return;
              }
              sendJson(response, 200, { deleted: true });
              return;
            }
          }
          sendJson(response, 405, { error: "method not allowed" });
          return;
        }

        // --- corporate ledger -------------------------------------------
        const ledgerMatch = /^\/api\/corporate-ledger(?:\/(\d+))?$/.exec(
          url.pathname,
        );
        if (ledgerMatch) {
          const idText = ledgerMatch[1];
          if (idText === undefined && request.method === "GET") {
            try {
              const symbol = url.searchParams.get("symbol") ?? undefined;
              sendJson(response, 200, {
                entries: store.getCorporateLedger(symbol),
              });
            } catch (error) {
              sendJson(response, 400, { error: errorText(error) });
            }
            return;
          }
          if (idText === undefined && request.method === "POST") {
            const body = await readBody(request);
            try {
              const entry = store.addCorporateLedgerEntry({
                symbol: String(body.symbol ?? ""),
                kind: String(body.kind ?? "").toLowerCase() as CorporateLedgerKind,
                exDate: bodyText(body.exDate ?? body.ex_date),
                amount: bodyOptionalNumber(body.amount) ?? null,
                shares: bodyOptionalNumber(body.shares) ?? null,
                notes: bodyText(body.notes),
              });
              sendJson(response, 201, { entry });
            } catch (error) {
              sendJson(response, 400, { error: errorText(error) });
            }
            return;
          }
          if (idText !== undefined && request.method === "DELETE") {
            if (!store.removeCorporateLedgerEntry(Number(idText))) {
              sendJson(response, 404, { error: "not found" });
              return;
            }
            sendJson(response, 200, { deleted: true });
            return;
          }
          sendJson(response, 405, { error: "method not allowed" });
          return;
        }

        // --- reconciliation ---------------------------------------------
        if (
          request.method === "POST" &&
          url.pathname === "/api/reconciliation/import"
        ) {
          const body = await readBody(request, 8 * 1024 * 1024);
          const source = String(body.source ?? "").trim();
          if (!source) {
            sendJson(response, 400, { error: "source is required" });
            return;
          }
          const csv = typeof body.csv === "string" ? body.csv : "";
          if (csv.trim() === "") {
            sendJson(response, 400, { error: "csv is required" });
            return;
          }
          try {
            const rows = parseReconciliationRows(csv);
            const result = store.importReconciliation(source, rows);
            sendJson(response, 200, result);
          } catch (error) {
            sendJson(response, 400, { error: errorText(error) });
          }
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/reconciliation/transactions"
        ) {
          sendJson(response, 200, {
            transactions: store.getReconciliationTransactions(),
          });
          return;
        }

        if (
          request.method === "GET" &&
          url.pathname === "/api/reconciliation/summary"
        ) {
          const transactions = store.getPortfolioTransactions();
          const priceBySymbol = new Map<
            string,
            { symbol: string; price: number; asOf: string | null }
          >(
            store.getQuotes(providerId).map((quote) => [
              quote.symbol.toUpperCase(),
              {
                symbol: quote.symbol,
                price: quote.ltp,
                asOf: quote.asOf ?? null,
              },
            ]),
          );
          for (const symbol of new Set(
            transactions.map((transaction) => transaction.symbol),
          )) {
            if (priceBySymbol.has(symbol)) continue;
            const latest = store.getLatestCandleWithProvenance(
              providerId,
              symbol,
            );
            if (!latest) continue;
            priceBySymbol.set(symbol, {
              symbol,
              price: latest.data.close,
              asOf: latest.data.timestamp,
            });
          }

          const portfolio = computePortfolio(
            transactions.map(
              (transaction): TradeInput => ({
                symbol: transaction.symbol,
                side: transaction.side,
                quantity: transaction.quantity,
                price: transaction.price,
                fees: transaction.fees,
                tradedAt: transaction.tradedAt,
              }),
            ),
            [...priceBySymbol.values()],
          );

          const ledger = store.getCorporateLedger();
          let dividends = 0;
          let bonusShares = 0;
          let rightsShares = 0;
          const flows: Array<{ date: string; amount: number }> = [];
          const today = nptDate();
          for (const transaction of transactions) {
            const gross = transaction.quantity * transaction.price;
            flows.push({
              date: transaction.tradedAt.slice(0, 10),
              amount:
                transaction.side === "buy"
                  ? -(gross + transaction.fees)
                  : gross - transaction.fees,
            });
          }
          for (const entry of ledger) {
            if (entry.kind === "dividend") {
              // A dividend with a future ex-date has not been received yet:
              // keep it in the ledger, but do not count it as cash or a flow.
              const date = (entry.exDate ?? entry.createdAt).slice(0, 10);
              if (date <= today) {
                dividends += entry.amount ?? 0;
                if (entry.amount !== null) {
                  flows.push({ date, amount: entry.amount });
                }
              }
            } else if (entry.kind === "bonus") {
              bonusShares += entry.shares ?? 0;
            } else if (entry.kind === "right") {
              rightsShares += entry.shares ?? 0;
            }
          }

          const totalMarketValue = portfolio.totals.marketValue;
          if (totalMarketValue > 0) {
            flows.push({
              date: today,
              amount: totalMarketValue,
            });
          }

          const exposure = portfolio.positions
            .filter(
              (position) =>
                position.quantity > 0 &&
                position.marketValue !== null &&
                position.marketValue > 0,
            )
            .map((position) => ({
              symbol: position.symbol,
              marketValue: position.marketValue!,
              percent:
                totalMarketValue > 0
                  ? roundTo(
                      (position.marketValue! / totalMarketValue) * 100,
                      4,
                    )
                  : 0,
            }))
            .sort(
              (a, b) =>
                b.marketValue - a.marketValue ||
                a.symbol.localeCompare(b.symbol),
            );

          const top = exposure[0] ?? null;
          const hhi =
            totalMarketValue > 0
              ? exposure.reduce(
                  (sum, row) =>
                    sum + (row.marketValue / totalMarketValue) ** 2,
                  0,
                )
              : 0;

          sendJson(response, 200, {
            realizedPnl: portfolio.totals.realizedPnl,
            unrealizedPnl: portfolio.totals.unrealizedPnl,
            totalPnl: portfolio.totals.totalPnl,
            xirr: xirr(flows),
            dividends: roundTo(dividends, 2),
            bonusShares: roundTo(bonusShares, 4),
            rightsShares: roundTo(rightsShares, 4),
            exposure,
            concentration: {
              topSymbol: top?.symbol ?? null,
              topPercent: top?.percent ?? 0,
              hhi: roundTo(hhi, 4),
            },
            imports: store.listReconciliationImports().map((entry) => ({
              id: entry.id,
              source: entry.source,
              importedAt: entry.importedAt,
              rowsCount: entry.rowsCount,
            })),
          });
          return;
        }

        // --- data quality -----------------------------------------------
        if (request.method === "GET" && url.pathname === "/api/data-quality") {
          const index = store.getCandleSessionIndex(providerId);
          const quoteBySymbol = new Map(
            store
              .getQuotes(providerId)
              .map((quote) => [quote.symbol.toUpperCase(), quote]),
          );

          const bySymbol = new Map<
            string,
            Array<{ session: string; timestamp: string; close: number }>
          >();
          const sessionSymbols = new Map<string, Set<string>>();
          for (const row of index.rows) {
            const entries = bySymbol.get(row.symbol) ?? [];
            entries.push({
              session: row.session,
              timestamp: row.timestamp,
              close: row.close,
            });
            bySymbol.set(row.symbol, entries);
            const symbols = sessionSymbols.get(row.session) ?? new Set<string>();
            symbols.add(row.symbol);
            sessionSymbols.set(row.session, symbols);
          }

          const symbolCount = bySymbol.size;
          const marketSessions =
            symbolCount === 0
              ? []
              : index.sessions.filter(
                  (session) =>
                    (sessionSymbols.get(session)?.size ?? 0) / symbolCount >=
                    0.6,
                );
          // The latest *market* session, not the latest session any single
          // symbol has a row for: one stray or future-dated candle must not
          // mark the whole market stale.
          const latestSession = marketSessions.at(-1) ?? null;

          type QualityStatus = "fresh" | "stale" | "thin" | "discrepancy";
          const ranked: Array<{ status: QualityStatus; sort: number }> = [
            { status: "discrepancy", sort: 0 },
            { status: "stale", sort: 1 },
            { status: "thin", sort: 2 },
            { status: "fresh", sort: 3 },
          ];
          const statusRank = new Map(
            ranked.map((entry) => [entry.status, entry.sort]),
          );

          const symbols = [...bySymbol.entries()]
            .map(([symbol, candles]) => {
              const last = candles[candles.length - 1]!;
              const sessions = new Set(candles.map((candle) => candle.session));
              const missingSessions = marketSessions.filter(
                (session) => !sessions.has(session),
              ).length;
              const staleDays =
                latestSession === null
                  ? 0
                  : Math.max(
                      0,
                      Math.round(
                        (Date.parse(`${latestSession}T00:00:00Z`) -
                          Date.parse(`${last.session}T00:00:00Z`)) /
                          86_400_000,
                      ),
                    );
              const quote = quoteBySymbol.get(symbol);
              const lastQuote =
                quote && Number.isFinite(quote.ltp) ? quote.ltp : null;
              const quoteVsCandlePercent =
                lastQuote === null || last.close <= 0
                  ? null
                  : roundTo(((lastQuote - last.close) / last.close) * 100, 4);

              let status: QualityStatus;
              if (
                quoteVsCandlePercent !== null &&
                Math.abs(quoteVsCandlePercent) >= 0.5
              ) {
                status = "discrepancy";
              } else if (staleDays > 0) {
                status = "stale";
              } else if (sessions.size < 20) {
                status = "thin";
              } else {
                status = "fresh";
              }

              return {
                symbol,
                lastCandle: last.close,
                lastQuote,
                sessions: sessions.size,
                missingSessions,
                staleDays,
                quoteVsCandlePercent,
                status,
              };
            })
            .sort(
              (a, b) =>
                statusRank.get(a.status)! - statusRank.get(b.status)! ||
                a.symbol.localeCompare(b.symbol),
            );

          sendJson(response, 200, {
            generatedAt: new Date().toISOString(),
            latestSession,
            summary: {
              symbols: symbols.length,
              fresh: symbols.filter((row) => row.status === "fresh").length,
              stale: symbols.filter((row) => row.status === "stale").length,
              missingSessions: symbols.reduce(
                (sum, row) => sum + row.missingSessions,
                0,
              ),
              quoteDiscrepancies: symbols.filter(
                (row) => row.status === "discrepancy",
              ).length,
            },
            symbols,
          });
          return;
        }

        sendJson(response, 404, { error: "not found" });
      } catch (error) {
        sendJson(response, 500, {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    })();
  });

  server.once("listening", () => autoRefresh.start());
  server.on("close", () => {
    autoRefresh.stop();
    store.close();
  });

  return {
    server,
    store,
    providerId,
    edition: policy.edition ?? "licensed",
    refresh: autoRefresh,
  };
}
