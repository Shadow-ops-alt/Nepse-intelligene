import { ema, rsi } from "./analysis";
import { atr, type PriceBar } from "./quant";
import {
  detectChartPatterns,
  type ChartPatternHit,
  type ChartPatternPoint,
} from "./chartPatterns";
import { analyzeSmc, smartMoneyRead, type SmartMoneyRead, type SmcAnalysis } from "./smc";
import { detectTradeSetups, type TradeSetup } from "./setupEngine";

/**
 * Trade-level geometry for the price chart.
 *
 * This turns an already-detected setup or chart pattern into the entry, stop
 * and target levels a chart can draw: the level itself, percent distance from
 * entry, the risk/reward between them and a factual result read from the
 * stored bars. It does not add new detection and it never predicts a price.
 * Derived targets are labelled by their basis (measured move or an R multiple),
 * and when no setup has an invalidation level and a target, nothing is returned
 * so the chart draws no levels.
 */

export type TradeLevelSide = "buy" | "sell";
export type TradeLevelSource = "setup" | "pattern" | "smc";
export type TradeLevelStatus = "triggered" | "confirmed" | "waiting" | "forming";
export type TradeLevelTrend = "confirm" | "counter" | "mixed" | "unknown";
export type TradeResultState = "waiting" | "open" | "target-hit" | "stopped";

export interface TradeLevelZone {
  low: number;
  high: number;
}

export interface TradeLevelEvidence {
  kind: "sweep" | "bos" | "fvg" | "order-block";
  index: number;
  price: number;
  label: string;
  /** Where the annotation label sits relative to the event. */
  direction: "up" | "down";
}

export interface TradeLevelResult {
  state: TradeResultState;
  entryIndex: number | null;
  exitIndex: number | null;
  exitPrice: number | null;
  currentPrice: number;
  /** Signed for the trade side: positive when the trade is in profit. */
  profitPoints: number;
  profitPercent: number;
  /** Index in `targets` that was hit, when the target was reached. */
  hitTargetIndex: number | null;
}

export interface TradeLevelPlan {
  id: string;
  source: TradeLevelSource;
  /** Analytics system that produced the setup (chart-pattern, smc, …). */
  system: string;
  name: string;
  /** Chart-pattern type when the plan came from one, e.g. "double-bottom". */
  patternType?: string;
  side: TradeLevelSide;
  status: TradeLevelStatus;
  confidence: number;
  entry: number;
  /** SMC/FVG/order-block zone, or a small execution band around entry. */
  entryZone: TradeLevelZone;
  stop: number;
  /** Target 1 nearest; target 2 and 3 further out. */
  targets: number[];
  /** How each target was derived ("measured move", "3.5R projection", …). */
  targetBases: string[];
  riskReward: number;
  /** Bar where the risk/reward bands begin. */
  startIndex: number;
  /** Bar that decides recency (setup/pattern completion). */
  triggerIndex: number;
  /** Descriptive horizon, e.g. "3–10 day swing". */
  horizon: string;
  /** EMA(20/50) + RSI(14) agreement with the setup side. */
  trend: TradeLevelTrend;
  evidence: TradeLevelEvidence[];
  result: TradeLevelResult;
  reasons: string[];
}

export interface TradeLevelOptions {
  symbol?: string;
  /** Maximum plans returned for cycling. Default 5. */
  limit?: number;
  /** Setups older than this many sessions are dropped. Default 30. */
  maxAge?: number;
  /** Patterns get a slightly wider window than indicator setups. Default 40. */
  patternMaxAge?: number;
  /** Minimum reward:risk. Default 0.8. */
  minRiskReward?: number;
  /** Minimum confidence, 0–100. Default 25. */
  minConfidence?: number;
}

const BUFFER_ATR = 0.3;
const ENTRY_ZONE_ATR = 0.25;

type TradeLevelPlanBase = Omit<
  TradeLevelPlan,
  "horizon" | "trend" | "evidence" | "result"
>;

