import type {
  ChartPatternBias,
  ChartPatternCategory,
  ChartPatternStatus,
  PatternLibraryCategory,
} from "@stock/analytics";
import type { BadgeTone } from "../components/ui";

export function biasTone(bias: ChartPatternBias): BadgeTone {
  if (bias === "bullish") return "good";
  if (bias === "bearish") return "bad";
  return "neutral";
}

export function statusTone(status: ChartPatternStatus): BadgeTone {
  if (status === "confirmed") return "good";
  if (status === "forming") return "warn";
  return "bad";
}

export function categoryLabel(
  category: ChartPatternCategory | PatternLibraryCategory,
): string {
  switch (category) {
    case "reversal":
      return "Reversal";
    case "bilateral":
    case "neutral":
      return "Bilateral";
    case "continuation":
      return "Continuation";
    case "gap":
      return "Gap";
  }
}

export function formatSignedPercent(value: number, digits = 1): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}%`;
}
