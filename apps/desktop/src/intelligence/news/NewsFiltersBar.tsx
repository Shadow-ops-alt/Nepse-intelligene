import { useId } from "react";
import { Icon } from "../../components/icons";

export function NewsFiltersBar({
  query,
  onQueryChange,
  symbol,
  onSymbolChange,
  from,
  onFromChange,
  to,
  onToChange,
  hasActiveFilters,
  onReset,
  loading,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  symbol: string;
  onSymbolChange: (value: string) => void;
  from: string;
  onFromChange: (value: string) => void;
  to: string;
  onToChange: (value: string) => void;
  hasActiveFilters: boolean;
  onReset: () => void;
  loading: boolean;
}) {
  const id = useId();
  return (
    <div className="news-filters" role="search" aria-label="Search stored news and events">
      <div className="news-field news-field-search">
        <label className="news-field-label" htmlFor={`${id}-q`}>
          Search headlines &amp; events
        </label>
        <div className="news-input-wrap">
          <Icon.Search aria-hidden="true" />
          <input
            id={`${id}-q`}
            type="search"
            value={query}
            placeholder="Headline, company, symbol, keyword…"
            autoComplete="off"
            onChange={(event) => onQueryChange(event.target.value)}
          />
        </div>
      </div>

      <div className="news-field news-field-symbol">
        <label className="news-field-label" htmlFor={`${id}-symbol`}>
          Symbol
        </label>
        <input
          id={`${id}-symbol`}
          type="text"
          inputMode="text"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={24}
          value={symbol}
          placeholder="e.g. NABIL"
          onChange={(event) => onSymbolChange(event.target.value)}
        />
      </div>

      <div className="news-field news-field-date">
        <label className="news-field-label" htmlFor={`${id}-from`}>
          From date
        </label>
        <input
          id={`${id}-from`}
          type="date"
          value={from}
          onChange={(event) => onFromChange(event.target.value)}
        />
      </div>

      <div className="news-field news-field-date">
        <label className="news-field-label" htmlFor={`${id}-to`}>
          To date
        </label>
        <input
          id={`${id}-to`}
          type="date"
          value={to}
          onChange={(event) => onToChange(event.target.value)}
        />
      </div>

      {hasActiveFilters && (
        <button
          type="button"
          className="button button-ghost button-small news-reset"
          onClick={onReset}
          disabled={loading}
        >
          Reset filters
        </button>
      )}
    </div>
  );
}