interface TargetCandidate {
  price: number;
  basis: string;
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function atrValueOf(candles: readonly PriceBar[]): number {
  const series = atr([...candles], 14);
  const value = series.at(-1);
  const close = candles.at(-1)?.close ?? 0;
  return isNum(value) && value > 0 ? value : close * 0.02;
}

function distancePercent(level: number, entry: number): number {
  return entry > 0 ? ((level - entry) / entry) * 100 : 0;
}

function highestPrice(points: readonly ChartPatternPoint[]): number | null {
  let best: number | null = null;
  for (const point of points) {
    if (point.kind !== "high") continue;
    if (best === null || point.price > best) best = point.price;
  }
  return best;
}

function lowestPrice(points: readonly ChartPatternPoint[]): number | null {
  let best: number | null = null;
  for (const point of points) {
    if (point.kind !== "low") continue;
    if (best === null || point.price < best) best = point.price;
  }
  return best;
}

function highestHigh(
  candles: readonly PriceBar[],
  from: number,
  to: number,
): number | null {
  let best: number | null = null;
  for (let index = Math.max(0, from); index <= Math.min(candles.length - 1, to); index += 1) {
    const candle = candles[index];
    if (!candle) continue;
    if (best === null || candle.high > best) best = candle.high;
  }
  return best;
}

function lowestLow(
  candles: readonly PriceBar[],
  from: number,
  to: number,
): number | null {
  let best: number | null = null;
  for (let index = Math.max(0, from); index <= Math.min(candles.length - 1, to); index += 1) {
    const candle = candles[index];
    if (!candle) continue;
    if (best === null || candle.low < best) best = candle.low;
  }
  return best;
}

/** Least-squares line through pivots of one kind (triangle/wedge boundary). */
function fitBoundary(
  points: readonly ChartPatternPoint[],
): { slope: number; intercept: number } | null {
  if (points.length < 2) return null;
  const meanX =
    points.reduce((sum, point) => sum + point.index, 0) / points.length;
  const meanY =
    points.reduce((sum, point) => sum + point.price, 0) / points.length;
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    const dx = point.index - meanX;
    numerator += dx * (point.price - meanY);
    denominator += dx * dx;
  }
  if (denominator === 0) return null;
  const slope = numerator / denominator;
  return { slope, intercept: meanY - slope * meanX };
}

/**
 * The price beyond which a pattern's geometry is void. Tops invalidate above
 * their highest pivot, bottoms below their lowest, flags at the consolidation
 * edge, cups at the handle and triangles/wedges at the opposite boundary.
 * Neutral bilateral patterns use the break direction implied by target vs
 * neckline. A fraction of ATR(14) keeps a wick from stopping the level out.
 */
function patternInvalidation(
  pattern: ChartPatternHit,
  candles: readonly PriceBar[],
  atrValue: number,
  buy: boolean,
): number | null {
  const buffer = atrValue * BUFFER_ATR;
  const type = pattern.type;
  const lastIndex = candles.length - 1;

  if (type === "cup-and-handle") {
    const handleLow =
      lowestLow(candles, pattern.endIndex + 1, lastIndex) ??
      lowestPrice(pattern.points);
    return handleLow === null ? null : handleLow - buffer;
  }
  if (type === "inverted-cup-and-handle") {
    const handleHigh =
      highestHigh(candles, pattern.endIndex + 1, lastIndex) ??
      highestPrice(pattern.points);
    return handleHigh === null ? null : handleHigh + buffer;
  }
  if (type === "bull-flag" || type === "bull-pennant") {
    const low =
      lowestLow(candles, pattern.endIndex + 1, lastIndex) ??
      lowestPrice(pattern.points);
    return low === null ? null : low - buffer;
  }
  if (type === "bear-flag" || type === "bear-pennant") {
    const high =
      highestHigh(candles, pattern.endIndex + 1, lastIndex) ??
      highestPrice(pattern.points);
    return high === null ? null : high + buffer;
  }
  if (type === "high-tight-flag") {
    const flagLow =
      lowestLow(candles, pattern.endIndex, pattern.endIndex) ??
      lowestPrice(pattern.points);
    return flagLow === null ? null : flagLow - buffer;
  }
  if (type === "measured-move") {
    if (buy) {
      const pullback =
        lowestLow(candles, pattern.endIndex, pattern.endIndex) ??
        lowestPrice(pattern.points);
      return pullback === null ? null : pullback - buffer;
    }
    const bounce =
      highestHigh(candles, pattern.endIndex, pattern.endIndex) ??
      highestPrice(pattern.points);
    return bounce === null ? null : bounce + buffer;
  }
  if (
    type === "gap-up" ||
    type === "gap-down" ||
    type === "breakaway-gap" ||
    type === "runaway-gap" ||
    type === "exhaustion-gap"
  ) {
    // Gap pivot points carry both gap edges regardless of their high/low
    // label, so the stop sits beyond the whole gap zone.
    const prices = pattern.points
      .map((point) => point.price)
      .filter((price) => isNum(price));
    if (prices.length === 0) return null;
    return buy ? Math.min(...prices) - buffer : Math.max(...prices) + buffer;
  }
  if (
    type === "rectangle" ||
    type === "flat-base" ||
    type === "three-weeks-tight" ||
    type === "big-w" ||
    type === "big-m" ||
    type === "three-rising-valleys" ||
    type === "three-falling-peaks" ||
    type === "island-reversal"
  ) {
    if (buy) {
      const low = lowestPrice(pattern.points);
      return low === null ? null : low - buffer;
    }
    const high = highestPrice(pattern.points);
    return high === null ? null : high + buffer;
  }
  if (
    type === "ascending-triangle" ||
    type === "descending-triangle" ||
    type === "rising-wedge" ||
    type === "falling-wedge" ||
    type === "symmetrical-triangle" ||
    type === "broadening-triangle" ||
    type === "ascending-channel" ||
    type === "descending-channel" ||
    type === "ascending-broadening-wedge" ||
    type === "descending-broadening-wedge" ||
    type === "right-angled-ascending-broadening" ||
    type === "right-angled-descending-broadening"
  ) {
    const highs = pattern.points.filter((point) => point.kind === "high");
    const lows = pattern.points.filter((point) => point.kind === "low");
    const highFit = fitBoundary(highs);
    const lowFit = fitBoundary(lows);
    if (!highFit || !lowFit) return null;
    const highAt = highFit.intercept + highFit.slope * pattern.endIndex;
    const lowAt = lowFit.intercept + lowFit.slope * pattern.endIndex;
    // The opposite boundary is the invalidation level in both directions.
    return buy ? lowAt - buffer : highAt + buffer;
  }
  if (type.endsWith("top") || type === "head-and-shoulders") {
    const peak = highestPrice(pattern.points);
    return peak === null ? null : peak + buffer;
  }
  if (type.endsWith("bottom") || type === "inverse-head-and-shoulders") {
    const trough = lowestPrice(pattern.points);
    return trough === null ? null : trough - buffer;
  }
  return null;
}

