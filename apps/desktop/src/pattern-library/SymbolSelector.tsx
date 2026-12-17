import { formatNumber } from "../api";
import { Badge, Card, EmptyState, Notice, Spinner } from "../components/ui";
import type { Company } from "../types";
import type { PatternAnalysis } from "./types";

export function SymbolSelector({
  companies,
  companiesLoading,
  companiesError,
  reloadCompanies,
  symbol,
  onSymbolChange,
  company,
  candlesLoading,
  candlesError,
  reloadCandles,
  analysis,
  onOpenSymbol,
}: {
  companies: Company[];
  companiesLoading: boolean;
  companiesError: string | null;
  reloadCompanies: () => void;
  symbol: string;
  onSymbolChange: (symbol: string) => void;
  company: Company | null;
  candlesLoading: boolean;
  candlesError: string | null;
  reloadCandles: () => void;
  analysis: PatternAnalysis;
  onOpenSymbol?: (symbol: string) => void;
}) {
  return (
    <Card
      title="Run the detector"
      subtitle="Pick a stored company; detection runs on its end-of-day candles only."
      action={
        symbol ? (
          <button
            type="button"
            className="button button-ghost"
            onClick={reloadCandles}
            disabled={candlesLoading}
          >
            {candlesLoading ? "Loading…" : "Reload candles"}
          </button>
        ) : undefined
      }
    >
      {companiesError && companies.length === 0 ? (
        <Notice tone="error">
          {companiesError}{" "}
          <button type="button" className="linklike" onClick={reloadCompanies}>
            Try again
          </button>
        </Notice>
      ) : companiesLoading && companies.length === 0 ? (
        <Spinner label="Loading companies" />
      ) : companies.length === 0 ? (
        <EmptyState title="No companies stored">
          Import or sync the stored EOD dataset from the Data page first.
        </EmptyState>
      ) : (
        <div className="pl-selector-row">
          <label className="pl-select-field">
            <span>Company / symbol</span>
            <select
              value={symbol}
              onChange={(event) => onSymbolChange(event.target.value)}
            >
              {companies.map((item) => (
                <option key={item.id || item.symbol} value={item.symbol}>
                  {item.symbol} — {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="pl-actions">
            {onOpenSymbol && symbol ? (
              <button
                type="button"
                className="button button-ghost"
                onClick={() => onOpenSymbol(symbol)}
              >
                Open company page
              </button>
            ) : null}
          </div>
        </div>
      )}

      {symbol && companiesError && companies.length > 0 ? (
        <Notice tone="warn">{companiesError}</Notice>
      ) : null}

      {symbol ? (
        <div className="pl-symbol-summary">
          <div className="pl-symbol-title">
            <strong>{symbol}</strong>
            {company ? (
              <span className="muted small">
                {company.name}
                {company.sector ? ` · ${company.sector}` : ""}
              </span>
            ) : null}
          </div>
          {candlesError ? (
            <Notice tone="error">
              {candlesError}{" "}
              <button type="button" className="linklike" onClick={reloadCandles}>
                Try again
              </button>
            </Notice>
          ) : candlesLoading || !analysis.loaded ? (
            <p className="pl-inline-note" role="status">
              Loading stored candles for {symbol}…
            </p>
          ) : (
            <div className="pl-symbol-stats">
              <span>
                <strong>{analysis.candlesCount}</strong> candles
              </span>
              <span>
                Last close <strong>{formatNumber(analysis.latestClose)}</strong>
              </span>
              <span>
                Latest session <strong>{analysis.latestDate ?? "—"}</strong>
              </span>
              <Badge tone="info">{analysis.patterns.length} patterns</Badge>
              <Badge tone="warn">{analysis.gaps.length} gaps</Badge>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
