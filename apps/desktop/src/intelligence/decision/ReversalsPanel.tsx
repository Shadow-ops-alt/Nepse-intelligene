import { useEffect, useState } from "react";
import { Badge, Card, EmptyState, Notice, Spinner } from "../../components/ui";
import type {
  AnalysisTableRow,
  DecisionDetailResponse,
  ReversalSignal,
  SupplyDemandBase,
} from "./types";
import {
  useDecisionDetail,
  useSymbolOptions,
} from "./hooks";
import {
  BiasBadge,
  CountPills,
  Dash,
  DecisionDetailHeader,
  DetailErrorCard,
  DetailPrompt,
  PanelMasthead,
  PriceValue,
  ReversalStatusBadge,
  SmartMoneyStatusBadge,
  SummaryChainStrip,
  SymbolPicker,
  TextValue,
  UnavailableDisclosure,
  UnexpectedDetailCard,
} from "./parts";
import {
  ANALYSIS_COUNT,
  BASE_PATTERN_IDS,
  HONESTY_FOOTNOTE,
  REVERSAL_COUNT,
  SMART_MONEY_COUNT,
  biasTone,
  fmtConfidence,
  fmtCount,
  fmtPrice,
  normalizeSymbol,
  nonEmpty,
} from "./format";
import "./decision.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

