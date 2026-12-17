import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Spinner,
  Tabs,
  formatTimestamp,
} from "../../components/ui";
import { FundamentalCompaniesTab } from "./CompaniesTab";
import { FundamentalDetailTab } from "./DetailTab";
import { describeLoadFailure, normalizeSymbol } from "./format";
import { useFundamentalDetail, useFundamentalOverview } from "./hooks";
import { FundamentalListsTab } from "./ListsTab";
import { FundamentalOverviewTab } from "./OverviewTab";
import type { FundamentalCompany } from "./types";
import "./fundamental.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

type FundamentalTabId =
  | "overview"
  | "companies"
  | "finder"
  | "rankings"
  | "detail";

const FUNDAMENTALS_ENDPOINT = "/api/intelligence/fundamentals";

function firstActiveCompany(
  companies: FundamentalCompany[] | null | undefined,
): string {
  if (!companies || companies.length === 0) return "";
  const scored = companies.find(
    (company) =>
      company.fundamentalScore !== null &&
      Number.isFinite(company.fundamentalScore),
  );
  return scored?.symbol ?? companies[0]?.symbol ?? "";
}

function OverviewUnavailable({
  error,
  loading,
  onRetry,
  onNavigate,
}: {
  error: string | null;
  loading: boolean;
  onRetry: () => void;
  onNavigate?: (path: string) => void;
}) {
  const kind = describeLoadFailure(error);
  const title =
    kind === "missing"
      ? "Fundamental Engine API unavailable / not computed yet"
      : kind === "network"
        ? "Fundamental Engine API not reachable"
        : "Fundamental Engine could not be loaded";
  return (
    <Card
      title="Fundamental Engine"
      subtitle="Rule-based fundamental read from stored EOD data — not live, not advice"
    >
      <EmptyState
        title={title}
        action={
          <div className="fund-action-row">
            <button
              type="button"
              className="button button-ghost"
              onClick={onRetry}
              disabled={loading}
            >
              {loading ? "Retrying…" : "Try again"}
            </button>
            {onNavigate && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() => onNavigate("/fundamentals")}
              >
                Open ratios desk
              </button>
            )}
          </div>
        }
      >
        {kind === "missing" ? (
          <>
            <p>
              This build does not serve{" "}
              <code>GET {FUNDAMENTALS_ENDPOINT}</code> yet, or no fundamental
              snapshot has been computed from the stored EOD data.
            </p>
            <p>
              Nothing is shown in its place: no sample scores, no invented
              ratings, no placeholder company rows, lists or rankings.
            </p>
          </>
        ) : kind === "network" ? (
          <>
            <p>
              The local API did not answer{" "}
              <code>GET {FUNDAMENTALS_ENDPOINT}</code>: <code>{error}</code>
            </p>
            <p>
              No sample scores, ratings or lists are substituted. Start the
              local API and retry.
            </p>
          </>
        ) : (
          <p className="fund-error-copy">
            The fundamental snapshot request failed:{" "}
            <code>{error ?? "unknown error"}</code>. Nothing is substituted for
            the missing snapshot.
          </p>
        )}
        <p className="fund-small fund-muted">
          The panel becomes available once the API serves this endpoint and
          computes it from stored ratios, latest-quarter statements, shallow
          history and corporate actions. Missing inputs always stay null,
          Unknown or unavailable with a reason.
        </p>
      </EmptyState>
      {error && (
        <p className="fund-error-detail">
          Endpoint response: <code>{error}</code>
        </p>
      )}
    </Card>
  );
}

/**
 * AI PRO 2 — Fundamental Engine panel.
 *
 * Self-contained: calls GET /api/intelligence/fundamentals and
 * GET /api/intelligence/fundamental?symbol=…, and never fabricates data when
 * an endpoint is absent (404) or unreachable. All rules/labels shown here are
 * derived from stored free-source EOD data; nothing is live, a forecast or
 * advice.
 */
