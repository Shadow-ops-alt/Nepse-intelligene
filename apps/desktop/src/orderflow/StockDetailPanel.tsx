import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Badge,
  Card,
  EmptyState,
  MiniStats,
  Notice,
  Segmented,
  Spinner,
} from "../components/ui";
import { SourceLine } from "../market/SourceLine";
import type { ApiState } from "../hooks";
import type {
  BrokerFlowsResponse,
  FloorsheetResponse,
} from "../types";
import {
  BROKER_ACTIVITY_NOTE,
  PRESSURE_BASIS_NOTE,
  PRESSURE_FORMULA,
  SMART_MONEY_NOTE,
  compactNumber,
  fixed,
  formatSigned,
  humanizeToken,
  isLargeContract,
  isNotFoundError,
  nprCompact,
  type BrokerFlowsSummary,
  type SymbolFloorsheetSummary,
} from "../orderflow-intelligence";
import type { IntelligenceStockDetail } from "./types";
import type { OrderFlowData } from "./useOrderFlowData";
import { AlertsList } from "./AlertsPanel";
import {
  ChecklistBadge,
  ImbalanceBar,
  KpiTile,
  LevelBadge,
  PressureBars,
  StatusBadge,
  UnavailableDisclosure,
  VerdictBadge,
} from "./parts";

const TRADE_ROW_CAP = 50;
const BROKER_ROW_CAP = 12;

