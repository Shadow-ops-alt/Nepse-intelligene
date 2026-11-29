import { atr, type PriceBar } from "./quant";
import { marketStructure, swingPoints, type StructureEvent } from "./technicals";

/**
 * Smart-money / ICT structural detection from stored end-of-day candles.
 *
 * These are geometric descriptions of what price already did: an order block is
 * the last opposing candle before a displacement, a fair-value gap is a
 * three-candle imbalance, a liquidity pool is a cluster of equal highs/lows and
 * a sweep is a wick through one that closes back inside. Nothing here predicts
 * price, and none of it is investment advice.
 */

export interface OrderBlock {
  kind: "bullish" | "bearish";
  /** The candle whose high/low defines the zone. */
  candleIndex: number;
  /** Last candle of the displacement leg that leaves the zone. */
  displacementIndex: number;
  low: number;
  high: number;
  /** Displacement leg size in ATR at the time it formed. */
  strength: number;
  /** Price has traded back into the zone. */
  mitigated: boolean;
  /** Price closed through the far side, so the zone is void. */
  invalidated: boolean;
}

export interface FairValueGap {
  kind: "bullish" | "bearish";
  /** Middle candle of the three-candle imbalance. */
  index: number;
  low: number;
  high: number;
  /** Price has fully traded back through the gap. */
  filled: boolean;
  /** Gap size as a fraction of the middle candle's close. */
  sizePct: number;
}

export interface LiquidityPool {
  kind: "buy-side" | "sell-side";
  /** Equal-high (buy-side) or equal-low (sell-side) price. */
  price: number;
  /** Pivot sessions that formed the pool. */
  indexes: number[];
  /** Price has already traded beyond the pool. */
  swept: boolean;
}

export interface LiquiditySweep {
  kind: "bullish" | "bearish";
  /** Session that swept the level. */
  index: number;
  /** Swing level that was swept. */
  level: number;
  /** The wick extreme reached beyond the level. */
  extreme: number;
}

export interface DealingRange {
  high: number;
  low: number;
  equilibrium: number;
  /** Close position inside the range: 0 = low, 1 = high. */
  position: number;
  zone: "premium" | "discount" | "equilibrium";
  /** Discount OTE band (0.618–0.79 retracement of the range from the high). */
  oteBuyLow: number;
  oteBuyHigh: number;
  /** Premium OTE band (0.618–0.79 retracement of the range from the low). */
  oteSellLow: number;
  oteSellHigh: number;
}

export interface SmcAnalysis {
  orderBlocks: OrderBlock[];
  fairValueGaps: FairValueGap[];
  liquidityPools: LiquidityPool[];
  sweeps: LiquiditySweep[];
  dealingRange: DealingRange | null;
  structure: StructureEvent[];
}

