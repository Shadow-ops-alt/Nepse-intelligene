import type { ReactNode } from "react";
import { Badge } from "../components/ui";
import {
  clampPercent,
  formatSigned,
  type SystemStatus,
  SYSTEM_STATUS_LABEL,
  SYSTEM_STATUS_TONE,
} from "../orderflow-intelligence";

type BadgeTone = "neutral" | "good" | "warn" | "bad" | "info";

export function safeHttpUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function ExtLink({
  url,
  children,
}: {
  url: string | null | undefined;
  children: ReactNode;
}) {
  const href = safeHttpUrl(url);
  if (!href) return <span className="muted">—</span>;
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/** Two independent 0-100 EOD pressure bars (buy and sell). */
export function PressureBars({
  buy,
  sell,
}: {
  buy: number | null;
  sell: number | null;
}) {
  if (buy === null && sell === null) {
    return (
      <p className="muted small">
        Buy/sell pressure is not available for this input (no stored candle
        and volume evidence).
      </p>
    );
  }
  return (
    <div className="of-pressure">
      <div className="of-bar-row">
        <div className="of-bar-head">
          <span className="of-bar-label">Buy pressure</span>
          <strong>{buy === null ? "—" : buy.toFixed(1)}</strong>
        </div>
        <div
          className="of-meter"
          role="img"
          aria-label={`Buy pressure ${buy === null ? "unknown" : buy.toFixed(1)} out of 100`}
        >
          <span
            className="of-meter-fill of-meter-buy"
            style={{ width: `${clampPercent(buy)}%` }}
          />
        </div>
      </div>
      <div className="of-bar-row">
        <div className="of-bar-head">
          <span className="of-bar-label">Sell pressure</span>
          <strong>{sell === null ? "—" : sell.toFixed(1)}</strong>
        </div>
        <div
          className="of-meter"
          role="img"
          aria-label={`Sell pressure ${sell === null ? "unknown" : sell.toFixed(1)} out of 100`}
        >
          <span
            className="of-meter-fill of-meter-sell"
            style={{ width: `${clampPercent(sell)}%` }}
          />
        </div>
      </div>
    </div>
  );
}

/** Centred -100..+100 order-imbalance proxy bar. */
export function ImbalanceBar({ value }: { value: number | null }) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="muted small">—</span>;
  }
  const clamped = Math.max(-100, Math.min(100, value));
  const half = Math.abs(clamped) / 2;
  const style =
    clamped >= 0
      ? { left: "50%", width: `${half}%` }
      : { left: `${50 - half}%`, width: `${half}%` };
  return (
    <div className="of-imbalance-wrap">
      <div
        className="of-imbalance"
        role="img"
        aria-label={`Order imbalance ${formatSigned(clamped, 1)} on a minus 100 to plus 100 scale`}
      >
        <span
          className="of-imbalance-fill"
          data-tone={clamped >= 0 ? "up" : "down"}
          style={style}
        />
        <span className="of-imbalance-zero" aria-hidden="true" />
      </div>
      <div className="of-imbalance-scale" aria-hidden="true">
        <span>−100 sell</span>
        <span>0</span>
        <span>+100 buy</span>
      </div>
    </div>
  );
}

export function SystemStatusBadge({ status }: { status: SystemStatus }) {
  return (
    <Badge tone={SYSTEM_STATUS_TONE[status]}>{SYSTEM_STATUS_LABEL[status]}</Badge>
  );
}

export function StatusBadge({
  status,
}: {
  status: "Strong" | "Watch" | "Risk" | "Avoid" | string;
}) {
  const tone: BadgeTone =
    status === "Strong"
      ? "good"
      : status === "Watch"
        ? "info"
        : status === "Risk"
          ? "warn"
          : status === "Avoid"
            ? "bad"
            : "neutral";
  return <Badge tone={tone}>{status}</Badge>;
}

export function VerdictBadge({ verdict }: { verdict: string }) {
  const tone: BadgeTone =
    verdict === "BUY WATCH" || verdict === "ACCUMULATION WATCH"
      ? "good"
      : verdict === "DISTRIBUTION WATCH"
        ? "warn"
        : verdict === "SELL WATCH" || verdict === "AVOID"
          ? "bad"
          : "neutral";
  return <Badge tone={tone}>{verdict}</Badge>;
}

export function LevelBadge({ level }: { level: "Low" | "Medium" | "High" | "Unknown" | string }) {
  const tone: BadgeTone =
    level === "Low"
      ? "good"
      : level === "Medium"
        ? "warn"
        : level === "High"
          ? "bad"
          : "neutral";
  return <Badge tone={tone}>{level === "Unknown" ? "Unknown" : level}</Badge>;
}

export function ChecklistBadge({ result }: { result: "yes" | "no" | "unknown" | string }) {
  const tone: BadgeTone = result === "yes" ? "good" : result === "no" ? "bad" : "neutral";
  const label = result === "yes" ? "Yes" : result === "no" ? "No" : "Unknown";
  return <Badge tone={tone}>{label}</Badge>;
}

export function AlertToneBadge({ tone }: { tone: string }) {
  const safeTone: BadgeTone =
    tone === "good" || tone === "warn" || tone === "bad" || tone === "info"
      ? tone
      : "neutral";
  const label =
    safeTone === "good"
      ? "positive"
      : safeTone === "warn"
        ? "caution"
        : safeTone === "bad"
          ? "risk"
          : safeTone === "info"
            ? "info"
            : "note";
  return <Badge tone={safeTone}>{label}</Badge>;
}

/**
 * Contract `unavailable` list. Always a disclosure so the main surfaces stay
 * readable while the limits are one click away and never hidden.
 */
export function UnavailableDisclosure({
  items,
  summary,
}: {
  items: readonly { feature: string; reason: string }[];
  summary?: string;
}) {
  return (
    <details className="of-disclosure">
      <summary>{summary ?? `Unavailable in the free feed (${items.length})`}</summary>
      <div className="of-disclosure-body">
        {items.length === 0 ? (
          <p className="muted small">
            The API reported no unavailable items for this response.
          </p>
        ) : (
          <ul className="of-unavailable-list">
            {items.map((item, index) => (
              <li key={`${item.feature}-${index}`}>
                <strong>{item.feature}:</strong> {item.reason}
              </li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

export function KpiTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "up" | "down" | "flat";
}) {
  return (
    <div className="of-kv">
      <span className="of-kv-label">{label}</span>
      <strong className={`of-kv-value${tone ? ` tone-${tone}` : ""}`}>{value}</strong>
      {hint && <span className="of-kv-hint">{hint}</span>}
    </div>
  );
}
