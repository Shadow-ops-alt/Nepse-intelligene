import type { PriceBar } from "./quant";
import { swingPoints, type SwingPoint } from "./technicals";

/**
 * Classical chart-pattern recognition from stored end-of-day candles.
 *
 * Patterns are built from confirmed fractal pivots, so a pattern is never
 * reported until its right-hand pivots exist. Geometry is measured against the
 * candle's own high/low; a pattern that does not fit within tolerance is not
 * reported. Every hit is a description of past prices — it is not a forecast,
 * a recommendation or a guarantee. "Target" is the textbook measured move, not
 * a prediction of what price will reach.
 */

export type ChartPatternType =
  | "double-top"
  | "double-bottom"
  | "triple-top"
  | "triple-bottom"
  | "head-and-shoulders"
  | "inverse-head-and-shoulders"
  | "ascending-triangle"
  | "descending-triangle"
  | "symmetrical-triangle"
  | "rising-wedge"
  | "falling-wedge"
  | "broadening-triangle"
  | "bull-flag"
  | "bear-flag"
  | "bull-pennant"
  | "bear-pennant"
  | "cup-and-handle"
  | "inverted-cup-and-handle"
  | "rounding-top"
  | "rounding-bottom";

export type ChartPatternCategory = "reversal" | "continuation" | "neutral";
export type ChartPatternBias = "bullish" | "bearish" | "neutral";
export type ChartPatternStatus = "forming" | "confirmed" | "failed";

export interface ChartPatternPoint {
  index: number;
  price: number;
  kind: "high" | "low";
}

export interface ChartPatternHit {
  type: ChartPatternType;
  name: string;
  category: ChartPatternCategory;
  bias: ChartPatternBias;
  status: ChartPatternStatus;
  startIndex: number;
  endIndex: number;
  /** Horizontal (or fitted) breakout level, when the pattern has one. */
  neckline?: number;
  /** Textbook measured-move objective; never a guarantee. */
  target?: number;
  /** 0–1 geometric fit: touch count, symmetry and slope quality. */
  confidence: number;
  points: ChartPatternPoint[];
  description: string;
}

export interface ChartPatternOptions {
  left?: number;
  right?: number;
  /** Price tolerance for "equal" highs/lows, as a fraction (0.025 = 2.5%). */
  tolerancePct?: number;
  /** Sessions scanned back from the last candle. */
  lookback?: number;
  includeForming?: boolean;
}

const NAMES: Record<ChartPatternType, string> = {
  "double-top": "Double top (M)",
  "double-bottom": "Double bottom (W)",
  "triple-top": "Triple top",
  "triple-bottom": "Triple bottom",
  "head-and-shoulders": "Head and shoulders",
  "inverse-head-and-shoulders": "Inverse head and shoulders",
  "ascending-triangle": "Ascending triangle",
  "descending-triangle": "Descending triangle",
  "symmetrical-triangle": "Symmetrical triangle",
  "rising-wedge": "Rising wedge",
  "falling-wedge": "Falling wedge",
  "broadening-triangle": "Broadening triangle",
  "bull-flag": "Bull flag",
  "bear-flag": "Bear flag",
  "bull-pennant": "Bull pennant",
  "bear-pennant": "Bear pennant",
  "cup-and-handle": "Cup and handle",
  "inverted-cup-and-handle": "Inverted cup and handle",
  "rounding-top": "Rounding top",
  "rounding-bottom": "Rounding bottom",
};

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function relativeDiff(a: number, b: number): number {
  const scale = Math.max(Math.abs(a), Math.abs(b), 1e-9);
  return Math.abs(a - b) / scale;
}

function highestHigh(candles: readonly PriceBar[], from: number, to: number): number {
  let best = -Infinity;
  for (let index = Math.max(0, from); index <= Math.min(candles.length - 1, to); index += 1) {
    if (candles[index]!.high > best) best = candles[index]!.high;
  }
  return best;
}

function lowestLow(candles: readonly PriceBar[], from: number, to: number): number {
  let best = Infinity;
  for (let index = Math.max(0, from); index <= Math.min(candles.length - 1, to); index += 1) {
    if (candles[index]!.low < best) best = candles[index]!.low;
  }
  return best;
}

function meanPrice(candles: readonly PriceBar[], from: number, to: number): number {
  let sum = 0;
  let count = 0;
  for (let index = Math.max(0, from); index <= Math.min(candles.length - 1, to); index += 1) {
    sum += candles[index]!.close;
    count += 1;
  }
  return count > 0 ? sum / count : 0;
}

