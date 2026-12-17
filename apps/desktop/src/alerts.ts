import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SignalType } from "@stock/analytics";
import { api } from "./api";
import { loadSignalSettings } from "./signalSettings";
import {
  loadIntelligence,
  matchIntelligenceRules,
  type IntelligenceOverviewResponse,
} from "./alert-intelligence";
import type {
  SetupScanResponse,
  TradeSetup,
  TradeSetupSystem,
} from "./types";

/**
 * Rule-based alert engine. Signals are computed by the local API from stored
 * end-of-day candles (`/api/signals`); price alerts can also use unofficial
 * live LTP when the live service is reachable. Rules, the seen/read state and
 * the notification preference are per-viewer settings kept in localStorage.
 */

export interface SignalRow {
  symbol: string;
  id: string;
  index: number;
  timestamp: string;
  type: SignalType;
  direction: "bullish" | "bearish" | "neutral";
  label: string;
  detail: string;
}

export interface SignalsResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  events: Array<Omit<SignalRow, "symbol"> & { symbol: string }>;
}

export type AlertScope = "watchlist" | "portfolio" | "watch-or-portfolio" | "all";

export type AlertCategory =
  | "signal"
  | "trade"
  | "corporate"
  | "fundamental"
  | "risk"
  | "psychology"
  | "order-flow";

export type AlertTone = "good" | "warn" | "bad" | "info";

export interface SignalRule {
  id: string;
  kind: "signal";
  enabled: boolean;
  type: SignalType;
  direction: "bullish" | "bearish" | "any";
  scope: AlertScope;
  label: string;
}

export interface PriceRule {
  id: string;
  kind: "price";
  enabled: boolean;
  symbol: string;
  condition: "above" | "below";
  price: number;
  label: string;
  /** Set once triggered so a level fires one notification. */
  triggeredAt?: string;
}

export interface SetupRule {
  id: string;
  kind: "setup";
  enabled: boolean;
  system: "all" | TradeSetupSystem;
  minConfidence: number;
  minRiskReward: number;
  scope: AlertScope;
  label: string;
}

/**
 * Consumes `GET /api/intelligence` (rule-based, derived from stored data).
 * `types` lists canonical alert type slugs; an empty list matches every type
 * in the chosen category (or every intelligence alert when category is
 * "all"). `tone` optionally narrows to good/warn/bad/info alerts.
 */
export interface IntelligenceRule {
  id: string;
  kind: "intelligence";
  enabled: boolean;
  category: AlertCategory | "all";
  types: string[];
  scope: AlertScope;
  tone?: "any" | AlertTone;
  label: string;
}

export type AlertRule = SignalRule | PriceRule | SetupRule | IntelligenceRule;

export interface TriggeredAlert {
  key: string;
  ruleId: string;
  symbol: string;
  title: string;
  detail: string;
  direction: "bullish" | "bearish" | "neutral";
  session: string;
  source:
    | "eod-signal"
    | "price-eod"
    | "price-live"
    | "corporate-event"
    | "setup"
    | "intelligence";
  /** Present on intelligence alerts (and any other family that sets it). */
  category?: AlertCategory;
  /** Raw alert type reported by the intelligence endpoint. */
  alertType?: string;
  tone?: AlertTone;
  /** True for market-wide intelligence rows that have no single symbol. */
  marketWide?: boolean;
}

/**
 * The subset of a corporate ledger row this engine needs. The API returns the
 * full row; keeping the shape local means the alert engine does not depend on
 * a page-level type while that page is still being built.
 */
export interface CorporateLedgerEntryLite {
  id: number | string;
  symbol: string;
  kind: string;
  exDate: string | null;
  amount: number | null;
  shares: number | null;
  notes: string | null;
}

const CORPORATE_KIND_LABEL: Record<string, string> = {
  dividend: "dividend",
  bonus: "bonus issue",
  right: "rights issue",
  other: "corporate action",
};

/** Nepal Time calendar date, the day the exchange uses for ex-dates. */
function nptDay(now: Date): string {
  return new Date(now.getTime() + (5 * 60 + 45) * 60_000)
    .toISOString()
    .slice(0, 10);
}

