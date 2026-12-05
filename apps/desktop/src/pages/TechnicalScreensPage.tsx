import { useEffect, useMemo, useState } from "react";
import {
  TECHNICAL_SCREENS,
  screenMatches,
  summarizeScreens,
  type ScreenGroup,
} from "@stock/analytics";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Spinner,
} from "../components/ui";
import { Icon } from "../components/icons";
import type { ScreenerResponse } from "../types";

const GROUPS: Array<{ id: ScreenGroup; icon: keyof typeof Icon }> = [
  { id: "Trend", icon: "ArrowUp" },
  { id: "Momentum", icon: "Sigma" },
  { id: "Combo", icon: "Screener" },
  { id: "Pattern", icon: "Candles" },
];

const RATING_LABEL: Record<string, string> = {
  "strong-bullish": "Strong buy",
  bullish: "Buy",
  neutral: "Neutral",
  bearish: "Sell",
  "strong-bearish": "Strong sell",
};

export function TechnicalScreensPage({
  onOpenSymbol,
  initialScreen,
}: {
  onOpenSymbol: (symbol: string) => void;
  /** Deep link from a dashboard tile, e.g. /screens/rsi-oversold. */
  initialScreen?: string;
}) {
  const state = useApi<ScreenerResponse>("/api/screener");
  const [selected, setSelected] = useState<string | null>(() =>
    TECHNICAL_SCREENS.some((screen) => screen.id === initialScreen)
      ? (initialScreen ?? null)
      : null,
  );
  const [query, setQuery] = useState("");

  const rows = state.data?.rows ?? [];
  const latestSession = useMemo(
    () =>
      rows.reduce(
        (latest, row) => (row.to && row.to > latest ? row.to : latest),
        "",
      ),
    [rows],
  );
  const summaries = useMemo(() => summarizeScreens(rows), [rows]);
  const summaryById = useMemo(
    () => new Map(summaries.map((screen) => [screen.id, screen])),
    [summaries],
  );
  const selectedScreen = TECHNICAL_SCREENS.find(
    (screen) => screen.id === selected,
  );
  const selectedSummary = selected ? summaryById.get(selected) : undefined;
  const matches = useMemo(
    () => (selected ? screenMatches(rows, selected, 300) : []),
    [rows, selected],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return needle
      ? matches.filter((match) => match.symbol.includes(needle))
      : matches;
  }, [matches, query]);

  const stats = useMemo(() => {
    const total = summaries.reduce((sum, screen) => sum + screen.count, 0);
    const top = [...summaries].sort((a, b) => b.count - a.count)[0];
    return { total, top };
  }, [summaries]);
  const staleSnapshot =
    rows.length > 0 &&
    rows.some(
      (row) =>
        row.ichimokuBullish === undefined ||
        row.stochK === undefined ||
        row.previousClose === undefined,
    );

  // A dashboard tile deep-links to one screen; bring its matches into view.
  useEffect(() => {
    if (!initialScreen || !state.data) return;
    const timer = window.setTimeout(() => {
      document
        .getElementById("screen-results")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
    return () => window.clearTimeout(timer);
  }, [initialScreen, state.data]);

  if (state.error) {
    return (
      <Card
        title="Technical screens"
        subtitle="Rule-based daily screens across the stored universe"
      >
        <Notice tone="error">
          {state.error}
          <button type="button" className="linklike" onClick={state.reload}>
            Try again
          </button>
        </Notice>
      </Card>
    );
  }
  if (!state.data && state.loading) {
    return <Spinner label="Counting the technical screens" />;
  }

  return (
    <div className="stack screens-page">
      <section className="pro-summary" aria-label="Technical screens summary">
        <div className="pro-summary-copy">
          <span className="pro-eyebrow">
            Technical screens · EOD {latestSession || "—"}
          </span>
          <p className="pro-summary-line">
            {rows.length} companies · {summaries.length} plain rules ·{" "}
            {stats.total.toLocaleString("en-US")} matches
          </p>
          <p className="pro-summary-meta">
            {stats.top
              ? `Most matches: ${stats.top.label} (${stats.top.count}). `
              : ""}
            A match means the rule was true on the last stored session. It is a
            description of past prices, not advice.
          </p>
        </div>
        <div className="pro-summary-badges">
          <Badge tone="neutral">EOD {latestSession || "—"}</Badge>
          <button
            type="button"
            className="button button-small"
            onClick={state.reload}
            disabled={state.loading}
          >
            {state.loading ? "Scanning…" : "Rescan"}
          </button>
        </div>
      </section>

      {staleSnapshot && (
          <Notice tone="warn">
            This snapshot predates some screen inputs. Ichimoku, stochastic and
            oversold-bounce matches may read zero until the data pack or API is
            refreshed.
          </Notice>
        )}

      <div className="screen-groups">
        {GROUPS.map((group) => {
          const screens = TECHNICAL_SCREENS.filter(
            (screen) => screen.group === group.id,
          );
          const GroupIcon = Icon[group.icon];
          return (
            <section className="screen-group" key={group.id}>
              <h3 className="screen-group-title">
                <span className="screen-group-icon">
                  <GroupIcon />
                </span>
                {group.id}
                <span className="screen-group-count">
                  {screens.reduce(
                    (sum, screen) => sum + (summaryById.get(screen.id)?.count ?? 0),
                    0,
                  )}
                </span>
              </h3>
              <div className="screen-grid">
                {screens.map((screen) => {
                  const summary = summaryById.get(screen.id);
                  const active = selected === screen.id;
                  return (
                    <button
                      key={screen.id}
                      type="button"
                      className={`screen-card ${active ? "screen-card-active" : ""}`}
                      aria-pressed={active}
                      onClick={() => {
                        setSelected(screen.id);
                        setQuery("");
                        window.setTimeout(() => {
                          document
                            .getElementById("screen-results")
                            ?.scrollIntoView({ behavior: "smooth", block: "start" });
                        }, 0);
                      }}
                    >
                      <span className="screen-card-icon">
                        <GroupIcon />
                      </span>
                      <span className="screen-card-count">
                        {summary?.count ?? 0}
                      </span>
                      <span className="screen-card-label">{screen.label}</span>
                      <span className="screen-card-rule">{screen.rule}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <details className="pro-about">
        <summary>How screens work · rule-based, not advice</summary>
        <p>
          Each screen is a plain rule over stored daily closes — no forecast and
          no ranking. A match is a description of the last stored session, not a
          buy or sell recommendation; illiquid companies can match on a single
          print.
        </p>
      </details>

      {selectedScreen && (
        <div id="screen-results">
          <Card
            title={selectedScreen.label}
            subtitle={selectedScreen.rule}
            action={
              <Badge tone={selectedSummary?.count ? "info" : "neutral"}>
                {selectedSummary?.count ?? 0} matches
              </Badge>
            }
          >
            <div className="filters">
              <label>
                <span>Filter</span>
                <input
                  type="search"
                  value={query}
                  placeholder="Symbol"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                title={
                  matches.length === 0
                    ? "No company matches this screen today"
                    : "No symbol matches that filter"
                }
              />
            ) : (
              <div className="table-scroll tall">
                <table className="table screens-table">
                  <thead>
                    <tr>
                      <th>Symbol</th>
                      <th className="right">LTP</th>
                      <th className="right">Change</th>
                      <th className="right mobile-hide">RSI 14</th>
                      <th className="right">Vol ×</th>
                      <th className="mobile-hide">Trend</th>
                      <th>Signal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((match) => (
                      <tr key={match.symbol}>
                        <td>
                          <button
                            type="button"
                            className="linklike"
                            onClick={() => onOpenSymbol(match.symbol)}
                          >
                            <strong>{match.symbol}</strong>
                          </button>
                        </td>
                        <td className="right">
                          {match.lastClose === null
                            ? "—"
                            : formatNumber(match.lastClose)}
                        </td>
                        <td
                          className={`right ${
                            (match.changePercent ?? 0) >= 0
                              ? "tone-up"
                              : "tone-down"
                          }`}
                        >
                          {match.changePercent == null
                            ? "—"
                            : `${match.changePercent > 0 ? "+" : ""}${match.changePercent.toFixed(2)}%`}
                        </td>
                        <td className="right mobile-hide">
                          {match.rsi14 == null ? "—" : match.rsi14.toFixed(1)}
                        </td>
                        <td className="right">
                          {match.volumeRatio == null
                            ? "—"
                            : `${match.volumeRatio.toFixed(1)}×`}
                        </td>
                        <td className="muted mobile-hide">
                          {match.trend ?? "—"}
                        </td>
                        <td>
                          {match.signalRating ? (
                            <Badge
                              tone={
                                match.signalRating.includes("bullish")
                                  ? "good"
                                  : match.signalRating.includes("bearish")
                                    ? "bad"
                                    : "neutral"
                              }
                            >
                              {RATING_LABEL[match.signalRating] ??
                                match.signalRating}
                            </Badge>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
