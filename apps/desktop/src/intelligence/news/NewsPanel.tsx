import { useCallback, useEffect, useMemo, useState } from "react";
import { Badge, Card, Notice, Spinner, formatTimestamp } from "../../components/ui";
import { NewsCategoryChips } from "./NewsCategoryChips";
import { NewsCategorySection } from "./NewsCategorySection";
import { NewsFiltersBar } from "./NewsFiltersBar";
import { NewsBasisPanel, NewsItemList } from "./NewsItemList";
import {
  isNotFoundError,
  NEWS_NOT_FOUND_COPY,
  normalizeCategories,
  useDebouncedValue,
} from "./format";
import { useNewsFeed, type NewsFilters } from "./useNewsFeed";
import type { NewsCategoryId } from "./types";
import "./news.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

function normalizeSymbol(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

/**
 * News & Market Intelligence — stored free-source headlines, company events,
 * corporate actions and IPO rows. Nothing is fetched live, scored by a model,
 * or filled in when a category has no stored source.
 */
export function NewsPanel({ initialSymbol, onSelectStock }: IntelligencePanelProps) {
  const [query, setQuery] = useState("");
  const [symbol, setSymbol] = useState(() => normalizeSymbol(initialSymbol));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [category, setCategory] = useState<NewsCategoryId | null>(null);

  const debouncedQuery = useDebouncedValue(query, 250);
  const debouncedSymbol = useDebouncedValue(symbol, 300);

  useEffect(() => {
    const next = normalizeSymbol(initialSymbol);
    if (next) setSymbol(next);
  }, [initialSymbol]);

  const filters = useMemo<NewsFilters>(
    () => ({
      category,
      q: debouncedQuery,
      symbol: debouncedSymbol,
      from,
      to,
    }),
    [category, debouncedQuery, debouncedSymbol, from, to],
  );

  const feed = useNewsFeed(filters);
  const categories = useMemo(
    () => normalizeCategories(feed.data),
    [feed.data],
  );

  // Never leave an unavailable category active: if a returned snapshot marks
  // the chosen category unavailable, clear the filter so nothing is implied.
  useEffect(() => {
    if (!category || !feed.data) return;
    const hit = categories.find((item) => item.id === category);
    if (hit && (!hit.available || hit.coverage === "unavailable")) {
      setCategory(null);
    }
  }, [category, categories, feed.data]);

  const selectedInfo = category
    ? categories.find((item) => item.id === category) ?? null
    : null;

  const hasActiveFilters = Boolean(
    category || query.trim() !== "" || symbol.trim() !== "" || from || to,
  );

  const resetFilters = useCallback(() => {
    setCategory(null);
    setQuery("");
    setSymbol("");
    setFrom("");
    setTo("");
  }, []);

  const handleCategory = useCallback((id: NewsCategoryId | null) => {
    setCategory(id);
  }, []);

  const handleToggleCategory = useCallback((id: NewsCategoryId) => {
    setCategory((current) => (current === id ? null : id));
  }, []);

  return (
    <div className="news-panel">
      <header className="news-header">
        <div className="news-header-copy">
          <span className="news-eyebrow">News &amp; Market Intelligence</span>
          <h1 className="news-title">Stored headlines, events &amp; disclosures</h1>
          <p className="news-subtitle">
            Read-only view of stored free-source headlines, company events,
            corporate actions and IPO/FPO rows. No live news feed, no trained
            news sentiment and no live order book or depth.
          </p>
        </div>
        <div className="news-header-meta">
          {feed.data && (
            <>
              <Badge tone="info">EOD stored feed</Badge>
              <Badge tone="neutral">
                Provider {feed.data.providerId?.trim() || "unknown"}
              </Badge>
              <Badge
                tone="neutral"
                title={feed.data.generatedAt || "No generated timestamp supplied"}
              >
                Generated {formatTimestamp(feed.data.generatedAt)}
              </Badge>
            </>
          )}
        </div>
      </header>

      <div className="news-disclosure" role="note" aria-label="Important limits of this feed">
        <p>
          <strong>NRB &amp; SEBON categories are keyword mentions only.</strong>{" "}
          Matches inside stored headlines/announcements are not official NRB or
          SEBON notices, circulars, directives or regulator data.
        </p>
        <p>
          <strong>The economic calendar is unavailable.</strong> No economic
          calendar is stored in the free feed, so that category stays empty with
          a reason.
        </p>
        <p>
          <strong>No trained news sentiment.</strong> Items are stored
          headlines/events with deterministic keyword tags — not generated
          summaries or sentiment scores.
        </p>
      </div>

      <NewsFiltersBar
        query={query}
        onQueryChange={setQuery}
        symbol={symbol}
        onSymbolChange={setSymbol}
        from={from}
        onFromChange={setFrom}
        to={to}
        onToChange={setTo}
        hasActiveFilters={hasActiveFilters}
        onReset={resetFilters}
        loading={feed.loading}
      />

      {feed.rangeError && (
        <Notice tone="warn">
          <strong>Date range needs attention.</strong> {feed.rangeError}
        </Notice>
      )}

      {feed.error ? (
        <Card
          title="News & Market Intelligence"
          subtitle="Stored free-source feed — no sample items are shown"
        >
          <div className="news-error-state">
            <h3>
              {isNotFoundError(feed.error)
                ? "News API unavailable / not computed yet (404)"
                : "News could not be loaded"}
            </h3>
            {isNotFoundError(feed.error) ? (
              <>
                <p>{NEWS_NOT_FOUND_COPY}</p>
                <p className="news-muted small">
                  Endpoint response: <code>{feed.error}</code>
                </p>
              </>
            ) : (
              <p>
                The request failed with: <code>{feed.error}</code>. Nothing is
                substituted for the missing response.
              </p>
            )}
            <button
              type="button"
              className="button button-ghost"
              onClick={feed.reload}
            >
              Try again
            </button>
          </div>
        </Card>
      ) : feed.rangeError ? (
        <Card title="News filters" subtitle="Fix the date range to load stored items">
          <p className="news-muted">
            Items, counts and category coverage stay hidden while the date range
            is invalid rather than showing results from a different query.
          </p>
        </Card>
      ) : !feed.data ? (
        <Card
          title="News & Market Intelligence"
          subtitle="Loading stored headlines and events"
        >
          <Spinner label="Loading stored news and events" />
        </Card>
      ) : (
        <>
          <Card
            className="news-chips-card"
            title="Category filter"
            subtitle="All 12 client categories are listed; unavailable ones are disabled and explained."
          >
            <NewsCategoryChips
              categories={categories}
              selected={category}
              onSelect={handleCategory}
              busy={feed.loading}
            />
            {selectedInfo && (
              <p className="news-active-summary small">
                Active category: <strong>{selectedInfo.label}</strong> ·{" "}
                {selectedInfo.basis}
              </p>
            )}
          </Card>

          <NewsCategorySection
            categories={categories}
            selected={category}
            onToggleCategory={handleToggleCategory}
            busy={feed.loading}
          />

          <section className="news-items-section" aria-label="News and event items">
            <div className="news-section-head">
              <div>
                <h2>Items</h2>
                <p className="news-muted small">
                  Sorted by stored date (newest first). Keyword matches are
                  labelled as keyword matches; only structured rows are marked
                  structured. Dates without a stored basis show how they were
                  derived or stay Unknown.
                </p>
              </div>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={feed.reload}
                disabled={feed.loading}
              >
                {feed.loading ? "Refreshing…" : "Refresh"}
              </button>
            </div>
            <NewsItemList
              items={feed.items}
              total={feed.total}
              loading={feed.loading}
              loadingMore={feed.loadingMore}
              loadMoreError={feed.loadMoreError}
              onLoadMore={feed.loadMore}
              onRetryLoadMore={feed.retryLoadMore}
              onSelectStock={onSelectStock}
              onResetFilters={resetFilters}
              hasActiveFilters={hasActiveFilters}
              activeCategoryLabel={selectedInfo?.label ?? null}
            />
          </section>

          <NewsBasisPanel response={feed.data} />
        </>
      )}
    </div>
  );
}

export default NewsPanel;