/** The trade side implied by the detector, including neutral bilateral shapes. */
function patternSide(pattern: ChartPatternHit): TradeLevelSide | null {
  if (pattern.bias === "bullish") return "buy";
  if (pattern.bias === "bearish") return "sell";
  if (!isNum(pattern.neckline) || !isNum(pattern.target)) return null;
  if (pattern.target > pattern.neckline) return "buy";
  if (pattern.target < pattern.neckline) return "sell";
  return null;
}

/**
 * Every setup the chart overlay surfaces is framed as a short swing trade.
 * The client's reference workflow is a 3–10 day swing, so the horizon shown on
 * the card and legend uses that single, honest window instead of mixing
 * 5–20, 10–30 and 5–15 day buckets.
 */
function horizonFor(): string {
  return "3–10 day swing";
}

function trendConfirmation(
  side: TradeLevelSide,
  candles: readonly PriceBar[],
): TradeLevelTrend {
  if (candles.length < 55) return "unknown";
  const closes = candles.map((candle) => candle.close);
  const fast = ema(closes, 20).at(-1);
  const slow = ema(closes, 50).at(-1);
  const momentum = rsi(closes, 14).at(-1);
  if (!isNum(fast) || !isNum(slow) || !isNum(momentum)) return "unknown";
  const buy = side === "buy";
  const emaAgrees = buy ? fast > slow : fast < slow;
  const rsiAgrees = buy ? momentum >= 50 : momentum < 50;
  if (emaAgrees && rsiAgrees) return "confirm";
  if (!emaAgrees && !rsiAgrees) return "counter";
  return "mixed";
}

