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

export type SmartMoneyLevel = "High" | "Medium" | "Low" | "None";

export interface SmartMoneyZone {
  low: number;
  high: number;
}

export interface SmartMoneyRead {
  level: SmartMoneyLevel;
  /** Evidence tally, 0–9. */
  score: number;
  bias: "buy" | "sell" | "neutral";
  /** Nearest structural demand at or below the last close. */
  buyTarget: number;
  buyZone: SmartMoneyZone;
  buyBasis: string;
  /** Nearest structural supply at or above the last close. */
  sellTarget: number;
  sellZone: SmartMoneyZone;
  sellBasis: string;
  reasons: string[];
}

interface TargetCandidate {
  price: number;
  low: number;
  high: number;
  basis: string;
}

function roundPrice(value: number): number {
  return Math.round(value * 100) / 100;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * One-line smart-money read for a company: an evidence level plus the nearest
 * structural demand (buy) and supply (sell) levels around the last close.
 *
 * The level counts independent SMC/volume clues (0–9) and is deliberately
 * direction-agnostic: it says how much smart-money footprint exists, while
 * `bias` says which side the evidence leans. Targets are geometry from stored
 * candles — demand/supply levels, not a recommendation to trade.
 */
export function smartMoneyRead(
  candles: readonly PriceBar[],
  analysis?: SmcAnalysis | null,
  wyckoffPhase?: string | null,
): SmartMoneyRead | null {
  const sorted = ascending(candles);
  if (sorted.length < 15) return null;
  const last = sorted.at(-1)!;
  const close = last.close;
  if (!Number.isFinite(close) || close <= 0) return null;

  const smc = analysis ?? analyzeSmc(sorted);
  const range = smc.dealingRange;
  const phase = (wyckoffPhase ?? "").toLowerCase();
  const reasons: string[] = [];
  let score = 0;

  const nearBlocks = smc.orderBlocks.filter(
    (block) =>
      !block.invalidated &&
      close >= block.low * 0.97 &&
      close <= block.high * 1.03,
  );
  if (nearBlocks.length > 0) {
    score += 2;
    const fresh = nearBlocks.some((block) => !block.mitigated);
    reasons.push(
      `${nearBlocks.length} order block${nearBlocks.length === 1 ? "" : "s"} near price${fresh ? " (fresh)" : ""}`,
    );
  }

  const recentSweeps = smc.sweeps.filter(
    (sweep) => sorted.length - 1 - sweep.index <= 10,
  );
  if (recentSweeps.length > 0) {
    score += 2;
    reasons.push(
      `${recentSweeps.length} recent liquidity sweep${recentSweeps.length === 1 ? "" : "s"}`,
    );
  }

  const recentStructure = smc.structure.filter(
    (event) => sorted.length - 1 - event.index <= 10,
  );
  if (recentStructure.length > 0) {
    score += 1;
    reasons.push("recent BOS/CHoCH structure break");
  }

  const recentGaps = smc.fairValueGaps.filter(
    (gap) => !gap.filled && sorted.length - 1 - gap.index <= 60,
  );
  if (recentGaps.length > 0) {
    score += 1;
    reasons.push(
      `${recentGaps.length} unfilled fair-value gap${recentGaps.length === 1 ? "" : "s"}`,
    );
  }

  const volumeAverage = average(
    sorted.slice(Math.max(0, sorted.length - 21), -1).map((bar) => bar.volume),
  );
  const volumeRatio =
    volumeAverage !== null && volumeAverage > 0
      ? last.volume / volumeAverage
      : null;
  if (volumeRatio !== null) {
    if (volumeRatio >= 2) score += 2;
    else if (volumeRatio >= 1.5) score += 1;
    if (volumeRatio >= 1.5) {
      reasons.push(
        `last volume ${volumeRatio.toFixed(1)}× the 20-session average`,
      );
    }
  }

  if (/accumul|markup|distrib|markdown/.test(phase)) {
    score += 1;
    reasons.push(`Wyckoff ${wyckoffPhase}`);
  }

  const level: SmartMoneyLevel =
    score >= 5
      ? "High"
      : score >= 3
        ? "Medium"
        : score >= 1
          ? "Low"
          : "None";

  let bull = 0;
  let bear = 0;
  const latestStructure = smc.structure.reduce<StructureEvent | null>(
    (latest, event) =>
      latest === null || event.index > latest.index ? event : latest,
    null,
  );
  if (
    latestStructure &&
    sorted.length - 1 - latestStructure.index <= 30
  ) {
    if (latestStructure.direction === "bullish") bull += 2;
    else bear += 2;
  }
  const latestSweep = recentSweeps.reduce<LiquiditySweep | null>(
    (latest, sweep) =>
      latest === null || sweep.index > latest.index ? sweep : latest,
    null,
  );
  if (latestSweep) {
    if (latestSweep.kind === "bullish") bull += 2;
    else bear += 2;
  }
  const nearestBlock = nearBlocks.reduce<OrderBlock | null>(
    (latest, block) =>
      latest === null || block.candleIndex > latest.candleIndex
        ? block
        : latest,
    null,
  );
  if (nearestBlock) {
    if (nearestBlock.kind === "bullish") bull += 1;
    else bear += 1;
  }
  if (range) {
    if (range.zone === "discount") bull += 1;
    else if (range.zone === "premium") bear += 1;
  }
  if (/accumul|markup/.test(phase)) bull += 1;
  else if (/distrib|markdown/.test(phase)) bear += 1;
  const closeAverage = average(sorted.slice(-20).map((bar) => bar.close));
  if (closeAverage !== null && closeAverage > 0) {
    if (close > closeAverage) bull += 1;
    else if (close < closeAverage) bear += 1;
  }
  const bias: SmartMoneyRead["bias"] =
    bull === bear ? "neutral" : bull > bear ? "buy" : "sell";

  const demand: TargetCandidate[] = [];
  for (const block of smc.orderBlocks) {
    if (block.invalidated || block.kind !== "bullish") continue;
    const price = (block.low + block.high) / 2;
    if (price > close) continue;
    demand.push({
      price,
      low: Math.min(block.low, block.high),
      high: Math.max(block.low, block.high),
      basis: `${block.mitigated ? "tested" : "fresh"} bullish order block`,
    });
  }
  if (range) {
    const oteLow = Math.min(range.oteBuyLow, range.oteBuyHigh);
    const oteHigh = Math.max(range.oteBuyLow, range.oteBuyHigh);
    const price = (oteLow + oteHigh) / 2;
    if (price <= close) {
      demand.push({
        price,
        low: oteLow,
        high: oteHigh,
        basis: "discount OTE band",
      });
    }
    if (range.low <= close) {
      demand.push({
        price: range.low,
        low: range.low,
        high: range.low,
        basis: "dealing-range low",
      });
    }
  }
  const nearestDemand = demand.sort((a, b) => b.price - a.price)[0] ?? null;

  const supply: TargetCandidate[] = [];
  for (const block of smc.orderBlocks) {
    if (block.invalidated || block.kind !== "bearish") continue;
    const price = (block.low + block.high) / 2;
    if (price < close) continue;
    supply.push({
      price,
      low: Math.min(block.low, block.high),
      high: Math.max(block.low, block.high),
      basis: `${block.mitigated ? "tested" : "fresh"} bearish order block`,
    });
  }
  if (range) {
    const oteLow = Math.min(range.oteSellLow, range.oteSellHigh);
    const oteHigh = Math.max(range.oteSellLow, range.oteSellHigh);
    const price = (oteLow + oteHigh) / 2;
    if (price >= close) {
      supply.push({
        price,
        low: oteLow,
        high: oteHigh,
        basis: "premium OTE band",
      });
    }
    if (range.high >= close) {
      supply.push({
        price: range.high,
        low: range.high,
        high: range.high,
        basis: "dealing-range high",
      });
    }
  }
  for (const pool of smc.liquidityPools) {
    if (pool.swept || pool.kind !== "buy-side" || pool.price < close) continue;
    supply.push({
      price: pool.price,
      low: pool.price,
      high: pool.price,
      basis: "buy-side liquidity (equal highs)",
    });
  }
  const nearestSupply = supply.sort((a, b) => a.price - b.price)[0] ?? null;

  const ranges = atr(sorted, 14);
  const atrValue = ranges.at(-1) ?? null;
  const atrFallback = atrValue !== null && atrValue > 0 ? atrValue : close * 0.02;
  const buy: TargetCandidate = nearestDemand ?? {
    price: close - atrFallback,
    low: close - atrFallback * 1.25,
    high: close - atrFallback * 0.75,
    basis: "ATR volatility band",
  };
  const sell: TargetCandidate = nearestSupply ?? {
    price: close + atrFallback * 1.5,
    low: close + atrFallback * 1.25,
    high: close + atrFallback * 1.75,
    basis: "ATR volatility band",
  };

  return {
    level,
    score,
    bias,
    buyTarget: roundPrice(buy.price),
    buyZone: { low: roundPrice(buy.low), high: roundPrice(buy.high) },
    buyBasis: buy.basis,
    sellTarget: roundPrice(sell.price),
    sellZone: { low: roundPrice(sell.low), high: roundPrice(sell.high) },
    sellBasis: sell.basis,
    reasons: reasons.slice(0, 5),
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
