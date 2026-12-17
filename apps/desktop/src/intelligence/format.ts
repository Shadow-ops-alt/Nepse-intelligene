import { formatNumber, formatPercent } from "../api";
import type { BadgeTone } from "../components/ui";
import type {
  IntelligenceAlertItem,
  IntelligencePriceVolume,
  IntelligenceRiskCategory,
  IntelligenceSectorRotationItem,
  IntelligenceStockSummary,
} from "./types";

export function fmtPrice(value: number | null | undefined): string {
  return formatNumber(value, 2);
}

export function fmtPercent(value: number | null | undefined): string {
  return formatPercent(value);
}

export function fmtRatio(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value.toFixed(digits)}×`;
}

export function fmtPlain(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return value.toFixed(digits);
}

export function fmtSigned(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const rounded = value.toFixed(digits);
  return value > 0 ? `+${rounded}` : rounded;
}

export function clampPercent(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(100, value));
}

export type IntelTone = BadgeTone;

export function statusTone(status: IntelligenceStockSummary["status"]): IntelTone {
  if (status === "Strong") return "good";
  if (status === "Watch") return "info";
  if (status === "Risk") return "warn";
  return "bad";
}

export function verdictTone(verdict: IntelligenceStockSummary["verdict"]): IntelTone {
  switch (verdict) {
    case "BUY WATCH":
    case "ACCUMULATION WATCH":
      return "good";
    case "NEUTRAL":
      return "neutral";
    case "DISTRIBUTION WATCH":
      return "warn";
    case "SELL WATCH":
    case "AVOID":
      return "bad";
  }
}

export function sideLabel(side: IntelligenceStockSummary["side"]): string {
  if (side === "buy") return "Buy side";
  if (side === "sell") return "Sell side";
  return "Neutral side";
}

export function sideTone(side: IntelligenceStockSummary["side"]): IntelTone {
  if (side === "buy") return "good";
  if (side === "sell") return "bad";
  return "neutral";
}

export function riskLevelTone(
  level: IntelligenceRiskCategory["level"],
): IntelTone {
  if (level === "Low") return "good";
  if (level === "Medium") return "warn";
  if (level === "High") return "bad";
  return "neutral";
}

/**
 * Transparent UI bucket for the stored 0-100 risk score. The cutoffs are
 * stated visibly in the Risk tab; null stays Unknown and is never Low.
 */
export function riskScoreLevel(
  score: number | null | undefined,
): "Low" | "Medium" | "High" | "Unknown" {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return "Unknown";
  }
  if (score >= 70) return "High";
  if (score >= 40) return "Medium";
  return "Low";
}

export function quadrantTone(
  quadrant: IntelligenceSectorRotationItem["quadrant"],
): IntelTone {
  if (quadrant === "leading") return "good";
  if (quadrant === "improving") return "info";
  if (quadrant === "weakening") return "warn";
  if (quadrant === "lagging") return "bad";
  return "neutral";
}

export function quadrantLabel(
  quadrant: IntelligenceSectorRotationItem["quadrant"],
): string {
  if (quadrant === "unknown") return "Unknown";
  return quadrant.charAt(0).toUpperCase() + quadrant.slice(1);
}

export function strengthTone(strength: number): IntelTone {
  if (strength >= 70) return "good";
  if (strength >= 50) return "info";
  if (strength >= 35) return "warn";
  return "bad";
}

export function alertTone(tone: IntelligenceAlertItem["tone"]): IntelTone {
  return tone;
}

export function warningTone(level: "info" | "warn" | "risk"): IntelTone {
  if (level === "risk") return "bad";
  if (level === "warn") return "warn";
  return "info";
}

export function scenarioTone(
  scenario: IntelligencePriceVolume["scenario"],
): IntelTone {
  if (scenario === "up-up") return "good";
  if (scenario === "up-down") return "warn";
  if (scenario === "down-up") return "bad";
  if (scenario === "down-down") return "info";
  return "neutral";
}

export function smartMoneyTone(
  value: IntelligenceStockSummary["smartMoney"],
): IntelTone {
  if (value === "High") return "good";
  if (value === "Medium") return "info";
  return "neutral";
}

export function accumulationTone(
  value: IntelligenceStockSummary["accumulation"],
): IntelTone {
  if (value === "Strong") return "good";
  if (value === "Moderate") return "info";
  return "neutral";
}

export function distributionTone(
  value: IntelligenceStockSummary["distribution"],
): IntelTone {
  if (value === "High") return "bad";
  if (value === "Medium") return "warn";
  return "neutral";
}

export function breakoutTone(
  value: IntelligenceStockSummary["breakout"],
): IntelTone {
  if (value === "High") return "good";
  if (value === "Medium") return "info";
  return "neutral";
}

export function smartMoneyStateTone(
  value: "Active" | "Mixed" | "Quiet" | "Unknown",
): IntelTone {
  if (value === "Active") return "good";
  if (value === "Mixed") return "info";
  return "neutral";
}

export function psychologyTone(
  state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown",
): IntelTone {
  if (state === "Euphoria" || state === "Greed") return "warn";
  if (state === "Panic" || state === "Fear") return "info";
  return "neutral";
}

export function valuationTone(
  label: "Cheap" | "Fair" | "Expensive" | "Unknown",
): IntelTone {
  if (label === "Cheap") return "good";
  if (label === "Fair") return "neutral";
  if (label === "Expensive") return "warn";
  return "neutral";
}

export function fundamentalRatingTone(
  rating: "Strong" | "Average" | "Weak" | "Unknown",
): IntelTone {
  if (rating === "Strong") return "good";
  if (rating === "Average") return "info";
  if (rating === "Weak") return "bad";
  return "neutral";
}
