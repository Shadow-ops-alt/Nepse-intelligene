/**
 * Classic floor-pivot key levels from the last stored session.
 *
 * These are geometric reference levels, not predictions: a close above a
 * resistance level is shown as a breakout, a close below a support level as a
 * breakdown. The level shown is the most significant one the price has cleared.
 */
import type { ScreenerRow } from "./portfolio";

export type KeyLevelSide = "resistance" | "support";
export type KeyLevelLabel = "R1" | "R2" | "R3" | "S1" | "S2" | "S3";

export interface FloorPivots {
  pivot: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
}

export interface KeyLevelHit {
  symbol: string;
  side: KeyLevelSide;
  price: number;
  level: number;
  label: KeyLevelLabel;
  /** Close vs the level, percent. Negative for a support breakdown. */
  diffPercent: number;
  /** Last session volume ÷ 20-session average; null during warm-up. */
  volumeSurge: number | null;
  rsi14: number | null;
  trend: ScreenerRow["trend"];
}

const finite = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function pivotLevels(
  high: number,
  low: number,
  close: number,
): FloorPivots {
  const pivot = (high + low + close) / 3;
  return {
    pivot,
    r1: 2 * pivot - low,
    r2: pivot + (high - low),
    r3: high + 2 * (pivot - low),
    s1: 2 * pivot - high,
    s2: pivot - (high - low),
    s3: low - 2 * (high - pivot),
  };
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** Pivots come from the prior session, then the latest close breaks them. */
function lastPivot(row: ScreenerRow): FloorPivots | null {
  if (
    !finite(row.prevHigh) ||
    !finite(row.prevLow) ||
    !finite(row.previousClose) ||
    !finite(row.lastClose)
  ) {
    return null;
  }
  return pivotLevels(row.prevHigh, row.prevLow, row.previousClose);
}

/** The strongest resistance the close has cleared, if any. */
export function resistanceBreakout(row: ScreenerRow): KeyLevelHit | null {
  const levels = lastPivot(row);
  if (!levels || !finite(row.lastClose)) return null;
  const price = row.lastClose;
  const all: Array<{ label: KeyLevelLabel; value: number }> = [
    { label: "R1", value: levels.r1 },
    { label: "R2", value: levels.r2 },
    { label: "R3", value: levels.r3 },
  ];
  // Pivot arithmetic can produce 9.099999999999998 for 9.10. Require a real
  // clearance, not a floating-point crumb.
  const tolerance = Math.max(1e-9, Math.abs(price) * 1e-9);
  const candidates = all.filter((item) => item.value < price - tolerance);

  const best = candidates.sort((a, b) => b.value - a.value)[0];
  if (!best || best.value <= 0) return null;
  return {
    symbol: row.symbol,
    side: "resistance",
    price,
    level: round2(best.value),
    label: best.label,
    diffPercent: round2(((price - best.value) / best.value) * 100),
    volumeSurge: row.volumeRatio,
    rsi14: row.rsi14,
    trend: row.trend,
  };
}

/** The strongest support the close has broken below, if any. */
export function supportBreakdown(row: ScreenerRow): KeyLevelHit | null {
  const levels = lastPivot(row);
  if (!levels || !finite(row.lastClose)) return null;
  const price = row.lastClose;
  const all: Array<{ label: KeyLevelLabel; value: number }> = [
    { label: "S1", value: levels.s1 },
    { label: "S2", value: levels.s2 },
    { label: "S3", value: levels.s3 },
  ];
  const tolerance = Math.max(1e-9, Math.abs(price) * 1e-9);
  const candidates = all.filter((item) => item.value > price + tolerance);

  // The lowest support still above the close is the deepest level broken.
  const best = candidates.sort((a, b) => a.value - b.value)[0];
  if (!best || best.value <= 0) return null;
  return {
    symbol: row.symbol,
    side: "support",
    price,
    level: round2(best.value),
    label: best.label,
    diffPercent: round2(((price - best.value) / best.value) * 100),
    volumeSurge: row.volumeRatio,
    rsi14: row.rsi14,
    trend: row.trend,
  };
}

/** R3/S3 are the widest levels, so they sort ahead of R1/S1. */
const levelRank = (label: KeyLevelLabel): number => Number(label[1]);

/**
 * Split the universe into resistance breakouts and support breakdowns.
 * Stronger levels come first, then higher volume surge.
 */
export function keyLevelBreakouts(rows: readonly ScreenerRow[]): {
  resistance: KeyLevelHit[];
  support: KeyLevelHit[];
} {
  const resistance: KeyLevelHit[] = [];
  const support: KeyLevelHit[] = [];
  for (const row of rows) {
    const up = resistanceBreakout(row);
    if (up) resistance.push(up);
    const down = supportBreakdown(row);
    if (down) support.push(down);
  }
  const sorter = (a: KeyLevelHit, b: KeyLevelHit) =>
    levelRank(b.label) - levelRank(a.label) ||
    (b.volumeSurge ?? 0) - (a.volumeSurge ?? 0) ||
    b.diffPercent - a.diffPercent;
  resistance.sort(sorter);
  support.sort(sorter);
  return { resistance, support };
}
