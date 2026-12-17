import { useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Badge, Card, EmptyState } from "../../components/ui";
import { Icon } from "../../components/icons";
import type { SymbolOption } from "./hooks";
import {
  biasLabel,
  biasTone,
  chartStatusLabel,
  chartStatusTone,
  detectionStatusLabel,
  detectionStatusTone,
  fmtCount,
  fmtPrice,
  fmtScore,
  isNotFoundError,
  normalizeSymbol,
  nonEmpty,
  reversalStatusLabel,
  reversalStatusTone,
  riskLevelTone,
  sideLabel,
  sideTone,
  stateMetaFor,
  verdictTone,
} from "./format";
import type {
  ChartStrategy,
  DecisionBoardResponse,
  DecisionDetailResponse,
  DecisionSide,
  DecisionState,
  DecisionTone,
  ReversalSignal,
  RiskLevel,
  SmartMoneyDetection,
  SummaryChainItem,
  UnavailableItem,
} from "./types";

// ---------------------------------------------------------------- primitives

/** A deliberate dash for a missing value; the reason is on hover and to AT. */
export function Dash({ why }: { why: string }) {
  return (
    <span className="dec-null" title={why} aria-label={`Not available: ${why}`}>
      —
    </span>
  );
}

/** Deliberate Unknown chip — never a neutral-looking dash or a fake low value. */
export function UnknownChip({
  why,
  label = "Unknown",
}: {
  why: string;
  label?: string;
}) {
  return (
    <span className="dec-unknown" title={why}>
      <span aria-hidden="true">?</span>
      {label}
    </span>
  );
}

export function PriceValue({
  value,
  why,
}: {
  value: number | null | undefined;
  why: string;
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <Dash why={why} />;
  }
  return <>{fmtPrice(value)}</>;
}

export function ScoreValue({
  value,
  why,
  suffix = true,
}: {
  value: number | null | undefined;
  why: string;
  suffix?: boolean;
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <Dash why={why} />;
  }
  return (
    <>
      {fmtScore(value)}
      {suffix ? <small className="dec-max">/100</small> : null}
    </>
  );
}

export function TextValue({
  value,
  why,
}: {
  value: string | null | undefined;
  why: string;
}) {
  const text = nonEmpty(value);
  if (!text) return <Dash why={why} />;
  return <>{text}</>;
}

export function StateBadge({
  state,
  label,
  description,
  title,
}: {
  state: DecisionState;
  label?: string | null;
  description?: string | null;
  title?: string;
}) {
  const meta = stateMetaFor(state);
  return (
    <Badge
      tone={meta.tone}
      title={
        title ?? (nonEmpty(description) ?? meta.description)
      }
    >
      {nonEmpty(label) ?? meta.label}
    </Badge>
  );
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  const text = nonEmpty(verdict) ?? "Unknown verdict";
  return (
    <Badge tone={verdictTone(text)} title={`Rule-based verdict: ${text}`}>
      {text}
    </Badge>
  );
}

export function RiskBadge({
  level,
  why,
}: {
  level: RiskLevel;
  why?: string;
}) {
  if (level === "Unknown") {
    return (
      <UnknownChip
        why={
          why ??
          "Risk score not computed from stored data — not treated as low risk."
        }
      />
    );
  }
  return <Badge tone={riskLevelTone(level)}>{level}</Badge>;
}

export function SideBadge({ side }: { side: DecisionSide }) {
  return <Badge tone={sideTone(side)}>{sideLabel(side)}</Badge>;
}

export function BiasBadge({
  bias,
}: {
  bias: SmartMoneyDetection["bias"] | ReversalSignal["bias"];
}) {
  return <Badge tone={biasTone(bias)}>{biasLabel(bias)}</Badge>;
}

export function SmartMoneyStatusBadge({
  status,
}: {
  status: SmartMoneyDetection["status"];
}) {
  return (
    <Badge
      tone={detectionStatusTone(status)}
      title="Rule state from stored EOD candles — not a live order or execution."
    >
      {detectionStatusLabel(status)}
    </Badge>
  );
}

