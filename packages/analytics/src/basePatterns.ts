import { atr, type PriceBar } from "./quant";

/**
 * Supply / Demand base patterns — RBR, DBR, DBD and RBD — from stored EOD
 * candles only.
 *
 * Definitions used here (documented so callers can audit them):
 * - **Base**: a tight range of `minBase..maxBase` sessions immediately before
 *   the impulse. The whole base's high−low width must be at most
 *   `baseRangeAtr` (default 1.5) × ATR14 as of the base's last session.
 * - **Prior leg**: the close-to-close move over the `priorLeg` (default 10)
 *   sessions ending at the session before the base. A rally needs a move of at
 *   least `priorLegAtr` (default 1.5) × ATR; a drop the mirror.
 * - **Impulse**: the first session after the base. Its body
 *   |close − open| must be at least `impulseAtr` (default 1.5) × ATR (the ATR
 *   reference is the base's last session, so the impulse does not inflate its
 *   own threshold) and its close must clear the base high (up) or low (down).
 * - **RBR** = prior rally → base → rally impulse (bullish demand continuation).
 *   **DBR** = drop → base → rally impulse (bullish demand reversal).
 *   **DBD** = drop → base → drop impulse (bearish supply continuation).
 *   **RBD** = rally → base → drop impulse (bearish supply reversal).
 * - **Fresh**: no later stored session has traded back into the base zone
 *   (overlap with [low, high]). Freshness legitimately changes as new candles
 *   arrive; all base/impulse geometry uses only candles up to the impulse
 *   session, so there is no look-ahead.
 *
 * Everything is geometric and rule-based. It describes what stored prices did
 * and is not a forecast or an order instruction.
 */

export type BasePatternId = "rbr" | "dbr" | "dbd" | "rbd";
export type BasePatternBias = "bullish" | "bearish";
export type BasePriorLeg = "rally" | "drop";

export interface BasePatternHit {
  /** Pattern id (same value as `pattern`; provided for API detail consumers). */
  id: BasePatternId;
  /** Pattern id. */
  pattern: BasePatternId;
  label: string;
  priorLeg: BasePriorLeg;
  /** First session index of the tight base. */
  baseStart: number;
  /** Last session index of the tight base. */
  baseEnd: number;
  /** First session after the base whose body is the impulse. */
  impulseIndex: number;
  /** Session date (YYYY-MM-DD) of the impulse candle when available. */
  date: string | null;
  /** Lowest low of the base zone. */
  low: number;
  /** Highest high of the base zone. */
  high: number;
  /** No later stored session has traded back into the zone. */
  fresh: boolean;
  bias: BasePatternBias;
  /** Rule-based geometric confidence 0–100. */
  confidence: number;
  description: string;
  note: string;
}

export interface BasePatternOptions {
  /** Sessions scanned back from the last candle for impulses. Default 260. */
  lookback?: number;
  /** Minimum base length in sessions. Default 2. */
  minBase?: number;
  /** Maximum base length in sessions. Default 6. */
  maxBase?: number;
  /** Base width ceiling as a multiple of ATR14 at the base end. Default 1.5. */
  baseRangeAtr?: number;
  /** Prior-leg window length in sessions. Default 10. */
  priorLeg?: number;
  /** Prior-leg move threshold as a multiple of ATR. Default 1.5. */
  priorLegAtr?: number;
  /** Impulse body threshold as a multiple of ATR. Default 1.5. */
  impulseAtr?: number;
  /** ATR period. Default 14. */
  atrPeriod?: number;
  /** Maximum hits returned, newest impulse first. Default 12. */
  limit?: number;
}

const MIN_CANDLES = 20;

export const BASE_PATTERN_IDS: readonly BasePatternId[] = ["rbr", "dbr", "dbd", "rbd"];

export const BASE_PATTERN_LABELS: Record<BasePatternId, string> = {
  rbr: "Rally–Base–Rally (RBR)",
  dbr: "Drop–Base–Rally (DBR)",
  dbd: "Drop–Base–Drop (DBD)",
  rbd: "Rally–Base–Drop (RBD)",
};

