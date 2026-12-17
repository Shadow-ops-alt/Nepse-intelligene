import { useState } from "react";
import { Badge, Card } from "../../components/ui";
import { Icon } from "../../components/icons";
import {
  bonusCapacityClass,
  coveragePercent,
  ratingTone,
  valuationTone,
  type BonusCapacityState,
} from "./format";
import type {
  CoverageStatus,
  FundamentalBasis,
  FundamentalFlag,
  FundamentalRating,
  FundamentalUnavailableItem,
  ValuationLabel,
} from "./types";

/**
 * Deliberate "Unknown" chip: dashed outline and a "?" mark so missing data is
 * never mistaken for a low or zero value. `why` explains the gap on hover and
 * to assistive tech.
 */
export function FundUnknown({
  label = "Unknown",
  why,
}: {
  label?: string;
  why: string;
}) {
  return (
    <span className="fund-unknown" title={why}>
      <span className="fund-unknown-mark" aria-hidden="true">
        ?
      </span>
      <span className="fund-unknown-label">{label}</span>
    </span>
  );
}

/** A plain missing value marker with the reason attached. */
export function FundNull({ why }: { why?: string }) {
  const reason = why ?? "Not stored or derivable from the free-source data.";
  return (
    <span className="fund-null" title={reason} aria-label={`Not available: ${reason}`}>
      —
    </span>
  );
}

const STATUS_LABEL: Record<CoverageStatus, string> = {
  computed: "Computed",
  partial: "Partial",
  unavailable: "Unavailable",
};

const STATUS_HINT: Record<CoverageStatus, string> = {
  computed: "Computed from stored inputs.",
  partial:
    "Partially computed — some stored inputs are missing; see the reason shown with this item.",
  unavailable:
    "Unavailable — the free-source inputs are missing; not estimated or simulated.",
};

