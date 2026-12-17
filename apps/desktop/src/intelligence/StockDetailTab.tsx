import { useMemo, useState, type FormEvent } from "react";
import { useIntelligenceStockDetail } from "./hooks";
import { Badge, Card, Delta, Notice } from "../components/ui";
import { Icon } from "../components/icons";
import type { Company } from "../types";
import type {
  IntelligenceChecklistItem,
  IntelligenceRiskCategory,
  IntelligenceStockDetail,
  IntelligenceStockSummary,
} from "./types";
import {
  AlertList,
  ImbalanceMeter,
  KeyValue,
  LargeTradeValue,
  NullDash,
  PriceOrUnknown,
  PriceVolumePanel,
  PressureBar,
  RiskLevelBadge,
  SmartMoneyPills,
  StatusBadge,
  UnknownBadge,
  UnavailableDisclosure,
  VerdictBadge,
} from "./shared";
import {
  fmtPlain,
  fmtPrice,
  fmtSigned,
  fundamentalRatingTone,
  riskLevelTone,
  sideLabel,
  sideTone,
  valuationTone,
} from "./format";
import {
  PRESSURE_FORMULA,
  RISK_CATEGORY_EXPLANATIONS,
  UNAVAILABLE_FALLBACK,
} from "./labels";
import { DetailLoadError, DetailLoading, DetailPrompt } from "./StateViews";

interface SymbolOption {
  symbol: string;
  name: string;
}

