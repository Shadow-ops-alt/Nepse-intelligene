import { useMemo, useState, type FormEvent } from "react";
import { Badge, Card, EmptyState, Notice, Spinner } from "../../components/ui";
import { Icon } from "../../components/icons";
import {
  coveragePercent,
  describeLoadFailure,
  fmtCompactRs,
  fmtGrouped,
  fmtPercentValue,
  fmtRatio,
  fmtRs,
  fmtScore,
  fmtSignedPercent,
  formatMetricValue,
  isFiniteNumber,
  normalizeSymbol,
  scoreBarTone,
} from "./format";
import {
  BonusCapacity,
  CoverageMeter,
  FlagChip,
  FundNull,
  FundUnknown,
  RatingBadge,
  StatusPill,
  UnavailableCard,
  ValuationBadge,
} from "./parts";
import type {
  CoverageStatus,
  FundamentalCompany,
  FundamentalDetailResponse,
  FundamentalModuleDetail,
  FundamentalRedFlag,
} from "./types";

const SCORE_COMPONENTS: Array<{
  key: keyof FundamentalCompany["scores"];
  label: string;
}> = [
  { key: "profitability", label: "Profitability" },
  { key: "growth", label: "Growth" },
  { key: "balanceSheet", label: "Balance sheet" },
  { key: "valuation", label: "Valuation" },
  { key: "dividendBonus", label: "Dividend & bonus" },
  { key: "financialHealth", label: "Financial health" },
];

export interface FundamentalDetailTabProps {
  companies: FundamentalCompany[];
  activeSymbol: string;
  detail: FundamentalDetailResponse | null;
  error: string | null;
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onReload: () => void;
  onNavigate?: (path: string) => void;
}

