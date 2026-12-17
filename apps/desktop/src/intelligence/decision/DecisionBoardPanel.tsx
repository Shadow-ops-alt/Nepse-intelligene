import { useMemo, useState, type ReactNode } from "react";
import {
  Badge,
  Card,
  ClickableRow,
  Delta,
  EmptyState,
  Notice,
  Spinner,
  formatTimestamp,
} from "../../components/ui";
import { Icon } from "../../components/icons";
import { useApi } from "../../hooks";
import {
  BoardBasisStrip,
  Dash,
  EndpointUnavailableCard,
  PanelMasthead,
  PriceValue,
  SideBadge,
  SymbolListCard,
  UnavailableDisclosure,
  UnknownChip,
  VerdictBadge,
} from "./parts";
import {
  BOARD_PATH,
  HONESTY_FOOTNOTE,
  MENU_COUNT,
  NO_TRADE_FORMULA_TEXT,
  NO_TRADE_STATE_IDS,
  PREDICTION_COUNT,
  PREDICTION_DISCLAIMER,
  PRIORITY_COUNT,
  RISK_ORDER,
  RISK_RULES,
  STATE_DERIVATION_RULES,
  STATE_ORDER,
  STRATEGY_DISCLAIMER,
  breakoutTone,
  fmtCount,
  fmtPrice,
  fmtRr,
  fmtScore,
  mergeStateMeta,
  normalizeSymbol,
  nonEmpty,
  riskLevelTone,
  sideLabel,
  smartMoneyTone,
  stateMetaFor,
  strategyStatusLabel,
  strategyStatusTone,
} from "./format";
import type {
  BoardRow,
  DecisionBoardResponse,
  DecisionState,
  DecisionStateInfo,
  RiskLevel,
  StrategyPriorityItem,
} from "./types";
import "./decision.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function readCount<K extends string>(
  record: Partial<Record<K, number>> | null | undefined,
  key: K,
): number | null {
  const raw = record?.[key];
  return typeof raw === "number" && Number.isFinite(raw) ? raw : null;
}

function SectionHead({
  eyebrow,
  title,
  id,
  children,
  aside,
}: {
  eyebrow: string;
  title: string;
  id: string;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="dec-section-head">
      <div className="dec-section-head-copy">
        <span className="dec-eyebrow">{eyebrow}</span>
        <h3 className="dec-section-title" id={id}>
          {title}
        </h3>
        {children ? <div className="dec-section-sub">{children}</div> : null}
      </div>
      {aside ? <div className="dec-section-aside">{aside}</div> : null}
    </div>
  );
}

export function DecisionBoardPanel({
  initialSymbol,
  onSelectStock,
  onOpenSymbol,
}: IntelligencePanelProps) {
  const state = useApi<DecisionBoardResponse>(BOARD_PATH);
  const data = state.data;
  const focusSymbol = normalizeSymbol(initialSymbol ?? "");

  return (
    <div className="dec-page">
      <PanelMasthead
        eyebrow="AI PRO 2 · Decision Board"
        title="Decision Board"
        subtitle="Six-state rule-based classification, the 12 client menus, rule-based ranking lists and a searchable stock board — derived from stored free-source EOD data, not a forecast and not investment advice."
      >
        {data ? (
          <>
            <Badge tone="info">EOD {nonEmpty(data.latestSession) ?? "—"}</Badge>
            <Badge tone="neutral" title={data.generatedAt}>
              Generated {formatTimestamp(data.generatedAt)}
            </Badge>
            <Badge tone="neutral">
              Provider {nonEmpty(data.providerId) ?? "—"}
            </Badge>
          </>
        ) : null}
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={state.reload}
          disabled={state.loading}
        >
          {state.loading && data ? "Refreshing…" : "Refresh"}
        </button>
      </PanelMasthead>

      {!data ? (
        state.error ? (
          <EndpointUnavailableCard
            title="Decision Board"
            subtitle="Six states · risk buckets · menus · rankings · rows"
            endpoint={BOARD_PATH}
            error={state.error}
            onRetry={state.reload}
          />
        ) : (
          <Card title="Decision Board" subtitle="Loading the board snapshot">
            <Spinner label="Loading the decision board" />
          </Card>
        )
      ) : (
        <>
          {state.error ? (
            <Notice tone="error">
              Refresh failed: {state.error}{" "}
              <button type="button" className="linklike" onClick={state.reload}>
                Try again
              </button>
            </Notice>
          ) : null}
          <BoardBody
            data={data}
            focusSymbol={focusSymbol}
            onSelectStock={onSelectStock}
            onOpenSymbol={onOpenSymbol}
          />
        </>
      )}
    </div>
  );
}

