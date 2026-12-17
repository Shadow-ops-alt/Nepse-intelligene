import type { NewsCategoryId, NewsCategoryInfo } from "./types";

/**
 * All 12 client categories are always listed. Unavailable categories remain
 * visible but disabled, with their reason printed below the row (not only in
 * a hover tooltip, so it is readable on touch screens).
 */
export function NewsCategoryChips({
  categories,
  selected,
  onSelect,
  busy,
}: {
  categories: NewsCategoryInfo[];
  selected: NewsCategoryId | null;
  onSelect: (id: NewsCategoryId | null) => void;
  busy: boolean;
}) {
  const unavailable = categories.filter(
    (category) => !category.available || category.coverage === "unavailable",
  );

  return (
    <div className="news-chip-block" aria-busy={busy}>
      <div className="news-chip-row" role="group" aria-label="Filter by news category">
        <button
          type="button"
          className={`news-chip ${selected === null ? "news-chip-active" : ""}`}
          aria-pressed={selected === null}
          onClick={() => onSelect(null)}
        >
          All categories
        </button>
        {categories.map((category) => {
          const disabled =
            !category.available || category.coverage === "unavailable";
          const reason =
            category.unavailableReason ??
            "No stored source is available for this category.";
          if (disabled) {
            return (
              <button
                key={category.id}
                type="button"
                className="news-chip news-chip-unavailable"
                disabled
                aria-disabled="true"
                title={`${category.label} unavailable — ${reason}`}
              >
                <span>{category.label}</span>
                <span className="news-chip-tag">Unavailable</span>
              </button>
            );
          }
          const active = selected === category.id;
          return (
            <button
              key={category.id}
              type="button"
              className={`news-chip ${active ? "news-chip-active" : ""}`}
              aria-pressed={active}
              title={`${category.basis} (${category.coverage})`}
              onClick={() => onSelect(active ? null : category.id)}
            >
              <span>{category.label}</span>
              <span className="news-chip-count">{category.count}</span>
            </button>
          );
        })}
      </div>

      {unavailable.length > 0 && (
        <div className="news-chip-reasons">
          <strong>Unavailable categories:</strong>
          <ul>
            {unavailable.map((category) => (
              <li key={category.id}>
                <span className="news-chip-reason-name">{category.label}</span>
                {" — "}
                {category.unavailableReason ??
                  "No stored source is available for this category."}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
