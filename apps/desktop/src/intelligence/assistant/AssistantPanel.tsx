import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge, Card } from "../../components/ui";
import { useApi } from "../../hooks";
import type { CompaniesResponse } from "../../types";
import type {
  IntelligenceAlertItem,
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
} from "../types";
import type {
  BoardRow,
  DecisionBoardResponse,
  DecisionDetailResponse,
  FundamentalCompany,
  FundamentalDetailResponse,
  FundamentalOverviewResponse,
} from "./types";
import {
  ASSISTANT_CAVEAT,
  ASSISTANT_QUESTIONS,
  buildAnswer,
  type AnswerContext,
  type AnswerRetryKey,
  type QuestionId,
} from "./answers";
import { AnswerPanel } from "./AnswerPanel";
import { CompanyReport } from "./CompanyReport";
import { CompanySearch } from "./CompanySearch";
import {
  buildUniverse,
  isNotFoundError,
  normalizeSymbol,
  searchUniverse,
  type UniverseEntry,
} from "./format";
import { useSymbolResource } from "./useSymbolResource";
import "./assistant.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

interface SourceStatus {
  label: string;
  endpoint: string;
  data: unknown;
  loading: boolean;
  error: string | null;
}

function statusOf(source: SourceStatus): {
  tone: "good" | "warn" | "neutral";
  text: string;
  title: string;
} {
  if (source.data) {
    return {
      tone: "good",
      text: "ready",
      title: `${source.endpoint} loaded from stored data.`,
    };
  }
  if (source.error) {
    return {
      tone: "warn",
      text: isNotFoundError(source.error) ? "404" : "error",
      title: `${source.endpoint}: ${source.error}`,
    };
  }
  if (source.loading) {
    return {
      tone: "neutral",
      text: "loading",
      title: `Waiting for ${source.endpoint}.`,
    };
  }
  return {
    tone: "neutral",
    text: "pending",
    title: `${source.endpoint} has not returned data.`,
  };
}

function safeList<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

/**
 * AI Analysis Assistant — deterministic, rule-based screens and a one-screen
 * company report. Not a chatbot, not an LLM, not a prediction and not advice.
 */
