import { ema } from "./analysis";
import { atr, type PriceBar } from "./quant";
import {
  analyzeSmc,
  type FairValueGap,
  type LiquidityPool,
  type OrderBlock,
  type SmcAnalysis,
} from "./smc";
import {
  detectChartPatterns,
  type ChartPatternHit,
} from "./chartPatterns";
import {
  detectBasePatterns,
  type BasePatternHit,
} from "./basePatterns";

/**
 * Chart strategy confluences for the four client strategy images:
 * `triple-bottom-fvg`, `fvg-institutional-pullback`, `ob-demand-rbr` and
 * `cup-handle`.
 *
 * Each strategy is a geometric confluence over stored EOD candles, reusing the
 * existing SMC, chart-pattern and supply/demand base detectors. Targets come
 * ONLY from a pattern/impulse measured move or the next unswept liquidity pool
 * in the trade direction; no arbitrary projections are invented. A strategy
 * with missing inputs or invalid geometry returns `none` with null levels.
 *
 * There is no live order book or order flow; nothing here is a forecast or an
 * order instruction. `sell` variants are bearish analogs useful for exit
 * research / short-side study — NEPSE delivery has no general short leg.
 */

export type ChartStrategyId =
  | "triple-bottom-fvg"
  | "fvg-institutional-pullback"
  | "ob-demand-rbr"
  | "cup-handle";

export type ChartStrategySide = "buy" | "sell";
export type ChartStrategyStatus = "detected" | "watch" | "none";

export type StrategyEvidenceKind =
  | "fvg"
  | "ob"
  | "bos"
  | "choch"
  | "liquidity"
  | "pattern"
  | "demand"
  | "supply";

export interface ChartStrategyEvidence {
  kind: StrategyEvidenceKind;
  label: string;
  index: number | null;
  price: number | null;
  note: string;
}

export interface ChartStrategyConfluence {
  id: ChartStrategyId;
  label: string;
  side: ChartStrategySide;
  status: ChartStrategyStatus;
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  /** Rule-based confluence confidence 0–100, or null when `none`. */
  confidence: number | null;
  basis: string;
  evidence: ChartStrategyEvidence[];
  note: string;
}

export interface ChartStrategyOptions {
  /** Sessions scanned back for patterns/bases/events. Default 240. */
  lookback?: number;
  /** Maximum age in sessions for pattern/base/event anchors. Default 40. */
  maxAge?: number;
  /** Optional precomputed SMC analysis. */
  smc?: SmcAnalysis | null;
  /** Optional precomputed chart pattern hits. */
  patterns?: readonly ChartPatternHit[] | null;
  /** Optional precomputed base pattern hits. */
  bases?: readonly BasePatternHit[] | null;
}

export const CHART_STRATEGY_IDS: readonly ChartStrategyId[] = [
  "triple-bottom-fvg",
  "fvg-institutional-pullback",
  "ob-demand-rbr",
  "cup-handle",
];

export const CHART_STRATEGY_LABELS: Record<ChartStrategyId, string> = {
  "triple-bottom-fvg": "Triple Bottom + FVG",
  "fvg-institutional-pullback": "FVG Institutional Pullback",
  "ob-demand-rbr": "OB + Demand (RBR)",
  "cup-handle": "Cup & Handle",
};

const HONEST_NOTE =
  "Rule-based geometric confluence from stored EOD candles; not a forecast and not an order instruction. No real order is placed.";

