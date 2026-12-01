import type { PriceBar } from "./quant";
import { swingPoints } from "./technicals";

/**
 * Market structure labels and smarter automatic trendlines.
 *
 * The older `autoTrendlines` joined the last two swings and often produced a
 * line that ignored the rest of the chart. This module scores candidate lines
 * built from every swing pair in the lookback, so a line with three or four
 * real touches beats a line with two recent but unrelated pivots. All output
 * is derived from past candles and is not a forecast.
 */

export type SwingLabel = "HH" | "HL" | "LH" | "LL";

export interface LabeledSwing {
  index: number;
  price: number;
  type: "high" | "low";
  label: SwingLabel;
}

/**
 * Labels consecutive swing highs as HH/LH and swing lows as HL/LL. The first
 * high/low has no predecessor and is labelled HH/HL by convention.
 */
export function labeledSwings(
  candles: readonly PriceBar[],
  left = 3,
  right = 3,
): LabeledSwing[] {
  const swings = swingPoints(candles, left, right);
  let lastHigh: number | null = null;
  let lastLow: number | null = null;
  return swings.map((swing) => {
    if (swing.type === "high") {
      const label: SwingLabel =
        lastHigh === null || swing.price > lastHigh ? "HH" : "LH";
      lastHigh = swing.price;
      return { ...swing, label };
    }
    const label: SwingLabel =
      lastLow === null || swing.price > lastLow ? "HL" : "LL";
    lastLow = swing.price;
    return { ...swing, label };
  });
}

export interface SmartTrendlinePoint {
  index: number;
  price: number;
}

export interface SmartTrendline {
  kind: "support" | "resistance";
  from: SmartTrendlinePoint;
  to: SmartTrendlinePoint;
  slopePerBar: number;
  touches: number;
  touchIndexes: number[];
  score: number;
  broken: boolean;
  /** Session of the first close that broke the line, if any. */
  breakIndex: number | null;
  /** Line price projected to the last stored session. */
  currentPrice: number;
  /** Last close minus the projected line, in percent of the last close. */
  distancePercent: number;
  /** True when the last close is within 2% of the line. */
  nearPrice: boolean;
}

export interface SmartTrendlineOptions {
  left?: number;
  right?: number;
  lookback?: number;
  /** Touch tolerance as a fraction of price. Default 0.008 (0.8%). */
  tolerancePct?: number;
  /** Maximum lines returned per side. Default 3. */
  perSide?: number;
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

/**
 * Finds the strongest support and resistance lines in the trailing lookback.
 *
 * Candidate lines are drawn through every pair of same-side swing pivots at
 * least four sessions apart. A candidate is scored by the number of same-side
 * pivots that touch it, how recent and wide the line is, how close it sits to
 * the last close, and how cleanly it has held. A line broken by a close is
 * returned with `broken: true` so a retest can still be traded; duplicates
 * within 0.8% are collapsed to the best-scoring line.
 */
export function smartTrendlines(
  candles: readonly PriceBar[],
  options: SmartTrendlineOptions = {},
): SmartTrendline[] {
  const sorted = ascending(candles);
  if (sorted.length < 20) return [];
  const left = options.left ?? 3;
  const right = options.right ?? 3;
  const lookback = options.lookback ?? 240;
  const tolerance = options.tolerancePct ?? 0.008;
  const perSide = options.perSide ?? 3;
  const start = Math.max(0, sorted.length - lookback);
  const lastIndex = sorted.length - 1;
  const lastClose = sorted[lastIndex]!.close;
  const swings = swingPoints(sorted, left, right).filter(
    (swing) => swing.index >= start,
  );
  const build = (kind: SmartTrendline["kind"]): SmartTrendline[] => {
    const points = swings.filter((swing) =>
      kind === "support" ? swing.type === "low" : swing.type === "high",
    );
    const candidates: SmartTrendline[] = [];
    for (let aIndex = 0; aIndex < points.length - 1; aIndex += 1) {
      const a = points[aIndex]!;
      for (let bIndex = aIndex + 1; bIndex < points.length; bIndex += 1) {
        const b = points[bIndex]!;
        if (b.index - a.index < 4) continue;
        const slope = (b.price - a.price) / (b.index - a.index);
        if (!Number.isFinite(slope)) continue;
        // A line steeper than 0.5% of price per session is noise, not structure.
        if (Math.abs(slope) / lastClose > 0.005) continue;
        const lineAt = (index: number) => a.price + slope * (index - a.index);
        let touches = 0;
        const touchIndexes: number[] = [];
        for (const point of points) {
          const y = lineAt(point.index);
          if (y > 0 && Math.abs(point.price - y) / y <= tolerance) {
            touches += 1;
            touchIndexes.push(point.index);
          }
        }
        if (touches < 2) continue;
        let breakIndex: number | null = null;
        for (let index = b.index + 1; index <= lastIndex; index += 1) {
          const close = sorted[index]!.close;
          const y = lineAt(index);
          const beyond =
            kind === "support" ? close < y * (1 - tolerance * 0.25) : close > y * (1 + tolerance * 0.25);
          if (beyond) {
            breakIndex = index;
            break;
          }
        }
        const currentPrice = lineAt(lastIndex);
        if (!(currentPrice > 0)) continue;
        const distancePercent = ((lastClose - currentPrice) / lastClose) * 100;
        const proximity = Math.max(0, 8 - Math.abs(distancePercent) * 2);
        const recency = ((b.index - start) / Math.max(1, lastIndex - start)) * 5;
        const span = Math.min(10, (b.index - a.index) / 12);
        const score =
          touches * 12 + span + recency + proximity - (breakIndex !== null ? 18 : 0);
        candidates.push({
          kind,
          from: { index: a.index, price: a.price },
          to: { index: b.index, price: b.price },
          slopePerBar: slope,
          touches,
          touchIndexes,
          score,
          broken: breakIndex !== null,
          breakIndex,
          currentPrice,
          distancePercent,
          nearPrice: Math.abs(distancePercent) <= 2,
        });
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    const kept: SmartTrendline[] = [];
    for (const candidate of candidates) {
      const duplicate = kept.some(
        (line) =>
          line.kind === candidate.kind &&
          Math.abs(line.currentPrice - candidate.currentPrice) / lastClose <=
            tolerance &&
          Math.abs(line.slopePerBar - candidate.slopePerBar) <=
            Math.abs(candidate.slopePerBar) * 0.25 + lastClose * 0.00005,
      );
      if (!duplicate) kept.push(candidate);
      if (kept.length >= perSide) break;
    }
    return kept;
  };

  return [...build("support"), ...build("resistance")].sort(
    (a, b) => b.score - a.score,
  );
}

/** Convenience for the latest HH/HL/LH/LL sequence. */
export function latestStructureLabel(
  candles: readonly PriceBar[],
  left = 3,
  right = 3,
): LabeledSwing | null {
  return labeledSwings(candles, left, right).at(-1) ?? null;
}