/**
 * Whether price closed through `level` after `endIndex` and never invalidated
 * the break. `invalidation` is the price beyond which the pattern is void
 * (above the peak for a top, below the low for a bottom).
 */
function patternStatus(
  candles: readonly PriceBar[],
  endIndex: number,
  level: number,
  direction: "above" | "below",
  invalidation: number,
): { status: ChartPatternStatus; breakIndex: number | null } {
  let breakIndex: number | null = null;
  for (let index = endIndex + 1; index < candles.length; index += 1) {
    const close = candles[index]!.close;
    if (direction === "below" ? close < level : close > level) {
      breakIndex = index;
      break;
    }
  }
  if (breakIndex === null) return { status: "forming", breakIndex: null };
  for (let index = breakIndex + 1; index < candles.length; index += 1) {
    const close = candles[index]!.close;
    if (direction === "below" ? close > invalidation : close < invalidation) {
      return { status: "failed", breakIndex };
    }
  }
  return { status: "confirmed", breakIndex };
}

interface LineFit {
  slope: number;
  intercept: number;
  r2: number;
}

/** Least-squares fit of price against bar index, with R² for fit quality. */
function fitLine(points: Array<{ index: number; price: number }>): LineFit | null {
  const n = points.length;
  if (n < 2) return null;
  let sumX = 0;
  let sumY = 0;
  for (const point of points) {
    sumX += point.index;
    sumY += point.price;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let covariance = 0;
  let variance = 0;
  let totalY = 0;
  for (const point of points) {
    const dx = point.index - meanX;
    const dy = point.price - meanY;
    covariance += dx * dy;
    variance += dx * dx;
    totalY += dy * dy;
  }
  if (variance === 0) return null;
  const slope = covariance / variance;
  const intercept = meanY - slope * meanX;
  let residual = 0;
  for (const point of points) {
    const predicted = slope * point.index + intercept;
    residual += (point.price - predicted) ** 2;
  }
  const r2 = totalY === 0 ? 1 : Math.max(0, 1 - residual / totalY);
  return { slope, intercept, r2 };
}

function toPoint(swing: SwingPoint): ChartPatternPoint {
  return { index: swing.index, price: swing.price, kind: swing.type };
}

/**
 * Detects classical chart patterns over the trailing `lookback` sessions.
 * Results are sorted by the index where the pattern's last pivot formed, and
 * duplicate types ending on the same session keep the highest-confidence hit.
 */
export function detectChartPatterns(
  candles: readonly PriceBar[],
  options: ChartPatternOptions = {},
): ChartPatternHit[] {
  const sorted = ascending(candles);
  if (sorted.length < 20) return [];
  const left = options.left ?? 3;
  const right = options.right ?? 3;
  const tolerance = options.tolerancePct ?? 0.025;
  const lookback = options.lookback ?? 180;
  const includeForming = options.includeForming ?? true;
  const from = Math.max(0, sorted.length - lookback);
  const swings = swingPoints(sorted, left, right);
  const highs = swings.filter((swing) => swing.type === "high" && swing.index >= from);
  const lows = swings.filter((swing) => swing.type === "low" && swing.index >= from);
  const out: ChartPatternHit[] = [];

  detectDoubleTops(sorted, highs, lows, tolerance, out);
  detectTripleTops(sorted, highs, lows, tolerance, out);
  detectHeadAndShoulders(sorted, highs, lows, tolerance, out);
  detectTrianglesAndWedges(sorted, highs, lows, tolerance, out);
  detectFlags(sorted, out);
  detectCupAndHandle(sorted, tolerance, out);
  detectRounding(sorted, tolerance, out);

  const filtered = includeForming ? out : out.filter((hit) => hit.status !== "forming");
  const best = new Map<string, ChartPatternHit>();
  for (const hit of filtered) {
    const key = `${hit.type}:${hit.endIndex}`;
    const current = best.get(key);
    if (!current || hit.confidence > current.confidence) best.set(key, hit);
  }
  return [...best.values()].sort(
    (a, b) => a.endIndex - b.endIndex || a.type.localeCompare(b.type),
  );
}

function detectDoubleTops(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  for (let index = 1; index < highs.length; index += 1) {
    const first = highs[index - 1]!;
    const second = highs[index]!;
    const gap = second.index - first.index;
    if (gap < 5 || gap > 70) continue;
    if (relativeDiff(first.price, second.price) > tolerance) continue;
    const troughs = lows.filter((low) => low.index > first.index && low.index < second.index);
    if (troughs.length === 0) continue;
    let trough = troughs[0]!;
    for (const low of troughs) if (low.price < trough.price) trough = low;
    const peak = Math.max(first.price, second.price);
    const depth = (peak - trough.price) / peak;
    if (depth < 0.02 || depth > 0.6) continue;
    const neckline = trough.price;
    const target = neckline - (peak - neckline);
    const { status } = patternStatus(candles, second.index, neckline, "below", peak);
    out.push({
      type: "double-top",
      name: NAMES["double-top"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: first.index,
      endIndex: second.index,
      neckline,
      target,
      confidence: clamp01(0.55 + (1 - relativeDiff(first.price, second.price) / tolerance) * 0.25 + Math.min(0.2, depth)),
      points: [toPoint(first), toPoint(trough), toPoint(second)],
      description: `Two swing highs near ${fmt(peak)} with a trough at ${fmt(neckline)}; a close below the trough confirms the top.`,
    });
  }

  for (let index = 1; index < lows.length; index += 1) {
    const first = lows[index - 1]!;
    const second = lows[index]!;
    const gap = second.index - first.index;
    if (gap < 5 || gap > 70) continue;
    if (relativeDiff(first.price, second.price) > tolerance) continue;
    const peaks = highs.filter((high) => high.index > first.index && high.index < second.index);
    if (peaks.length === 0) continue;
    let peak = peaks[0]!;
    for (const high of peaks) if (high.price > peak.price) peak = high;
    const bottom = Math.min(first.price, second.price);
    const depth = (peak.price - bottom) / Math.max(peak.price, 1e-9);
    if (depth < 0.02 || depth > 0.6) continue;
    const neckline = peak.price;
    const target = neckline + (neckline - bottom);
    const { status } = patternStatus(candles, second.index, neckline, "above", bottom);
    out.push({
      type: "double-bottom",
      name: NAMES["double-bottom"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: first.index,
      endIndex: second.index,
      neckline,
      target,
      confidence: clamp01(0.55 + (1 - relativeDiff(first.price, second.price) / tolerance) * 0.25 + Math.min(0.2, depth)),
      points: [toPoint(first), toPoint(peak), toPoint(second)],
      description: `Two swing lows near ${fmt(bottom)} with a peak at ${fmt(neckline)}; a close above the peak confirms the bottom.`,
    });
  }
}

function detectTripleTops(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  for (let index = 2; index < highs.length; index += 1) {
    const a = highs[index - 2]!;
    const b = highs[index - 1]!;
    const c = highs[index]!;
    if (b.index - a.index < 4 || c.index - b.index < 4) continue;
    if (c.index - a.index > 120) continue;
    if (
      relativeDiff(a.price, b.price) > tolerance ||
      relativeDiff(b.price, c.price) > tolerance
    ) {
      continue;
    }
    const troughs = lows.filter(
      (low) =>
        (low.index > a.index && low.index < b.index) ||
        (low.index > b.index && low.index < c.index),
    );
    if (troughs.length < 2) continue;
    const neckline = troughs.reduce((sum, low) => sum + low.price, 0) / troughs.length;
    const peak = Math.max(a.price, b.price, c.price);
    if ((peak - neckline) / peak < 0.02) continue;
    const target = neckline - (peak - neckline);
    const { status } = patternStatus(candles, c.index, neckline, "below", peak);
    out.push({
      type: "triple-top",
      name: NAMES["triple-top"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: a.index,
      endIndex: c.index,
      neckline,
      target,
      confidence: clamp01(0.6 + 0.3 * (1 - relativeDiff(a.price, c.price) / tolerance)),
      points: [toPoint(a), ...troughs.slice(0, 2).map(toPoint), toPoint(b), toPoint(c)],
      description: `Three swing highs near ${fmt(peak)} rejecting the same area; a close below ${fmt(neckline)} confirms.`,
    });
  }

  for (let index = 2; index < lows.length; index += 1) {
    const a = lows[index - 2]!;
    const b = lows[index - 1]!;
    const c = lows[index]!;
    if (b.index - a.index < 4 || c.index - b.index < 4) continue;
    if (c.index - a.index > 120) continue;
    if (
      relativeDiff(a.price, b.price) > tolerance ||
      relativeDiff(b.price, c.price) > tolerance
    ) {
      continue;
    }
    const peaks = highs.filter(
      (high) =>
        (high.index > a.index && high.index < b.index) ||
        (high.index > b.index && high.index < c.index),
    );
    if (peaks.length < 2) continue;
    const neckline = peaks.reduce((sum, high) => sum + high.price, 0) / peaks.length;
    const bottom = Math.min(a.price, b.price, c.price);
    if ((neckline - bottom) / neckline < 0.02) continue;
    const target = neckline + (neckline - bottom);
    const { status } = patternStatus(candles, c.index, neckline, "above", bottom);
    out.push({
      type: "triple-bottom",
      name: NAMES["triple-bottom"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: a.index,
      endIndex: c.index,
      neckline,
      target,
      confidence: clamp01(0.6 + 0.3 * (1 - relativeDiff(a.price, c.price) / tolerance)),
      points: [toPoint(a), ...peaks.slice(0, 2).map(toPoint), toPoint(b), toPoint(c)],
      description: `Three swing lows near ${fmt(bottom)} defended; a close above ${fmt(neckline)} confirms.`,
    });
  }
}

function detectHeadAndShoulders(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  for (let index = 2; index < highs.length; index += 1) {
    const left = highs[index - 2]!;
    const head = highs[index - 1]!;
    const rightHigh = highs[index]!;
    if (head.index - left.index < 5 || rightHigh.index - head.index < 5) continue;
    if (rightHigh.index - left.index > 160) continue;
    if (head.price <= left.price || head.price <= rightHigh.price) continue;
    if (relativeDiff(left.price, rightHigh.price) > tolerance * 1.6) continue;
    const headroom = (head.price - Math.max(left.price, rightHigh.price)) / head.price;
    if (headroom < 0.02) continue;
    const betweenLeft = lows.filter(
      (low) => low.index > left.index && low.index < head.index,
    );
    const betweenRight = lows.filter(
      (low) => low.index > head.index && low.index < rightHigh.index,
    );
    if (betweenLeft.length === 0 || betweenRight.length === 0) continue;
    const leftTrough = betweenLeft.reduce((min, low) => (low.price < min.price ? low : min));
    const rightTrough = betweenRight.reduce((min, low) => (low.price < min.price ? low : min));
    if (relativeDiff(leftTrough.price, rightTrough.price) > tolerance * 1.5) continue;
    const neckline = (leftTrough.price + rightTrough.price) / 2;
    if (neckline >= head.price) continue;
    const target = neckline - (head.price - neckline);
    const { status } = patternStatus(candles, rightHigh.index, neckline, "below", head.price);
    out.push({
      type: "head-and-shoulders",
      name: NAMES["head-and-shoulders"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: left.index,
      endIndex: rightHigh.index,
      neckline,
      target,
      confidence: clamp01(0.6 + Math.min(0.25, headroom) + 0.15 * (1 - relativeDiff(left.price, rightHigh.price) / (tolerance * 1.6))),
      points: [toPoint(left), toPoint(leftTrough), toPoint(head), toPoint(rightTrough), toPoint(rightHigh)],
      description: `Left shoulder ${fmt(left.price)}, head ${fmt(head.price)}, right shoulder ${fmt(rightHigh.price)}; neckline ${fmt(neckline)}.`,
    });
  }

  for (let index = 2; index < lows.length; index += 1) {
    const left = lows[index - 2]!;
    const head = lows[index - 1]!;
    const rightLow = lows[index]!;
    if (head.index - left.index < 5 || rightLow.index - head.index < 5) continue;
    if (rightLow.index - left.index > 160) continue;
    if (head.price >= left.price || head.price >= rightLow.price) continue;
    if (relativeDiff(left.price, rightLow.price) > tolerance * 1.6) continue;
    const headroom = (Math.min(left.price, rightLow.price) - head.price) / head.price;
    if (headroom < 0.02) continue;
    const betweenLeft = highs.filter(
      (high) => high.index > left.index && high.index < head.index,
    );
    const betweenRight = highs.filter(
      (high) => high.index > head.index && high.index < rightLow.index,
    );
    if (betweenLeft.length === 0 || betweenRight.length === 0) continue;
    const leftPeak = betweenLeft.reduce((max, high) => (high.price > max.price ? high : max));
    const rightPeak = betweenRight.reduce((max, high) => (high.price > max.price ? high : max));
    if (relativeDiff(leftPeak.price, rightPeak.price) > tolerance * 1.5) continue;
    const neckline = (leftPeak.price + rightPeak.price) / 2;
    if (neckline <= head.price) continue;
    const target = neckline + (neckline - head.price);
    const { status } = patternStatus(candles, rightLow.index, neckline, "above", head.price);
    out.push({
      type: "inverse-head-and-shoulders",
      name: NAMES["inverse-head-and-shoulders"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: left.index,
      endIndex: rightLow.index,
      neckline,
      target,
      confidence: clamp01(0.6 + Math.min(0.25, headroom) + 0.15 * (1 - relativeDiff(left.price, rightLow.price) / (tolerance * 1.6))),
      points: [toPoint(left), toPoint(leftPeak), toPoint(head), toPoint(rightPeak), toPoint(rightLow)],
      description: `Inverse shoulders around ${fmt((left.price + rightLow.price) / 2)} with a lower head at ${fmt(head.price)}; neckline ${fmt(neckline)}.`,
    });
  }
}

function detectTrianglesAndWedges(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  // A pattern needs at least three touches on each side and a bounded window.
  const window = Math.min(160, candles.length);
  const from = Math.max(0, candles.length - window);
  const recentHighs = highs.filter((swing) => swing.index >= from).slice(-6);
  const recentLows = lows.filter((swing) => swing.index >= from).slice(-6);
  if (recentHighs.length < 3 || recentLows.length < 3) return;
  const highFit = fitLine(recentHighs.map((swing) => ({ index: swing.index, price: swing.price })));
  const lowFit = fitLine(recentLows.map((swing) => ({ index: swing.index, price: swing.price })));
  if (!highFit || !lowFit) return;

  const price = meanPrice(candles, from, candles.length - 1);
  if (!(price > 0)) return;
  // Normalised slope as a fraction of price per session.
  const highSlope = highFit.slope / price;
  const lowSlope = lowFit.slope / price;
  const flat = Math.max(0.00025, tolerance / 400);
  const highFlat = Math.abs(highSlope) <= flat;
  const lowFlat = Math.abs(lowSlope) <= flat;
  const startIndex = Math.min(recentHighs[0]!.index, recentLows[0]!.index);
  const endIndex = Math.max(recentHighs.at(-1)!.index, recentLows.at(-1)!.index);
  const at = (fit: LineFit, index: number) => fit.intercept + fit.slope * index;
  const tolerancePrice = price * tolerance;
  const height = Math.max(
    at(highFit, startIndex) - at(lowFit, startIndex),
    at(highFit, endIndex) - at(lowFit, endIndex),
  );
  if (!(height > tolerancePrice)) return;
  const fitQuality = clamp01((highFit.r2 + lowFit.r2) / 2);
  const touches = clamp01((recentHighs.length + recentLows.length) / 12);

  const classify = (): {
    type: ChartPatternType;
    bias: ChartPatternBias;
    category: ChartPatternCategory;
    breakDirection: "above" | "below";
    description: string;
  } | null => {
    if (highFlat && lowSlope > flat) {
      return {
        type: "ascending-triangle",
        bias: "bullish",
        category: "continuation",
        breakDirection: "above",
        description: `Flat resistance near ${fmt(at(highFit, endIndex))} with rising support.`,
      };
    }
    if (lowFlat && highSlope < -flat) {
      return {
        type: "descending-triangle",
        bias: "bearish",
        category: "continuation",
        breakDirection: "below",
        description: `Flat support near ${fmt(at(lowFit, endIndex))} with falling resistance.`,
      };
    }
    if (highSlope < -flat && lowSlope > flat) {
      return {
        type: "symmetrical-triangle",
        bias: "neutral",
        category: "neutral",
        breakDirection: "above",
        description: "Falling highs and rising lows converging to an apex.",
      };
    }
    if (highSlope > flat && lowSlope > flat && lowSlope > highSlope) {
      return {
        type: "rising-wedge",
        bias: "bearish",
        category: "reversal",
        breakDirection: "below",
        description: "Both boundaries rise, but support rises faster than resistance.",
      };
    }
    if (highSlope < -flat && lowSlope < -flat && highSlope < lowSlope) {
      return {
        type: "falling-wedge",
        bias: "bullish",
        category: "reversal",
        breakDirection: "above",
        description: "Both boundaries fall, but resistance falls faster than support.",
      };
    }
    if (highSlope > flat && lowSlope < -flat) {
      return {
        type: "broadening-triangle",
        bias: "neutral",
        category: "neutral",
        breakDirection: "above",
        description: "Highs rise while lows fall, so the range is expanding.",
      };
    }
    return null;
  };

  const shape = classify();
  if (!shape) return;
  const neckline =
    shape.breakDirection === "above" ? at(highFit, endIndex) : at(lowFit, endIndex);
  const target =
    shape.breakDirection === "above" ? neckline + height : neckline - height;
  const invalidation =
    shape.breakDirection === "above" ? at(lowFit, endIndex) : at(highFit, endIndex);
  const { status } = patternStatus(candles, endIndex, neckline, shape.breakDirection, invalidation);
  out.push({
    type: shape.type,
    name: NAMES[shape.type],
    category: shape.category,
    bias: shape.bias,
    status,
    startIndex,
    endIndex,
    neckline,
    target,
    confidence: clamp01(0.45 + fitQuality * 0.35 + touches * 0.2),
    points: [
      ...recentHighs.map(toPoint),
      ...recentLows.map(toPoint),
    ],
    description: shape.description,
  });
}

function detectFlags(
  candles: readonly PriceBar[],
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  if (n < 25) return;
  const best = { bull: null as ChartPatternHit | null, bear: null as ChartPatternHit | null };
  for (let handle = 4; handle <= 15; handle += 1) {
    const handleStart = n - handle;
    if (handleStart < 20) continue;
    const consolidation = candles.slice(handleStart);
    const consHigh = Math.max(...consolidation.map((candle) => candle.high));
    const consLow = Math.min(...consolidation.map((candle) => candle.low));
    const consRange = consHigh - consLow;
    if (!(consRange > 0)) continue;
    const firstClose = consolidation[0]!.close;
    const lastClose = consolidation.at(-1)!.close;
    const drift = (lastClose - firstClose) / firstClose;
    for (let pole = 5; pole <= 20; pole += 1) {
      const poleStart = handleStart - pole;
      if (poleStart < 0) continue;
      const poleWindow = candles.slice(poleStart, handleStart);
      const poleLow = Math.min(...poleWindow.map((candle) => candle.low));
      const poleHigh = Math.max(...poleWindow.map((candle) => candle.high));
      const poleRange = poleHigh - poleLow;
      if (!(poleRange > 0)) continue;
      const tightness = consRange / poleRange;
      if (tightness > 0.5) continue;
      // Bull flag: sharp rally, then sideways/slightly down.
      const poleUp = (poleHigh - poleLow) / poleLow;
      if (poleUp >= 0.06 && drift <= 0.03 && drift >= -0.08) {
        const { status } = patternStatus(candles, handleStart - 1, consHigh, "above", consLow);
        const hit: ChartPatternHit = {
          type: "bull-flag",
          name: NAMES["bull-flag"],
          category: "continuation",
          bias: "bullish",
          status,
          startIndex: poleStart,
          endIndex: handleStart - 1,
          neckline: consHigh,
          target: consHigh + poleRange,
          confidence: clamp01(0.5 + (1 - tightness) * 0.3 + Math.min(0.2, poleUp)),
          points: [
            { index: poleStart, price: poleLow, kind: "low" },
            { index: handleStart - 1, price: poleHigh, kind: "high" },
            { index: handleStart, price: consLow, kind: "low" },
            { index: n - 1, price: consHigh, kind: "high" },
          ],
          description: `A ${(poleUp * 100).toFixed(1)}% pole followed by a ${(tightness * 100).toFixed(0)}% retracement channel.`,
        };
        if (!best.bull || hit.confidence > best.bull.confidence) best.bull = hit;
      }
      // Bear flag: sharp drop, then sideways/slightly up.
      const poleDown = (poleHigh - poleLow) / poleHigh;
      if (poleDown >= 0.06 && drift >= -0.03 && drift <= 0.08) {
        const { status } = patternStatus(candles, handleStart - 1, consLow, "below", consHigh);
        const hit: ChartPatternHit = {
          type: "bear-flag",
          name: NAMES["bear-flag"],
          category: "continuation",
          bias: "bearish",
          status,
          startIndex: poleStart,
          endIndex: handleStart - 1,
          neckline: consLow,
          target: consLow - poleRange,
          confidence: clamp01(0.5 + (1 - tightness) * 0.3 + Math.min(0.2, poleDown)),
          points: [
            { index: poleStart, price: poleHigh, kind: "high" },
            { index: handleStart - 1, price: poleLow, kind: "low" },
            { index: handleStart, price: consHigh, kind: "high" },
            { index: n - 1, price: consLow, kind: "low" },
          ],
          description: `A ${(poleDown * 100).toFixed(1)}% drop followed by a ${(tightness * 100).toFixed(0)}% retracement channel.`,
        };
        if (!best.bear || hit.confidence > best.bear.confidence) best.bear = hit;
      }
    }
  }
  // A pennant is a short flag whose handle itself converges: the second half of
  // the handle is materially tighter than the first. A mere tight channel stays
  // a flag.
  for (const [key, hit] of Object.entries(best) as Array<["bull" | "bear", ChartPatternHit | null]>) {
    if (!hit) continue;
    const handle = candles.slice(hit.endIndex + 1);
    const half = Math.floor(handle.length / 2);
    const firstHalf =
      half > 0
        ? Math.max(...handle.slice(0, half).map((candle) => candle.high)) -
          Math.min(...handle.slice(0, half).map((candle) => candle.low))
        : 0;
    const secondHalf =
      half > 0
        ? Math.max(...handle.slice(half).map((candle) => candle.high)) -
          Math.min(...handle.slice(half).map((candle) => candle.low))
        : 0;
    const poleRange = Math.abs((hit.target ?? 0) - (hit.neckline ?? 0));
    const converging =
      handle.length <= 10 &&
      firstHalf > 0 &&
      secondHalf > 0 &&
      secondHalf / firstHalf < 0.6 &&
      poleRange > 0 &&
      (secondHalf / poleRange) < 0.2;
    if (converging) {
      const pennant: ChartPatternType = key === "bull" ? "bull-pennant" : "bear-pennant";
      out.push({ ...hit, type: pennant, name: NAMES[pennant] });
    } else {
      out.push(hit);
    }
  }
}

function detectCupAndHandle(
  candles: readonly PriceBar[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  if (n < 50) return;
  const lookback = Math.min(180, n);
  const from = n - lookback;
  const third = Math.floor(lookback / 3);
  const leftFrom = from;
  const leftTo = from + third;
  const midFrom = leftTo;
  const midTo = from + 2 * third;
  const rightFrom = midTo;
  const rightTo = n - 1;
  const leftRim = highestHigh(candles, leftFrom, leftTo);
  const rightRim = highestHigh(candles, rightFrom, rightTo);
  const bottom = lowestLow(candles, midFrom, midTo);
  if (!(leftRim > 0 && rightRim > 0)) return;
  if (relativeDiff(leftRim, rightRim) > tolerance * 2) return;
  const rim = (leftRim + rightRim) / 2;
  const depth = (rim - bottom) / rim;
  if (depth < 0.1) return;
  // Handle: the last 5–15 sessions should hold above the midpoint of the cup.
  const handleLength = Math.min(15, Math.max(5, Math.floor(lookback / 12)));
  const handleFrom = n - handleLength;
  const handleLow = lowestLow(candles, handleFrom, n - 1);
  if (handleLow < bottom + (rim - bottom) * 0.5) return;
  const neckline = rim;
  const target = neckline + (rim - bottom);
  const { status } = patternStatus(candles, handleFrom - 1, neckline, "above", handleLow);
  out.push({
    type: "cup-and-handle",
    name: NAMES["cup-and-handle"],
    category: "continuation",
    bias: "bullish",
    status,
    startIndex: leftFrom,
    endIndex: handleFrom - 1,
    neckline,
    target,
    confidence: clamp01(0.5 + Math.min(0.3, depth) + 0.15 * (1 - relativeDiff(leftRim, rightRim) / (tolerance * 2))),
    points: [
      { index: leftFrom, price: leftRim, kind: "high" },
      { index: Math.floor((midFrom + midTo) / 2), price: bottom, kind: "low" },
      { index: rightTo, price: rightRim, kind: "high" },
      { index: n - 1, price: handleLow, kind: "low" },
    ],
    description: `Rounded base ${(depth * 100).toFixed(1)}% below rims near ${fmt(rim)} with a shallow handle.`,
  });

  // Inverted cup and handle: rounded top then a small bounce.
  const top = highestHigh(candles, midFrom, midTo);
  const handleHigh = highestHigh(candles, handleFrom, n - 1);
  if (!(leftRim > 0 && rightRim > 0) || top <= 0) return;
  const invertedRim = Math.min(
    lowestLow(candles, leftFrom, leftTo),
    lowestLow(candles, rightFrom, rightTo),
  );
  if (!(invertedRim > 0)) return;
  const rise = (top - invertedRim) / invertedRim;
  if (rise < 0.1) return;
  if (handleHigh > top - (top - invertedRim) * 0.5) return;
  const neck = invertedRim;
  const { status: invStatus } = patternStatus(
    candles,
    handleFrom - 1,
    neck,
    "below",
    handleHigh,
  );
  out.push({
    type: "inverted-cup-and-handle",
    name: NAMES["inverted-cup-and-handle"],
    category: "reversal",
    bias: "bearish",
    status: invStatus,
    startIndex: leftFrom,
    endIndex: handleFrom - 1,
    neckline: neck,
    target: neck - rise * invertedRim,
    confidence: clamp01(0.46 + Math.min(0.25, rise) * 0.5),
    points: [
      { index: leftFrom, price: invertedRim, kind: "low" },
      { index: Math.floor((midFrom + midTo) / 2), price: top, kind: "high" },
      { index: rightTo, price: invertedRim, kind: "low" },
      { index: n - 1, price: handleHigh, kind: "high" },
    ],
    description: `Rounded top ${(rise * 100).toFixed(1)}% above the rims with a small bounce.`,
  });
}

function detectRounding(
  candles: readonly PriceBar[],
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  if (n < 40) return;
  const lookback = Math.min(120, n);
  const from = n - lookback;
  const third = Math.floor(lookback / 3);
  const leftFrom = from;
  const leftTo = from + third;
  const midFrom = leftTo;
  const midTo = from + 2 * third;
  const rightFrom = midTo;
  const rightTo = n - 1;
  const leftMean = meanPrice(candles, leftFrom, leftTo);
  const rightMean = meanPrice(candles, rightFrom, rightTo);
  if (!(leftMean > 0 && rightMean > 0)) return;
  if (relativeDiff(leftMean, rightMean) > tolerance * 2) return;
  const midHigh = highestHigh(candles, midFrom, midTo);
  const midLow = lowestLow(candles, midFrom, midTo);
  const rim = (leftMean + rightMean) / 2;
  const downDepth = (rim - midLow) / rim;
  const upHeight = (midHigh - rim) / rim;

  if (downDepth >= 0.04 && downDepth > upHeight) {
    const neckline = Math.max(
      highestHigh(candles, leftFrom, leftTo),
      highestHigh(candles, rightFrom, rightTo),
    );
    const { status } = patternStatus(candles, rightFrom, neckline, "above", midLow);
    out.push({
      type: "rounding-bottom",
      name: NAMES["rounding-bottom"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: leftFrom,
      endIndex: rightTo,
      neckline,
      target: neckline + (neckline - midLow),
      confidence: clamp01(0.4 + Math.min(0.35, downDepth * 2)),
      points: [
        { index: leftFrom, price: leftMean, kind: "high" },
        { index: Math.floor((midFrom + midTo) / 2), price: midLow, kind: "low" },
        { index: rightTo, price: rightMean, kind: "high" },
      ],
      description: `A gradual ${(downDepth * 100).toFixed(1)}% saucer low between comparable rims at ${fmt(rim)}.`,
    });
  }
  if (upHeight >= 0.04 && upHeight > downDepth) {
    const neckline = Math.min(
      lowestLow(candles, leftFrom, leftTo),
      lowestLow(candles, rightFrom, rightTo),
    );
    const { status } = patternStatus(candles, rightFrom, neckline, "below", midHigh);
    out.push({
      type: "rounding-top",
      name: NAMES["rounding-top"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: leftFrom,
      endIndex: rightTo,
      neckline,
      target: neckline - (midHigh - neckline),
      confidence: clamp01(0.4 + Math.min(0.35, upHeight * 2)),
      points: [
        { index: leftFrom, price: leftMean, kind: "low" },
        { index: Math.floor((midFrom + midTo) / 2), price: midHigh, kind: "high" },
        { index: rightTo, price: rightMean, kind: "low" },
      ],
      description: `A gradual ${(upHeight * 100).toFixed(1)}% dome high between comparable rims at ${fmt(rim)}.`,
    });
  }
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function fmt(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Convenience wrapper: the most recent `limit` patterns, newest last. Useful
 * for chart overlays and the pattern panel.
 */
export function recentChartPatterns(
  candles: readonly PriceBar[],
  limit = 12,
  options: ChartPatternOptions = {},
): ChartPatternHit[] {
  return detectChartPatterns(candles, options).slice(-limit);
}

