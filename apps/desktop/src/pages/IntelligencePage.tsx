import { useCallback, useState, type ReactNode } from "react";
import {
  Badge,
  Card,
  Notice,
  Spinner,
  Tabs,
  formatTimestamp,
} from "../components/ui";
import type { Company } from "../types";
import type { IntelligenceTabId } from "../intelligence/types";
import {
  intelligenceHash,
  isIntelligenceTabId,
} from "../intelligence/routes";
import { useIntelligenceOverview } from "../intelligence/hooks";
import { IntelligenceUnavailableState } from "../intelligence/StateViews";
import { OverviewTab } from "../intelligence/OverviewTab";
import { TopStocksTab } from "../intelligence/TopStocksTab";
import { StockDetailTab } from "../intelligence/StockDetailTab";
import { WatchlistsTab } from "../intelligence/WatchlistsTab";
import { RiskTab } from "../intelligence/RiskTab";
import { LearningTab } from "../intelligence/LearningTab";
import { FundamentalEnginePanel } from "../intelligence/fundamental/FundamentalEnginePanel";
import { DecisionBoardPanel } from "../intelligence/decision/DecisionBoardPanel";
import { ReversalsPanel } from "../intelligence/decision/ReversalsPanel";
import { SwingPanel } from "../intelligence/decision/SwingPanel";
import { NewsPanel } from "../intelligence/news/NewsPanel";
import { AssistantPanel } from "../intelligence/assistant/AssistantPanel";
import "../intelligence.css";