function collectEvidence(
  base: Pick<TradeLevelPlanBase, "side" | "triggerIndex" | "reasons">,
  smc: SmcAnalysis,
): TradeLevelEvidence[] {
  const buy = base.side === "buy";
  const trigger = base.triggerIndex;
  const from = Math.max(0, trigger - 25);
  const evidence: TradeLevelEvidence[] = [];
  const add = (item: TradeLevelEvidence) => {
    if (evidence.some((other) => other.kind === item.kind && Math.abs(other.index - item.index) <= 1)) {
      return;
    }
    evidence.push(item);
  };

  const sweep = smc.sweeps
    .filter(
      (item) =>
        item.index >= from &&
        item.index <= trigger + 2 &&
        item.kind === (buy ? "bullish" : "bearish"),
    )
    .sort((a, b) => b.index - a.index)[0];
  if (sweep) {
    add({
      kind: "sweep",
      index: sweep.index,
      price: sweep.extreme,
      label: "Stop Hunt",
      direction: buy ? "down" : "up",
    });
  }

  const structure = smc.structure
    .filter(
      (item) =>
        item.index >= from &&
        item.index <= trigger + 2 &&
        item.direction === (buy ? "bullish" : "bearish"),
    )
    .sort((a, b) => b.index - a.index)[0];
  if (structure) {
    add({
      kind: "bos",
      index: structure.index,
      price: structure.level,
      label: structure.type === "CHoCH" ? "CHoCH" : "BOS",
      direction: buy ? "up" : "down",
    });
  }

  const gap = smc.fairValueGaps
    .filter(
      (item) =>
        !item.filled &&
        item.index >= from &&
        item.index <= trigger + 2 &&
        item.kind === (buy ? "bullish" : "bearish"),
    )
    .sort((a, b) => b.index - a.index)[0];
  if (gap) {
    add({
      kind: "fvg",
      index: gap.index,
      price: (gap.low + gap.high) / 2,
      label: "FVG",
      direction: buy ? "down" : "up",
    });
  }

  const block = smc.orderBlocks
    .filter(
      (item) =>
        !item.invalidated &&
        item.candleIndex >= from &&
        item.candleIndex <= trigger + 2 &&
        item.kind === (buy ? "bullish" : "bearish"),
    )
    .sort((a, b) => b.candleIndex - a.candleIndex)[0];
  if (block) {
    add({
      kind: "order-block",
      index: block.candleIndex,
      price: (block.low + block.high) / 2,
      label: "Order Block",
      direction: buy ? "down" : "up",
    });
  }

  const reasons = base.reasons.join(" ").toLowerCase();
  const relevance = (item: TradeLevelEvidence): number => {
    if (item.kind === "order-block" && reasons.includes("order block")) return 3;
    if (
      item.kind === "fvg" &&
      (reasons.includes("fair-value") || reasons.includes("fvg"))
    ) {
      return 3;
    }
    if (item.kind === "sweep") return 2;
    if (item.kind === "bos") return 1;
    return 0;
  };
  return evidence
    .sort((a, b) => relevance(b) - relevance(a) || b.index - a.index)
    .slice(0, 3)
    .sort((a, b) => a.index - b.index);
}

/**
 * Walks the stored bars after the setup's trigger to see whether entry, a
 * target or the stop was reached. A bar that touches both the stop and a
 * target is treated conservatively as a stop. If entry was never reached the
 * result stays "waiting"; otherwise an untouched trade is "open" at the last
 * close.
 */
function evaluateTradeResult(
  plan: Pick<TradeLevelPlan, "entry" | "stop" | "targets" | "side" | "triggerIndex">,
  candles: readonly PriceBar[],
): TradeLevelResult {
  const last = candles.at(-1);
  const currentPrice = last?.close ?? plan.entry;
  if (!last) {
    return {
      state: "waiting",
      entryIndex: null,
      exitIndex: null,
      exitPrice: null,
      currentPrice,
      profitPoints: 0,
      profitPercent: 0,
      hitTargetIndex: null,
    };
  }
  const buy = plan.side === "buy";
  const start = Math.max(0, Math.min(plan.triggerIndex, candles.length - 1));
  let entryIndex: number | null = null;
  for (let index = start; index < candles.length; index += 1) {
    const candle = candles[index];
    if (!candle) continue;
    if (buy ? candle.high >= plan.entry : candle.low <= plan.entry) {
      entryIndex = index;
      break;
    }
  }
  if (entryIndex === null) {
    return {
      state: "waiting",
      entryIndex: null,
      exitIndex: null,
      exitPrice: null,
      currentPrice,
      profitPoints: 0,
      profitPercent: 0,
      hitTargetIndex: null,
    };
  }

  for (let index = entryIndex; index < candles.length; index += 1) {
    const candle = candles[index];
    if (!candle) continue;
    const stopHit = buy ? candle.low <= plan.stop : candle.high >= plan.stop;
    let reached: number | null = null;
    for (let target = 0; target < plan.targets.length; target += 1) {
      const level = plan.targets[target]!;
      if (buy ? candle.high >= level : candle.low <= level) reached = target;
    }
    if (stopHit) {
      const profit = buy ? plan.stop - plan.entry : plan.entry - plan.stop;
      return {
        state: "stopped",
        entryIndex,
        exitIndex: index,
        exitPrice: round(plan.stop),
        currentPrice,
        profitPoints: round(profit),
        // Percent follows the trade side, not the raw price change: a sell is
        // in profit when price falls.
        profitPercent: plan.entry > 0 ? round((profit / plan.entry) * 100, 1) : 0,
        hitTargetIndex: null,
      };
    }
    if (reached !== null) {
      const exitPrice = plan.targets[reached]!;
      const profit = buy ? exitPrice - plan.entry : plan.entry - exitPrice;
      return {
        state: "target-hit",
        entryIndex,
        exitIndex: index,
        exitPrice: round(exitPrice),
        currentPrice,
        profitPoints: round(profit),
        profitPercent: plan.entry > 0 ? round((profit / plan.entry) * 100, 1) : 0,
        hitTargetIndex: reached,
      };
    }
  }

  const profit = buy ? currentPrice - plan.entry : plan.entry - currentPrice;
  return {
    state: "open",
    entryIndex,
    exitIndex: null,
    exitPrice: null,
    currentPrice,
    profitPoints: round(profit),
    profitPercent: plan.entry > 0 ? round((profit / plan.entry) * 100, 1) : 0,
    hitTargetIndex: null,
  };
}