function dayDelta(from: string, to: string): number | null {
  const fromMs = Date.parse(`${from}T00:00:00Z`);
  const toMs = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs)) return null;
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Corporate actions for watchlist and portfolio symbols whose ex-date is
 * today, within the next seven days, or up to three days overdue. These are
 * not signal or price rules; they are deduplicated by ledger entry id and
 * share the same notification preference as every other alert.
 */
export function matchCorporateEvents(input: {
  entries: readonly CorporateLedgerEntryLite[];
  watchlist: ReadonlySet<string>;
  holdings: ReadonlySet<string>;
  now?: Date;
}): TriggeredAlert[] {
  const scope = new Set(
    [...input.watchlist, ...input.holdings].map((symbol) =>
      symbol.trim().toUpperCase(),
    ),
  );
  if (scope.size === 0) return [];
  const today = nptDay(input.now ?? new Date());
  const seen = new Set<string>();
  const out: TriggeredAlert[] = [];

  for (const entry of input.entries) {
    if (!entry || entry.id === null || entry.id === undefined) continue;
    if (typeof entry.symbol !== "string" || entry.symbol.trim() === "") continue;
    const id = String(entry.id);
    if (id === "" || seen.has(id)) continue;
    const symbol = entry.symbol.trim().toUpperCase();
    if (!scope.has(symbol)) continue;
    if (!entry.exDate) continue;
    const exDate = entry.exDate.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exDate)) continue;
    const delta = dayDelta(today, exDate);
    if (delta === null || delta < -3 || delta > 7) continue;
    seen.add(id);

    const kind =
      CORPORATE_KIND_LABEL[String(entry.kind ?? "").trim().toLowerCase()] ??
      "corporate action";
    const bits: string[] = [];
    if (typeof entry.amount === "number" && Number.isFinite(entry.amount)) {
      bits.push(`amount ${entry.amount.toLocaleString("en-US")}`);
    }
    if (typeof entry.shares === "number" && Number.isFinite(entry.shares)) {
      bits.push(`${entry.shares.toLocaleString("en-US")} shares`);
    }
    if (entry.notes && entry.notes.trim() !== "") bits.push(entry.notes.trim());

    const timing =
      delta === 0
        ? "Ex-date is today"
        : delta > 0
          ? `Ex-date in ${delta} day${delta === 1 ? "" : "s"}`
          : `Ex-date was ${-delta} day${delta === -1 ? "" : "s"} ago`;

    out.push({
      key: `ledger|${id}`,
      ruleId: `corporate:${id}`,
      symbol,
      title: `${symbol} ${kind} ex-date ${exDate}`,
      detail: `${timing}${bits.length > 0 ? ` · ${bits.join(" · ")}` : ""}`,
      direction: "neutral",
      session: exDate,
      source: "corporate-event",
    });
  }

  return out.sort(
    (a, b) => a.session.localeCompare(b.session) || a.symbol.localeCompare(b.symbol),
  );
}

export const SIGNAL_TYPE_LABEL: Record<SignalType, string> = {
  "rsi-cross-30": "RSI 14 crosses 30",
  "rsi-cross-50": "RSI 14 crosses 50",
  "rsi-cross-70": "RSI 14 crosses 70",
  "macd-cross": "MACD crosses signal",
  "ema-cross": "EMA 9 crosses EMA 21",
  "supertrend-flip": "Supertrend flips",
  "golden-cross": "Golden cross (SMA 50/200)",
  "death-cross": "Death cross (SMA 50/200)",
  "psar-flip": "Parabolic SAR flips",
  "volume-breakout": "Volume breakout (≥2× avg)",
  "price-breakout": "Breaks 20-session high",
  "new-52w-high": "New 52-week high",
  "new-52w-low": "New 52-week low",
  bos: "Break of structure (BOS)",
  choch: "Change of character (CHoCH)",
  divergence: "RSI divergence",
  "macd-divergence": "MACD divergence",
};

export const SCOPE_LABEL: Record<AlertScope, string> = {
  watchlist: "Watchlist",
  portfolio: "Portfolio holdings",
  "watch-or-portfolio": "Watchlist + portfolio",
  all: "All active equities",
};

const RULES_KEY = "nepse-terminal.alert-rules";
const RULES_VERSION_KEY = "nepse-terminal.alert-rules-version";
const RULES_VERSION = 3;
const SEEN_KEY = "nepse-terminal.alert-seen";
const READ_KEY = "nepse-terminal.alert-read";
const NOTIFY_KEY = "nepse-terminal.alert-notify";

