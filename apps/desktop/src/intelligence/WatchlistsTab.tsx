import { useState } from "react";
import { Badge, Card, EmptyState, Notice } from "../components/ui";
import type { IntelligenceWatchlist } from "./types";

export function WatchlistsTab({
  watchlists,
  onSelectStock,
  onOpenSymbol,
}: {
  watchlists: IntelligenceWatchlist[];
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  return (
    <div className="intel-tab">
      <Notice tone="info">
        Watchlists are auto-generated from stored rules over the latest EOD
        snapshot. They are not personalised advice and not a buy/sell
        instruction.
      </Notice>

      {watchlists.length === 0 ? (
        <Card title="Watchlists" subtitle="Rule-generated symbol groups">
          <EmptyState title="No watchlists were returned">
            <p>
              The intelligence snapshot has no rule-generated watchlists yet.
              Nothing is filled in to replace missing data.
            </p>
          </EmptyState>
        </Card>
      ) : (
        <div className="intel-wl-grid">
          {watchlists.map((watchlist) => (
            <WatchlistCard
              key={watchlist.id}
              watchlist={watchlist}
              onSelectStock={onSelectStock}
              onOpenSymbol={onOpenSymbol}
            />
          ))}
        </div>
      )}

      <p className="intel-card-note">
        Lists come from the stored rules and refresh with the EOD snapshot.
        Click a symbol for Stock Detail, or “Open chart” to open the company
        chart.
      </p>
    </div>
  );
}


/** Collapsed by default so a 196-name list does not swallow the page. */
function WatchlistCard({
  watchlist,
  onSelectStock,
  onOpenSymbol,
}: {
  watchlist: IntelligenceWatchlist;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const cap = 12;
  const shown = expanded
    ? watchlist.symbols
    : watchlist.symbols.slice(0, cap);
  const hidden = watchlist.symbols.length - shown.length;
  return (
    <Card
      title={watchlist.title}
      subtitle={watchlist.description}
      action={
        <Badge tone="neutral">
          {watchlist.symbols.length} symbol
          {watchlist.symbols.length === 1 ? "" : "s"}
        </Badge>
      }
    >
      {watchlist.symbols.length === 0 ? (
        <p className="intel-muted small intel-wl-empty">
          No symbols currently qualify for this list.
        </p>
      ) : (
        <>
          <div className="intel-wl-chips">
            {shown.map((symbol, index) => (
              <span className="intel-wl-chip" key={`${symbol}-${index}`}>
                <button
                  type="button"
                  className="intel-wl-symbol"
                  title={`Open stock detail for ${symbol}`}
                  onClick={() => onSelectStock(symbol)}
                >
                  {symbol}
                </button>
                <button
                  type="button"
                  className="intel-wl-open"
                  title={`Open chart for ${symbol}`}
                  aria-label={`Open chart for ${symbol}`}
                  onClick={() => onOpenSymbol(symbol)}
                >
                  Open chart
                </button>
              </span>
            ))}
          </div>
          {watchlist.symbols.length > cap && (
            <button
              type="button"
              className="intel-wl-more linklike"
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded
                ? "Show fewer"
                : `Show all ${watchlist.symbols.length} symbols${hidden > 0 ? ` (+${hidden})` : ""}`}
            </button>
          )}
        </>
      )}
    </Card>
  );
}