export function StockDetailPanel({
  symbol,
  data,
  onSelectSymbol,
  onOpenCompany,
}: {
  symbol: string;
  data: OrderFlowData;
  onSelectSymbol: (symbol: string) => void;
  onOpenCompany: (symbol: string) => void;
}) {
  const [query, setQuery] = useState(symbol);

  useEffect(() => {
    setQuery(symbol);
  }, [symbol]);

  const suggestions = useMemo(() => {
    const map = new Map<string, string>();
    for (const company of data.companies.data?.companies ?? []) {
      map.set(company.symbol.toUpperCase(), company.name);
    }
    for (const stock of data.overview.data?.topStocks ?? []) {
      if (!map.has(stock.symbol.toUpperCase())) map.set(stock.symbol.toUpperCase(), stock.name);
    }
    for (const watchlist of data.overview.data?.watchlists ?? []) {
      for (const code of watchlist.symbols) {
        if (!map.has(code.toUpperCase())) map.set(code.toUpperCase(), watchlist.title);
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data.companies.data, data.overview.data]);

  const quickSymbols = useMemo(() => {
    const list: string[] = [];
    for (const stock of data.overview.data?.topStocks ?? []) {
      const code = stock.symbol.toUpperCase();
      if (!list.includes(code)) list.push(code);
      if (list.length >= 8) break;
    }
    return list;
  }, [data.overview.data]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = query.trim().toUpperCase();
    if (next) onSelectSymbol(next);
  };

  const stock = data.stockData;
  const stockLoading = data.stock.loading && !stock;
  const stockError = data.stock.error;
  const overviewMissing = isNotFoundError(data.overview.error);

  return (
    <div className="stack">
      <Card
        title="Stock order-flow detail"
        subtitle="One symbol: EOD pressure proxies, rule-based risk and checklist, stored floorsheet large trades and broker activity"
      >
        <form className="of-selector" onSubmit={submit}>
          <label>
            <span>Symbol</span>
            <input
              type="search"
              value={query}
              list="of-symbol-options"
              placeholder="Symbol, e.g. NABIL"
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button type="submit" className="button">
            Load detail
          </button>
          {symbol && (
            <button
              type="button"
              className="button button-ghost"
              onClick={() => {
                setQuery("");
                onSelectSymbol("");
              }}
            >
              Clear
            </button>
          )}
          <datalist id="of-symbol-options">
            {suggestions.map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </datalist>
        </form>
        {quickSymbols.length > 0 && (
          <div className="of-symbol-chips">
            <span className="muted small">Quick pick:</span>
            {quickSymbols.map((code) => (
              <button
                key={code}
                type="button"
                className={`toggle-chip of-mini-chip ${symbol === code ? "of-chip-active" : ""}`}
                aria-pressed={symbol === code}
                onClick={() => onSelectSymbol(code)}
              >
                {code}
              </button>
            ))}
          </div>
        )}
        <p className="muted small" style={{ marginTop: 8 }}>
          Loads <code>/api/intelligence/stock?symbol=…</code> plus the stored
          floorsheet and broker-flows endpoints for the latest session. A 404
          means the endpoint is not served or the symbol is not in the stored
          universe — nothing is mocked.
        </p>
      </Card>

      {!symbol ? (
        <Card>
          <EmptyState title="Choose a symbol">
            Search above or pick a quick symbol to load its EOD order-flow
            proxies, risk categories, checklist, stored large trades and broker
            activity. Without a symbol nothing is fetched.
          </EmptyState>
        </Card>
      ) : (
        <>
          {stock ? (
            <StockDetailBody
              stock={stock}
              onOpenCompany={onOpenCompany}
              onSelectSymbol={onSelectSymbol}
            />
          ) : stockLoading ? (
            <Card>
              <Spinner label={`Loading ${symbol} order-flow detail`} />
            </Card>
          ) : stockError ? (
            <Card title={`${symbol} — order-flow detail`}>
              {isNotFoundError(stockError) ? (
                overviewMissing ? (
                  <Notice tone="info">
                    <strong>
                      The intelligence API is not available on this local API
                      build (404).
                    </strong>{" "}
                    <code>
                      GET /api/intelligence/stock?symbol={symbol}
                    </code>{" "}
                    returned 404. No proxy values, risk categories or checklist
                    are shown, and nothing is mocked. Stored floorsheet large
                    trades and broker activity below still load from the
                    existing endpoints when present.{" "}
                    <button type="button" className="linklike" onClick={data.stock.reload}>
                      Retry
                    </button>
                  </Notice>
                ) : (
                  <Notice tone="info">
                    <strong>No stored intelligence for {symbol} (404).</strong>{" "}
                    The symbol is not in the stored universe used by the
                    intelligence rules, so no pressure, risk or checklist values
                    are approximated. Stored floorsheet data below is shown if
                    it exists for this symbol.{" "}
                    <button type="button" className="linklike" onClick={data.stock.reload}>
                      Retry
                    </button>
                  </Notice>
                )
              ) : (
                <Notice tone="error">
                  Could not load <code>/api/intelligence/stock?symbol={symbol}</code>:{" "}
                  {stockError}.{" "}
                  <button type="button" className="linklike" onClick={data.stock.reload}>
                    Try again
                  </button>
                </Notice>
              )}
            </Card>
          ) : (
            <Card>
              <EmptyState title={`No detail returned for ${symbol}`}>
                The request finished without a matching stock record.
              </EmptyState>
            </Card>
          )}

          <StockFloorsheetCards
            symbol={symbol}
            floorsheetState={data.floorsheet}
            summary={data.symbolFloorsheet}
            brokerFlowsState={data.brokerFlows}
            brokerFlowsSummary={data.brokerFlowsSummary}
          />
        </>
      )}
    </div>
  );
}

function StockDetailBody({
  stock,
  onOpenCompany,
  onSelectSymbol,
}: {
  stock: IntelligenceStockDetail;
  onOpenCompany: (symbol: string) => void;
  onSelectSymbol: (symbol: string) => void;
}) {
  const riskCategories = stock.risk?.categories ?? [];
  const checklist = stock.checklist ?? [];
  const targets = stock.targets ?? [];
  const unavailable = stock.unavailable ?? [];

  return (
    <div className="stack">
      <Card
        title={`${stock.symbol} — ${stock.name || "Company"}`}
        subtitle={`${stock.sector || "Sector not stored"} · ${stock.holdingPeriod} horizon · rule-based, not advice`}
        action={
          <div className="row">
            <StatusBadge status={stock.status} />
            <VerdictBadge verdict={stock.verdict} />
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => onOpenCompany(stock.symbol)}
            >
              Open company profile
            </button>
          </div>
        }
      >
        <div className="of-stock-head">
          <div className="of-stock-price">
            <strong>{fixed(stock.price, 2)}</strong>
            <span
              className={
                stock.changePercent === null
                  ? "muted"
                  : stock.changePercent >= 0
                    ? "tone-up"
                    : "tone-down"
              }
            >
              {formatSigned(stock.changePercent, 2, "%")}
            </span>
            <Badge
              tone={
                stock.side === "buy" ? "good" : stock.side === "sell" ? "bad" : "neutral"
              }
            >
              {stock.side}
            </Badge>
          </div>
          <div className="of-tags">
            <Badge tone="neutral">Score {stock.score}/100</Badge>
            {stock.strategy && <Badge tone="info">{stock.strategy}</Badge>}
            <Badge tone="neutral">
              Confidence {stock.confidence === null ? "—" : `${stock.confidence}%`}
            </Badge>
            <Badge tone="neutral">
              R:R {stock.riskReward === null ? "—" : `${stock.riskReward.toFixed(2)}×`}
            </Badge>
          </div>
        </div>

        <div className="of-kv-grid">
          <KpiTile label="Entry" value={fixed(stock.entry, 2)} />
          <KpiTile label="Stop" value={fixed(stock.stop, 2)} />
          <KpiTile
            label="Targets"
            value={targets.length > 0 ? targets.map((target) => fixed(target, 2)).join(" / ") : "—"}
          />
          <KpiTile
            label="Valuation"
            value={stock.valuation?.label ?? "Unknown"}
            hint={stock.valuation?.note}
          />
          <KpiTile label="RSI (14)" value={stock.rsi === null ? "—" : stock.rsi.toFixed(1)} />
          <KpiTile
            label="Volume vs avg"
            value={
              stock.volumeVsAverage === null
                ? "—"
                : `${stock.volumeVsAverage.toFixed(2)}×`
            }
            hint="20-session average (EOD)"
          />
          <KpiTile
            label="Large trade"
            value={stock.largeTrade}
            hint="Floorsheet flag from API"
          />
          <KpiTile
            label="Fundamental score"
            value={
              stock.fundamentalScore === null ? "—" : `${stock.fundamentalScore}/100`
            }
            hint={
              stock.fundamental?.rating && stock.fundamental.rating !== "Unknown"
                ? `${stock.fundamental.rating}${stock.fundamental.latestPeriod ? ` · ${stock.fundamental.latestPeriod}` : ""}`
                : "rating unknown"
            }
          />
          <KpiTile
            label="Risk score"
            value={stock.riskScore === null ? "—" : `${stock.riskScore}/100`}
            hint={<LevelBadge level={stock.risk?.level ?? "Unknown"} />}
          />
        </div>

        {stock.priceVolume && (
          <div className="of-callout">
            <span className="of-eyebrow">Price–volume rule · {stock.priceVolume.label}</span>
            <p>{stock.priceVolume.conclusion}</p>
          </div>
        )}

        <p className="muted small" style={{ marginTop: 10 }}>
          Sector compare: {stock.sectorCompare?.sector || "—"} · stock{" "}
          {formatSigned(stock.sectorCompare?.stockChange, 2, "%")} vs sector{" "}
          {formatSigned(stock.sectorCompare?.sectorAvgChange, 2, "%")}
          {stock.sectorCompare?.rankInSector !== null &&
          stock.sectorCompare?.rankInSector !== undefined &&
          stock.sectorCompare.sectorCount > 0
            ? ` · rank ${stock.sectorCompare.rankInSector} of ${stock.sectorCompare.sectorCount}`
            : ""}
          {stock.sectorCompare?.relStrength !== null &&
          stock.sectorCompare?.relStrength !== undefined
            ? ` · relative strength ${stock.sectorCompare.relStrength.toFixed(2)}`
            : ""}
        </p>
      </Card>

      <Card
        title="Order-flow proxy metrics"
        subtitle="EOD proxies from stored candles and volume — not live order flow"
        action={<Badge tone="info">Derived</Badge>}
      >
        <p className="of-basis-line">{PRESSURE_BASIS_NOTE}</p>
        <div className="of-grid">
          <div>
            <PressureBars buy={stock.buyPressure} sell={stock.sellPressure} />
            <div className="of-stat-line">
              <span>Order imbalance</span>
              <strong>{formatSigned(stock.orderImbalance, 1)}</strong>
            </div>
            <ImbalanceBar value={stock.orderImbalance} />
          </div>
          <div className="of-kv-grid">
            <KpiTile
              label="Volume vs average"
              value={
                stock.volumeVsAverage === null
                  ? "—"
                  : `${stock.volumeVsAverage.toFixed(2)}×`
              }
              hint="Last session ÷ 20-session average"
            />
            <KpiTile label="Smart money" value={stock.smartMoney} hint="Rule-based footprint" />
            <KpiTile label="Breakout pressure" value={stock.breakout} />
            <KpiTile label="Accumulation" value={stock.accumulation} />
            <KpiTile label="Distribution" value={stock.distribution} />
            <KpiTile
              label="Large trade flag"
              value={stock.largeTrade}
              hint="Latest stored floorsheet"
            />
          </div>
        </div>
        <p className="muted small">{PRESSURE_FORMULA}</p>
        <p className="muted small">{SMART_MONEY_NOTE}</p>
      </Card>

      <div className="of-grid">
        <Card
          title="Risk categories"
          subtitle={`Overall risk ${stock.risk?.score == null ? "unknown" : `${stock.risk.score}/100`} · ${stock.risk?.level ?? "Unknown"}`}
        >
          <p className="muted small">
            Unknown means no stored input — it is never treated as Low risk.
          </p>
          <ul className="of-risk-list">
            {riskCategories.map((category) => (
              <li key={category.key} className="of-risk-row">
                <div className="of-risk-head">
                  <strong>{category.label || humanizeToken(category.key)}</strong>
                  <span className="row" style={{ gap: 6 }}>
                    {category.score !== null && (
                      <span className="muted small mono">{category.score.toFixed(0)}/100</span>
                    )}
                    <LevelBadge level={category.level} />
                  </span>
                </div>
                <p className="muted small">{category.note}</p>
              </li>
            ))}
          </ul>
        </Card>

        <Card
          title="Buy-filter checklist"
          subtitle={`${checklist.length} client checks · unknown where no stored input`}
        >
          <ul className="of-check-list">
            {checklist.map((item) => (
              <li key={item.key} className="of-check-row">
                <ChecklistBadge result={item.result} />
                <div>
                  <strong>{item.label}</strong>
                  <p className="muted small">{item.note}</p>
                </div>
              </li>
            ))}
          </ul>
          {stock.fundamental?.notes && stock.fundamental.notes.length > 0 && (
            <details className="of-disclosure">
              <summary>Fundamental notes</summary>
              <ul className="of-unavailable-list">
                {stock.fundamental.notes.map((note, index) => (
                  <li key={index}>{note}</li>
                ))}
              </ul>
            </details>
          )}
        </Card>
      </div>

      <Card
        title="Rule-based conclusion"
        subtitle="Each bullet is true for this stock in the stored snapshot — not advice"
      >
        {(stock.conclusion ?? []).length > 0 ? (
          <ul className="of-conclusion-list">
            {stock.conclusion.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ul>
        ) : (
          <p className="muted small">No conclusion bullets returned.</p>
        )}
        {stock.invalidation && (
          <p className="of-callout of-callout-warn">
            <strong>Invalidation:</strong> {stock.invalidation}
          </p>
        )}
        {(stock.reasons ?? []).length > 0 && (
          <details className="of-disclosure">
            <summary>Score reasons ({stock.reasons.length})</summary>
            <ul className="of-unavailable-list">
              {stock.reasons.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </details>
        )}
        {(stock.targetsBasis ?? []).length > 0 && (
          <details className="of-disclosure">
            <summary>Targets basis</summary>
            <ul className="of-unavailable-list">
              {stock.targetsBasis.map((line, index) => (
                <li key={index}>{line}</li>
              ))}
            </ul>
          </details>
        )}
      </Card>

      <Card
        title="Stock alerts"
        subtitle="Stored intelligence alerts for this symbol — rule-based conditions, not live triggers"
      >
        <AlertsList
          alerts={stock.alerts ?? []}
          onSelectStock={onSelectSymbol}
          emptyText="No active alerts for this symbol."
        />
      </Card>

      <UnavailableDisclosure
        items={unavailable}
        summary={`Unavailable for ${stock.symbol} (${unavailable.length})`}
      />
    </div>
  );
}

function StockFloorsheetCards({
  symbol,
  floorsheetState,
  summary,
  brokerFlowsState,
  brokerFlowsSummary,
}: {
  symbol: string;
  floorsheetState: ApiState<FloorsheetResponse>;
  summary: SymbolFloorsheetSummary | null;
  brokerFlowsState: ApiState<BrokerFlowsResponse>;
  brokerFlowsSummary: BrokerFlowsSummary | null;
}) {
  const [largeOnly, setLargeOnly] = useState(false);

  useEffect(() => {
    setLargeOnly(false);
  }, [symbol]);

  if (floorsheetState.error) {
    return isNotFoundError(floorsheetState.error) ? (
      <Card title="Large trades & broker activity">
        <Notice tone="info">
          <code>GET /api/floorsheet</code> returned 404 on this API build, so
          stored large trades and per-symbol broker activity cannot be shown.{" "}
          <button type="button" className="linklike" onClick={floorsheetState.reload}>
            Retry
          </button>
        </Notice>
      </Card>
    ) : (
      <Card title="Large trades & broker activity">
        <Notice tone="error">
          Could not load the stored floorsheet: {floorsheetState.error}.{" "}
          <button type="button" className="linklike" onClick={floorsheetState.reload}>
            Try again
          </button>
        </Notice>
      </Card>
    );
  }

  if (floorsheetState.loading && !summary) {
    return (
      <Card title="Large trades & broker activity">
        <Spinner label={`Loading stored floorsheet for ${symbol}`} />
      </Card>
    );
  }

  if (!summary) {
    return (
      <Card title="Large trades & broker activity">
        <EmptyState title="No stored floorsheet returned">
          The local API has no stored floorsheet session yet. Run an update on
          the Data page; nothing is simulated here.
        </EmptyState>
      </Card>
    );
  }

  const provenance = floorsheetState.data?.provenance ?? null;
  const classification =
    provenance?.classification === "DERIVED"
      ? "DERIVED"
      : provenance?.classification === "VERIFIED"
        ? "VERIFIED"
        : "UNVERIFIED";
  const visibleTrades = (largeOnly ? summary.largeTrades : summary.trades).slice(
    0,
    TRADE_ROW_CAP,
  );
  const selectedTrades = largeOnly ? summary.largeTrades : summary.trades;
  const visibleBrokers = summary.brokerActivity.slice(0, BROKER_ROW_CAP);

  const flowsNote = brokerFlowsState.error
    ? isNotFoundError(brokerFlowsState.error)
      ? "The stored broker-flows endpoint returned 404; per-symbol broker activity below is aggregated from the stored floorsheet trades."
      : `Could not load stored broker-flows totals (${brokerFlowsState.error}); per-symbol broker activity below is aggregated from the stored floorsheet trades.`
    : brokerFlowsState.loading && !brokerFlowsSummary
      ? "Checking the stored broker-flows totals for this date…"
      : brokerFlowsSummary
        ? brokerFlowsSummary.date &&
          summary.date &&
          brokerFlowsSummary.date !== summary.date
          ? `Stored broker-flows totals are for ${brokerFlowsSummary.date}, not ${summary.date}; per-symbol broker activity below is aggregated from the ${summary.date} floorsheet trades.`
          : `Stored broker-flows totals for ${brokerFlowsSummary.date ?? summary.date ?? "—"}: ${brokerFlowsSummary.brokerCount} brokers market-wide` +
            (brokerFlowsSummary.topNetBuyer
              ? ` · largest net buyer #${brokerFlowsSummary.topNetBuyer.brokerId} (net +${nprCompact(brokerFlowsSummary.topNetBuyer.netAmount)})`
              : "") +
            (brokerFlowsSummary.topNetSeller
              ? ` · largest net seller #${brokerFlowsSummary.topNetSeller.brokerId} (net −${nprCompact(Math.abs(brokerFlowsSummary.topNetSeller.netAmount))})`
              : "") +
            ". The stored dataset has no per-symbol split; the table below is aggregated from the stored floorsheet trades."
        : "No stored broker-flows rows were returned for this date.";

  return (
    <div className="stack">
      <Card
        title={`Large trades — ${summary.symbol}`}
        subtitle={
          summary.date
            ? `Stored floorsheet for ${summary.date} · single printed contracts`
            : "Latest stored floorsheet session"
        }
        action={
          summary.tradeCount > 0 ? (
            <Segmented<"all" | "large">
              label="Floorsheet contract filter"
              value={largeOnly ? "large" : "all"}
              onChange={(value) => setLargeOnly(value === "large")}
              items={[
                { value: "all", label: `All trades (${summary.tradeCount})` },
                { value: "large", label: `Large only (${summary.largeTrades.length})` },
              ]}
            />
          ) : undefined
        }
        footer={
          <>
            <strong>Large contract rule:</strong> a single printed contract ≥ Rs
            1 crore (Rs 10,000,000) or ≥ 10,000 units — the same rule as
            Floorsheet → Bulk transactions. An order filled in pieces will not
            appear as one contract. Source: stored floorsheet (unofficial).
          </>
        }
      >
        <SourceLine
          source="stored floorsheet (unofficial public floorsheet)"
          fetchedAt={provenance?.fetchedAt ?? null}
          asOf={summary.date}
          classification={classification}
        >
          session {summary.date ?? "—"}
          {provenance?.state ? ` · state ${provenance.state}` : ""}
        </SourceLine>

        {summary.tradeCount === 0 ? (
          <EmptyState title={`No stored floorsheet rows for ${summary.symbol}`}>
            {summary.date
              ? `The stored floorsheet for ${summary.date} has no trades for this symbol.`
              : "No stored floorsheet session date is available."}
          </EmptyState>
        ) : (
          <>
            <MiniStats
              items={[
                { label: "Contracts", value: summary.tradeCount.toLocaleString() },
                { label: "Quantity", value: fixed(summary.quantity, 0) },
                { label: "Turnover", value: nprCompact(summary.amount) },
                { label: "VWAP", value: fixed(summary.vwap, 2) },
                { label: "Large contracts", value: summary.largeTrades.length },
                { label: "Largest contract", value: nprCompact(summary.maxTradeAmount) },
              ]}
            />
            {visibleTrades.length === 0 ? (
              <EmptyState title="No contract meets the large-contract threshold">
                The {summary.tradeCount} stored contract
                {summary.tradeCount === 1 ? "" : "s"} for {summary.symbol} are
                all below Rs 1 crore and below 10,000 units. Switch to “All
                trades” to see them.
              </EmptyState>
            ) : (
              <div className="table-scroll short">
                <table className="table">
                  <thead>
                    <tr>
                      <th className="of-hide-sm">Contract</th>
                      <th>Buyer</th>
                      <th>Seller</th>
                      <th className="right">Qty</th>
                      <th className="right">Rate</th>
                      <th className="right">Amount</th>
                      <th>Flag</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleTrades.map((trade) => (
                      <tr key={trade.contractId}>
                        <td className="mono small muted of-hide-sm">
                          {trade.contractId || "—"}
                        </td>
                        <td className="mono">#{trade.buyerBroker}</td>
                        <td className="mono">#{trade.sellerBroker}</td>
                        <td className="right">{fixed(Number(trade.quantity), 0)}</td>
                        <td className="right">{fixed(Number(trade.rate), 2)}</td>
                        <td
                          className="right"
                          title={`Rs ${Number(trade.amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                        >
                          {nprCompact(Number(trade.amount))}
                        </td>
                        <td>
                          {isLargeContract(trade) ? (
                            <Badge tone="warn">Large</Badge>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {selectedTrades.length > visibleTrades.length && (
              <p className="muted small" style={{ marginTop: 8 }}>
                Showing the top {visibleTrades.length} of{" "}
                {selectedTrades.length.toLocaleString()} contracts by amount.
                Open the <a href="#/floorsheet">Floorsheet page</a> for every
                trade on the session.
              </p>
            )}
          </>
        )}
      </Card>

      {summary.tradeCount > 0 && (
        <Card
          title={`Broker activity — ${summary.symbol}`}
          subtitle={
            summary.date
              ? `Who bought and sold ${summary.symbol} on ${summary.date}, from stored floorsheet trades`
              : `Who bought and sold ${summary.symbol}, from stored floorsheet trades`
          }
          footer={
            <>
              {BROKER_ACTIVITY_NOTE} Buy and sell totals per broker are summed
              from the same stored floorsheet rows for this symbol; broker names
              are not in the source.
            </>
          }
        >
          <p className="muted small">{flowsNote}</p>
          <div className="table-scroll short">
            <table className="table">
              <thead>
                <tr>
                  <th>Broker</th>
                  <th className="right">Buy qty</th>
                  <th className="right">Buy amount</th>
                  <th className="right">Sell qty</th>
                  <th className="right">Sell amount</th>
                  <th className="right">Net qty</th>
                  <th className="right">Net amount</th>
                </tr>
              </thead>
              <tbody>
                {visibleBrokers.map((row) => (
                  <tr key={row.broker}>
                    <td>
                      <strong className="mono">#{row.broker}</strong>
                    </td>
                    <td className="right">{compactNumber(row.buyQty)}</td>
                    <td className="right" title={`Rs ${row.buyAmt.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}>
                      {nprCompact(row.buyAmt)}
                    </td>
                    <td className="right">{compactNumber(row.sellQty)}</td>
                    <td className="right" title={`Rs ${row.sellAmt.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}>
                      {nprCompact(row.sellAmt)}
                    </td>
                    <td className={`right ${row.netQty > 0 ? "tone-up" : row.netQty < 0 ? "tone-down" : ""}`}>
                      {formatSigned(row.netQty, 0)}
                    </td>
                    <td className={`right ${row.netAmt > 0 ? "tone-up" : row.netAmt < 0 ? "tone-down" : ""}`}>
                      {row.netAmt === 0
                        ? "Rs 0"
                        : `${row.netAmt > 0 ? "+" : "−"}${nprCompact(Math.abs(row.netAmt))}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {summary.brokerActivity.length > visibleBrokers.length && (
            <p className="muted small" style={{ marginTop: 8 }}>
              Showing the top {visibleBrokers.length} of{" "}
              {summary.brokerActivity.length} brokers in {summary.symbol} by
              gross traded amount on {summary.date ?? "the latest session"}.
            </p>
          )}
        </Card>
      )}
    </div>
  );
}