function finalizePlan(
  base: TradeLevelPlanBase,
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  atrValue: number,
): TradeLevelPlan {
  const zone =
    base.entryZone.high > base.entryZone.low
      ? base.entryZone
      : base.side === "buy"
        ? {
            low: round(base.entry - atrValue * ENTRY_ZONE_ATR),
            high: round(base.entry),
          }
        : {
            low: round(base.entry),
            high: round(base.entry + atrValue * ENTRY_ZONE_ATR),
          };
  return {
    ...base,
    entryZone: zone,
    horizon: horizonFor(),
    trend: trendConfirmation(base.side, candles),
    evidence: collectEvidence(base, smc),
    result: evaluateTradeResult(base, candles),
  };
}

/**
 * Builds the target ladder. Engine/pattern targets are used first; when fewer
 * than three exist, R multiples beyond the trade's own risk are appended and
 * labelled, so no price is presented without its derivation.
 */
function finalizeTargets(
  candidates: TargetCandidate[],
  entry: number,
  stop: number,
  buy: boolean,
  desired = 3,
): { targets: number[]; targetBases: string[] } {
  const chosen: TargetCandidate[] = [];
  const add = (candidate: TargetCandidate) => {
    if (!(candidate.price > 0)) return;
    if (buy ? candidate.price <= entry : candidate.price >= entry) return;
    if (
      chosen.some(
        (other) =>
          Math.abs(other.price - candidate.price) / Math.max(Math.abs(entry), 1) < 0.004,
      )
    ) {
      return;
    }
    chosen.push({ price: round(candidate.price), basis: candidate.basis });
  };
  for (const candidate of candidates) add(candidate);
  const risk = Math.abs(entry - stop);
  if (risk > 0) {
    for (const multiple of [3.5, 5, 7]) {
      if (chosen.length >= desired) break;
      add({
        price: entry + (buy ? 1 : -1) * multiple * risk,
        basis: `${multiple}R projection`,
      });
    }
  }
  chosen.sort((a, b) => (buy ? a.price - b.price : b.price - a.price));
  const clipped = chosen.slice(0, desired);
  return {
    targets: clipped.map((candidate) => candidate.price),
    targetBases: clipped.map((candidate) => candidate.basis),
  };
}

/**
 * Converts one detected chart pattern into a trade-level plan. Exported for
 * tests; `detectTradeLevels` is the normal entry point.
 */
export function planFromChartPattern(
  pattern: ChartPatternHit,
  candles: readonly PriceBar[],
  atrValue = atrValueOf(candles),
  smc?: SmcAnalysis,
): TradeLevelPlan | null {
  const base = baseFromChartPattern(pattern, candles, atrValue);
  if (!base) return null;
  return finalizePlan(base, candles, smc ?? analyzeSmc(candles), atrValue);
}