/**
 * The client's two must-have alerts come first: RSI crossing 30 and 50.
 * Intelligence rules are added in version 3; existing stored rules are kept
 * and only the missing defaults are merged on migration.
 */
export const DEFAULT_RULES: AlertRule[] = [
  { id: "rsi30", kind: "signal", enabled: true, type: "rsi-cross-30", direction: "bullish", scope: "all", label: "RSI crosses above 30" },
  { id: "rsi50", kind: "signal", enabled: true, type: "rsi-cross-50", direction: "bullish", scope: "all", label: "RSI crosses above 50" },
  { id: "macd", kind: "signal", enabled: true, type: "macd-cross", direction: "any", scope: "watch-or-portfolio", label: "MACD cross" },
  { id: "ema", kind: "signal", enabled: true, type: "ema-cross", direction: "any", scope: "watch-or-portfolio", label: "EMA 9/21 cross" },
  { id: "st", kind: "signal", enabled: true, type: "supertrend-flip", direction: "any", scope: "watch-or-portfolio", label: "Supertrend flip" },
  { id: "vb", kind: "signal", enabled: true, type: "volume-breakout", direction: "bullish", scope: "all", label: "Volume breakout" },
  { id: "hi52", kind: "signal", enabled: true, type: "new-52w-high", direction: "any", scope: "watch-or-portfolio", label: "New 52-week high" },
  { id: "lo52", kind: "signal", enabled: true, type: "new-52w-low", direction: "any", scope: "portfolio", label: "Holding at a 52-week low" },
  { id: "golden", kind: "signal", enabled: true, type: "golden-cross", direction: "any", scope: "all", label: "Golden cross" },
  {
    id: "macd-div",
    kind: "signal",
    enabled: true,
    type: "macd-divergence",
    direction: "any",
    scope: "watch-or-portfolio",
    label: "MACD divergence",
  },
  {
    id: "setups",
    kind: "setup",
    enabled: true,
    system: "all",
    minConfidence: 60,
    minRiskReward: 1.5,
    scope: "watch-or-portfolio",
    label: "New high-confidence trade setups",
  },
  {
    id: "intel-trade-setup",
    kind: "intelligence",
    enabled: true,
    category: "trade",
    types: ["trade-buy", "trade-sell", "swing-buy", "swing-sell"],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "Strong BUY/SELL setup & 3–10 day swing alerts",
  },
  {
    id: "intel-trade-targets",
    kind: "intelligence",
    enabled: true,
    category: "trade",
    types: ["trade-tp1-hit", "trade-tp2-hit"],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "TP1 / TP2 target hit",
  },
  {
    id: "intel-trade-stop",
    kind: "intelligence",
    enabled: true,
    category: "trade",
    types: ["trade-stop-hit"],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "Stop-loss hit",
  },
  {
    id: "intel-corporate-upcoming",
    kind: "intelligence",
    enabled: true,
    category: "corporate",
    types: ["bonus-share", "cash-dividend", "right-share", "agm", "book-closure"],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "Upcoming bonus / dividend / right / AGM / book closure",
  },
  {
    id: "intel-fundamental-change",
    kind: "intelligence",
    enabled: true,
    category: "fundamental",
    types: [],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "EPS / net profit / fundamental change",
  },
  {
    id: "intel-high-risk",
    kind: "intelligence",
    enabled: true,
    category: "risk",
    types: [],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "High-risk warning (any risk or early-warning alert)",
  },
  {
    id: "intel-psychology",
    kind: "intelligence",
    enabled: true,
    category: "psychology",
    types: [],
    scope: "all",
    tone: "any",
    label: "Market panic / fear / greed psychology",
  },
  {
    id: "intel-order-flow",
    kind: "intelligence",
    enabled: true,
    category: "order-flow",
    types: [],
    scope: "watch-or-portfolio",
    tone: "any",
    label: "EOD buy/sell pressure proxy & large trade (not live order flow)",
  },
];

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Best-effort persistence.
  }
}

/**
 * Fill fields introduced after a rule was stored while preserving every old
 * rule (including custom signal / price / setup rules) in place.
 */
