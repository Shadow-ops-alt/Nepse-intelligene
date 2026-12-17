import type { BadgeTone } from "../../components/ui";
import type {
  FundamentalCompany,
  FundamentalRating,
  FundamentalRatingBand,
  ValuationLabel,
} from "./types";

export type BonusCapacityState = FundamentalCompany["bonus"]["capacity"];
export type RatingTone = "good" | "info" | "neutral" | "warn" | "bad";

/** Trim and upper-case a symbol; empty string when absent. */
export function normalizeSymbol(raw: string | null | undefined): string {
  return (raw ?? "").trim().toUpperCase();
}

export function isFiniteNumber(
  value: number | null | undefined,
): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Clamp a 0–1 coverage fraction; non-finite input becomes 0%. */
export function clamp01(value: number | null | undefined): number {
  if (!isFiniteNumber(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function coveragePercent(fraction: number | null | undefined): number {
  return Math.round(clamp01(fraction) * 100);
}

export function fmtPlain(
  value: number | null | undefined,
  digits = 2,
): string | null {
  if (!isFiniteNumber(value)) return null;
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Count-like numbers (universe coverage) without forcing decimals. */
export function fmtCount(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Grouped number for raw stored values whose unit is carried separately. */
export function fmtGrouped(
  value: number | null | undefined,
  digits = 2,
): string | null {
  if (!isFiniteNumber(value)) return null;
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function fmtScore(value: number | null | undefined): string {
  if (!isFiniteNumber(value)) return "—";
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);
}

export function fmtRs(
  value: number | null | undefined,
  digits = 2,
): string | null {
  const text = fmtPlain(value, digits);
  return text === null ? null : `Rs ${text}`;
}

export function fmtCompactRs(value: number | null | undefined): string | null {
  if (!isFiniteNumber(value)) return null;
  const compact = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 2,
  }).format(value);
  return `Rs ${compact}`;
}

export function fmtRatio(
  value: number | null | undefined,
  digits = 2,
): string | null {
  const text = fmtPlain(value, digits);
  return text === null ? null : `${text}×`;
}

export function fmtPercentValue(
  value: number | null | undefined,
  digits = 2,
): string | null {
  const text = fmtPlain(value, digits);
  return text === null ? null : `${text}%`;
}

export function fmtSignedPercent(
  value: number | null | undefined,
  digits = 2,
): string | null {
  if (!isFiniteNumber(value)) return null;
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(digits)}%`;
}

/** Metric value + optional unit from the detail payload. */
export function formatMetricValue(
  value: string | number,
  unit?: string,
): string {
  const numeric =
    typeof value === "number"
      ? fmtGrouped(value, 2) ?? String(value)
      : String(value);
  const cleanUnit = (unit ?? "").trim();
  if (!cleanUnit) return numeric;
  if (cleanUnit === "%") return `${numeric}%`;
  if (cleanUnit === "×" || cleanUnit.toLowerCase() === "x") {
    return `${numeric}×`;
  }
  if (/^Rs\b/i.test(cleanUnit)) return `${cleanUnit} ${numeric}`;
  return `${numeric} ${cleanUnit}`;
}

export function formatRatingRange(band: FundamentalRatingBand): string {
  if (band.label === "Unrated") return "No score";
  if (!isFiniteNumber(band.min) || !isFiniteNumber(band.max)) return "—";
  return band.min === band.max
    ? `${band.min}`
    : `${band.min}–${band.max}`;
}

export function ratingTone(rating: FundamentalRating): RatingTone {
  switch (rating) {
    case "Excellent":
    case "Very Strong":
      return "good";
    case "Strong":
      return "info";
    case "Average":
      return "neutral";
    case "Weak":
      return "warn";
    case "Very Weak":
      return "bad";
    case "Unrated":
    default:
      return "neutral";
  }
}

export function valuationTone(label: ValuationLabel): BadgeTone {
  switch (label) {
    case "Undervalued":
      return "info";
    case "Fair":
      return "neutral";
    case "Overvalued":
      return "warn";
    case "Unknown":
    default:
      return "neutral";
  }
}

export function bonusCapacityClass(capacity: BonusCapacityState): string {
  switch (capacity) {
    case "High":
      return "high";
    case "Medium":
      return "medium";
    case "Low":
      return "low";
    case "None":
      return "none";
    case "Unknown":
    default:
      return "unknown";
  }
}

/** Ordering rank for capacity; Unknown is treated as missing (nulls last). */
export function bonusCapacityRank(
  capacity: BonusCapacityState,
): number | null {
  switch (capacity) {
    case "High":
      return 4;
    case "Medium":
      return 3;
    case "Low":
      return 2;
    case "None":
      return 1;
    case "Unknown":
    default:
      return null;
  }
}

export function scoreBarTone(
  value: number,
): "good" | "info" | "warn" | "bad" | "neutral" {
  if (value >= 70) return "good";
  if (value >= 50) return "info";
  if (value >= 30) return "warn";
  if (value > 0) return "bad";
  return "neutral";
}

export type LoadFailureKind = "missing" | "network" | "other";

/**
 * Classify a failed request so the UI can explain honestly whether the
 * endpoint is absent (404/501), unreachable, or returned another error.
 */
export function describeLoadFailure(error: string | null): LoadFailureKind {
  if (!error) return "missing";
  const text = error.trim();
  if (/^(?:Error:\s*)?(?:404|501)\b/i.test(text)) return "missing";
  if (
    /^(?:Error:\s*)?(?:502|503|504)\b/i.test(text) ||
    /failed to fetch|networkerror|network request failed|load failed|fetch failed|econnrefused|econnreset|timed out|timeout|offline/i.test(
      text,
    )
  ) {
    return "network";
  }
  return "other";
}