function baseFromChartPattern(
  pattern: ChartPatternHit,
  candles: readonly PriceBar[],
  atrValue: number,
): TradeLevelPlanBase | null {
  if (pattern.status === "failed") return null;
  if (!isNum(pattern.neckline) || !isNum(pattern.target)) return null;
  if (candles.length < 5) return null;
  const side = patternSide(pattern);
  if (side === null) return null;
  const buy = side === "buy";
  const entry = pattern.neckline;
  const target = pattern.target;
  if (!(entry > 0) || !(target > 0)) return null;
  if (buy ? target <= entry : target >= entry) return null;
  const stop = patternInvalidation(pattern, candles, atrValue, buy);
  if (stop === null || !(stop > 0)) return null;
  if (buy ? stop >= entry : stop <= entry) return null;
  const risk = Math.abs(entry - stop);
  const reward = Math.abs(target - entry);
  if (!(risk > 0) || !(reward > 0)) return null;
  const measured = Math.abs(target - entry);
  const direction = buy ? 1 : -1;
  const ladder = finalizeTargets(
    [
      { price: target, basis: "measured move" },
      { price: entry + direction * measured * 1.5, basis: "1.5× measured move" },
      { price: entry + direction * measured * 2, basis: "2× measured move" },
    ],
    entry,
    stop,
    buy,
  );
  return {
    id: `pattern|${pattern.type}|${side}|${pattern.endIndex}|${round(entry)}`,
    source: "pattern",
    system: "chart-pattern",
    name: pattern.name,
    patternType: pattern.type,
    side,
    status: pattern.status === "confirmed" ? "confirmed" : "forming",
    confidence: Math.round(pattern.confidence * 100),
    entry: round(entry),
    entryZone: {
      low: round(buy ? entry - atrValue * ENTRY_ZONE_ATR : entry),
      high: round(buy ? entry : entry + atrValue * ENTRY_ZONE_ATR),
    },
    stop: round(stop),
    targets: ladder.targets,
    targetBases: ladder.targetBases,
    riskReward: round(reward / risk, 2),
    startIndex: pattern.endIndex,
    triggerIndex: pattern.endIndex,
    reasons: [pattern.description],
  };
}

interface ZoneMatch {
  low: number;
  high: number;
  index: number;
}

function overlaps(value: number, low: number, high: number): boolean {
  const tolerance = Math.max(0.002 * Math.max(Math.abs(low), Math.abs(high)), 0.01);
  return value >= low - tolerance && value <= high + tolerance;
}

/** Order-block / FVG / OTE zone behind an SMC setup, when there is one. */
function matchSmcZone(setup: TradeSetup, smc: SmcAnalysis): ZoneMatch | null {
  const buy = setup.side === "buy";
  const label = setup.label.toLowerCase();
  if (label.includes("order block")) {
    const blocks = smc.orderBlocks
      .filter(
        (block) =>
          !block.invalidated &&
          block.kind === (buy ? "bullish" : "bearish") &&
          (overlaps(setup.entry, block.low, block.high) ||
            overlaps(setup.stop, block.low, block.high)),
      )
      .sort((a, b) => b.candleIndex - a.candleIndex);
    const block = blocks[0];
    if (block) return { low: block.low, high: block.high, index: block.candleIndex };
  }
  if (label.includes("fair-value gap")) {
    const gaps = smc.fairValueGaps
      .filter(
        (gap) =>
          !gap.filled &&
          gap.kind === (buy ? "bullish" : "bearish") &&
          (overlaps(setup.entry, gap.low, gap.high) ||
            overlaps(setup.stop, gap.low, gap.high)),
      )
      .sort((a, b) => b.index - a.index);
    const gap = gaps[0];
    if (gap) return { low: gap.low, high: gap.high, index: Math.max(0, gap.index - 1) };
  }
  const range = smc.dealingRange;
  if (range && label.includes("ote")) {
    return buy
      ? {
          low: Math.min(range.oteBuyLow, range.oteBuyHigh),
          high: Math.max(range.oteBuyLow, range.oteBuyHigh),
          index: smc.structure.at(-1)?.index ?? setup.index,
        }
      : {
          low: Math.min(range.oteSellLow, range.oteSellHigh),
          high: Math.max(range.oteSellLow, range.oteSellHigh),
          index: smc.structure.at(-1)?.index ?? setup.index,
        };
  }
  return null;
}

/** A structural read target, not the ATR-only fallback band. */
function structuralTarget(
  read: SmartMoneyRead,
  buy: boolean,
): TargetCandidate | null {
  const basis = buy ? read.sellBasis : read.buyBasis;
  if (/atr volatility band/i.test(basis)) return null;
  const price = buy ? read.sellTarget : read.buyTarget;
  return isNum(price) && price > 0
    ? { price, basis: "nearest opposing structure" }
    : null;
}

