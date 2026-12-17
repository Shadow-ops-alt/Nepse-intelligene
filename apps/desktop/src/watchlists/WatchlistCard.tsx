import { useState } from "react";
import { Badge } from "../components/ui";
import {
  WATCHLIST_GROUP_LABEL,
  type FilteredWatchlist,
} from "./model";

const COLLAPSED_SYMBOL_LIMIT = 24;

export function WatchlistCard({
  item,
  watchSet,
  busySymbol,
  searchActive,
  onAdd,
  onOpenSymbol,
}: {
  item: FilteredWatchlist;
  watchSet: ReadonlySet<string>;
  busySymbol: string | null;
  searchActive: boolean;
  onAdd: (symbol: string) => void;
  onOpenSymbol?: (symbol: string) => void;
}) {
  const { list, symbols } = item;
  const [expanded, setExpanded] = useState(false);
  const canCollapse = !searchActive && symbols.length > COLLAPSED_SYMBOL_LIMIT;
  const visible = canCollapse && !expanded ? symbols.slice(0, COLLAPSED_SYMBOL_LIMIT) : symbols;
  const inLocal = list.symbols.filter((symbol) => watchSet.has(symbol)).length;

  return (
    <section className="card aw-list-card" aria-label={list.title}>
      <header className="aw-list-head">
        <div className="aw-list-heading">
          <h3>{list.title}</h3>
          {list.description && <p className="aw-list-desc">{list.description}</p>}
        </div>
        <Badge tone={list.group === "risk" ? "warn" : "info"}>
          {list.symbols.length} symbol{list.symbols.length === 1 ? "" : "s"}
        </Badge>
      </header>

      <div className="aw-list-sub">
        <span className="muted small">
          {WATCHLIST_GROUP_LABEL[list.group] ?? "Auto"} · {list.id}
        </span>
        {searchActive && symbols.length !== list.symbols.length && (
          <span className="muted small">
            {symbols.length} of {list.symbols.length} match
          </span>
        )}
        {!searchActive && inLocal > 0 && (
          <span className="muted small">{inLocal} in your watchlist</span>
        )}
      </div>

      {symbols.length === 0 ? (
        <p className="muted small aw-empty-symbols">
          No symbols in this list from the current stored rules.
        </p>
      ) : (
        <>
          <div className="aw-symbols">
            {visible.map((symbol) => {
              const inWatchlist = watchSet.has(symbol);
              const busy = busySymbol === symbol;
              const addLabel = inWatchlist
                ? `${symbol} is already in your watchlist`
                : `Add ${symbol} to your watchlist`;
              return (
                <span
                  key={symbol}
                  className={`aw-symbol-chip${inWatchlist ? " aw-chip-added" : ""}`}
                >
                  {onOpenSymbol ? (
                    <button
                      type="button"
                      className="aw-symbol-name aw-symbol-link"
                      title={`Open ${symbol}`}
                      onClick={() => onOpenSymbol(symbol)}
                    >
                      {symbol}
                    </button>
                  ) : (
                    <span className="aw-symbol-name">{symbol}</span>
                  )}
                  <button
                    type="button"
                    className={`aw-add${inWatchlist ? " aw-add-on" : ""}`}
                    aria-label={addLabel}
                    title={addLabel}
                    disabled={inWatchlist || busySymbol !== null}
                    onClick={() => onAdd(symbol)}
                  >
                    {inWatchlist ? "✓" : busy ? "…" : "+"}
                  </button>
                </span>
              );
            })}
          </div>
          {canCollapse && (
            <button
              type="button"
              className="button button-ghost button-small aw-show-more"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? "Show fewer" : `Show all ${symbols.length} symbols`}
            </button>
          )}
        </>
      )}
    </section>
  );
}
