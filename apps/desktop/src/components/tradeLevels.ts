import type { TradeLevelPlan, TradeLevelTrend } from "@stock/analytics";
import type { AutoShape } from "./ChartDrawings";

/**
 * Turns a `TradeLevelPlan` into the canvas shapes drawn over the price chart.
 * Canvas colours stay in the existing chart palette; the labels carry the
 * geometry and percent distance, and every label uses the pill style so the
 * drawing layer can keep them from piling up.
 */

export interface TradeLevelPalette {
  up: string;
  down: string;
  pattern: string;
  neutral: string;
  fvg: string;
  liquidity: string;
}

/**
 * Minimum band width, in bars, when a setup confirms on the latest session.
 * The bands still start at the setup end when that is older; this only stops a
 * last-bar trigger from collapsing the risk/reward rectangle into a sliver.
 */
const MIN_ZONE_BARS = 20;

function signedPercent(level: number, entry: number): string {
  if (!(entry > 0)) return "0.0%";
  const percent = ((level - entry) / entry) * 100;
  return `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

function shortBasis(basis: string): string {
  const map: Record<string, string> = {
    "3.5R projection": "3.5R",
    "5R projection": "5R",
    "7R projection": "7R",
    "1.5× measured move": "1.5× MM",
    "2× measured move": "2× MM",
    "measured move": "MM",
    "engine target": "",
    "engine secondary": "secondary",
    "nearest opposing structure": "structure",
    "nearest structural level": "structure",
  };
  return map[basis] ?? basis;
}

function targetLabel(plan: TradeLevelPlan, index: number): string {
  const target = plan.targets[index];
  if (target === undefined) return "";
  const hit =
    plan.result.state === "target-hit" &&
    plan.result.exitPrice !== null &&
    Math.abs(plan.result.exitPrice - target) / Math.max(target, 1) < 0.002;
  if (hit) {
    return `Auto Exit (Target Hit) @ ${target.toFixed(2)} (${signedPercent(target, plan.entry)})`;
  }
  const basis = shortBasis(plan.targetBases[index] ?? "");
  return `TP${index + 1} ${target.toFixed(2)} (${signedPercent(target, plan.entry)})${basis ? ` · ${basis}` : ""}`;
}

function evidenceColour(
  kind: "sweep" | "bos" | "fvg" | "order-block",
  side: "buy" | "sell",
  palette: TradeLevelPalette,
): string {
  switch (kind) {
    case "sweep":
      return palette.liquidity;
    case "bos":
      return palette.pattern;
    case "fvg":
      return palette.fvg;
    case "order-block":
      return side === "buy" ? palette.up : palette.down;
  }
}

/**
 * Shape order matters: the risk and reward bands sit underneath, the
 * demand/supply entry zone is drawn over them, then the price lines and
 * evidence arrows.
 */
export function tradeLevelShapes(
  plan: TradeLevelPlan,
  palette: TradeLevelPalette,
  totalBars: number,
): AutoShape[] {
  const bars = Math.max(1, totalBars);
  const lastIndex = bars - 1;
  const zoneStart = Math.min(plan.startIndex, Math.max(0, bars - MIN_ZONE_BARS));
  const buy = plan.side === "buy";
  const entryColour = buy ? palette.up : palette.down;
  const stopColour = palette.down;
  const targetColour = palette.up;
  const riskLow = Math.min(plan.entry, plan.stop);
  const riskHigh = Math.max(plan.entry, plan.stop);
  const target1 = plan.targets[0];
  const rewardLow =
    target1 === undefined
      ? Math.min(plan.entry, plan.stop)
      : Math.min(plan.entry, target1);
  const rewardHigh =
    target1 === undefined
      ? Math.max(plan.entry, plan.stop)
      : Math.max(plan.entry, target1);
  const stopHit =
    plan.result.state === "stopped" &&
    plan.result.exitPrice !== null &&
    Math.abs(plan.result.exitPrice - plan.stop) / Math.max(plan.stop, 1) < 0.002;

  const shapes: AutoShape[] = [
    {
      kind: "zone",
      low: riskLow,
      high: riskHigh,
      fromIndex: zoneStart,
      color: stopColour,
      alpha: 0.1,
    },
    {
      kind: "zone",
      low: rewardLow,
      high: rewardHigh,
      fromIndex: zoneStart,
      color: targetColour,
      alpha: 0.1,
    },
    {
      kind: "zone",
      low: plan.entryZone.low,
      high: plan.entryZone.high,
      fromIndex: zoneStart,
      color: buy ? palette.fvg : palette.down,
      alpha: 0.16,
      label: buy ? "Demand Zone (Buy Zone)" : "Supply Zone (Sell Zone)",
      compactLabel: buy ? "Demand (Buy)" : "Supply (Sell)",
      labelStyle: "pill",
      labelSide: "end",
    },
  ];

  shapes.push({
    kind: "line",
    fromIndex: zoneStart,
    fromPrice: plan.entry,
    toIndex: lastIndex,
    toPrice: plan.entry,
    extend: true,
    width: 2,
    color: entryColour,
    label: buy
      ? `Auto BUY Entry (Long) @ ${plan.entry.toFixed(2)}`
      : `Auto SELL Entry (Short) @ ${plan.entry.toFixed(2)}`,
    compactLabel: `${buy ? "BUY" : "SELL"} @ ${plan.entry.toFixed(2)}`,
    labelStyle: "pill",
    labelSide: "end",
  });

  shapes.push({
    kind: "line",
    fromIndex: zoneStart,
    fromPrice: plan.stop,
    toIndex: lastIndex,
    toPrice: plan.stop,
    extend: true,
    dashed: true,
    width: 1.5,
    color: stopColour,
    label: `${stopHit ? "Stop Loss Hit" : "Stop Loss"} @ ${plan.stop.toFixed(2)} (${signedPercent(plan.stop, plan.entry)})`,
    compactLabel: `${stopHit ? "Stop Hit" : "Stop Loss"} @ ${plan.stop.toFixed(2)}`,
    labelStyle: "pill",
    labelSide: "end",
  });

  // Draw the furthest target first so TP1's line and label sit on top.
  for (let index = Math.min(plan.targets.length, 3) - 1; index >= 0; index -= 1) {
    const target = plan.targets[index];
    if (target === undefined) continue;
    shapes.push({
      kind: "line",
      fromIndex: zoneStart,
      fromPrice: target,
      toIndex: lastIndex,
      toPrice: target,
      extend: true,
      dashed: true,
      width: index === 0 ? 1.5 : 1,
      color: targetColour,
      label: targetLabel(plan, index),
      labelStyle: "pill",
      labelSide: "end",
    });
  }

  for (const item of plan.evidence) {
    shapes.push({
      kind: "annotation",
      fromIndex: item.index,
      fromPrice: item.price,
      color: evidenceColour(item.kind, plan.side, palette),
      label: item.label,
      direction: item.direction,
      labelStyle: "pill",
    });
  }

  return shapes;
}

export function tradeLevelTrendLabel(trend: TradeLevelTrend): string {
  switch (trend) {
    case "confirm":
      return "EMA + RSI confirm";
    case "counter":
      return "Counter-trend";
    case "mixed":
      return "Mixed · counter-trend";
    default:
      return "Trend read unavailable";
  }
}
