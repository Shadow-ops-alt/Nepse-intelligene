import type { ReactNode } from "react";
import { Badge, BreadthBar, type BadgeTone } from "../components/ui";
import {
  UNAVAILABLE_FALLBACK,
  ACCUMULATION_HINT,
  BREAKOUT_HINT,
  DISTRIBUTION_HINT,
  LARGE_TRADE_HINT,
  SMART_MONEY_HINT,
  STATUS_HINT,
} from "./labels";
import {
  accumulationTone,
  alertTone,
  breakoutTone,
  clampPercent,
  distributionTone,
  fmtPrice,
  fmtRatio,
  riskLevelTone,
  scenarioTone,
  smartMoneyTone,
  statusTone,
  verdictTone,
} from "./format";
import type {
  IntelligenceAlertItem,
  IntelligenceBasis,
  IntelligencePriceVolume,
  IntelligenceRiskCategory,
  IntelligenceStockSummary,
} from "./types";

export function IntelPill({
  label,
  value,
  tone = "neutral",
  hint,
}: {
  label: string;
  value: string;
  tone?: BadgeTone;
  hint?: string;
}) {
  return (
    <span className={`intel-pill intel-tone-${tone}`} title={hint}>
      <span className="intel-pill-label">{label}</span>
      <strong>{value}</strong>
    </span>
  );
}

/**
 * Missing is deliberate: a dashed "Unknown" chip, never a neutral-looking
 * dash that could be mistaken for a real low value. `why` is shown on hover
 * and repeated in nearby helper text where the context has room.
 */
export function UnknownBadge({
  why = UNAVAILABLE_FALLBACK,
  label = "Unknown",
}: {
  why?: string;
  label?: string;
}) {
  return (
    <span className="intel-unknown-badge" title={why}>
      <span aria-hidden="true">?</span>
      {label}
    </span>
  );
}

export function NullDash({ why = UNAVAILABLE_FALLBACK }: { why?: string }) {
  return (
    <span className="intel-null" title={why} aria-label={`Not available: ${why}`}>
      —
    </span>
  );
}

export function StatusBadge({
  status,
}: {
  status: IntelligenceStockSummary["status"];
}) {
  return (
    <Badge tone={statusTone(status)} title={STATUS_HINT[status]}>
      {status}
    </Badge>
  );
}

export function VerdictBadge({
  verdict,
}: {
  verdict: IntelligenceStockSummary["verdict"];
}) {
  return (
    <Badge tone={verdictTone(verdict)} title={`Rule-based verdict: ${verdict}`}>
      {verdict}
    </Badge>
  );
}

export function RiskLevelBadge({
  level,
  why,
}: {
  level: IntelligenceRiskCategory["level"];
  why?: string;
}) {
  if (level === "Unknown") {
    return <UnknownBadge why={why} />;
  }
  return <Badge tone={riskLevelTone(level)}>{level}</Badge>;
}

export function Meter({
  value,
  max = 100,
  tone = "accent",
  label,
}: {
  value: number | null;
  max?: number;
  tone?: "accent" | "good" | "warn" | "bad" | "neutral" | "info";
  label: string;
}) {
  if (value === null || !Number.isFinite(value)) {
    return <UnknownBadge why={`${label}: not computed from stored data.`} />;
  }
  const width = Math.max(0, Math.min(100, (value / max) * 100));
  return (
    <span
      className="intel-meter"
      role="img"
      aria-label={`${label}: ${value.toFixed(0)} of ${max}`}
    >
      <span
        className={`intel-meter-fill intel-bar-${tone}`}
        style={{ width: `${width}%` }}
      />
    </span>
  );
}

export function PressureBar({
  label,
  value,
  tone,
}: {
  label: string;
  value: number | null;
  tone: "good" | "bad";
}) {
  return (
    <div className="intel-pressure-row">
      <div className="intel-pressure-head">
        <span>{label}</span>
        {value === null ? (
          <UnknownBadge why={`${label} was not computed for this snapshot.`} />
        ) : (
          <strong>
            {value.toFixed(0)}
            <small>/100</small>
          </strong>
        )}
      </div>
      <div
        className="intel-bar-track"
        role="img"
        aria-label={
          value === null
            ? `${label} not computed`
            : `${label} ${value.toFixed(0)} out of 100`
        }
      >
        {value !== null && (
          <span
            className={`intel-bar-fill intel-bar-${tone}`}
            style={{ width: `${clampPercent(value)}%` }}
          />
        )}
      </div>
    </div>
  );
}

