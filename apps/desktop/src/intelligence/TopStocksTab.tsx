import { useMemo, useState } from "react";
import { Card, Delta, EmptyState } from "../components/ui";
import { Icon } from "../components/icons";
import {
  NullDash,
  PriceOrUnknown,
  SmartMoneyPills,
  StatusBadge,
  VerdictBadge,
} from "./shared";
import { fmtPrice } from "./format";
import type { IntelligenceStockSummary } from "./types";

type StatusFilter = "all" | IntelligenceStockSummary["status"];

const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "Strong", label: "Strong" },
  { value: "Watch", label: "Watch" },
  { value: "Risk", label: "Risk" },
  { value: "Avoid", label: "Avoid" },
];

export function TopStocksTab({
  stocks,
  onSelectStock,
  onOpenSymbol,
}: {
  stocks: IntelligenceStockSummary[];
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [sector, setSector] = useState("all");

  const ranked = useMemo(
    () => stocks.map((stock, index) => ({ stock, rank: index + 1 })),
    [stocks],
  );

  const statusCounts = useMemo(() => {
    const counts: Record<StatusFilter, number> = {
      all: stocks.length,
      Strong: 0,
      Watch: 0,
      Risk: 0,
      Avoid: 0,
    };
    for (const stock of stocks) counts[stock.status] += 1;
    return counts;
  }, [stocks]);

  const sectors = useMemo(
    () =>
      [...new Set(stocks.map((stock) => stock.sector).filter(Boolean))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [stocks],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return ranked.filter(({ stock }) => {
      if (status !== "all" && stock.status !== status) return false;
      if (sector !== "all" && stock.sector !== sector) return false;
      if (needle === "") return true;
      return (
        stock.symbol.toUpperCase().includes(needle) ||
        stock.name.toUpperCase().includes(needle) ||
        stock.sector.toUpperCase().includes(needle) ||
        (stock.strategy ?? "").toUpperCase().includes(needle) ||
        stock.verdict.includes(needle)
      );
    });
  }, [ranked, status, sector, query]);

  if (stocks.length === 0) {
    return (
      <div className="intel-tab">
        <Card
          title="Today's AI Top Stocks"
          subtitle="Ranked by Trade Quality Score from stored EOD rules"
        >
          <EmptyState title="No ranked stocks were returned">
            <p>
              The intelligence snapshot has no top-stock rows yet. Nothing is
              filled in to stand in for missing data.
            </p>
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="intel-tab">
      <div className="intel-controls">
        <div className="chip-row" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`chip ${status === item.value ? "chip-on" : ""}`}
              aria-pressed={status === item.value}
              onClick={() => setStatus(item.value)}
            >
              {item.label}
              <span className="chip-count">{statusCounts[item.value]}</span>
            </button>
          ))}
        </div>

        <div className="intel-control-row">
          <label className="intel-search">
            <span className="sr-only">Search top stocks</span>
            <Icon.Search />
            <input
              type="search"
              value={query}
              placeholder="Search symbol, company, sector, strategy…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label className="intel-select">
            <span className="sr-only">Filter by sector</span>
            <select
              value={sector}
              onChange={(event) => setSector(event.target.value)}
            >
              <option value="all">All sectors</option>
              {sectors.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <p className="intel-card-note intel-controls-note">
          Ranked by Trade Quality Score (0–100) from stored EOD rules. Click a
          row for full detail; “Open chart” opens the company chart. Values
          shown as <strong>—</strong> were not computed for that stock. Not
          advice.
        </p>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No stocks match these filters"
          action={
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => {
                setQuery("");
                setStatus("all");
                setSector("all");
              }}
            >
              Clear filters
            </button>
          }
        >
          <p>Try a different status, sector or search term.</p>
        </EmptyState>
      ) : (
        <div className="intel-stock-list">
          {filtered.map(({ stock, rank }) => (
            <StockCard
              key={stock.symbol}
              stock={stock}
              rank={rank}
              onSelect={() => onSelectStock(stock.symbol)}
              onOpenSymbol={() => onOpenSymbol(stock.symbol)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function StockCard({
  stock,
  rank,
  onSelect,
  onOpenSymbol,
}: {
  stock: IntelligenceStockSummary;
  rank: number;
  onSelect: () => void;
  onOpenSymbol: () => void;
}) {
  return (
    <article
      className="intel-stock-card"
      role="button"
      tabIndex={0}
      aria-label={`Open stock detail for ${stock.symbol}, ${stock.name}`}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
    >
      <header className="intel-stock-head">
        <span className="intel-rank" title={`Rank ${rank} by Trade Quality Score`}>
          #{rank}
        </span>
        <div className="intel-stock-id">
          <div className="intel-stock-symbol">
            <strong>{stock.symbol}</strong>
            <StatusBadge status={stock.status} />
            <VerdictBadge verdict={stock.verdict} />
          </div>
          <span className="intel-stock-name">
            {stock.name}
            {stock.sector ? ` · ${stock.sector}` : ""}
          </span>
        </div>
        <div className="intel-stock-price">
          <strong>{fmtPrice(stock.price)}</strong>
          <Delta value={stock.changePercent} />
        </div>
        <div
          className="intel-score"
          title={`Trade Quality Score ${stock.score}/100 — rule-based weighted sum of available evidence`}
        >
          <span className="intel-score-label">Score</span>
          <strong>{stock.score}</strong>
          <span className="intel-score-max">/100</span>
        </div>
      </header>

      <div className="intel-stock-strategy">
        <span>
          <span className="intel-muted">Strategy:</span>{" "}
          {stock.strategy ?? "No setup detected"}
        </span>
        <span className="intel-muted">{stock.horizon}</span>
        {stock.confidence !== null && (
          <span className="intel-muted">
            Confidence <strong className="intel-inline-value">{stock.confidence}/100</strong>
          </span>
        )}
      </div>

      <div className="intel-kv-grid">
        <div className="intel-kv">
          <span>Entry</span>
          <strong>
            <PriceOrUnknown
              value={stock.entry}
              why="Entry not computed — no active setup for this stock."
            />
          </strong>
        </div>
        <div className="intel-kv">
          <span>Stop</span>
          <strong>
            <PriceOrUnknown
              value={stock.stop}
              why="Stop not computed — no active setup for this stock."
            />
          </strong>
        </div>
        {[0, 1, 2].map((index) => (
          <div className="intel-kv" key={`tp-${index}`}>
            <span>TP{index + 1}</span>
            <strong>
              {stock.targets[index] === undefined ? (
                <NullDash why="No stored target at this level." />
              ) : (
                fmtPrice(stock.targets[index])
              )}
            </strong>
          </div>
        ))}
        <div className="intel-kv">
          <span>R:R</span>
          <strong>
            {stock.riskReward === null ? (
              <NullDash why="Risk/reward not computed — no setup geometry." />
            ) : (
              `${stock.riskReward.toFixed(2)}×`
            )}
          </strong>
        </div>
        <div className="intel-kv">
          <span>RSI</span>
          <strong>
            {stock.rsi === null ? (
              <NullDash why="RSI not computed for this symbol." />
            ) : (
              stock.rsi.toFixed(1)
            )}
          </strong>
        </div>
        <div className="intel-kv">
          <span>Vol vs avg</span>
          <strong>
            {stock.volumeRatio === null ? (
              <NullDash why="Volume ratio not computed for this symbol." />
            ) : (
              `${stock.volumeRatio.toFixed(2)}×`
            )}
          </strong>
        </div>
      </div>

      <div className="intel-stock-foot">
        <SmartMoneyPills stock={stock} />
        <button
          type="button"
          className="button button-ghost button-small intel-open-chart"
          onClick={(event) => {
            event.stopPropagation();
            onOpenSymbol();
          }}
        >
          Open chart
        </button>
      </div>

      {stock.reasons.length > 0 && (
        <details
          className="intel-reasons"
          onClick={(event) => event.stopPropagation()}
        >
          <summary>Why this score ({stock.reasons.length})</summary>
          <ul>
            {stock.reasons.map((reason, index) => (
              <li key={index}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
