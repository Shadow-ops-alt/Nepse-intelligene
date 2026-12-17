import { useEffect, useState } from "react";
import { Badge, Card, Notice, Spinner } from "../../components/ui";
import { useDecisionDetail, useSymbolOptions } from "./hooks";
import {
  ChartStrategyStatusBadge,
  Dash,
  DecisionDetailHeader,
  DetailErrorCard,
  DetailPrompt,
  PanelMasthead,
  PriceValue,
  SideBadge,
  SymbolPicker,
  TextValue,
  UnavailableDisclosure,
  UnexpectedDetailCard,
} from "./parts";
import {
  CHART_STRATEGY_COUNT,
  HONESTY_FOOTNOTE,
  SWING_ENTRY_MODE_COUNT,
  SWING_HORIZON_COUNT,
  entryModeLabel,
  fmtConfidence,
  fmtCount,
  fmtPrice,
  fmtRr,
  horizonStatusLabel,
  horizonStatusTone,
  journalHash,
  normalizeSymbol,
  nonEmpty,
  tradePlanHash,
} from "./format";
import type {
  ChartStrategy,
  SwingEntryMode,
  SwingHorizon,
  SwingModule,
  SwingPlan,
} from "./types";
import "./decision.css";

export interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}

export function SwingPanel({
  initialSymbol,
  onSelectStock,
  onOpenSymbol,
  onNavigate,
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
        eyebrow="AI PRO 2 · Swing Trading"
        title="Swing Trading (3–10 sessions)"
        subtitle="Rule-based swing plan, the five entry modes, 3 / 5 / 7 / 10-session horizons and four chart strategy confluences from stored EOD candles — reference levels, not instructions and not a forecast."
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
          Search for a symbol or pick one above to view its rule-based 3–10
          session swing plan, entry modes, horizons and chart strategies.
        </DetailPrompt>
      ) : null}

      {symbol && state.loading && !detail ? (
        <Card title={`Loading ${symbol}`} subtitle="Swing decision detail">
          <Spinner label={`Loading swing detail for ${symbol}`} />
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
            eyebrow="Swing trading · rule-based detail"
            onOpenSymbol={onOpenSymbol}
          />

          <SwingPlanCard plan={detail.swing?.plan} />

          <SwingActionsCard
            swing={detail.swing}
            symbol={normalizeSymbol(detail.symbol)}
            onNavigate={onNavigate}
            onOpenSymbol={onOpenSymbol}
          />

          <EntryModesCard modes={detail.swing?.entryModes ?? []} />

          <HorizonsCard horizons={detail.swing?.horizons ?? []} />

          <ChartStrategiesCard strategies={detail.chartStrategies} />

          <UnavailableDisclosure unavailable={detail.unavailable} />

          <p className="dec-footnote">{HONESTY_FOOTNOTE}</p>
        </>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- swing plan

function SwingPlanCard({ plan }: { plan: SwingPlan | null | undefined }) {
  if (!plan) {
    return (
      <Card
        title="Swing plan"
        subtitle="Rule-based reference levels for a 3–10 session swing"
      >
        <p className="dec-muted small">
          The response did not include a swing plan for this symbol. No levels
          are estimated.
        </p>
      </Card>
    );
  }

  const targets = Array.isArray(plan.targets) ? plan.targets : [];
  const hasZone =
    plan.entryZoneLow !== null &&
    plan.entryZoneHigh !== null &&
    Number.isFinite(plan.entryZoneLow) &&
    Number.isFinite(plan.entryZoneHigh);
  const noLevels =
    plan.entry === null &&
    plan.stop === null &&
    targets.length === 0 &&
    plan.riskReward === null;

  return (
    <Card
      title="Swing plan"
      subtitle="Rule-based reference levels for a 3–10 session swing — not instructions, not a forecast"
      action={<Badge tone="neutral">Rule-based levels</Badge>}
    >
      {noLevels ? (
        <Notice tone="info">
          No active swing level was computed for this symbol. Missing levels
          stay — and are not estimated.
        </Notice>
      ) : null}

      <div className="dec-kv-grid dec-kv-grid-wide">
        <div className="dec-kv">
          <span>Entry</span>
          <strong>
            <PriceValue
              value={plan.entry}
              why="Entry not computed — no active swing setup."
            />
          </strong>
        </div>
        <div className="dec-kv">
          <span>Entry zone</span>
          <strong>
            {hasZone ? (
              `${fmtPrice(plan.entryZoneLow)} – ${fmtPrice(plan.entryZoneHigh)}`
            ) : (
              <Dash why="Entry zone not computed — both zone bounds are required." />
            )}
          </strong>
        </div>
        <div className="dec-kv">
          <span>Stop loss</span>
          <strong>
            <PriceValue
              value={plan.stop}
              why="Stop loss not computed — no active swing setup."
            />
          </strong>
        </div>
        {targets.length > 0 ? (
          targets.map((target, index) => (
            <div className="dec-kv" key={`${target}-${index}`}>
              <span>Target {index + 1}</span>
              <strong>
                <PriceValue value={target} why="Target level not stored." />
              </strong>
            </div>
          ))
        ) : (
          <div className="dec-kv">
            <span>Targets</span>
            <strong>
              <Dash why="No target levels were computed for this swing plan." />
            </strong>
          </div>
        )}
        <div className="dec-kv">
          <span>Risk / reward</span>
          <strong>
            {plan.riskReward === null || !Number.isFinite(plan.riskReward) ? (
              <Dash why="Risk/reward not computed — no setup geometry." />
            ) : (
              fmtRr(plan.riskReward)
            )}
          </strong>
        </div>
        <div className="dec-kv">
          <span>Confidence</span>
          <strong>
            {plan.confidence === null ||
            !Number.isFinite(plan.confidence) ? (
              <Dash why="Confidence not computed for this swing plan." />
            ) : (
              fmtConfidence(plan.confidence)
            )}
          </strong>
        </div>
      </div>

      <div className="dec-basis-note">
        <span className="dec-eyebrow">Plan basis</span>
        <p>
          {nonEmpty(plan.basis) ?? (
            <Dash why="No plan basis text was returned for this swing plan." />
          )}
        </p>
      </div>

      <p className="dec-card-note">
        Entry, stop and targets come from rule-based setup geometry on stored
        EOD candles. Levels are reference points, not instructions.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- manual actions

function SwingActionsCard({
  swing,
  symbol,
  onNavigate,
  onOpenSymbol,
}: {
  swing: SwingModule | null | undefined;
  symbol: string;
  onNavigate?: (path: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const journalHref = journalHash(symbol, swing?.journalLink);
  const tradePlanHref = tradePlanHash(symbol);
  const backendNote = nonEmpty(swing?.note);
  const canNavigate = typeof onNavigate === "function";
  const go = (path: string) => {
    if (onNavigate && symbol) onNavigate(path);
  };

  return (
    <Card
      title="Journal & trade plan (manual)"
      subtitle="Manual follow-through only — nothing here places an order"
      action={<Badge tone="warn">Manual action only</Badge>}
    >
      <div className="dec-action-row">
        <button
          type="button"
          className="button"
          onClick={() => go(journalHref)}
          disabled={!canNavigate || !symbol}
          title={
            canNavigate
              ? `Open ${journalHref}`
              : "Navigation is not wired in this view."
          }
        >
          Open journal
        </button>
        <button
          type="button"
          className="button button-ghost"
          onClick={() => go(tradePlanHref)}
          disabled={!canNavigate || !symbol}
          title={
            canNavigate
              ? `Open ${tradePlanHref}`
              : "Navigation is not wired in this view."
          }
        >
          Open trade plan
        </button>
        <button
          type="button"
          className="button button-ghost"
          onClick={() => {
            if (symbol) onOpenSymbol(symbol);
          }}
          disabled={!symbol}
        >
          Open chart
        </button>
      </div>

      <p className="dec-manual-note" role="note">
        <strong>Note:</strong> manual journal only — no automatic order
        placement. Journal entries and trade plans are local manual records;
        nothing is sent to a broker and no real order is placed by this app.
      </p>

      {backendNote ? <p className="dec-card-note">{backendNote}</p> : null}

      <p className="dec-card-note">
        Journal route: <code>{journalHref}</code> · Trade-plan route:{" "}
        <code>{tradePlanHref}</code>
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- entry modes

function EntryModesCard({ modes }: { modes: SwingEntryMode[] }) {
  const items = Array.isArray(modes) ? modes : [];
  const active = items.filter((mode) => mode.active);

  return (
    <Card
      title="Entry modes"
      subtitle="The five client entry modes — the active one is the mode the rule-based plan currently matches"
      action={
        <Badge tone="neutral">
          {items.length} of {SWING_ENTRY_MODE_COUNT} modes
        </Badge>
      }
    >
      {items.length > 0 && items.length !== SWING_ENTRY_MODE_COUNT ? (
        <Notice tone="info">
          The response returned {items.length} entry modes; the contract
          expects {SWING_ENTRY_MODE_COUNT}. Modes are shown as returned.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <p className="dec-muted small">
          No entry modes were returned for this symbol.
        </p>
      ) : (
        <div className="dec-mode-grid">
          {items.map((mode, index) => (
            <article
              key={`${mode.id}-${index}`}
              className={`dec-mode-card ${mode.active ? "dec-mode-active" : ""}`}
            >
              <header className="dec-mode-head">
                <strong>
                  {nonEmpty(mode.label) ?? entryModeLabel(mode.id)}
                </strong>
                {mode.active ? (
                  <Badge tone="good">Active</Badge>
                ) : (
                  <Badge tone="neutral">Not active</Badge>
                )}
              </header>
              <span className="dec-code">{mode.id}</span>
              <p>
                {nonEmpty(mode.description) ??
                  "No description was returned for this entry mode."}
              </p>
            </article>
          ))}
        </div>
      )}

      <p className="dec-card-note">
        {active.length === 0
          ? "No entry mode is marked active for this symbol."
          : active.length === 1
            ? `Active mode: ${
                nonEmpty(active[0]?.label) ??
                entryModeLabel(active[0]?.id ?? "none")
              }.`
            : `Multiple modes are marked active: ${active
                .map((mode) => nonEmpty(mode.label) ?? entryModeLabel(mode.id))
                .join(", ")}.`}
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- horizons

function HorizonsCard({ horizons }: { horizons: SwingHorizon[] }) {
  const items = Array.isArray(horizons)
    ? [...horizons].sort((a, b) => a.sessions - b.sessions)
    : [];

  return (
    <Card
      title="Swing horizons (3 / 5 / 7 / 10 sessions)"
      subtitle="Expiry dates come from the stored trading-session calendar; sessions remaining and status are shown as returned. Days mean trading sessions."
      action={
        <Badge tone="neutral">
          {items.length} of {SWING_HORIZON_COUNT} horizons
        </Badge>
      }
    >
      {items.length > 0 && items.length !== SWING_HORIZON_COUNT ? (
        <Notice tone="info">
          The response returned {items.length} horizons; the contract expects{" "}
          {SWING_HORIZON_COUNT}. Horizons are shown as returned.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <p className="dec-muted small">
          No swing horizons were returned for this symbol.
        </p>
      ) : (
        <div className="dec-horizon-grid">
          {items.map((horizon, index) => {
            const tone = horizonStatusTone(horizon.status);
            return (
              <article
                key={`${horizon.sessions}-${index}`}
                className={`dec-horizon-card dec-tone-${tone}`}
              >
                <header className="dec-horizon-head">
                  <strong>
                    {nonEmpty(horizon.label) ??
                      `${horizon.sessions}-session horizon`}
                  </strong>
                  <Badge tone={tone}>
                    {horizonStatusLabel(horizon.status)}
                  </Badge>
                </header>
                <div className="dec-horizon-rows">
                  <div>
                    <span>Expiry date</span>
                    <strong>
                      <TextValue
                        value={horizon.expiryDate}
                        why="Expiry date not derivable from the stored trading-session calendar."
                      />
                    </strong>
                  </div>
                  <div>
                    <span>Sessions remaining</span>
                    <strong>
                      {horizon.sessionsRemaining === null ||
                      !Number.isFinite(horizon.sessionsRemaining) ? (
                        <Dash why="Sessions remaining could not be counted from stored sessions." />
                      ) : (
                        fmtCount(horizon.sessionsRemaining)
                      )}
                    </strong>
                  </div>
                  <div>
                    <span>Entry mode</span>
                    <strong>{entryModeLabel(horizon.entryMode)}</strong>
                  </div>
                </div>
                <p className="dec-item-note">
                  {nonEmpty(horizon.note) ??
                    "No note was returned for this horizon."}
                </p>
              </article>
            );
          })}
        </div>
      )}

      <p className="dec-card-note">
        An eligible horizon is rule-eligible on stored sessions — it is not a
        promise that a move completes inside that window.
      </p>
    </Card>
  );
}

// ---------------------------------------------------------------- chart strategies

function ChartStrategiesCard({
  strategies,
}: {
  strategies: ChartStrategy[];
}) {
  const items = Array.isArray(strategies) ? strategies : [];
  return (
    <Card
      title="Chart strategy confluences"
      subtitle="The four client chart strategies — confluences of stored-candle rules with entry, stop, targets and basis"
      action={
        <Badge tone="neutral">
          {items.length} of {CHART_STRATEGY_COUNT}
        </Badge>
      }
    >
      {items.length > 0 && items.length !== CHART_STRATEGY_COUNT ? (
        <Notice tone="info">
          The response returned {items.length} chart strategies; the contract
          expects {CHART_STRATEGY_COUNT}. Strategies are shown as returned.
        </Notice>
      ) : null}

      {items.length === 0 ? (
        <p className="dec-muted small">
          No chart strategies were returned for this symbol.
        </p>
      ) : (
        <div className="dec-strategy-grid">
          {items.map((item, index) => {
            const targets = Array.isArray(item.targets) ? item.targets : [];
            return (
              <article
                key={`${item.id}-${index}`}
                className={`dec-chart-strategy-card ${
                  item.status === "none" ? "dec-item-absent" : ""
                }`}
              >
                <header className="dec-detect-head">
                  <strong>{nonEmpty(item.label) ?? item.id}</strong>
                  <div className="dec-badge-cluster">
                    <ChartStrategyStatusBadge status={item.status} />
                    <SideBadge side={item.side} />
                  </div>
                </header>
                <div className="dec-kv-grid">
                  <div className="dec-kv">
                    <span>Entry</span>
                    <strong>
                      <PriceValue
                        value={item.entry}
                        why="Entry not computed for this strategy."
                      />
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Stop</span>
                    <strong>
                      <PriceValue
                        value={item.stop}
                        why="Stop not computed for this strategy."
                      />
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Targets</span>
                    <strong>
                      {targets.length === 0 ? (
                        <Dash why="No target levels computed for this strategy." />
                      ) : (
                        targets.map((target, targetIndex) => (
                          <span key={`${target}-${targetIndex}`}>
                            {targetIndex > 0 ? " / " : ""}
                            {fmtPrice(target)}
                          </span>
                        ))
                      )}
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>R:R</span>
                    <strong>
                      {item.riskReward === null ||
                      !Number.isFinite(item.riskReward) ? (
                        <Dash why="Risk/reward not computed for this strategy." />
                      ) : (
                        fmtRr(item.riskReward)
                      )}
                    </strong>
                  </div>
                  <div className="dec-kv">
                    <span>Confidence</span>
                    <strong>
                      {item.confidence === null ||
                      !Number.isFinite(item.confidence) ? (
                        <Dash why="Confidence not computed for this strategy." />
                      ) : (
                        fmtConfidence(item.confidence)
                      )}
                    </strong>
                  </div>
                </div>
                <div className="dec-basis-note">
                  <span className="dec-eyebrow">Basis</span>
                  <p>
                    {nonEmpty(item.basis) ?? (
                      <Dash why="No basis text was returned for this strategy." />
                    )}
                  </p>
                </div>
                {nonEmpty(item.note) ? (
                  <p className="dec-item-note">{item.note}</p>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <p className="dec-card-note">
        Strategy labels are geometric rules over stored EOD candles (fair-value
        gap, order block, demand base or chart pattern). None is a forecast or
        an order instruction.
      </p>
    </Card>
  );
}