export function FundamentalEnginePanel({
  initialSymbol,
  onSelectStock,
  onOpenSymbol,
  onNavigate,
}: IntelligencePanelProps) {
  const overview = useFundamentalOverview();
  const data = overview.data;

  const startSymbol = normalizeSymbol(initialSymbol);
  const [selectedSymbol, setSelectedSymbol] = useState(startSymbol);
  const [tab, setTab] = useState<FundamentalTabId>(() =>
    startSymbol ? "detail" : "overview",
  );
  const lastInitialRef = useRef(startSymbol);
  const rootRef = useRef<HTMLDivElement | null>(null);

  // Follow a changed route-provided initial symbol. Local selection is never
  // cleared by an empty prop; it only reacts to a new non-empty symbol.
  useEffect(() => {
    const next = normalizeSymbol(initialSymbol);
    if (next && next !== lastInitialRef.current) {
      lastInitialRef.current = next;
      setSelectedSymbol(next);
      setTab("detail");
    } else if (next !== lastInitialRef.current) {
      lastInitialRef.current = next;
    }
  }, [initialSymbol]);

  const scrollToTop = useCallback(() => {
    const element = rootRef.current;
    if (element && typeof element.scrollIntoView === "function") {
      element.scrollIntoView({ block: "start" });
    }
  }, []);

  const selectSymbol = useCallback(
    (raw: string) => {
      const next = normalizeSymbol(raw);
      if (!next) return;
      setSelectedSymbol(next);
      setTab("detail");
      onSelectStock(next);
      scrollToTop();
    },
    [onSelectStock, scrollToTop],
  );

  const openSymbol = useCallback(
    (raw: string) => {
      const next = normalizeSymbol(raw);
      if (!next) return;
      onOpenSymbol(next);
    },
    [onOpenSymbol],
  );

  const changeTab = useCallback(
    (next: FundamentalTabId) => {
      setTab(next);
      scrollToTop();
    },
    [scrollToTop],
  );

  const companies = useMemo<FundamentalCompany[]>(
    () => data?.companies ?? [],
    [data],
  );
  const fallbackSymbol = useMemo(
    () => firstActiveCompany(data?.companies),
    [data],
  );
  const activeSymbol = selectedSymbol || fallbackSymbol;
  const detailSymbol = tab === "detail" ? activeSymbol : null;
  const detailQuery = useFundamentalDetail(detailSymbol);

  const tabItems: Array<{
    value: FundamentalTabId;
    label: string;
    count?: number;
  }> = [
    { value: "overview", label: "Overview" },
    { value: "companies", label: "Companies", count: companies.length },
    {
      value: "finder",
      label: "Finder Lists",
      count: data?.finderLists?.length ?? 0,
    },
    {
      value: "rankings",
      label: "Rankings",
      count: data?.rankings?.length ?? 0,
    },
    { value: "detail", label: "Company Detail" },
  ];

  return (
    <div className="fund-engine" ref={rootRef}>
      <header className="fund-masthead">
        <div className="fund-masthead-copy">
          <span className="fund-eyebrow">AI PRO 2 · Fundamental Engine</span>
          <h2 className="fund-masthead-title">Fundamental Engine</h2>
          <p className="fund-masthead-line">
            A 15-module fundamental read over stored EOD ratios,
            latest-quarter statements, shallow history and corporate actions.
            Rule-based and derived — not live, not a forecast, not advice.
          </p>
        </div>
        <div className="fund-masthead-meta">
          <Badge tone="info">Stored EOD</Badge>
          <Badge tone="neutral">Rule-based</Badge>
          <Badge tone="neutral">Not advice</Badge>
          {data && (
            <>
              <Badge
                tone="neutral"
                title={`Provider namespace: ${data.providerId || "unknown"}`}
              >
                Provider {data.providerId || "—"}
              </Badge>
              <Badge tone="neutral" title={data.generatedAt || undefined}>
                Generated {formatTimestamp(data.generatedAt)}
              </Badge>
            </>
          )}
        </div>
      </header>

      {!data ? (
        overview.error ? (
          <OverviewUnavailable
            error={overview.error}
            loading={overview.loading}
            onRetry={overview.reload}
            onNavigate={onNavigate}
          />
        ) : (
          <Card
            title="Loading the Fundamental Engine snapshot"
            subtitle="Stored EOD fundamentals — nothing is mocked or sampled"
          >
            <Spinner label="Loading the fundamental snapshot" />
          </Card>
        )
      ) : (
        <>
          {overview.error && (
            <Notice tone="error">
              Refresh failed: {overview.error}{" "}
              <button
                type="button"
                className="linklike"
                onClick={overview.reload}
              >
                Try again
              </button>
            </Notice>
          )}

          <Tabs
            value={tab}
            onChange={changeTab}
            items={tabItems}
            label="Fundamental Engine sections"
          />

          {tab === "overview" && (
            <FundamentalOverviewTab data={data} onNavigate={onNavigate} />
          )}
          {tab === "companies" && (
            <FundamentalCompaniesTab
              companies={companies}
              onSelectSymbol={selectSymbol}
              onOpenSymbol={openSymbol}
            />
          )}
          {tab === "finder" && (
            <FundamentalListsTab
              kind="finder"
              systems={data.finderLists ?? []}
              onSelectSymbol={selectSymbol}
              onOpenSymbol={openSymbol}
            />
          )}
          {tab === "rankings" && (
            <FundamentalListsTab
              kind="ranking"
              systems={data.rankings ?? []}
              onSelectSymbol={selectSymbol}
              onOpenSymbol={openSymbol}
            />
          )}
          {tab === "detail" && (
            <FundamentalDetailTab
              companies={companies}
              activeSymbol={activeSymbol}
              detail={detailQuery.data}
              error={detailQuery.error}
              onSelectSymbol={selectSymbol}
              onOpenSymbol={openSymbol}
              onReload={detailQuery.reload}
              onNavigate={onNavigate}
            />
          )}
        </>
      )}
    </div>
  );
}

export default FundamentalEnginePanel;