export function FundamentalDetailTab({
  companies,
  activeSymbol,
  detail,
  error,
  onSelectSymbol,
  onOpenSymbol,
  onReload,
  onNavigate,
}: FundamentalDetailTabProps) {
  return (
    <div className="fund-tab">
      <DetailPicker
        companies={companies}
        activeSymbol={activeSymbol}
        onPick={onSelectSymbol}
      />

      {!activeSymbol ? (
        <div className="fund-detail-prompt">
          <Icon.Search />
          <p>
            Search for a symbol or pick a company to view its 15-module
            fundamental breakdown, fair-value band, peers, red flags, payout
            history and statement metrics.
          </p>
        </div>
      ) : error && !detail ? (
        <DetailLoadError
          symbol={activeSymbol}
          error={error}
          onRetry={onReload}
          onOpenSymbol={onOpenSymbol}
          onNavigate={onNavigate}
        />
      ) : !detail ? (
        <div className="fund-loading">
          <Spinner label={`Loading fundamental detail for ${activeSymbol}`} />
        </div>
      ) : (
        <>
          {error && (
            <Notice tone="error">
              Refresh failed: {error}{" "}
              <button type="button" className="linklike" onClick={onReload}>
                Try again
              </button>
            </Notice>
          )}

          <DetailHero
            detail={detail}
            onOpenSymbol={onOpenSymbol}
            onNavigate={onNavigate}
          />

          <RedFlagsCard redFlags={detail.redFlags ?? []} />

          <div className="fund-grid-2">
            <ScoreComponentsCard detail={detail} />
            <GrowthCard detail={detail} />
          </div>

          <ValuationCard detail={detail} />

          <div className="fund-grid-2">
            <PayoutCard detail={detail} />
            <HistoryCard detail={detail} />
          </div>

          <StatementMetricsCard detail={detail} />

          <PeersCard
            detail={detail}
            onSelectSymbol={onSelectSymbol}
            onOpenSymbol={onOpenSymbol}
          />

          <ModulesBreakdownCard detail={detail} />

          <UnavailableCard
            items={detail.unavailable ?? []}
            emptyText="No unavailable inputs were flagged for this company."
            note="Missing inputs stay null, Unknown or unavailable with their reason. Module-level limits are listed in the 15-module breakdown above."
          />
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ picker */

function DetailPicker({
  companies,
  activeSymbol,
  onPick,
}: {
  companies: FundamentalCompany[];
  activeSymbol: string;
  onPick: (symbol: string) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = companies ?? [];
  const quick = useMemo(() => rows.slice(0, 10), [rows]);
  const matches = useMemo(() => {
    const needle = query.trim().toUpperCase();
    if (!needle) return [];
    return rows
      .filter(
        (company) =>
          company.symbol.toUpperCase().includes(needle) ||
          company.name.toUpperCase().includes(needle) ||
          company.sector.toUpperCase().includes(needle),
      )
      .slice(0, 12);
  }, [rows, query]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const next = normalizeSymbol(query);
    if (!next) return;
    onPick(next);
    setQuery("");
  };

  return (
    <div className="fund-picker">
      <form className="fund-picker-form" onSubmit={submit}>
        <label className="fund-search">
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
          Load symbol
        </button>
      </form>

      {query.trim() !== "" ? (
        <div
          className="fund-picker-results"
          role="group"
          aria-label="Matching companies"
        >
          {matches.length === 0 ? (
            <p className="fund-inline-empty">
              No stored company matches “{query.trim()}”. Press{" "}
              <strong>Load symbol</strong> to request the typed symbol directly.
            </p>
          ) : (
            matches.map((company) => (
              <button
                key={company.symbol}
                type="button"
                className="fund-picker-option"
                aria-pressed={company.symbol === activeSymbol}
                onClick={() => {
                  onPick(company.symbol);
                  setQuery("");
                }}
              >
                <strong>{company.symbol}</strong>
                <span>
                  {company.name}
                  {company.sector ? ` · ${company.sector}` : ""}
                </span>
              </button>
            ))
          )}
        </div>
      ) : quick.length > 0 ? (
        <div className="fund-picker-quick">
          <span className="fund-eyebrow">
            Quick picks · top of returned score order
          </span>
          <div className="fund-picker-chips">
            {quick.map((company) => (
              <button
                key={company.symbol}
                type="button"
                className="fund-picker-chip"
                aria-pressed={company.symbol === activeSymbol}
                title={`${company.name}${company.rating ? ` · ${company.rating}` : ""}`}
                onClick={() => onPick(company.symbol)}
              >
                {company.symbol}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <p className="fund-inline-empty">
          No company list is attached to this snapshot; type a symbol above.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------- detail error */

function DetailLoadError({
  symbol,
  error,
  onRetry,
  onOpenSymbol,
  onNavigate,
}: {
  symbol: string;
  error: string;
  onRetry: () => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}) {
  const kind = describeLoadFailure(error);
  const query = encodeURIComponent(symbol);
  const title =
    kind === "missing"
      ? `No stored fundamental detail for ${symbol}`
      : kind === "network"
        ? `Fundamental detail not reachable for ${symbol}`
        : `Could not load fundamental detail for ${symbol}`;
  return (
    <Card
      title="Company detail"
      subtitle="Rule-based fundamental read from stored inputs"
    >
      <EmptyState
        title={title}
        action={
          <div className="fund-action-row">
            <button type="button" className="button button-ghost" onClick={onRetry}>
              Try again
            </button>
            <button
              type="button"
              className="button button-ghost"
              onClick={() => onOpenSymbol(symbol)}
            >
              Open chart
            </button>
            {onNavigate && (
              <button
                type="button"
                className="button button-ghost"
                onClick={() => onNavigate("/fundamentals")}
              >
                Ratios desk
              </button>
            )}
          </div>
        }
      >
        {kind === "missing" ? (
          <>
            <p>
              <code>
                GET /api/intelligence/fundamental?symbol={query}
              </code>{" "}
              returned 404. The symbol may not be an active equity in the
              stored universe, or the detail endpoint is not served by this
              build yet.
            </p>
            <p>
              No placeholder detail is shown: no sample score, peers, band or
              history is substituted.
            </p>
          </>
        ) : kind === "network" ? (
          <p>
            The local API did not answer the detail request:{" "}
            <code>{error}</code>. Nothing is substituted; retry once the local
            service is reachable.
          </p>
        ) : (
          <p className="fund-error-copy">
            The detail request failed: <code>{error}</code>. No placeholder
            detail is shown.
          </p>
        )}
      </EmptyState>
      {error && (
        <p className="fund-error-detail">
          Endpoint response: <code>{error}</code>
        </p>
      )}
    </Card>
  );
}

/* -------------------------------------------------------------- detail hero */

function DetailHero({
  detail,
  onOpenSymbol,
  onNavigate,
}: {
  detail: FundamentalDetailResponse;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}) {
  const flags = detail.flags ?? [];
  const scored = isFiniteNumber(detail.fundamentalScore);
  const coveragePct = coveragePercent(detail.coverage);
  const price = fmtRs(detail.price);
  const marketCap = fmtCompactRs(detail.marketCap);

  return (
    <section
      className="fund-hero"
      aria-label={`Fundamental detail for ${detail.symbol}`}
    >
      <div className="fund-hero-head">
        <div className="fund-hero-id">
          <span className="fund-eyebrow">Company detail · fundamental engine</span>
          <div className="fund-hero-title">
            <h2>{detail.symbol}</h2>
            <span className="fund-hero-name">
              {detail.name || "Name not stored"}
            </span>
            {detail.sector && <Badge tone="neutral">{detail.sector}</Badge>}
          </div>
        </div>
        <div className="fund-hero-actions">
          <button
            type="button"
            className="button button-ghost"
            onClick={() => onOpenSymbol(detail.symbol)}
          >
            <Icon.Candles /> Open chart
          </button>
          {onNavigate && (
            <button
              type="button"
              className="button button-ghost"
              onClick={() => onNavigate("/fundamentals")}
            >
              Ratios desk
            </button>
          )}
        </div>
      </div>

      <div className="fund-hero-meta">
        <RatingBadge rating={detail.rating} />
        <span className="fund-hero-chip">
          Fundamental score{" "}
          {scored ? (
            <strong>{fmtScore(detail.fundamentalScore)}/100</strong>
          ) : (
            <FundUnknown
              label="Unknown"
              why="Coverage is too low to compute a fundamental score — not zero."
            />
          )}
        </span>
        <span className="fund-hero-chip">
          Coverage <strong>{coveragePct}%</strong>
          <CoverageMeter
            coverage={detail.coverage}
            label={`${detail.symbol} input coverage`}
          />
        </span>
        <span className="fund-hero-chip">
          Price{" "}
          {price !== null ? (
            <strong>{price}</strong>
          ) : (
            <FundNull why="Last stored price is not available for this symbol." />
          )}
        </span>
        <span className="fund-hero-chip">
          Market cap{" "}
          {marketCap !== null ? (
            <strong>{marketCap}</strong>
          ) : (
            <FundNull why="Market cap was not derivable from stored price and shares." />
          )}
        </span>
      </div>

      {flags.length > 0 && (
        <div className="fund-flag-list" aria-label="Company flags">
          {flags.map((flag, index) => (
            <FlagChip key={`${flag.id}-${index}`} flag={flag} />
          ))}
        </div>
      )}

      <p className="fund-hero-note">
        Rule-based score from available stored inputs. <strong>Unrated</strong>{" "}
        or <strong>Unknown</strong> means coverage is too low to score — never
        a low score. The band and labels are derived, not a target, forecast
        or advice.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------- red flags */

function RedFlagsCard({ redFlags }: { redFlags: FundamentalRedFlag[] }) {
  const worst = redFlags.some((flag) => flag.tone === "bad");
  return (
    <Card
      title="Red flags"
      subtitle="Deterministic warning rules triggered on stored inputs"
      action={
        <Badge tone={worst ? "bad" : redFlags.length > 0 ? "warn" : "neutral"}>
          {redFlags.length} flagged
        </Badge>
      }
    >
      {redFlags.length === 0 ? (
        <p className="fund-inline-empty">
          No red-flag rules fired on the stored inputs for this symbol. That is
          not a clean bill of health — inputs that are not stored are listed
          separately below and stay unavailable.
        </p>
      ) : (
        <ul className="fund-redflag-list">
          {redFlags.map((flag, index) => (
            <li
              className="fund-redflag"
              data-tone={flag.tone}
              key={`${flag.id}-${index}`}
            >
              <Badge tone={flag.tone === "bad" ? "bad" : "warn"}>
                {flag.tone === "bad" ? "Risk" : "Warn"}
              </Badge>
              <div className="fund-redflag-body">
                <strong>{flag.label || flag.id}</strong>
                <p>{flag.detail || "No detail was supplied for this flag."}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="fund-card-note">
        Flags are rule-based observations from stored ratios and statements —
        not a forecast, advice or a sell instruction.
      </p>
    </Card>
  );
}

/* --------------------------------------------------------- score components */

function ScoreComponentsCard({ detail }: { detail: FundamentalDetailResponse }) {
  return (
    <Card
      title="Score components"
      subtitle="Six weighted rule-based components — missing components stay Unknown"
      action={<RatingBadge rating={detail.rating} />}
    >
      <div className="fund-score-list">
        {SCORE_COMPONENTS.map((component) => {
          const raw = detail.scores?.[component.key] ?? null;
          const has = isFiniteNumber(raw);
          const pct = has ? Math.max(0, Math.min(100, raw)) : 0;
          return (
            <div className="fund-score-row" key={component.key}>
              <span>{component.label}</span>
              {has ? (
                <span
                  className="fund-meter"
                  role="img"
                  aria-label={`${component.label}: ${pct.toFixed(0)} of 100`}
                  title={`${component.label}: ${fmtScore(raw)}/100`}
                >
                  <span
                    className={`fund-meter-fill fund-bar-${scoreBarTone(pct)}`}
                    style={{ width: `${pct}%` }}
                  />
                </span>
              ) : (
                <span className="fund-score-missing">No stored inputs</span>
              )}
              {has ? (
                <span className="fund-score-num">{fmtScore(raw)}/100</span>
              ) : (
                <FundUnknown
                  label="Unknown"
                  why={`${component.label} component was not computed because stored inputs are missing — not zero.`}
                />
              )}
            </div>
          );
        })}
      </div>
      <p className="fund-card-note">
        Components are 0–100 weighted rule scores from stored ratios and
        statements. A missing component stays <strong>Unknown</strong> — it is
        not set to zero or estimated. Overall score:{" "}
        {isFiniteNumber(detail.fundamentalScore) ? (
          <strong>{fmtScore(detail.fundamentalScore)}/100</strong>
        ) : (
          <FundUnknown
            label="Not scored"
            why="Coverage is too low to compute the overall fundamental score — not zero."
          />
        )}
        .
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------ growth */

function GrowthCard({ detail }: { detail: FundamentalDetailResponse }) {
  const growth = detail.growth;
  const available = Boolean(growth?.available);
  const basis = growth?.basis?.trim() || "";
  const epsGrowth = fmtSignedPercent(growth?.epsGrowthPct ?? null);
  const profitGrowth = fmtSignedPercent(growth?.netProfitGrowthPct ?? null);

  return (
    <Card
      title="Growth record"
      subtitle="Comparable FY082–083 → FY083–084 pair only — no forward estimates"
    >
      {available ? (
        <>
          <div className="fund-inline-status">
            <Badge tone="good">Comparable pair stored</Badge>
          </div>
          <dl className="fund-kv-grid">
            <div className="fund-kv">
              <dt>EPS growth</dt>
              <dd>
                {epsGrowth !== null ? (
                  epsGrowth
                ) : (
                  <FundNull why="EPS growth was not computed for the stored pair." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>Net profit growth</dt>
              <dd>
                {profitGrowth !== null ? (
                  profitGrowth
                ) : (
                  <FundNull why="Net profit growth was not computed for the stored pair." />
                )}
              </dd>
            </div>
          </dl>
        </>
      ) : (
        <div className="fund-unavail-box">
          <FundUnknown
            label="Not available"
            why={
              basis ||
              "No comparable FY082–083 → FY083–084 pair is stored for this company."
            }
          />
          <p>
            {basis ||
              "No comparable FY082–083 → FY083–084 pair is stored for this company, so growth is not computed."}
          </p>
        </div>
      )}
      <p className="fund-card-note">
        {available && basis ? (
          <>
            <strong>Basis:</strong> {basis}.{" "}
          </>
        ) : null}
        Growth is shown only when both fiscal-year periods are stored; it is
        descriptive history, not a forecast.
      </p>
    </Card>
  );
}

/* --------------------------------------------------------------- valuation */

function ValuationCard({ detail }: { detail: FundamentalDetailResponse }) {
  const valuation = detail.valuation;
  const band = detail.fairValue;
  const rawLow = band?.low ?? valuation?.fairValueLow ?? null;
  const rawHigh = band?.high ?? valuation?.fairValueHigh ?? null;
  const bandData =
    isFiniteNumber(rawLow) && isFiniteNumber(rawHigh)
      ? { low: rawLow, high: rawHigh }
      : null;
  const basis = band?.basis?.trim() || "";
  const note = band?.note?.trim() || valuation?.note?.trim() || "";

  const pe = fmtRatio(valuation?.pe ?? null);
  const pb = fmtRatio(valuation?.pb ?? null);
  const roe = fmtPercentValue(valuation?.roe ?? null);
  const eps = fmtRs(valuation?.eps ?? null);
  const sectorPe = fmtRatio(valuation?.sectorPe ?? null);
  const sectorPb = fmtRatio(valuation?.sectorPb ?? null);

  return (
    <Card
      title="Valuation & fair-value band"
      subtitle="Stored ratios with an indicative sector-multiple band — never a target"
      action={<ValuationBadge label={valuation?.label ?? "Unknown"} />}
    >
      <div className="fund-valuation-grid">
        <div className="fund-valuation-band">
          {bandData ? (
            <FairValueBand
              low={bandData.low}
              high={bandData.high}
              price={detail.price}
              basis={basis}
              note={note}
            />
          ) : (
            <div className="fund-fairvalue fund-fairvalue-missing">
              <div className="fund-fv-head">
                <span className="fund-eyebrow">
                  Indicative fair-value band · derived
                </span>
                <FundUnknown
                  label="Not derivable"
                  why={
                    note ||
                    "No indicative band is derivable from stored sector multiples and statements for this company."
                  }
                />
              </div>
              <p className="fund-fv-missing-text">
                {note ||
                  "No indicative fair-value band is derivable from the stored sector multiples and statements for this company."}
              </p>
              {basis && (
                <p className="fund-fv-basis">
                  <strong>Basis:</strong> {basis}
                </p>
              )}
              <p className="fund-fv-disclaimer">
                No band is invented when sector multiples or per-share values
                are missing.
              </p>
            </div>
          )}
        </div>

        <div className="fund-valuation-side">
          <dl className="fund-kv-grid">
            <div className="fund-kv">
              <dt>P/E</dt>
              <dd>
                {pe ?? (
                  <FundNull why="P/E was not derivable from stored ratio inputs." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>P/B</dt>
              <dd>
                {pb ?? (
                  <FundNull why="P/B was not derivable from stored ratio inputs." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>ROE</dt>
              <dd>
                {roe ?? (
                  <FundNull why="ROE was not computed from stored statements." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>EPS</dt>
              <dd>
                {eps ?? (
                  <FundNull why="EPS was not computed from stored statements." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>Sector median P/E</dt>
              <dd>
                {sectorPe ?? (
                  <FundNull why="Sector median P/E was not derivable from stored sector peers." />
                )}
              </dd>
            </div>
            <div className="fund-kv">
              <dt>Sector median P/B</dt>
              <dd>
                {sectorPb ?? (
                  <FundNull why="Sector median P/B was not derivable from stored sector peers." />
                )}
              </dd>
            </div>
          </dl>
          <p className="fund-valuation-note">
            {valuation?.note?.trim() ||
              "No valuation note was returned by the API."}
          </p>
          <p className="fund-card-note">
            The valuation label is rule-based from stored ratios;{" "}
            <strong>Unknown</strong> means inputs are missing. The fair-value
            band is an indicative sector-multiple range only — not a target,
            forecast or recommendation.
          </p>
        </div>
      </div>
    </Card>
  );
}

function FairValueBand({
  low,
  high,
  price,
  basis,
  note,
}: {
  low: number;
  high: number;
  price: number | null;
  basis: string;
  note: string;
}) {
  const lo = Math.min(low, high);
  const hi = Math.max(low, high);
  const spread = hi - lo;
  const pad = spread > 0 ? spread * 0.35 : Math.max(Math.abs(lo) * 0.12, 1);
  const spanLo = lo - pad;
  const spanHi = hi + pad;
  const span = spanHi - spanLo;
  const bandLeft = span > 0 ? ((lo - spanLo) / span) * 100 : 40;
  const bandWidth =
    span > 0 ? Math.max(((hi - lo) / span) * 100, 2) : 2;
  const priceValue = isFiniteNumber(price) ? price : null;
  const marker =
    priceValue !== null && span > 0
      ? Math.max(0, Math.min(100, ((priceValue - spanLo) / span) * 100))
      : null;
  const position =
    priceValue === null
      ? null
      : priceValue < lo
        ? "below"
        : priceValue > hi
          ? "above"
          : "inside";
  const positionLabel =
    position === "below"
      ? "Price below band"
      : position === "above"
        ? "Price above band"
        : position === "inside"
          ? "Price inside band"
          : null;
  const lowText = fmtRs(lo) ?? fmtGrouped(lo) ?? String(lo);
  const highText = fmtRs(hi) ?? fmtGrouped(hi) ?? String(hi);
  const priceText =
    priceValue !== null ? fmtRs(priceValue) ?? fmtGrouped(priceValue) : null;

  return (
    <div className="fund-fairvalue">
      <div className="fund-fv-head">
        <span className="fund-eyebrow">
          Indicative fair-value band · derived
        </span>
        {positionLabel ? (
          <Badge
            tone="neutral"
            title="Derived by comparing the stored price with the indicative band — not a signal or recommendation."
          >
            {positionLabel}
          </Badge>
        ) : (
          <FundUnknown
            label="Price not stored"
            why="No stored price is available, so position in the band cannot be compared."
          />
        )}
      </div>

      <div className="fund-fv-range">
        <strong>{lowText}</strong>
        <span className="fund-fv-arrow" aria-hidden="true">
          →
        </span>
        <strong>{highText}</strong>
      </div>

      <div className="fund-fv-track-wrap">
        <div
          className="fund-fv-track"
          role="img"
          aria-label={`Indicative fair-value band from ${lowText} to ${highText}${
            priceValue !== null
              ? `; stored price ${priceText ?? priceValue} is ${position ?? "uncompared"} the band`
              : "; stored price is not available"
          }`}
        >
          <span
            className="fund-fv-band"
            style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
          />
          {marker !== null && (
            <span
              className="fund-fv-marker"
              data-position={position ?? "unknown"}
              style={{ left: `${marker}%` }}
            />
          )}
        </div>
        <div className="fund-fv-legend">
          <span>
            <i className="fund-fv-key fund-fv-key-band" aria-hidden="true" />
            Indicative band {lowText} – {highText}
          </span>
          <span>
            <i className="fund-fv-key fund-fv-key-marker" aria-hidden="true" />
            {priceValue !== null
              ? `Stored price ${priceText ?? priceValue}`
              : "Price not stored"}
          </span>
        </div>
      </div>

      <p className="fund-fv-basis">
        <strong>Basis:</strong>{" "}
        {basis ||
          "Derived from stored sector multiples and per-share values; basis not supplied by the API."}
      </p>
      {note && (
        <p className="fund-fv-note">
          <strong>Note:</strong> {note}
        </p>
      )}
      <p className="fund-fv-disclaimer">
        Indicative sector-multiple band only — not a price target, forecast or
        recommendation. The position label is a simple price comparison.
      </p>
    </div>
  );
}

/* ------------------------------------------------------------ payout / history */

function PayoutCard({ detail }: { detail: FundamentalDetailResponse }) {
  const dividend = detail.dividend ?? { percent: null, yieldPct: null };
  const bonus = detail.bonus ?? {
    percent: null,
    capacity: "Unknown" as const,
    basis: "",
  };
  const dividendHistory = detail.dividendHistory ?? [];
  const bonusHistory = detail.bonusHistory ?? [];
  const dividendPercent = fmtPercentValue(dividend.percent);
  const dividendYield = fmtPercentValue(dividend.yieldPct);
  const bonusPercent = fmtPercentValue(bonus.percent);

  return (
    <Card
      title="Dividend & bonus history"
      subtitle="Stored corporate-action rows — no payment dates are stored in the free feed"
    >
      <div className="fund-payout-summary">
        <div className="fund-payout-tile">
          <span className="fund-eyebrow">Dividend %</span>
          <span className="fund-payout-value">
            {dividendPercent !== null ? (
              <strong>{dividendPercent}</strong>
            ) : (
              <FundNull why="Cash dividend percent is not stored for this company." />
            )}
          </span>
          <small>
            Yield{" "}
            {dividendYield !== null ? (
              dividendYield
            ) : (
              <FundNull why="Yield is not derivable — a stored price and dividend are both required." />
            )}
          </small>
        </div>
        <div className="fund-payout-tile">
          <span className="fund-eyebrow">Bonus capacity · derived</span>
          <span className="fund-payout-value">
            <BonusCapacity
              capacity={bonus.capacity}
              basis={bonus.basis ?? ""}
            />
          </span>
          <small>
            {bonusPercent !== null
              ? `Stored bonus ${bonusPercent}`
              : "Stored bonus percent: not present"}
          </small>
          {bonus.basis?.trim() && <small>{bonus.basis}</small>}
        </div>
      </div>

      <h4 className="fund-subhead">Dividend history · {dividendHistory.length}</h4>
      {dividendHistory.length === 0 ? (
        <p className="fund-inline-empty">
          No stored dividend history rows were returned for this symbol.
        </p>
      ) : (
        <ul className="fund-payout-list">
          {dividendHistory.map((row, index) => (
            <li key={`${row.period}-${index}`}>
              <span>{row.period || "Period not labelled"}</span>
              <strong>
                {fmtPercentValue(row.percent) ?? (
                  <FundNull why="Dividend percent was not stored for this row." />
                )}
              </strong>
            </li>
          ))}
        </ul>
      )}

      <h4 className="fund-subhead">Bonus history · {bonusHistory.length}</h4>
      {bonusHistory.length === 0 ? (
        <p className="fund-inline-empty">
          No stored bonus history rows were returned for this symbol.
        </p>
      ) : (
        <ul className="fund-payout-list">
          {bonusHistory.map((row, index) => (
            <li key={`${row.period}-${index}`}>
              <span>{row.period || "Period not labelled"}</span>
              <strong>
                {fmtPercentValue(row.percent) ?? (
                  <FundNull why="Bonus percent was not stored for this row." />
                )}
              </strong>
            </li>
          ))}
        </ul>
      )}

      <p className="fund-card-note">
        Periods are stored labels; the free feed’s corporate-action rows carry
        no payment dates. <strong>Bonus capacity</strong> is a derived label
        from stored bonus history and reserves — not a forecast that a bonus
        will be issued.
      </p>
    </Card>
  );
}

function HistoryCard({ detail }: { detail: FundamentalDetailResponse }) {
  const history = detail.history ?? [];
  return (
    <Card
      title="Fundamentals history"
      subtitle="Shallow stored periods (1–3 per symbol) — missing values are not interpolated"
    >
      {history.length === 0 ? (
        <p className="fund-inline-empty">
          No stored fundamentals history rows were returned for this symbol.
        </p>
      ) : (
        <div className="fund-history-list">
          {history.map((row, index) => {
            const eps = fmtRs(row.eps);
            const netProfit = fmtGrouped(row.netProfit);
            return (
              <div className="fund-history-row" key={`${row.period}-${index}`}>
                <div className="fund-history-head">
                  <strong>{row.period || "Period not labelled"}</strong>
                  <span className="fund-history-meta">
                    <span>
                      Quarter{" "}
                      {row.quarter === null || row.quarter === undefined ? (
                        <FundNull why="Quarter was not stored for this period." />
                      ) : (
                        `Q${row.quarter}`
                      )}
                    </span>
                    <span>
                      As of{" "}
                      {row.asOf ? (
                        row.asOf
                      ) : (
                        <FundNull why="As-of date was not stored for this period." />
                      )}
                    </span>
                  </span>
                </div>
                <div className="fund-history-metrics">
                  <div className="fund-history-metric">
                    <span className="fund-eyebrow">EPS</span>
                    <strong>
                      {eps !== null ? (
                        eps
                      ) : (
                        <FundNull why="EPS was not stored for this period." />
                      )}
                    </strong>
                  </div>
                  <div className="fund-history-metric">
                    <span className="fund-eyebrow">Net profit (as stored)</span>
                    <strong>
                      {netProfit !== null ? (
                        netProfit
                      ) : (
                        <FundNull why="Net profit was not stored for this period." />
                      )}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="fund-card-note">
        History is shallow by design in the free feed. Values are shown exactly
        as stored (units as stored); blanks stay deliberate{" "}
        <strong>—</strong> markers, not estimates.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------- statement metrics */

function StatementMetricsCard({ detail }: { detail: FundamentalDetailResponse }) {
  const metrics = detail.statementMetrics ?? [];
  return (
    <Card
      title="Statement metrics"
      subtitle="From stored ShareSansar latest-quarter statements — schema differs for banks, hydro and insurance"
    >
      {metrics.length === 0 ? (
        <p className="fund-inline-empty">
          No latest-quarter statement metrics were returned for this symbol.
        </p>
      ) : (
        <div className="fund-metric-cards">
          {metrics.map((metric, index) => (
            <div
              className="fund-metric-card"
              key={`${metric.key}-${index}`}
              title={metric.key ? `Statement key: ${metric.key}` : undefined}
            >
              <span className="fund-metric-label">
                {metric.label || metric.key || "Metric"}
              </span>
              <strong>{formatMetricValue(metric.value, metric.unit)}</strong>
              <span className="fund-metric-period">
                {metric.period || "Period not labeled"}
              </span>
            </div>
          ))}
        </div>
      )}
      <p className="fund-card-note">
        Statement values are stored as reported for the latest quarter; units
        come from the source row. No cash-flow statement is stored in the free
        feed, so cash-flow modules remain unavailable rather than estimated.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------------------- peers */

function PeersCard({
  detail,
  onSelectSymbol,
  onOpenSymbol,
}: {
  detail: FundamentalDetailResponse;
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const peers = detail.peers ?? [];
  return (
    <Card
      title="Sector peers"
      subtitle={`Same stored sector${
        detail.sector ? ` · ${detail.sector}` : ""
      } · active equities, max 12, sorted by symbol`}
    >
      {peers.length === 0 ? (
        <p className="fund-inline-empty">
          No same-sector peers were returned for this symbol.
        </p>
      ) : (
        <div className="fund-peer-list">
          {peers.map((peer) => {
            const pe = fmtRatio(peer.pe);
            const pb = fmtRatio(peer.pb);
            const roe = fmtPercentValue(peer.roe);
            const eps = fmtRs(peer.eps);
            return (
              <div className="fund-peer-row" key={peer.symbol}>
                <div className="fund-peer-id">
                  <button
                    type="button"
                    className="fund-peer-symbol"
                    title={`View fundamental detail for ${peer.symbol}`}
                    onClick={() => onSelectSymbol(peer.symbol)}
                  >
                    {peer.symbol}
                  </button>
                  <span className="fund-peer-name">
                    {peer.name || "Name not stored"}
                  </span>
                </div>
                <div className="fund-peer-metrics">
                  <span className="fund-peer-metric">
                    <small>Score</small>
                    {isFiniteNumber(peer.fundamentalScore) ? (
                      <strong>{fmtScore(peer.fundamentalScore)}/100</strong>
                    ) : (
                      <FundNull why="Not scored — coverage is too low." />
                    )}
                  </span>
                  <span className="fund-peer-metric">
                    <small>P/E</small>
                    {pe !== null ? (
                      <strong>{pe}</strong>
                    ) : (
                      <FundNull why="P/E not stored for this peer." />
                    )}
                  </span>
                  <span className="fund-peer-metric">
                    <small>P/B</small>
                    {pb !== null ? (
                      <strong>{pb}</strong>
                    ) : (
                      <FundNull why="P/B not stored for this peer." />
                    )}
                  </span>
                  <span className="fund-peer-metric">
                    <small>ROE</small>
                    {roe !== null ? (
                      <strong>{roe}</strong>
                    ) : (
                      <FundNull why="ROE not stored for this peer." />
                    )}
                  </span>
                  <span className="fund-peer-metric">
                    <small>EPS</small>
                    {eps !== null ? (
                      <strong>{eps}</strong>
                    ) : (
                      <FundNull why="EPS not stored for this peer." />
                    )}
                  </span>
                </div>
                <button
                  type="button"
                  className="button button-ghost button-small fund-peer-chart"
                  aria-label={`Open chart for ${peer.symbol}`}
                  title={`Open chart for ${peer.symbol}`}
                  onClick={() => onOpenSymbol(peer.symbol)}
                >
                  Chart
                </button>
              </div>
            );
          })}
        </div>
      )}
      <p className="fund-card-note">
        Peers are other active equities in the same stored sector. Click a
        symbol to open its detail here; Chart opens the main chart. Peer
        metrics use the same derived rules and missing values stay{" "}
        <strong>—</strong>.
      </p>
    </Card>
  );
}

/* ------------------------------------------------------- 15-module breakdown */

function ModulesBreakdownCard({
  detail,
}: {
  detail: FundamentalDetailResponse;
}) {
  const modules = detail.modules ?? [];
  const counts: Record<CoverageStatus, number> = {
    computed: 0,
    partial: 0,
    unavailable: 0,
  };
  for (const module of modules) {
    if (
      module.status === "computed" ||
      module.status === "partial" ||
      module.status === "unavailable"
    ) {
      counts[module.status] += 1;
    }
  }
  const statusLabel: Record<CoverageStatus, string> = {
    computed: "Computed",
    partial: "Partial",
    unavailable: "Unavailable",
  };

  return (
    <Card
      title="15-module fundamental breakdown"
      subtitle="All 15 client modules with score, status, summary, inputs, metrics and unavailable reasons"
      action={
        <div className="fund-status-summary">
          {(["computed", "partial", "unavailable"] as CoverageStatus[]).map(
            (status) => (
              <StatusPill
                key={status}
                status={status}
                label={`${statusLabel[status]} ${counts[status]}`}
              />
            ),
          )}
        </div>
      }
    >
      {modules.length === 0 ? (
        <p className="fund-inline-empty">
          No module detail rows were returned for this symbol.
        </p>
      ) : (
        <div className="fund-detail-module-grid">
          {modules.map((module, index) => (
            <DetailModuleCard
              key={`${module.id}-${index}`}
              module={module}
              index={index}
            />
          ))}
        </div>
      )}
      <p className="fund-card-note">
        Module scores are 0–100 rule-based outputs from stored inputs. A module
        marked <strong>Unavailable</strong> carries no score and states why —
        nothing is simulated or filled in.
      </p>
    </Card>
  );
}

function DetailModuleCard({
  module,
  index,
}: {
  module: FundamentalModuleDetail;
  index: number;
}) {
  const score = module.score;
  const hasScore = isFiniteNumber(score);
  const summary =
    module.summary?.trim() || "No summary was returned for this module.";
  const inputs = module.inputs ?? [];
  const metrics = module.metrics ?? [];
  const rawReason = module.unavailableReason?.trim() ?? "";
  const reason =
    rawReason ||
    (module.status === "unavailable"
      ? "Not computed — the API did not include a reason."
      : "");
  const reasonLabel =
    module.status === "unavailable"
      ? "Unavailable"
      : module.status === "partial"
        ? "Partial"
        : "Reason";
  const statusTitle =
    module.status === "unavailable"
      ? reason || "Unavailable on stored inputs."
      : module.status === "partial"
        ? "Partial coverage — some stored inputs are missing."
        : "Computed from stored inputs.";

  return (
    <article
      className="fund-dmod"
      data-status={module.status}
      data-module={module.id}
    >
      <header className="fund-dmod-head">
        <div className="fund-dmod-title">
          <h4>
            <span className="fund-module-index" aria-hidden="true">
              {String(index + 1).padStart(2, "0")}
            </span>
            {module.title || module.id || "Module"}
          </h4>
        </div>
        <StatusPill status={module.status} title={statusTitle} />
        {hasScore ? (
          <span
            className="fund-dmod-score"
            title="Rule-based module score 0–100"
          >
            <strong>{fmtScore(score)}</strong>
            <small>/100</small>
          </span>
        ) : (
          <FundUnknown
            label="Not scored"
            why={
              reason ||
              "This module has no score from the stored inputs — not zero."
            }
          />
        )}
      </header>

      <div className="fund-module-cov-row">
        <span>Input coverage</span>
        <strong>{coveragePercent(module.coverage)}%</strong>
      </div>
      <CoverageMeter
        coverage={module.coverage}
        label={`${module.title || module.id || "Module"} input coverage`}
      />

      <p className="fund-dmod-summary">{summary}</p>

      {reason !== "" && (
        <div className="fund-dmod-unavail" data-status={module.status}>
          <span className="fund-dmod-unavail-mark" aria-hidden="true">
            !
          </span>
          <span>
            <strong>{reasonLabel}:</strong> {reason}
          </span>
        </div>
      )}

      {metrics.length > 0 ? (
        <dl className="fund-dmod-metrics">
          {metrics.map((metric, metricIndex) => (
            <div
              className="fund-dmod-metric"
              key={`${metric.label}-${metricIndex}`}
              title={metric.note ? `${metric.label}: ${metric.note}` : undefined}
            >
              <dt>{metric.label || "Metric"}</dt>
              <dd>
                {formatMetricValue(metric.value, metric.unit)}
                {metric.note ? <small>{metric.note}</small> : null}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="fund-dmod-empty">
          No metrics were returned for this module.
        </p>
      )}

      <div className="fund-dmod-inputs">
        <span className="fund-eyebrow">Inputs</span>
        {inputs.length > 0 ? (
          <ul>
            {inputs.map((input, inputIndex) => (
              <li key={`${input}-${inputIndex}`}>{input}</li>
            ))}
          </ul>
        ) : (
          <p className="fund-dmod-empty">
            No inputs were listed for this module.
          </p>
        )}
      </div>
    </article>
  );
}
