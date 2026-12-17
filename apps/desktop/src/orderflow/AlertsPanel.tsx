import { useMemo, useState } from "react";
import { Badge, Card, EmptyState, Notice, Spinner, formatTimestamp } from "../components/ui";
import type { ApiState } from "../hooks";
import {
  ALERT_CATEGORIES,
  PRESSURE_BASIS_NOTE,
  alertCategoryLabel,
  alertTone,
  groupAlertsByCategory,
  isNotFoundError,
} from "../orderflow-intelligence";
import type {
  IntelligenceAlertItem,
  IntelligenceOverviewResponse,
} from "./types";
import { AlertToneBadge } from "./parts";

function formatAlertDate(date: string | null): string {
  if (!date) return "date not stored";
  return date.length > 10 ? formatTimestamp(date) : date;
}

export function AlertRow({
  alert,
  onSelectStock,
}: {
  alert: IntelligenceAlertItem;
  onSelectStock?: (symbol: string) => void;
}) {
  const tone = alertTone(alert.tone);
  return (
    <li className={`of-alert of-alert-${tone}`}>
      <div className="of-alert-head">
        <AlertToneBadge tone={tone} />
        <Badge tone="neutral">{alert.type || alertCategoryLabel(alert.category)}</Badge>
        {alert.symbol && (
          <button
            type="button"
            className="linklike of-alert-symbol"
            onClick={() => onSelectStock?.(alert.symbol!)}
            title={`Open ${alert.symbol} in Stock detail`}
          >
            {alert.symbol}
          </button>
        )}
        <span className="muted tiny mono of-alert-date">
          {formatAlertDate(alert.date)}
        </span>
      </div>
      <strong className="of-alert-title">{alert.title}</strong>
      <p className="muted small of-alert-detail">{alert.detail}</p>
    </li>
  );
}

/** Grouped alert list, reused for the market alerts tab and stock detail. */
export function AlertsList({
  alerts,
  onSelectStock,
  emptyText = "No active alerts in this snapshot.",
}: {
  alerts: readonly IntelligenceAlertItem[];
  onSelectStock?: (symbol: string) => void;
  emptyText?: string;
}) {
  const groups = groupAlertsByCategory(alerts, "all");
  if (alerts.length === 0) {
    return <p className="muted small">{emptyText}</p>;
  }
  return (
    <div className="of-alert-groups">
      {groups.map((group) => (
        <section key={group.category}>
          <h4 className="of-alert-group-title">
            {group.label}
            <Badge tone="neutral">{group.items.length}</Badge>
          </h4>
          <ul className="of-alert-list">
            {group.items.map((alert) => (
              <AlertRow key={alert.id} alert={alert} onSelectStock={onSelectStock} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

export function AlertsPanel({
  overview,
  onSelectStock,
}: {
  overview: ApiState<IntelligenceOverviewResponse>;
  onSelectStock: (symbol: string) => void;
}) {
  const [filter, setFilter] = useState<IntelligenceAlertItem["category"] | "all">("all");
  const data = overview.data;
  const alerts = useMemo(() => data?.alerts ?? [], [data]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const alert of alerts) {
      map.set(alert.category, (map.get(alert.category) ?? 0) + 1);
    }
    return map;
  }, [alerts]);

  const categoryOptions = useMemo(() => {
    const known = ALERT_CATEGORIES.filter(
      (option) => (counts.get(option.id) ?? 0) > 0,
    );
    const knownIds = new Set(ALERT_CATEGORIES.map((option) => option.id as string));
    const extras = [...counts.keys()]
      .filter((id) => !knownIds.has(id))
      .map((id) => ({
        id: id as IntelligenceAlertItem["category"],
        label: alertCategoryLabel(id),
      }));
    return [...known, ...extras];
  }, [counts]);

  return (
    <Card
      title="Broker & order-flow alerts"
      subtitle="Rule-engine conditions true in the stored snapshot — grouped and filterable by category"
      action={
        data ? (
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={overview.reload}
            disabled={overview.loading}
          >
            {overview.loading ? "Refreshing…" : "Refresh"}
          </button>
        ) : undefined
      }
      footer={
        <>
          Alerts are generated from stored EOD candles, floorsheet and the
          corporate-action ledger. Order-flow alerts are EOD proxies, never
          live order-book events or push notifications. Dates are the stored
          event/session dates; no notification timestamps are invented. Rule-based
          — not advice.
        </>
      }
    >
      <p className="of-basis-line">{PRESSURE_BASIS_NOTE}</p>

      {overview.error ? (
        isNotFoundError(overview.error) ? (
          <Notice tone="info">
            <strong>The intelligence API is not available on this local API build (404).</strong>{" "}
            Alerts come from <code>GET /api/intelligence</code>, so nothing can
            be listed here and no alerts are fabricated. Stored corporate
            actions, IPO issues and mutual-fund NAVs remain available on their
            tabs.{" "}
            <button type="button" className="linklike" onClick={overview.reload}>
              Retry
            </button>
          </Notice>
        ) : (
          <Notice tone="error">
            Could not load alerts from <code>/api/intelligence</code>:{" "}
            {overview.error}.{" "}
            <button type="button" className="linklike" onClick={overview.reload}>
              Try again
            </button>
          </Notice>
        )
      ) : overview.loading && !data ? (
        <Spinner label="Loading intelligence alerts" />
      ) : !data ? (
        <EmptyState title="No intelligence overview returned" />
      ) : (
        <div className="stack">
          <p className="muted small">
            Snapshot generated {formatTimestamp(data.generatedAt)} · latest
            session {data.latestSession ?? "—"} · {alerts.length} active alert
            {alerts.length === 1 ? "" : "s"}
          </p>

          {alerts.length === 0 ? (
            <EmptyState title="No active alerts in this snapshot">
              The rule engine produced no alert conditions from the latest
              stored data. Nothing is padded or simulated.
            </EmptyState>
          ) : (
            <>
              <div className="chip-row" role="group" aria-label="Alert category">
                <button
                  type="button"
                  className={`chip ${filter === "all" ? "chip-on" : ""}`}
                  aria-pressed={filter === "all"}
                  onClick={() => setFilter("all")}
                >
                  All
                  <span className="chip-count">{alerts.length}</span>
                </button>
                {categoryOptions.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className={`chip ${filter === option.id ? "chip-on" : ""}`}
                    aria-pressed={filter === option.id}
                    onClick={() => setFilter(option.id)}
                  >
                    {option.label}
                    <span className="chip-count">{counts.get(option.id) ?? 0}</span>
                  </button>
                ))}
              </div>
              {filter !== "all" && (
                <Notice tone="info">
                  Showing <strong>{alertCategoryLabel(filter)}</strong> alerts
                  only. Category labels describe the stored rule family; they are
                  not live order-book or real-time broker signals.
                </Notice>
              )}
              {groupAlertsByCategory(alerts, filter).map((group) => (
                <section key={group.category}>
                  <h4 className="of-alert-group-title">
                    {group.label}
                    <Badge tone="neutral">{group.items.length}</Badge>
                  </h4>
                  <ul className="of-alert-list">
                    {group.items.map((alert) => (
                      <AlertRow
                        key={alert.id}
                        alert={alert}
                        onSelectStock={onSelectStock}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
