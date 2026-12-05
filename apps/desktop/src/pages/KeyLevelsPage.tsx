import { useMemo, useState } from "react";
import {
  keyLevelBreakouts,
  type KeyLevelHit,
  type KeyLevelSide,
} from "@stock/analytics";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  Card,
  EmptyState,
  MiniStats,
  Notice,
  Spinner,
  Tabs,
} from "../components/ui";
import type { ScreenerResponse } from "../types";

const SURGE_OPTIONS = [
  { value: 0, label: "All volumes" },
  { value: 1, label: "≥ 1× average" },
  { value: 2, label: "≥ 2× average" },
  { value: 3, label: "≥ 3× average" },
];

function levelTone(side: KeyLevelSide): "good" | "bad" {
  return side === "resistance" ? "good" : "bad";
}

export function KeyLevelsPage({
  onOpenSymbol,
}: {
  onOpenSymbol: (symbol: string) => void;
}) {
  const state = useApi<ScreenerResponse>("/api/screener");
  const [side, setSide] = useState<KeyLevelSide>("resistance");
  const [minSurge, setMinSurge] = useState(0);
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
  const levels = useMemo(() => keyLevelBreakouts(rows), [rows]);
  const staleSnapshot =
    rows.length > 0 &&
    levels.resistance.length === 0 &&
    levels.support.length === 0 &&
    rows.every((row) => row.prevHigh == null || row.prevLow == null);

  const hits = side === "resistance" ? levels.resistance : levels.support;
  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return hits.filter(
      (hit) =>
        (hit.volumeSurge ?? 0) >= minSurge &&
        (needle === "" || hit.symbol.includes(needle)),
    );
  }, [hits, minSurge, query]);

  if (state.error) {
    return (
      <Card
        title="Key level breakout"
        subtitle="Resistance and support levels from the last completed session"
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
    return <Spinner label="Computing pivot levels" />;
  }

  return (
    <div className="stack">
      <Card
        title="Key level breakout"
        subtitle="Classic floor pivots from the previous session. A close above a resistance level is a breakout; a close below a support level is a breakdown."
        action={
          <div className="row">
            <Badge tone="neutral">
              EOD {latestSession || "—"}
            </Badge>
            <button
              type="button"
              className="button"
              onClick={state.reload}
              disabled={state.loading}
            >
              {state.loading ? "Scanning…" : "Rescan"}
            </button>
          </div>
        }
      >
        <MiniStats
          items={[
            { label: "Companies", value: rows.length },
            {
              label: "Resistance breakouts",
              value: levels.resistance.length,
              tone: "up",
            },
            {
              label: "Support breakdowns",
              value: levels.support.length,
              tone: "down",
            },
            {
              label: "Above 3× volume",
              value: [...levels.resistance, ...levels.support].filter(
                (hit) => (hit.volumeSurge ?? 0) >= 3,
              ).length,
            },
          ]}
        />

        {staleSnapshot ? (
          <Notice tone="warn">
            This data snapshot predates pivot levels. Refresh the data pack (or
            run an update on desktop) and the levels will appear.
          </Notice>
        ) : (
          <Notice tone="info">
            Levels are arithmetic from the previous session’s high, low and
            close — reference points, not predictions. The volume surge compares
            the last session with its 20-session average.
          </Notice>
        )}

        <Tabs<KeyLevelSide>
          label="Key level side"
          value={side}
          onChange={setSide}
          items={[
            {
              value: "resistance",
              label: "Resistance breakout",
              count: levels.resistance.length,
            },
            {
              value: "support",
              label: "Support breakdown",
              count: levels.support.length,
            },
          ]}
        />

        <div className="filters">
          <label>
            <span>Volume</span>
            <select
              value={minSurge}
              onChange={(event) => setMinSurge(Number(event.target.value))}
            >
              {SURGE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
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
              staleSnapshot
                ? "Refresh the data pack to compute levels"
                : side === "resistance"
                  ? "No resistance breakouts with these filters"
                  : "No support breakdowns with these filters"
            }
          />
        ) : (
          <div className="table-scroll tall">
            <table className="table key-levels-table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th className="right">LTP</th>
                  <th>Level</th>
                  <th className="right">Diff</th>
                  <th className="right">Vol ×</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((hit) => (
                  <tr key={`${hit.side}-${hit.symbol}-${hit.label}`}>
                    <td>
                      <button
                        type="button"
                        className="linklike"
                        onClick={() => onOpenSymbol(hit.symbol)}
                      >
                        <strong>{hit.symbol}</strong>
                      </button>
                    </td>
                    <td className="right">{formatNumber(hit.price)}</td>
                    <td>
                      <span className="level-inline">
                        <Badge tone={levelTone(hit.side)}>{hit.label}</Badge>
                        <span className="muted">
                          {formatNumber(hit.level)}
                        </span>
                      </span>
                    </td>
                    <td
                      className={`right ${
                        hit.diffPercent >= 0 ? "tone-up" : "tone-down"
                      }`}
                    >
                      {hit.diffPercent > 0 ? "+" : ""}
                      {hit.diffPercent.toFixed(2)}%
                    </td>
                    <td className="right">
                      {surgeLabel(hit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function surgeLabel(hit: KeyLevelHit): string {
  if (hit.volumeSurge === null) return "—";
  const value = `${hit.volumeSurge.toFixed(1)}×`;
  return hit.volumeSurge >= 3 ? `${value} ✓` : value;
}