function migrateStoredRules(stored: AlertRule[]): AlertRule[] {
  const out: AlertRule[] = [];
  stored.forEach((rule, index) => {
    if (!rule || typeof rule !== "object") return;
    if (rule.kind !== "intelligence") {
      out.push(rule);
      return;
    }
    const maybe = rule as Partial<IntelligenceRule>;
    out.push({
      id: typeof maybe.id === "string" && maybe.id ? maybe.id : `intel-migrated-${index}`,
      kind: "intelligence",
      enabled: maybe.enabled !== false,
      category: maybe.category ?? "all",
      types: Array.isArray(maybe.types)
        ? maybe.types.filter((type): type is string => typeof type === "string")
        : [],
      scope: maybe.scope ?? "watch-or-portfolio",
      tone: maybe.tone ?? "any",
      label: maybe.label || "Intelligence alerts",
    });
  });
  return out;
}

const INTELLIGENCE_DEFAULT_IDS = new Set(
  DEFAULT_RULES.filter((rule) => rule.kind === "intelligence").map((rule) => rule.id),
);

export function loadRules(): AlertRule[] {
  const storedRaw = read<AlertRule[] | null>(RULES_KEY, null);
  if (!Array.isArray(storedRaw)) return DEFAULT_RULES;
  const stored = migrateStoredRules(storedRaw);
  // Merge newly shipped defaults once. The version marker means a rule the
  // client removes afterwards stays removed instead of reappearing on reload.
  // Coming from version 2, only the new intelligence defaults are appended so
  // a previously removed old default is not resurrected; older stored rules
  // are always preserved in place.
  const version = read<number>(RULES_VERSION_KEY, 0);
  if (version >= RULES_VERSION) return stored;
  const ids = new Set(stored.map((rule) => rule.id));
  const candidates =
    version >= 2
      ? DEFAULT_RULES.filter((rule) => INTELLIGENCE_DEFAULT_IDS.has(rule.id))
      : DEFAULT_RULES;
  const merged = [
    ...stored,
    ...candidates.filter((rule) => !ids.has(rule.id)),
  ];
  write(RULES_KEY, merged);
  write(RULES_VERSION_KEY, RULES_VERSION);
  return merged;
}

export function saveRules(rules: AlertRule[]): void {
  write(RULES_KEY, rules);
  write(RULES_VERSION_KEY, RULES_VERSION);
}

function inScope(
  symbol: string,
  scope: AlertScope,
  watchlist: ReadonlySet<string>,
  holdings: ReadonlySet<string>,
  activeEquities: ReadonlySet<string>,
): boolean {
  switch (scope) {
    case "watchlist":
      return watchlist.has(symbol);
    case "portfolio":
      return holdings.has(symbol);
    case "watch-or-portfolio":
      return watchlist.has(symbol) || holdings.has(symbol);
    case "all":
      return activeEquities.size === 0 || activeEquities.has(symbol);
  }
}

export function matchAlerts(input: {
  rules: AlertRule[];
  events: SignalRow[];
  watchlist: ReadonlySet<string>;
  holdings: ReadonlySet<string>;
  activeEquities: ReadonlySet<string>;
  prices: ReadonlyMap<string, { price: number; asOf: string; live: boolean }>;
}): TriggeredAlert[] {
  const out: TriggeredAlert[] = [];
  for (const rule of input.rules) {
    if (!rule.enabled) continue;
    if (rule.kind === "signal") {
      for (const event of input.events) {
        if (event.type !== rule.type) continue;
        if (rule.direction !== "any" && event.direction !== rule.direction) continue;
        if (!inScope(event.symbol, rule.scope, input.watchlist, input.holdings, input.activeEquities)) continue;
        out.push({
          key: `${event.symbol}|${event.id}`,
          ruleId: rule.id,
          symbol: event.symbol,
          title: `${event.symbol}: ${event.label}`,
          detail: event.detail,
          direction: event.direction,
          session: event.timestamp.slice(0, 10),
          source: "eod-signal",
        });
      }
    } else if (rule.kind === "price") {
      const quote = input.prices.get(rule.symbol);
      if (!quote) continue;
      const hit =
        rule.condition === "above" ? quote.price >= rule.price : quote.price <= rule.price;
      if (!hit) continue;
      out.push({
        key: `price|${rule.id}|${rule.condition}|${rule.price}`,
        ruleId: rule.id,
        symbol: rule.symbol,
        title: `${rule.symbol} is ${rule.condition} ${rule.price.toLocaleString("en-US")}`,
        detail: `${quote.live ? "Live LTP" : "Last end-of-day close"} ${quote.price.toLocaleString("en-US")} at ${quote.asOf.slice(0, 16).replace("T", " ")}`,
        direction: rule.condition === "above" ? "bullish" : "bearish",
        session: quote.asOf.slice(0, 10),
        source: quote.live ? "price-live" : "price-eod",
      });
    }
  }
  // Newest session first, then symbol.
  return out.sort((a, b) => b.session.localeCompare(a.session) || a.symbol.localeCompare(b.symbol));
}