export interface SmcOptions {
  /** ATR period used for displacement. */
  atrPeriod?: number;
  /** Displacement candle body must be at least this many ATR. */
  displacementAtr?: number;
  /** Equal-high/low clustering tolerance as a fraction (0.005 = 0.5%). */
  liquidityTolerance?: number;
  /** Sessions scanned for the dealing range. */
  rangeLookback?: number;
  /** Sessions scanned back for order blocks, gaps and pools. */
  lookback?: number;
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

/** Last opposing candle before a displacement leg. */
function findOrderBlock(
  candles: PriceBar[],
  displacement: number,
  direction: "bullish" | "bearish",
  ranges: Array<number | null>,
  atrMultiplier: number,
): OrderBlock | null {
  const candle = candles[displacement]!;
  const range = ranges[displacement];
  if (!isNum(range) || range <= 0) return null;
  const body = Math.abs(candle.close - candle.open);
  const move = Math.abs(candle.close - (candles[displacement - 1]?.close ?? candle.open));
  if (body < range * atrMultiplier && move < range * atrMultiplier) return null;

  for (let index = displacement - 1; index >= Math.max(0, displacement - 4); index -= 1) {
    const candidate = candles[index]!;
    const opposing =
      direction === "bullish" ? candidate.close < candidate.open : candidate.close > candidate.open;
    if (!opposing) continue;
    const low = candidate.low;
    const high = candidate.high;
    let mitigated = false;
    let invalidated = false;
    for (let after = displacement + 1; after < candles.length; after += 1) {
      const later = candles[after]!;
      if (direction === "bullish") {
        if (later.low <= high && later.high >= low) mitigated = true;
        if (later.close < low) {
          invalidated = true;
          break;
        }
      } else {
        if (later.high >= low && later.low <= high) mitigated = true;
        if (later.close > high) {
          invalidated = true;
          break;
        }
      }
    }
    return {
      kind: direction,
      candleIndex: index,
      displacementIndex: displacement,
      low,
      high,
      strength: Math.max(body, move) / range,
      mitigated,
      invalidated,
    };
  }
  return null;
}

function detectOrderBlocks(sorted: PriceBar[], lookback: number, atrMultiplier: number): OrderBlock[] {
  const ranges = atr(sorted, 14);
  const out: OrderBlock[] = [];
  const byCandle = new Map<number, OrderBlock>();
  const from = Math.max(1, sorted.length - lookback);
  for (let index = from; index < sorted.length; index += 1) {
    const candle = sorted[index]!;
    const direction = candle.close >= candle.open ? "bullish" : "bearish";
    const block = findOrderBlock(sorted, index, direction, ranges, atrMultiplier);
    if (!block) continue;
    const existing = byCandle.get(block.candleIndex);
    if (!existing || block.strength > existing.strength) byCandle.set(block.candleIndex, block);
  }
  for (const block of byCandle.values()) out.push(block);
  return out.sort((a, b) => a.candleIndex - b.candleIndex);
}

function detectFairValueGaps(sorted: PriceBar[], lookback: number): FairValueGap[] {
  const out: FairValueGap[] = [];
  const from = Math.max(1, sorted.length - lookback);
  for (let index = from; index < sorted.length - 1; index += 1) {
    const before = sorted[index - 1]!;
    const middle = sorted[index]!;
    const after = sorted[index + 1]!;
    let kind: "bullish" | "bearish" | null = null;
    let low = 0;
    let high = 0;
    if (before.high < after.low) {
      kind = "bullish";
      low = before.high;
      high = after.low;
    } else if (before.low > after.high) {
      kind = "bearish";
      low = after.high;
      high = before.low;
    }
    if (!kind || !(high > low)) continue;
    let filled = false;
    for (let next = index + 1; next < sorted.length; next += 1) {
      const candle = sorted[next]!;
      if (kind === "bullish" ? candle.low <= low : candle.high >= high) {
        filled = true;
        break;
      }
    }
    out.push({
      kind,
      index,
      low,
      high,
      filled,
      sizePct: middle.close > 0 ? ((high - low) / middle.close) * 100 : 0,
    });
  }
  return out;
}

function detectLiquidityPools(sorted: PriceBar[], lookback: number, tolerance: number): LiquidityPool[] {
  const from = Math.max(0, sorted.length - lookback);
  const swings = swingPoints(sorted, 2, 2).filter((swing) => swing.index >= from);
  const pools: LiquidityPool[] = [];

  const cluster = (type: "high" | "low") => {
    const pivots = swings.filter((swing) => swing.type === type);
    const groups: SwingPointGroup[] = [];
    for (const pivot of pivots) {
      let group = groups.find((item) => Math.abs(item.price - pivot.price) / pivot.price <= tolerance);
      if (!group) {
        group = { price: pivot.price, indexes: [] };
        groups.push(group);
      }
      group.price = (group.price * group.indexes.length + pivot.price) / (group.indexes.length + 1);
      group.indexes.push(pivot.index);
    }
    for (const group of groups) {
      if (group.indexes.length < 2) continue;
      const latest = Math.max(...group.indexes);
      let swept = false;
      for (let index = latest + 1; index < sorted.length; index += 1) {
        if (type === "high" ? sorted[index]!.high > group.price : sorted[index]!.low < group.price) {
          swept = true;
          break;
        }
      }
      pools.push({
        kind: type === "high" ? "buy-side" : "sell-side",
        price: group.price,
        indexes: group.indexes,
        swept,
      });
    }
  };
  cluster("high");
  cluster("low");
  return pools.sort((a, b) => a.price - b.price);
}

interface SwingPointGroup {
  price: number;
  indexes: number[];
}

function detectSweeps(sorted: PriceBar[], lookback: number): LiquiditySweep[] {
  const from = Math.max(0, sorted.length - lookback);
  const swings = swingPoints(sorted, 3, 3).filter((swing) => swing.index >= from);
  const out: LiquiditySweep[] = [];
  const seen = new Set<number>();
  for (const swing of swings) {
    for (let index = swing.index + 1; index < Math.min(sorted.length, swing.index + 9); index += 1) {
      const candle = sorted[index]!;
      if (swing.type === "low" && candle.low < swing.price && candle.close > swing.price) {
        if (!seen.has(index)) {
          seen.add(index);
          out.push({ kind: "bullish", index, level: swing.price, extreme: candle.low });
        }
        break;
      }
      if (swing.type === "high" && candle.high > swing.price && candle.close < swing.price) {
        if (!seen.has(index)) {
          seen.add(index);
          out.push({ kind: "bearish", index, level: swing.price, extreme: candle.high });
        }
        break;
      }
    }
  }
  return out.sort((a, b) => a.index - b.index);
}

function detectDealingRange(sorted: PriceBar[], lookback: number): DealingRange | null {
  if (sorted.length < 10) return null;
  const window = sorted.slice(Math.max(0, sorted.length - lookback));
  let high = -Infinity;
  let low = Infinity;
  for (const candle of window) {
    if (candle.high > high) high = candle.high;
    if (candle.low < low) low = candle.low;
  }
  if (!(high > low)) return null;
  const range = high - low;
  const equilibrium = (high + low) / 2;
  const close = sorted.at(-1)!.close;
  const position = Math.max(0, Math.min(1, (close - low) / range));
  const zone = position > 0.55 ? "premium" : position < 0.45 ? "discount" : "equilibrium";
  const oteBuyHigh = high - range * 0.618;
  const oteBuyLow = high - range * 0.79;
  const oteSellLow = low + range * 0.618;
  const oteSellHigh = low + range * 0.79;
  return {
    high,
    low,
    equilibrium,
    position,
    zone,
    oteBuyLow,
    oteBuyHigh,
    oteSellLow,
    oteSellHigh,
  };
}

/**
 * Runs every SMC/ICT detector. `structure` reuses the BOS/CHoCH engine so the
 * chart can draw both from one object.
 */
export function analyzeSmc(
  candles: readonly PriceBar[],
  options: SmcOptions = {},
): SmcAnalysis {
  const sorted = ascending(candles);
  const lookback = options.lookback ?? 260;
  const atrMultiplier = options.displacementAtr ?? 1.5;
  const liquidityTolerance = options.liquidityTolerance ?? 0.005;
  const rangeLookback = options.rangeLookback ?? 120;
  return {
    orderBlocks: detectOrderBlocks(sorted, lookback, atrMultiplier),
    fairValueGaps: detectFairValueGaps(sorted, lookback),
    liquidityPools: detectLiquidityPools(sorted, lookback, liquidityTolerance),
    sweeps: detectSweeps(sorted, lookback),
    dealingRange: detectDealingRange(sorted, rangeLookback),
    structure: marketStructure(sorted, 5, 5),
  };
}
