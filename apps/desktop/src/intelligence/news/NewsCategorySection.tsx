import { Badge } from "../../components/ui";
import {
  categoryCaveat,
  coverageLabel,
  coverageTone,
  formatDateRange,
} from "./format";
import type { NewsCategoryId, NewsCategoryInfo } from "./types";

/**
 * One card per client category, showing stored coverage, count, date range,
 * basis, sources and (when missing) the explicit unavailable reason.
 */
export function NewsCategorySection({
  categories,
  selected,
  onToggleCategory,
  busy,
}: {
  categories: NewsCategoryInfo[];
  selected: NewsCategoryId | null;
  onToggleCategory: (id: NewsCategoryId) => void;
  busy: boolean;
}) {
  return (
    <section
      className="news-cat-section"
      aria-label="News category coverage"
      aria-busy={busy}
    >
      <div className="news-section-head">
        <div>
          <h2>Category coverage</h2>
          <p className="news-muted small">
            What each of the 12 client categories is actually built from.
            Counts are stored headline/event rows; keyword categories count
            headline matches, not verified records. Unavailable categories are
            left empty with a reason.
          </p>
        </div>
        <Badge tone="neutral">{categories.length} categories</Badge>
      </div>

      <div className="news-cat-grid">
        {categories.map((category) => {
          const unavailable =
            !category.available || category.coverage === "unavailable";
          const active = selected === category.id;
          const forcedCaveat = categoryCaveat(category.id);
          const sources = Array.isArray(category.sources)
            ? category.sources.filter((source) => source.trim() !== "")
            : [];
          return (
            <article
              key={category.id}
              className={`news-cat-card ${
                active ? "news-cat-card-active" : ""
              } ${unavailable ? "news-cat-card-unavailable" : ""}`}
            >
              <header className="news-cat-head">
                <h3>{category.label}</h3>
                <div className="news-cat-badges">
                  <Badge tone={unavailable ? "neutral" : "good"}>
                    {unavailable ? "Unavailable" : "Available"}
                  </Badge>
                  <Badge tone={coverageTone(category.coverage)}>
                    {coverageLabel(category.coverage)}
                  </Badge>
                </div>
              </header>

              <dl className="news-cat-meta">
                <div>
                  <dt>Count</dt>
                  <dd>
                    {unavailable
                      ? "0 stored"
                      : category.count.toLocaleString("en-US")}
                  </dd>
                </div>
                <div>
                  <dt>Date range</dt>
                  <dd>{formatDateRange(category.dateRange)}</dd>
                </div>
              </dl>

              <p className="news-cat-basis">
                {category.basis?.trim()
                  ? category.basis
                  : "No basis note was supplied for this category."}
              </p>

              {forcedCaveat && (
                <p className="news-cat-caveat">{forcedCaveat}</p>
              )}

              <div className="news-cat-sources">
                <span className="news-cat-sources-label">Sources</span>
                {sources.length > 0 ? (
                  <ul>
                    {sources.map((source, index) => (
                      <li key={`${source}-${index}`}>{source}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="news-muted small">None listed</span>
                )}
              </div>

              {unavailable && (
                <p className="news-cat-unavailable">
                  <strong>Why nothing is shown:</strong>{" "}
                  {category.unavailableReason ??
                    "The API did not supply a reason; coverage stays unknown rather than estimated."}
                </p>
              )}

              <div className="news-cat-foot">
                {unavailable ? (
                  <span className="news-muted small">
                    No items can be queried for this category.
                  </span>
                ) : (
                  <button
                    type="button"
                    className="button button-ghost button-small"
                    aria-pressed={active}
                    onClick={() => onToggleCategory(category.id)}
                  >
                    {active ? "Showing · click to clear" : "Show items"}
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