/**
 * Setup alerts use the same scan as the Setup Scanner: only the watchlist and
 * portfolio are requested, so the poll stays small. A setup fires once per
 * scan even if more than one setup rule would match it.
 */
export function matchSetupRules(input: {
  rules: AlertRule[];
  setups: ReadonlyArray<TradeSetup & { asOf?: string }>;
  watchlist: ReadonlySet<string>;
  holdings: ReadonlySet<string>;
  activeEquities: ReadonlySet<string>;
}): TriggeredAlert[] {
  const out: TriggeredAlert[] = [];
  const seen = new Set<string>();
  for (const rule of input.rules) {
    if (rule.kind !== "setup" || !rule.enabled) continue;
    for (const setup of input.setups) {
      if (seen.has(setup.id)) continue;
      if (rule.system !== "all" && rule.system !== setup.system) continue;
      if (setup.confidence < rule.minConfidence) continue;
      if (setup.riskReward < rule.minRiskReward) continue;
      if (
        !inScope(
          setup.symbol,
          rule.scope,
          input.watchlist,
          input.holdings,
          input.activeEquities,
        )
      ) {
        continue;
      }
      seen.add(setup.id);
      const session = setup.timestamp.slice(0, 10) || setup.asOf?.slice(0, 10) || "";
      out.push({
        key: `setup|${setup.id}`,
        ruleId: rule.id,
        symbol: setup.symbol,
        title: `${setup.symbol}: ${setup.label}`,
        detail: `${setup.side.toUpperCase()} · entry ${setup.entry.toLocaleString("en-US")} · stop ${setup.stop.toLocaleString("en-US")} · target ${setup.targets[0]?.toLocaleString("en-US") ?? "—"} · ${setup.riskReward.toFixed(2)}× · confidence ${setup.confidence}`,
        direction: setup.side === "buy" ? "bullish" : "bearish",
        session,
        source: "setup",
      });
    }
  }
  return out.sort(
    (a, b) => b.session.localeCompare(a.session) || a.symbol.localeCompare(b.symbol),
  );
}

export function notificationsEnabled(): boolean {
  return read<boolean>(NOTIFY_KEY, true);
}

export function setNotificationsEnabled(value: boolean): void {
  write(NOTIFY_KEY, value);
}

async function notify(alerts: TriggeredAlert[]): Promise<void> {
  if (!notificationsEnabled() || alerts.length === 0) return;
  if (typeof Notification === "undefined") return;
  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      return;
    }
  }
  if (Notification.permission !== "granted") return;
  if (alerts.length > 3) {
    const bullish = alerts.filter((a) => a.direction === "bullish").length;
    new Notification(`NEPSE Terminal: ${alerts.length} new alerts`, {
      body: `${bullish} bullish, ${alerts.length - bullish} other. ${alerts
        .slice(0, 3)
        .map((a) => a.title)
        .join(" · ")}…`,
      tag: "nepse-alerts",
    });
    return;
  }
  for (const alert of alerts) {
    new Notification(alert.title, {
      body: `${alert.detail}${
        alert.source === "eod-signal"
          ? " · end-of-day signal"
          : alert.source === "intelligence"
            ? " · intelligence (rule-based)"
            : ""
      }`,
      tag: alert.key,
    });
  }
}

interface WatchlistResponse {
  symbols: string[];
}

interface PortfolioLite {
  positions: Array<{ symbol: string; quantity: number }>;
}

interface CompanyLite {
  companies: Array<{ symbol: string; instrumentType: string; status: string }>;
}