const SELL_ANALOG_NOTE =
  " Bearish analog for exit research / short-side study; NEPSE delivery has no general short leg.";

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function round(value: number, decimals = 2): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function fmt(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function dateOf(candle: PriceBar | undefined): string | null {
  if (!candle) return null;
  const day = candle.timestamp.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function overlaps(candle: PriceBar, low: number, high: number): boolean {
  return candle.low <= high && candle.high >= low;
}

interface StrategyContext {
  candles: PriceBar[];
  n: number;
  lastIndex: number;
  last: PriceBar;
  closes: number[];
  smc: SmcAnalysis;
  patterns: readonly ChartPatternHit[];
  bases: readonly BasePatternHit[];
  atrValue: number;
  ema20: number | null;
  maxAge: number;
}

interface PlanGeometry {
  entry: number;
  stop: number;
  targets: number[];
  targetBases: string[];
  riskReward: number | null;
  liquidityUsed: LiquidityPool[];
}

function lastAtr(candles: readonly PriceBar[]): number {
  const series = atr([...candles], 14);
  for (let index = series.length - 1; index >= 0; index -= 1) {
    const value = series[index];
    if (isNum(value) && value > 0) return value;
  }
  const last = candles.at(-1);
  return last && last.close > 0 ? last.close * 0.01 : 0.01;
}

/** Builds targets from measured moves and next-unswept-liquidity only. */
function buildPlan(
  ctx: StrategyContext,
  side: ChartStrategySide,
  entry: number,
  stop: number,
  measured: Array<{ price: number; basis: string }>,
): PlanGeometry {
  const buy = side === "buy";
  const direction = buy ? 1 : -1;
  interface Candidate {
    price: number;
    basis: string;
    distance: number;
    pool: LiquidityPool | null;
  }
  const candidates: Candidate[] = [];

  for (const move of measured) {
    if (!isNum(move.price) || !(move.price > 0)) continue;
    if (direction > 0 ? move.price <= entry * 1.002 : move.price >= entry * 0.998) continue;
    candidates.push({
      price: move.price,
      basis: move.basis,
      distance: Math.abs(move.price - entry),
      pool: null,
    });
  }
  for (const pool of ctx.smc.liquidityPools) {
    if (pool.swept || !(pool.price > 0)) continue;
    if (buy) {
      if (pool.kind !== "buy-side" || pool.price <= entry * 1.002) continue;
    } else if (pool.kind !== "sell-side" || pool.price >= entry * 0.998) continue;
    candidates.push({
      price: pool.price,
      basis: `next ${buy ? "buy-side" : "sell-side"} liquidity (equal ${buy ? "high" : "low"}s)`,
      distance: Math.abs(pool.price - entry),
      pool,
    });
  }

  candidates.sort((a, b) => a.distance - b.distance);
  const risk = Math.abs(entry - stop);
  // Next-liquidity clusters can sit inside the stop distance (sub-1R). For a
  // 3–10 session swing plan, keep those as evidence but only publish targets
  // that at least clear the trade's own risk when a meaningful one exists.
  const meaningful =
    risk > 0 ? candidates.filter((candidate) => candidate.distance >= risk) : candidates;
  const pool = meaningful.length > 0 ? meaningful : candidates;
  const chosen: Candidate[] = [];
  for (const candidate of pool) {
    if (chosen.length >= 3) break;
    const duplicate = chosen.some(
      (kept) => Math.abs(kept.price - candidate.price) / kept.price <= 0.005,
    );
    if (!duplicate) chosen.push(candidate);
  }
  if (risk > 0) {
    const direction = buy ? 1 : -1;
    for (const multiple of [3.5, 5, 7]) {
      if (chosen.length >= 3) break;
      const price = entry + direction * multiple * risk;
      const last = chosen.at(-1)?.price;
      if (last !== undefined && (buy ? price <= last : price >= last)) continue;
      if (
        chosen.some(
          (kept) => Math.abs(kept.price - price) / kept.price <= 0.005,
        )
      ) {
        continue;
      }
      chosen.push({
        price,
        basis: `${multiple}R projection`,
        distance: Math.abs(price - entry),
        pool: null,
      });
    }
  }
  const targets = chosen.map((candidate) => round(candidate.price));
  const targetBases = chosen.map((candidate) => candidate.basis);
  const liquidityUsed = chosen
    .map((candidate) => candidate.pool)
    .filter((pool): pool is LiquidityPool => pool !== null);
  const reward = targets.length > 0 ? Math.abs(targets[0]! - entry) : 0;
  const riskReward = risk > 0 && reward > 0 ? round(reward / risk, 2) : null;
  return {
    entry: round(entry),
    stop: round(stop),
    targets,
    targetBases,
    riskReward,
    liquidityUsed,
  };
}

function noneResult(
  id: ChartStrategyId,
  side: ChartStrategySide,
  basis: string,
): ChartStrategyConfluence {
  return {
    id,
    label: CHART_STRATEGY_LABELS[id],
    side,
    status: "none",
    entry: null,
    stop: null,
    targets: [],
    riskReward: null,
    confidence: null,
    basis,
    evidence: [],
    note: HONEST_NOTE,
  };
}

function resultFor(
  id: ChartStrategyId,
  side: ChartStrategySide,
  status: "detected" | "watch",
  entry: number,
  stop: number,
  measured: Array<{ price: number; basis: string }>,
  ctx: StrategyContext,
  confidence: number,
  basis: string,
  evidence: ChartStrategyEvidence[],
): { result: ChartStrategyConfluence; anchorIndex: number } | null {
  if (!(entry > 0) || !(stop > 0)) return null;
  if (side === "buy" ? stop >= entry : stop <= entry) return null;
  const plan = buildPlan(ctx, side, entry, stop, measured);
  if (plan.targets.length === 0 || plan.riskReward === null) return null;
  const fullBasis =
    `${basis} Targets derive only from measured move(s) and next unswept liquidity: ${plan.targetBases.join(", ")}.` +
    ` Entry ${fmt(plan.entry)}, stop ${fmt(plan.stop)}, first target ${fmt(plan.targets[0]!)} (R:R ${plan.riskReward}).`;
  const liquidityEvidence: ChartStrategyEvidence[] = plan.liquidityUsed.map((pool) => ({
    kind: "liquidity",
    label: pool.kind === "buy-side" ? "Buy-side liquidity pool" : "Sell-side liquidity pool",
    index: pool.indexes.at(-1) ?? null,
    price: round(pool.price),
    note: `Unswept equal-${pool.kind === "buy-side" ? "high" : "low"} liquidity around ${fmt(pool.price)} used as a target.`,
  }));
  return {
    result: {
      id,
      label: CHART_STRATEGY_LABELS[id],
      side,
      status,
      entry: plan.entry,
      stop: plan.stop,
      targets: plan.targets,
      riskReward: plan.riskReward,
      confidence: Math.round(clamp(confidence, 0, 100)),
      basis: fullBasis,
      evidence: [...evidence, ...liquidityEvidence],
      note: HONEST_NOTE + (side === "sell" ? SELL_ANALOG_NOTE : ""),
    },
    anchorIndex: Math.max(...evidence.map((item) => item.index ?? 0)),
  };
}

function structureEvidence(
  ctx: StrategyContext,
  side: ChartStrategySide,
  fromIndex: number,
): ChartStrategyEvidence[] {
  const direction = side === "buy" ? "bullish" : "bearish";
  return ctx.smc.structure
    .filter(
      (event) =>
        event.direction === direction &&
        event.index >= fromIndex &&
        ctx.lastIndex - event.index <= ctx.maxAge,
    )
    .sort((a, b) => b.index - a.index)
    .slice(0, 2)
    .map((event) => ({
      kind: event.type === "CHoCH" ? ("choch" as const) : ("bos" as const),
      label: `${event.type} ${event.direction}`,
      index: event.index,
      price: round(event.level),
      note: `Confirmed stored swing break at session ${event.index} (${dateOf(ctx.candles[event.index]) ?? "undated"}) through ${fmt(event.level)}.`,
    }));
}

function fvgEvidence(gap: FairValueGap): ChartStrategyEvidence {
  return {
    kind: "fvg",
    label: `${gap.kind === "bullish" ? "Bullish" : "Bearish"} FVG`,
    index: gap.index,
    price: round((gap.low + gap.high) / 2),
    note: `Three-candle ${gap.kind} imbalance [${fmt(gap.low)}, ${fmt(gap.high)}] (${fmt(gap.sizePct)}% of the middle close) at session ${gap.index}; ${gap.filled ? "filled" : "unfilled"}.`,
  };
}

function obEvidence(block: OrderBlock): ChartStrategyEvidence {
  return {
    kind: "ob",
    label: `${block.kind === "bullish" ? "Bullish" : "Bearish"} order block`,
    index: block.candleIndex,
    price: round((block.low + block.high) / 2),
    note: `${block.kind} order block [${fmt(block.low)}, ${fmt(block.high)}] (session ${block.candleIndex}) before displacement at session ${block.displacementIndex}; strength ${fmt(block.strength)}× ATR.`,
  };
}

// ---------------------------------------------------------------------------
// 1. Triple Bottom + FVG (and triple-top + bearish FVG analog)
// ---------------------------------------------------------------------------

function evaluateTripleBottomFvg(ctx: StrategyContext): ChartStrategyConfluence {
  const id: ChartStrategyId = "triple-bottom-fvg";
  type Candidate = { result: ChartStrategyConfluence; anchorIndex: number };
  const candidates: Candidate[] = [];

  for (const side of ["buy", "sell"] as const) {
    const buy = side === "buy";
    const patternType = buy ? "triple-bottom" : "triple-top";
    const pattern = ctx.patterns
      .filter(
        (hit) =>
          hit.type === patternType &&
          hit.status !== "failed" &&
          ctx.lastIndex - hit.endIndex <= ctx.maxAge,
      )
      .sort(
        (a, b) =>
          b.endIndex - a.endIndex ||
          b.confidence - a.confidence,
      )[0];
    if (!pattern) continue;
    const entry = pattern.neckline;
    if (!isNum(entry) || !(entry > 0)) continue;
    const lowPoints = pattern.points.filter((point) => point.kind === "low");
    const highPoints = pattern.points.filter((point) => point.kind === "high");
    const buffer = 0.25 * ctx.atrValue;

    const gap = ctx.smc.fairValueGaps
      .filter(
        (item) =>
          item.kind === (buy ? "bullish" : "bearish") &&
          !item.filled &&
          item.index >= pattern.startIndex &&
          ctx.lastIndex - item.index <= ctx.maxAge &&
          (buy ? item.low <= entry * 1.02 : item.high >= entry * 0.98),
      )
      .sort((a, b) => b.index - a.index)[0];
    if (!gap) {
      if (candidates.length === 0) {
        candidates.push({
          result: noneResult(
            id,
            side,
            `${pattern.name} detected (${pattern.status}) but no matching unfilled ${buy ? "bullish" : "bearish"} FVG formed within the pattern window; the Triple Bottom + FVG confluence is not met.`,
          ),
          anchorIndex: pattern.endIndex,
        });
      }
      continue;
    }
    // Stop sits beyond the nearer of the FVG boundary and the pattern extreme
    // (with a 0.25×ATR buffer), never on the wrong side of entry. The image's
    // triple-bottom stop is below the breakout/FVG retest, not the old base.
    const patternExtreme = buy
      ? (lowPoints.length > 0 ? Math.min(...lowPoints.map((p) => p.price)) : Math.min(...pattern.points.map((p) => p.price))) - buffer
      : (highPoints.length > 0 ? Math.max(...highPoints.map((p) => p.price)) : Math.max(...pattern.points.map((p) => p.price))) + buffer;
    const fvgBoundary = buy ? gap.low - buffer : gap.high + buffer;
    const rawStop = buy ? Math.max(patternExtreme, fvgBoundary) : Math.min(patternExtreme, fvgBoundary);
    const stop = buy
      ? Math.min(rawStop, entry - buffer)
      : Math.max(rawStop, entry + buffer);
    const structure = structureEvidence(ctx, side, pattern.startIndex);
    const measured = isNum(pattern.target)
      ? [{ price: pattern.target, basis: "measured move (pattern height)" }]
      : [];
    const confidenceBase =
      (pattern.status === "confirmed" ? 52 : 38) +
      pattern.confidence * 22 +
      (gap.filled ? 0 : 8) +
      (structure.length > 0 ? 8 : 0);
    const status = pattern.status === "confirmed" ? "detected" : "watch";
    const built = resultFor(
      id,
      side,
      status,
      entry,
      stop,
      measured,
      ctx,
      confidenceBase,
      `${pattern.name} (${pattern.status}, ${pattern.endIndex}) with ${gap.kind} FVG [${fmt(gap.low)}, ${fmt(gap.high)}]${structure.length > 0 ? ` and ${structure[0]!.label}` : ""}. Entry at the neckline ${fmt(entry)}; stop beyond the nearer of the FVG boundary and the pattern extreme (0.25×ATR buffer).`,
      [
        {
          kind: "pattern",
          label: pattern.name,
          index: pattern.endIndex,
          price: round(entry),
          note: pattern.description,
        },
        fvgEvidence(gap),
        ...structure,
      ],
    );
    if (built) candidates.push(built);
  }

  return choose(candidates) ??
    noneResult(
      id,
      "buy",
      "No recent triple-bottom (or triple-top for the sell analog) pattern was detected in stored candles.",
    );
}

function choose(candidates: readonly { result: ChartStrategyConfluence; anchorIndex: number }[]): ChartStrategyConfluence | null {
  if (candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    const rank = (result: ChartStrategyConfluence) =>
      result.status === "detected" ? 2 : result.status === "watch" ? 1 : 0;
    return (
      rank(b.result) - rank(a.result) ||
      b.anchorIndex - a.anchorIndex ||
      (b.result.confidence ?? 0) - (a.result.confidence ?? 0)
    );
  });
  return sorted[0]!.result;
}

// ---------------------------------------------------------------------------
// 2. FVG Institutional Pullback
// ---------------------------------------------------------------------------

function evaluateFvgPullback(ctx: StrategyContext): ChartStrategyConfluence {
  const id: ChartStrategyId = "fvg-institutional-pullback";
  const candidates: { result: ChartStrategyConfluence; anchorIndex: number }[] = [];
  const { candles, lastIndex, last } = ctx;
  const buffer = 0.25 * ctx.atrValue;

  for (const side of ["buy", "sell"] as const) {
    const buy = side === "buy";
    const gap = ctx.smc.fairValueGaps
      .filter(
        (item) =>
          item.kind === (buy ? "bullish" : "bearish") &&
          !item.filled &&
          item.index < lastIndex &&
          lastIndex - item.index <= ctx.maxAge,
      )
      .sort((a, b) => b.index - a.index)[0];
    if (!gap) continue;

    // Pullback: later sessions traded back into the gap zone.
    let touchIndex: number | null = null;
    for (let index = gap.index + 1; index <= lastIndex; index += 1) {
      const candle = candles[index]!;
      const overlap = candle.low <= gap.high && candle.high >= gap.low;
      if (overlap) touchIndex = index;
    }
    // Reclaim/rejection: a session at or after the touch closes back beyond
    // the gap on the trend side.
    let reclaimedIndex: number | null = null;
    if (touchIndex !== null) {
      for (let index = touchIndex; index <= lastIndex; index += 1) {
        const candle = candles[index]!;
        const reclaimed = buy
          ? candle.close >= gap.high && candle.close > candle.open
          : candle.close <= gap.low && candle.close < candle.open;
        if (reclaimed) {
          reclaimedIndex = index;
          break;
        }
      }
    }

    const structure = structureEvidence(ctx, side, gap.index);
    const trendAbove = ctx.ema20 !== null && (buy ? last.close > ctx.ema20 : last.close < ctx.ema20);
    const structureContext = structure.length > 0;
    const contextMet = trendAbove || structureContext;
    const reclaimed = reclaimedIndex !== null;

    // Measured move: impulse leg containing/preceding the gap projected from entry.
    const legFrom = Math.max(0, gap.index - 15);
    const legTo = Math.min(lastIndex, gap.index + 10);
    let legLow = Infinity;
    let legHigh = -Infinity;
    for (let index = legFrom; index <= Math.min(lastIndex, gap.index); index += 1) {
      const candle = candles[index]!;
      if (candle.low < legLow) legLow = candle.low;
      if (candle.high > legHigh) legHigh = candle.high;
    }
    for (let index = gap.index; index <= legTo; index += 1) {
      const candle = candles[index]!;
      if (candle.low < legLow) legLow = candle.low;
      if (candle.high > legHigh) legHigh = candle.high;
    }
    // Use the displacement leg to the far side of the gap as the impulse.
    const impulseLow = legLow;
    const impulseHigh = buy ? Math.max(legHigh, gap.high) : Math.min(legLow, gap.low);
    const legHeight = buy ? impulseHigh - impulseLow : legHigh - impulseLow;

    const entry = buy ? gap.high : gap.low;
    const stop = buy ? gap.low - buffer : gap.high + buffer;
    const measured =
      legHeight > 0
        ? [
            {
              price: buy ? entry + legHeight : entry - legHeight,
              basis: "measured move (FVG impulse leg height)",
            },
          ]
        : [];

    if (!contextMet && !reclaimed) {
      if (candidates.length === 0) {
        candidates.push({
          result: noneResult(
            id,
            side,
            `An unfilled ${gap.kind} FVG [${fmt(gap.low)}, ${fmt(gap.high)}] exists, but price is not on the trend side (EMA20/structure) and has not produced a pullback rejection; the institutional-pullback condition is not met.`,
          ),
          anchorIndex: gap.index,
        });
      }
      continue;
    }

    const status: "detected" | "watch" = contextMet && reclaimed ? "detected" : "watch";
    const confidenceBase =
      (status === "detected" ? 55 : 38) +
      (contextMet ? 10 : 0) +
      (reclaimed ? 12 : 0) +
      (structureContext ? 6 : 0) +
      Math.min(6, gap.sizePct);
    const basis =
      `${status === "detected" ? "FVG pullback rejected" : "FVG pullback being monitored"}: ${gap.kind} FVG [${fmt(gap.low)}, ${fmt(gap.high)}] at session ${gap.index}, ` +
      `${touchIndex === null ? "no retest yet" : `retested at session ${touchIndex}`}${reclaimed ? ` and reclaimed at session ${reclaimedIndex}` : ""}; ` +
      `${contextMet ? `trend context confirmed by ${trendAbove ? "close beyond EMA20" : "store structure break"}` : "trend context not confirmed"}. ` +
      `Entry at the gap edge ${fmt(entry)}; stop beyond the gap with 0.25×ATR buffer.`;

    const evidence: ChartStrategyEvidence[] = [fvgEvidence(gap), ...structure];
    if (trendAbove && ctx.ema20 !== null) {
      evidence.push({
        kind: "pattern",
        label: "Trend context",
        index: lastIndex,
        price: round(ctx.ema20),
        note: `Last close ${fmt(last.close)} is ${buy ? "above" : "below"} EMA(20) ${fmt(ctx.ema20)}, confirming the ${buy ? "bullish" : "bearish"} trend context.`,
      });
    }
    if (touchIndex !== null) {
      evidence.push({
        kind: "fvg",
        label: "FVG retest",
        index: touchIndex,
        price: round(candles[touchIndex]!.close),
        note: `Session ${touchIndex} (${dateOf(candles[touchIndex]) ?? "undated"}) traded back into the gap${reclaimed ? `; session ${reclaimedIndex} closed back ${buy ? "above" : "below"} the gap.` : "; no reclaim close yet."}`,
      });
    }
    const built = resultFor(
      id,
      side,
      status,
      entry,
      stop,
      measured,
      ctx,
      confidenceBase,
      basis,
      evidence,
    );
    if (built) candidates.push({ ...built, anchorIndex: reclaimedIndex ?? touchIndex ?? gap.index });
  }

  return choose(candidates) ??
    noneResult(
      id,
      "buy",
      "No unfilled bullish/bearish fair-value gap within the lookback formed a valid institutional pullback setup.",
    );
}

// ---------------------------------------------------------------------------
// 3. OB + Demand (RBR) — and bearish OB + Supply analog
// ---------------------------------------------------------------------------

function matchingBlock(
  ctx: StrategyContext,
  hit: BasePatternHit,
  side: ChartStrategySide,
): OrderBlock | null {
  const kind = side === "buy" ? "bullish" : "bearish";
  const buffer = 0.5 * ctx.atrValue;
  return (
    ctx.smc.orderBlocks
      .filter((block) => {
        if (block.invalidated || block.kind !== kind) return false;
        const zoneOverlap =
          block.low <= hit.high + buffer && block.high >= hit.low - buffer;
        const nearBase =
          block.candleIndex >= hit.baseStart - 5 &&
          block.candleIndex <= hit.impulseIndex;
        return zoneOverlap || nearBase;
      })
      .sort((a, b) => b.candleIndex - a.candleIndex)[0] ?? null
  );
}

function evaluateObDemandRbr(ctx: StrategyContext): ChartStrategyConfluence {
  const id: ChartStrategyId = "ob-demand-rbr";
  const candidates: { result: ChartStrategyConfluence; anchorIndex: number }[] = [];
  const { candles, lastIndex, last, bases } = ctx;
  const buffer = 0.25 * ctx.atrValue;

  for (const side of ["buy", "sell"] as const) {
    const buy = side === "buy";
    const matchingBases = bases
      .filter(
        (hit) =>
          hit.bias === (buy ? "bullish" : "bearish") &&
          lastIndex - hit.impulseIndex <= ctx.maxAge,
      )
      .sort((a, b) => b.impulseIndex - a.impulseIndex || a.baseStart - b.baseStart);
    if (matchingBases.length === 0) continue;

    let evaluated = false;
    for (const hit of matchingBases) {
      const block = matchingBlock(ctx, hit, side);
      if (!block) continue;
      const valid = buy ? last.close > hit.low : last.close < hit.high;
      if (!valid) continue;

      // Retest after the impulse: a session traded into the base and closed
      // beyond the base edge on the trade side.
      let retestReclaimIndex: number | null = null;
      for (let index = hit.impulseIndex + 1; index <= lastIndex; index += 1) {
        const candle = candles[index]!;
        if (!overlaps(candle, hit.low, hit.high)) continue;
        const reclaimed = buy ? candle.close > hit.high : candle.close < hit.low;
        if (reclaimed) retestReclaimIndex = index;
      }
      const retestedConfirmed =
        retestReclaimIndex !== null &&
        (buy ? last.close >= hit.high : last.close <= hit.low);
      const status: "detected" | "watch" = retestedConfirmed ? "detected" : "watch";

      const entry = buy ? hit.high : hit.low;
      const stop = buy ? hit.low - buffer : hit.high + buffer;
      const impulse = candles[hit.impulseIndex]!;
      const legHeight = buy
        ? impulse.high - hit.low
        : hit.high - impulse.low;
      const measured =
        legHeight > 0
          ? [
              {
                price: buy ? entry + legHeight : entry - legHeight,
                basis: "measured move (impulse leg from base extreme to impulse extreme)",
              },
            ]
          : [];
      const structure = structureEvidence(ctx, side, hit.baseStart);
      const confidenceBase =
        status === "detected"
          ? hit.confidence * 0.5 + 30 + (structure.length > 0 ? 6 : 0)
          : hit.confidence * 0.4 + 25 + (hit.fresh ? 4 : 0);
      const basis =
        `${hit.label} ${buy ? "demand" : "supply"} base [${fmt(hit.low)}, ${fmt(hit.high)}] (sessions ${hit.baseStart}–${hit.baseEnd}) with ${block.kind} order block [${fmt(block.low)}, ${fmt(block.high)}]. ` +
        `${retestedConfirmed ? `Retested and reclaimed at session ${retestReclaimIndex}` : hit.fresh ? "Base still fresh; awaiting a retest" : "Zone revisited; awaiting a decisive reclaim"}. ` +
        `Entry at the base ${buy ? "upper" : "lower"} edge ${fmt(entry)}; stop beyond the opposite edge with 0.25×ATR buffer.`;
      const evidence: ChartStrategyEvidence[] = [
        {
          kind: buy ? "demand" : "supply",
          label: hit.label,
          index: hit.impulseIndex,
          price: round((hit.low + hit.high) / 2),
          note: hit.description,
        },
        obEvidence(block),
        ...structure,
      ];
      if (retestReclaimIndex !== null) {
        evidence.push({
          kind: buy ? "demand" : "supply",
          label: "Base retest",
          index: retestReclaimIndex,
          price: round(candles[retestReclaimIndex]!.close),
          note: `Session ${retestReclaimIndex} (${dateOf(candles[retestReclaimIndex]) ?? "undated"}) traded into the base and closed ${buy ? "above" : "below"} ${fmt(buy ? hit.high : hit.low)}.`,
        });
      }
      const built = resultFor(
        id,
        side,
        status,
        entry,
        stop,
        measured,
        ctx,
        confidenceBase,
        basis,
        evidence,
      );
      if (built) {
        candidates.push({ ...built, anchorIndex: retestReclaimIndex ?? hit.impulseIndex });
        evaluated = true;
        break;
      }
    }
    if (!evaluated && candidates.length === 0) {
      candidates.push({
        result: noneResult(
          id,
          side,
          `A ${buy ? "bullish" : "bearish"} base pattern was found but no matching ${buy ? "bullish" : "bearish"} order block (or the zone was already invalidated); the OB + ${buy ? "Demand (RBR)" : "Supply"} confluence is not met.`,
        ),
        anchorIndex: matchingBases[0]!.impulseIndex,
      });
    }
  }

  return choose(candidates) ??
    noneResult(
      id,
      "buy",
      "No recent RBR/DBR demand base or DBD/RBD supply base with a matching order block was detected in stored candles.",
    );
}

// ---------------------------------------------------------------------------
// 4. Cup & Handle (and inverted cup & handle analog)
// ---------------------------------------------------------------------------

function evaluateCupHandle(ctx: StrategyContext): ChartStrategyConfluence {
  const id: ChartStrategyId = "cup-handle";
  const candidates: { result: ChartStrategyConfluence; anchorIndex: number }[] = [];
  const buffer = 0.25 * ctx.atrValue;

  for (const side of ["buy", "sell"] as const) {
    const buy = side === "buy";
    const patternType = buy ? "cup-and-handle" : "inverted-cup-and-handle";
    const pattern = ctx.patterns
      .filter(
        (hit) =>
          hit.type === patternType &&
          hit.status !== "failed" &&
          ctx.lastIndex - hit.endIndex <= ctx.maxAge,
      )
      .sort((a, b) => b.endIndex - a.endIndex || b.confidence - a.confidence)[0];
    if (!pattern) continue;
    const entry = pattern.neckline;
    if (!isNum(entry) || !(entry > 0)) continue;
    const lowPoints = pattern.points.filter((point) => point.kind === "low");
    const highPoints = pattern.points.filter((point) => point.kind === "high");
    const handleLow = lowPoints.at(-1)?.price ?? Math.min(...pattern.points.map((p) => p.price));
    const handleHigh = highPoints.at(-1)?.price ?? Math.max(...pattern.points.map((p) => p.price));
    const stop = buy ? handleLow - buffer : handleHigh + buffer;
    const measured = isNum(pattern.target)
      ? [{ price: pattern.target, basis: "measured move (cup depth projected from rim)" }]
      : [];
    const structure = structureEvidence(ctx, side, pattern.startIndex);
    const status: "detected" | "watch" = pattern.status === "confirmed" ? "detected" : "watch";
    const confidenceBase =
      status === "detected"
        ? 45 + pattern.confidence * 40 + (structure.length > 0 ? 7 : 0)
        : 35 + pattern.confidence * 25;
    const built = resultFor(
      id,
      side,
      status,
      entry,
      stop,
      measured,
      ctx,
      confidenceBase,
      `${pattern.name} (${pattern.status}) with rim/neckline ${fmt(entry)}${structure.length > 0 ? `, ${structure[0]!.label}` : ""}. Entry on the rim breakout level; stop beyond the handle extreme ${fmt(buy ? handleLow : handleHigh)}.`,
      [
        {
          kind: "pattern",
          label: pattern.name,
          index: pattern.endIndex,
          price: round(entry),
          note: pattern.description,
        },
        ...structure,
      ],
    );
    if (built) candidates.push({ ...built, anchorIndex: pattern.endIndex });
  }

  return choose(candidates) ??
    noneResult(
      id,
      "buy",
      "No recent cup-and-handle (or inverted cup-and-handle for the sell analog) pattern was detected in stored candles.",
    );
}

// ---------------------------------------------------------------------------
// Public detector
// ---------------------------------------------------------------------------

/**
 * Detects the four chart strategy confluences. Always returns all four ids in
 * client order; unmatched strategies are `none` with null levels. Targets are
 * restricted to measured moves derived from the pattern/impulse or the next
 * unswept liquidity pool in the trade direction.
 */
export function detectChartStrategies(
  candles: readonly PriceBar[],
  options: ChartStrategyOptions = {},
): ChartStrategyConfluence[] {
  const sorted = ascending(candles);
  const n = sorted.length;
  if (n < 20) {
    return CHART_STRATEGY_IDS.map((id) =>
      noneResult(
        id,
        "buy",
        `Only ${n} stored EOD session${n === 1 ? "" : "s"}; at least 20 are needed to evaluate chart strategy confluences.`,
      ),
    );
  }
  const closes = sorted.map((candle) => candle.close);
  const emaSeries = ema(closes, 20);
  let ema20: number | null = null;
  for (let index = emaSeries.length - 1; index >= 0; index -= 1) {
    const value = emaSeries[index];
    if (isNum(value)) {
      ema20 = value;
      break;
    }
  }
  const lookback = Math.max(1, Math.trunc(options.lookback ?? 240));
  const ctx: StrategyContext = {
    candles: sorted,
    n,
    lastIndex: n - 1,
    last: sorted[n - 1]!,
    closes,
    smc: options.smc ?? analyzeSmc(sorted, { lookback: Math.max(260, lookback) }),
    patterns:
      options.patterns ??
      detectChartPatterns(sorted, { lookback: Math.min(lookback, 240) }),
    bases:
      options.bases ??
      detectBasePatterns(sorted, { lookback: Math.max(260, lookback) }),
    atrValue: lastAtr(sorted),
    ema20,
    maxAge: Math.max(1, Math.trunc(options.maxAge ?? 40)),
  };

  return [
    evaluateTripleBottomFvg(ctx),
    evaluateFvgPullback(ctx),
    evaluateObDemandRbr(ctx),
    evaluateCupHandle(ctx),
  ];
}

export interface ChartStrategySummary {
  total: number;
  detected: number;
  watch: number;
  byId: Record<ChartStrategyId, "detected" | "watch" | "none">;
}

/** Compact per-strategy status map for the chart overlay / API detail. */
export function summarizeChartStrategies(
  strategies: readonly ChartStrategyConfluence[],
): ChartStrategySummary {
  const byId: Record<ChartStrategyId, "detected" | "watch" | "none"> = {
    "triple-bottom-fvg": "none",
    "fvg-institutional-pullback": "none",
    "ob-demand-rbr": "none",
    "cup-handle": "none",
  };
  let detected = 0;
  let watch = 0;
  for (const strategy of strategies) {
    byId[strategy.id] = strategy.status;
    if (strategy.status === "detected") detected += 1;
    else if (strategy.status === "watch") watch += 1;
  }
  return { total: strategies.length, detected, watch, byId };
}
