import { useMemo, useState } from "react";
import { formatCompact, formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  Card,
  EmptyState,
  MiniStats,
  Notice,
  Spinner,
} from "../components/ui";

interface SignalDeskRow {
  symbol: string;
  asOf: string;
  ageSessions: number;
  stale: boolean;
  price: number | null;
  changePercent: number | null;
  trend: "up" | "down" | "sideways" | null;
  score: number;
  bias: "bullish" | "bearish" | "neutral";
  grade: "A" | "B" | "C";
  setup: {
    kind: string;
    label: string;
    status: string;
    entry: number | null;
    stop: number | null;
    target: number | null;
    riskReward: number | null;
    distancePercent: number | null;
    reasons: string[];
  } | null;
  actionable: boolean;
  signals: string[];
  wyckoff: string;
  htf: {
    weekly: "up" | "down" | "sideways" | null;
    monthly: "up" | "down" | "sideways" | null;
  };
  liquidity: {
    turnover5d: number | null;
    avgDailyTurnover: number | null;
    avgVolume20: number | null;
  };
  corporateAction: "none" | "on-file" | "no-ex-date";
  expectancy: {
    sample: number;
    reliable: boolean;
    scope: "setup" | "system";
    winRate5: number | null;
    avgReturn5: number | null;
    winRate10: number | null;
    avgReturn10: number | null;
    basis: string;
  } | null;
}

interface SignalDeskResponse {
  generatedAt: string;
  durationMs: number;
  latestSession: string | null;
  scanned: number;
  eligible: number;
  excludedStale: number;
  excludedIlliquid: number;
  totalCandidates: number;
  limited: boolean;
  rows: SignalDeskRow[];
}

const TURNOVER_OPTIONS = [
  { value: 200_000, label: "NPR 2 lakh/day" },
  { value: 500_000, label: "NPR 5 lakh/day" },
  { value: 1_000_000, label: "NPR 10 lakh/day" },
  { value: 2_000_000, label: "NPR 20 lakh/day" },
];

function gradeTone(grade: "A" | "B" | "C") {
  return grade === "A" ? "good" : grade === "B" ? "warn" : "neutral";
}

function biasTone(bias: "bullish" | "bearish" | "neutral") {
  return bias === "bullish" ? "good" : bias === "bearish" ? "bad" : "neutral";
}

function ageLabel(row: SignalDeskRow): string {
  if (row.stale) return `${row.ageSessions} sessions old`;
  if (row.ageSessions === 0) return "latest session";
  return `${row.ageSessions} session${row.ageSessions === 1 ? "" : "s"} behind`;
}

