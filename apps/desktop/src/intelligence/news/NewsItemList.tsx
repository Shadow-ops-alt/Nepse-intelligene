import { EmptyState, Notice, Spinner } from "../../components/ui";
import { itemCaveats, safeExternalUrl } from "./format";
import type { NewsIntelligenceItem } from "./types";
import { NEWS_CATEGORY_LABELS } from "./types";

function categoryLabelOf(item: NewsIntelligenceItem): string {
  if (item.categoryLabel?.trim()) return item.categoryLabel;
  return NEWS_CATEGORY_LABELS[item.category] ?? item.category;
}

function NewsItemCard({
  item,
  onSelectStock,
}: {
  item: NewsIntelligenceItem;
  onSelectStock: (symbol: string) => void;
}) {
  const url = safeExternalUrl(item.url);
  const caveats = itemCaveats(item);
  const symbols = Array.isArray(item.symbols)
    ? item.symbols.filter((symbol) => symbol.trim() !== "")
    : [];
  const dateBasis = item.dateBasis?.trim() || "No date basis supplied";
  return (
    <article className="news-item" aria-labelledby={`news-title-${item.id}`}>
      <header className="news-item-meta">
        <span className="news-item-category">{categoryLabelOf(item)}</span>
        <span
          className={`news-basis-badge news-basis-${item.basis}`}
          title={
            item.basis === "structured"
              ? "Built from structured stored rows (events, corporate actions or IPO rows)."
              : "Matched by deterministic keyword rules in stored headlines/announcements — not a structured record."
          }
        >
          {item.basis === "structured"
            ? "Structured record"
            : "Keyword match"}
        </span>
        <span
          className={`news-item-date ${
            item.date ? "" : "news-item-date-unknown"
          }`}
        >
          {item.date ? (
            <time dateTime={item.date}>{item.date}</time>
          ) : (
            <span>Date unknown</span>
          )}
          <span className="news-date-basis" title="How the date was established">
            {dateBasis}
          </span>
        </span>
        {item.sector && (
          <span className="news-item-sector">Sector: {item.sector}</span>
        )}
      </header>

      <h3 className="news-item-title" id={`news-title-${item.id}`}>
        {url ? (
          <a href={url} target="_blank" rel="noopener noreferrer">
            {item.title}
            <span className="news-external" aria-hidden="true">
              ↗
            </span>
          </a>
        ) : (
          item.title
        )}
      </h3>

      <div className="news-item-symbols">
        <span className="news-item-symbols-label">Symbols</span>
        {symbols.length > 0 ? (
          <span className="news-symbol-list">
            {symbols.map((symbol) => (
              <button
                key={symbol}
                type="button"
                className="news-symbol-btn"
                title={`Open stock detail for ${symbol}`}
                onClick={() => onSelectStock(symbol)}
              >
                {symbol}
              </button>
            ))}
          </span>
        ) : (
          <span className="news-muted small">No stored symbol tag</span>
        )}
      </div>

      {item.detail && <p className="news-item-detail">{item.detail}</p>}

      {caveats.length > 0 && (
        <div className="news-item-caveats">
          {caveats.map((caveat, index) => (
            <p key={index}>
              <strong>Caveat:</strong> {caveat}
            </p>
          ))}
        </div>
      )}

      <footer className="news-item-foot">
        <span className="news-item-source">
          <span className="news-muted">Source:</span>{" "}
          {item.source?.trim() || "Unknown source"}
        </span>
        {url ? (
          <a
            className="news-item-link"
            href={url}
            target="_blank"
            rel="noopener noreferrer"
          >
            Open source ↗
          </a>
        ) : item.url ? (
          <span className="news-item-url" title="Stored URL is not an http(s) link and is shown as text only">
            {item.url}
          </span>
        ) : (
          <span className="news-muted small">No URL stored</span>
        )}
      </footer>
    </article>
  );
}

