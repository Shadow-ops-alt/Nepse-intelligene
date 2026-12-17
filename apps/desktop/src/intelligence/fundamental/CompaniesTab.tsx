import { useMemo, useState, type KeyboardEvent } from "react";
import { Badge, Card, EmptyState } from "../../components/ui";
import { Icon } from "../../components/icons";
import {
  bonusCapacityRank,
  coveragePercent,
  fmtPercentValue,
  fmtRatio,
  fmtRs,
  fmtScore,
  fmtSignedPercent,
} from "./format";
import {
  BonusCapacity,
  CoverageMeter,
  FlagChip,
  FundNull,
  FundUnknown,
  RatingBadge,
  ValuationBadge,
} from "./parts";
import type {
  FundamentalCompany,
  FundamentalRating,
  ValuationLabel,
} from "./types";

type CompanySortKey =
  | "score"
  | "rating"
  | "symbol"
  | "name"
  | "coverage"
  | "pe"
  | "pb"
  | "roe"
  | "eps"
  | "growth"
  | "dividend"
  | "bonus"
  | "flags";

type SortDirection = "asc" | "desc";

interface CompanySort {
  key: CompanySortKey;
  direction: SortDirection;
}

interface SortOption {
  value: string;
  label: string;
  sort: CompanySort;
}

const DEFAULT_SORT: CompanySort = { key: "score", direction: "desc" };
const DEFAULT_SORT_OPTION: SortOption = {
  value: "score-desc",
  label: "Fundamental score (high → low)",
  sort: DEFAULT_SORT,
};

const SORT_OPTIONS: SortOption[] = [
  DEFAULT_SORT_OPTION,
  {
    value: "score-asc",
    label: "Fundamental score (low → high)",
    sort: { key: "score", direction: "asc" },
  },
  {
    value: "rating-desc",
    label: "Rating (strongest → weakest)",
    sort: { key: "rating", direction: "desc" },
  },
  {
    value: "symbol-asc",
    label: "Symbol (A → Z)",
    sort: { key: "symbol", direction: "asc" },
  },
  {
    value: "name-asc",
    label: "Company name (A → Z)",
    sort: { key: "name", direction: "asc" },
  },
  {
    value: "coverage-desc",
    label: "Input coverage (high → low)",
    sort: { key: "coverage", direction: "desc" },
  },
  {
    value: "pe-asc",
    label: "P/E (low → high)",
    sort: { key: "pe", direction: "asc" },
  },
  {
    value: "pb-asc",
    label: "P/B (low → high)",
    sort: { key: "pb", direction: "asc" },
  },
  {
    value: "roe-desc",
    label: "ROE (high → low)",
    sort: { key: "roe", direction: "desc" },
  },
  {
    value: "eps-desc",
    label: "EPS (high → low)",
    sort: { key: "eps", direction: "desc" },
  },
  {
    value: "growth-desc",
    label: "Growth (high → low)",
    sort: { key: "growth", direction: "desc" },
  },
  {
    value: "dividend-desc",
    label: "Dividend % (high → low)",
    sort: { key: "dividend", direction: "desc" },
  },
  {
    value: "bonus-desc",
    label: "Bonus capacity (high → low)",
    sort: { key: "bonus", direction: "desc" },
  },
  {
    value: "flags-desc",
    label: "Rule flags (most first)",
    sort: { key: "flags", direction: "desc" },
  },
];

const RATING_FILTERS: FundamentalRating[] = [
  "Excellent",
  "Very Strong",
  "Strong",
  "Average",
  "Weak",
  "Very Weak",
  "Unrated",
];

const VALUATION_FILTERS: ValuationLabel[] = [
  "Undervalued",
  "Fair",
  "Overvalued",
  "Unknown",
];

const RATING_RANK: Record<FundamentalRating, number | null> = {
  Excellent: 7,
  "Very Strong": 6,
  Strong: 5,
  Average: 4,
  Weak: 3,
  "Very Weak": 2,
  Unrated: null,
};

type RatingFilter = "all" | FundamentalRating;
type ValuationFilter = "all" | ValuationLabel;

function sortToValue(sort: CompanySort): string {
  return `${sort.key}-${sort.direction}`;
}