export function SignalDeskPage({
  onOpenSymbol,
}: {
  onOpenSymbol: (symbol: string) => void;
}) {
  const [minTurnover, setMinTurnover] = useState(500_000);
  const [limit, setLimit] = useState(150);
  const [includeStale, setIncludeStale] = useState(false);
  const [nearOnly, setNearOnly] = useState(false);
  const path = `/api/signal-desk?limit=${limit}&minTurnover=${minTurnover}&includeStale=${
    includeStale ? 1 : 0
  }`;
  const state = useApi<SignalDeskResponse>(path);

  const summary = useMemo(() => {
    const rows = state.data?.rows ?? [];
    return {
      bullish: rows.filter((row) => row.bias === "bullish").length,
      bearish: rows.filter((row) => row.bias === "bearish").length,
      actionable: rows.filter((row) => row.setup !== null).length,
      nearEntry: rows.filter((row) => row.actionable).length,
      gradeA: rows.filter((row) => row.grade === "A").length,
      corporateActions: rows.filter((row) => row.corporateAction !== "none").length,
      stale: rows.filter((row) => row.stale).length,
    };
  }, [state.data]);

  const latestDaysOld = useMemo(() => {
    const latest = state.data?.latestSession;
    if (!latest) return null;
    const diff = Date.parse(`${latest}T00:00:00Z`) - Date.now();
    return Math.max(0, Math.round(-diff / 86_400_000));
  }, [state.data]);

  if (state.error) {
    return (
      <Card title="Signal desk" subtitle="Ranked setups from stored end-of-day candles">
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
    return <Spinner label="Scanning the liquid universe" />;
  }

  const data = state.data;
  if (!data) return <EmptyState title="No scan result" />;
  const visibleRows = nearOnly
    ? data.rows.filter((row) => row.actionable)
    : data.rows;

  return (
    <div className="stack">
      <Card
        title="Signal desk"
        subtitle="A ranked confluence scan of the liquid part of the stored universe. Rules on past candles, not a forecast."
        action={
          <div className="row">
            <button
              type="button"
              className="button button-ghost"
              onClick={() => {
                window.location.hash = "#/setup-scanner";
              }}
            >
              Setup scanner
            </button>
            <button type="button" className="button" onClick={state.reload} disabled={state.loading}>
              {state.loading ? "Scanning…" : "Rescan"}
            </button>
          </div>
        }
      >
        <div className="filters">
          <label>
            <span>Minimum liquidity</span>
            <select
              value={minTurnover}
              onChange={(event) => setMinTurnover(Number(event.target.value))}
            >
              {TURNOVER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Scan depth</span>
            <select value={limit} onChange={(event) => setLimit(Number(event.target.value))}>
              <option value={100}>Top 100 by signal tally</option>
              <option value={150}>Top 150 by signal tally</option>
              <option value={250}>Top 250 by signal tally</option>
            </select>
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={includeStale}
              onChange={(event) => setIncludeStale(event.target.checked)}
            />
            <span>Include stale symbols</span>
          </label>
          <label className="row">
            <input
              type="checkbox"
              checked={nearOnly}
              onChange={(event) => setNearOnly(event.target.checked)}
            />
            <span>Near entry only (≤3%)</span>
          </label>
        </div>

        <MiniStats
          items={[
            { label: "Scanned", value: data.scanned, hint: `${data.totalCandidates} candidates` },
            { label: "Eligible", value: data.eligible, hint: "after gates" },
            { label: "Bullish", value: summary.bullish, tone: "up" },
            { label: "Bearish", value: summary.bearish, tone: "down" },
            { label: "Grade A", value: summary.gradeA, hint: "score ≥ 70" },
            { label: "With a setup", value: summary.actionable },
            { label: "Near entry", value: summary.nearEntry, hint: "≤3% away" },
            { label: "Excluded stale", value: data.excludedStale, tone: "flat" },
            { label: "Excluded thin", value: data.excludedIlliquid, tone: "flat" },
          ]}
        />

        <p className="muted small">
          Scanned {data.scanned} of {data.totalCandidates} stored symbols in{" "}
          {(data.durationMs / 1000).toFixed(1)} s. Latest market session:{" "}
          <strong>{data.latestSession ?? "unavailable"}</strong>
          {latestDaysOld !== null && latestDaysOld > 7
            ? ` (${latestDaysOld} calendar days old — run a data update before acting).`
            : "."}{" "}
          {data.limited
            ? `Only the top ${limit} by the cheap signal tally were deep-scanned.`
            : "Every eligible symbol was deep-scanned."}
        </p>

        {(data.excludedStale > 0 || (latestDaysOld ?? 0) > 7) && (
          <Notice tone="warn">
            {data.excludedStale} symbol{data.excludedStale === 1 ? "" : "s"} did
            not trade in the last four market sessions and were left out of the
            actionable list. Stale candles never produce a live setup.
          </Notice>
        )}

        {summary.corporateActions > 0 && (
          <p className="muted small">
            {summary.corporateActions} scanned symbols have corporate actions on
            file. Charts are raw prices; the “CA” badge marks symbols whose
            actions have no ex-date, so the gap cannot be adjusted.
          </p>
        )}

        {visibleRows.length === 0 ? (
          <EmptyState
            title={
              nearOnly
                ? "No setups within 3% of the current price"
                : "No symbols passed the liquidity and freshness gates"
            }
          />
        ) : (
          <div className="table-scroll tall">
            <table className="table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Symbol</th>
                  <th>Score</th>
                  <th>Bias</th>
                  <th>Setup</th>
                  <th className="right">Entry</th>
                  <th className="right">Stop</th>
                  <th className="right">Target</th>
                  <th className="right">R:R</th>
                  <th className="right">5-session history</th>
                  <th className="right">Liquidity/day</th>
                  <th>Flags</th>
                  <th>Data</th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row, index) => (
                  <tr key={row.symbol}>
                    <td className="rank muted">{index + 1}</td>
                    <td>
                      <button
                        type="button"
                        className="linklike"
                        onClick={() => onOpenSymbol(row.symbol)}
                      >
                        <strong>{row.symbol}</strong>
                      </button>
                      <div className="cell-sub muted tiny">
                        {formatNumber(row.price)} ·{" "}
                        <span
                          className={
                            (row.changePercent ?? 0) >= 0 ? "tone-up" : "tone-down"
                          }
                        >
                          {row.changePercent === null
                            ? "—"
                            : `${row.changePercent >= 0 ? "+" : ""}${row.changePercent.toFixed(2)}%`}
                        </span>
                      </div>
                      <div className="cell-sub muted tiny">
                        W{" "}
                        <span
                          className={
                            row.htf.weekly === "up"
                              ? "tone-up"
                              : row.htf.weekly === "down"
                                ? "tone-down"
                                : ""
                          }
                        >
                          {row.htf.weekly ?? "—"}
                        </span>{" "}
                        · M{" "}
                        <span
                          className={
                            row.htf.monthly === "up"
                              ? "tone-up"
                              : row.htf.monthly === "down"
                                ? "tone-down"
                                : ""
                          }
                        >
                          {row.htf.monthly ?? "—"}
                        </span>
                      </div>
                    </td>
                    <td>
                      <strong>{row.score}</strong>{" "}
                      <Badge tone={gradeTone(row.grade)}>{row.grade}</Badge>
                    </td>
                    <td>
                      <Badge tone={biasTone(row.bias)}>{row.bias}</Badge>
                      <div className="cell-sub muted tiny">
                        {row.signals.slice(0, 2).join(" · ")}
                      </div>
                    </td>
                    <td>
                      {row.setup ? (
                        <>
                          <strong>{row.setup.label}</strong>{" "}
                          {row.actionable ? (
                            <Badge tone="good">near</Badge>
                          ) : (
                            <Badge tone="neutral">
                              {row.setup.distancePercent === null
                                ? "—"
                                : `${row.setup.distancePercent.toFixed(1)}% away`}
                            </Badge>
                          )}
                          <div className="cell-sub muted tiny">
                            {row.setup.status} · {row.setup.kind.replaceAll("-", " ")}
                          </div>
                        </>
                      ) : (
                        <span className="muted">No directional setup</span>
                      )}
                    </td>
                    <td className="right">{formatNumber(row.setup?.entry)}</td>
                    <td className="right">{formatNumber(row.setup?.stop)}</td>
                    <td className="right">{formatNumber(row.setup?.target)}</td>
                    <td className="right">
                      {row.setup?.riskReward === null ||
                      row.setup?.riskReward === undefined
                        ? "—"
                        : `${row.setup.riskReward.toFixed(1)}×`}
                    </td>
                    <td className="right" title={row.expectancy?.basis}>
                      {row.expectancy ? (
                        row.expectancy.reliable ? (
                          <>
                            <strong>{formatNumber(row.expectancy.winRate5, 1)}%</strong>
                            <div className="cell-sub muted tiny">
                              n={row.expectancy.sample} · avg{" "}
                              {formatNumber(row.expectancy.avgReturn5, 2)}%
                              {row.expectancy.scope === "system"
                                ? " · system-wide"
                                : ""}
                            </div>
                          </>
                        ) : (
                          <span className="muted tiny">
                            n={row.expectancy.sample} · low sample
                            {row.expectancy.scope === "system"
                              ? " · system-wide"
                              : ""}
                          </span>
                        )
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="right">
                      {formatCompact(row.liquidity.avgDailyTurnover)}
                    </td>
                    <td>
                      {row.expectancy?.reliable && (
                        <Badge
                          tone={
                            (row.expectancy.avgReturn5 ?? 0) >= 0 ? "good" : "bad"
                          }
                          title={`This setup's own ${row.expectancy.sample}-signal history on ${row.symbol}`}
                        >
                          {(row.expectancy.avgReturn5 ?? 0) >= 0 ? "edge +" : "edge −"}
                        </Badge>
                      )}
                      {row.corporateAction === "no-ex-date" && (
                        <Badge
                          tone="warn"
                          title="Corporate actions are on file but the free source has no ex-date; chart prices are unadjusted."
                        >
                          CA
                        </Badge>
                      )}
                      {row.stale && <Badge tone="bad">stale</Badge>}
                    </td>
                    <td className="muted tiny">{ageLabel(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Notice tone="info">
        <strong>How to read this:</strong> the score is a count of independent
        rules — trend, structure, pattern, SMC, divergence, VSA, momentum and
        volume — with a penalty when bull and bear evidence conflict. Grade A
        means at least 70 points, not a 70% probability. The “5-session
        history” column is this symbol's own forward record for the selected
        setup, with overlapping samples; a small n is noisy. Entry, stop and
        target are geometric levels from the setup, not recommendations.
        Corporate-action “CA” means prices may be unadjusted around a bonus,
        right or book closure.
      </Notice>
    </div>
  );
}
