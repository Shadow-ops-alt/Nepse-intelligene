import type { ReactNode } from "react";
import { Card, EmptyState, Notice, Spinner } from "../components/ui";
import { Icon } from "../components/icons";

export function isNotFoundError(error: string | null): boolean {
  if (!error) return false;
  return /^\s*404\b/.test(error) || /^\s*501\b/.test(error);
}

/**
 * Full-page state when /api/intelligence has not been computed or served.
 * Never falls back to sample data.
 */
export function IntelligenceUnavailableState({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  const missing = error === null || isNotFoundError(error);
  return (
    <Card
      title="AI Intelligence (rule-based)"
      subtitle="Derived from stored EOD data — not live, not advice"
    >
      <EmptyState
        title={
          missing
            ? "Intelligence API unavailable / not computed yet"
            : "Intelligence could not be loaded"
        }
        action={
          <button type="button" className="button button-ghost" onClick={onRetry}>
            Try again
          </button>
        }
      >
        {missing ? (
          <>
            <p>
              This build does not serve <code>/api/intelligence</code> yet, or
              no snapshot has been computed from the stored end-of-day data.
            </p>
            <p>
              Nothing is shown in its place: no sample numbers, no mock
              pressure, no invented rankings.
            </p>
          </>
        ) : (
          <p className="intel-error-copy">
            The local intelligence endpoint did not return a snapshot:{" "}
            <code>{error}</code>
          </p>
        )}
        <p className="intel-muted small">
          It becomes available once the intelligence endpoint is included in
          the local data API and a snapshot has been computed from stored EOD
          candles, floorsheet and fundamentals.
        </p>
      </EmptyState>
      {error && (
        <p className="intel-error-detail">
          Endpoint response: <code>{error}</code>
        </p>
      )}
    </Card>
  );
}

export function DetailLoading({ label }: { label: string }) {
  return (
    <div className="intel-loading">
      <Spinner label={label} />
    </div>
  );
}

export function DetailLoadError({
  symbol,
  error,
  onRetry,
}: {
  symbol: string;
  error: string;
  onRetry: () => void;
}) {
  const notFound = isNotFoundError(error);
  return (
    <Notice tone="error">
      <strong>
        {notFound
          ? `No stored intelligence for ${symbol}`
          : `Could not load ${symbol}`}
      </strong>
      <p className="intel-error-copy">
        {notFound
          ? "The stock-detail request returned 404. The symbol may not be in the stored universe, or the stock-detail endpoint is not available in this build."
          : error}
      </p>
      <button type="button" className="linklike" onClick={onRetry}>
        Try again
      </button>
    </Notice>
  );
}

export function DetailPrompt({ children }: { children: ReactNode }) {
  return (
    <div className="intel-detail-prompt">
      <Icon.Search />
      <p className="intel-muted">{children}</p>
    </div>
  );
}
