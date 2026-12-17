import {
  Badge,
  BreadthBar,
  Card,
  EmptyState,
  MiniStats,
  Notice,
  Spinner,
  formatTimestamp,
} from "../components/ui";
import type { ApiState } from "../hooks";
import {
  PRESSURE_BASIS_NOTE,
  PRESSURE_FORMULA,
  buildSystemsMatrix,
  fixed,
  formatSigned,
  isNotFoundError,
  type SymbolFloorsheetSummary,
} from "../orderflow-intelligence";
import type {
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
} from "./types";
import {
  AlertToneBadge,
  ImbalanceBar,
  KpiTile,
  PressureBars,
  StatusBadge,
  SystemStatusBadge,
  UnavailableDisclosure,
  VerdictBadge,
} from "./parts";

export function MarketPanel({
  overview,
  stock,
  floorsheet,
  stockAlerts,
  onSelectStock,
  onOpenAlerts,
  onOpenStock,
}: {
  overview: ApiState<IntelligenceOverviewResponse>;
  stock: IntelligenceStockDetail | null;
  floorsheet: SymbolFloorsheetSummary | null;
  stockAlerts: number | null;
  onSelectStock: (symbol: string) => void;
  onOpenAlerts: () => void;
  onOpenStock: () => void;
}) {
  const data = overview.data;
  const matrix = buildSystemsMatrix({ overview: data, stock, floorsheet, stockAlerts });

  return (
    <div className="stack">
      <Card
        title="NEPSE AI PRO — EOD order-flow proxy"
        subtitle={
          data
            ? `Rule-based · generated ${formatTimestamp(data.generatedAt)} · latest session ${data.latestSession ?? "—"}`
            : "Rule-based EOD proxies from stored candles and volume"
        }
        action={
          data ? (
            <div className="row">
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={onOpenAlerts}
              >
                Alerts ({data.alerts.length})
              </button>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={overview.reload}
                disabled={overview.loading}
              >
                {overview.loading ? "Refreshing…" : "Refresh"}
              </button>
            </div>
          ) : undefined
        }
      >
        <p className="of-basis-line">{PRESSURE_BASIS_NOTE}</p>

        {overview.error ? (
          isNotFoundError(overview.error) ? (
            <Notice tone="info">
              <strong>The intelligence API is not available on this local API build (404).</strong>{" "}
              <code>GET /api/intelligence</code> returned 404, so no overview
              values are shown and nothing is mocked. The client systems matrix
              below still lists what the free feed can and cannot support;
              stored floorsheet, corporate-action, IPO and mutual-fund endpoints
              load independently on their tabs.{" "}
              <button type="button" className="linklike" onClick={overview.reload}>
                Retry
              </button>
            </Notice>
          ) : (
            <Notice tone="error">
              Could not load <code>/api/intelligence</code>: {overview.error}.{" "}
              <button type="button" className="linklike" onClick={overview.reload}>
                Try again
              </button>
            </Notice>
          )
        ) : overview.loading && !data ? (
          <Spinner label="Loading the rule-based intelligence overview" />
        ) : data ? (
          <OverviewBody data={data} onSelectStock={onSelectStock} onOpenStock={onOpenStock} />
        ) : (
          <EmptyState title="No intelligence overview returned" />
        )}
      </Card>

      <Card
        title="Client systems matrix"
        subtitle={`${matrix.length} client order-flow and allied systems — honest status: computed proxy, stored data, or not available in the free feed.`}
        footer={
          <>
            <strong>How to read the status column.</strong> “Computed proxy” is
            a deterministic rule from stored EOD candles and volume. “Stored
            data” comes from stored floorsheet trades or broker aggregation.
            “Not in free feed” requires a live order book, depth, bid/ask,
            order messages or a dataset the free sources do not publish — it is
            never simulated. Values read{" "}
            {stock
              ? `${stock.symbol} where the API supplies a per-stock field, otherwise the market aggregate`
              : "the market aggregate where the API supplies one; select a stock for per-stock readings"}
            .
          </>
        }
      >
        <div className="of-matrix" role="list" aria-label="Client order-flow systems matrix">
          <div className="of-matrix-head" aria-hidden="true">
            <span>System</span>
            <span>Status</span>
            <span>Current read</span>
            <span>Honest note</span>
          </div>
          {matrix.map((row) => (
            <div className="of-matrix-row" role="listitem" key={row.id}>
              <div className="of-matrix-system">
                <strong>{row.system}</strong>
              </div>
              <div className="of-matrix-status">
                <SystemStatusBadge status={row.status} />
              </div>
              <div className="of-matrix-value">{row.value}</div>
              <div className="of-matrix-note muted small">{row.note}</div>
            </div>
          ))}
        </div>
        <p className="muted small" style={{ marginTop: 10 }}>
          {PRESSURE_BASIS_NOTE} No live order-book, depth, bid-ask spread, order
          wall, cancellation or real-time broker-order fields are claimed.
        </p>
      </Card>
    </div>
  );
}

