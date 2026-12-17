import { useMemo, useState } from "react";
import {
  describeIntelligenceError,
  type IntelligenceOverviewResponse,
} from "../alert-intelligence";
import { api } from "../api";
import { Card, EmptyState, Notice, Spinner, formatTimestamp } from "../components/ui";
import { useApi } from "../hooks";
import { WatchlistCard } from "./WatchlistCard";
import {
  WATCHLIST_GROUPS,
  filterWatchlists,
  groupCounts,
  normalizeWatchlists,
  uniqueSymbolCount,
  type WatchlistGroupKey,
} from "./model";
import "../watchlists.css";

interface WatchlistResponse {
  symbols: string[];
}

/**
 * Auto watchlists: the `watchlists` array from `GET /api/intelligence`
 * (Best BUY/SELL, breakout, accumulation, swing 3–10 days, fundamental,
 * dividend, bonus, high-risk, recovery and sector-wise lists) with search,
 * family filter and an action to add symbols to the local `/api/watchlist`.
 *
 * Everything is derived from stored rules/data; it is not advice and there is
 * no live order book. When the endpoint is missing or returns 404 the page
 * shows an unavailable state instead of inventing lists.
 */
export function AutoWatchlists({
  onOpenSymbol,
}: {
  onOpenSymbol?: (symbol: string) => void;
}) {
  const intelligenceState = useApi<IntelligenceOverviewResponse>("/api/intelligence");
  const watchState = useApi<WatchlistResponse>("/api/watchlist");
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<WatchlistGroupKey | "all">("all");
  const [localWatchSymbols, setLocalWatchSymbols] = useState<string[] | null>(null);
  const [busySymbol, setBusySymbol] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const remoteWatchSymbols = Array.isArray(watchState.data?.symbols)
    ? watchState.data.symbols
    : null;
  const watchSymbols = useMemo(() => {
    const source = localWatchSymbols ?? remoteWatchSymbols ?? [];
    return [
      ...new Set(
        source
          .filter((symbol): symbol is string => typeof symbol === "string")
          .map((symbol) => symbol.trim().toUpperCase())
          .filter(Boolean),
      ),
    ];
  }, [localWatchSymbols, remoteWatchSymbols]);
  const watchSet = useMemo(() => new Set(watchSymbols), [watchSymbols]);

  const allLists = useMemo(
    () => normalizeWatchlists(intelligenceState.data?.watchlists),
    [intelligenceState.data],
  );
  const counts = useMemo(() => groupCounts(allLists), [allLists]);
  const uniqueSymbols = useMemo(() => uniqueSymbolCount(allLists), [allLists]);
  const filtered = useMemo(
    () => filterWatchlists(allLists, query, group),
    [allLists, query, group],
  );

  async function addSymbol(symbol: string): Promise<void> {
    const clean = symbol.trim().toUpperCase();
    if (!clean || busySymbol !== null || watchSet.has(clean)) return;
    setBusySymbol(clean);
    setActionError(null);
    setActionNotice(null);
    try {
      const response = await api<WatchlistResponse>("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ symbol: clean, action: "add" }),
      });
      const next =
        response && Array.isArray(response.symbols)
          ? response.symbols
          : [...watchSymbols, clean];
      setLocalWatchSymbols(next);
      setActionNotice(`${clean} added to your local watchlist.`);
      watchState.reload();
    } catch (cause) {
      setActionError(
        `Could not add ${clean} to the local watchlist: ${
          cause instanceof Error ? cause.message : String(cause)
        }`,
      );
    } finally {
      setBusySymbol(null);
    }
  }

  if (intelligenceState.loading && !intelligenceState.data) {
    return <Spinner label="Loading auto watchlists from stored rules" />;
  }

  if (intelligenceState.error && !intelligenceState.data) {
    const message = describeIntelligenceError(intelligenceState.error);
    return (
      <div className="stack aw-page">
        <Card
          title="Auto watchlists"
          subtitle="Rule-based lists assembled from stored data"
          action={
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={intelligenceState.reload}
            >
              Check again
            </button>
          }
        >
          <EmptyState title="Intelligence watchlists unavailable">
            {message} Other pages and alert families keep working without it.
          </EmptyState>
        </Card>
        <p className="muted small">
          When /api/intelligence is available this page shows the endpoint&apos;s
          Best BUY/SELL, breakout, accumulation, swing (3–10 days),
          fundamental, dividend, bonus, high-risk, recovery and sector-wise
          watchlists. Lists are auto-generated from stored rules — not advice.
        </p>
      </div>
    );
  }

  return (
    <div className="stack aw-page">
      <Card
        title="Auto watchlists"
        subtitle="Rule-based lists assembled from stored rules and end-of-day data"
        action={
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => {
              intelligenceState.reload();
              watchState.reload();
            }}
          >
            Reload
          </button>
        }
      >
        <div className="stack">
          <Notice tone="info">
            Auto-generated from stored rules and end-of-day data — derived,
            rule-based and not advice or a prediction. No live order book or
            depth is used. Use + on a symbol to add it to your local watchlist.
          </Notice>
          {intelligenceState.error && (
            <Notice tone="warn">
              Showing the last loaded watchlists; refresh failed:{" "}
              {describeIntelligenceError(intelligenceState.error)}
            </Notice>
          )}
          {watchState.error && (
            <Notice tone="warn">
              Your local watchlist could not be read ({watchState.error}).
              Adding a symbol will report an error if /api/watchlist is
              unavailable.
            </Notice>
          )}
          {actionError && <Notice tone="error">{actionError}</Notice>}
          {actionNotice && <Notice tone="info">{actionNotice}</Notice>}

          <div className="stats-row">
            <div className="stat">
              <span className="stat-label">Watchlists</span>
              <span className="stat-value">{allLists.length}</span>
              <span className="stat-hint">{filtered.length} shown</span>
            </div>
            <div className="stat">
              <span className="stat-label">Symbols</span>
              <span className="stat-value">{uniqueSymbols}</span>
              <span className="stat-hint">unique across lists</span>
            </div>
            <div className="stat">
              <span className="stat-label">Last session</span>
              <span className="stat-value">
                {intelligenceState.data?.latestSession ?? "—"}
              </span>
              <span className="stat-hint">
                {intelligenceState.data?.generatedAt
                  ? `generated ${formatTimestamp(intelligenceState.data.generatedAt)}`
                  : "stored EOD data"}
              </span>
            </div>
            <div className="stat">
              <span className="stat-label">Local watchlist</span>
              <span className="stat-value">{watchSymbols.length}</span>
              <span className="stat-hint">
                {watchState.error ? "local list unreadable" : "symbols stored locally"}
              </span>
            </div>
          </div>

          <div className="filters aw-filters">
            <label className="grow">
              <span>Search list or symbol</span>
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="NABIL, dividend, breakout, sector…"
              />
            </label>
            <label>
              <span>Family</span>
              <select
                value={group}
                onChange={(event) =>
                  setGroup(event.target.value as WatchlistGroupKey | "all")
                }
              >
                <option value="all">All families ({allLists.length})</option>
                {WATCHLIST_GROUPS.map((entry) => {
                  const count = counts[entry.key] ?? 0;
                  if (count === 0 && entry.key === "other") return null;
                  return (
                    <option key={entry.key} value={entry.key}>
                      {entry.label} ({count})
                    </option>
                  );
                })}
              </select>
            </label>
            {(query.trim() !== "" || group !== "all") && (
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => {
                  setQuery("");
                  setGroup("all");
                }}
              >
                Clear
              </button>
            )}
          </div>

          {allLists.length === 0 ? (
            <EmptyState title="No auto watchlists yet">
              The intelligence endpoint returned no watchlists from the current
              stored rules.
            </EmptyState>
          ) : filtered.length === 0 ? (
            <EmptyState title="No watchlists match">
              Try another search term or family, or clear the filters.
            </EmptyState>
          ) : (
            <div className="aw-grid">
              {filtered.map((item) => (
                <WatchlistCard
                  key={item.list.id}
                  item={item}
                  watchSet={watchSet}
                  busySymbol={busySymbol}
                  searchActive={query.trim() !== ""}
                  onAdd={(symbol) => void addSymbol(symbol)}
                  onOpenSymbol={onOpenSymbol}
                />
              ))}
            </div>
          )}
        </div>
      </Card>

      <p className="muted small">
        Auto watchlists are deterministic filters over stored candles,
        floorsheet and fundamental snapshots. They are research aids, not
        recommendations, and they do not use live order-book data.
      </p>
    </div>
  );
}