interface QuotesLite {
  quotes: Array<{ symbol: string; ltp: number; asOf: string }>;
}

interface LiveLite {
  enabled: boolean;
  marketOpen: boolean | null;
  asOf: string | null;
  rows: Array<{ symbol: string; ltp: number }>;
}

interface LedgerLite {
  entries: CorporateLedgerEntryLite[];
}

/**
 * App-wide alert state: polls signals (cheap after the first, cached
 * computation) and live prices, matches rules, raises desktop notifications
 * for alerts not seen before, and tracks unread count.
 */
export function useAlerts(enabled = true) {
  const [rules, setRulesState] = useState<AlertRule[]>(() => loadRules());
  const [signals, setSignals] = useState<SignalsResponse | null>(null);
  const [ledger, setLedger] = useState<CorporateLedgerEntryLite[]>([]);
  const [setups, setSetups] = useState<Array<TradeSetup & { asOf: string }>>([]);
  const [intelligence, setIntelligence] = useState<IntelligenceOverviewResponse | null>(null);
  const [intelligenceUnavailable, setIntelligenceUnavailable] = useState<string | null>(null);
  const [context, setContext] = useState<{
    watchlist: Set<string>;
    holdings: Set<string>;
    active: Set<string>;
    prices: Map<string, { price: number; asOf: string; live: boolean }>;
  }>({ watchlist: new Set(), holdings: new Set(), active: new Set(), prices: new Map() });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [read, setRead] = useState<Set<string>>(() => new Set(readList(READ_KEY)));
  const initialised = useRef(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    // The intelligence feed is optional: a 404 or offline API resolves to an
    // unavailable result and must never block the other alert families.
    const intelligenceTask = loadIntelligence()
      .then((result) => {
        setIntelligence(result.data);
        setIntelligenceUnavailable(result.reason);
      })
      .catch((cause: unknown) => {
        setIntelligence(null);
        setIntelligenceUnavailable(
          cause instanceof Error ? cause.message : String(cause),
        );
      });
    try {
      const [signalResponse, watch, portfolio, companies, quotes, ledgerResponse] = await Promise.all([
        api<SignalsResponse>("/api/signals?lookback=5"),
        api<WatchlistResponse>("/api/watchlist").catch(() => ({ symbols: [] })),
        api<PortfolioLite>("/api/portfolio").catch(() => ({ positions: [] })),
        api<CompanyLite>("/api/companies").catch(() => ({ companies: [] })),
        api<QuotesLite>("/api/quotes").catch(() => ({ quotes: [] })),
        // A missing ledger route or an empty ledger simply means no
        // portfolio-event alerts; every other alert keeps working.
        api<LedgerLite>("/api/corporate-ledger").catch(() => ({ entries: [] })),
      ]);
      const live = await api<LiveLite>("/api/live/market").catch(() => null);
      const prices = new Map<string, { price: number; asOf: string; live: boolean }>();
      for (const quote of quotes.quotes) {
        prices.set(quote.symbol, { price: quote.ltp, asOf: quote.asOf, live: false });
      }
      if (live?.enabled && live.rows.length > 0 && live.asOf) {
        for (const row of live.rows) {
          prices.set(row.symbol, { price: row.ltp, asOf: live.asOf, live: true });
        }
      }
      setSignals(signalResponse);
      setLedger(
        Array.isArray(ledgerResponse?.entries) ? ledgerResponse.entries : [],
      );
      const watchlist = new Set(watch.symbols);
      const holdings = new Set(
        portfolio.positions
          .filter((position) => position.quantity > 0)
          .map((position) => position.symbol),
      );
      const active = new Set(
        companies.companies
          .filter((company) => company.instrumentType === "Equity" && company.status === "active")
          .map((company) => company.symbol),
      );
      const signalSettings = loadSignalSettings();
      const alertSymbols = [...new Set([...watchlist, ...holdings])].slice(0, 40);
      let setupRows: Array<TradeSetup & { asOf: string }> = [];
      if (signalSettings.autoAlert && alertSymbols.length > 0) {
        try {
          const setupResponse = await api<SetupScanResponse>(
            `/api/setups/scan?symbols=${encodeURIComponent(alertSymbols.join(","))}&minConfidence=${signalSettings.minConfidence}&minRiskReward=${signalSettings.minRiskReward}&maxSetups=120`,
          );
          setupRows = setupResponse.setups;
        } catch {
          setupRows = [];
        }
      }
      setSetups(setupRows);
      setContext({
        watchlist,
        holdings,
        active,
        prices,
      });
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
    await intelligenceTask;
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5 * 60_000);
    return () => window.clearInterval(timer);
  }, [enabled, refresh]);

  // The Electron tray's "Check now" item dispatches this event so the renderer
  // polls on demand without moving the rules into the main process.
  useEffect(() => {
    if (!enabled) return;
    const handler = () => void refresh();
    window.addEventListener("nepse:check-alerts", handler);
    return () => window.removeEventListener("nepse:check-alerts", handler);
  }, [enabled, refresh]);

  // Saving signal settings changes which systems are automatic and whether
  // setup alerts are on, so re-poll immediately.
  useEffect(() => {
    if (!enabled) return;
    const handler = () => void refresh();
    window.addEventListener("nepse:signal-settings", handler);
    return () => window.removeEventListener("nepse:signal-settings", handler);
  }, [enabled, refresh]);

  const triggered = useMemo(() => {
    // Portfolio events come from the corporate ledger and must not disappear
    // when the signals computation fails; only the rule alerts need signals.
    const ruleAlerts = signals
      ? matchAlerts({
          rules,
          events: signals.events,
          watchlist: context.watchlist,
          holdings: context.holdings,
          activeEquities: context.active,
          prices: context.prices,
        })
      : [];
    const portfolioEvents = matchCorporateEvents({
      entries: ledger,
      watchlist: context.watchlist,
      holdings: context.holdings,
    });
    const setupAlerts = matchSetupRules({
      rules,
      setups,
      watchlist: context.watchlist,
      holdings: context.holdings,
      activeEquities: context.active,
    });
    const intelligenceAlerts = matchIntelligenceRules({
      rules,
      intelligence,
      watchlist: context.watchlist,
      holdings: context.holdings,
    });
    return [...ruleAlerts, ...setupAlerts, ...intelligenceAlerts, ...portfolioEvents].sort(
      (a, b) =>
        b.session.localeCompare(a.session) || a.symbol.localeCompare(b.symbol),
    );
  }, [signals, rules, context, ledger, setups, intelligence]);

  // Desktop notifications for alerts never seen before. On the very first run
  // everything already present is marked seen without a notification burst.
  useEffect(() => {
    if (
      !signals &&
      ledger.length === 0 &&
      setups.length === 0 &&
      intelligence === null
    ) {
      return;
    }
    const previous = readList(SEEN_KEY);
    const seen = new Set(previous);
    const fresh = triggered.filter((alert) => !seen.has(alert.key));
    initialised.current = true;
    if (fresh.length === 0) return;
    for (const alert of fresh) seen.add(alert.key);
    writeList(SEEN_KEY, [...seen].slice(-5000));
    // First launch ever: record the backlog silently (seen and read) instead
    // of a notification burst and a 99+ badge; only new alerts count after.
    if (previous.length > 0) {
      void notify(fresh);
    } else {
      setRead((current) => {
        const next = new Set(current);
        for (const alert of fresh) next.add(alert.key);
        writeList(READ_KEY, [...next].slice(-5000));
        return next;
      });
    }
  }, [triggered, signals, ledger, setups, intelligence]);

  const setRules = useCallback((next: AlertRule[]) => {
    setRulesState(next);
    saveRules(next);
  }, []);

  const markRead = useCallback((keys: string[]) => {
    setRead((current) => {
      const next = new Set(current);
      for (const key of keys) next.add(key);
      writeList(READ_KEY, [...next].slice(-5000));
      return next;
    });
  }, []);

  const unread = triggered.filter((alert) => !read.has(alert.key)).length;

  return {
    rules,
    setRules,
    signals,
    intelligence,
    intelligenceUnavailable,
    triggered,
    unread,
    read,
    markRead,
    refresh,
    loading,
    error,
    context,
  };
}

export type AlertsState = ReturnType<typeof useAlerts>;

function readList(key: string): string[] {
  const value = read<string[]>(key, []);
  return Array.isArray(value) ? value : [];
}

function writeList(key: string, value: string[]): void {
  write(key, value);
}
