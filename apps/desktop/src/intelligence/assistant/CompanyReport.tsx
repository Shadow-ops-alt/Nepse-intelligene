import { Badge, Card, Delta, Notice, Spinner } from "../../components/ui";
import { LARGE_TRADE_HINT } from "../labels";
import type {
  IntelligenceAlertItem,
  IntelligenceStockDetail,
  IntelligenceStockSummary,
} from "../types";
import type { AnswerPlanLevels } from "./answers";
import {
  biasTone,
  bonusTone,
  coverageText,
  detectionStatusTone,
  hasPlanLevels,
  isNotFoundError,
  journalPath,
  navigatePath,
  normalizeSymbol,
  numText,
  pctText,
  planFromBoardRow,
  planFromDecision,
  planFromOverviewStock,
  priceText,
  ratingTone,
  ratioText,
  reversalStatusTone,
  riskTone,
  stateTone,
  statusTone,
  valuationTone,
  verdictTone,
  type PlanView,
} from "./format";
import { PlanGrid } from "./PlanGrid";
import type {
  BoardRow,
  DecisionDetailResponse,
  FundamentalCompany,
  FundamentalDetailResponse,
} from "./types";

function Unknown({ reason }: { reason: string }) {
  return (
    <span className="asst-unknown" title={reason}>
      Unknown
    </span>
  );
}

function safeArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function SourceErrorLine({
  label,
  endpoint,
  error,
  onRetry,
}: {
  label: string;
  endpoint: string;
  error: string;
  onRetry: () => void;
}) {
  return (
    <div className="asst-inline-error">
      <strong>{label} unavailable.</strong>{" "}
      {isNotFoundError(error)
        ? `GET ${endpoint} returned 404 — the endpoint is not available in this build or the symbol is not in the stored universe.`
        : `GET ${endpoint} failed (${error}).`}{" "}
      Nothing is filled in for it.{" "}
      <button type="button" className="linklike" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

function PressureMeter({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | null;
  tone: "good" | "bad";
}) {
  const clamped =
    value === null || !Number.isFinite(value)
      ? null
      : Math.max(0, Math.min(100, value));
  return (
    <div className="asst-meter-row">
      <div className="asst-meter-head">
        <span>{label}</span>
        {clamped === null ? (
          <Unknown reason="Pressure proxy was not computed for this snapshot." />
        ) : (
          <strong className="asst-num">{clamped.toFixed(0)}/100</strong>
        )}
      </div>
      <div
        className="asst-meter-track"
        role="img"
        aria-label={
          clamped === null
            ? `${label} not computed`
            : `${label} ${clamped.toFixed(0)} of 100`
        }
      >
        {clamped !== null && (
          <span
            className={`asst-meter-fill asst-meter-${tone}`}
            style={{ width: `${clamped}%` }}
          />
        )}
      </div>
    </div>
  );
}

export interface CompanyReportProps {
  symbol: string;
  fallbackName: string | null;
  fallbackSector: string | null;
  decision: DecisionDetailResponse | null;
  decisionLoading: boolean;
  decisionError: string | null;
  fundamental: FundamentalDetailResponse | null;
  fundamentalLoading: boolean;
  fundamentalError: string | null;
  stock: IntelligenceStockDetail | null;
  stockLoading: boolean;
  stockError: string | null;
  boardRow: BoardRow | null;
  overviewStock: IntelligenceStockSummary | null;
  overviewCompany: FundamentalCompany | null;
  alerts: IntelligenceAlertItem[];
  alertsLoading: boolean;
  alertsError: string | null;
  latestSession: string | null;
  onRetryDecision: () => void;
  onRetryFundamental: () => void;
  onRetryStock: () => void;
  onRetryAlerts: () => void;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

/**
 * One-screen Company Report assembled from /api/intelligence/decision,
 * /api/intelligence/fundamental and /api/intelligence/stock, with clearly
 * labelled board/overview fallbacks when an endpoint is unavailable.
 */
export function CompanyReport({
  symbol,
  fallbackName,
  fallbackSector,
  decision,
  decisionLoading,
  decisionError,
  fundamental,
  fundamentalLoading,
  fundamentalError,
  stock,
  stockLoading,
  stockError,
  boardRow,
  overviewStock,
  overviewCompany,
  alerts,
  alertsLoading,
  alertsError,
  latestSession,
  onRetryDecision,
  onRetryFundamental,
  onRetryStock,
  onRetryAlerts,
  onSelectStock,
  onOpenSymbol,
  onNavigate,
}: CompanyReportProps) {
  const clean = normalizeSymbol(symbol);
  const name =
    decision?.name ??
    stock?.name ??
    boardRow?.name ??
    overviewCompany?.name ??
    fallbackName ??
    null;
  const sector =
    decision?.sector ??
    stock?.sector ??
    boardRow?.sector ??
    overviewCompany?.sector ??
    fallbackSector ??
    null;

  const decisionPlan = decision ? planFromDecision(decision) : null;
  const boardPlan = planFromBoardRow(boardRow);
  const overviewPlan = planFromOverviewStock(overviewStock);
  const stockPlan = planFromOverviewStock(stock);
  const usableBoardPlan =
    boardPlan && hasPlanLevels(boardPlan) ? boardPlan : null;
  const usableOverviewPlan =
    overviewPlan && hasPlanLevels(overviewPlan) ? overviewPlan : null;
  const usableStockPlan =
    stockPlan && hasPlanLevels(stockPlan) ? stockPlan : null;
  const useDecisionPlan =
    decisionPlan !== null && hasPlanLevels(decisionPlan);
  const planView: PlanView | null = useDecisionPlan
    ? decisionPlan
    : usableBoardPlan ??
      usableOverviewPlan ??
      usableStockPlan ??
      decisionPlan;
  const planLevels: AnswerPlanLevels = {
    entry: planView?.entry ?? "Unknown",
    stop: planView?.stop ?? "Unknown",
    targets: planView?.targets ?? [],
    riskReward: planView?.riskReward ?? "Unknown",
    strategy: planView?.strategy ?? null,
    stateLabel: planView?.stateLabel ?? null,
  };
  const planSource = useDecisionPlan
    ? "GET /api/intelligence/decision · summaryChain / swing.plan"
    : usableBoardPlan
      ? "Fallback: Decision Board row (decision detail unavailable or returned no plan levels)"
      : usableOverviewPlan
        ? "Fallback: overview topStocks row"
        : usableStockPlan
          ? "Fallback: stock detail row"
          : decisionPlan
            ? "GET /api/intelligence/decision · summaryChain / swing.plan (no entry/stop levels returned)"
            : null;

  const stateLabel =
    decision?.stateLabel ??
    boardRow?.stateLabel ??
    (stock ? stock.verdict : null) ??
    null;
  const state = decision?.state ?? boardRow?.state ?? null;
  const score = decision?.score ?? boardRow?.score ?? stock?.score ?? null;
  const verdict =
    decision?.verdict ?? boardRow?.verdict ?? stock?.verdict ?? null;
  const riskLevel =
    decision?.riskLevel ??
    boardRow?.riskLevel ??
    stock?.risk?.level ??
    "Unknown";
  const riskScore =
    decision?.riskScore ?? boardRow?.riskScore ?? stock?.risk?.score ?? null;
  const strategy =
    decision?.strategy ??
    boardRow?.strategy ??
    stock?.strategy ??
    planView?.strategy ??
    null;

  const marketSession = decision?.latestSession ?? latestSession ?? null;

  const fundamentalSource = fundamental ? "detail endpoint" : "overview fallback";

  const go = (path: string) => navigatePath(path, onNavigate);
  const statusBadge = (
    loaded: boolean,
    loading: boolean,
    error: string | null,
    label: string,
  ) => (
    <Badge tone={loaded ? "good" : error ? "warn" : "neutral"}>
      {label}:{" "}
      {loaded
        ? "loaded"
        : loading
          ? "loading"
          : error
            ? isNotFoundError(error)
              ? "404"
              : "error"
            : "pending"}
    </Badge>
  );

  return (
    <Card
      className="asst-report"
      title={`Company Report — ${clean}`}
      subtitle={`${name ?? "Unknown name"}${sector ? ` · ${sector}` : ""} · stored EOD data only`}
    >
      <div className="asst-report-body">
        <div className="asst-report-toolbar">
          <div className="asst-report-badges">
            {stateLabel && (
              <Badge
                tone={state ? stateTone(state) : verdictTone(stateLabel)}
                title="Decision state from stored rules"
              >
                {stateLabel}
              </Badge>
            )}
            {verdict && (
              <Badge tone={verdictTone(verdict)} title="Stored verdict">
                {verdict}
              </Badge>
            )}
            <Badge tone={riskTone(riskLevel)} title="Stored risk level">
              Risk: {riskLevel}
              {riskScore !== null && Number.isFinite(riskScore)
                ? ` (${Math.round(riskScore)}/100)`
                : ""}
            </Badge>
            {score !== null && (
              <Badge tone="neutral" title="Stored rule-based score">
                Score {Math.round(score)}/100
              </Badge>
            )}
            {strategy && <Badge tone="info">Strategy: {strategy}</Badge>}
            {marketSession && (
              <Badge tone="neutral">EOD session {marketSession}</Badge>
            )}
          </div>
          <div className="asst-report-source-status">
            {statusBadge(
              decision !== null,
              decisionLoading,
              decisionError,
              "Decision",
            )}
            {statusBadge(
              fundamental !== null,
              fundamentalLoading,
              fundamentalError,
              "Fundamental",
            )}
            {statusBadge(stock !== null, stockLoading, stockError, "Stock")}
          </div>
        </div>

        <div className="asst-report-links">
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => onOpenSymbol(clean)}
          >
            Open chart
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => onSelectStock(clean)}
          >
            Stock detail
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => go(`/company/${encodeURIComponent(clean)}`)}
          >
            Company page
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() => go("/fundamentals")}
          >
            Fundamentals panel
          </button>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={() =>
              go(journalPath(clean, decision?.swing?.journalLink))
            }
          >
            Journal
          </button>
        </div>

        <p className="asst-report-strip" role="note">
          <strong>Rule-based derived data; not advice; no order is placed.</strong>{" "}
          Any trade requires your manual action outside this app. Missing
          inputs stay Unknown — never estimated.
        </p>

        <div className="asst-report-grid">
          {/* ---------------------------------------------------- market status */}
          <section className="asst-rpanel" aria-label="Market status">
            <h3>Market status</h3>
            {stock ? (
              <>
                <div className="asst-kv-grid">
                  <div>
                    <span>Last price</span>
                    <strong className="asst-num">
                      {stock.price !== null ? (
                        priceText(stock.price)
                      ) : (
                        <Unknown reason="No stored last price in the stock detail." />
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Session change</span>
                    <strong>
                      {stock.changePercent !== null ? (
                        <Delta value={stock.changePercent} />
                      ) : (
                        <Unknown reason="No stored session change." />
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Status</span>
                    <strong>
                      <Badge tone={statusTone(stock.status)}>
                        {stock.status}
                      </Badge>
                    </strong>
                  </div>
                  <div>
                    <span>RSI 14</span>
                    <strong className="asst-num">
                      {stock.rsi !== null ? stock.rsi.toFixed(1) : (
                        <Unknown reason="RSI was not computed for this symbol." />
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Vol vs 20-session avg</span>
                    <strong className="asst-num">
                      {stock.volumeRatio !== null ? (
                        ratioText(stock.volumeRatio)
                      ) : stock.volumeVsAverage !== null ? (
                        ratioText(stock.volumeVsAverage)
                      ) : (
                        <Unknown reason="Volume ratio was not computed." />
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Holding horizon</span>
                    <strong>{stock.holdingPeriod}</strong>
                  </div>
                </div>
                {stock.priceVolume && (
                  <p className="asst-note">
                    <strong>Price/volume:</strong> {stock.priceVolume.label} —{" "}
                    {stock.priceVolume.conclusion}
                  </p>
                )}
                {stock.valuation?.note && (
                  <p className="asst-note">
                    <strong>Valuation read:</strong> {stock.valuation.label} ·{" "}
                    {stock.valuation.note}
                  </p>
                )}
              </>
            ) : stockLoading ? (
              <Spinner label="Loading stock detail" />
            ) : (
              <>
                {stockError && (
                  <SourceErrorLine
                    label="Stock detail"
                    endpoint={`/api/intelligence/stock?symbol=${clean}`}
                    error={stockError}
                    onRetry={onRetryStock}
                  />
                )}
                {boardRow ? (
                  <div className="asst-kv-grid">
                    <div>
                      <span>Board price (fallback)</span>
                      <strong className="asst-num">
                        {boardRow.price !== null ? (
                          priceText(boardRow.price)
                        ) : (
                          <Unknown reason="No board price." />
                        )}
                      </strong>
                    </div>
                    <div>
                      <span>Board change</span>
                      <strong>
                        {boardRow.changePercent !== null ? (
                          <Delta value={boardRow.changePercent} />
                        ) : (
                          <Unknown reason="No stored change." />
                        )}
                      </strong>
                    </div>
                    <div>
                      <span>Board state</span>
                      <strong>
                        <Badge tone={stateTone(boardRow.state)}>
                          {boardRow.stateLabel}
                        </Badge>
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="asst-muted small">
                    Market status is unavailable: price, RSI and volume need{" "}
                    <code>/api/intelligence/stock</code>. Nothing is estimated.
                  </p>
                )}
              </>
            )}
          </section>

          {/* ---------------------------------------------------- strategy & plan */}
          <section className="asst-rpanel" aria-label="Strategy and plan">
            <h3>Strategy matched &amp; plan levels</h3>
            {decision ? (
              <p className="asst-panel-sub">
                <Badge tone={stateTone(decision.state)}>
                  {decision.stateLabel}
                </Badge>{" "}
                {decision.stateReason}
              </p>
            ) : decisionLoading ? (
              <div className="asst-inline-loading">
                <Spinner label="Loading decision detail" />
                {planSource && (
                  <p className="asst-muted small">
                    Showing {planSource} until the decision detail arrives.
                  </p>
                )}
              </div>
            ) : decisionError ? (
              <SourceErrorLine
                label="Decision detail"
                endpoint={`/api/intelligence/decision?symbol=${clean}`}
                error={decisionError}
                onRetry={onRetryDecision}
              />
            ) : null}
            {planSource && (
              <p className="asst-plan-source">
                Plan source: {planSource}
                {decisionError ? " (decision endpoint unavailable)" : ""}
              </p>
            )}
            <PlanGrid levels={planLevels} />
            {decision?.swing?.plan?.basis && (
              <p className="asst-note">
                <strong>Swing plan basis:</strong> {decision.swing.plan.basis}
              </p>
            )}
            {decision?.swing?.note && (
              <p className="asst-note">
                <strong>Journal note:</strong> {decision.swing.note}
              </p>
            )}
            {decision && safeArray(decision.summaryChain).length > 0 && (
              <details className="asst-details">
                <summary>
                  Client summary chain ({safeArray(decision.summaryChain).length})
                </summary>
                <dl className="asst-chain-grid">
                  {safeArray(decision.summaryChain).map((item, index) => (
                    <div key={`${item.key}-${index}`}>
                      <dt>{item.label || item.key}</dt>
                      <dd>{item.value || "Unknown"}</dd>
                    </div>
                  ))}
                </dl>
              </details>
            )}
            {decision && safeArray(decision.chartStrategies).length > 0 && (
              <details className="asst-details">
                <summary>
                  Chart strategy confluences (
                  {safeArray(decision.chartStrategies).filter((item) => item.status !== "none").length}{" "}
                  active)
                </summary>
                <ul className="asst-compact-list">
                  {safeArray(decision.chartStrategies).map((item, index) => (
                    <li key={`${item.id}-${index}`}>
                      <strong>{item.label}</strong>{" "}
                      <Badge
                        tone={
                          item.status === "detected"
                            ? "good"
                            : item.status === "watch"
                              ? "warn"
                              : "neutral"
                        }
                      >
                        {item.status}
                      </Badge>{" "}
                      <span className="asst-muted small">
                        {item.side} · Entry{" "}
                        {item.entry !== null
                          ? priceText(item.entry)
                          : "Unknown"}{" "}
                        · Stop{" "}
                        {item.stop !== null ? priceText(item.stop) : "Unknown"}
                        {item.note ? ` — ${item.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {decision && safeArray(decision.swing?.horizons).length > 0 && (
              <details className="asst-details">
                <summary>Swing horizons (3 / 5 / 7 / 10 sessions)</summary>
                <ul className="asst-compact-list">
                  {safeArray(decision.swing.horizons).map((horizon) => (
                    <li key={horizon.sessions}>
                      <strong>{horizon.label}</strong>{" "}
                      <Badge
                        tone={
                          horizon.status === "eligible"
                            ? "good"
                            : horizon.status === "waiting"
                              ? "warn"
                              : "neutral"
                        }
                      >
                        {horizon.status}
                      </Badge>{" "}
                      <span className="asst-muted small">
                        Expiry {horizon.expiryDate ?? "Unknown"} · Remaining{" "}
                        {horizon.sessionsRemaining !== null
                          ? `${horizon.sessionsRemaining} sessions`
                          : "Unknown"}
                        {horizon.note ? ` — ${horizon.note}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
            {!planSource && !decisionLoading && (
              <p className="asst-muted small">
                No stored plan rows were available for {clean}. Entry, stop and
                targets stay Unknown.
              </p>
            )}
          </section>

          {/* ---------------------------------------------------- score, risk */}
          <section className="asst-rpanel" aria-label="Score, state and risk">
            <h3>Score, state &amp; risk</h3>
            <div className="asst-kv-grid">
              <div>
                <span>Decision state</span>
                <strong>
                  {stateLabel ? (
                    <Badge
                      tone={state ? stateTone(state) : verdictTone(stateLabel)}
                    >
                      {stateLabel}
                    </Badge>
                  ) : (
                    <Unknown reason="No decision state or board row was available." />
                  )}
                </strong>
              </div>
              <div>
                <span>Score</span>
                <strong className="asst-num">
                  {score !== null && Number.isFinite(score)
                    ? `${Math.round(score)}/100`
                    : "Unknown"}
                </strong>
              </div>
              <div>
                <span>Risk level</span>
                <strong>
                  <Badge tone={riskTone(riskLevel)}>{riskLevel}</Badge>
                </strong>
              </div>
              <div>
                <span>Risk score</span>
                <strong className="asst-num">
                  {riskScore !== null && Number.isFinite(riskScore) ? (
                    `${Math.round(riskScore)}/100`
                  ) : (
                    <Unknown reason="Risk score was not computed; Unknown is never treated as Low." />
                  )}
                </strong>
              </div>
              <div>
                <span>Verdict</span>
                <strong>
                  {verdict ? (
                    <Badge tone={verdictTone(verdict)}>{verdict}</Badge>
                  ) : (
                    <Unknown reason="No stored verdict." />
                  )}
                </strong>
              </div>
              <div>
                <span>Side</span>
                <strong>
                  {decision?.side ?? boardRow?.side ?? stock?.side ?? (
                    <Unknown reason="No stored side." />
                  )}
                </strong>
              </div>
            </div>
            {decision?.stateReason && (
              <p className="asst-note">
                <strong>Why this state:</strong> {decision.stateReason}
              </p>
            )}
            {stock ? (
              safeArray(stock.risk?.categories).length > 0 && (
                <details className="asst-details" open>
                  <summary>
                    Risk categories (
                    {safeArray(stock.risk.categories).length})
                  </summary>
                  <ul className="asst-risk-list">
                    {safeArray(stock.risk.categories).map((category) => (
                      <li key={category.key}>
                        <div className="asst-risk-head">
                          <span>{category.label}</span>
                          <Badge tone={riskTone(category.level)}>
                            {category.level}
                          </Badge>
                        </div>
                        <span className="asst-muted small">
                          {category.score !== null &&
                          Number.isFinite(category.score)
                            ? `${Math.round(category.score)}/100 · `
                            : ""}
                          {category.note}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              )
            ) : stockLoading ? (
              <Spinner label="Loading risk categories" />
            ) : stockError ? (
              <p className="asst-muted small">
                Per-category risk breakdown needs{" "}
                <code>/api/intelligence/stock</code>; only the overall risk
                read above is shown.
              </p>
            ) : null}
            {stock?.invalidation && (
              <p className="asst-note">
                <strong>Invalidation:</strong> {stock.invalidation}
              </p>
            )}
          </section>

          {/* ---------------------------------------------------- smart money */}
          <section className="asst-rpanel" aria-label="Smart money detections">
            <h3>Smart money detections</h3>
            {decision ? (
              (() => {
                const items = safeArray(decision.smartMoney);
                const detected = items.filter(
                  (item) => item.status === "detected",
                );
                const watch = items.filter((item) => item.status === "watch");
                const absent = items.filter((item) => item.status === "absent");
                const active = [...detected, ...watch];
                const summary = decision.smartMoneySummary;
                return (
                  <>
                    <div className="asst-pill-row">
                      <Badge tone="good">
                        Detected{" "}
                        {summary?.detected != null
                          ? summary.detected
                          : detected.length}
                      </Badge>
                      <Badge tone="warn">
                        Watch{" "}
                        {summary?.watch != null
                          ? summary.watch
                          : watch.length}
                      </Badge>
                      <Badge tone="neutral">Absent {absent.length}</Badge>
                      <Badge tone="neutral">
                        Checked {items.length}/12
                      </Badge>
                      {safeArray(decision.supplyDemandBases).length > 0 && (
                        <Badge tone="info">
                          S/D bases {safeArray(decision.supplyDemandBases).length}
                        </Badge>
                      )}
                      <Badge tone="neutral">
                        Reversals: {decision.reversalSummary?.confirmed ?? 0}{" "}
                        confirmed, {decision.reversalSummary?.watch ?? 0} watch
                      </Badge>
                    </div>
                    {active.length > 0 ? (
                      <ul className="asst-sm-list">
                        {active.map((item, index) => (
                          <li
                            className="asst-sm-item"
                            key={`${item.id}-${index}`}
                          >
                            <div className="asst-sm-head">
                              <strong>{item.label}</strong>
                              <span className="asst-sm-badges">
                                <Badge
                                  tone={detectionStatusTone(item.status)}
                                >
                                  {item.status}
                                </Badge>
                                <Badge tone={biasTone(item.bias)}>
                                  {item.bias}
                                </Badge>
                              </span>
                            </div>
                            <p className="asst-sm-evidence">
                              {item.evidence?.trim() ||
                                item.note?.trim() ||
                                "No evidence text supplied."}
                            </p>
                            <p className="asst-sm-meta">
                              {item.date ?? "Date Unknown"}
                              {item.price !== null
                                ? ` · Rs ${priceText(item.price)}`
                                : ""}
                              {item.confidence !== null
                                ? ` · Confidence ${numText(item.confidence, 0)}`
                                : ""}
                            </p>
                            {item.note &&
                              item.note.trim() !== item.evidence?.trim() && (
                                <p className="asst-sm-note">{item.note}</p>
                              )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="asst-muted small">
                        No stored smart-money checks are detected or on watch
                        for this symbol; absent checks are not treated as
                        evidence.
                      </p>
                    )}
                    {absent.length > 0 && (
                      <details className="asst-details">
                        <summary>
                          Absent checks ({absent.length})
                        </summary>
                        <ul className="asst-compact-list">
                          {absent.map((item, index) => (
                            <li key={`${item.id}-${index}`}>
                              <strong>{item.label}</strong>{" "}
                              <span className="asst-muted small">
                                {item.note || item.evidence || "No detection."}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                    {safeArray(decision.supplyDemandBases).length > 0 && (
                      <details className="asst-details">
                        <summary>
                          Supply / demand bases (
                          {safeArray(decision.supplyDemandBases).length})
                        </summary>
                        <ul className="asst-compact-list">
                          {safeArray(decision.supplyDemandBases).map(
                            (base, index) => (
                              <li key={`${base.id}-${index}`}>
                                <strong>
                                  {base.label ||
                                    base.id.toUpperCase()}
                                </strong>{" "}
                                <Badge tone={biasTone(base.bias)}>
                                  {base.bias}
                                </Badge>{" "}
                                <span className="asst-muted small">
                                  Zone {priceText(base.low)} –{" "}
                                  {priceText(base.high)} ·{" "}
                                  {base.date ?? "Date Unknown"} ·{" "}
                                  {base.note}
                                </span>
                              </li>
                            ),
                          )}
                        </ul>
                      </details>
                    )}
                    {safeArray(decision.reversals).filter(
                      (item) => item.status !== "none",
                    ).length > 0 && (
                      <details className="asst-details">
                        <summary>
                          Reversal signals (
                          {
                            safeArray(decision.reversals).filter(
                              (item) => item.status !== "none",
                            ).length
                          }
                          )
                        </summary>
                        <ul className="asst-compact-list">
                          {safeArray(decision.reversals)
                            .filter((item) => item.status !== "none")
                            .map((item, index) => (
                              <li key={`${item.id}-${index}`}>
                                <strong>{item.label}</strong>{" "}
                                <Badge tone={reversalStatusTone(item.status)}>
                                  {item.status}
                                </Badge>{" "}
                                <Badge tone={biasTone(item.bias)}>
                                  {item.bias}
                                </Badge>{" "}
                                <span className="asst-muted small">
                                  {item.date ?? "Date Unknown"}
                                  {item.note ? ` — ${item.note}` : ""}
                                </span>
                              </li>
                            ))}
                        </ul>
                      </details>
                    )}
                    {safeArray(decision.unavailable).length > 0 && (
                      <p className="asst-muted small">
                        {safeArray(decision.unavailable).length} detection
                        inputs are flagged unavailable in the decision
                        response (listed below).
                      </p>
                    )}
                  </>
                );
              })()
            ) : decisionLoading ? (
              <Spinner label="Loading smart money detections" />
            ) : (
              <>
                {decisionError && (
                  <SourceErrorLine
                    label="Decision detail"
                    endpoint={`/api/intelligence/decision?symbol=${clean}`}
                    error={decisionError}
                    onRetry={onRetryDecision}
                  />
                )}
                {boardRow ? (
                  <p className="asst-note">
                    <strong>Board fallback:</strong> smart-money flag{" "}
                    <Badge
                      tone={
                        boardRow.smartMoney === "High"
                          ? "good"
                          : boardRow.smartMoney === "Medium"
                            ? "info"
                            : "neutral"
                      }
                    >
                      {boardRow.smartMoney}
                    </Badge>{" "}
                    · breakout {boardRow.breakout}. The 12-item detection grid
                    needs <code>/api/intelligence/decision</code>.
                  </p>
                ) : (
                  <p className="asst-muted small">
                    Smart-money detections are unavailable; no detector results
                    are invented.
                  </p>
                )}
              </>
            )}
          </section>

          {/* ---------------------------------------------------- fundamentals */}
          <section className="asst-rpanel" aria-label="Fundamentals">
            <h3>Fundamentals</h3>
            {fundamental ? (
              (() => {
                const val = fundamental.valuation;
                const roe =
                  val?.roe !== null &&
                  val?.roe !== undefined &&
                  Number.isFinite(val.roe)
                    ? `${numText(val.roe, 1)}%`
                    : null;
                const band =
                  val?.fairValueLow !== null &&
                  val?.fairValueLow !== undefined &&
                  val?.fairValueHigh !== null &&
                  val?.fairValueHigh !== undefined
                    ? `Rs ${priceText(val.fairValueLow)} – ${priceText(val.fairValueHigh)}`
                    : null;
                const growth = fundamental.growth;
                const flags = safeArray(fundamental.flags);
                const redFlags = safeArray(fundamental.redFlags);
                return (
                  <>
                    <div className="asst-pill-row">
                      <Badge tone={ratingTone(fundamental.rating)}>
                        Rating: {fundamental.rating}
                      </Badge>
                      <Badge tone="neutral">
                        Score{" "}
                        {fundamental.fundamentalScore !== null
                          ? `${Math.round(fundamental.fundamentalScore)}/100`
                          : "Unknown"}
                      </Badge>
                      <Badge tone="neutral">
                        Coverage {coverageText(fundamental.coverage)}
                      </Badge>
                      <Badge tone={valuationTone(val?.label ?? "Unknown")}>
                        Valuation: {val?.label ?? "Unknown"}
                      </Badge>
                      <Badge tone={bonusTone(fundamental.bonus?.capacity ?? "Unknown")}>
                        Bonus capacity: {fundamental.bonus?.capacity ?? "Unknown"}
                      </Badge>
                    </div>
                    <div className="asst-kv-grid">
                      <div>
                        <span>P/E</span>
                        <strong className="asst-num">
                          {ratioText(val?.pe)}
                        </strong>
                      </div>
                      <div>
                        <span>P/B</span>
                        <strong className="asst-num">
                          {ratioText(val?.pb)}
                        </strong>
                      </div>
                      <div>
                        <span>ROE</span>
                        <strong className="asst-num">
                          {roe ?? (
                            <Unknown reason="ROE not stored for this snapshot." />
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>EPS</span>
                        <strong className="asst-num">
                          {val?.eps !== null &&
                          val?.eps !== undefined &&
                          Number.isFinite(val.eps) ? (
                            `Rs ${priceText(val.eps)}`
                          ) : (
                            <Unknown reason="EPS not stored for this snapshot." />
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>Sector median P/E · P/B</span>
                        <strong className="asst-num">
                          {ratioText(val?.sectorPe)} · {ratioText(val?.sectorPb)}
                        </strong>
                      </div>
                      <div>
                        <span>Indicative fair-value band</span>
                        <strong className="asst-num">
                          {band ?? (
                            <Unknown reason="Fair-value band not derivable from stored ratios; not estimated." />
                          )}
                        </strong>
                      </div>
                      <div>
                        <span>Dividend</span>
                        <strong className="asst-num">
                          {fundamental.dividend?.percent !== null &&
                          fundamental.dividend?.percent !== undefined
                            ? `${numText(fundamental.dividend.percent, 2)}%`
                            : "Unknown"}
                          {fundamental.dividend?.yieldPct !== null &&
                          fundamental.dividend?.yieldPct !== undefined
                            ? ` · yield ${numText(fundamental.dividend.yieldPct, 2)}%`
                            : ""}
                        </strong>
                      </div>
                      <div>
                        <span>Bonus percent (stored)</span>
                        <strong className="asst-num">
                          {fundamental.bonus?.percent !== null &&
                          fundamental.bonus?.percent !== undefined
                            ? `${numText(fundamental.bonus.percent, 2)}%`
                            : "Unknown"}
                        </strong>
                      </div>
                    </div>
                    {val?.note && (
                      <p className="asst-note">
                        <strong>Valuation note:</strong> {val.note}
                      </p>
                    )}
                    {fundamental.bonus?.basis && (
                      <p className="asst-note">
                        <strong>Bonus capacity basis:</strong>{" "}
                        {fundamental.bonus.basis}
                      </p>
                    )}
                    <p className="asst-note">
                      <strong>Growth comparison:</strong>{" "}
                      {growth?.available ? (
                        <>
                          EPS growth{" "}
                          {growth.epsGrowthPct !== null
                            ? `${pctText(growth.epsGrowthPct)}`
                            : "Unknown"}{" "}
                          · Net-profit growth{" "}
                          {growth.netProfitGrowthPct !== null
                            ? `${pctText(growth.netProfitGrowthPct)}`
                            : "Unknown"}{" "}
                          {growth.basis ? `— ${growth.basis}` : ""}
                        </>
                      ) : (
                        <>
                          Unavailable — no comparable FY pair stored.
                          {growth?.basis ? ` ${growth.basis}` : ""}
                        </>
                      )}
                    </p>
                    {flags.length > 0 && (
                      <div className="asst-flags">
                        {flags.map((flag, index) => (
                          <Badge
                            key={`${flag.id}-${index}`}
                            tone={
                              flag.tone === "good"
                                ? "good"
                                : flag.tone === "warn"
                                  ? "warn"
                                  : flag.tone === "bad"
                                    ? "bad"
                                    : "info"
                            }
                          >
                            {flag.label}
                          </Badge>
                        ))}
                      </div>
                    )}
                    {redFlags.length > 0 && (
                      <div className="asst-redflags">
                        <strong>Red flags</strong>
                        <ul>
                          {redFlags.map((flag, index) => (
                            <li key={`${flag.id}-${index}`}>
                              <Badge
                                tone={flag.tone === "bad" ? "bad" : "warn"}
                              >
                                {flag.label}
                              </Badge>{" "}
                              <span className="asst-muted small">
                                {flag.detail}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {safeArray(fundamental.unavailable).length > 0 && (
                      <p className="asst-muted small">
                        {safeArray(fundamental.unavailable).length} fundamental
                        inputs are flagged unavailable (listed below); they
                        reduce coverage instead of being estimated.
                      </p>
                    )}
                  </>
                );
              })()
            ) : fundamentalLoading ? (
              <Spinner label="Loading fundamentals" />
            ) : (
              <>
                {fundamentalError && (
                  <SourceErrorLine
                    label="Fundamental detail"
                    endpoint={`/api/intelligence/fundamental?symbol=${clean}`}
                    error={fundamentalError}
                    onRetry={onRetryFundamental}
                  />
                )}
                {overviewCompany ? (
                  <div className="asst-pill-row">
                    <Badge tone={ratingTone(overviewCompany.rating)}>
                      {overviewCompany.rating}
                    </Badge>
                    <Badge tone="neutral">
                      Score{" "}
                      {overviewCompany.fundamentalScore !== null
                        ? `${Math.round(overviewCompany.fundamentalScore)}/100`
                        : "Unknown"}
                    </Badge>
                    <Badge tone={valuationTone(overviewCompany.valuation?.label ?? "Unknown")}>
                      Valuation: {overviewCompany.valuation?.label ?? "Unknown"}
                    </Badge>
                    <Badge tone={bonusTone(overviewCompany.bonus?.capacity ?? "Unknown")}>
                      Bonus capacity: {overviewCompany.bonus?.capacity ?? "Unknown"}
                    </Badge>
                    <span className="asst-muted small">
                      Fallback from <code>/api/intelligence/fundamentals</code>{" "}
                      companies list (detail unavailable).
                    </span>
                  </div>
                ) : (
                  <p className="asst-muted small">
                    Fundamentals are unavailable ({fundamentalSource}); no
                    ratios or ratings are invented.
                  </p>
                )}
              </>
            )}
          </section>

          {/* ---------------------------------------------------- large trades & pressure */}
          <section className="asst-rpanel" aria-label="Large trades and pressure proxy">
            <h3>Large trades &amp; buy/sell pressure proxy</h3>
            {stock ? (
              <>
                <div className="asst-pill-row">
                  <Badge
                    tone={
                      stock.largeTrade === "High"
                        ? "warn"
                        : "neutral"
                    }
                  >
                    Large trades: {stock.largeTrade}
                  </Badge>
                  <Badge tone="neutral">
                    Volume vs avg{" "}
                    {stock.volumeRatio !== null
                      ? ratioText(stock.volumeRatio)
                      : stock.volumeVsAverage !== null
                        ? ratioText(stock.volumeVsAverage)
                        : "Unknown"}
                  </Badge>
                </div>
                <p className="asst-note">
                  <strong>Floorsheet context:</strong>{" "}
                  {stock.largeTrade === "Unknown"
                    ? "No stored floorsheet rows were available for this symbol — large trades stay Unknown and are not estimated."
                    : "Derived from stored floorsheet trade sizes for the latest session, not live tape."}{" "}
                  {LARGE_TRADE_HINT}
                </p>
                <div className="asst-pressure">
                  <PressureMeter
                    label="Buy pressure proxy"
                    value={stock.buyPressure}
                    tone="good"
                  />
                  <PressureMeter
                    label="Sell pressure proxy"
                    value={stock.sellPressure}
                    tone="bad"
                  />
                </div>
                <div className="asst-kv-grid">
                  <div>
                    <span>Order imbalance proxy</span>
                    <strong className="asst-num">
                      {stock.orderImbalance !== null ? (
                        `${stock.orderImbalance >= 0 ? "+" : ""}${numText(stock.orderImbalance, 0)} (−100 sell … +100 buy)`
                      ) : (
                        <Unknown reason="Order imbalance proxy not computed for this snapshot." />
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Volume vs 20-session average</span>
                    <strong className="asst-num">
                      {stock.volumeVsAverage !== null
                        ? ratioText(stock.volumeVsAverage)
                        : "Unknown"}
                    </strong>
                  </div>
                </div>
                <p className="asst-note">
                  EOD proxy from the last stored candle's close location in its
                  high–low range, volume versus average, and turnover
                  direction. No live order book, depth, bid/ask or order
                  cancellation is used.
                </p>
              </>
            ) : stockLoading ? (
              <Spinner label="Loading trade and pressure context" />
            ) : (
              <>
                {stockError && (
                  <SourceErrorLine
                    label="Stock detail"
                    endpoint={`/api/intelligence/stock?symbol=${clean}`}
                    error={stockError}
                    onRetry={onRetryStock}
                  />
                )}
                <p className="asst-muted small">
                  Large-trade flags and pressure proxies require{" "}
                  <code>/api/intelligence/stock?symbol={clean}</code> and stay
                  Unknown until it loads.
                </p>
              </>
            )}
          </section>

          {/* ---------------------------------------------------- alerts */}
          <section className="asst-rpanel" aria-label="Alerts">
            <h3>Alerts</h3>
            {alertsLoading && alerts.length === 0 ? (
              <Spinner label="Loading alerts" />
            ) : alertsError && alerts.length === 0 ? (
              <Notice tone="warn">
                Alerts could not be loaded: {alertsError}{" "}
                <button type="button" className="linklike" onClick={onRetryAlerts}>
                  Retry
                </button>
              </Notice>
            ) : alerts.length > 0 ? (
              <ul className="asst-alert-list">
                {alerts.map((alert) => (
                  <li
                    className={`asst-alert asst-alert-${alert.tone}`}
                    key={alert.id}
                  >
                    <div className="asst-alert-head">
                      <strong>{alert.title}</strong>
                      <span className="asst-alert-meta">
                        <Badge tone="neutral">{alert.category}</Badge>
                        <Badge tone="neutral">{alert.type}</Badge>
                        {alert.date && <span>{alert.date}</span>}
                      </span>
                    </div>
                    <p>{alert.detail}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="asst-muted small">
                No current stored alert for {clean} in this snapshot. Alerts are
                rule-based and do not replace official notices.
              </p>
            )}
            {alertsError && alerts.length > 0 && (
              <p className="asst-muted small">
                Refresh failed ({alertsError}); showing the last loaded stored
                alerts.{" "}
                <button type="button" className="linklike" onClick={onRetryAlerts}>
                  Retry
                </button>
              </p>
            )}
          </section>
        </div>

        <UnavailableBlock
          decision={decision}
          fundamental={fundamental}
          stock={stock}
          decisionError={decisionError}
          fundamentalError={fundamentalError}
          stockError={stockError}
        />
      </div>
    </Card>
  );
}

function UnavailableBlock({
  decision,
  fundamental,
  stock,
  decisionError,
  fundamentalError,
  stockError,
}: {
  decision: DecisionDetailResponse | null;
  fundamental: FundamentalDetailResponse | null;
  stock: IntelligenceStockDetail | null;
  decisionError: string | null;
  fundamentalError: string | null;
  stockError: string | null;
}) {
  const items: Array<{ feature: string; reason: string }> = [];
  const seen = new Set<string>();
  const add = (list: Array<{ feature: string; reason: string }> | null | undefined) => {
    for (const item of safeArray(list)) {
      const key = `${item.feature}\u0001${item.reason}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  };
  add(decision?.unavailable);
  add(stock?.unavailable);
  add(fundamental?.unavailable);
  if (decisionError) {
    items.push({
      feature: "Decision detail",
      reason: decisionError,
    });
  }
  if (fundamentalError) {
    items.push({
      feature: "Fundamental detail",
      reason: fundamentalError,
    });
  }
  if (stockError) {
    items.push({
      feature: "Stock detail",
      reason: stockError,
    });
  }
  return (
    <details className="asst-details asst-unavailable-block">
      <summary>
        <span>Data limits &amp; unavailable inputs</span>
        <span className="asst-count-pill">{items.length}</span>
      </summary>
      {items.length === 0 ? (
        <p className="asst-muted small">
          No unavailable inputs were flagged by the returned endpoints.
        </p>
      ) : (
        <ul className="asst-unavailable-list">
          {items.map((item, index) => (
            <li key={`${item.feature}-${index}`}>
              <strong>{item.feature}</strong>
              <span>{item.reason}</span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