export function StockDetailTab({
  symbol,
  companies,
  topStocks,
  onSelectSymbol,
  onOpenSymbol,
}: {
  symbol: string;
  companies: Company[];
  topStocks: IntelligenceStockSummary[];
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const { state, detail } = useIntelligenceStockDetail(symbol);

  return (
    <div className="intel-tab">
      <SymbolPicker
        symbol={symbol}
        companies={companies}
        topStocks={topStocks}
        onPick={onSelectSymbol}
      />

      {!symbol && (
        <DetailPrompt>
          Search for a symbol or pick one of the scanned stocks to view its
          rule-based detail, checklist, risk breakdown and trade plan.
        </DetailPrompt>
      )}

      {symbol && state.loading && !detail && (
        <DetailLoading label={`Loading intelligence for ${symbol}`} />
      )}

      {symbol && !detail && state.error && (
        <DetailLoadError
          symbol={symbol}
          error={state.error}
          onRetry={state.reload}
        />
      )}

      {detail && (
        <>
          {state.error && (
            <Notice tone="error">
              Refresh failed: {state.error}{" "}
              <button type="button" className="linklike" onClick={state.reload}>
                Try again
              </button>
            </Notice>
          )}

          <section className="intel-detail-hero" aria-label={`Stock detail for ${detail.symbol}`}>
            <div className="intel-detail-hero-head">
              <div className="intel-detail-id">
                <span className="intel-eyebrow">Stock detail · rule-based</span>
                <div className="intel-detail-title">
                  <h2>{detail.symbol}</h2>
                  <span className="intel-detail-name">{detail.name}</span>
                  {detail.sector && (
                    <Badge tone="neutral">{detail.sector}</Badge>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => onOpenSymbol(detail.symbol)}
              >
                Open chart
              </button>
            </div>

            <div className="intel-detail-status">
              <StatusBadge status={detail.status} />
              <VerdictBadge verdict={detail.verdict} />
              <Badge tone={sideTone(detail.side)}>{sideLabel(detail.side)}</Badge>
              <span className="intel-detail-price">
                <strong>{fmtPrice(detail.price)}</strong>
                <Delta value={detail.changePercent} pill />
              </span>
              <span className="intel-detail-score">
                Score <strong>{detail.score}</strong>/100
              </span>
              <span className="intel-detail-score">
                Risk{" "}
                {detail.riskScore === null ? (
                  <NullDash why="Risk score not computed for this symbol." />
                ) : (
                  `${detail.riskScore}/100`
                )}
              </span>
              <span className="intel-detail-score">
                Fundamentals{" "}
                {detail.fundamentalScore === null ? (
                  <NullDash why="Fundamental score not computed for this symbol." />
                ) : (
                  `${detail.fundamentalScore}/100`
                )}
              </span>
            </div>

            <p className="intel-detail-horizon">
              {detail.holdingPeriod} swing horizon
              {detail.strategy ? ` · ${detail.strategy}` : " · no setup detected"}
              {detail.confidence !== null
                ? ` · confidence ${detail.confidence}/100`
                : ""}
            </p>

            <p className="intel-legend-line">
              Where the free feed lacks an input it is shown as <strong>—</strong>{" "}
              or a deliberate <strong>Unknown</strong> chip with the reason —
              never filled with an estimate.
            </p>

            {detail.reasons.length > 0 && (
              <div className="intel-reasons-box">
                <span className="intel-eyebrow">
                  Why this score ({detail.score}/100)
                </span>
                <ul>
                  {detail.reasons.map((reason, index) => (
                    <li key={index}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <div className="intel-detail-grid">
            <Card
              title="Buy / sell pressure (EOD proxy)"
              subtitle="Latest stored session — not live order flow"
            >
              <div className="intel-pressure-card">
                <PressureBar
                  label="Buy pressure"
                  value={detail.buyPressure}
                  tone="good"
                />
                <PressureBar
                  label="Sell pressure"
                  value={detail.sellPressure}
                  tone="bad"
                />
                <div className="intel-pressure-row">
                  <div className="intel-pressure-head">
                    <span>Order imbalance</span>
                    {detail.orderImbalance === null ? (
                      <UnknownBadge why="Order imbalance was not computed for this symbol." />
                    ) : (
                      <strong>
                        {fmtSigned(detail.orderImbalance, 0)}
                        <small> / ±100</small>
                      </strong>
                    )}
                  </div>
                  <ImbalanceMeter value={detail.orderImbalance} />
                </div>
              </div>
              <div className="intel-kv-grid intel-kv-grid-spaced">
                <KeyValue label="Volume vs avg">
                  {detail.volumeVsAverage === null ? (
                    <NullDash why="Volume versus its 20-session average was not computed." />
                  ) : (
                    detail.volumeVsAverage.toFixed(2)
                  )}
                </KeyValue>
                <KeyValue label="Large trade">
                  <LargeTradeValue value={detail.largeTrade} />
                </KeyValue>
              </div>
              <p className="intel-formula">{PRESSURE_FORMULA}</p>
            </Card>

            <Card
              title="Smart-money signals"
              subtitle="Rule-based evidence from stored candles and floorsheet"
            >
              <SmartMoneyPills stock={detail} />
              <div className="intel-kv-grid intel-kv-grid-spaced">
                <KeyValue label="RSI">
                  {detail.rsi === null ? (
                    <NullDash why="RSI not computed for this symbol." />
                  ) : (
                    detail.rsi.toFixed(1)
                  )}
                </KeyValue>
                <KeyValue label="Volume ratio">
                  {detail.volumeRatio === null ? (
                    <NullDash why="Volume ratio not computed for this symbol." />
                  ) : (
                    `${detail.volumeRatio.toFixed(2)}×`
                  )}
                </KeyValue>
              </div>
              <p className="intel-card-note">
                Pills count detected rules on stored candles and floorsheet
                trades. They do not represent live institutional orders or
                broker flow.
              </p>
            </Card>
          </div>

          <FundamentalCard detail={detail} />

          <RiskBreakdownCard risk={detail.risk} />

          <ChecklistCard checklist={detail.checklist} />

          <Card title="Conclusion" subtitle="Rule-based bullets true for this stock">
            {detail.conclusion.length === 0 ? (
              <p className="intel-muted small">
                No conclusion bullets were returned for this symbol.
              </p>
            ) : (
              <ul className="intel-bullets">
                {detail.conclusion.map((line, index) => (
                  <li key={index}>{line}</li>
                ))}
              </ul>
            )}
          </Card>

          <Card
            title="Trade plan"
            subtitle={`${detail.holdingPeriod} swing horizon · reference levels, not advice`}
          >
            <div className="intel-plan-grid">
              <KeyValue label="Entry">
                <PriceOrUnknown
                  value={detail.entry}
                  why="Entry not computed — no active setup."
                />
              </KeyValue>
              <KeyValue label="Stop loss">
                <PriceOrUnknown
                  value={detail.stop}
                  why="Stop not computed — no active setup."
                />
              </KeyValue>
              {[0, 1, 2].map((index) => {
                const target = detail.targets[index];
                return (
                  <KeyValue key={`target-${index}`} label={`Target ${index + 1}`}>
                    {target === undefined ? (
                      <NullDash why="No stored target at this level." />
                    ) : (
                      fmtPrice(target)
                    )}
                  </KeyValue>
                );
              })}
              <KeyValue label="R:R">
                {detail.riskReward === null ? (
                  <NullDash why="Risk/reward not computed — no setup geometry." />
                ) : (
                  `${detail.riskReward.toFixed(2)}×`
                )}
              </KeyValue>
              <KeyValue label="Confidence">
                {detail.confidence === null ? (
                  <NullDash why="Confidence not computed — no active setup." />
                ) : (
                  `${detail.confidence}/100`
                )}
              </KeyValue>
              <KeyValue label="Holding">
                {detail.holdingPeriod}
              </KeyValue>
              <KeyValue label="Strategy">
                {detail.strategy ?? (
                  <NullDash why="No setup was detected for this symbol." />
                )}
              </KeyValue>
            </div>
            {detail.targetsBasis.length > 0 && (
              <div className="intel-plan-basis">
                <span className="intel-eyebrow">Target basis</span>
                <ul>
                  {detail.targetsBasis.map((basis, index) => (
                    <li key={index}>{basis}</li>
                  ))}
                </ul>
              </div>
            )}
            <p className="intel-card-note">
              Levels come from rule-based setup geometry on stored candles.
              Entry, stop and targets are reference points, not instructions.
            </p>
          </Card>

          <div className="intel-detail-grid">
            <Card title="Invalidation" subtitle="Setup cancelled when…">
              {detail.invalidation ? (
                <p className="intel-invalidation">{detail.invalidation}</p>
              ) : (
                <p className="intel-muted small">
                  No explicit invalidation rule was returned — there is no
                  active setup to cancel.
                </p>
              )}
            </Card>

            <Card
              title="Valuation"
              subtitle="From stored earnings and book value"
            >
              <div className="intel-valuation">
                {detail.valuation.label === "Unknown" ? (
                  <UnknownBadge
                    why={
                      detail.valuation.note ||
                      "Valuation inputs are missing from the stored snapshot."
                    }
                  />
                ) : (
                  <Badge tone={valuationTone(detail.valuation.label)}>
                    {detail.valuation.label}
                  </Badge>
                )}
                <p className={detail.valuation.note ? undefined : "intel-muted small"}>
                  {detail.valuation.note || "No valuation note was stored."}
                </p>
              </div>
            </Card>
          </div>

          <div className="intel-detail-grid">
            <Card
              title="Price & volume relationship"
              subtitle="5-session price move against volume participation"
            >
              <PriceVolumePanel priceVolume={detail.priceVolume} />
            </Card>

            <Card
              title="Sector comparison"
              subtitle={detail.sectorCompare.sector || "Stored sector comparison"}
            >
              <div className="intel-kv-grid intel-kv-grid-wide">
                <KeyValue label="Sector avg change">
                  <Delta value={detail.sectorCompare.sectorAvgChange} pill />
                </KeyValue>
                <KeyValue label="Stock change">
                  <Delta value={detail.sectorCompare.stockChange} pill />
                </KeyValue>
                <KeyValue label="Rank in sector">
                  {detail.sectorCompare.rankInSector === null ? (
                    <NullDash why="Sector rank was not computed." />
                  ) : (
                    `#${detail.sectorCompare.rankInSector} of ${detail.sectorCompare.sectorCount}`
                  )}
                </KeyValue>
                <KeyValue label="Sector stocks">
                  {detail.sectorCompare.sectorCount}
                </KeyValue>
                <KeyValue label="Relative strength">
                  {detail.sectorCompare.relStrength === null ? (
                    <NullDash why="Relative strength was not computed." />
                  ) : (
                    fmtPlain(detail.sectorCompare.relStrength)
                  )}
                </KeyValue>
              </div>
            </Card>
          </div>

          <Card title="Alerts" subtitle="Current conditions true from stored data">
            <AlertList
              alerts={detail.alerts}
              onSelectSymbol={onSelectSymbol}
            />
          </Card>

          <UnavailableDisclosure unavailable={detail.unavailable} />
        </>
      )}
    </div>
  );
}

function SymbolPicker({
  symbol,
  companies,
  topStocks,
  onPick,
}: {
  symbol: string;
  companies: Company[];
  topStocks: IntelligenceStockSummary[];
  onPick: (symbol: string) => void;
}) {
  const [query, setQuery] = useState("");

  const options = useMemo<SymbolOption[]>(() => {
    const seen = new Map<string, string>();
    for (const company of companies) {
      const key = company.symbol.trim().toUpperCase();
      if (key && !seen.has(key)) seen.set(key, company.name);
    }
    for (const stock of topStocks) {
      const key = stock.symbol.trim().toUpperCase();
      if (key && (!seen.has(key) || stock.name)) seen.set(key, stock.name);
    }
    return [...seen.entries()]
      .map(([key, name]) => ({ symbol: key, name }))
      .sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [companies, topStocks]);

  const quickPicks = useMemo<SymbolOption[]>(() => {
    const seen = new Set<string>();
    const list: SymbolOption[] = [];
    for (const stock of topStocks) {
      const key = stock.symbol.trim().toUpperCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({ symbol: key, name: stock.name });
      if (list.length >= 10) break;
    }
    if (list.length > 0) return list;
    return options.slice(0, 10);
  }, [topStocks, options]);

  const matches = useMemo<SymbolOption[]>(() => {
    const needle = query.trim().toUpperCase();
    if (!needle) return [];
    return options
      .filter(
        (option) =>
          option.symbol.includes(needle) ||
          option.name.toUpperCase().includes(needle),
      )
      .slice(0, 12);
  }, [options, query]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const needle = query.trim().toUpperCase();
    if (!needle) return;
    const exact = options.find((option) => option.symbol === needle);
    onPick(exact ? exact.symbol : needle);
    setQuery("");
  };

  return (
    <div className="intel-picker">
      <form className="intel-symbol-form" onSubmit={submit}>
        <label className="intel-search">
          <span className="sr-only">Search symbol or company</span>
          <Icon.Search />
          <input
            type="search"
            value={query}
            placeholder="Search symbol or company (e.g. NABIL)…"
            onChange={(event) => setQuery(event.target.value)}
            autoComplete="off"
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

      {query.trim() !== "" ? (
        <div className="intel-picker-results">
          {matches.length === 0 ? (
            <p className="intel-muted small">
              No stored company matches “{query.trim()}”. Press Load to try the
              exact symbol.
            </p>
          ) : (
            matches.map((option) => (
              <button
                key={option.symbol}
                type="button"
                className={`intel-picker-option ${
                  option.symbol === symbol ? "intel-picker-active" : ""
                }`}
                onClick={() => {
                  onPick(option.symbol);
                  setQuery("");
                }}
              >
                <strong>{option.symbol}</strong>
                {option.name && <span>{option.name}</span>}
              </button>
            ))
          )}
        </div>
      ) : (
        quickPicks.length > 0 && (
          <div className="intel-picker-quick">
            <span className="intel-eyebrow">Quick pick</span>
            <div className="intel-picker-chips">
              {quickPicks.map((option) => (
                <button
                  key={option.symbol}
                  type="button"
                  className={`intel-picker-chip ${
                    option.symbol === symbol ? "intel-picker-active" : ""
                  }`}
                  onClick={() => onPick(option.symbol)}
                  title={option.name}
                >
                  {option.symbol}
                </button>
              ))}
            </div>
          </div>
        )
      )}
    </div>
  );
}

function FundamentalCard({ detail }: { detail: IntelligenceStockDetail }) {
  const fundamental = detail.fundamental;
  return (
    <Card
      title="Fundamentals"
      subtitle="From the stored fundamentals snapshot — missing fields are not estimated"
    >
      <div className="intel-fund-head">
        <span className="intel-eyebrow">Rating</span>
        {fundamental.rating === "Unknown" ? (
          <UnknownBadge why="The free feed's stored fundamentals snapshot has no rating input for this symbol." />
        ) : (
          <Badge tone={fundamentalRatingTone(fundamental.rating)}>
            {fundamental.rating}
          </Badge>
        )}
        <span className="intel-muted small">
          Score{" "}
          {fundamental.score === null ? (
            <NullDash why="Fundamental score was not computed from stored inputs." />
          ) : (
            <strong className="intel-inline-value">
              {fundamental.score}/100
            </strong>
          )}
        </span>
        <span className="intel-muted small">
          Latest period{" "}
          {fundamental.latestPeriod ?? (
            <NullDash why="No fundamentals period is stored for this symbol." />
          )}
        </span>
      </div>
      <div className="intel-kv-grid">
        <KeyValue label="P/E">
          {fundamental.pe === null ? (
            <NullDash why="P/E is not in the stored fundamentals snapshot." />
          ) : (
            fmtPlain(fundamental.pe)
          )}
        </KeyValue>
        <KeyValue label="P/B">
          {fundamental.pb === null ? (
            <NullDash why="P/B is not in the stored fundamentals snapshot." />
          ) : (
            fmtPlain(fundamental.pb)
          )}
        </KeyValue>
        <KeyValue label="ROE">
          {fundamental.roe === null ? (
            <NullDash why="ROE is not in the stored fundamentals snapshot." />
          ) : (
            `${fmtPlain(fundamental.roe)}%`
          )}
        </KeyValue>
        <KeyValue label="ROA">
          {fundamental.roa === null ? (
            <NullDash why="ROA is not in the stored fundamentals snapshot." />
          ) : (
            `${fmtPlain(fundamental.roa)}%`
          )}
        </KeyValue>
        <KeyValue label="EPS">
          {fundamental.eps === null ? (
            <NullDash why="EPS is not in the stored fundamentals snapshot." />
          ) : (
            fmtPlain(fundamental.eps)
          )}
        </KeyValue>
        <KeyValue label="Fund. score">
          {fundamental.score === null ? (
            <NullDash why="Fundamental score was not computed." />
          ) : (
            `${fundamental.score}/100`
          )}
        </KeyValue>
      </div>
      {fundamental.notes.length > 0 ? (
        <ul className="intel-fund-notes">
          {fundamental.notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      ) : (
        <p className="intel-muted small intel-card-note">
          No fundamental notes were stored for this symbol.
        </p>
      )}
      <p className="intel-card-note">
        Fields shown as <strong>—</strong> are absent from the free feed's
        stored snapshot; they are not filled in or inferred.
      </p>
    </Card>
  );
}

function RiskBreakdownCard({
  risk,
}: {
  risk: IntelligenceStockDetail["risk"];
}) {
  return (
    <Card
      title="Risk breakdown"
      subtitle="All 10 risk categories — Unknown means no stored input, never Low"
    >
      <div className="intel-risk-summary">
        <span className="intel-eyebrow">Overall risk</span>
        {risk.score === null ? (
          <UnknownBadge why="Overall risk score was not computed because stored inputs are missing — not treated as low risk." />
        ) : (
          <strong className="intel-risk-summary-score">
            {risk.score}/100
          </strong>
        )}
        {risk.level !== "Unknown" && (
          <RiskLevelBadge level={risk.level} why="Risk level is Unknown because stored inputs are missing — it is not treated as low risk." />
        )}
        <span className="intel-muted small">
          Higher score = riskier. Unknown categories are dashed and each
          explains why the input is missing.
        </span>
      </div>

      {risk.categories.length === 0 ? (
        <p className="intel-muted small">
          No risk categories were returned for this symbol.
        </p>
      ) : (
        <div className="intel-risk-cat-list">
          {risk.categories.map((category) => (
            <RiskCategoryRow category={category} key={category.key} />
          ))}
        </div>
      )}
      <p className="intel-card-note">
        Missing inputs stay <strong>Unknown</strong> with no score — they are
        never turned into “Low risk”.
      </p>
    </Card>
  );
}

function RiskCategoryRow({
  category,
}: {
  category: IntelligenceRiskCategory;
}) {
  const unknown = category.level === "Unknown";
  const why =
    category.note ||
    RISK_CATEGORY_EXPLANATIONS[category.key] ||
    UNAVAILABLE_FALLBACK;
  return (
    <article
      className={`intel-risk-cat ${unknown ? "intel-risk-cat-unknown" : ""}`}
      title={RISK_CATEGORY_EXPLANATIONS[category.key]}
    >
      <div className="intel-risk-cat-head">
        <strong>{category.label}</strong>
        {unknown ? (
          <UnknownBadge why={why} />
        ) : (
          <Badge tone={riskLevelTone(category.level)}>{category.level}</Badge>
        )}
        {category.score !== null && (
          <span className="intel-risk-score">{category.score}/100</span>
        )}
      </div>
      <p>
        {category.note ||
          (unknown
            ? "No stored input for this category — left Unknown."
            : "No note was stored for this category.")}
      </p>
    </article>
  );
}

function ChecklistCard({
  checklist,
}: {
  checklist: IntelligenceChecklistItem[];
}) {
  const counts = checklist.reduce(
    (acc, item) => {
      acc[item.result] += 1;
      return acc;
    },
    { yes: 0, no: 0, unknown: 0 },
  );
  return (
    <Card
      title="12-point buy checklist"
      subtitle={
        checklist.length > 0
          ? `${counts.yes} yes · ${counts.no} no · ${counts.unknown} unknown`
          : "Client buy-filter checklist"
      }
    >
      {checklist.length === 0 ? (
        <p className="intel-muted small">
          No checklist items were returned for this symbol.
        </p>
      ) : (
        <div className="intel-checklist">
          {checklist.map((item) => (
            <ChecklistRow item={item} key={item.key} />
          ))}
        </div>
      )}
      <p className="intel-card-note">
        <strong>Unknown</strong> means the input is not stored in the free
        feed (for example news classification). It is not treated as a pass.
      </p>
    </Card>
  );
}

function ChecklistRow({ item }: { item: IntelligenceChecklistItem }) {
  const mark = item.result === "yes" ? "✓" : item.result === "no" ? "✕" : "?";
  return (
    <div className={`intel-check intel-check-${item.result}`}>
      <span className="intel-check-mark" aria-hidden="true">
        {mark}
      </span>
      <div className="intel-check-body">
        <strong>{item.label}</strong>
        <p>
          {item.note ||
            (item.result === "unknown"
              ? "Not stored in the free feed — left Unknown on purpose."
              : "No note was stored for this check.")}
        </p>
      </div>
      {item.result === "unknown" ? (
        <UnknownBadge
          why={
            item.note ||
            "The free feed has no stored input for this check — left Unknown."
          }
        />
      ) : (
        <Badge tone={item.result === "yes" ? "good" : "bad"}>
          {item.result === "yes" ? "Yes" : "No"}
        </Badge>
      )}
    </div>
  );
}