export function basePatternLabel(id: BasePatternId): string {
  return BASE_PATTERN_LABELS[id];
}

export function basePatternBias(id: BasePatternId): BasePatternBias {
  return id === "rbr" || id === "dbr" ? "bullish" : "bearish";
}

const HONEST_NOTE =
  "Rule-based supply/demand base geometry from stored EOD candles; not a forecast and not an order instruction.";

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

function dateOf(candle: PriceBar | undefined): string | null {
  if (!candle) return null;
  const day = candle.timestamp.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function patternIdFor(priorLeg: BasePriorLeg, impulseUp: boolean): BasePatternId {
  if (impulseUp) return priorLeg === "rally" ? "rbr" : "dbr";
  return priorLeg === "drop" ? "dbd" : "rbd";
}

function formatPrice(value: number): string {
  return value.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

interface BaseCandidate {
  baseStart: number;
  low: number;
  high: number;
  width: number;
}

/** Longest tight base ending at `impulseIndex - 1`, if one exists. */
function findBase(
  candles: readonly PriceBar[],
  impulseIndex: number,
  minBase: number,
  maxBase: number,
  atrRef: number,
  baseRangeAtr: number,
): BaseCandidate | null {
  const longest = Math.min(maxBase, impulseIndex);
  for (let length = longest; length >= minBase; length -= 1) {
    const baseStart = impulseIndex - length;
    if (baseStart < 1) continue;
    let low = Infinity;
    let high = -Infinity;
    for (let index = baseStart; index < impulseIndex; index += 1) {
      const candle = candles[index]!;
      if (candle.low < low) low = candle.low;
      if (candle.high > high) high = candle.high;
    }
    const width = high - low;
    if (!(width >= 0) || width > baseRangeAtr * atrRef) continue;
    return { baseStart, low, high, width };
  }
  return null;
}

function priorLegFor(
  candles: readonly PriceBar[],
  baseStart: number,
  priorLegPeriod: number,
  atrRef: number,
  priorLegAtr: number,
): { leg: BasePriorLeg; move: number; sessions: number } | null {
  const endIndex = baseStart - 1;
  if (endIndex < 1) return null;
  const startIndex = Math.max(0, endIndex - priorLegPeriod);
  const sessions = endIndex - startIndex;
  if (sessions < 2) return null;
  const startClose = candles[startIndex]!.close;
  const endClose = candles[endIndex]!.close;
  if (!(startClose > 0)) return null;
  const move = endClose - startClose;
  const threshold = priorLegAtr * atrRef;
  if (move >= threshold && move > 0) return { leg: "rally", move, sessions };
  if (move <= -threshold && move < 0) return { leg: "drop", move, sessions };
  return null;
}

function isFreshAfter(
  candles: readonly PriceBar[],
  impulseIndex: number,
  low: number,
  high: number,
): boolean {
  for (let index = impulseIndex + 1; index < candles.length; index += 1) {
    const candle = candles[index]!;
    if (candle.low <= high && candle.high >= low) return false;
  }
  return true;
}

/**
 * Detects RBR/DBR/DBD/RBD base patterns over stored EOD candles. Hits are
 * returned newest impulse first. Insufficient candles or no qualifying
 * base/leg/impulse return an empty list.
 */
export function detectBasePatterns(
  candles: readonly PriceBar[],
  options: BasePatternOptions = {},
): BasePatternHit[] {
  const sorted = ascending(candles);
  const n = sorted.length;
  if (n < MIN_CANDLES) return [];
  const atrPeriod = Math.max(2, Math.trunc(options.atrPeriod ?? 14));
  const lookback = Math.max(1, Math.trunc(options.lookback ?? 260));
  const minBase = Math.max(1, Math.trunc(options.minBase ?? 2));
  const maxBase = Math.max(minBase, Math.trunc(options.maxBase ?? 6));
  const baseRangeAtr = options.baseRangeAtr ?? 1.5;
  const priorLegPeriod = Math.max(2, Math.trunc(options.priorLeg ?? 10));
  const priorLegAtr = options.priorLegAtr ?? 1.5;
  const impulseAtr = options.impulseAtr ?? 1.5;
  const limit = Math.max(0, Math.trunc(options.limit ?? 12));
  if (limit === 0) return [];
  const ranges = atr(sorted, atrPeriod);
  const out: BasePatternHit[] = [];
  const firstImpulse = Math.max(atrPeriod + 1, n - lookback);

  for (let impulseIndex = n - 1; impulseIndex >= firstImpulse; impulseIndex -= 1) {
    const atrRef = ranges[impulseIndex - 1];
    if (!isNum(atrRef) || atrRef <= 0) continue;
    const impulse = sorted[impulseIndex]!;
    const body = Math.abs(impulse.close - impulse.open);
    if (body <= 0 || body < impulseAtr * atrRef) continue;
    const impulseUp = impulse.close > impulse.open;
    const base = findBase(
      sorted,
      impulseIndex,
      minBase,
      maxBase,
      atrRef,
      baseRangeAtr,
    );
    if (!base) continue;
    if (impulseUp ? impulse.close <= base.high : impulse.close >= base.low) continue;
    const prior = priorLegFor(
      sorted,
      base.baseStart,
      priorLegPeriod,
      atrRef,
      priorLegAtr,
    );
    if (!prior) continue;

    const pattern = patternIdFor(prior.leg, impulseUp);
    const fresh = isFreshAfter(sorted, impulseIndex, base.low, base.high);
    const impulseStrength = body / atrRef;
    const baseTightness = base.width / atrRef;
    const legStrength = Math.abs(prior.move) / atrRef;
    const confidence = Math.round(
      clamp(
        48 +
          Math.min(18, (impulseStrength - impulseAtr) * 10) +
          Math.max(0, Math.min(12, (baseRangeAtr - baseTightness) * 8)) +
          Math.min(10, (legStrength - priorLegAtr) * 4) +
          (fresh ? 10 : 0),
        35,
        92,
      ),
    );
    out.push({
      id: pattern,
      pattern,
      label: BASE_PATTERN_LABELS[pattern],
      priorLeg: prior.leg,
      baseStart: base.baseStart,
      baseEnd: impulseIndex - 1,
      impulseIndex,
      date: dateOf(impulse),
      low: round(base.low),
      high: round(base.high),
      fresh,
      bias: basePatternBias(pattern),
      confidence,
      description: `Prior ${prior.leg} moved ${formatPrice(Math.abs(prior.move))} over ${prior.sessions} sessions; ${impulseIndex - base.baseStart}-session tight base [${formatPrice(base.low)}, ${formatPrice(base.high)}] (${baseTightness.toFixed(2)}× ATR wide) followed by a ${impulseUp ? "bullish" : "bearish"} impulse body of ${formatPrice(body)} (${impulseStrength.toFixed(2)}× ATR) closing beyond the base; ${fresh ? "zone remains fresh" : "zone has since been revisited"}.`,
      note: HONEST_NOTE,
    });
    if (out.length >= limit) break;
  }
  return out;
}

export interface BasePatternSummary {
  total: number;
  bullish: number;
  bearish: number;
  fresh: number;
  byPattern: Record<BasePatternId, number>;
}

/** Counts for the Decision detail `supplyDemandBases` list. */
export function summarizeBasePatterns(
  hits: readonly BasePatternHit[],
): BasePatternSummary {
  const byPattern: Record<BasePatternId, number> = { rbr: 0, dbr: 0, dbd: 0, rbd: 0 };
  let bullish = 0;
  let bearish = 0;
  let fresh = 0;
  for (const hit of hits) {
    byPattern[hit.pattern] += 1;
    if (hit.bias === "bullish") bullish += 1;
    else bearish += 1;
    if (hit.fresh) fresh += 1;
  }
  return { total: hits.length, bullish, bearish, fresh, byPattern };
}