function OverviewBody({
  data,
  onSelectStock,
  onOpenStock,
}: {
  data: IntelligenceOverviewResponse;
  onSelectStock: (symbol: string) => void;
  onOpenStock: () => void;
}) {
  const market = data.market;
  const indexUp = market.index.changePercent;
  return (
    <div className="stack">
      <MiniStats
        items={[
          { label: "Scanned", value: data.counts.scanned.toLocaleString() },
          { label: "Strong", value: data.counts.strong, tone: "up" },
          { label: "Watch", value: data.counts.watch },
          { label: "Risk", value: data.counts.risk, tone: "down" },
          { label: "Avoid", value: data.counts.avoid },
          { label: "Active alerts", value: data.alerts.length },
        ]}
      />

      <div className="of-grid">
        <section className="of-panel">
          <header className="of-panel-head">
            <h3>Buy/sell pressure</h3>
            <Badge tone="info">EOD proxy</Badge>
          </header>
          <PressureBars buy={market.buyPressure} sell={market.sellPressure} />
          <div className="of-stat-line">
            <span>Order imbalance</span>
            <strong>{formatSigned(market.orderImbalance, 1)}</strong>
          </div>
          <ImbalanceBar value={market.orderImbalance} />
          <p className="muted small">{PRESSURE_FORMULA}</p>
        </section>

        <section className="of-panel">
          <header className="of-panel-head">
            <h3>Market pulse</h3>
            <Badge tone="neutral">
              {data.latestSession ? `Session ${data.latestSession}` : "Session —"}
            </Badge>
          </header>
          <div className="of-kv-grid">
            <KpiTile
              label="NEPSE index"
              value={market.index.value === null ? "—" : fixed(market.index.value, 2)}
              hint={
                <span
                  className={
                    indexUp === null ? "" : indexUp >= 0 ? "tone-up" : "tone-down"
                  }
                >
                  {formatSigned(indexUp, 2, "%")}
                </span>
              }
            />
            <KpiTile
              label="Smart money"
              value={market.smartMoney}
              hint="Rule-based footprint state"
            />
            <KpiTile
              label="Psychology"
              value={market.psychology.state}
              hint={
                market.psychology.score === null
                  ? market.psychology.label
                  : `${market.psychology.score.toFixed(0)}/100 · ${market.psychology.label}`
              }
            />
            <KpiTile
              label="Breadth ratio"
              value={
                market.breadth.ratio === null
                  ? "—"
                  : `${market.breadth.ratio.toFixed(2)}×`
              }
              hint={`${market.breadth.advancing} up · ${market.breadth.unchanged} flat · ${market.breadth.declining} down`}
            />
          </div>
          <BreadthBar
            advancers={market.breadth.advancing}
            unchanged={market.breadth.unchanged}
            decliners={market.breadth.declining}
          />
        </section>
      </div>

      <div className="of-grid">
        <section className="of-panel">
          <header className="of-panel-head">
            <h3>Price–volume conclusion</h3>
            <Badge tone="neutral">EOD rule</Badge>
          </header>
          {market.priceVolume ? (
            <>
              <p className="of-conclusion-label">
                <strong>{market.priceVolume.label}</strong>
              </p>
              <p>{market.priceVolume.conclusion}</p>
            </>
          ) : (
            <p className="muted small">
              No price–volume conclusion for the latest stored session.
            </p>
          )}
          <p className="muted small">
            Compares the 5-session price change with 5-session volume against
            the prior average. Rule-based, not advice.
          </p>
        </section>

        <section className="of-panel">
          <header className="of-panel-head">
            <h3>Market signal chips</h3>
            <Badge tone="neutral">{market.signals.length}</Badge>
          </header>
          {market.signals.length === 0 ? (
            <p className="muted small">No market signal chips in this snapshot.</p>
          ) : (
            <div className="of-signal-chips">
              {market.signals.map((signal, index) => (
                <span
                  key={`${signal.label}-${index}`}
                  className={`of-signal-chip of-signal-${signal.tone}`}
                  title={signal.detail ?? signal.label}
                >
                  <span className="of-signal-dot" aria-hidden="true" />
                  <span>{signal.label}</span>
                  <strong>{signal.value}</strong>
                </span>
              ))}
            </div>
          )}
          <p className="muted small">
            Signal chips describe stored EOD conditions. Hover or focus for the
            rule detail; they are not live triggers or advice.
          </p>
        </section>
      </div>

      <section className="of-panel">
        <header className="of-panel-head">
          <h3>Early warnings</h3>
          <Badge tone={market.earlyWarning.length > 0 ? "warn" : "neutral"}>
            {market.earlyWarning.length}
          </Badge>
        </header>
        {market.earlyWarning.length === 0 ? (
          <p className="muted small">No early warnings at this generation.</p>
        ) : (
          <ul className="of-warning-list">
            {market.earlyWarning.map((warning, index) => (
              <li
                key={`${warning.title}-${index}`}
                className={`of-warning of-warning-${warning.level}`}
              >
                <div className="of-warning-head">
                  <AlertToneBadge
                    tone={
                      warning.level === "risk"
                        ? "bad"
                        : warning.level === "warn"
                          ? "warn"
                          : "info"
                    }
                  />
                  <strong>{warning.title}</strong>
                  {warning.symbols.length > 0 && (
                    <span className="of-symbol-chips">
                      {warning.symbols.map((symbol) => (
                        <button
                          key={symbol}
                          type="button"
                          className="toggle-chip of-mini-chip"
                          onClick={() => onSelectStock(symbol)}
                        >
                          {symbol}
                        </button>
                      ))}
                    </span>
                  )}
                </div>
                <p className="muted small">{warning.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="of-panel">
        <header className="of-panel-head">
          <h3>Top stocks by Trade Quality Score</h3>
          <div className="row">
            <Badge tone="neutral">{data.topStocks.length}</Badge>
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={onOpenStock}
            >
              Stock detail
            </button>
          </div>
        </header>
        {data.topStocks.length === 0 ? (
          <EmptyState title="No ranked stocks in this snapshot" />
        ) : (
          <div className="table-scroll short">
            <table className="table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th className="right">Price</th>
                  <th className="right">Chg</th>
                  <th className="right">Score</th>
                  <th>Status</th>
                  <th className="of-hide-sm">Verdict</th>
                  <th className="of-hide-sm">Side</th>
                  <th className="of-hide-sm">Smart money</th>
                  <th className="right of-hide-sm">Vol ×</th>
                  <th className="right of-hide-sm">R:R</th>
                </tr>
              </thead>
              <tbody>
                {data.topStocks.map((row) => (
                  <tr key={row.symbol}>
                    <td>
                      <button
                        type="button"
                        className="linklike"
                        onClick={() => onSelectStock(row.symbol)}
                      >
                        <strong>{row.symbol}</strong>
                      </button>
                      <div className="cell-sub muted tiny">
                        {row.name}
                        {row.sector ? ` · ${row.sector}` : ""}
                      </div>
                    </td>
                    <td className="right">{fixed(row.price, 2)}</td>
                    <td
                      className={`right ${
                        row.changePercent === null
                          ? ""
                          : row.changePercent >= 0
                            ? "tone-up"
                            : "tone-down"
                      }`}
                    >
                      {formatSigned(row.changePercent, 2, "%")}
                    </td>
                    <td className="right">
                      <strong>{row.score}</strong>
                    </td>
                    <td>
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="of-hide-sm">
                      <VerdictBadge verdict={row.verdict} />
                    </td>
                    <td className="of-hide-sm">{row.side}</td>
                    <td className="of-hide-sm">{row.smartMoney}</td>
                    <td className="right of-hide-sm">
                      {row.volumeRatio === null ? "—" : `${row.volumeRatio.toFixed(2)}×`}
                    </td>
                    <td className="right of-hide-sm">
                      {row.riskReward === null ? "—" : `${row.riskReward.toFixed(2)}×`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small" style={{ marginTop: 8 }}>
          Score is a transparent weighted rule sum (setup confidence / R:R, trend
          alignment, smart-money pills, volume confirmation, fundamentals, risk
          penalty), clamped 0–100. Rule-based — not a prediction or advice.
        </p>
      </section>

      <details className="of-disclosure">
        <summary>Basis & provenance</summary>
        <div className="of-disclosure-body">
          <div className="of-kv-grid">
            <KpiTile label="Price basis" value={data.basis.price} />
            <KpiTile label="Order-flow basis" value={data.basis.orderFlow} />
            <KpiTile label="Fundamentals" value={data.basis.fundamentals} />
            <KpiTile label="Floorsheet" value={data.basis.floorsheet} />
            <KpiTile label="Live depth" value={data.basis.liveDepth} />
          </div>
          <p className="muted small">
            Provider {data.providerId} · generated {formatTimestamp(data.generatedAt)}
            {" · "}latest session {data.latestSession ?? "—"} · deterministic
            rules on stored data; not advice.
          </p>
        </div>
      </details>

      <UnavailableDisclosure
        items={data.unavailable}
        summary={`Unavailable from the free feed (${data.unavailable.length})`}
      />
    </div>
  );
}