export function IntelligencePage({
  initialTab = "overview",
  initialSymbol,
  onOpenSymbol,
  onNavigate,
  companies = [],
}: {
  initialTab?: IntelligenceTabId;
  initialSymbol?: string;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
  companies?: Company[];
}) {
  const state = useIntelligenceOverview();
  const data = state.data;

  const [tab, setTab] = useState<IntelligenceTabId>(() =>
    isIntelligenceTabId(initialTab) ? initialTab : "overview",
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string>(() =>
    (initialSymbol ?? "").trim().toUpperCase(),
  );

  // If no symbol was supplied, default to the top-ranked stock without an
  // extra state write: the route keeps working while data loads.
  const firstRanked = data?.topStocks[0]?.symbol?.trim().toUpperCase() ?? "";
  const activeSymbol = selectedSymbol || firstRanked;

  const syncHash = useCallback((hash: string) => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== hash) {
      window.history.replaceState(null, "", hash);
    }
  }, []);

  const changeTab = useCallback(
    (next: IntelligenceTabId) => {
      setTab(next);
      const symbolForHash =
        next === "stock" ||
        next === "risk" ||
        next === "fundamental" ||
        next === "decision" ||
        next === "reversals" ||
        next === "swing" ||
        next === "assistant"
          ? selectedSymbol || firstRanked || null
          : null;
      syncHash(intelligenceHash(next, symbolForHash));
    },
    [selectedSymbol, firstRanked, syncHash],
  );

  const openStockDetail = useCallback(
    (raw: string) => {
      const next = raw.trim().toUpperCase();
      if (!next) return;
      setSelectedSymbol(next);
      setTab("stock");
      syncHash(intelligenceHash("stock", next));
    },
    [syncHash],
  );

  const syncSelectedSymbol = useCallback((raw: string) => {
    const next = raw.trim().toUpperCase();
    if (next) setSelectedSymbol(next);
  }, []);

  const selectRiskSymbol = useCallback(
    (raw: string) => {
      const next = raw.trim().toUpperCase();
      if (!next) return;
      setSelectedSymbol(next);
      syncHash(intelligenceHash("risk", next));
    },
    [syncHash],
  );

  if (!data) {
    if (state.error) {
      return (
        <div className="intel-page">
          <IntelligenceUnavailableState
            error={state.error}
            onRetry={state.reload}
          />
        </div>
      );
    }
    return (
      <div className="intel-page">
        <Card
          title="AI Intelligence (rule-based)"
          subtitle="Derived from stored EOD data — not live, not advice"
        >
          <Spinner label="Loading the intelligence snapshot" />
        </Card>
      </div>
    );
  }

  const tabItems: Array<{
    value: IntelligenceTabId;
    label: string;
    count?: number;
  }> = [
    { value: "overview", label: "Overview" },
    { value: "top", label: "Top Stocks", count: data.topStocks.length },
    { value: "stock", label: "Stock Detail" },
    { value: "watchlists", label: "Watchlists", count: data.watchlists.length },
    { value: "risk", label: "Risk" },
    {
      value: "learning",
      label: "Learning",
      count: data.learning.strategies.length,
    },
    { value: "fundamental", label: "Fundamental" },
    { value: "decision", label: "Decision Board" },
    { value: "reversals", label: "Reversals" },
    { value: "swing", label: "Swing" },
    { value: "news", label: "News" },
    { value: "assistant", label: "Assistant" },
  ];

  let body: ReactNode;
  if (tab === "overview") {
    body = <OverviewTab data={data} onSelectStock={openStockDetail} />;
  } else if (tab === "top") {
    body = (
      <TopStocksTab
        stocks={data.topStocks}
        onSelectStock={openStockDetail}
        onOpenSymbol={onOpenSymbol}
      />
    );
  } else if (tab === "stock") {
    body = (
      <StockDetailTab
        symbol={activeSymbol}
        companies={companies}
        topStocks={data.topStocks}
        onSelectSymbol={openStockDetail}
        onOpenSymbol={onOpenSymbol}
      />
    );
  } else if (tab === "watchlists") {
    body = (
      <WatchlistsTab
        watchlists={data.watchlists}
        onSelectStock={openStockDetail}
        onOpenSymbol={onOpenSymbol}
      />
    );
  } else if (tab === "risk") {
    body = (
      <RiskTab
        stocks={data.topStocks}
        selectedSymbol={activeSymbol}
        onSelectRiskSymbol={selectRiskSymbol}
        onOpenDetail={openStockDetail}
        onOpenSymbol={onOpenSymbol}
      />
    );
  } else if (tab === "learning") {
    body = <LearningTab learning={data.learning} />;
  } else if (tab === "fundamental") {
    body = (
      <FundamentalEnginePanel
        initialSymbol={selectedSymbol || null}
        onSelectStock={syncSelectedSymbol}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  } else if (tab === "decision") {
    body = (
      <DecisionBoardPanel
        initialSymbol={selectedSymbol || null}
        onSelectStock={openStockDetail}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  } else if (tab === "reversals") {
    body = (
      <ReversalsPanel
        initialSymbol={activeSymbol}
        onSelectStock={syncSelectedSymbol}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  } else if (tab === "swing") {
    body = (
      <SwingPanel
        initialSymbol={activeSymbol}
        onSelectStock={syncSelectedSymbol}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  } else if (tab === "news") {
    body = (
      <NewsPanel
        initialSymbol={selectedSymbol || null}
        onSelectStock={openStockDetail}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  } else {
    body = (
      <AssistantPanel
        initialSymbol={activeSymbol}
        onSelectStock={openStockDetail}
        onOpenSymbol={onOpenSymbol}
        onNavigate={onNavigate}
      />
    );
  }

  return (
    <div className="intel-page">
      <header className="intel-masthead">
        <div className="intel-masthead-copy">
          <span className="intel-eyebrow">AI Intelligence (rule-based)</span>
          <p className="intel-masthead-line">
            Deterministic rules over stored EOD candles, floorsheet and
            fundamentals — derived proxies, not predictions and not advice.
          </p>
        </div>
        <div className="intel-masthead-meta">
          <Badge tone="info">EOD {data.latestSession ?? "—"}</Badge>
          <Badge tone="neutral" title={data.generatedAt}>
            Generated {formatTimestamp(data.generatedAt)}
          </Badge>
          <Badge tone="neutral">Provider {data.providerId}</Badge>
        </div>
      </header>

      {state.error && (
        <Notice tone="error">
          Refresh failed: {state.error}{" "}
          <button type="button" className="linklike" onClick={state.reload}>
            Try again
          </button>
        </Notice>
      )}

      <Tabs
        value={tab}
        onChange={changeTab}
        items={tabItems}
        label="AI Intelligence sections"
      />

      {body}
    </div>
  );
}