export function ImbalanceMeter({ value }: { value: number | null }) {
  const clamped =
    value === null || !Number.isFinite(value)
      ? null
      : Math.max(-100, Math.min(100, value));
  const left = clamped === null ? 50 : clamped < 0 ? 50 + clamped / 2 : 50;
  const width = clamped === null ? 0 : Math.abs(clamped) / 2;
  return (
    <div>
      <div
        className="intel-bar-track intel-imbalance-track"
        role="img"
        aria-label={
          clamped === null
            ? "Order imbalance not computed"
            : `Order imbalance ${clamped.toFixed(0)} on a -100 to +100 scale`
        }
      >
        <span className="intel-imbalance-center" aria-hidden="true" />
        {clamped !== null && (
          <span
            className={`intel-imbalance-fill ${
              clamped >= 0 ? "intel-bar-good" : "intel-bar-bad"
            }`}
            style={{ left: `${left}%`, width: `${width}%` }}
          />
        )}
      </div>
      <div className="intel-scale" aria-hidden="true">
        <span>−100 sell</span>
        <span>0</span>
        <span>+100 buy</span>
      </div>
    </div>
  );
}

export function BasisStrip({ basis }: { basis: IntelligenceBasis }) {
  const items: Array<{ label: string; value: string }> = [
    { label: "Prices", value: basis.price },
    { label: "Order flow", value: basis.orderFlow },
    { label: "Fundamentals", value: basis.fundamentals },
    { label: "Floorsheet", value: basis.floorsheet },
    {
      label: "Live depth",
      value:
        basis.liveDepth === "unavailable"
          ? "Unavailable — the free feed has no live order book, depth or bid/ask."
          : basis.liveDepth,
    },
  ];
  return (
    <section className="intel-basis" aria-label="Data basis and honesty notes">
      <div className="intel-basis-head">
        <strong>What this is built from</strong>
        <span className="intel-basis-flag">Derived · EOD proxy · not advice</span>
      </div>
      <dl className="intel-basis-grid">
        {items.map((item) => (
          <div className="intel-basis-item" key={item.label}>
            <dt>{item.label}</dt>
            <dd>{item.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function UnavailableDisclosure({
  unavailable,
}: {
  unavailable: Array<{ feature: string; reason: string }>;
}) {
  return (
    <details className="intel-unavailable">
      <summary>
        <span>Data limits and unavailable inputs</span>
        <span className="intel-unavailable-count">{unavailable.length}</span>
      </summary>
      {unavailable.length === 0 ? (
        <p className="intel-unavailable-empty">
          No unavailable inputs were flagged for this snapshot.
        </p>
      ) : (
        <ul className="intel-unavailable-list">
          {unavailable.map((item, index) => (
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

export function PriceVolumePanel({
  priceVolume,
}: {
  priceVolume: IntelligencePriceVolume | null;
}) {
  if (!priceVolume) {
    return (
      <div className="intel-pv intel-tone-neutral">
        <div className="intel-pv-head">
          <span className="intel-eyebrow">Price &amp; volume</span>
          <UnknownBadge why="Needs a 5-session price change and volume versus the prior average; not computed for this snapshot." />
        </div>
        <p className="intel-muted small">
          Not computed — the stored session does not have enough price and
          volume history for this read.
        </p>
      </div>
    );
  }
  const tone = scenarioTone(priceVolume.scenario);
  return (
    <div className={`intel-pv intel-tone-${tone}`}>
      <div className="intel-pv-head">
        <span className="intel-eyebrow">Price &amp; volume relationship</span>
        <Badge tone={tone}>{priceVolume.label}</Badge>
      </div>
      <p className="intel-pv-conclusion">{priceVolume.conclusion}</p>
    </div>
  );
}

export function SmartMoneyPills({
  stock,
}: {
  stock: Pick<
    IntelligenceStockSummary,
    "smartMoney" | "accumulation" | "distribution" | "breakout"
  >;
}) {
  return (
    <div className="intel-pills" aria-label="Smart-money and volume pills">
      <IntelPill
        label="Smart money"
        value={stock.smartMoney}
        tone={smartMoneyTone(stock.smartMoney)}
        hint={SMART_MONEY_HINT}
      />
      <IntelPill
        label="Accumulation"
        value={stock.accumulation}
        tone={accumulationTone(stock.accumulation)}
        hint={ACCUMULATION_HINT}
      />
      <IntelPill
        label="Distribution"
        value={stock.distribution}
        tone={distributionTone(stock.distribution)}
        hint={DISTRIBUTION_HINT}
      />
      <IntelPill
        label="Breakout"
        value={stock.breakout}
        tone={breakoutTone(stock.breakout)}
        hint={BREAKOUT_HINT}
      />
    </div>
  );
}

export function LargeTradeValue({ value }: { value: "High" | "Normal" | "Unknown" }) {
  if (value === "Unknown") {
    return (
      <span className="intel-large-trade">
        <UnknownBadge why={LARGE_TRADE_HINT} />
        <small className="intel-large-trade-note">
          No stored floorsheet rows — not estimated.
        </small>
      </span>
    );
  }
  return (
    <span className="intel-large-trade" title={LARGE_TRADE_HINT}>
      <span className={value === "High" ? "tone-up" : undefined}>{value}</span>
    </span>
  );
}

export function AlertList({
  alerts,
  onSelectSymbol,
}: {
  alerts: IntelligenceAlertItem[];
  onSelectSymbol?: (symbol: string) => void;
}) {
  if (alerts.length === 0) {
    return (
      <p className="intel-muted small">
        No current alerts from stored data for this snapshot.
      </p>
    );
  }
  return (
    <ul className="intel-alert-list">
      {alerts.map((alert, index) => {
        const symbol = alert.symbol;
        return (
          <li className="intel-alert-item" key={`${alert.id}-${index}`}>
            <span
              className={`intel-alert-dot intel-alert-${alertTone(alert.tone)}`}
              aria-hidden="true"
            />
            <div className="intel-alert-body">
              <div className="intel-alert-head">
                <strong>{alert.title}</strong>
                <span className="intel-alert-meta">
                  <Badge tone="neutral">{alert.category}</Badge>
                  <Badge tone="neutral">{alert.type}</Badge>
                  {symbol &&
                    (onSelectSymbol ? (
                      <button
                        type="button"
                        className="linklike intel-symbol-link"
                        onClick={() => onSelectSymbol(symbol)}
                      >
                        {symbol}
                      </button>
                    ) : (
                      <span className="intel-symbol-link">{symbol}</span>
                    ))}
                  {alert.date && (
                    <span className="intel-alert-date">{alert.date}</span>
                  )}
                </span>
              </div>
              <p>{alert.detail}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function MarketBreadth({
  breadth,
}: {
  breadth: {
    advancing: number;
    declining: number;
    unchanged: number;
    ratio: number | null;
  };
}) {
  return (
    <div className="intel-breadth">
      <BreadthBar
        advancers={breadth.advancing}
        unchanged={breadth.unchanged}
        decliners={breadth.declining}
      />
      <span className="intel-muted small">
        Advance/decline ratio{" "}
        {breadth.ratio === null ? (
          <NullDash why="Advance/decline ratio was not computed." />
        ) : (
          breadth.ratio.toFixed(2)
        )}
      </span>
    </div>
  );
}

export function KeyValue({
  label,
  children,
  unknown,
}: {
  label: string;
  children: ReactNode;
  unknown?: boolean;
}) {
  return (
    <div className={`intel-kv ${unknown ? "intel-kv-unknown" : ""}`}>
      <span>{label}</span>
      <span className="intel-kv-value">{children}</span>
    </div>
  );
}

export function PriceOrUnknown({
  value,
  why,
}: {
  value: number | null;
  why?: string;
}) {
  if (value === null) {
    return <NullDash why={why} />;
  }
  return <>{fmtPrice(value)}</>;
}

export function RatioOrUnknown({
  value,
  why,
}: {
  value: number | null;
  why?: string;
}) {
  if (value === null) {
    return <NullDash why={why} />;
  }
  return <>{fmtRatio(value)}</>;
}
