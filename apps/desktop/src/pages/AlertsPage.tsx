import { Fragment, useMemo, useState } from "react";
import type { SignalType } from "@stock/analytics";
import { breadth } from "@stock/analytics";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import type {
  IndicesResponse,
  QuotesResponse,
  ScreenerResponse,
  TradeSetupSystem,
} from "../types";
import {
  Badge,
  BreadthBar,
  Card,
  ClickableRow,
  Delta,
  EmptyState,

  Notice,
  Spinner,
  Tabs,
  downloadCsv,
  formatTimestamp,
} from "../components/ui";
import {
  ALERT_CATEGORIES,
  ALERT_CATEGORY_DESCRIPTION,
  ALERT_CATEGORY_LABEL,
  ALERT_TYPE_CATALOGUE,
  ORDER_FLOW_PROXY_NOTE,
  alertTypesForCategory,
  describeAlertType,
  intelligenceAlertRecords,
  type IntelligenceAlertRecord,
} from "../alert-intelligence";
import {
  SCOPE_LABEL,
  SIGNAL_TYPE_LABEL,
  DEFAULT_RULES,
  notificationsEnabled,
  setNotificationsEnabled,
  type AlertCategory,
  type AlertRule,
  type AlertScope,
  type AlertTone,
  type AlertsState,
  type IntelligenceRule,
  type SignalRow,
  type TriggeredAlert,
} from "../alerts";
import { SYSTEM_LABELS } from "../signalSettings";
import { describeAge, nptDate, sessionAgeDays } from "../lib";

type Tab =
  | "brief"
  | "inbox"
  | "feed"
  | "intelligence"
  | "rsi"
  | "rules"
  | "catalogue";

const TONE_LABEL: Record<"any" | AlertTone, string> = {
  any: "Any tone",
  good: "Good / positive",
  warn: "Warning",
  bad: "Risk / bad",
  info: "Info",
};

const FILTERABLE_TONES: AlertTone[] = ["good", "warn", "bad", "info"];

function toneBadge(tone: AlertTone | undefined, direction?: string): "good" | "warn" | "bad" | "info" | "neutral" {
  if (tone === "good" || tone === "warn" || tone === "bad" || tone === "info") return tone;
  if (direction === "bullish") return "good";
  if (direction === "bearish") return "bad";
  return "neutral";
}

function toneGlyph(tone: "good" | "warn" | "bad" | "info" | "neutral"): string {
  return tone === "good" ? "▲" : tone === "bad" ? "▼" : tone === "warn" ? "!" : tone === "info" ? "●" : "●";
}

interface BriefItem {
  tone: "good" | "bad" | "info" | "warn";
  title: string;
  detail?: string;
  symbols?: string[];
}

/**
 * The "assistant" is deterministic: it ranks what changed in the stored data
 * so the user reads one page instead of scanning every chart. Every line comes
 * from a rule over end-of-day signals; nothing is predicted.
 */
function buildBrief(input: {
  latestSession: string | null;
  events: SignalRow[];
  watchlist: ReadonlySet<string>;
  holdings: ReadonlySet<string>;
  indexChange: number | null;
  indexValue: number | null;
  breadthUp: number;
  breadthDown: number;
}): BriefItem[] {
  const items: BriefItem[] = [];
  const today = input.events.filter((e) => e.timestamp.slice(0, 10) === input.latestSession);
  const ageDays = sessionAgeDays(input.latestSession ? `${input.latestSession}T09:15:00Z` : null);

  if (ageDays !== null && ageDays > 4) {
    items.push({
      tone: "warn",
      title: `Data is ${describeAge(ageDays)} — signals below are from ${input.latestSession}.`,
      detail: "Run the update command on the Data page to refresh.",
    });
  }

  if (input.indexValue !== null) {
    const direction =
      input.indexChange === null ? "" : input.indexChange >= 0 ? "rose" : "fell";
    items.push({
      tone: (input.indexChange ?? 0) >= 0 ? "good" : "bad",
      title: `NEPSE ${direction} ${input.indexChange !== null ? `${Math.abs(input.indexChange).toFixed(2)}%` : ""} to ${formatNumber(input.indexValue)} on ${input.latestSession ?? "the last session"}.`,
      detail: `${input.breadthUp} advanced, ${input.breadthDown} declined${
        input.breadthUp + input.breadthDown > 0
          ? ` — breadth ${input.breadthUp >= input.breadthDown ? "positive" : "negative"}`
          : ""
      }.`,
    });
  }

  const bullish = today.filter((e) => e.direction === "bullish");
  const bearish = today.filter((e) => e.direction === "bearish");
  items.push({
    tone: bullish.length >= bearish.length ? "good" : "bad",
    title: `${bullish.length} bullish and ${bearish.length} bearish technical signals fired on the last session.`,
    detail: "Counted across all stored equities (RSI, MACD, EMA, Supertrend, SAR, breakouts, structure).",
  });

  const bySymbol = new Map<string, SignalRow[]>();
  for (const event of today) {
    const list = bySymbol.get(event.symbol) ?? [];
    list.push(event);
    bySymbol.set(event.symbol, list);
  }

  const holdingsHit = [...bySymbol.entries()].filter(([symbol]) => input.holdings.has(symbol));
  for (const [symbol, events] of holdingsHit) {
    const negative = events.filter((e) => e.direction === "bearish");
    items.push({
      tone: negative.length > 0 ? "bad" : "good",
      title: `Your holding ${symbol}: ${events.map((e) => e.label).join("; ")}.`,
      symbols: [symbol],
    });
  }
  const watchHit = [...bySymbol.entries()].filter(
    ([symbol]) => input.watchlist.has(symbol) && !input.holdings.has(symbol),
  );
  if (watchHit.length > 0) {
    items.push({
      tone: "info",
      title: `${watchHit.length} watchlist symbol${watchHit.length === 1 ? "" : "s"} triggered signals.`,
      detail: watchHit.map(([symbol, events]) => `${symbol} (${events.map((e) => e.label).join(", ")})`).join(" · "),
      symbols: watchHit.map(([symbol]) => symbol),
    });
  }

  const confluence = [...bySymbol.entries()]
    .map(([symbol, events]) => ({
      symbol,
      bull: events.filter((e) => e.direction === "bullish"),
      bear: events.filter((e) => e.direction === "bearish"),
    }))
    .filter((item) => item.bull.length >= 2 && item.bear.length === 0)
    .sort((a, b) => b.bull.length - a.bull.length)
    .slice(0, 10);
  if (confluence.length > 0) {
    items.push({
      tone: "good",
      title: `${confluence.length} stock${confluence.length === 1 ? " has" : "s have"} two or more bullish signals agreeing on the same session.`,
      detail: confluence.map((c) => `${c.symbol}: ${c.bull.map((e) => e.label).join(" + ")}`).join(" · "),
      symbols: confluence.map((c) => c.symbol),
    });
  }

  const rsi30 = today.filter((e) => e.type === "rsi-cross-30" && e.direction === "bullish");
  const rsi50 = today.filter((e) => e.type === "rsi-cross-50" && e.direction === "bullish");
  if (rsi30.length + rsi50.length > 0) {
    items.push({
      tone: "info",
      title: `RSI recovery: ${rsi30.length} crossed above 30, ${rsi50.length} crossed above 50.`,
      detail: [...rsi30, ...rsi50].map((e) => `${e.symbol} (${e.type === "rsi-cross-30" ? "30" : "50"})`).join(" · "),
      symbols: [...new Set([...rsi30, ...rsi50].map((e) => e.symbol))],
    });
  }

  const breakouts = today.filter((e) => e.type === "volume-breakout" || e.type === "price-breakout");
  if (breakouts.length > 0) {
    items.push({
      tone: "good",
      title: `${new Set(breakouts.map((e) => e.symbol)).size} breakout${breakouts.length === 1 ? "" : "s"} on volume or above the 20-session high.`,
      detail: breakouts.slice(0, 12).map((e) => `${e.symbol}: ${e.detail}`).join(" · "),
      symbols: [...new Set(breakouts.map((e) => e.symbol))],
    });
  }

  const lows = today.filter((e) => e.type === "new-52w-low");
  const highs = today.filter((e) => e.type === "new-52w-high");
  if (highs.length + lows.length > 0) {
    items.push({
      tone: highs.length >= lows.length ? "good" : "bad",
      title: `${highs.length} new 52-week highs, ${lows.length} new 52-week lows.`,
      symbols: [...highs, ...lows].map((e) => e.symbol),
    });
  }

  return items;
}

