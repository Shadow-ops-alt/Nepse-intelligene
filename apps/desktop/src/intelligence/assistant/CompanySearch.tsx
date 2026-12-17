import { Icon } from "../../components/icons";
import type { UniverseEntry } from "./format";

export function CompanySearch({
  query,
  onQueryChange,
  suggestions,
  quickPicks,
  selectedSymbol,
  searchError,
  universeLoading,
  onSubmit,
  onPick,
  onClear,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  suggestions: UniverseEntry[];
  quickPicks: UniverseEntry[];
  selectedSymbol: string | null;
  searchError: string | null;
  universeLoading: boolean;
  onSubmit: () => void;
  onPick: (symbol: string) => void;
  onClear: () => void;
}) {
  const trimmed = query.trim();
  return (
    <section className="asst-lookup" aria-label="Company lookup">
      <div className="asst-lookup-head">
        <div>
          <h2>Company lookup</h2>
          <p className="asst-muted small">
            Search active equities from <code>/api/companies</code> and the
            Decision Board rows. Pick a company to load its decision,
            fundamental and stock-detail report below.
          </p>
        </div>
        {selectedSymbol && (
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={onClear}
          >
            Clear selected
          </button>
        )}
      </div>

      <form
        className="asst-search-form"
        onSubmit={(event) => {
          event.preventDefault();
          onSubmit();
        }}
        role="search"
      >
        <label className="asst-search-field">
          <span className="sr-only">Search company by symbol or name</span>
          <Icon.Search aria-hidden="true" />
          <input
            type="search"
            value={query}
            placeholder="Search symbol or company name (e.g. NABIL)…"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search company by symbol or name"
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </label>
        <button type="submit" className="button button-ghost">
          Open report
        </button>
      </form>

      {searchError && (
        <p className="asst-search-error" role="alert">
          {searchError}
        </p>
      )}

      {trimmed !== "" && (
        <div className="asst-suggestion-block">
          {suggestions.length > 0 ? (
            <ul className="asst-suggestions" aria-label="Matching companies">
              {suggestions.map((entry) => (
                <li key={entry.symbol}>
                  <button
                    type="button"
                    className="asst-suggestion"
                    onClick={() => onPick(entry.symbol)}
                  >
                    <strong>{entry.symbol}</strong>
                    <span className="asst-suggestion-name">{entry.name}</span>
                    <span className="asst-suggestion-sector">
                      {entry.sector}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="asst-muted small asst-suggestion-empty">
              {universeLoading
                ? "Loading the stored company list…"
                : "No stored company matches this text yet. Press Enter to try it as a ticker, or refine the search."}
            </p>
          )}
        </div>
      )}

      {quickPicks.length > 0 && (
        <div className="asst-quickpicks">
          <span className="asst-quickpicks-label">
            {selectedSymbol ? "Switch company" : "Quick picks"}
          </span>
          <div className="asst-quickpick-row">
            {quickPicks.map((entry) => (
              <button
                key={entry.symbol}
                type="button"
                className={`asst-quickpick ${
                  entry.symbol === selectedSymbol ? "asst-quickpick-active" : ""
                }`}
                title={`${entry.name} · ${entry.sector}`}
                onClick={() => onPick(entry.symbol)}
              >
                {entry.symbol}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