export function NewsItemList({
  items,
  total,
  loading,
  loadingMore,
  loadMoreError,
  onLoadMore,
  onRetryLoadMore,
  onSelectStock,
  onResetFilters,
  hasActiveFilters,
  activeCategoryLabel,
}: {
  items: NewsIntelligenceItem[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  loadMoreError: string | null;
  onLoadMore: () => void;
  onRetryLoadMore: () => void;
  onSelectStock: (symbol: string) => void;
  onResetFilters: () => void;
  hasActiveFilters: boolean;
  activeCategoryLabel: string | null;
}) {
  if (loading && items.length === 0) {
    return (
      <section className="news-list-section" aria-busy="true">
        <Spinner label="Loading stored news and events" />
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="news-list-section">
        <EmptyState
          title="No stored items match these filters"
          action={
            hasActiveFilters ? (
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={onResetFilters}
              >
                Clear all filters
              </button>
            ) : undefined
          }
        >
          <p>
            {activeCategoryLabel
              ? `The ${activeCategoryLabel} category returned no items for this query.`
              : "The news feed returned no items for this query."}
          </p>
          <p>
            Nothing is fabricated to fill the gap. Try a broader date range,
            clear the symbol filter, or pick a different category.
          </p>
        </EmptyState>
      </section>
    );
  }

  const shown = items.length;
  const safeTotal = Math.max(total, shown);
  const remaining = Math.max(0, safeTotal - shown);

  return (
    <section className="news-list-section" aria-label="Stored news and events">
      <div className="news-pagination" aria-live="polite">
        <span className="news-count-line">
          Showing <strong>{shown.toLocaleString("en-US")}</strong> of{" "}
          <strong>{safeTotal.toLocaleString("en-US")}</strong> matching stored
          items
          {activeCategoryLabel ? ` · ${activeCategoryLabel}` : ""}
        </span>
        {loading && (
          <span className="news-updating small" role="status">
            Updating results…
          </span>
        )}
      </div>

      <div className="news-item-list">
        {items.map((item) => (
          <NewsItemCard
            key={item.id}
            item={item}
            onSelectStock={onSelectStock}
          />
        ))}
      </div>

      {loadMoreError && (
        <Notice tone="error">
          <strong>Could not load the next page:</strong> {loadMoreError}{" "}
          <button
            type="button"
            className="linklike"
            onClick={onRetryLoadMore}
          >
            Try again
          </button>
        </Notice>
      )}

      <div className="news-list-foot">
        <span className="news-muted small">
          Pages are requested from the API with limit 50; rows are never
          sampled in the browser. Larger categories are narrowed by search,
          symbol or date filters.
        </span>
        {remaining > 0 && (
          <button
            type="button"
            className="button button-ghost"
            onClick={onLoadMore}
            disabled={loadingMore || loading}
          >
            {loadingMore
              ? "Loading more…"
              : `Load more (${remaining.toLocaleString("en-US")} remaining)`}
          </button>
        )}
      </div>
    </section>
  );
}

/** Basis strip for the news snapshot; kept local so shared files stay untouched. */
export function NewsBasisPanel({
  response,
}: {
  response: {
    basis: {
      news: string;
      events: string;
      corporateActions: string;
      ipos: string;
      note: string;
    };
    unavailable: Array<{ feature: string; reason: string }>;
  };
}) {
  const entries: Array<{ label: string; value: string }> = [
    { label: "Headlines", value: response.basis.news },
    { label: "Company events", value: response.basis.events },
    { label: "Corporate actions", value: response.basis.corporateActions },
    { label: "IPO / FPO rows", value: response.basis.ipos },
  ];
  return (
    <details className="news-basis">
      <summary>
        <span>Basis, sources &amp; unavailable inputs</span>
        <span className="news-basis-count">
          {response.unavailable.length} limits
        </span>
      </summary>
      <div className="news-basis-body">
        <p className="news-basis-note">{response.basis.note}</p>
        <dl className="news-basis-grid">
          {entries.map((entry) => (
            <div key={entry.label}>
              <dt>{entry.label}</dt>
              <dd>{entry.value?.trim() ? entry.value : "Not described"}</dd>
            </div>
          ))}
        </dl>
        {response.unavailable.length > 0 && (
          <ul className="news-unavailable-list">
            {response.unavailable.map((item, index) => (
              <li key={`${item.feature}-${index}`}>
                <strong>{item.feature}</strong>
                <span>{item.reason}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}