export function AlertsPage({
  alerts,
  onOpenSymbol,
}: {
  alerts: AlertsState;
  onOpenSymbol: (symbol: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("brief");
  const indicesState = useApi<IndicesResponse>("/api/indices");
  const quotesState = useApi<QuotesResponse>("/api/quotes");
  const screenerState = useApi<ScreenerResponse>(tab === "rsi" ? "/api/screener" : null);
  const [typeFilter, setTypeFilter] = useState<SignalType | "all">("all");
  const [directionFilter, setDirectionFilter] = useState<"all" | "bullish" | "bearish">("all");
  const [notify, setNotify] = useState(() => notificationsEnabled());
  const [intelCategoryFilter, setIntelCategoryFilter] = useState<AlertCategory | "all">("all");
  const [intelQuery, setIntelQuery] = useState("");

  const events = useMemo<SignalRow[]>(
    () => (alerts.signals?.events ?? []) as SignalRow[],
    [alerts.signals],
  );
  const latestSession = alerts.signals?.latestSession ?? null;

  const nepse = indicesState.data?.indices.find((index) => !index.isSector) ?? null;
  const sessionQuotes = useMemo(() => {
    const quotes = quotesState.data?.quotes ?? [];
    return quotes.filter((quote) => nptDate(quote.asOf) === latestSession);
  }, [quotesState.data, latestSession]);
  const marketBreadth = useMemo(() => breadth(sessionQuotes), [sessionQuotes]);

  const brief = useMemo(
    () =>
      buildBrief({
        latestSession,
        events,
        watchlist: alerts.context.watchlist,
        holdings: alerts.context.holdings,
        indexChange: nepse?.changePercent ?? null,
        indexValue: nepse?.value ?? null,
        breadthUp: marketBreadth.advancers,
        breadthDown: marketBreadth.decliners,
      }),
    [latestSession, events, alerts.context, nepse, marketBreadth],
  );

  const feed = useMemo(
    () =>
      events.filter(
        (event) =>
          (typeFilter === "all" || event.type === typeFilter) &&
          (directionFilter === "all" || event.direction === directionFilter) &&
          (alerts.context.active.size === 0 || alerts.context.active.has(event.symbol)),
      ),
    [events, typeFilter, directionFilter, alerts.context.active],
  );

  const rsiZone = useMemo(() => {
    const rows = screenerState.data?.rows ?? [];
    return rows
      .filter(
        (row) =>
          row.rsi14 !== null &&
          row.rsi14 >= 30 &&
          row.rsi14 <= 50 &&
          !row.provenance.stale &&
          (alerts.context.active.size === 0 || alerts.context.active.has(row.symbol)),
      )
      .map((row) => {
        const crossed = events.filter(
          (event) =>
            event.symbol === row.symbol &&
            event.type === "rsi-cross-30" &&
            event.direction === "bullish",
        );
        return { row, crossed: crossed.at(-1) ?? null };
      })
      .sort((a, b) => Number(Boolean(b.crossed)) - Number(Boolean(a.crossed)) || (a.row.rsi14 ?? 0) - (b.row.rsi14 ?? 0));
  }, [screenerState.data, events, alerts.context.active]);

  const unreadKeys = alerts.triggered.filter((a) => !alerts.read.has(a.key)).map((a) => a.key);
  const corporateEvents = alerts.triggered.filter((a) => a.source === "corporate-event");
  const intelligenceEvents = alerts.triggered.filter((a) => a.source === "intelligence");
  const ruleAlerts = alerts.triggered.filter(
    (a) => a.source !== "corporate-event" && a.source !== "intelligence",
  );

  const intelligenceRecords = useMemo<IntelligenceAlertRecord[]>(
    () => intelligenceAlertRecords(alerts.intelligence),
    [alerts.intelligence],
  );
  const filteredIntelligence = useMemo(() => {
    const query = intelQuery.trim().toUpperCase();
    return intelligenceRecords.filter((record) => {
      if (intelCategoryFilter !== "all" && record.category !== intelCategoryFilter) {
        return false;
      }
      if (!query) return true;
      return (
        (record.symbol?.toUpperCase().includes(query) ?? false) ||
        record.symbols.some((symbol) => symbol.includes(query)) ||
        record.title.toUpperCase().includes(query) ||
        record.detail.toUpperCase().includes(query) ||
        record.rawType.toUpperCase().includes(query) ||
        record.label.toUpperCase().includes(query)
      );
    });
  }, [intelligenceRecords, intelCategoryFilter, intelQuery]);

  const openTriggeredAlert = (alert: TriggeredAlert): void => {
    alerts.markRead([alert.key]);
    if (!alert.marketWide && alert.symbol && alert.symbol !== "MARKET") {
      onOpenSymbol(alert.symbol);
    }
  };

  if (alerts.loading && !alerts.signals) {
    return <Spinner label="Computing signals over every stored series (first run takes a few seconds)" />;
  }

  if (
    alerts.error &&
    !alerts.signals &&
    corporateEvents.length === 0 &&
    !alerts.intelligence
  ) {
    return (
      <EmptyState title="Signals unavailable">
        {alerts.error}
      </EmptyState>
    );
  }

  return (
    <div className="stack">
      {alerts.error && !alerts.signals && (
        <Notice tone="warn">
          Signal alerts are unavailable: {alerts.error}. Portfolio events from
          the corporate ledger
          {alerts.intelligence ? " and the intelligence feed" : ""} are still
          shown below.
        </Notice>
      )}
      {alerts.intelligenceUnavailable && (
        <Notice tone="warn">
          Intelligence alert feed unavailable: {alerts.intelligenceUnavailable}{" "}
          Intelligence rules stay saved and will match as soon as
          /api/intelligence responds; signal, setup, price and corporate-ledger
          alerts are unaffected.
        </Notice>
      )}
      <div className="stats-row">
        <div className="stat">
          <span className="stat-label">Last session</span>
          <span className="stat-value">{latestSession ?? "—"}</span>
          <span className="stat-hint">
            {describeAge(sessionAgeDays(latestSession ? `${latestSession}T09:15:00Z` : null))} ·
            end-of-day signals
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Your alerts</span>
          <span className="stat-value">{alerts.triggered.length}</span>
          <span className="stat-hint">{alerts.unread} unread</span>
        </div>
        <div className="stat">
          <span className="stat-label">Signals (5 sessions)</span>
          <span className="stat-value">{events.length}</span>
          <span className="stat-hint">
            <span className="tone-up">{events.filter((e) => e.direction === "bullish").length} bullish</span> ·{" "}
            <span className="tone-down">{events.filter((e) => e.direction === "bearish").length} bearish</span>
          </span>
        </div>
        <div className="stat">
          <span className="stat-label">Breadth</span>
          <span className="stat-value">
            <span className="tone-up">{marketBreadth.advancers}</span>
            <span className="subtle"> / </span>
            <span className="tone-down">{marketBreadth.decliners}</span>
          </span>
          <div className="stat-spark">
            <BreadthBar
              advancers={marketBreadth.advancers}
              unchanged={marketBreadth.unchanged}
              decliners={marketBreadth.decliners}
            />
          </div>
        </div>
        <div className="stat">
          <span className="stat-label">Intelligence feed</span>
          <span className="stat-value">
            {alerts.intelligence ? intelligenceRecords.length : "—"}
          </span>
          <span className="stat-hint">
            {alerts.intelligenceUnavailable
              ? "Unavailable (rules stay saved)"
              : alerts.intelligence
                ? `${intelligenceEvents.length} matched · rule-based`
                : "Waiting for /api/intelligence"}
          </span>
        </div>
      </div>

      <Notice tone="info">
        On the desktop app, alerts keep running in the system tray after you
        close the window. They stop only when you choose <strong>Quit</strong>{" "}
        from the tray menu; use <strong>Open NEPSE Terminal</strong> to bring
        the window back. On mobile and in the installed PWA, alerts run only
        while the page is open. Live prices are indicative.
      </Notice>

      <Card>
        <Tabs<Tab>
          label="Signals and alerts"
          value={tab}
          onChange={setTab}
          items={[
            { value: "brief", label: "Smart brief" },
            { value: "inbox", label: "My alerts", count: alerts.unread },
            { value: "feed", label: "Signal feed", count: events.length },
            {
              value: "intelligence",
              label: "Intelligence",
              count: alerts.intelligence ? intelligenceRecords.length : undefined,
            },
            { value: "rsi", label: "RSI 30–50 zone" },
            { value: "rules", label: "Alert rules", count: alerts.rules.filter((r) => r.enabled).length },
            { value: "catalogue", label: "Catalogue", count: ALERT_TYPE_CATALOGUE.length },
          ]}
        />

        {tab === "brief" && (
          <div className="stack-sm">
            <Notice tone="info">
              The brief is assembled by fixed rules from the stored end-of-day
              signals, your watchlist and your portfolio. It summarises what
              happened; it does not predict prices or give advice.
            </Notice>
            {brief.map((item, index) => (
              <div key={index} className="pattern-item" style={{ alignItems: "flex-start" }}>
                <div style={{ display: "flex", gap: 10 }}>
                  <Badge tone={item.tone}>
                    {item.tone === "good" ? "▲" : item.tone === "bad" ? "▼" : item.tone === "warn" ? "!" : "●"}
                  </Badge>
                  <div>
                    <strong>{item.title}</strong>
                    {item.detail && (
                      <div className="muted small brief-detail" title={item.detail} style={{ marginTop: 3 }}>
                        {item.detail}
                      </div>
                    )}
                    {item.symbols && item.symbols.length > 0 && (
                      <div className="row" style={{ marginTop: 6, gap: 6 }}>
                        {item.symbols.slice(0, 16).map((symbol) => (
                          <button
                            key={symbol}
                            type="button"
                            className="toggle-chip"
                            onClick={() => onOpenSymbol(symbol)}
                          >
                            {symbol}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "inbox" && (
          <div className="stack-sm">
            <div className="row-between">
              <span className="muted small">
                Alerts that match your rules: end-of-day signals, trade setups,
                price levels, corporate-ledger events and the rule-based
                intelligence feed (when available). Desktop notifications fire
                once per new alert.
              </span>
              <div className="row">
                <label className="checkbox" style={{ paddingBottom: 0 }}>
                  <input
                    type="checkbox"
                    checked={notify}
                    onChange={(event) => {
                      setNotify(event.target.checked);
                      setNotificationsEnabled(event.target.checked);
                      if (event.target.checked && typeof Notification !== "undefined") {
                        void Notification.requestPermission();
                      }
                    }}
                  />
                  <span>Desktop notifications</span>
                </label>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  disabled={unreadKeys.length === 0}
                  onClick={() => alerts.markRead(unreadKeys)}
                >
                  Mark all read
                </button>
                <button
                  type="button"
                  className="button button-ghost button-small"
                  onClick={() => void alerts.refresh()}
                >
                  Refresh
                </button>
              </div>
            </div>
            {alerts.triggered.length === 0 ? (
              <EmptyState title="No alerts match your rules yet">
                Add symbols to your watchlist or portfolio, add a corporate
                ledger entry, widen a rule's scope on the Alert rules tab, or
                check the Intelligence tab when /api/intelligence is available.
              </EmptyState>
            ) : (
              <>
                {corporateEvents.length > 0 && (
                  <div className="stack-sm">
                    <div className="row-between">
                      <strong>Portfolio events</strong>
                      <span className="muted small">
                        Watchlist and holdings · ex-date in the last 3 or next 7 days
                      </span>
                    </div>
                    <div className="table-scroll short">
                      <table className="table">
                        <thead>
                          <tr>
                            <th />
                            <th>Ex-date</th>
                            <th>Event</th>
                            <th>Detail</th>
                            <th>Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {corporateEvents.map((alert) => {
                            const unread = !alerts.read.has(alert.key);
                            return (
                              <ClickableRow
                                key={alert.key}
                                onClick={() => {
                                  alerts.markRead([alert.key]);
                                  onOpenSymbol(alert.symbol);
                                }}
                              >
                                <td style={{ width: 18 }}>
                                  {unread && <span className="dot dot-eod" title="unread" />}
                                </td>
                                <td className="muted nowrap">{alert.session}</td>
                                <td>
                                  <Badge tone="info">event</Badge>{" "}
                                  <strong style={{ fontWeight: unread ? 700 : 500 }}>{alert.title}</strong>
                                </td>
                                <td className="muted small">{alert.detail}</td>
                                <td className="muted small nowrap">Corporate action</td>
                              </ClickableRow>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {ruleAlerts.length > 0 && (
                  <div className="table-scroll tall">
                    <table className="table">
                      <thead>
                        <tr>
                          <th />
                          <th>Session</th>
                          <th>Alert</th>
                          <th>Detail</th>
                          <th>Source</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ruleAlerts.map((alert) => {
                          const unread = !alerts.read.has(alert.key);
                          return (
                            <ClickableRow
                              key={alert.key}
                              onClick={() => {
                                alerts.markRead([alert.key]);
                                onOpenSymbol(alert.symbol);
                              }}
                            >
                              <td style={{ width: 18 }}>
                                {unread && <span className="dot dot-eod" title="unread" />}
                              </td>
                              <td className="muted nowrap">{alert.session}</td>
                              <td>
                                <Badge tone={alert.direction === "bullish" ? "good" : alert.direction === "bearish" ? "bad" : "neutral"}>
                                  {alert.direction === "bullish" ? "▲" : alert.direction === "bearish" ? "▼" : "●"}
                                </Badge>{" "}
                                <strong style={{ fontWeight: unread ? 700 : 500 }}>{alert.title}</strong>
                              </td>
                              <td className="muted small">{alert.detail}</td>
                              <td className="muted small nowrap">
                                {alert.source === "price-live"
                                  ? "live LTP"
                                  : alert.source === "price-eod"
                                    ? "EOD close"
                                    : alert.source === "setup"
                                      ? "trade setup"
                                      : "EOD signal"}
                              </td>
                            </ClickableRow>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {intelligenceEvents.length > 0 && (
                  <div className="stack-sm">
                    <div className="row-between">
                      <strong>Intelligence alerts</strong>
                      <span className="muted small">
                        Rule-based from /api/intelligence · {intelligenceEvents.length} matched
                        {alerts.intelligence?.latestSession
                          ? ` · session ${alerts.intelligence.latestSession}`
                          : ""}
                      </span>
                    </div>
                    <div className="table-scroll tall">
                      <table className="table">
                        <thead>
                          <tr>
                            <th />
                            <th>Session</th>
                            <th>Alert</th>
                            <th>Detail</th>
                            <th>Source</th>
                          </tr>
                        </thead>
                        <tbody>
                          {intelligenceEvents.map((alert) => {
                            const unread = !alerts.read.has(alert.key);
                            const badgeTone = toneBadge(alert.tone, alert.direction);
                            return (
                              <ClickableRow
                                key={alert.key}
                                onClick={() => openTriggeredAlert(alert)}
                              >
                                <td style={{ width: 18 }}>
                                  {unread && <span className="dot dot-eod" title="unread" />}
                                </td>
                                <td className="muted nowrap">{alert.session || "—"}</td>
                                <td>
                                  <Badge tone={badgeTone}>{toneGlyph(badgeTone)}</Badge>{" "}
                                  <Badge tone="neutral">
                                    {alert.category
                                      ? ALERT_CATEGORY_LABEL[alert.category]
                                      : "Intelligence"}
                                  </Badge>{" "}
                                  <strong style={{ fontWeight: unread ? 700 : 500 }}>
                                    {alert.title}
                                  </strong>
                                  <span className="cell-sub">
                                    {describeAlertType(alert.alertType)}
                                    {alert.marketWide ? " · market-wide" : ""}
                                  </span>
                                </td>
                                <td className="muted small">{alert.detail}</td>
                                <td className="muted small nowrap">
                                  {alert.category === "order-flow"
                                    ? "EOD proxy · intelligence"
                                    : "Intelligence · rule-based"}
                                </td>
                              </ClickableRow>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === "intelligence" && (
          <div className="stack-sm">
            {alerts.intelligenceUnavailable && (
              <Notice tone="warn">
                Intelligence feed unavailable: {alerts.intelligenceUnavailable}
                {alerts.intelligence ? " Showing the last loaded feed below." : ""}
              </Notice>
            )}
            {!alerts.intelligence ? (
              <EmptyState
                title="Intelligence feed unavailable"
                action={
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => void alerts.refresh()}
                  >
                    Check again
                  </button>
                }
              >
                {alerts.intelligenceUnavailable ??
                  "The local API has not returned /api/intelligence yet."}{" "}
                Signal, setup, price and corporate-ledger alerts keep working
                without it.
              </EmptyState>
            ) : (
              <>
                <Notice tone="info">
                  Rule-based intelligence derived from stored end-of-day
                  candles, floorsheet and fundamentals — not a live feed and
                  not advice.{" "}
                  {alerts.intelligence.basis?.orderFlow
                    ? `${alerts.intelligence.basis.orderFlow}.`
                    : ORDER_FLOW_PROXY_NOTE}
                </Notice>
                <div className="row-between">
                  <span className="muted small">
                    {intelligenceRecords.length} current alert
                    {intelligenceRecords.length === 1 ? "" : "s"} mapped from
                    /api/intelligence
                    {alerts.intelligence.latestSession
                      ? ` · session ${alerts.intelligence.latestSession}`
                      : ""}
                    {alerts.intelligence.generatedAt
                      ? ` · generated ${formatTimestamp(alerts.intelligence.generatedAt)}`
                      : ""}
                    {intelligenceEvents.length > 0
                      ? ` · ${intelligenceEvents.length} matched by your rules`
                      : ""}
                  </span>
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    onClick={() => void alerts.refresh()}
                  >
                    Refresh
                  </button>
                </div>
                <div className="filters">
                  <label>
                    <span>Category</span>
                    <select
                      value={intelCategoryFilter}
                      onChange={(event) =>
                        setIntelCategoryFilter(
                          event.target.value as AlertCategory | "all",
                        )
                      }
                    >
                      <option value="all">All categories</option>
                      {ALERT_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {ALERT_CATEGORY_LABEL[category]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="grow">
                    <span>Search</span>
                    <input
                      type="search"
                      value={intelQuery}
                      onChange={(event) => setIntelQuery(event.target.value)}
                      placeholder="Symbol, alert type or text"
                    />
                  </label>
                </div>
                {filteredIntelligence.length === 0 ? (
                  <EmptyState
                    title={
                      intelligenceRecords.length === 0
                        ? "No intelligence alerts right now"
                        : "No intelligence alerts match these filters"
                    }
                  >
                    {intelligenceRecords.length === 0
                      ? "The endpoint returned no current alert conditions from stored data."
                      : "Clear the search or choose another category."}
                  </EmptyState>
                ) : (
                  <div className="table-scroll tall">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Session</th>
                          <th>Category</th>
                          <th>Symbol</th>
                          <th>Alert</th>
                          <th>Detail</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredIntelligence.slice(0, 300).map((record) => {
                          const cells = (
                            <>
                              <td className="muted nowrap">{record.session || "—"}</td>
                              <td>
                                <Badge tone={record.tone}>
                                  {ALERT_CATEGORY_LABEL[record.category]}
                                </Badge>
                              </td>
                              <td>
                                {record.symbol ? (
                                  <strong>{record.symbol}</strong>
                                ) : record.symbols.length > 0 ? (
                                  <span className="muted small">
                                    {record.symbols.slice(0, 4).join(", ")}
                                    {record.symbols.length > 4
                                      ? ` +${record.symbols.length - 4}`
                                      : ""}
                                  </span>
                                ) : (
                                  <span className="muted small">Market-wide</span>
                                )}
                              </td>
                              <td>
                                <strong>{record.title}</strong>
                                <span className="cell-sub" title={record.rawType}>
                                  {record.label}
                                </span>
                              </td>
                              <td className="muted small">{record.detail || "—"}</td>
                            </>
                          );
                          return record.symbol ? (
                            <ClickableRow
                              key={record.key}
                              onClick={() => {
                                if (record.symbol) onOpenSymbol(record.symbol);
                              }}
                            >
                              {cells}
                            </ClickableRow>
                          ) : (
                            <tr key={record.key}>{cells}</tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {tab === "feed" && (
          <div className="stack-sm">
            <div className="filters">
              <label>
                <span>Signal</span>
                <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as SignalType | "all")}>
                  <option value="all">All signals</option>
                  {(Object.keys(SIGNAL_TYPE_LABEL) as SignalType[]).map((type) => (
                    <option key={type} value={type}>
                      {SIGNAL_TYPE_LABEL[type]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Direction</span>
                <select value={directionFilter} onChange={(e) => setDirectionFilter(e.target.value as "all" | "bullish" | "bearish")}>
                  <option value="all">Both</option>
                  <option value="bullish">Bullish</option>
                  <option value="bearish">Bearish</option>
                </select>
              </label>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => downloadCsv(`nepse-signals-${latestSession ?? "latest"}.csv`, feed.map((e) => ({ session: e.timestamp.slice(0, 10), symbol: e.symbol, type: e.type, direction: e.direction, label: e.label, detail: e.detail })))}
              >
                Export CSV
              </button>
            </div>
            {feed.length === 0 ? (
              <EmptyState title="No signals match" />
            ) : (
              <div className="table-scroll tall">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Session</th>
                      <th>Symbol</th>
                      <th>Signal</th>
                      <th>Detail</th>
                    </tr>
                  </thead>
                  <tbody>
                    {feed.slice(0, 600).map((event) => (
                      <ClickableRow key={`${event.symbol}|${event.id}`} onClick={() => onOpenSymbol(event.symbol)}>
                        <td className="muted nowrap">{event.timestamp.slice(0, 10)}</td>
                        <td>
                          <strong>{event.symbol}</strong>
                          {alerts.context.holdings.has(event.symbol) && <Badge tone="info">holding</Badge>}{" "}
                          {alerts.context.watchlist.has(event.symbol) && <Badge>watch</Badge>}
                        </td>
                        <td>
                          <Badge tone={event.direction === "bullish" ? "good" : event.direction === "bearish" ? "bad" : "neutral"}>
                            {event.direction === "bullish" ? "▲" : "▼"} {event.label}
                          </Badge>
                        </td>
                        <td className="muted small">{event.detail}</td>
                      </ClickableRow>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "rsi" && (
          <div className="stack-sm">
            <p className="muted small">
              Active equities whose RSI 14 sits between 30 and 50 on the last
              session — recovering from oversold but not yet above the
              midline. Stocks that crossed above 30 within the last 5 sessions
              are listed first. Enable the "RSI crosses above 30/50" rules to
              be notified when one of these crosses.
            </p>
            {screenerState.loading ? (
              <Spinner label="Reading RSI for every series" />
            ) : rsiZone.length === 0 ? (
              <EmptyState title="No stocks in the 30–50 RSI zone" />
            ) : (
              <div className="table-scroll tall">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th className="right">Close</th>
                      <th className="right">RSI 14</th>
                      <th className="right">Prev RSI</th>
                      <th>Crossed 30</th>
                      <th className="right">1M</th>
                      <th>Signal tally</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rsiZone.map(({ row, crossed }) => (
                      <ClickableRow key={row.symbol} onClick={() => onOpenSymbol(row.symbol)}>
                        <td><strong>{row.symbol}</strong></td>
                        <td className="right">{formatNumber(row.lastClose)}</td>
                        <td className="right">{formatNumber(row.rsi14)}</td>
                        <td className="right muted">{formatNumber((row as { rsiPrev?: number | null }).rsiPrev ?? null)}</td>
                        <td>{crossed ? <Badge tone="good">▲ {crossed.timestamp.slice(0, 10)}</Badge> : <span className="muted">—</span>}</td>
                        <td className="right"><Delta value={row.return1M} /></td>
                        <td className="muted">{row.signalRating ?? "—"}</td>
                      </ClickableRow>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "rules" && (
          <RulesEditor
            rules={alerts.rules}
            onChange={alerts.setRules}
            intelligenceUnavailable={alerts.intelligenceUnavailable}
            intelligenceLoaded={Boolean(alerts.intelligence)}
            intelligenceCount={intelligenceRecords.length}
          />
        )}

        {tab === "catalogue" && <AlertCatalogue />}
      </Card>

      <p className="muted small">
        Signals are computed locally from end-of-day candles and are
        research aids, not trading advice. Price alerts use the live
        LTP when the live service responds, otherwise the last end-of-day close.
        Intelligence alerts are rule-based, derived from stored data, and are
        never a prediction or live order book.
      </p>
    </div>
  );
}

function RulesEditor({
  rules,
  onChange,
  intelligenceUnavailable = null,
  intelligenceLoaded = false,
  intelligenceCount = 0,
}: {
  rules: AlertRule[];
  onChange: (rules: AlertRule[]) => void;
  intelligenceUnavailable?: string | null;
  intelligenceLoaded?: boolean;
  intelligenceCount?: number;
}) {
  const [type, setType] = useState<SignalType>("rsi-cross-30");
  const [direction, setDirection] = useState<"bullish" | "bearish" | "any">("bullish");
  const [scope, setScope] = useState<AlertScope>("watch-or-portfolio");
  const [symbol, setSymbol] = useState("");
  const [condition, setCondition] = useState<"above" | "below">("above");
  const [price, setPrice] = useState("");
  const [setupSystem, setSetupSystem] = useState<"all" | TradeSetupSystem>("all");
  const [setupConfidence, setSetupConfidence] = useState("60");
  const [setupRiskReward, setSetupRiskReward] = useState("1.5");
  const [setupScope, setSetupScope] = useState<AlertScope>("watch-or-portfolio");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [intelCategory, setIntelCategory] = useState<AlertCategory | "all">("trade");
  const [intelTypes, setIntelTypes] = useState<string[]>([]);
  const [intelTone, setIntelTone] = useState<"any" | AlertTone>("any");
  const [intelScope, setIntelScope] = useState<AlertScope>("watch-or-portfolio");
  const [intelName, setIntelName] = useState("");

  const update = (id: string, patch: Partial<AlertRule>) =>
    onChange(rules.map((rule) => (rule.id === id ? ({ ...rule, ...patch } as AlertRule) : rule)));

  return (
    <div className="stack">
      {intelligenceUnavailable && (
        <Notice tone="warn">
          Intelligence feed unavailable: {intelligenceUnavailable} Intelligence
          rules stay saved and will match as soon as /api/intelligence responds.
        </Notice>
      )}
      <div className="table-scroll short">
        <table className="table">
          <thead>
            <tr>
              <th>On</th>
              <th>Rule</th>
              <th>Filter</th>
              <th>Scope</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rules.map((rule) => {
              const isIntelligence = rule.kind === "intelligence";
              const kindLabel =
                rule.kind === "signal"
                  ? "Signal"
                  : rule.kind === "price"
                    ? "Price"
                    : rule.kind === "setup"
                      ? "Setup"
                      : "Intelligence";
              const expanded = isIntelligence && editingId === rule.id;
              return (
                <Fragment key={rule.id}>
                  <tr>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Enable ${rule.label}`}
                        checked={rule.enabled}
                        onChange={(event) => update(rule.id, { enabled: event.target.checked })}
                      />
                    </td>
                    <td>
                      <Badge tone={isIntelligence ? "info" : "neutral"}>{kindLabel}</Badge>{" "}
                      <strong>{rule.label}</strong>
                      <span className="cell-sub">
                        {rule.kind === "signal"
                          ? SIGNAL_TYPE_LABEL[rule.type]
                          : rule.kind === "price"
                            ? `Price ${rule.condition} ${rule.price}`
                            : rule.kind === "setup"
                              ? `${rule.system === "all" ? "All systems" : SYSTEM_LABELS[rule.system]} · ≥${rule.minConfidence} confidence · ≥${rule.minRiskReward}× R:R`
                              : `${rule.category === "all" ? "All categories" : ALERT_CATEGORY_LABEL[rule.category]} · ${
                                  rule.types.length === 0
                                    ? "any type"
                                    : rule.types.map(describeAlertType).join(", ")
                                }`}
                      </span>
                    </td>
                    <td>
                      {rule.kind === "signal" ? (
                        <select
                          aria-label="Direction"
                          value={rule.direction}
                          onChange={(event) => update(rule.id, { direction: event.target.value as "bullish" | "bearish" | "any" })}
                        >
                          <option value="bullish">Bullish / up</option>
                          <option value="bearish">Bearish / down</option>
                          <option value="any">Either</option>
                        </select>
                      ) : rule.kind === "setup" ? (
                        <span className="muted">
                          ≥{rule.minConfidence} · ≥{rule.minRiskReward}×
                        </span>
                      ) : rule.kind === "price" ? (
                        <span className="muted">{rule.condition}</span>
                      ) : (
                        <select
                          aria-label="Tone filter"
                          value={rule.tone ?? "any"}
                          onChange={(event) =>
                            update(rule.id, {
                              tone: event.target.value as "any" | AlertTone,
                            })
                          }
                        >
                          {(Object.keys(TONE_LABEL) as Array<"any" | AlertTone>).map((value) => (
                            <option key={value} value={value}>
                              {TONE_LABEL[value]}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td>
                      {rule.kind === "signal" || rule.kind === "setup" || rule.kind === "intelligence" ? (
                        <select
                          aria-label="Scope"
                          value={rule.scope}
                          onChange={(event) => update(rule.id, { scope: event.target.value as AlertScope })}
                        >
                          {(Object.keys(SCOPE_LABEL) as AlertScope[]).map((value) => (
                            <option key={value} value={value}>
                              {SCOPE_LABEL[value]}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="muted">{rule.symbol}</span>
                      )}
                    </td>
                    <td className="right">
                      <div className="row" style={{ justifyContent: "flex-end", flexWrap: "nowrap", gap: 6 }}>
                        {isIntelligence && (
                          <button
                            type="button"
                            className="button button-ghost button-small"
                            onClick={() => setEditingId(expanded ? null : rule.id)}
                          >
                            {expanded ? "Close" : "Edit rule"}
                          </button>
                        )}
                        <button
                          type="button"
                          className="button button-ghost button-small"
                          onClick={() => onChange(rules.filter((item) => item.id !== rule.id))}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {(() => {
        const editingRule = rules.find((rule) => rule.id === editingId);
        if (!editingRule || editingRule.kind !== "intelligence") return null;
        return (
          <div
            className="stack-sm"
            style={{
              border: "1px solid var(--border)",
              borderRadius: "var(--radius-sm)",
              padding: "10px 12px",
              background: "var(--bg-elevated)",
            }}
          >
            <div className="row-between">
              <strong>Editing intelligence rule: {editingRule.label}</strong>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => setEditingId(null)}
              >
                Done
              </button>
            </div>
            <IntelligenceRuleEditor
              rule={editingRule}
              onChange={(patch) => update(editingRule.id, patch)}
            />
          </div>
        );
      })()}

      <div className="grid two">
        <div className="stack-sm">
          <strong>Add a signal rule</strong>
          <div className="form-grid">
            <label>
              <span>Signal</span>
              <select value={type} onChange={(e) => setType(e.target.value as SignalType)}>
                {(Object.keys(SIGNAL_TYPE_LABEL) as SignalType[]).map((value) => (
                  <option key={value} value={value}>
                    {SIGNAL_TYPE_LABEL[value]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Direction</span>
              <select value={direction} onChange={(e) => setDirection(e.target.value as "bullish" | "bearish" | "any")}>
                <option value="bullish">Bullish / up</option>
                <option value="bearish">Bearish / down</option>
                <option value="any">Either</option>
              </select>
            </label>
            <label>
              <span>Scope</span>
              <select value={scope} onChange={(e) => setScope(e.target.value as AlertScope)}>
                {(Object.keys(SCOPE_LABEL) as AlertScope[]).map((value) => (
                  <option key={value} value={value}>
                    {SCOPE_LABEL[value]}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="button"
                onClick={() =>
                  onChange([
                    ...rules,
                    {
                      id: crypto.randomUUID(),
                      kind: "signal",
                      enabled: true,
                      type,
                      direction,
                      scope,
                      label: `${SIGNAL_TYPE_LABEL[type]} (${direction}) · ${SCOPE_LABEL[scope]}`,
                    },
                  ])
                }
              >
                Add rule
              </button>
            </div>
          </div>
        </div>
        <div className="stack-sm">
          <strong>Add a price alert</strong>
          <div className="form-grid">
            <label>
              <span>Symbol</span>
              <input value={symbol} placeholder="NABIL" onChange={(e) => setSymbol(e.target.value.toUpperCase())} />
            </label>
            <label>
              <span>Condition</span>
              <select value={condition} onChange={(e) => setCondition(e.target.value as "above" | "below")}>
                <option value="above">Price at or above</option>
                <option value="below">Price at or below</option>
              </select>
            </label>
            <label>
              <span>Price (NPR)</span>
              <input value={price} inputMode="decimal" onChange={(e) => setPrice(e.target.value)} />
            </label>
            <div className="form-actions">
              <button
                type="button"
                className="button"
                disabled={!symbol.trim() || !(Number(price) > 0)}
                onClick={() => {
                  onChange([
                    ...rules,
                    {
                      id: crypto.randomUUID(),
                      kind: "price",
                      enabled: true,
                      symbol: symbol.trim(),
                      condition,
                      price: Number(price),
                      label: `${symbol.trim()} ${condition} ${Number(price)}`,
                    },
                  ]);
                  setSymbol("");
                  setPrice("");
                }}
              >
                Add alert
              </button>
            </div>
          </div>
        </div>
      </div>
      <div className="stack-sm">
        <strong>Add a setup alert</strong>
        <div className="form-grid">
          <label>
            <span>System</span>
            <select
              value={setupSystem}
              onChange={(event) =>
                setSetupSystem(event.target.value as "all" | TradeSetupSystem)
              }
            >
              <option value="all">All systems</option>
              {(Object.keys(SYSTEM_LABELS) as TradeSetupSystem[]).map((value) => (
                <option key={value} value={value}>
                  {SYSTEM_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Min confidence</span>
            <input
              value={setupConfidence}
              inputMode="numeric"
              onChange={(event) => setSetupConfidence(event.target.value)}
            />
          </label>
          <label>
            <span>Min reward:risk</span>
            <input
              value={setupRiskReward}
              inputMode="decimal"
              onChange={(event) => setSetupRiskReward(event.target.value)}
            />
          </label>
          <label>
            <span>Scope</span>
            <select
              value={setupScope}
              onChange={(event) => setSetupScope(event.target.value as AlertScope)}
            >
              {(Object.keys(SCOPE_LABEL) as AlertScope[]).map((value) => (
                <option key={value} value={value}>
                  {SCOPE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <div className="form-actions">
            <button
              type="button"
              className="button"
              disabled={
                !(Number(setupConfidence) >= 0 && Number(setupConfidence) <= 100) ||
                !(Number(setupRiskReward) >= 0)
              }
              onClick={() =>
                onChange([
                  ...rules,
                  {
                    id: crypto.randomUUID(),
                    kind: "setup",
                    enabled: true,
                    system: setupSystem,
                    minConfidence: Number(setupConfidence),
                    minRiskReward: Number(setupRiskReward),
                    scope: setupScope,
                    label: `${setupSystem === "all" ? "All setups" : SYSTEM_LABELS[setupSystem]} · ≥${Number(setupConfidence)} confidence · ≥${Number(setupRiskReward)}× · ${SCOPE_LABEL[setupScope]}`,
                  },
                ])
              }
            >
              Add setup alert
            </button>
          </div>
        </div>
        <p className="muted small">
          Setup alerts use the same scan as the Setup Scanner and respect the
          per-system Auto / Manual / Off setting in Settings → Signals &amp;
          automation. A setup fires once per scan.
        </p>
      </div>

      <div className="stack-sm">
        <div className="row-between">
          <strong>Add an intelligence alert rule</strong>
          <span className="muted small">
            Consumes GET /api/intelligence (rule-based, derived from stored data)
            {intelligenceLoaded
              ? ` · ${intelligenceCount} current alert${intelligenceCount === 1 ? "" : "s"}`
              : ""}
          </span>
        </div>
        <p className="muted small">
          Intelligence rules consume the mapped alerts and market feed (trade
          setups, corporate actions, fundamentals, risk, psychology and EOD
          order-flow proxies). Leave types empty to match every alert in the
          category. Order-flow rules only match EOD proxies — never live order
          book, depth or bid/ask.
        </p>
        <div className="form-grid">
          <label>
            <span>Category</span>
            <select
              value={intelCategory}
              onChange={(event) => {
                setIntelCategory(event.target.value as AlertCategory | "all");
                setIntelTypes([]);
              }}
            >
              <option value="all">All categories</option>
              {ALERT_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {ALERT_CATEGORY_LABEL[category]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Tone filter</span>
            <select
              value={intelTone}
              onChange={(event) => setIntelTone(event.target.value as "any" | AlertTone)}
            >
              {(Object.keys(TONE_LABEL) as Array<"any" | AlertTone>).map((value) => (
                <option key={value} value={value}>
                  {TONE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Scope</span>
            <select
              value={intelScope}
              onChange={(event) => setIntelScope(event.target.value as AlertScope)}
            >
              {(Object.keys(SCOPE_LABEL) as AlertScope[]).map((value) => (
                <option key={value} value={value}>
                  {SCOPE_LABEL[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Rule name (optional)</span>
            <input
              value={intelName}
              placeholder="Auto from category & types"
              onChange={(event) => setIntelName(event.target.value)}
            />
          </label>
        </div>
        <AlertTypePicker
          category={intelCategory}
          types={intelTypes}
          onChange={setIntelTypes}
        />
        <div className="row">
          <button
            type="button"
            className="button"
            onClick={() => {
              const categoryLabel =
                intelCategory === "all"
                  ? "Any intelligence alert"
                  : ALERT_CATEGORY_LABEL[intelCategory];
              const typesLabel =
                intelCategory !== "all" && intelTypes.length > 0
                  ? `: ${intelTypes.map(describeAlertType).join(", ")}`
                  : "";
              const toneLabel =
                intelTone === "any" ? "" : ` · ${TONE_LABEL[intelTone]}`;
              const label =
                intelName.trim() ||
                `${categoryLabel}${typesLabel}${toneLabel} · ${SCOPE_LABEL[intelScope]}`;
              onChange([
                ...rules,
                {
                  id: crypto.randomUUID(),
                  kind: "intelligence",
                  enabled: true,
                  category: intelCategory,
                  types: intelCategory === "all" ? [] : intelTypes,
                  scope: intelScope,
                  tone: intelTone,
                  label,
                },
              ]);
              setIntelName("");
              setIntelTypes([]);
            }}
          >
            Add intelligence rule
          </button>
          <span className="muted small">
            Rules with no types selected match every alert in the category.
          </span>
        </div>
      </div>

      <div className="row">
        <button type="button" className="button button-ghost button-small" onClick={() => onChange(DEFAULT_RULES)}>
          Restore default rules
        </button>
        <span className="muted small">
          Defaults include the client's RSI 30 and RSI 50 cross alerts plus
          BUY/SELL setups, TP1/TP2/stop hits, upcoming corporate actions,
          EPS/net-profit changes, high-risk warnings and panic/greed psychology.
        </span>
      </div>
    </div>
  );
}

const DEFAULT_COVERED_TYPES = new Set<string>(
  ALERT_TYPE_CATALOGUE.filter((info) =>
    DEFAULT_RULES.some(
      (rule) =>
        rule.kind === "intelligence" &&
        rule.enabled &&
        (rule.category === "all" || rule.category === info.category) &&
        (rule.types.length === 0 || rule.types.includes(info.type)),
    ),
  ).map((info) => info.type),
);

function AlertTypePicker({
  category,
  types,
  onChange,
}: {
  category: AlertCategory | "all";
  types: string[];
  onChange: (types: string[]) => void;
}) {
  if (category === "all") {
    return (
      <p className="muted small">
        Choose a category to filter by specific alert types. With “All
        categories”, the rule matches every intelligence alert unless a tone
        filter is set.
      </p>
    );
  }
  const options = alertTypesForCategory(category);
  return (
    <div className="stack-sm">
      <div className="row-between">
        <span className="muted small">
          Specific types (leave none selected to match every{" "}
          {ALERT_CATEGORY_LABEL[category]} alert)
        </span>
        {types.length > 0 && (
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => onChange([])}
          >
            Clear types
          </button>
        )}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {options.map((info) => {
          const selected = types.includes(info.type);
          return (
            <button
              key={info.type}
              type="button"
              className="toggle-chip"
              aria-pressed={selected}
              title={info.description}
              onClick={() =>
                onChange(
                  selected
                    ? types.filter((value) => value !== info.type)
                    : [...types, info.type],
                )
              }
            >
              {info.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function IntelligenceRuleEditor({
  rule,
  onChange,
}: {
  rule: IntelligenceRule;
  onChange: (patch: Partial<IntelligenceRule>) => void;
}) {
  return (
    <div className="stack-sm" style={{ padding: "4px 0" }}>
      <div className="form-grid">
        <label>
          <span>Rule name</span>
          <input
            value={rule.label}
            onChange={(event) => onChange({ label: event.target.value })}
          />
        </label>
        <label>
          <span>Category</span>
          <select
            value={rule.category}
            onChange={(event) => {
              const category = event.target.value as AlertCategory | "all";
              onChange({ category, types: [] });
            }}
          >
            <option value="all">All categories</option>
            {ALERT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {ALERT_CATEGORY_LABEL[category]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Tone filter</span>
          <select
            value={rule.tone ?? "any"}
            onChange={(event) =>
              onChange({ tone: event.target.value as "any" | AlertTone })
            }
          >
            {(Object.keys(TONE_LABEL) as Array<"any" | AlertTone>).map((value) => (
              <option key={value} value={value}>
                {TONE_LABEL[value]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Scope</span>
          <select
            value={rule.scope}
            onChange={(event) =>
              onChange({ scope: event.target.value as AlertScope })
            }
          >
            {(Object.keys(SCOPE_LABEL) as AlertScope[]).map((value) => (
              <option key={value} value={value}>
                {SCOPE_LABEL[value]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <AlertTypePicker
        category={rule.category}
        types={rule.types}
        onChange={(types) => onChange({ types })}
      />
      <p className="muted small">
        For intelligence rules, “All active equities” matches every alert in
        the feed, including market-wide rows.
      </p>
    </div>
  );
}

function AlertCatalogue() {
  const [category, setCategory] = useState<AlertCategory | "all">("all");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return ALERT_TYPE_CATALOGUE.filter((info) => {
      if (category !== "all" && info.category !== category) return false;
      if (!q) return true;
      return (
        info.type.toUpperCase().includes(q) ||
        info.label.toUpperCase().includes(q) ||
        info.description.toUpperCase().includes(q) ||
        ALERT_CATEGORY_LABEL[info.category].toUpperCase().includes(q) ||
        info.aliases.some((alias) => alias.toUpperCase().includes(q))
      );
    });
  }, [category, query]);

  return (
    <div className="stack">
      <Notice tone="info">
        Client alert catalogue for the intelligence feed. A rule with no
        specific types selected matches every alert in its category.{" "}
        {ORDER_FLOW_PROXY_NOTE} Alerts are derived from stored data and are not
        advice or predictions.
      </Notice>
      <div className="filters">
        <label>
          <span>Category</span>
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as AlertCategory | "all")
            }
          >
            <option value="all">All categories ({ALERT_TYPE_CATALOGUE.length})</option>
            {ALERT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {ALERT_CATEGORY_LABEL[value]} ({alertTypesForCategory(value).length})
              </option>
            ))}
          </select>
        </label>
        <label className="grow">
          <span>Search</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Label, type slug or description"
          />
        </label>
        <span className="muted small">
          {filtered.length} of {ALERT_TYPE_CATALOGUE.length} alert types
        </span>
      </div>
      {filtered.length === 0 ? (
        <EmptyState title="No alert types match" />
      ) : (
        <div className="table-scroll tall">
          <table className="table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Type</th>
                <th>Friendly label &amp; description</th>
                <th>Default rules</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((info) => (
                <tr key={info.type}>
                  <td>
                    <Badge tone={info.category === "order-flow" ? "warn" : "neutral"}>
                      {ALERT_CATEGORY_LABEL[info.category]}
                    </Badge>
                  </td>
                  <td>
                    <span className="mono">{info.type}</span>
                  </td>
                  <td>
                    <strong>{info.label}</strong>
                    <span className="cell-sub">{info.description}</span>
                  </td>
                  <td>
                    {DEFAULT_COVERED_TYPES.has(info.type) ? (
                      <Badge tone="good">enabled default</Badge>
                    ) : (
                      <span className="muted small">available</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <details className="card-footer">
        <summary>Alert family descriptions &amp; honesty notes</summary>
        <div className="card-footer-body stack-sm">
          {ALERT_CATEGORIES.map((value) => (
            <div key={value}>
              <Badge tone={value === "order-flow" ? "warn" : "neutral"}>
                {ALERT_CATEGORY_LABEL[value]}
              </Badge>{" "}
              <span className="muted small">{ALERT_CATEGORY_DESCRIPTION[value]}</span>
            </div>
          ))}
          <p className="muted small">{ORDER_FLOW_PROXY_NOTE}</p>
        </div>
      </details>
    </div>
  );
}