export function ReversalsPanel({
  initialSymbol,
  onSelectStock,
  onOpenSymbol,
}: IntelligencePanelProps) {
  const [symbol, setSymbol] = useState(() =>
    normalizeSymbol(initialSymbol ?? ""),
  );

  useEffect(() => {
    const next = normalizeSymbol(initialSymbol ?? "");
    if (next) setSymbol(next);
  }, [initialSymbol]);

  const { options, note: optionsNote } = useSymbolOptions();
  const { state, detail } = useDecisionDetail(symbol);

  const pick = (raw: string) => {
    const next = normalizeSymbol(raw);
    if (!next) return;
    setSymbol(next);
    onSelectStock(next);
  };

  return (
    <div className="dec-page">
      <PanelMasthead
        eyebrow="AI PRO 2 · Reversals & Smart Money"
        title="Smart Money, Reversals & Supply / Demand"
        subtitle="All 12 Smart Money checks, the 15 Advanced Reversal checks and RBR / DBR / DBD / RBD base patterns for one stock — deterministic rules over stored EOD candles and floorsheet, not a forecast and not advice."
      >
        {detail ? (
          <Badge tone="info">
            EOD {nonEmpty(detail.latestSession) ?? "—"}
          </Badge>
        ) : null}
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={state.reload}
          disabled={!symbol || state.loading}
        >
          {state.loading && detail ? "Refreshing…" : "Refresh"}
        </button>
      </PanelMasthead>

      <Card
        title="Symbol selector"
        subtitle="Pick an active equity from the current board scan, or type its symbol."
      >
        <SymbolPicker
          symbol={symbol}
          options={options}
          note={optionsNote}
          onPick={pick}
        />
      </Card>

      {!symbol ? (
        <DetailPrompt>
          Search for a symbol or pick one above to view its Smart Money 12
          checks, Advanced Reversal 15 checks, supply/demand base patterns and
          AI Analysis table.
        </DetailPrompt>
      ) : null}

      {symbol && state.loading && !detail ? (
        <Card title={`Loading ${symbol}`} subtitle="Decision detail">
          <Spinner label={`Loading decision detail for ${symbol}`} />
        </Card>
      ) : null}

      {symbol && !detail && !state.loading && state.error ? (
        <DetailErrorCard
          symbol={symbol}
          error={state.error}
          onRetry={state.reload}
        />
      ) : null}

      {symbol && !detail && !state.loading && !state.error ? (
        <UnexpectedDetailCard symbol={symbol} onRetry={state.reload} />
      ) : null}

      {detail ? (
        <>
          {state.error ? (
            <Notice tone="error">
              Refresh failed: {state.error}{" "}
              <button type="button" className="linklike" onClick={state.reload}>
                Try again
              </button>
            </Notice>
          ) : null}

          <DecisionDetailHeader
            detail={detail}
            eyebrow="Reversals · rule-based detail"
            onOpenSymbol={onOpenSymbol}
          />

          <SummaryChainStrip chain={detail.summaryChain} />

          <AnalysisTableCard rows={detail.analysisTable} />

          <SmartMoneySection detail={detail} />

          <ReversalSection detail={detail} />

          <SupplyDemandSection
            bases={detail.supplyDemandBases}
            symbol={normalizeSymbol(detail.symbol)}
          />

          <UnavailableDisclosure unavailable={detail.unavailable} />

          <p className="dec-footnote">{HONESTY_FOOTNOTE}</p>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- AI analysis table

function AnalysisTableCard({ rows }: { rows: AnalysisTableRow[] }) {
  const items = Array.isArray(rows) ? rows : [];
  return (
    <Card
      title="AI Analysis table"
      subtitle="Rule-based reads — deterministic from stored EOD candles and fundamentals, not a forecast"
      action={
        <Badge tone="neutral">
          {items.length} of {ANALYSIS_COUNT} rows
        </Badge>
      }
    >
      {items.length === 0 ? (
        <p className="dec-muted small">
          No AI analysis rows were returned for this symbol.
        </p>
      ) : (
        <>
          {items.length !== ANALYSIS_COUNT ? (
            <Notice tone="info">
              The response returned {items.length} analysis rows; the contract
              expects {ANALYSIS_COUNT}. Rows are shown as returned — none are
              invented.
            </Notice>
          ) : null}
          <div className="dec-table-wrap dec-analysis-wrap">
            <table className="table dec-analysis-table">
              <thead>
                <tr>
                  <th scope="col">Analysis item</th>
                  <th scope="col">Read</th>
                  <th scope="col">Basis / rule note</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, index) => (
                  <tr key={`${row.key}-${index}`}>
                    <th scope="row" className="dec-analysis-label">
                      <strong>{nonEmpty(row.label) ?? row.key}</strong>
                      <span className="dec-code">{row.key}</span>
                    </th>
                    <td data-label="Read">
                      <span className={`dec-read-pill dec-tone-${row.tone}`}>
                        {nonEmpty(row.value) ?? (
                          <Dash why="No read value was returned for this analysis item." />
                        )}
                      </span>
                    </td>
                    <td data-label="Basis / note" className="dec-note-cell">
                      {nonEmpty(row.note) ?? (
                        <Dash why="No basis note was returned for this analysis row." />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      <p className="dec-card-note">
        Tones describe the rule read (good / info / warn / bad / neutral). They
        are not forecasts and do not imply probability of profit.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- Smart Money 12

function SmartMoneySection({ detail }: { detail: DecisionDetailResponse }) {
  const items = Array.isArray(detail.smartMoney) ? detail.smartMoney : [];
  const computedDetected = items.filter(
    (item) => item.status === "detected",
  ).length;
  const computedWatch = items.filter((item) => item.status === "watch").length;
  const computedAbsent = items.filter((item) => item.status === "absent").length;

  const reported = detail.smartMoneySummary;
  const reportedDetected =
    typeof reported?.detected === "number" &&
    Number.isFinite(reported.detected)
      ? reported.detected
      : null;
  const reportedWatch =
    typeof reported?.watch === "number" && Number.isFinite(reported.watch)
      ? reported.watch
      : null;
  const summaryMismatch =
    (reportedDetected !== null && reportedDetected !== computedDetected) ||
    (reportedWatch !== null && reportedWatch !== computedWatch);

  return (
    <Card
      title="Smart Money Detection System"
      subtitle="All 12 client checks — detected / watch / absent from stored EOD candles and floorsheet. Rule hits, not live institutional orders."
      action={
        <Badge tone="neutral">
          {items.length} of {SMART_MONEY_COUNT} checks
        </Badge>
      }
    >
      <div className="dec-summary-row">
        <CountPills
          items={[
            {
              label: "Detected",
              value: reportedDetected ?? computedDetected,
              tone: "info",
              hint: "Rule status detected",
            },
            {
              label: "Watch",
              value: reportedWatch ?? computedWatch,
              tone: "warn",
              hint: "Rule status watch",
            },
            {
              label: "Absent",
              value: computedAbsent,
              tone: "neutral",
              hint: "Counted from the returned detection rows",
            },
          ]}
        />
        <span className="dec-muted small">
          Counts from the rule checks returned for this symbol.
        </span>
      </div>

      {items.length > 0 && items.length !== SMART_MONEY_COUNT ? (
        <Notice tone="info">
          The response returned {items.length} smart-money checks; the contract
          expects {SMART_MONEY_COUNT}. Check rows are shown as returned.
        </Notice>
      ) : null}
      {summaryMismatch ? (
        <Notice tone="warn">
          The returned summary counts differ from the detection rows; the
          counts above are taken from the returned checks.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <p className="dec-muted small">
          No smart-money checks were returned for this symbol.
        </p>
      ) : (
        <div className="dec-detect-grid">
          {items.map((item, index) => (
            <article
              key={`${item.id}-${index}`}
              className={`dec-detect-card ${
                item.status === "absent" ? "dec-item-absent" : ""
              }`}
            >
              <header className="dec-detect-head">
                <strong>{nonEmpty(item.label) ?? item.id}</strong>
                <SmartMoneyStatusBadge status={item.status} />
              </header>
              <div className="dec-detect-meta">
                <BiasBadge bias={item.bias} />
                <span className="dec-meta-pair">
                  <span>Date</span>
                  <strong>
                    <TextValue
                      value={item.date}
                      why="No detection date was stored for this rule."
                    />
                  </strong>
                </span>
                <span className="dec-meta-pair">
                  <span>Price</span>
                  <strong>
                    <PriceValue
                      value={item.price}
                      why="No stored price was attached to this detection."
                    />
                  </strong>
                </span>
                <span className="dec-meta-pair">
                  <span>Confidence</span>
                  <strong>
                    {item.confidence === null ||
                    !Number.isFinite(item.confidence) ? (
                      <Dash why="Confidence not computed for this rule." />
                    ) : (
                      fmtConfidence(item.confidence)
                    )}
                  </strong>
                </span>
              </div>
              <p className="dec-evidence-text">
                {nonEmpty(item.evidence) ??
                  "No evidence text was returned for this rule."}
              </p>
              {nonEmpty(item.note) ? (
                <p className="dec-item-note">{item.note}</p>
              ) : null}
            </article>
          ))}
        </div>
      )}

      <p className="dec-card-note">
        “Detected” means a deterministic rule condition was true on stored EOD
        candles or floorsheet rows. It is not a live order book, broker flow or
        execution instruction.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- Advanced Reversal 15

function ReversalSection({ detail }: { detail: DecisionDetailResponse }) {
  const items = Array.isArray(detail.reversals) ? detail.reversals : [];
  const computedConfirmed = items.filter(
    (item) => item.status === "confirmed",
  ).length;
  const computedWatch = items.filter((item) => item.status === "watch").length;
  const computedNone = items.filter((item) => item.status === "none").length;

  const reported = detail.reversalSummary;
  const reportedConfirmed =
    typeof reported?.confirmed === "number" &&
    Number.isFinite(reported.confirmed)
      ? reported.confirmed
      : null;
  const reportedWatch =
    typeof reported?.watch === "number" && Number.isFinite(reported.watch)
      ? reported.watch
      : null;
  const summaryMismatch =
    (reportedConfirmed !== null && reportedConfirmed !== computedConfirmed) ||
    (reportedWatch !== null && reportedWatch !== computedWatch);

  return (
    <Card
      title="Advanced Reversal Signal Engine"
      subtitle="All 15 client reversal checks — confirmed / watch / none from stored EOD candles and structure. Rule states, not reversal forecasts."
      action={
        <Badge tone="neutral">
          {items.length} of {REVERSAL_COUNT} checks
        </Badge>
      }
    >
      <div className="dec-summary-row">
        <CountPills
          items={[
            {
              label: "Confirmed",
              value: reportedConfirmed ?? computedConfirmed,
              tone: "info",
              hint: "Rule status confirmed",
            },
            {
              label: "Watch",
              value: reportedWatch ?? computedWatch,
              tone: "warn",
              hint: "Rule status watch",
            },
            {
              label: "None",
              value: computedNone,
              tone: "neutral",
              hint: "Counted from the returned reversal rows",
            },
          ]}
        />
        <span className="dec-muted small">
          Counts from the 15 checks returned for this symbol.
        </span>
      </div>

      {items.length > 0 && items.length !== REVERSAL_COUNT ? (
        <Notice tone="info">
          The response returned {items.length} reversal checks; the contract
          expects {REVERSAL_COUNT}. Check rows are shown as returned.
        </Notice>
      ) : null}
      {summaryMismatch ? (
        <Notice tone="warn">
          The returned summary counts differ from the reversal rows; the counts
          above are taken from the returned checks.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <p className="dec-muted small">
          No reversal checks were returned for this symbol.
        </p>
      ) : (
        <div className="dec-detect-grid">
          {items.map((item, index) => (
            <ReversalCard key={`${item.id}-${index}`} item={item} />
          ))}
        </div>
      )}

      <p className="dec-card-note">
        A confirmed or watch state means stored-candle rules agree, not that a
        reversal will happen. Bias (bullish / bearish / neutral) describes the
        rule direction only.
      </p>
    </Card>
  );
}

function ReversalCard({ item }: { item: ReversalSignal }) {
  const triggers = Array.isArray(item.triggers) ? item.triggers : [];
  return (
    <article
      className={`dec-detect-card ${
        item.status === "none" ? "dec-item-absent" : ""
      }`}
    >
      <header className="dec-detect-head">
        <strong>{nonEmpty(item.label) ?? item.id}</strong>
        <ReversalStatusBadge status={item.status} />
      </header>
      <div className="dec-detect-meta">
        <BiasBadge bias={item.bias} />
        <span className="dec-meta-pair">
          <span>Date</span>
          <strong>
            <TextValue
              value={item.date}
              why="No detection date was stored for this check."
            />
          </strong>
        </span>
        <span className="dec-meta-pair">
          <span>Price</span>
          <strong>
            <PriceValue
              value={item.price}
              why="No stored price was attached to this check."
            />
          </strong>
        </span>
        <span className="dec-meta-pair">
          <span>Confidence</span>
          <strong>
            {item.confidence === null || !Number.isFinite(item.confidence) ? (
              <Dash why="Confidence not computed for this check." />
            ) : (
              fmtConfidence(item.confidence)
            )}
          </strong>
        </span>
      </div>

      {triggers.length > 0 ? (
        <div className="dec-triggers">
          <span className="dec-eyebrow">Triggers</span>
          <div className="dec-trigger-list">
            {triggers.map((trigger, index) => (
              <span className="dec-trigger" key={`${trigger}-${index}`}>
                {trigger}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="dec-muted small">
          No trigger conditions were stored for this check.
        </p>
      )}

      {nonEmpty(item.note) ? (
        <p className="dec-item-note">{item.note}</p>
      ) : null}
    </article>
  );
}

// ---------------------------------------------------------------- Supply / Demand bases

function SupplyDemandSection({
  bases,
  symbol,
}: {
  bases: SupplyDemandBase[];
  symbol: string;
}) {
  const items = Array.isArray(bases) ? bases : [];
  const counts = new Map<string, number>();
  for (const id of BASE_PATTERN_IDS) counts.set(id, 0);
  for (const base of items) {
    const key = String(base.id).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return (
    <Card
      title="Supply & demand base patterns"
      subtitle="RBR / DBR / DBD / RBD bases in stored daily candles — a tight base between an impulse and a confirmed continuation leg."
      action={<Badge tone="neutral">{items.length} detected</Badge>}
    >
      <div className="dec-base-summary" aria-label="Base pattern counts">
        {BASE_PATTERN_IDS.map((id) => (
          <span key={id} className="dec-base-count">
            <strong>{id.toUpperCase()}</strong>
            <span>{counts.get(id) ?? 0}</span>
          </span>
        ))}
      </div>

      {items.length === 0 ? (
        <EmptyState title={`No base pattern detected for ${symbol}`}>
          <p>
            None of RBR, DBR, DBD or RBD passed the base-pattern rule on the
            stored candles for {symbol}. The four pattern slots are not filled
            with sample geometries.
          </p>
        </EmptyState>
      ) : (
        <div className="dec-base-grid">
          {items.map((base, index) => {
            const hasZone =
              Number.isFinite(base.low) && Number.isFinite(base.high);
            return (
              <article
                key={`${base.id}-${index}`}
                className={`dec-base-card dec-tone-${biasTone(base.bias)}`}
              >
                <header className="dec-detect-head">
                  <strong>{nonEmpty(base.label) ?? base.id.toUpperCase()}</strong>
                  <BiasBadge bias={base.bias} />
                </header>
                <div className="dec-kv-grid">
                  <div className="dec-kv">
                    <span>Zone</span>
                    <strong>
                      {hasZone ? (
                        `${fmtPrice(base.low)} – ${fmtPrice(base.high)}`
                      ) : (
                        <Dash why="Zone bounds were not returned for this base." />
                      )}
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Base index</span>
                    <strong>
                      {fmtCount(base.baseStart)}–{fmtCount(base.baseEnd)}
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Impulse index</span>
                    <strong>{fmtCount(base.impulseIndex)}</strong>
                  </div>
                  <div className="dec-kv">
                    <span>Date</span>
                    <strong>
                      <TextValue
                        value={base.date}
                        why="No date was stored for this base pattern."
                      />
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Confidence</span>
                    <strong>
                      {Number.isFinite(base.confidence) ? (
                        fmtConfidence(base.confidence)
                      ) : (
                        <Dash why="Confidence was not returned for this base." />
                      )}
                    </strong>
                  </div>
                </div>
                <p className="dec-item-note">
                  {nonEmpty(base.note) ??
                    "No note was returned for this base pattern."}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <p className="dec-card-note">
        Zones, base indices and impulse indices are the values returned by the
        base-pattern rule on the stored candle series. They describe geometry,
        not a forecast.
      </p>
    </Card>
  );
}