export function ReversalStatusBadge({
  status,
}: {
  status: ReversalSignal["status"];
}) {
  return (
    <Badge
      tone={reversalStatusTone(status)}
      title="Rule state from stored EOD candles — not a forecast."
    >
      {reversalStatusLabel(status)}
    </Badge>
  );
}

export function ChartStrategyStatusBadge({
  status,
}: {
  status: ChartStrategy["status"];
}) {
  return (
    <Badge
      tone={chartStatusTone(status)}
      title="Rule confluence state from stored EOD candles — not a forecast."
    >
      {chartStatusLabel(status)}
    </Badge>
  );
}

export function CountPills({
  items,
}: {
  items: Array<{
    label: string;
    value: number | null;
    tone: DecisionTone;
    hint?: string;
  }>;
}) {
  return (
    <div className="dec-count-pills">
      {items.map((item) => (
        <span
          key={item.label}
          className={`dec-count-pill dec-tone-${item.tone}`}
          title={
            item.hint ??
            `${item.label}: ${item.value === null ? "not returned" : item.value}`
          }
        >
          <span>{item.label}</span>
          <strong>
            {item.value === null ? "—" : item.value.toLocaleString("en-US")}
          </strong>
        </span>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- masthead / basis

export function PanelMasthead({
  eyebrow,
  title,
  subtitle,
  children,
}: {
  eyebrow: string;
  title: string;
  subtitle: string;
  children?: ReactNode;
}) {
  return (
    <header className="dec-masthead">
      <div className="dec-masthead-copy">
        <span className="dec-eyebrow">{eyebrow}</span>
        <h2 className="dec-title">{title}</h2>
        <p className="dec-sub">{subtitle}</p>
      </div>
      {children ? <div className="dec-masthead-meta">{children}</div> : null}
    </header>
  );
}

export function BoardBasisStrip({
  basis,
}: {
  basis: DecisionBoardResponse["basis"] | null | undefined;
}) {
  if (!basis) {
    return (
      <section className="dec-basis" aria-label="Data basis and honesty notes">
        <div className="dec-basis-head">
          <strong>What this is built from</strong>
          <span className="dec-basis-flag">Derived · EOD only · not a forecast</span>
        </div>
        <p className="dec-muted small">
          The board response did not include a basis block. No basis is
          assumed, and no sample inputs are substituted.
        </p>
      </section>
    );
  }
  const items: Array<{ label: string; value: string; fallback: string }> = [
    {
      label: "Prices",
      value: basis.price,
      fallback: "Price basis was not stated by the board response.",
    },
    {
      label: "Order flow",
      value: basis.orderFlow,
      fallback: "Order-flow basis was not stated by the board response.",
    },
    {
      label: "Fundamentals",
      value: basis.fundamentals,
      fallback: "Fundamentals basis was not stated by the board response.",
    },
  ];
  return (
    <section className="dec-basis" aria-label="Data basis and honesty notes">
      <div className="dec-basis-head">
        <strong>What this is built from</strong>
        <span className="dec-basis-flag">Derived · EOD only · not a forecast</span>
      </div>
      <dl className="dec-basis-grid">
        {items.map((item) => (
          <div className="dec-basis-item" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{nonEmpty(item.value) ?? item.fallback}</dd>
          </div>
        ))}
      </dl>
      {nonEmpty(basis.note) ? (
        <p className="dec-basis-note">{basis.note}</p>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- unavailable

export function UnavailableDisclosure({
  unavailable,
  title = "Data limits and unavailable inputs",
}: {
  unavailable: UnavailableItem[] | null | undefined;
  title?: string;
}) {
  const items = Array.isArray(unavailable) ? unavailable : [];
  return (
    <details className="dec-unavailable">
      <summary>
        <span>{title}</span>
        <span className="dec-unavailable-count">{items.length}</span>
      </summary>
      {items.length === 0 ? (
        <p className="dec-unavailable-empty">
          No unavailable inputs were flagged for this response.
        </p>
      ) : (
        <ul className="dec-unavailable-list">
          {items.map((item, index) => (
            <li key={`${item.feature}-${index}`}>
              <strong>{nonEmpty(item.feature) ?? "Unnamed input"}</strong>
              <span>
                {nonEmpty(item.reason) ?? "No reason was returned."}
              </span>
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

// ---------------------------------------------------------------- load / error states

export function EndpointUnavailableCard({
  title,
  subtitle,
  endpoint,
  error,
  onRetry,
}: {
  title: string;
  subtitle: string;
  endpoint: string;
  error: string | null;
  onRetry: () => void;
}) {
  const missing = isNotFoundError(error);
  return (
    <Card title={title} subtitle={subtitle}>
      <EmptyState
        title={
          missing
            ? "Decision endpoint unavailable in this build"
            : "The decision endpoint could not be loaded"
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
              The local API did not serve <code>{endpoint}</code> (404/501).
              This endpoint arrives with the AI PRO 2 backend; nothing is
              filled in while it is missing.
            </p>
            <p>
              No sample rows, state counts, menus, priorities or win rates are
              displayed in its place.
            </p>
          </>
        ) : (
          <p className="dec-error-copy">
            The request failed:{" "}
            <code>{error ?? "unknown error"}</code>
          </p>
        )}
      </EmptyState>
      {error ? (
        <p className="dec-error-detail">
          Endpoint response: <code>{error}</code>
        </p>
      ) : null}
    </Card>
  );
}

export function DetailErrorCard({
  symbol,
  error,
  onRetry,
}: {
  symbol: string;
  error: string;
  onRetry: () => void;
}) {
  const missing = isNotFoundError(error);
  return (
    <div className="notice notice-error" role="alert">
      <strong>
        {missing
          ? `No stored decision detail for ${symbol}`
          : `Could not load decision detail for ${symbol}`}
      </strong>
      <p className="dec-error-copy">
        {missing
          ? "The request returned 404. The symbol may not be an active equity in the stored universe, or /api/intelligence/decision is not available in this build yet."
          : error}
      </p>
      <button type="button" className="linklike" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function UnexpectedDetailCard({
  symbol,
  onRetry,
}: {
  symbol: string;
  onRetry: () => void;
}) {
  return (
    <div className="notice notice-warn" role="alert">
      <strong>No matching decision detail was returned for {symbol}</strong>
      <p className="dec-error-copy">
        The response settled without an error but did not carry a payload for
        this symbol. Nothing from another symbol is shown under this heading.
      </p>
      <button type="button" className="linklike" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function DetailPrompt({ children }: { children: ReactNode }) {
  return (
    <div className="dec-prompt">
      <Icon.Search />
      <p>{children}</p>
    </div>
  );
}

// ---------------------------------------------------------------- symbol picker

export function SymbolPicker({
  symbol,
  options,
  note,
  onPick,
  label = "Symbol selector",
}: {
  symbol: string;
  options: SymbolOption[];
  note?: string | null;
  onPick: (symbol: string) => void;
  label?: string;
}) {
  const [query, setQuery] = useState("");
  const selected = normalizeSymbol(symbol);
  const needle = normalizeSymbol(query);

  const matches = useMemo(() => {
    if (!needle) return [];
    return options
      .filter(
        (option) =>
          option.symbol.includes(needle) ||
          option.name.toUpperCase().includes(needle) ||
          option.sector.toUpperCase().includes(needle),
      )
      .slice(0, 12);
  }, [needle, options]);

  const quickPicks = useMemo(() => options.slice(0, 10), [options]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = normalizeSymbol(query);
    if (!next) return;
    onPick(next);
    setQuery("");
  };

  return (
    <div className="dec-picker" role="search" aria-label={label}>
      <form className="dec-symbol-form" onSubmit={submit}>
        <label className="dec-search">
          <span className="sr-only">Search symbol or company</span>
          <Icon.Search />
          <input
            type="search"
            value={query}
            placeholder="Search symbol or company (e.g. NABIL)…"
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
          />
        </label>
        <button
          type="submit"
          className="button button-ghost"
          disabled={query.trim() === ""}
        >
          Load
        </button>
      </form>

      {needle !== "" ? (
        <div className="dec-picker-results">
          {matches.length === 0 ? (
            <p className="dec-muted small">
              No stored symbol matches “{query.trim()}”. Press Load to request
              the exact symbol.
            </p>
          ) : (
            matches.map((option) => (
              <button
                key={option.symbol}
                type="button"
                className={`dec-picker-option ${
                  option.symbol === selected ? "dec-picker-active" : ""
                }`}
                onClick={() => {
                  onPick(option.symbol);
                  setQuery("");
                }}
                title={option.name || option.symbol}
              >
                <strong>{option.symbol}</strong>
                {option.name ? <span>{option.name}</span> : null}
              </button>
            ))
          )}
        </div>
      ) : quickPicks.length > 0 ? (
        <div className="dec-picker-quick">
          <span className="dec-eyebrow">Quick pick</span>
          <div className="dec-picker-chips">
            {quickPicks.map((option) => (
              <button
                key={option.symbol}
                type="button"
                className={`dec-picker-chip ${
                  option.symbol === selected ? "dec-picker-active" : ""
                }`}
                onClick={() => onPick(option.symbol)}
                title={option.name || option.symbol}
              >
                {option.symbol}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {nonEmpty(note) ? (
        <p className="dec-picker-note dec-muted small">{note}</p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- symbol lists

export function SymbolActionList({
  symbols,
  onSelectStock,
  onOpenSymbol,
  emptyText = "No symbols were returned for this list.",
}: {
  symbols: string[];
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  emptyText?: string;
}) {
  const clean = (Array.isArray(symbols) ? symbols : [])
    .map((raw) => normalizeSymbol(raw))
    .filter((value) => value !== "");
  if (clean.length === 0) {
    return <p className="dec-muted small dec-list-empty">{emptyText}</p>;
  }
  return (
    <ul className="dec-symbol-grid">
      {clean.map((sym, index) => (
        <li className="dec-symbol-row" key={`${sym}-${index}`}>
          <button
            type="button"
            className="dec-symbol-btn"
            onClick={() => onSelectStock(sym)}
            title={`Select ${sym}`}
          >
            {sym}
          </button>
          <button
            type="button"
            className="dec-symbol-chart"
            onClick={() => onOpenSymbol(sym)}
            aria-label={`Open chart for ${sym}`}
            title={`Open chart for ${sym}`}
          >
            Open chart
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SymbolListCard({
  kicker,
  title,
  description,
  note,
  symbols,
  count,
  onSelectStock,
  onOpenSymbol,
}: {
  kicker?: string;
  title: string;
  description: string;
  note: string | null;
  symbols: string[];
  count: number;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const listId = useId();
  const cleanSymbols = (Array.isArray(symbols) ? symbols : [])
    .map((raw) => normalizeSymbol(raw))
    .filter((value) => value !== "");
  const actual = cleanSymbols.length;
  const reported =
    typeof count === "number" && Number.isFinite(count) ? count : actual;
  const mismatch = reported !== actual;

  return (
    <article className="dec-list-card">
      <header className="dec-list-head">
        <div className="dec-list-title-wrap">
          {kicker ? <span className="dec-list-kicker">{kicker}</span> : null}
          <h4 className="dec-list-title">{nonEmpty(title) ?? "Untitled list"}</h4>
        </div>
        <Badge
          tone="neutral"
          title={`${reported} symbols reported; ${actual} in the returned list`}
        >
          {fmtCount(reported)}
        </Badge>
      </header>
      {nonEmpty(description) ? (
        <p className="dec-list-desc">{description}</p>
      ) : null}
      {nonEmpty(note) ? (
        <p className="dec-list-note">
          <strong>Note:</strong> {note}
        </p>
      ) : null}
      {mismatch ? (
        <p className="dec-muted small">
          Returned count is {fmtCount(reported)}; the list contains{" "}
          {fmtCount(actual)} symbols. Both are shown as returned.
        </p>
      ) : null}

      {actual > 0 ? (
        <>
          <button
            type="button"
            className="dec-collapse-toggle"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((value) => !value)}
          >
            <Icon.ChevronDown
              className={`dec-chevron ${open ? "dec-chevron-open" : ""}`}
            />
            {open
              ? "Hide symbols"
              : `Show symbols (${actual.toLocaleString("en-US")})`}
          </button>
          {open ? (
            <div id={listId} className="dec-list-body">
              <SymbolActionList
                symbols={cleanSymbols}
                onSelectStock={onSelectStock}
                onOpenSymbol={onOpenSymbol}
              />
            </div>
          ) : null}
        </>
      ) : (
        <p className="dec-muted small dec-list-empty">
          No symbols in this list for the current snapshot.
        </p>
      )}
    </article>
  );
}

// ---------------------------------------------------------------- detail header

export function DecisionDetailHeader({
  detail,
  eyebrow,
  onOpenSymbol,
}: {
  detail: DecisionDetailResponse;
  eyebrow: string;
  onOpenSymbol: (symbol: string) => void;
}) {
  const meta = stateMetaFor(detail.state);
  const stateLabel = nonEmpty(detail.stateLabel) ?? meta.label;
  const symbol = normalizeSymbol(detail.symbol);
  return (
    <section className="dec-detail-hero" aria-label={`Decision detail for ${symbol}`}>
      <div className="dec-detail-head">
        <div className="dec-detail-id">
          <span className="dec-eyebrow">{eyebrow}</span>
          <div className="dec-detail-title">
            <h2>{symbol}</h2>
            <span className="dec-detail-name">
              {nonEmpty(detail.name) ?? "Company name not returned"}
            </span>
            {nonEmpty(detail.sector) ? (
              <Badge tone="neutral">{detail.sector}</Badge>
            ) : null}
          </div>
        </div>
        <div className="dec-detail-actions">
          {nonEmpty(detail.latestSession) ? (
            <Badge tone="info">EOD {detail.latestSession}</Badge>
          ) : (
            <Badge tone="neutral">EOD session not stored</Badge>
          )}
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onOpenSymbol(symbol)}
          >
            Open chart
          </button>
        </div>
      </div>

      <div className="dec-detail-status">
        <Badge tone={meta.tone} title={meta.description}>
          {stateLabel}
        </Badge>
        <VerdictBadge verdict={detail.verdict} />
        <SideBadge side={detail.side} />
        <span className="dec-detail-metric">
          <span className="dec-metric-label">Score</span>
          <strong>{fmtScore(detail.score)}</strong>
          <small>/100</small>
        </span>
        <span className="dec-detail-metric">
          <span className="dec-metric-label">Risk</span>
          {detail.riskLevel === "Unknown" ? (
            <UnknownChip why="Risk score not computed from stored data — not treated as low risk." />
          ) : (
            <>
              <Badge tone={riskLevelTone(detail.riskLevel)}>
                {detail.riskLevel}
              </Badge>
              <strong>{fmtScore(detail.riskScore)}</strong>
              <small>/100</small>
            </>
          )}
        </span>
        <span className="dec-detail-metric">
          <span className="dec-metric-label">Strategy</span>
          <strong>{nonEmpty(detail.strategy) ?? "No setup detected"}</strong>
        </span>
      </div>

      {nonEmpty(detail.stateReason) ? (
        <p className="dec-state-reason">
          <strong>Why this state:</strong> {detail.stateReason}
        </p>
      ) : null}
    </section>
  );
}

// ---------------------------------------------------------------- misc shared

export function SummaryChainStrip({
  chain,
}: {
  chain: SummaryChainItem[] | null | undefined;
}) {
  const items = Array.isArray(chain) ? chain : [];
  return (
    <Card
      title="Summary chain"
      subtitle="Deterministic per-stock chain — stock name → strategy → entry → stop → targets → R:R → score → signal"
    >
      {items.length === 0 ? (
        <p className="dec-muted small">
          No summary chain was returned for this symbol.
        </p>
      ) : (
        <ol className="dec-chain" aria-label="Per-stock summary chain">
          {items.map((item, index) => (
            <li className="dec-chain-step" key={`${item.key}-${index}`}>
              <span className="dec-chain-index" aria-hidden="true">
                {index + 1}
              </span>
              <span className="dec-chain-label">{nonEmpty(item.label) ?? item.key}</span>
              <strong className="dec-chain-value">
                {nonEmpty(item.value) ?? <Dash why="No value was returned for this chain step." />}
              </strong>
            </li>
          ))}
        </ol>
      )}
      <p className="dec-card-note">
        Built only from the stored EOD snapshot and deterministic rules. A dash
        means the step was not computed — it is not estimated.
      </p>
    </Card>
  );
}

export function DisclaimersLine({ children }: { children: ReactNode }) {
  return <p className="dec-disclaimer">{children}</p>;
}