export function AssistantPanel({
  initialSymbol,
  onSelectStock,
  onOpenSymbol,
  onNavigate,
}: IntelligencePanelProps) {
  const [selectedSymbol, setSelectedSymbol] = useState(() =>
    normalizeSymbol(initialSymbol),
  );
  const [activeQuestion, setActiveQuestion] =
    useState<QuestionId>("strongest");
  const [query, setQuery] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const reportRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const next = normalizeSymbol(initialSymbol);
    if (next) setSelectedSymbol(next);
  }, [initialSymbol]);

  const overviewState =
    useApi<IntelligenceOverviewResponse>("/api/intelligence");
  const boardState = useApi<DecisionBoardResponse>("/api/intelligence/board");
  const fundamentalsState =
    useApi<FundamentalOverviewResponse>("/api/intelligence/fundamentals");
  const companiesState = useApi<CompaniesResponse>("/api/companies");

  const selected = selectedSymbol || null;
  const decisionRes = useSymbolResource<DecisionDetailResponse>(
    selected
      ? `/api/intelligence/decision?symbol=${encodeURIComponent(selected)}`
      : null,
    selected,
  );
  const fundamentalRes = useSymbolResource<FundamentalDetailResponse>(
    selected
      ? `/api/intelligence/fundamental?symbol=${encodeURIComponent(selected)}`
      : null,
    selected,
  );
  const stockRes = useSymbolResource<IntelligenceStockDetail>(
    selected
      ? `/api/intelligence/stock?symbol=${encodeURIComponent(selected)}`
      : null,
    selected,
  );

  const universe = useMemo<UniverseEntry[]>(
    () => buildUniverse(companiesState.data, boardState.data),
    [companiesState.data, boardState.data],
  );
  const selectedMeta = useMemo(
    () =>
      selected
        ? universe.find((entry) => entry.symbol === selected) ?? null
        : null,
    [universe, selected],
  );
  const suggestions = useMemo(
    () => searchUniverse(universe, query, 12),
    [universe, query],
  );

  const quickPicks = useMemo<UniverseEntry[]>(() => {
    const seen = new Set<string>();
    const list: UniverseEntry[] = [];
    const add = (
      rawSymbol: string,
      name?: string | null,
      sector?: string | null,
    ): void => {
      const symbol = normalizeSymbol(rawSymbol);
      if (!symbol || seen.has(symbol) || symbol === selected) return;
      seen.add(symbol);
      const fromUniverse = universe.find((entry) => entry.symbol === symbol);
      if (fromUniverse) {
        list.push(fromUniverse);
      } else {
        list.push({
          symbol,
          name: (name ?? "").trim() || "Unknown name",
          sector: (sector ?? "").trim() || "Unknown sector",
          source: "board",
        });
      }
    };
    for (const stock of safeList(overviewState.data?.topStocks).slice(0, 6)) {
      add(stock.symbol, stock.name, stock.sector);
    }
    for (const row of safeList(boardState.data?.rows).slice(0, 6)) {
      add(row.symbol, row.name, row.sector);
    }
    for (const entry of universe.slice(0, 6)) {
      add(entry.symbol, entry.name, entry.sector);
    }
    return list.slice(0, 8);
  }, [universe, overviewState.data, boardState.data, selected]);

  const pickSymbol = useCallback((raw: string) => {
    const symbol = normalizeSymbol(raw);
    if (!symbol) return;
    setSelectedSymbol(symbol);
    setQuery("");
    setSearchError(null);
    if (typeof window !== "undefined") {
      const scroll = () => {
        const node = reportRef.current;
        if (node && typeof node.scrollIntoView === "function") {
          node.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      };
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(scroll);
      } else {
        window.setTimeout(scroll, 0);
      }
    }
  }, []);

  const submitSearch = useCallback(() => {
    const raw = query.trim();
    if (!raw) {
      setSearchError("Type a symbol or company name to look up.");
      return;
    }
    const exact = universe.find(
      (entry) => entry.symbol.toUpperCase() === raw.toUpperCase(),
    );
    if (exact) {
      pickSymbol(exact.symbol);
      return;
    }
    const matches = searchUniverse(universe, raw, 2);
    const first = matches[0];
    if (first) {
      pickSymbol(first.symbol);
      return;
    }
    if (/^[A-Za-z0-9][A-Za-z0-9&.-]{0,23}$/.test(raw)) {
      pickSymbol(raw);
      return;
    }
    setSearchError(
      universe.length === 0
        ? "The company list is not loaded yet; type a ticker such as NABIL and press Enter."
        : `No stored company matched "${raw}". Check the spelling or pick from the suggestions.`,
    );
  }, [query, universe, pickSymbol]);

  const clearSelection = useCallback(() => {
    setSelectedSymbol("");
    setSearchError(null);
  }, []);

  const boardRow: BoardRow | null = useMemo(() => {
    if (!selected || !boardState.data) return null;
    return (
      safeList(boardState.data.rows).find(
        (row) => normalizeSymbol(row.symbol) === selected,
      ) ?? null
    );
  }, [selected, boardState.data]);

  const overviewStock = useMemo(() => {
    if (!selected || !overviewState.data) return null;
    return (
      safeList(overviewState.data.topStocks).find(
        (stock) => normalizeSymbol(stock.symbol) === selected,
      ) ?? null
    );
  }, [selected, overviewState.data]);

  const overviewCompany = useMemo<FundamentalCompany | null>(() => {
    if (!selected || !fundamentalsState.data) return null;
    return (
      safeList(fundamentalsState.data.companies).find(
        (company) => normalizeSymbol(company.symbol) === selected,
      ) ?? null
    );
  }, [selected, fundamentalsState.data]);

  const stockAlerts = stockRes.data?.alerts;
  const overviewAlerts = overviewState.data?.alerts;

  const reportAlerts = useMemo<IntelligenceAlertItem[]>(() => {
    if (!selected) return [];
    const seen = new Set<string>();
    const list: IntelligenceAlertItem[] = [];
    const add = (
      items: IntelligenceAlertItem[] | null | undefined,
      requireSymbolMatch: boolean,
    ): void => {
      for (const alert of safeList(items)) {
        if (
          requireSymbolMatch &&
          normalizeSymbol(alert.symbol) !== selected
        ) {
          continue;
        }
        const key = alert.id || `${alert.title}-${alert.date ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        list.push(alert);
      }
    };
    add(stockAlerts, false);
    add(overviewAlerts, true);
    return list;
  }, [selected, stockAlerts, overviewAlerts]);

  const alertsLoading =
    !stockRes.data &&
    !overviewState.data &&
    (stockRes.loading || overviewState.loading);
  const alertsError =
    !stockRes.data && !overviewState.data
      ? overviewState.error ?? stockRes.error
      : null;

  const retryAlerts = useCallback(() => {
    if (!stockRes.data) stockRes.reload();
    if (!overviewState.data) overviewState.reload();
  }, [stockRes.data, stockRes.reload, overviewState.data, overviewState.reload]);

  const answerContext = useMemo<AnswerContext>(
    () => ({
      overview: {
        data: overviewState.data,
        loading: overviewState.loading,
        error: overviewState.error,
      },
      board: {
        data: boardState.data,
        loading: boardState.loading,
        error: boardState.error,
      },
      fundamentals: {
        data: fundamentalsState.data,
        loading: fundamentalsState.loading,
        error: fundamentalsState.error,
      },
      decision: {
        data: decisionRes.data,
        loading: decisionRes.loading,
        error: decisionRes.error,
      },
      selectedSymbol: selected,
      selectedStock: stockRes.data,
      selectedBoardRow: boardRow,
      selectedOverviewStock: overviewStock,
    }),
    [
      overviewState.data,
      overviewState.loading,
      overviewState.error,
      boardState.data,
      boardState.loading,
      boardState.error,
      fundamentalsState.data,
      fundamentalsState.loading,
      fundamentalsState.error,
      decisionRes.data,
      decisionRes.loading,
      decisionRes.error,
      selected,
      stockRes.data,
      boardRow,
      overviewStock,
    ],
  );

  const answer = useMemo(
    () => buildAnswer(activeQuestion, answerContext),
    [activeQuestion, answerContext],
  );

  const handleRetryAnswer = useCallback(
    (key: AnswerRetryKey) => {
      if (key === "overview") overviewState.reload();
      else if (key === "board") boardState.reload();
      else if (key === "fundamentals") fundamentalsState.reload();
      else if (key === "decision") decisionRes.reload();
    },
    [
      overviewState.reload,
      boardState.reload,
      fundamentalsState.reload,
      decisionRes.reload,
    ],
  );

  const refreshAll = useCallback(() => {
    overviewState.reload();
    boardState.reload();
    fundamentalsState.reload();
    companiesState.reload();
    if (selected) {
      decisionRes.reload();
      fundamentalRes.reload();
      stockRes.reload();
    }
  }, [
    overviewState.reload,
    boardState.reload,
    fundamentalsState.reload,
    companiesState.reload,
    selected,
    decisionRes.reload,
    fundamentalRes.reload,
    stockRes.reload,
  ]);

  const sources: SourceStatus[] = [
    {
      label: "Overview",
      endpoint: "/api/intelligence",
      data: overviewState.data,
      loading: overviewState.loading,
      error: overviewState.error,
    },
    {
      label: "Board",
      endpoint: "/api/intelligence/board",
      data: boardState.data,
      loading: boardState.loading,
      error: boardState.error,
    },
    {
      label: "Fundamentals",
      endpoint: "/api/intelligence/fundamentals",
      data: fundamentalsState.data,
      loading: fundamentalsState.loading,
      error: fundamentalsState.error,
    },
    {
      label: "Companies",
      endpoint: "/api/companies",
      data: companiesState.data,
      loading: companiesState.loading,
      error: companiesState.error,
    },
  ];

  const fallbackName =
    selectedMeta?.name ??
    boardRow?.name ??
    overviewCompany?.name ??
    overviewStock?.name ??
    null;
  const fallbackSector =
    selectedMeta?.sector ??
    boardRow?.sector ??
    overviewCompany?.sector ??
    overviewStock?.sector ??
    null;
  const latestSession = overviewState.data?.latestSession ?? boardState.data?.latestSession ?? null;

  return (
    <div className="asst-panel">
      <header className="asst-header">
        <div className="asst-header-copy">
          <span className="asst-eyebrow">AI Analysis Assistant (rule-based)</span>
          <h1 className="asst-title">Deterministic screens &amp; company report</h1>
          <p className="asst-subtitle">
            Rule-based screens over stored EOD data — not a chatbot, not an LLM,
            not a prediction and not advice. Choose a question chip or look up
            a company below.
          </p>
        </div>
        <div className="asst-header-meta">
          {sources.map((source) => {
            const status = statusOf(source);
            return (
              <Badge key={source.endpoint} tone={status.tone} title={status.title}>
                {source.label} {status.text}
              </Badge>
            );
          })}
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={refreshAll}
          >
            Refresh data
          </button>
        </div>
      </header>

      <div
        className="asst-disclaimer"
        role="note"
        aria-label="Rule-based disclaimer"
      >
        <strong>{ASSISTANT_CAVEAT}</strong> Screens and reports are computed
        deterministically from stored EOD candles, ratios, statements,
        floorsheet and news rows. Missing inputs stay Unknown / unavailable
        with a reason — never estimated. Any trade requires your manual action
        outside this app.
      </div>

      <section className="asst-questions" aria-label="Analysis questions">
        <div className="asst-section-head">
          <div>
            <h2>Ask a question</h2>
            <p className="asst-muted small">
              Pick a question to screen the stored data. Each answer states its
              rule, source, counts and caveat — nothing is generated, guessed
              or fetched from the network.
            </p>
          </div>
        </div>
        <div
          className="asst-qchips"
          role="group"
          aria-label="Question chips"
        >
          {ASSISTANT_QUESTIONS.map((question) => (
            <button
              key={question.id}
              type="button"
              className={`asst-qchip ${
                activeQuestion === question.id ? "asst-qchip-active" : ""
              }`}
              aria-pressed={activeQuestion === question.id}
              title={question.hint}
              onClick={() => setActiveQuestion(question.id)}
            >
              {question.label}
            </button>
          ))}
        </div>
        <AnswerPanel
          answer={answer}
          onSelectStock={onSelectStock}
          onOpenSymbol={onOpenSymbol}
          onPickSymbol={pickSymbol}
          onRetry={handleRetryAnswer}
        />
      </section>

      <CompanySearch
        query={query}
        onQueryChange={(value) => {
          setQuery(value);
          if (searchError) setSearchError(null);
        }}
        suggestions={suggestions}
        quickPicks={quickPicks}
        selectedSymbol={selected}
        searchError={searchError}
        universeLoading={companiesState.loading || boardState.loading}
        onSubmit={submitSearch}
        onPick={pickSymbol}
        onClear={clearSelection}
      />

      <div ref={reportRef} className="asst-report-anchor">
        {selected ? (
          <CompanyReport
            symbol={selected}
            fallbackName={fallbackName}
            fallbackSector={fallbackSector}
            decision={decisionRes.data}
            decisionLoading={decisionRes.loading}
            decisionError={decisionRes.error}
            fundamental={fundamentalRes.data}
            fundamentalLoading={fundamentalRes.loading}
            fundamentalError={fundamentalRes.error}
            stock={stockRes.data}
            stockLoading={stockRes.loading}
            stockError={stockRes.error}
            boardRow={boardRow}
            overviewStock={overviewStock}
            overviewCompany={overviewCompany}
            alerts={reportAlerts}
            alertsLoading={alertsLoading}
            alertsError={alertsError}
            latestSession={latestSession}
            onRetryDecision={decisionRes.reload}
            onRetryFundamental={fundamentalRes.reload}
            onRetryStock={stockRes.reload}
            onRetryAlerts={retryAlerts}
            onSelectStock={onSelectStock}
            onOpenSymbol={onOpenSymbol}
            onNavigate={onNavigate}
          />
        ) : (
          <Card
            title="Company Report"
            subtitle="Pick a company above to load its one-screen report"
          >
            <p className="asst-muted small">
              Nothing is pre-filled. Search a symbol or choose a quick pick to
              load stored decision, fundamental and stock-detail data for that
              company. Endpoints that are not available return honest
              unavailable notices — no sample numbers, dates or ratings are
              shown in their place.
            </p>
          </Card>
        )}
      </div>
    </div>
  );
}

export default AssistantPanel;