function baseFromSetup(
  setup: TradeSetup,
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  read: SmartMoneyRead | null,
  atrValue: number,
): TradeLevelPlanBase | null {
  const buy = setup.side === "buy";
  if (!(setup.entry > 0) || !(setup.stop > 0)) return null;
  let entry = setup.entry;
  let stop = setup.stop;
  let entryZone: TradeLevelZone = {
    low: round(buy ? setup.entry - atrValue * ENTRY_ZONE_ATR : setup.entry),
    high: round(buy ? setup.entry : setup.entry + atrValue * ENTRY_ZONE_ATR),
  };
  let startIndex = setup.index;

  if (setup.system === "smc" || setup.system === "ict") {
    const zone = matchSmcZone(setup, smc);
    if (zone && zone.high > zone.low) {
      entryZone = {
        low: round(Math.min(zone.low, zone.high)),
        high: round(Math.max(zone.low, zone.high)),
      };
      entry = buy ? entryZone.high : entryZone.low;
      stop = buy
        ? entryZone.low - atrValue * BUFFER_ATR
        : entryZone.high + atrValue * BUFFER_ATR;
      // The bands start where the setup completed, not where the block formed.
      startIndex = setup.index;
    }
  }

  if (buy ? stop >= entry : stop <= entry) return null;

  const candidates: TargetCandidate[] = [];
  if (read) {
    const structural = structuralTarget(read, buy);
    if (structural) candidates.push(structural);
  }
  setup.targets.forEach((target, index) => {
    candidates.push({
      price: target,
      basis: index === 0 ? "engine target" : "engine secondary",
    });
  });
  const ladder = finalizeTargets(candidates, entry, stop, buy);
  if (ladder.targets.length === 0) return null;

  const risk = Math.abs(entry - stop);
  const reward = Math.abs(ladder.targets[0]! - entry);
  if (!(risk > 0) || !(reward > 0)) return null;

  return {
    id: `setup|${setup.system}|${setup.side}|${setup.index}|${round(entry)}`,
    source: "setup",
    system: setup.system,
    name: setup.label,
    ...(setup.patternType ? { patternType: setup.patternType } : {}),
    side: buy ? "buy" : "sell",
    status: setup.status,
    confidence: setup.confidence,
    entry: round(entry),
    entryZone,
    stop: round(stop),
    targets: ladder.targets,
    targetBases: ladder.targetBases,
    riskReward: round(reward / risk, 2),
    startIndex: Math.max(0, Math.min(startIndex, candles.length - 1)),
    triggerIndex: setup.index,
    reasons: setup.reasons,
  };
}

function zoneCandleIndex(
  zone: TradeLevelZone,
  smc: SmcAnalysis,
  kind: "bullish" | "bearish",
  fallback: number,
): number {
  const match = smc.orderBlocks
    .filter(
      (block) =>
        !block.invalidated &&
        block.kind === kind &&
        overlaps((zone.low + zone.high) / 2, block.low, block.high),
    )
    .sort((a, b) => b.candleIndex - a.candleIndex)[0];
  return match?.candleIndex ?? fallback;
}

/**
 * Last-resort structural plan from `smartMoneyRead` when the setup engine has
 * nothing. ATR-only fallback bands are skipped: they are volatility estimates,
 * not a detected demand/supply level.
 */
function baseFromSmartMoney(
  candles: readonly PriceBar[],
  smc: SmcAnalysis,
  read: SmartMoneyRead | null,
  atrValue: number,
): TradeLevelPlanBase | null {
  if (!read || read.bias === "neutral" || read.level === "None") return null;
  if (
    /atr volatility band/i.test(read.buyBasis) ||
    /atr volatility band/i.test(read.sellBasis)
  ) {
    return null;
  }
  const buy = read.bias === "buy";
  const zone = buy ? read.buyZone : read.sellZone;
  if (!(zone.high > zone.low)) return null;
  const entry = buy ? zone.high : zone.low;
  const stop = buy
    ? zone.low - atrValue * BUFFER_ATR
    : zone.high + atrValue * BUFFER_ATR;
  if (buy ? stop >= entry : stop <= entry) return null;
  const target = buy ? read.sellTarget : read.buyTarget;
  if (buy ? target <= entry : target >= entry) return null;
  const lastIndex = candles.length - 1;
  const risk = Math.abs(entry - stop);
  const ladder = finalizeTargets(
    [{ price: target, basis: "nearest structural level" }],
    entry,
    stop,
    buy,
  );
  if (ladder.targets.length === 0) return null;
  const reward = Math.abs(ladder.targets[0]! - entry);
  return {
    id: `smc|${read.bias}|${lastIndex}|${round(entry)}`,
    source: "smc",
    system: "smc",
    name: buy ? "Demand zone" : "Supply zone",
    side: buy ? "buy" : "sell",
    status:
      candles[lastIndex]!.low <= zone.high && candles[lastIndex]!.high >= zone.low
        ? "triggered"
        : "waiting",
    confidence: Math.min(75, 32 + read.score * 5),
    entry: round(entry),
    entryZone: { low: round(zone.low), high: round(zone.high) },
    stop: round(stop),
    targets: ladder.targets,
    targetBases: ladder.targetBases,
    riskReward: round(reward / risk, 2),
    startIndex: zoneCandleIndex(zone, smc, buy ? "bullish" : "bearish", lastIndex),
    triggerIndex: lastIndex,
    reasons: [buy ? read.buyBasis : read.sellBasis, ...read.reasons],
  };
}

