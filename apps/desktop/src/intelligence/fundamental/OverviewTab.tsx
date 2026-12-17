import { useMemo } from "react";
import { Badge, Card } from "../../components/ui";
import {
  coveragePercent,
  fmtCount,
  fmtPercentValue,
  fmtPlain,
  fmtRatio,
  formatRatingRange,
  ratingTone,
} from "./format";
import {
  CoverageMeter,
  FundamentalBasisStrip,
  FundNull,
  StatusPill,
  UnavailableCard,
} from "./parts";
import type {
  CoverageStatus,
  FundamentalModuleInfo,
  FundamentalOverviewResponse,
  FundamentalSector,
  FundamentalUnavailableItem,
} from "./types";

const SUM_STATUSES: CoverageStatus[] = ["computed", "partial", "unavailable"];
const STATUS_COUNT_LABEL: Record<CoverageStatus, string> = {
  computed: "Computed",
  partial: "Partial",
  unavailable: "Unavailable",
};

const AVG_STATUS_HINT: Record<CoverageStatus, string> = {
  computed: "All required stored inputs were present for this module.",
  partial:
    "Some required inputs were missing; the module is computed only from what is stored.",
  unavailable:
    "The free feed does not store the inputs this module needs; nothing is simulated.",
};

export function FundamentalOverviewTab({
  data,
  onNavigate,
}: {
  data: FundamentalOverviewResponse;
  onNavigate?: (path: string) => void;
}) {
  const companies = data.companies ?? [];
  const modules = data.modules ?? [];
  const sectors = data.sectors ?? [];
  const ratingScale = data.ratingScale ?? [];
  const universe = data.universe ?? null;

  const ratingCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const company of data.companies ?? []) {
      counts.set(company.rating, (counts.get(company.rating) ?? 0) + 1);
    }
    return counts;
  }, [data.companies]);

  const scoredCount = useMemo(
    () =>
      (data.companies ?? []).filter(
        (company) =>
          company.fundamentalScore !== null &&
          Number.isFinite(company.fundamentalScore),
      ).length,
    [data.companies],
  );

  const unratedCount = ratingCounts.get("Unrated") ?? 0;
  const totalCompanies = companies.length;
  const scaledCount = ratingScale.reduce(
    (sum, band) => sum + (ratingCounts.get(band.label) ?? 0),
    0,
  );
  const offScaleCount = Math.max(0, totalCompanies - scaledCount);

  const moduleCounts = useMemo(() => {
    const counts: Record<CoverageStatus, number> = {
      computed: 0,
      partial: 0,
      unavailable: 0,
    };
    for (const module of data.modules ?? []) {
      if (
        module.status === "computed" ||
        module.status === "partial" ||
        module.status === "unavailable"
      ) {
        counts[module.status] += 1;
      }
    }
    return counts;
  }, [data.modules]);

  const limits = useMemo<FundamentalUnavailableItem[]>(() => {
    const seen = new Set<string>();
    const merged: FundamentalUnavailableItem[] = [];
    const source = [
      ...(data.basis?.unavailable ?? []),
      ...(data.unavailable ?? []),
    ];
    for (const item of source) {
      if (!item || typeof item.feature !== "string") continue;
      const reason =
        typeof item.reason === "string" && item.reason.trim() !== ""
          ? item.reason
          : "No reason was supplied by the API.";
      const key = `${item.feature}\u0000${reason}`;
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push({ feature: item.feature, reason });
    }
    return merged;
  }, [data.basis, data.unavailable]);

  const universeTiles = [
    {
      label: "Active equities",
      value: fmtCount(universe?.activeEquities),
      hint: "instrumentType Equity with active status — the only rows in this engine",
      primary: true,
    },
    {
      label: "Ratios covered",
      value: fmtCount(universe?.ratioCoverage),
      hint: "Active equities with stored Merolagani ratio inputs",
      primary: false,
    },
    {
      label: "Statements covered",
      value: fmtCount(universe?.statementCoverage),
      hint: "Active equities with a stored ShareSansar latest-quarter statement",
      primary: false,
    },
    {
      label: "FY pair covered",
      value: fmtCount(universe?.fyPairCoverage),
      hint: "Active equities with a comparable FY082–083 → FY083–084 pair for growth",
      primary: false,
    },
    {
      label: "Excluded instruments",
      value: fmtCount(universe?.excluded),
      hint: "Funds, delisted and non-equity instruments left out of the universe",
      primary: false,
    },
    {
      label: "Scored companies",
      value: fmtCount(scoredCount),
      hint: `${fmtCount(unratedCount)} Unrated — coverage too low to score, never treated as zero`,
      primary: false,
    },
  ];

  return (
    <div className="fund-tab">
      <div className="fund-grid-2 fund-overview-top">
        <Card
          title="Rating scale"
          subtitle="Rule-based fundamental rating bands and the count of active equities in each band"
        >
          {ratingScale.length === 0 ? (
            <p className="fund-inline-empty">
              No rating scale was returned by the API, so per-band counts
              cannot be shown.
            </p>
          ) : (
            <>
              <div
                className="fund-bands"
                role="list"
                aria-label="Fundamental rating scale and company counts"
              >
                {ratingScale.map((band) => {
                  const count = ratingCounts.get(band.label) ?? 0;
                  const share =
                    totalCompanies > 0 ? (count / totalCompanies) * 100 : 0;
                  const tone = ratingTone(band.label);
                  const unrated = band.label === "Unrated";
                  return (
                    <div
                      key={`${band.label}-${band.min}-${band.max}`}
                      className={`fund-band fund-band-${tone} ${
                        unrated ? "fund-band-unrated" : ""
                      }`}
                      data-empty={count === 0 ? "true" : "false"}
                      role="listitem"
                      title={`${band.label}: ${count} of ${totalCompanies} companies`}
                    >
                      <div className="fund-band-head">
                        <span className="fund-band-range">
                          {formatRatingRange(band)}
                        </span>
                        <span className="fund-band-count">{count}</span>
                      </div>
                      <strong className="fund-band-label">{band.label}</strong>
                      <span className="fund-band-bar" aria-hidden="true">
                        <span style={{ width: `${share}%` }} />
                      </span>
                    </div>
                  );
                })}
              </div>
              {offScaleCount > 0 && (
                <p className="fund-card-note">
                  {offScaleCount}{" "}
                  {offScaleCount === 1 ? "company carries" : "companies carry"}{" "}
                  a rating label not present in the returned scale.
                </p>
              )}
              <p className="fund-card-note">
                Counts are taken from the returned universe by rating label.{" "}
                <strong>Unrated</strong> means coverage is too low to compute a
                score — it is not zero and is never treated as Very Weak.
                Bands describe rule output, not a recommendation or forecast.
              </p>
            </>
          )}
        </Card>

        <Card
          title="Universe coverage"
          subtitle="Stored-input coverage across active equities only"
          action={
            onNavigate ? (
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => onNavigate("/fundamentals")}
              >
                Open ratios desk
              </button>
            ) : undefined
          }
        >
          <div className="fund-universe-grid">
            {universeTiles.map((tile) => (
              <div
                key={tile.label}
                className={`fund-universe-tile ${
                  tile.primary ? "fund-universe-tile-primary" : ""
                }`}
                title={tile.hint}
              >
                <span className="fund-eyebrow">{tile.label}</span>
                <strong className="fund-universe-value">{tile.value}</strong>
                <span className="fund-universe-hint">{tile.hint}</span>
              </div>
            ))}
          </div>
          <p className="fund-card-note">
            Only <strong>active equities</strong> are included; funds, delisted
            and non-equity instruments are excluded and counted separately.
            Coverage figures are the snapshot’s own counts — no sample numbers
            are added when an input is missing.
          </p>
        </Card>
      </div>

      <Card
        title={`${modules.length} client modules`}
        subtitle="Honest status of every fundamental module on the stored inputs"
        action={
          <div className="fund-status-summary">
            {SUM_STATUSES.map((status) => (
              <StatusPill
                key={status}
                status={status}
                label={`${STATUS_COUNT_LABEL[status]} ${moduleCounts[status]}`}
                title={`${moduleCounts[status]} of ${modules.length} modules — ${AVG_STATUS_HINT[status]}`}
              />
            ))}
          </div>
        }
      >
        {modules.length === 0 ? (
          <p className="fund-inline-empty">
            No module metadata was returned by the API.
          </p>
        ) : (
          <div className="fund-module-grid">
            {modules.map((module, index) => (
              <ModuleCard
                key={`${module.id}-${index}`}
                module={module}
                index={index}
              />
            ))}
          </div>
        )}
        <p className="fund-card-note">
          <strong>Computed</strong> means every required input is stored;{" "}
          <strong>Partial</strong> means some inputs are missing;{" "}
          <strong>Unavailable</strong> means the free feed lacks the input (for
          example cash-flow or management/governance data). Unavailable modules
          are shown deliberately — never simulated or filled with sample data.
        </p>
      </Card>

      <Card
        title="Sector median summary"
        subtitle="Median stored valuation and return ratios by stored sector"
      >
        {sectors.length === 0 ? (
          <p className="fund-inline-empty">
            No sector medians were returned by the API.
          </p>
        ) : (
          <div className="fund-sector-grid">
            {sectors.map((sector, index) => (
              <SectorCard
                key={`${sector.name || "sector"}-${index}`}
                sector={sector}
              />
            ))}
          </div>
        )}
        <p className="fund-card-note">
          Medians are plain middle values over stored ratio inputs for active
          equities in each sector. A dash means the median is not derivable
          from the stored inputs — it is not estimated. Sector medians describe
          the sector; they are not a target or recommendation.
        </p>
      </Card>

      <FundamentalBasisStrip basis={data.basis} />

      <UnavailableCard
        items={limits}
        emptyText="No unavailable inputs were flagged for this snapshot."
        note="Missing inputs stay null, Unknown or unavailable with their reason; nothing is estimated or replaced with sample data."
      />

      <div className="fund-tab-note">
        <Badge tone="neutral">Rule-based</Badge>{" "}
        <span>
          Ratings, scores, finder lists and rankings are deterministic rules
          over stored ratios, statements, shallow history and corporate
          actions. They are descriptive proxies — not a forecast, promise of
          returns or advice.
        </span>
      </div>
    </div>
  );
}