function compareNullableNumbers(
  a: number | null,
  b: number | null,
  direction: SortDirection,
): number {
  const aVal = a !== null && Number.isFinite(a) ? a : null;
  const bVal = b !== null && Number.isFinite(b) ? b : null;
  if (aVal === null && bVal === null) return 0;
  if (aVal === null) return 1;
  if (bVal === null) return -1;
  return (aVal - bVal) * (direction === "asc" ? 1 : -1);
}

function compareText(
  a: string,
  b: string,
  direction: SortDirection,
): number {
  const aText = (a ?? "").trim();
  const bText = (b ?? "").trim();
  const aMissing = aText === "";
  const bMissing = bText === "";
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1;
  if (bMissing) return -1;
  return (
    aText.localeCompare(bText, "en", { sensitivity: "base" }) *
    (direction === "asc" ? 1 : -1)
  );
}

function growthSortValue(company: FundamentalCompany): number | null {
  if (!company.growth?.available) return null;
  const eps = company.growth.epsGrowthPct;
  if (eps !== null && eps !== undefined && Number.isFinite(eps)) return eps;
  const profit = company.growth.netProfitGrowthPct;
  if (profit !== null && profit !== undefined && Number.isFinite(profit)) {
    return profit;
  }
  return null;
}

function dividendSortValue(company: FundamentalCompany): number | null {
  const percent = company.dividend?.percent;
  if (percent !== null && percent !== undefined && Number.isFinite(percent)) {
    return percent;
  }
  const yieldPct = company.dividend?.yieldPct;
  if (yieldPct !== null && yieldPct !== undefined && Number.isFinite(yieldPct)) {
    return yieldPct;
  }
  return null;
}

function compareCompanies(
  a: FundamentalCompany,
  b: FundamentalCompany,
  sort: CompanySort,
): number {
  let diff = 0;
  switch (sort.key) {
    case "score":
      diff = compareNullableNumbers(
        a.fundamentalScore,
        b.fundamentalScore,
        sort.direction,
      );
      break;
    case "rating":
      diff = compareNullableNumbers(
        RATING_RANK[a.rating] ?? null,
        RATING_RANK[b.rating] ?? null,
        sort.direction,
      );
      break;
    case "symbol":
      diff = compareText(a.symbol, b.symbol, sort.direction);
      break;
    case "name":
      diff = compareText(a.name, b.name, sort.direction);
      break;
    case "coverage":
      diff = compareNullableNumbers(
        Number.isFinite(a.coverage) ? a.coverage : null,
        Number.isFinite(b.coverage) ? b.coverage : null,
        sort.direction,
      );
      break;
    case "pe":
      diff = compareNullableNumbers(
        a.valuation?.pe ?? null,
        b.valuation?.pe ?? null,
        sort.direction,
      );
      break;
    case "pb":
      diff = compareNullableNumbers(
        a.valuation?.pb ?? null,
        b.valuation?.pb ?? null,
        sort.direction,
      );
      break;
    case "roe":
      diff = compareNullableNumbers(
        a.valuation?.roe ?? null,
        b.valuation?.roe ?? null,
        sort.direction,
      );
      break;
    case "eps":
      diff = compareNullableNumbers(
        a.valuation?.eps ?? null,
        b.valuation?.eps ?? null,
        sort.direction,
      );
      break;
    case "growth":
      diff = compareNullableNumbers(
        growthSortValue(a),
        growthSortValue(b),
        sort.direction,
      );
      break;
    case "dividend":
      diff = compareNullableNumbers(
        dividendSortValue(a),
        dividendSortValue(b),
        sort.direction,
      );
      break;
    case "bonus":
      diff = compareNullableNumbers(
        bonusCapacityRank(a.bonus?.capacity ?? "Unknown"),
        bonusCapacityRank(b.bonus?.capacity ?? "Unknown"),
        sort.direction,
      );
      break;
    case "flags": {
      const aFlags = a.flags?.length ?? 0;
      const bFlags = b.flags?.length ?? 0;
      diff = (aFlags - bFlags) * (sort.direction === "asc" ? 1 : -1);
      break;
    }
  }
  if (diff !== 0) return diff;
  return a.symbol.localeCompare(b.symbol);
}