function BoardBody({
  data,
  focusSymbol,
  onSelectStock,
  onOpenSymbol,
}: {
  data: DecisionBoardResponse;
  focusSymbol: string;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const stateMeta = useMemo(() => mergeStateMeta(data.states), [data.states]);
  const rows = Array.isArray(data.rows) ? data.rows : [];
  const menus = Array.isArray(data.menus) ? data.menus : [];
  const predictions = Array.isArray(data.predictions) ? data.predictions : [];
  const priority = useMemo<StrategyPriorityItem[]>(() => {
    const list = Array.isArray(data.strategyPriority)
      ? data.strategyPriority
      : [];
    return [...list].sort((a, b) => a.rank - b.rank);
  }, [data.strategyPriority]);

  const [query, setQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | DecisionState>("all");
  const [riskFilter, setRiskFilter] = useState<"all" | RiskLevel>("all");

  const stateCount = (id: DecisionState): number | null =>
    readCount(data.stateCounts, id);
  const riskCount = (level: RiskLevel): number | null =>
    readCount(data.riskCounts, level);

  let stateTotal: number | null = 0;
  for (const id of STATE_ORDER) {
    const count = stateCount(id);
    if (count === null) {
      stateTotal = null;
      break;
    }
    stateTotal += count;
  }

  let riskTotal: number | null = 0;
  for (const level of RISK_ORDER) {
    const count = riskCount(level);
    if (count === null) {
      riskTotal = null;
      break;
    }
    riskTotal += count;
  }

  let noTradeComputed: number | null = 0;
  for (const id of NO_TRADE_STATE_IDS) {
    const count = stateCount(id);
    if (count === null) {
      noTradeComputed = null;
      break;
    }
    noTradeComputed += count;
  }

  const noTradeReported = finiteOrNull(data.noTradeCount);
  const noTradeMismatch =
    noTradeReported !== null &&
    noTradeComputed !== null &&
    noTradeReported !== noTradeComputed;

  const scopeRows = finiteOrNull(data.scope?.rows);
  const scopeActive = finiteOrNull(data.scope?.activeEquities);
  const scopeScanned = finiteOrNull(data.scope?.scanned);
  const scopeMismatch = scopeRows !== null && scopeRows !== rows.length;
  const stateMismatch = stateTotal !== null && stateTotal !== rows.length;
  const riskMismatch = riskTotal !== null && riskTotal !== rows.length;

  const needle = normalizeSymbol(query);
  const filtered = useMemo(() => {
    return rows.filter((row) => {
      if (stateFilter !== "all" && row.state !== stateFilter) return false;
      if (riskFilter !== "all" && row.riskLevel !== riskFilter) return false;
      if (!needle) return true;
      const haystack = [
        row.symbol,
        row.name,
        row.sector,
        row.strategy ?? "",
        row.verdict,
        row.state,
        row.stateLabel,
        row.riskLevel,
        row.side,
        ...(Array.isArray(row.reasons) ? row.reasons : []),
      ]
        .join(" ")
        .toUpperCase();
      return haystack.includes(needle);
    });
  }, [rows, stateFilter, riskFilter, needle]);

  const filtersActive =
    query.trim() !== "" || stateFilter !== "all" || riskFilter !== "all";
  const clearFilters = () => {
    setQuery("");
    setStateFilter("all");
    setRiskFilter("all");
  };

  return (
    <>
      <div className="dec-top-grid">
        <section className="dec-scope-card" aria-label="Board scope">
          <div className="dec-section-head dec-section-head-tight">
            <div className="dec-section-head-copy">
              <span className="dec-eyebrow">Scan scope</span>
              <h3 className="dec-section-title">Universe covered</h3>
            </div>
            <Badge tone="neutral">EOD {nonEmpty(data.latestSession) ?? "—"}</Badge>
          </div>
          <div className="dec-scope-stats">
            <div className="dec-scope-stat">
              <span>Active equities</span>
              <strong>{fmtCount(scopeActive)}</strong>
            </div>
            <div className="dec-scope-stat">
              <span>Scanned</span>
              <strong>{fmtCount(scopeScanned)}</strong>
            </div>
            <div className="dec-scope-stat">
              <span>Rows returned</span>
              <strong>{fmtCount(scopeRows)}</strong>
            </div>
            <div className="dec-scope-stat">
              <span>No-trade</span>
              <strong>{fmtCount(noTradeReported)}</strong>
            </div>
          </div>
          <p className="dec-muted small">
            Active equities in the stored universe, how many were scanned, and
            the scored rows returned. A missing value stays —, never estimated.
          </p>
          {scopeMismatch ? (
            <Notice tone="warn">
              Scope reports {fmtCount(scopeRows)} rows, while the rows array
              contains {fmtCount(rows.length)}. Both are shown as returned — no
              row is added or removed.
            </Notice>
          ) : null}
        </section>

        <BoardBasisStrip basis={data.basis} />
      </div>

      {/* --------------------------------------------------------- six states */}
      <section className="dec-section" aria-labelledby="dec-states-title">
        <SectionHead
          eyebrow="Six decision states"
          title="State counts"
          id="dec-states-title"
          aside={
            <Badge tone="neutral">
              {stateTotal === null
                ? `— / ${fmtCount(rows.length)} rows`
                : `${fmtCount(stateTotal)} / ${fmtCount(rows.length)} rows`}
            </Badge>
          }
        >
          <p>
            Rule-based classification from the documented state rules. A state
            is a rule outcome, not a probability of profit and not a
            recommendation.
          </p>
        </SectionHead>

        <div className="dec-state-grid">
          {STATE_ORDER.map((id) => {
            const meta = stateMeta[id] ?? stateMetaFor(id);
            const count = stateCount(id);
            return (
              <article
                key={id}
                className={`dec-state-card dec-tone-${meta.tone}`}
              >
                <div className="dec-state-head">
                  <span className="dec-state-code">{id}</span>
                  <Badge tone={meta.tone}>{meta.label}</Badge>
                </div>
                <strong className="dec-state-count">
                  {count === null ? (
                    <Dash why="Count for this state was not returned by the board response." />
                  ) : (
                    count.toLocaleString("en-US")
                  )}
                </strong>
                <p className="dec-state-desc">{meta.description}</p>
              </article>
            );
          })}
        </div>

        {stateMismatch ? (
          <Notice tone="warn">
            State counts sum to {fmtCount(stateTotal)}, but the response
            contains {fmtCount(rows.length)} rows. Counts are shown as returned
            — nothing is adjusted.
          </Notice>
        ) : null}

        <details className="dec-rules">
          <summary>How the six states are derived (documented formula)</summary>
          <p className="dec-muted small">
            Applied in order; the first matching rule wins.
          </p>
          <ol>
            {STATE_DERIVATION_RULES.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ol>
          <p className="dec-muted small">
            State counts must reconcile to the rows returned. A null risk score
            stays Unknown and is never treated as Low risk.
          </p>
        </details>
      </section>

      {/* --------------------------------------------------------- risk + no-trade */}
      <section className="dec-section" aria-labelledby="dec-risk-title">
        <SectionHead
          eyebrow="Risk buckets & no-trade"
          title="Risk counts and no-trade formula"
          id="dec-risk-title"
        >
          <p>
            Risk buckets are counted independently across every row. The
            no-trade count follows the documented formula below.
          </p>
        </SectionHead>

        <div className="dec-risk-grid">
          <Card
            title="Risk levels"
            subtitle="riskScore null → Unknown; ≥ 70 High; ≥ 40 Medium; else Low"
          >
            <div className="dec-risk-tiles">
              {RISK_ORDER.map((level) => {
                const count = riskCount(level);
                return (
                  <div
                    key={level}
                    className={`dec-risk-tile dec-tone-${riskLevelTone(level)}`}
                  >
                    <div className="dec-risk-tile-head">
                      <Badge tone={riskLevelTone(level)}>{level}</Badge>
                      <span className="dec-muted small">
                        {RISK_RULES[level]}
                      </span>
                    </div>
                    <strong>
                      {count === null ? (
                        <Dash why="This risk bucket count was not returned by the board response." />
                      ) : (
                        count.toLocaleString("en-US")
                      )}
                    </strong>
                  </div>
                );
              })}
            </div>
            {riskTotal !== null ? (
              <p className="dec-reconcile">
                Risk buckets total {fmtCount(riskTotal)} of{" "}
                {fmtCount(rows.length)} rows.
              </p>
            ) : null}
            {riskMismatch ? (
              <Notice tone="warn">
                Risk bucket counts sum to {fmtCount(riskTotal)}, but the rows
                array contains {fmtCount(rows.length)}. Values are shown as
                returned — nothing is reclassified.
              </Notice>
            ) : null}
            <p className="dec-card-note">
              A null risk score is <strong>Unknown</strong> — it is never
              counted as Low risk.
            </p>
          </Card>

          <Card
            title="No-trade count"
            subtitle="HIGH_RISK + AVOID + NO_SETUP"
          >
            <div className="dec-notrade-value">
              <span className="dec-eyebrow">No-trade</span>
              <strong>
                {noTradeReported === null ? (
                  <Dash why="No-trade count was not returned by the board response." />
                ) : (
                  noTradeReported.toLocaleString("en-US")
                )}
              </strong>
              <span className="dec-muted small">
                of {fmtCount(rows.length)} rows
              </span>
            </div>
            <p className="dec-formula">
              <code>{NO_TRADE_FORMULA_TEXT}</code>
              <span>
                ={" "}
                {NO_TRADE_STATE_IDS.map((id) => {
                  const count = stateCount(id);
                  return count === null ? "—" : count.toLocaleString("en-US");
                }).join(" + ")}
                {noTradeComputed !== null
                  ? ` = ${noTradeComputed.toLocaleString("en-US")}`
                  : ""}
              </span>
            </p>
            {noTradeMismatch ? (
              <Notice tone="warn">
                Reported no-trade count is {fmtCount(noTradeReported)} while
                the state-count formula gives {fmtCount(noTradeComputed)}. Both
                are shown as returned — nothing is adjusted.
              </Notice>
            ) : null}
            <p className="dec-card-note">
              Every row classified HIGH_RISK, AVOID or NO_SETUP counts as a
              no-trade state. The formula is the documented contract; it is
              not a forecast of returns.
            </p>
          </Card>
        </div>
      </section>

      {/* --------------------------------------------------------- 12 menus */}
      <section className="dec-section" aria-labelledby="dec-menus-title">
        <SectionHead
          eyebrow="Client menus"
          title="Menu lists"
          id="dec-menus-title"
          aside={
            <Badge tone="neutral">
              {menus.length} of {MENU_COUNT} menus
            </Badge>
          }
        >
          <p>
            Client menu lists from the board response, in client order. Each
            list is collapsible: click a symbol to select the stock, or “Open
            chart” to open its chart.
          </p>
        </SectionHead>

        {menus.length === 0 ? (
          <EmptyState title="No client menus were returned">
            <p>
              The board response did not include any menu lists. None are
              invented to fill the 12 menu slots.
            </p>
          </EmptyState>
        ) : (
          <>
            {menus.length !== MENU_COUNT ? (
              <Notice tone="info">
                The board returned {menus.length} menu lists; the contract
                expects {MENU_COUNT}. Lists are shown as returned — none are
                invented.
              </Notice>
            ) : null}
            <div className="dec-list-grid">
              {menus.map((menu, index) => (
                <SymbolListCard
                  key={`${menu.id}-${index}`}
                  kicker="Client menu"
                  title={menu.title}
                  description={menu.description}
                  note={menu.note}
                  symbols={menu.symbols}
                  count={menu.count}
                  onSelectStock={onSelectStock}
                  onOpenSymbol={onOpenSymbol}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {/* --------------------------------------------------------- 7 ranking lists */}
      <section className="dec-section" aria-labelledby="dec-predictions-title">
        <SectionHead
          eyebrow="Rankings · not a forecast"
          title="Prediction & ranking lists"
          id="dec-predictions-title"
          aside={
            <Badge tone="info">
              {predictions.length} of {PREDICTION_COUNT} lists
            </Badge>
          }
        >
          <p className="dec-disclaimer">
            <strong>Note:</strong> {PREDICTION_DISCLAIMER}. Each list is a
            deterministic ordering computed from stored EOD data — it does not
            know what happens next and is not a recommendation.
          </p>
        </SectionHead>

        {predictions.length === 0 ? (
          <EmptyState title="No ranking lists were returned">
            <p>
              The board response did not include any prediction or ranking
              lists. None are invented to fill the 7 list slots.
            </p>
          </EmptyState>
        ) : (
          <>
            {predictions.length !== PREDICTION_COUNT ? (
              <Notice tone="info">
                The board returned {predictions.length} ranking lists; the
                contract expects {PREDICTION_COUNT}. Lists are shown as
                returned — none are invented.
              </Notice>
            ) : null}
            <div className="dec-list-grid">
              {predictions.map((prediction, index) => (
                <SymbolListCard
                  key={`${prediction.id}-${index}`}
                  kicker="Rule-based ranking"
                  title={prediction.title}
                  description={prediction.description}
                  note={prediction.note}
                  symbols={prediction.symbols}
                  count={prediction.count}
                  onSelectStock={onSelectStock}
                  onOpenSymbol={onOpenSymbol}
                />
              ))}
            </div>
          </>
        )}
      </section>

      {/* --------------------------------------------------------- strategy priority */}
      <section className="dec-section" aria-labelledby="dec-priority-title">
        <SectionHead
          eyebrow="Strategy priority"
          title="Strategy priority table"
          id="dec-priority-title"
          aside={
            <Badge tone="warn">
              {priority.length} of {PRIORITY_COUNT} strategies
            </Badge>
          }
        >
          <p>
            Proposed ordering used to prefer one detected setup over another.
            Evidence is displayed only when the response carries a measured
            row with a sample and win rate.
          </p>
          <p className="dec-disclaimer">
            <strong>Disclaimer:</strong> {STRATEGY_DISCLAIMER}. Priorities are
            proposed, and priority-only strategies have no measured win rate
            shown here.
          </p>
        </SectionHead>

        {priority.length === 0 ? (
          <EmptyState title="No strategy priorities were returned">
            <p>
              No priorities or evidence rows were included in the board
              response. Nothing is filled in by hand.
            </p>
          </EmptyState>
        ) : (
          <>
            {priority.length !== PRIORITY_COUNT ? (
              <Notice tone="info">
                The board returned {priority.length} strategy priorities; the
                contract expects {PRIORITY_COUNT}. Rows are shown as returned —
                none are invented.
              </Notice>
            ) : null}

            <div className="dec-table-wrap dec-priority-table-wrap">
              <table className="table dec-priority-table">
                <thead>
                  <tr>
                    <th scope="col">Rank</th>
                    <th scope="col">Strategy</th>
                    <th scope="col" className="right">
                      Proposed priority
                    </th>
                    <th scope="col">Evidence / status</th>
                    <th scope="col">Note</th>
                  </tr>
                </thead>
                <tbody>
                  {priority.map((item) => (
                    <tr key={item.id}>
                      <td className="dec-rank">{fmtCount(item.rank)}</td>
                      <td>
                        <strong>{nonEmpty(item.name) ?? item.id}</strong>
                        <div className="dec-code">{item.id}</div>
                      </td>
                      <td className="right">
                        <strong className="dec-priority-num">
                          {fmtCount(item.priority)}
                        </strong>
                      </td>
                      <td>
                        <StrategyEvidence item={item} />
                      </td>
                      <td className="dec-note-cell">
                        {nonEmpty(item.note) ?? (
                          <Dash why="No note was returned for this strategy priority." />
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="dec-priority-cards">
              {priority.map((item) => (
                <article key={item.id} className="dec-priority-card">
                  <header className="dec-priority-card-head">
                    <span className="dec-rank">#{fmtCount(item.rank)}</span>
                    <strong>{nonEmpty(item.name) ?? item.id}</strong>
                    <Badge tone="neutral">
                      Priority {fmtCount(item.priority)}
                    </Badge>
                  </header>
                  <StrategyEvidence item={item} />
                  {nonEmpty(item.note) ? (
                    <p className="dec-muted small">{item.note}</p>
                  ) : null}
                </article>
              ))}
            </div>
          </>
        )}
      </section>

      {/* --------------------------------------------------------- rows */}
      <section className="dec-section" aria-labelledby="dec-rows-title">
        <SectionHead
          eyebrow="Scanned universe"
          title="Stock board"
          id="dec-rows-title"
          aside={<Badge tone="neutral">{fmtCount(rows.length)} rows</Badge>}
        >
          <p>
            Every active equity with a scored summary — sorted by state
            priority, then score, then symbol. Click a row to select the stock,
            or use “Open chart” to open its chart.
          </p>
        </SectionHead>

        <div className="dec-controls">
          <label className="dec-search">
            <span className="sr-only">Search stock rows</span>
            <Icon.Search />
            <input
              type="search"
              value={query}
              placeholder="Search symbol, name, sector, strategy…"
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </label>
          <label className="dec-select">
            <span className="sr-only">Filter by risk level</span>
            <select
              value={riskFilter}
              onChange={(event) =>
                setRiskFilter(event.target.value as "all" | RiskLevel)
              }
            >
              <option value="all">All risk levels</option>
              {RISK_ORDER.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="button button-ghost button-small"
            onClick={clearFilters}
            disabled={!filtersActive}
          >
            Clear filters
          </button>
        </div>

        <div
          className="dec-state-chips"
          role="group"
          aria-label="Filter stock rows by decision state"
        >
          <button
            type="button"
            className={`dec-filter-chip ${
              stateFilter === "all" ? "dec-filter-chip-on" : ""
            }`}
            aria-pressed={stateFilter === "all"}
            onClick={() => setStateFilter("all")}
          >
            All
            <span className="dec-chip-count">{fmtCount(rows.length)}</span>
          </button>
          {STATE_ORDER.map((id) => {
            const meta = stateMeta[id] ?? stateMetaFor(id);
            const count = stateCount(id);
            return (
              <button
                key={id}
                type="button"
                className={`dec-filter-chip dec-tone-${meta.tone} ${
                  stateFilter === id ? "dec-filter-chip-on" : ""
                }`}
                aria-pressed={stateFilter === id}
                title={meta.description}
                onClick={() => setStateFilter(id)}
              >
                {meta.label}
                <span className="dec-chip-count">
                  {count === null ? "—" : fmtCount(count)}
                </span>
              </button>
            );
          })}
        </div>

        <p className="dec-result-line" aria-live="polite">
          Showing <strong>{fmtCount(filtered.length)}</strong> of{" "}
          <strong>{fmtCount(rows.length)}</strong> rows
          {stateFilter !== "all"
            ? ` · state: ${stateMeta[stateFilter]?.label ?? stateFilter}`
            : ""}
          {riskFilter !== "all" ? ` · risk: ${riskFilter}` : ""}
          {query.trim() !== "" ? ` · search: “${query.trim()}”` : ""}.
        </p>

        {rows.length === 0 ? (
          <EmptyState title="No stock rows were returned">
            <p>
              The board response did not include any scored rows. Missing rows
              are not filled in with sample symbols.
            </p>
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No stocks match these filters"
            action={
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={clearFilters}
              >
                Clear filters
              </button>
            }
          >
            <p>Try a different state, risk level or search term.</p>
          </EmptyState>
        ) : (
          <>
            <div className="dec-table-wrap dec-rows-wrap">
              <table className="table dec-rows-table">
                <thead>
                  <tr>
                    <th scope="col">Symbol</th>
                    <th scope="col">State</th>
                    <th scope="col" className="right">
                      Score
                    </th>
                    <th scope="col">Risk</th>
                    <th scope="col">Verdict</th>
                    <th scope="col">Strategy</th>
                    <th scope="col">Plan (E / SL / T / R:R)</th>
                    <th scope="col">Smart money</th>
                    <th scope="col">Breakout</th>
                    <th scope="col" className="right">
                      Fund.
                    </th>
                    <th scope="col">Chart</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => {
                    const meta = stateMeta[row.state] ?? stateMetaFor(row.state);
                    const reasons = Array.isArray(row.reasons) ? row.reasons : [];
                    return (
                      <ClickableRow
                        key={row.symbol}
                        onClick={() => onSelectStock(row.symbol)}
                        className={
                          normalizeSymbol(row.symbol) === focusSymbol
                            ? "dec-row-focus"
                            : ""
                        }
                      >
                        <td>
                          <div className="dec-cell-symbol">
                            <strong>{row.symbol}</strong>
                            <span>{nonEmpty(row.name) ?? "Company name —"}</span>
                            {nonEmpty(row.sector) ? (
                              <small>{row.sector}</small>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <Badge tone={meta.tone} title={meta.description}>
                            {nonEmpty(row.stateLabel) ?? meta.label}
                          </Badge>
                        </td>
                        <td className="right">
                          <strong>{fmtScore(row.score)}</strong>
                          <small className="dec-max">/100</small>
                        </td>
                        <td>
                          <div className="dec-risk-cell">
                            {row.riskLevel === "Unknown" ? (
                              <UnknownChip why="Risk score not computed from stored data — not treated as low risk." />
                            ) : (
                              <Badge tone={riskLevelTone(row.riskLevel)}>
                                {row.riskLevel}
                              </Badge>
                            )}
                            <span className="dec-muted small">
                              {row.riskScore === null ? (
                                <Dash why="Risk score not computed." />
                              ) : (
                                `${fmtScore(row.riskScore)}/100`
                              )}
                            </span>
                          </div>
                        </td>
                        <td>
                          <div className="dec-verdict-cell">
                            <VerdictBadge verdict={row.verdict} />
                            <span className="dec-muted small">
                              {sideLabel(row.side)}
                            </span>
                          </div>
                        </td>
                        <td
                          title={
                            reasons.length > 0
                              ? reasons.join("\n")
                              : "No rule reasons were returned for this row."
                          }
                        >
                          <div className="dec-strategy-cell">
                            <span>
                              {nonEmpty(row.strategy) ?? "No setup detected"}
                            </span>
                            {row.swingSuitable ? (
                              <span className="dec-mini-pill">
                                Swing 3–10d
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td>
                          <PlanInline row={row} />
                        </td>
                        <td>
                          <Badge tone={smartMoneyTone(row.smartMoney)}>
                            {row.smartMoney}
                          </Badge>
                        </td>
                        <td>
                          <Badge tone={breakoutTone(row.breakout)}>
                            {row.breakout}
                          </Badge>
                        </td>
                        <td className="right">
                          {row.fundamentalScore === null ? (
                            <Dash why="Fundamental score not computed from stored inputs." />
                          ) : (
                            <>
                              <strong>{fmtScore(row.fundamentalScore)}</strong>
                              <small className="dec-max">/100</small>
                            </>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="button button-ghost button-small dec-chart-btn"
                            onClick={(event) => {
                              event.stopPropagation();
                              onOpenSymbol(row.symbol);
                            }}
                          >
                            Open chart
                          </button>
                        </td>
                      </ClickableRow>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="dec-row-cards">
              {filtered.map((row) => (
                <RowCard
                  key={row.symbol}
                  row={row}
                  info={stateMeta[row.state] ?? stateMetaFor(row.state)}
                  focused={normalizeSymbol(row.symbol) === focusSymbol}
                  onSelectStock={onSelectStock}
                  onOpenSymbol={onOpenSymbol}
                />
              ))}
            </div>
          </>
        )}

        <p className="dec-card-note">
          A dash means the value was not computed for that row; Unknown risk
          means the risk score is missing and is not treated as Low. Rule
          reasons are attached to each row and shown on the mobile cards.
        </p>
      </section>

      <UnavailableDisclosure unavailable={data.unavailable} />

      <p className="dec-footnote">{HONESTY_FOOTNOTE}</p>
    </>
  );
}

function StrategyEvidence({ item }: { item: StrategyPriorityItem }) {
  const status = item.status;
  const tone = strategyStatusTone(status);
  const evidence = item.evidence;
  if (status === "priority-only" || !evidence) {
    return (
      <div className="dec-evidence">
        <Badge tone={tone}>{strategyStatusLabel(status)}</Badge>
        <span className="dec-muted small">
          {status === "priority-only"
            ? "Priority only — no measured evidence or win rate."
            : `Status is ${strategyStatusLabel(status).toLowerCase()}, but no evidence row was returned.`}
        </span>
      </div>
    );
  }
  return (
    <div className="dec-evidence">
      <Badge tone={tone}>{strategyStatusLabel(status)}</Badge>
      <span className="dec-evidence-label">
        {nonEmpty(evidence.label) ?? "Evidence row"}
      </span>
      <span className="dec-evidence-meta">
        sample <strong>{fmtCount(evidence.sample)}</strong>
        {" · "}
        win rate{" "}
        {evidence.winRate === null ||
        !Number.isFinite(evidence.winRate) ? (
          <Dash why="Win rate was not computed from stored outcomes." />
        ) : (
          <strong>{evidence.winRate.toFixed(1)}%</strong>
        )}
      </span>
    </div>
  );
}

function PlanInline({ row }: { row: BoardRow }) {
  const targets = Array.isArray(row.targets) ? row.targets : [];
  return (
    <div className="dec-plan-inline">
      <span>
        <em>E</em>
        <PriceValue
          value={row.entry}
          why="Entry not computed — no active setup."
        />
      </span>
      <span>
        <em>SL</em>
        <PriceValue
          value={row.stop}
          why="Stop not computed — no active setup."
        />
      </span>
      <span>
        <em>T</em>
        {targets.length === 0 ? (
          <Dash why="No target levels computed — no active setup." />
        ) : (
          targets.map((target, index) => (
            <span key={`${target}-${index}`}>
              {index > 0 ? " / " : ""}
              {fmtPrice(target)}
            </span>
          ))
        )}
      </span>
      <span>
        <em>R:R</em>
        {row.riskReward === null ? (
          <Dash why="Risk/reward not computed — no setup geometry." />
        ) : (
          fmtRr(row.riskReward)
        )}
      </span>
    </div>
  );
}

function RowCard({
  row,
  info,
  focused,
  onSelectStock,
  onOpenSymbol,
}: {
  row: BoardRow;
  info: DecisionStateInfo;
  focused: boolean;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const reasons = Array.isArray(row.reasons) ? row.reasons : [];
  const targets = Array.isArray(row.targets) ? row.targets : [];
  const select = () => onSelectStock(row.symbol);
  return (
    <article
      className={`dec-row-card ${focused ? "dec-row-focus" : ""}`}
      role="button"
      tabIndex={0}
      aria-label={`Select ${row.symbol}, ${row.name || "company"}`}
      onClick={select}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      }}
    >
      <header className="dec-row-card-head">
        <div className="dec-row-card-id">
          <div className="dec-row-card-symbol">
            <strong>{row.symbol}</strong>
            <Badge tone={info.tone} title={info.description}>
              {nonEmpty(row.stateLabel) ?? info.label}
            </Badge>
            <VerdictBadge verdict={row.verdict} />
          </div>
          <span className="dec-row-card-name">
            {nonEmpty(row.name) ?? "Company name —"}
            {nonEmpty(row.sector) ? ` · ${row.sector}` : ""}
          </span>
        </div>
        <div className="dec-row-card-price">
          <strong>
            <PriceValue
              value={row.price}
              why="Price not stored for this session."
            />
          </strong>
          <Delta value={row.changePercent} />
        </div>
      </header>

      <div className="dec-row-card-plan">
        <div>
          <span>Entry</span>
          <strong>
            <PriceValue
              value={row.entry}
              why="Entry not computed — no active setup."
            />
          </strong>
        </div>
        <div>
          <span>Stop</span>
          <strong>
            <PriceValue
              value={row.stop}
              why="Stop not computed — no active setup."
            />
          </strong>
        </div>
        <div>
          <span>Targets</span>
          <strong>
            {targets.length === 0 ? (
              <Dash why="No target levels computed — no active setup." />
            ) : (
              targets.map((target, index) => (
                <span key={`${target}-${index}`}>
                  {index > 0 ? " / " : ""}
                  {fmtPrice(target)}
                </span>
              ))
            )}
          </strong>
        </div>
        <div>
          <span>R:R</span>
          <strong>
            {row.riskReward === null ? (
              <Dash why="Risk/reward not computed — no setup geometry." />
            ) : (
              fmtRr(row.riskReward)
            )}
          </strong>
        </div>
      </div>

      <div className="dec-kv-grid">
        <div className="dec-kv">
          <span>Score</span>
          <strong>
            {fmtScore(row.score)}
            <small className="dec-max">/100</small>
          </strong>
        </div>
        <div className="dec-kv">
          <span>Risk</span>
          <strong>
            {row.riskLevel === "Unknown" ? (
              <UnknownChip why="Risk score not computed from stored data — not treated as low risk." />
            ) : (
              <>
                {row.riskLevel}{" "}
                {row.riskScore === null ? (
                  <Dash why="Risk score not computed." />
                ) : (
                  `· ${fmtScore(row.riskScore)}/100`
                )}
              </>
            )}
          </strong>
        </div>
        <div className="dec-kv">
          <span>Strategy</span>
          <strong>
            {nonEmpty(row.strategy) ?? "No setup detected"}
            {row.swingSuitable ? " · Swing 3–10d" : ""}
          </strong>
        </div>
        <div className="dec-kv">
          <span>Smart money</span>
          <strong>{row.smartMoney}</strong>
        </div>
        <div className="dec-kv">
          <span>Breakout</span>
          <strong>{row.breakout}</strong>
        </div>
        <div className="dec-kv">
          <span>Fund. score</span>
          <strong>
            {row.fundamentalScore === null ? (
              <Dash why="Fundamental score not computed from stored inputs." />
            ) : (
              <>
                {fmtScore(row.fundamentalScore)}
                <small className="dec-max">/100</small>
              </>
            )}
          </strong>
        </div>
      </div>

      {reasons.length > 0 ? (
        <ul className="dec-row-card-reasons">
          {reasons.slice(0, 3).map((reason, index) => (
            <li key={index}>{reason}</li>
          ))}
        </ul>
      ) : null}

      <footer className="dec-row-card-foot">
        <SideBadge side={row.side} />
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={(event) => {
            event.stopPropagation();
            onOpenSymbol(row.symbol);
          }}
        >
          Open chart
        </button>
      </footer>
    </article>
  );
}