function ModuleCard({
  module,
  index,
}: {
  module: FundamentalModuleInfo;
  index: number;
}) {
  const pct = coveragePercent(module.coverage);
  const note = module.note?.trim() || "No basis note was returned by the API.";
  return (
    <article
      className={`fund-module fund-module-${module.status}`}
      data-status={module.status}
    >
      <header className="fund-module-head">
        <span className="fund-module-index" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <h4>{module.title || module.id || "Module"}</h4>
        <StatusPill status={module.status} />
      </header>
      <div className="fund-module-cov-row">
        <span>Input coverage</span>
        <strong>{pct}%</strong>
      </div>
      <CoverageMeter
        coverage={module.coverage}
        label={`${module.title || module.id || "Module"} input coverage`}
      />
      <p className="fund-module-note">{note}</p>
    </article>
  );
}

function SectorCard({ sector }: { sector: FundamentalSector }) {
  const name = sector.name || "Sector not recorded";
  const pe = fmtRatio(sector.medianPe);
  const pb = fmtRatio(sector.medianPb);
  const roe = fmtPercentValue(sector.medianRoe);
  const eps = fmtPlain(sector.medianEps);
  return (
    <article className="fund-sector">
      <header className="fund-sector-head">
        <strong title={name}>{name}</strong>
        <Badge tone="neutral">
          {fmtCount(sector.count)}{" "}
          {sector.count === 1 ? "company" : "companies"}
        </Badge>
      </header>
      <dl className="fund-sector-grid-metrics">
        <div className="fund-sector-metric">
          <dt>Median P/E</dt>
          <dd>
            {pe ?? (
              <FundNull why="Median P/E is not derivable from stored sector inputs." />
            )}
          </dd>
        </div>
        <div className="fund-sector-metric">
          <dt>Median P/B</dt>
          <dd>
            {pb ?? (
              <FundNull why="Median P/B is not derivable from stored sector inputs." />
            )}
          </dd>
        </div>
        <div className="fund-sector-metric">
          <dt>Median ROE</dt>
          <dd>
            {roe ?? (
              <FundNull why="Median ROE is not derivable from stored sector statements." />
            )}
          </dd>
        </div>
        <div className="fund-sector-metric">
          <dt>Median EPS</dt>
          <dd>
            {eps ?? (
              <FundNull why="Median EPS is not derivable from stored sector statements." />
            )}
          </dd>
        </div>
      </dl>
    </article>
  );
}