export function FundamentalCompaniesTab({
  companies,
  onSelectSymbol,
  onOpenSymbol,
}: {
  companies: FundamentalCompany[];
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const rows = companies ?? [];
  const [query, setQuery] = useState("");
  const [ratingFilter, setRatingFilter] = useState<RatingFilter>("all");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [valuationFilter, setValuationFilter] = useState<ValuationFilter>("all");
  const [sort, setSort] = useState<CompanySort>(DEFAULT_SORT);

  const sectors = useMemo(() => {
    const names = new Set<string>();
    for (const company of rows) {
      if (company.sector && company.sector.trim() !== "") {
        names.add(company.sector);
      }
    }
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const ratingCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const company of rows) {
      counts.set(company.rating, (counts.get(company.rating) ?? 0) + 1);
    }
    return counts;
  }, [rows]);

  const rankBySymbol = useMemo(() => {
    const ranks = new Map<string, number>();
    rows.forEach((company, index) => {
      if (!ranks.has(company.symbol)) ranks.set(company.symbol, index + 1);
    });
    return ranks;
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return rows.filter((company) => {
      if (ratingFilter !== "all" && company.rating !== ratingFilter) {
        return false;
      }
      if (sectorFilter !== "all" && company.sector !== sectorFilter) {
        return false;
      }
      if (
        valuationFilter !== "all" &&
        (company.valuation?.label ?? "Unknown") !== valuationFilter
      ) {
        return false;
      }
      if (!needle) return true;
      return (
        company.symbol.toUpperCase().includes(needle) ||
        company.name.toUpperCase().includes(needle) ||
        company.sector.toUpperCase().includes(needle) ||
        (company.flags ?? []).some((flag) =>
          flag.label.toUpperCase().includes(needle),
        )
      );
    });
  }, [rows, query, ratingFilter, sectorFilter, valuationFilter]);

  const sorted = useMemo(
    () => [...filtered].sort((a, b) => compareCompanies(a, b, sort)),
    [filtered, sort],
  );

  const activeFilters =
    query.trim() !== "" ||
    ratingFilter !== "all" ||
    sectorFilter !== "all" ||
    valuationFilter !== "all";

  const sortOption =
    SORT_OPTIONS.find((option) => option.value === sortToValue(sort)) ??
    DEFAULT_SORT_OPTION;

  const clearFilters = () => {
    setQuery("");
    setRatingFilter("all");
    setSectorFilter("all");
    setValuationFilter("all");
  };

  if (rows.length === 0) {
    return (
      <div className="fund-tab">
        <Card
          title="Company explorer"
          subtitle="Search, filter and sort the active equity universe"
        >
          <EmptyState title="No active equities were returned">
            <p>
              The fundamentals snapshot contains no active equity rows. Nothing
              is filled in as a placeholder.
            </p>
          </EmptyState>
        </Card>
      </div>
    );
  }

  return (
    <div className="fund-tab">
      <div className="fund-controls">
        <div className="fund-control-grid">
          <label className="fund-search">
            <span className="sr-only">
              Search companies by symbol, name, sector or flag
            </span>
            <Icon.Search />
            <input
              type="search"
              value={query}
              placeholder="Search symbol, company, sector or flag…"
              onChange={(event) => setQuery(event.target.value)}
              autoComplete="off"
            />
          </label>
        </div>

        <div className="fund-filter-row">
          <label className="fund-field">
            <span>Rating</span>
            <select
              value={ratingFilter}
              onChange={(event) =>
                setRatingFilter(event.target.value as RatingFilter)
              }
            >
              <option value="all">All ratings ({rows.length})</option>
              {RATING_FILTERS.map((rating) => (
                <option key={rating} value={rating}>
                  {rating} ({ratingCounts.get(rating) ?? 0})
                </option>
              ))}
            </select>
          </label>

          <label className="fund-field">
            <span>Sector</span>
            <select
              value={sectorFilter}
              onChange={(event) => setSectorFilter(event.target.value)}
            >
              <option value="all">All sectors ({sectors.length})</option>
              {sectors.map((sector) => (
                <option key={sector} value={sector}>
                  {sector}
                </option>
              ))}
            </select>
          </label>

          <label className="fund-field">
            <span>Valuation</span>
            <select
              value={valuationFilter}
              onChange={(event) =>
                setValuationFilter(event.target.value as ValuationFilter)
              }
            >
              <option value="all">All valuation labels</option>
              {VALUATION_FILTERS.map((label) => (
                <option key={label} value={label}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="fund-field fund-field-sort">
            <span>Sort by</span>
            <select
              value={sortToValue(sort)}
              onChange={(event) => {
                const next = SORT_OPTIONS.find(
                  (option) => option.value === event.target.value,
                );
                if (next) setSort(next.sort);
              }}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="fund-result-bar">
          <span>
            Showing <strong>{sorted.length}</strong> of{" "}
            <strong>{rows.length}</strong>{" "}
            {rows.length === 1 ? "company" : "companies"} · sorted by{" "}
            {sortOption.label.toLowerCase()}
          </span>
          {activeFilters && (
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={clearFilters}
            >
              Clear filters
            </button>
          )}
        </div>

        <p className="fund-card-note fund-controls-note">
          Click a company row to select it and open its fundamental detail;{" "}
          <strong>Chart</strong> opens the main chart. Values shown as{" "}
          <FundNull why="This input was not stored or derivable for the company." />{" "}
          were not computed from the free feed. Bonus capacity is a derived
          label, not a forecast; ratings and valuation labels are rule-based,
          not advice.
        </p>
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          title="No companies match these filters"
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
          <p>
            Try a different search, rating, sector or valuation filter. All{" "}
            {rows.length} returned companies remain available when filters are
            cleared.
          </p>
        </EmptyState>
      ) : (
        <div className="fund-co-list">
          {sorted.map((company) => (
            <CompanyRow
              key={company.symbol}
              company={company}
              rank={rankBySymbol.get(company.symbol) ?? 0}
              onSelect={() => onSelectSymbol(company.symbol)}
              onOpenSymbol={() => onOpenSymbol(company.symbol)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CompanyRow({
  company,
  rank,
  onSelect,
  onOpenSymbol,
}: {
  company: FundamentalCompany;
  rank: number;
  onSelect: () => void;
  onOpenSymbol: () => void;
}) {
  const valuation = company.valuation;
  const growth = company.growth;
  const dividend = company.dividend;
  const bonus = company.bonus;
  const flags = company.flags ?? [];

  const pe = fmtRatio(valuation?.pe ?? null);
  const pb = fmtRatio(valuation?.pb ?? null);
  const roe = fmtPercentValue(valuation?.roe ?? null);
  const eps = fmtRs(valuation?.eps ?? null);
  const epsGrowth = fmtSignedPercent(growth?.epsGrowthPct ?? null);
  const profitGrowth = fmtSignedPercent(growth?.netProfitGrowthPct ?? null);
  const dividendPercent = fmtPercentValue(dividend?.percent ?? null);
  const dividendYield = fmtPercentValue(dividend?.yieldPct ?? null);
  const bonusPercent = fmtPercentValue(bonus?.percent ?? null);
  const scored =
    company.fundamentalScore !== null &&
    Number.isFinite(company.fundamentalScore);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect();
    }
  };

  return (
    <article
      className="fund-co"
      role="button"
      tabIndex={0}
      aria-label={`Open fundamental detail for ${company.symbol}, ${company.name}`}
      onClick={onSelect}
      onKeyDown={handleKeyDown}
    >
      <header className="fund-co-head">
        <span
          className="fund-co-rank"
          aria-hidden="true"
          title="Position in the returned score order (score desc, then symbol)"
        >
          {rank > 0 ? `#${rank}` : "—"}
        </span>
        <div className="fund-co-id">
          <div className="fund-co-symbol-line">
            <strong className="fund-co-symbol">{company.symbol}</strong>
            <RatingBadge rating={company.rating} />
            <ValuationBadge label={valuation?.label ?? "Unknown"} />
          </div>
          <span className="fund-co-name">
            {company.name || "Name not stored"}
            {" · "}
            {company.sector || "Sector not recorded"}
          </span>
        </div>
        <div
          className="fund-co-score"
          title="Fundamental score 0–100 and input coverage from stored inputs"
        >
          <span className="fund-eyebrow">Score</span>
          <span className="fund-co-score-value">
            {scored ? (
              <>
                <strong>{fmtScore(company.fundamentalScore)}</strong>
                <small>/100</small>
              </>
            ) : (
              <FundUnknown
                label="Not scored"
                why="Coverage is too low to compute a fundamental score — not zero."
              />
            )}
          </span>
          <span className="fund-co-cov">
            <span>Coverage</span>
            <CoverageMeter
              coverage={company.coverage}
              label={`${company.symbol} input coverage`}
            />
            <strong>{coveragePercent(company.coverage)}%</strong>
          </span>
        </div>
        <button
          type="button"
          className="button button-ghost button-small fund-co-chart"
          title={`Open chart for ${company.symbol}`}
          aria-label={`Open chart for ${company.symbol}`}
          onClick={(event) => {
            event.stopPropagation();
            onOpenSymbol();
          }}
        >
          <Icon.Candles />
          <span>Chart</span>
        </button>
      </header>

      <div className="fund-co-grid">
        <div className="fund-co-cell">
          <span className="fund-eyebrow">
            Valuation · P/E · P/B · ROE · EPS
          </span>
          <div className="fund-co-metrics">
            <span>
              P/E{" "}
              {pe !== null ? (
                <strong>{pe}</strong>
              ) : (
                <FundNull why="P/E was not derivable from stored ratio inputs." />
              )}
            </span>
            <span>
              P/B{" "}
              {pb !== null ? (
                <strong>{pb}</strong>
              ) : (
                <FundNull why="P/B was not derivable from stored ratio inputs." />
              )}
            </span>
            <span>
              ROE{" "}
              {roe !== null ? (
                <strong>{roe}</strong>
              ) : (
                <FundNull why="ROE was not computed from stored statements." />
              )}
            </span>
            <span>
              EPS{" "}
              {eps !== null ? (
                <strong>{eps}</strong>
              ) : (
                <FundNull why="EPS was not computed from stored statements." />
              )}
            </span>
          </div>
        </div>

        <div className="fund-co-cell">
          <span className="fund-eyebrow">Growth availability</span>
          {growth?.available ? (
            <>
              <div className="fund-co-metrics">
                <Badge
                  tone="good"
                  title={
                    growth.basis?.trim() ||
                    "Comparable FY082–083 → FY083–084 pair stored."
                  }
                >
                  Available
                </Badge>
                <span>
                  EPS{" "}
                  {epsGrowth !== null ? (
                    <strong>{epsGrowth}</strong>
                  ) : (
                    <FundNull why="EPS growth was not computed for the stored pair." />
                  )}
                </span>
                <span>
                  Net profit{" "}
                  {profitGrowth !== null ? (
                    <strong>{profitGrowth}</strong>
                  ) : (
                    <FundNull why="Net profit growth was not computed for the stored pair." />
                  )}
                </span>
              </div>
              <span className="fund-co-sub">
                {growth.basis?.trim() || "Basis note not supplied by the API."}
              </span>
            </>
          ) : (
            <>
              <div className="fund-co-metrics">
                <Badge tone="neutral" title={growth?.basis || undefined}>
                  Not available
                </Badge>
              </div>
              <span className="fund-co-sub">
                {growth?.basis?.trim() ||
                  "No comparable FY082–083 → FY083–084 pair is stored — growth is not estimated."}
              </span>
            </>
          )}
        </div>

        <div className="fund-co-cell">
          <span className="fund-eyebrow">Dividend % · yield</span>
          <div className="fund-co-metrics">
            <span>
              Cash{" "}
              {dividendPercent !== null ? (
                <strong>{dividendPercent}</strong>
              ) : (
                <FundNull why="Cash dividend percent is not stored for this company." />
              )}
            </span>
            <span>
              Yield{" "}
              {dividendYield !== null ? (
                <strong>{dividendYield}</strong>
              ) : (
                <FundNull why="Dividend yield is not derivable — both a stored price and dividend are required." />
              )}
            </span>
          </div>
        </div>

        <div className="fund-co-cell">
          <span className="fund-eyebrow">
            Bonus capacity · derived, not forecast
          </span>
          <div className="fund-co-metrics">
            <BonusCapacity
              capacity={bonus?.capacity ?? "Unknown"}
              basis={bonus?.basis ?? ""}
            />
            {bonusPercent !== null && (
              <span>
                Stored bonus <strong>{bonusPercent}</strong>
              </span>
            )}
          </div>
          <span className="fund-co-sub">
            {bonus?.basis?.trim() || "No bonus basis was supplied by the API."}
          </span>
        </div>
      </div>

      <div className="fund-co-flags" aria-label="Rule-based flags">
        {flags.length > 0 ? (
          flags.map((flag, index) => (
            <FlagChip key={`${flag.id}-${index}`} flag={flag} />
          ))
        ) : (
          <span className="fund-co-noflags">
            No rule flags on stored inputs
          </span>
        )}
      </div>
    </article>
  );
}