export function StatusPill({
  status,
  label,
  title,
}: {
  status: CoverageStatus;
  label?: string;
  title?: string;
}) {
  return (
    <span
      className={`fund-status fund-status-${status}`}
      title={title ?? STATUS_HINT[status]}
    >
      <span className="fund-status-dot" aria-hidden="true" />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}

const RATING_HINT: Record<FundamentalRating, string> = {
  Excellent: "Rule-based fundamental rating — top band of the returned scale.",
  "Very Strong": "Rule-based fundamental rating from available stored inputs.",
  Strong: "Rule-based fundamental rating from available stored inputs.",
  Average: "Rule-based fundamental rating from available stored inputs.",
  Weak: "Rule-based fundamental rating from available stored inputs.",
  "Very Weak": "Rule-based fundamental rating — lowest scored band.",
  Unrated:
    "Coverage is too low to compute a rating — not a zero score and not treated as Very Weak.",
};

export function RatingBadge({
  rating,
  title,
}: {
  rating: FundamentalRating;
  title?: string;
}) {
  if (rating === "Unrated") {
    return (
      <span
        className="fund-unrated"
        title={title ?? RATING_HINT.Unrated}
      >
        <Badge tone="neutral">Unrated</Badge>
      </span>
    );
  }
  return (
    <Badge
      tone={ratingTone(rating)}
      title={title ?? RATING_HINT[rating] ?? "Rule-based fundamental rating."}
    >
      {rating}
    </Badge>
  );
}

export function ValuationBadge({
  label,
  title,
}: {
  label: ValuationLabel;
  title?: string;
}) {
  if (label === "Unknown") {
    return (
      <FundUnknown
        label="Valuation Unknown"
        why={
          title ??
          "Valuation label was not derived — stored P/E or book-value inputs are missing."
        }
      />
    );
  }
  return (
    <Badge
      tone={valuationTone(label)}
      title={
        title ?? "Rule-based valuation label from stored ratios; not a recommendation."
      }
    >
      {label}
    </Badge>
  );
}

export function BonusCapacity({
  capacity,
  basis,
}: {
  capacity: BonusCapacityState;
  basis: string;
}) {
  if (capacity === "Unknown") {
    return (
      <FundUnknown
        label="Unknown"
        why={
          basis?.trim() ||
          "No stored bonus history or reserves input is available to derive capacity — bonus capacity stays Unknown."
        }
      />
    );
  }
  const cls = bonusCapacityClass(capacity);
  return (
    <span
      className={`fund-cap fund-cap-${cls}`}
      title={`${
        basis?.trim() ? `${basis.trim()} — ` : ""
      }Derived capacity label, not a forecast of a future bonus issue.`}
    >
      {capacity} capacity
    </span>
  );
}

export function FlagChip({ flag }: { flag: FundamentalFlag }) {
  return (
    <span
      className={`fund-flag fund-flag-${flag.tone}`}
      title={`Rule-based flag (${flag.id}): ${flag.label}`}
    >
      {flag.label}
    </span>
  );
}

export function CoverageMeter({
  coverage,
  label = "Input coverage",
}: {
  coverage: number;
  label?: string;
}) {
  const pct = coveragePercent(coverage);
  const tone =
    pct >= 80 ? "good" : pct >= 50 ? "info" : pct > 0 ? "warn" : "neutral";
  return (
    <span
      className="fund-meter"
      role="img"
      aria-label={`${label}: ${pct}%`}
      title={`${label}: ${pct}% of inputs present`}
    >
      <span
        className={`fund-meter-fill fund-bar-${tone}`}
        style={{ width: `${pct}%` }}
      />
    </span>
  );
}

/**
 * Symbol chips for finder/ranking lists. Clicking the symbol selects the
 * company in the panel detail; the small chart action opens the main chart.
 * Long lists collapse to `limit` chips with a show-all toggle.
 */
export function SymbolCloud({
  symbols,
  onSelectSymbol,
  onOpenSymbol,
  limit = 12,
}: {
  symbols: string[];
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  limit?: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const list = symbols ?? [];
  if (list.length === 0) return null;
  const overflow = list.length > limit;
  const shown = expanded || !overflow ? list : list.slice(0, limit);

  return (
    <div className="fund-symbol-block">
      <div className="fund-symbol-cloud">
        {shown.map((symbol, index) => (
          <span className="fund-symbol-pair" key={`${symbol}-${index}`}>
            <button
              type="button"
              className="fund-symbol"
              title={`View fundamental detail for ${symbol}`}
              onClick={() => onSelectSymbol(symbol)}
            >
              {symbol}
            </button>
            <button
              type="button"
              className="fund-symbol-chart"
              aria-label={`Open chart for ${symbol}`}
              title={`Open chart for ${symbol}`}
              onClick={() => onOpenSymbol(symbol)}
            >
              <Icon.Candles />
            </button>
          </span>
        ))}
      </div>
      {overflow && (
        <button
          type="button"
          className="fund-show-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? `Show first ${limit}` : `Show all ${list.length}`}
        </button>
      )}
    </div>
  );
}

export function UnavailableCard({
  items,
  emptyText,
  title = "Unavailable inputs and data limits",
  subtitle = "What the free source does not provide — left unavailable, never fabricated",
  note = "Missing inputs stay null, Unknown or unavailable with a reason; nothing is estimated or replaced with sample data.",
}: {
  items: FundamentalUnavailableItem[];
  emptyText: string;
  title?: string;
  subtitle?: string;
  note?: string;
}) {
  const list = items ?? [];
  return (
    <Card
      title={title}
      subtitle={subtitle}
      action={<Badge tone="neutral">{list.length}</Badge>}
    >
      {list.length === 0 ? (
        <p className="fund-inline-empty">{emptyText}</p>
      ) : (
        <ul className="fund-unavail-list">
          {list.map((item, index) => (
            <li key={`${item.feature}-${index}`}>
              <strong>{item.feature || "Unnamed limit"}</strong>
              <span>{item.reason || "No reason was supplied by the API."}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="fund-card-note">{note}</p>
    </Card>
  );
}

export function FundamentalBasisStrip({ basis }: { basis: FundamentalBasis }) {
  const items = [
    { label: "Ratios", value: basis?.ratios || "Not supplied by the API." },
    {
      label: "Statements",
      value: basis?.statements || "Not supplied by the API.",
    },
    { label: "History", value: basis?.history || "Not supplied by the API." },
    {
      label: "Corporate actions",
      value: basis?.corporateActions || "Not supplied by the API.",
    },
  ];
  return (
    <section className="fund-basis" aria-label="Data basis and honesty notes">
      <div className="fund-basis-head">
        <strong>What this is built from</strong>
        <span className="fund-basis-flag">Stored EOD · derived · not advice</span>
      </div>
      <dl className="fund-basis-grid">
        {items.map((item) => (
          <div className="fund-basis-item" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
      <p className="fund-basis-note">
        No live order book, depth or bid/ask, cash-flow statement,
        management/governance data, forward estimates, official NRB/SEBON
        notices or economic calendar is stored — those inputs stay unavailable
        rather than being fabricated.
      </p>
    </section>
  );
}