function sameGeometry(a: TradeLevelPlanBase, b: TradeLevelPlanBase): boolean {
  if (a.side !== b.side) return false;
  const scale = Math.max(Math.abs(a.entry), 1);
  const close = (left: number, right: number, tolerance: number) =>
    Math.abs(left - right) / scale <= tolerance;
  if (!close(a.entry, b.entry, 0.006)) return false;
  if (!close(a.stop, b.stop, 0.012)) return false;
  return close(a.targets[0] ?? 0, b.targets[0] ?? 0, 0.012);
}

function statusBonus(status: TradeLevelStatus): number {
  return status === "triggered"
    ? 10
    : status === "confirmed"
      ? 8
      : status === "waiting"
        ? 2
        : 0;
}

/**
 * Ranks the current actionable setups for a chart overlay. Setup-engine
 * geometry is preferred; non-failed chart patterns (including neutral bilateral
 * shapes with an implied break direction) and a structural SMC read fill in
 * when the engine has nothing. Plans that describe the same levels are
 * collapsed, so the `1/2/3` cycle never repeats the same trade.
 */
export function detectTradeLevels(
  candles: readonly PriceBar[],
  options: TradeLevelOptions = {},
): TradeLevelPlan[] {
  const sorted = ascending(candles);
  if (sorted.length < 20) return [];
  const lastIndex = sorted.length - 1;
  const symbol = options.symbol ?? (sorted[0] as { symbol?: string } | undefined)?.symbol;
  const maxAge = options.maxAge ?? 30;
  const patternMaxAge = options.patternMaxAge ?? 40;
  const minRiskReward = options.minRiskReward ?? 0.8;
  const minConfidence = options.minConfidence ?? 25;
  const limit = options.limit ?? 5;
  const atrValue = atrValueOf(sorted);

  const smc = analyzeSmc(sorted);
  const read = smartMoneyRead(sorted, smc);

  const bases: TradeLevelPlanBase[] = [];
  for (const setup of detectTradeSetups(sorted, {
    ...(symbol ? { symbol } : {}),
    maxAge,
    minRiskReward: 0.5,
    minConfidence: 20,
    limit: 80,
  })) {
    const base = baseFromSetup(setup, sorted, smc, read, atrValue);
    if (base) bases.push(base);
  }

  for (const pattern of detectChartPatterns(sorted, { lookback: 240 })) {
    if (lastIndex - pattern.endIndex > patternMaxAge) continue;
    const base = baseFromChartPattern(pattern, sorted, atrValue);
    if (base) bases.push(base);
  }

  const structural = baseFromSmartMoney(sorted, smc, read, atrValue);
  if (structural) bases.push(structural);

  const unique: TradeLevelPlanBase[] = [];
  for (const base of [...bases].sort((a, b) => b.confidence - a.confidence)) {
    if (unique.some((other) => sameGeometry(other, base))) continue;
    unique.push(base);
  }

  return unique
    .map((base) => finalizePlan(base, sorted, smc, atrValue))
    .filter(
      (plan) =>
        plan.riskReward >= minRiskReward &&
        plan.confidence >= minConfidence &&
        plan.targets.length > 0,
    )
    .map((plan) => ({
      plan,
      score:
        plan.confidence +
        Math.max(0, 25 - Math.max(0, lastIndex - plan.triggerIndex)) * 1.2 +
        statusBonus(plan.status),
    }))
    .sort((a, b) => b.score - a.score || b.plan.triggerIndex - a.plan.triggerIndex)
    .slice(0, limit)
    .map(({ plan }) => plan);
}

/** Signed percent distance from entry, for chart labels. */
export function tradeLevelDistancePercent(level: number, entry: number): number {
  return round(distancePercent(level, entry), 1);
}
