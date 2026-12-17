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
  | "rounding-bottom"
  | "rectangle"
  | "ascending-channel"
  | "descending-channel"
  | "high-tight-flag"
  | "flat-base"
  | "three-weeks-tight"
  | "breakaway-gap"
  | "runaway-gap"
  | "exhaustion-gap"
  | "gap-up"
  | "gap-down"
  | "v-top"
  | "v-bottom"
  | "diamond-top"
  | "diamond-bottom"
  | "ascending-broadening-wedge"
  | "descending-broadening-wedge"
  | "right-angled-ascending-broadening"
  | "right-angled-descending-broadening"
  | "big-w"
  | "big-m"
  | "three-rising-valleys"
  | "three-falling-peaks"
  | "measured-move"
  | "island-reversal";

export type ChartPatternCategory = "reversal" | "continuation" | "neutral" | "gap";
export type ChartPatternBias = "bullish" | "bearish" | "neutral";
export type ChartPatternStatus = "forming" | "confirmed" | "failed";

/** Coarse gap classification from trend, volume and location at the gap bar. */
export type GapKind = "breakaway" | "runaway" | "exhaustion" | "common";
export type GapDirection = "up" | "down";

/**
 * A standalone gap event. Gaps are session events rather than pivot geometry,
 * so their full classification is exposed here in addition to the matching
 * `ChartPatternHit` entries that `detectChartPatterns` emits.
 */
export interface ChartGap {
  /** Session that gapped away from the prior bar. */
  index: number;
  direction: GapDirection;
  kind: GapKind;
  /** ChartPatternType the gap maps to ("breakaway-gap", "gap-up", …). */
  type: ChartPatternType;
  label: string;
  bias: ChartPatternBias;
  /** Bottom and top of the unfilled gap zone; gapLow < gapHigh. */
  gapLow: number;
  gapHigh: number;
  /** Gap zone height as a percentage of the prior close. */
  sizePct: number;
  /** Session volume divided by the average of the prior sessions. */
  volumeRatio: number;
  /** Prior 20-session close-to-close change, in percent. */
  trendPct: number;
  /** First later session that traded back through the whole gap zone. */
  fillIndex: number | null;
  filled: boolean;
  description: string;
}

export interface GapOptions {
  /** Sessions scanned back from the last candle. Default 240. */
  lookback?: number;
  /** Minimum gap height as a percentage of the prior close. Default 0.5. */
  minGapPct?: number;
  /** Sessions used for the prior average volume. Default 20. */
  volumeWindow?: number;
}

/** Categories used by the reference library; "bilateral" is a two-sided range. */
export type PatternLibraryCategory = "reversal" | "bilateral" | "continuation" | "gap";

export interface PatternLibraryEntry {
  id: string;
  /** Present when the detector emits a ChartPatternHit for this pattern. */
  type?: ChartPatternType;
  name: string;
  category: PatternLibraryCategory;
  bias: ChartPatternBias;
  /** True when the analytics package actually detects this formation. */
  detected: boolean;
  description: string;
  howDetected: string;
}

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
  /**
   * Also emit standalone gap events as ChartPatternHit entries. Off by default:
   * gaps are events, not pivot geometry, so `detectGaps` is the primary result
   * and existing pattern/setup consumers are not flooded with gap hits.
   */
  includeGaps?: boolean;
  /** Minimum gap height as a percentage of the prior close. Default 0.5. */
  minGapPct?: number;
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
  rectangle: "Rectangle (range box)",
  "ascending-channel": "Ascending channel",
  "descending-channel": "Descending channel",
  "high-tight-flag": "High tight flag",
  "flat-base": "Flat base",
  "three-weeks-tight": "Three weeks tight",
  "breakaway-gap": "Breakaway gap",
  "runaway-gap": "Runaway gap",
  "exhaustion-gap": "Exhaustion gap",
  "gap-up": "Gap up",
  "gap-down": "Gap down",
  "v-top": "V top",
  "v-bottom": "V bottom",
  "diamond-top": "Diamond top",
  "diamond-bottom": "Diamond bottom",
  "ascending-broadening-wedge": "Ascending broadening wedge",
  "descending-broadening-wedge": "Descending broadening wedge",
  "right-angled-ascending-broadening": "Right-angled ascending broadening",
  "right-angled-descending-broadening": "Right-angled descending broadening",
  "big-w": "Big W",
  "big-m": "Big M",
  "three-rising-valleys": "Three rising valleys",
  "three-falling-peaks": "Three falling peaks",
  "measured-move": "Measured move",
  "island-reversal": "Island reversal",
};

interface LibrarySeed {
  id: string;
  name: string;
  category: PatternLibraryCategory;
  bias: ChartPatternBias;
  description: string;
  howDetected: string;
}

const LIBRARY_SEEDS: readonly LibrarySeed[] = [
  {
    id: "double-top",
    name: "Double top (M)",
    category: "reversal",
    bias: "bearish",
    description: "Two swing highs at nearly the same price with a trough between; a close below the trough confirms.",
    howDetected: "Two consecutive confirmed swing highs within tolerance, a lower trough between them, and 2–60% depth.",
  },
  {
    id: "double-bottom",
    name: "Double bottom (W)",
    category: "reversal",
    bias: "bullish",
    description: "Two swing lows at nearly the same price with a peak between; a close above the peak confirms.",
    howDetected: "Two consecutive confirmed swing lows within tolerance, a higher peak between them, and 2–60% depth.",
  },
  {
    id: "triple-top",
    name: "Triple top",
    category: "reversal",
    bias: "bearish",
    description: "Three swing highs rejecting the same level; a close below the intervening troughs confirms.",
    howDetected: "Three consecutive confirmed swing highs within tolerance and at least two intervening troughs.",
  },
  {
    id: "triple-bottom",
    name: "Triple bottom",
    category: "reversal",
    bias: "bullish",
    description: "Three swing lows defended at the same level; a close above the intervening peaks confirms.",
    howDetected: "Three consecutive confirmed swing lows within tolerance and at least two intervening peaks.",
  },
  {
    id: "head-and-shoulders",
    name: "Head and shoulders",
    category: "reversal",
    bias: "bearish",
    description: "Left shoulder, higher head, right shoulder above a neckline joining the two troughs.",
    howDetected: "Three confirmed swing highs with the middle highest, matching shoulders within tolerance and comparable troughs.",
  },
  {
    id: "inverse-head-and-shoulders",
    name: "Inverse head and shoulders",
    category: "reversal",
    bias: "bullish",
    description: "Mirror of head and shoulders: lower head between two similar shoulders above a neckline.",
    howDetected: "Three confirmed swing lows with the middle lowest, matching shoulders within tolerance and comparable peaks.",
  },
  {
    id: "ascending-triangle",
    name: "Ascending triangle",
    category: "continuation",
    bias: "bullish",
    description: "Flat resistance with rising support; a close above the flat line confirms.",
    howDetected: "Least-squares line through recent swing highs is flat while the line through swing lows rises.",
  },
  {
    id: "descending-triangle",
    name: "Descending triangle",
    category: "continuation",
    bias: "bearish",
    description: "Flat support with falling resistance; a close below the flat line confirms.",
    howDetected: "Least-squares line through recent swing lows is flat while the line through swing highs falls.",
  },
  {
    id: "symmetrical-triangle",
    name: "Symmetrical triangle",
    category: "bilateral",
    bias: "neutral",
    description: "Falling highs and rising lows converging toward an apex; direction is decided by the break.",
    howDetected: "Fitted high boundary falls while the fitted low boundary rises, with at least three touches each side.",
  },
  {
    id: "rising-wedge",
    name: "Rising wedge",
    category: "reversal",
    bias: "bearish",
    description: "Both boundaries rise, but support rises faster than resistance so the range narrows.",
    howDetected: "Both fitted boundaries rise and the low boundary rises faster than the high boundary.",
  },
  {
    id: "falling-wedge",
    name: "Falling wedge",
    category: "reversal",
    bias: "bullish",
    description: "Both boundaries fall, but resistance falls faster than support so the range narrows.",
    howDetected: "Both fitted boundaries fall and the high boundary falls faster than the low boundary.",
  },
  {
    id: "broadening-triangle",
    name: "Broadening triangle",
    category: "bilateral",
    bias: "neutral",
    description: "Highs rise while lows fall, so the range widens and direction is decided by the break.",
    howDetected: "Fitted high boundary rises while the fitted low boundary falls, with at least three touches each side.",
  },
  {
    id: "bull-flag",
    name: "Bull flag",
    category: "continuation",
    bias: "bullish",
    description: "A sharp rally followed by a tight, shallow consolidation channel.",
    howDetected: "A 5–20 session pole rising at least 6% followed by a 4–15 session tight channel near the pole top.",
  },
  {
    id: "bear-flag",
    name: "Bear flag",
    category: "continuation",
    bias: "bearish",
    description: "A sharp drop followed by a tight, shallow consolidation channel.",
    howDetected: "A 5–20 session pole falling at least 6% followed by a 4–15 session tight channel near the pole low.",
  },
  {
    id: "bull-pennant",
    name: "Bull pennant",
    category: "continuation",
    bias: "bullish",
    description: "A short flag after a rally whose consolidation itself converges.",
    howDetected: "Bull flag geometry whose second half is at most 60% as wide as its first half.",
  },
  {
    id: "bear-pennant",
    name: "Bear pennant",
    category: "continuation",
    bias: "bearish",
    description: "A short flag after a drop whose consolidation itself converges.",
    howDetected: "Bear flag geometry whose second half is at most 60% as wide as its first half.",
  },
  {
    id: "cup-and-handle",
    name: "Cup and handle",
    category: "continuation",
    bias: "bullish",
    description: "A rounded base between comparable rims followed by a shallow handle; breakout above the rim confirms.",
    howDetected: "Comparable left and right rims, a rounded base at least 10% deep, and a handle holding above the midpoint.",
  },
  {
    id: "inverted-cup-and-handle",
    name: "Inverted cup and handle",
    category: "reversal",
    bias: "bearish",
    description: "A rounded top with a small bounce; a close below the rims confirms.",
    howDetected: "A rounded top at least 10% above comparable rims followed by a handle that fails to reclaim half the drop.",
  },
  {
    id: "rounding-top",
    name: "Rounding top",
    category: "reversal",
    bias: "bearish",
    description: "A gradual dome above comparable left and right rims; a close below the rims confirms.",
    howDetected: "Left and right thirds have similar mean closes with a middle high at least 4% above them.",
  },
  {
    id: "rounding-bottom",
    name: "Rounding bottom",
    category: "reversal",
    bias: "bullish",
    description: "A gradual saucer low between comparable rims; a close above the rims confirms.",
    howDetected: "Left and right thirds have similar mean closes with a middle low at least 4% below them.",
  },
  {
    id: "rectangle",
    name: "Rectangle (range box)",
    category: "bilateral",
    bias: "neutral",
    description: "Price oscillates between horizontal support and resistance, each tested at least twice; the box edge that breaks decides direction.",
    howDetected: "At least two confirmed highs within tolerance of a common resistance and two confirmed lows near a common support, interleaved in time, with a 2.5–40% range.",
  },
  {
    id: "ascending-channel",
    name: "Ascending channel",
    category: "bilateral",
    bias: "neutral",
    description: "Parallel rising support and resistance; a close outside either boundary decides direction.",
    howDetected: "Three or more swing highs and lows whose least-squares lines have matching positive slopes and a roughly constant height.",
  },
  {
    id: "descending-channel",
    name: "Descending channel",
    category: "bilateral",
    bias: "neutral",
    description: "Parallel falling support and resistance; a close outside either boundary decides direction.",
    howDetected: "Three or more swing highs and lows whose least-squares lines have matching negative slopes and a roughly constant height.",
  },
  {
    id: "high-tight-flag",
    name: "High tight flag",
    category: "continuation",
    bias: "bullish",
    description: "A strong rally followed by a very tight, shallow flag near the high; measured move is the pole height.",
    howDetected: "A pole of at least 15% over 5–30 sessions, then a 5–25 session flag in the top 20% of the pole with range at most 8% of price and 20% of the pole.",
  },
  {
    id: "flat-base",
    name: "Flat base",
    category: "continuation",
    bias: "bullish",
    description: "A tight sideways range after an advance, near the prior high; measured move is the base height.",
    howDetected: "A 15–30 session base with at most 8% high-low range after a 12%+ advance within 5% of the prior 60-session high, with at least two touches each edge.",
  },
  {
    id: "three-weeks-tight",
    name: "Three weeks tight",
    category: "continuation",
    bias: "bullish",
    description: "Fifteen sessions whose closes stay within a very tight band after an advance; breakout above the band confirms.",
    howDetected: "A 15-session window with close spread at most 2% of the mean and high-low range at most 7%, after an 8%+ advance from the prior 40-session low.",
  },
  {
    id: "breakaway-gap",
    name: "Breakaway gap",
    category: "gap",
    bias: "neutral",
    description: "A gap out of a sideways range on heavy volume that clears the prior 20-session extreme in the gap direction; direction follows the gap.",
    howDetected: "Detected by detectGaps: gap of at least 0.5% with a prior 20-session trend within ±5%, a close beyond the prior 20-session high/low and volume at least 1.5× average.",
  },
  {
    id: "runaway-gap",
    name: "Runaway gap",
    category: "gap",
    bias: "neutral",
    description: "A gap in the direction of an established trend, away from a base and before an extended climax; direction follows the gap.",
    howDetected: "Detected by detectGaps: gap after a 5–12% prior 20-session trend in the same direction on at least average volume.",
  },
  {
    id: "exhaustion-gap",
    name: "Exhaustion gap",
    category: "gap",
    bias: "neutral",
    description: "A gap after an already extended trend on heavy volume; the gap bar is a possible climax, not a prediction that price reverses.",
    howDetected: "Detected by detectGaps: gap after a prior 20-session trend of at least 12% in the gap direction with volume at least 1.5× average.",
  },
  {
    id: "gap-up",
    name: "Gap up",
    category: "gap",
    bias: "bullish",
    description: "Any session whose low is above the prior session's high, when it is not classified as breakaway, runaway or exhaustion.",
    howDetected: "Detected by detectGaps: low above the prior high by at least the minimum gap percentage; classified as common if trend and volume are unremarkable.",
  },
  {
    id: "gap-down",
    name: "Gap down",
    category: "gap",
    bias: "bearish",
    description: "Any session whose high is below the prior session's low, when it is not classified as breakaway, runaway or exhaustion.",
    howDetected: "Detected by detectGaps: high below the prior low by at least the minimum gap percentage; classified as common if trend and volume are unremarkable.",
  },
  {
    id: "v-top",
    name: "V top",
    category: "reversal",
    bias: "bearish",
    description: "A sharp rally to a single peak followed by a sharp fall of similar speed; a close below the right trough confirms, measured move equals the V depth.",
    howDetected: "Confirmed high between two confirmed lows, both legs at least 8% and at least 0.8% per session, with comparable leg depth and 3–25 sessions per leg.",
  },
  {
    id: "v-bottom",
    name: "V bottom",
    category: "reversal",
    bias: "bullish",
    description: "A sharp fall to a single trough followed by a sharp rally of similar speed; a close above the right peak confirms, measured move equals the V depth.",
    howDetected: "Confirmed low between two confirmed highs, both legs at least 8% and at least 0.8% per session, with comparable leg depth and 3–25 sessions per leg.",
  },
  {
    id: "diamond-top",
    name: "Diamond top",
    category: "reversal",
    bias: "bearish",
    description: "Broadening then converging range after an advance (approximated from four highs and four lows with an interior peak and trough); breakdown below the right-hand low confirms.",
    howDetected: "Four consecutive confirmed highs with an interior peak and four lows with an interior trough, a wider centre than both ends, contracting right side and a prior 4%+ advance.",
  },
  {
    id: "diamond-bottom",
    name: "Diamond bottom",
    category: "reversal",
    bias: "bullish",
    description: "Broadening then converging range after a decline; breakout above the right-hand high confirms.",
    howDetected: "Same broadening-then-converging pivot geometry as a diamond top but with a prior 4%+ decline, breaking upward.",
  },
  {
    id: "ascending-broadening-wedge",
    name: "Ascending broadening wedge",
    category: "reversal",
    bias: "bearish",
    description: "Both boundaries rise, but highs accelerate faster than lows so the range widens upward; a close below the lower boundary confirms.",
    howDetected: "Fitted highs and lows both rise with the high slope exceeding the low slope by more than the flat tolerance and range expanding toward the right.",
  },
  {
    id: "descending-broadening-wedge",
    name: "Descending broadening wedge",
    category: "reversal",
    bias: "bullish",
    description: "Both boundaries fall, but lows accelerate faster than highs so the range widens downward; a close above the upper boundary confirms.",
    howDetected: "Fitted highs and lows both fall with the low slope below the high slope by more than the flat tolerance and range expanding toward the right.",
  },
  {
    id: "right-angled-ascending-broadening",
    name: "Right-angled ascending broadening",
    category: "reversal",
    bias: "bearish",
    description: "Flat support with rising highs, so the range widens upward like a right triangle; a close below the flat support confirms.",
    howDetected: "Fitted low boundary is flat while the high boundary rises and the range expands.",
  },
  {
    id: "right-angled-descending-broadening",
    name: "Right-angled descending broadening",
    category: "reversal",
    bias: "bullish",
    description: "Flat resistance with falling lows, so the range widens downward; a close above the flat resistance confirms.",
    howDetected: "Fitted high boundary is flat while the low boundary falls and the range expands.",
  },
  {
    id: "big-w",
    name: "Big W",
    category: "reversal",
    bias: "bullish",
    description: "A wide, deep double bottom with two nearby lows and a higher middle peak; a close above the peak confirms.",
    howDetected: "Two consecutive confirmed lows 20–140 sessions apart within tolerance, at least 8% below the intervening peak.",
  },
  {
    id: "big-m",
    name: "Big M",
    category: "reversal",
    bias: "bearish",
    description: "A wide, deep double top with two nearby highs and a lower middle trough; a close below the trough confirms.",
    howDetected: "Two consecutive confirmed highs 20–140 sessions apart within tolerance, at least 8% above the intervening trough.",
  },
  {
    id: "three-rising-valleys",
    name: "Three rising valleys",
    category: "reversal",
    bias: "bullish",
    description: "Three higher swing lows beneath a common resistance zone; a close above the intervening peaks confirms.",
    howDetected: "Three consecutive confirmed lows each rising at least 0.5%, two intervening highs within tolerance, and a neckline above the third low.",
  },
  {
    id: "three-falling-peaks",
    name: "Three falling peaks",
    category: "reversal",
    bias: "bearish",
    description: "Three lower swing highs above a common support zone; a close below the intervening troughs confirms.",
    howDetected: "Three consecutive confirmed highs each falling at least 0.5%, two intervening lows within tolerance, and a neckline below the third high.",
  },
  {
    id: "measured-move",
    name: "Measured move",
    category: "continuation",
    bias: "neutral",
    description: "A two-leg continuation: an impulse leg, a partial pullback, then a breakout that projects the measured move from the pullback low/high; direction follows the impulse.",
    howDetected: "Consecutive pivots low-high-low (or high-low-high) with a 6%+ impulse over 4–50 sessions, a 25–75% pullback after a prior trend, entry at the first leg extreme and target one leg from the pullback.",
  },
  {
    id: "island-reversal",
    name: "Island reversal",
    category: "reversal",
    bias: "neutral",
    description: "A cluster of sessions isolated by a gap in and an opposite gap out; an island above prior prices is bearish, an island below them is bullish.",
    howDetected: "One to ten sessions gapped away from the prior bar that then gap back past the island's whole range in the opposite direction; bias comes from the island side.",
  },
  {
    id: "pipe-bottom",
    name: "Pipe bottom",
    category: "reversal",
    bias: "bullish",
    description: "Two steep, nearly equal troughs forming a narrow U-shaped base.",
    howDetected: "Not detected yet — reserved for a later increment rather than approximated from ordinary double bottoms.",
  },
  {
    id: "pipe-top",
    name: "Pipe top",
    category: "reversal",
    bias: "bearish",
    description: "Two steep, nearly equal peaks forming a narrow inverted U-shaped top.",
    howDetected: "Not detected yet — reserved for a later increment rather than approximated from ordinary double tops.",
  },
  {
    id: "horn-bottom",
    name: "Horn bottom",
    category: "reversal",
    bias: "bullish",
    description: "A sharp one-session spike low that immediately recovers, leaving a horn-shaped wick.",
    howDetected: "Not detected yet — the client variant needs tighter session-level definitions than the current pivot geometry.",
  },
  {
    id: "horn-top",
    name: "Horn top",
    category: "reversal",
    bias: "bearish",
    description: "A sharp one-session spike high that immediately reverses, leaving a horn-shaped wick.",
    howDetected: "Not detected yet — the client variant needs tighter session-level definitions than the current pivot geometry.",
  },
  {
    id: "dead-cat-bounce",
    name: "Dead cat bounce",
    category: "continuation",
    bias: "bearish",
    description: "A brief, shallow rally inside a steep decline that fails and resumes lower.",
    howDetected: "Not detected yet — a bounce is horizon-dependent; the pattern library will list it once a non-repainting rule is defined.",
  },
  {
    id: "complex-head-and-shoulders",
    name: "Complex head and shoulders",
    category: "reversal",
    bias: "bearish",
    description: "A head and shoulders with multiple shoulders or a double head.",
    howDetected: "Not detected yet — the single-shoulder head and shoulders detector requires clean pivot spacing.",
  },
  {
    id: "adam-and-eve-double-bottom",
    name: "Adam and Eve double bottom",
    category: "reversal",
    bias: "bullish",
    description: "A double bottom whose first low is sharp and narrow (Adam) and second low is rounded and wide (Eve).",
    howDetected: "Not detected yet — plain double bottoms are detected, but the sharp-versus-rounded trough classification is not implemented.",
  },
  {
    id: "adam-and-eve-double-top",
    name: "Adam and Eve double top",
    category: "reversal",
    bias: "bearish",
    description: "A double top whose first peak is sharp and narrow (Adam) and second peak is rounded and wide (Eve).",
    howDetected: "Not detected yet — plain double tops are detected, but the sharp-versus-rounded peak classification is not implemented.",
  },
];

/** Full client-facing reference catalogue, including patterns not yet detected. */
export const PATTERN_LIBRARY: readonly PatternLibraryEntry[] = LIBRARY_SEEDS.map((seed) => {
  const type = (Object.prototype.hasOwnProperty.call(NAMES, seed.id) ? seed.id : undefined) as
    | ChartPatternType
    | undefined;
  return {
    ...seed,
    ...(type ? { type } : {}),
    name: type ? NAMES[type] : seed.name,
    detected: Boolean(type),
  };
});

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

  // New families scan a bounded trailing window so a 3,000-session series
  // stays linear in the number of symbols; older hits belong to the existing
  // 20 detectors' lookback rules.
  const windowFrom = Math.max(from, sorted.length - 240);
  detectRectangles(sorted, highs, lows, windowFrom, tolerance, out);
  detectChannels(sorted, highs, lows, windowFrom, tolerance, out);
  detectHighTightFlags(sorted, highs, lows, windowFrom, out);
  detectFlatBases(sorted, swings, windowFrom, out);
  detectThreeWeeksTight(sorted, swings, windowFrom, out);
  detectVReversals(sorted, highs, lows, windowFrom, out);
  detectDiamonds(sorted, highs, lows, windowFrom, out);
  detectBigDoubleTops(sorted, highs, lows, windowFrom, tolerance, out);
  detectThreeRisingFalling(sorted, highs, lows, windowFrom, tolerance, out);
  detectMeasuredMoves(sorted, swings, windowFrom, out);
  detectIslandReversals(sorted, windowFrom, out);
  if (options.includeGaps ?? false) {
    for (const gap of detectGaps(sorted, {
      lookback: Math.max(1, sorted.length - windowFrom),
      minGapPct: options.minGapPct ?? 0.5,
    })) {
      out.push(gapToHit(sorted, gap));
    }
  }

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
  const startHigh = at(highFit, startIndex);
  const startLow = at(lowFit, startIndex);
  const endHigh = at(highFit, endIndex);
  const endLow = at(lowFit, endIndex);
  const startHeight = startHigh - startLow;
  const endHeight = endHigh - endLow;
  const diverging =
    endHeight > startHeight * 1.05 && endHeight > tolerancePrice && endHigh > endLow;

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
    if (lowFlat && highSlope > flat && diverging) {
      return {
        type: "right-angled-ascending-broadening",
        bias: "bearish",
        category: "reversal",
        breakDirection: "below",
        description: `Flat support near ${fmt(endLow)} with rising highs near ${fmt(endHigh)}; the range widens upward.`,
      };
    }
    if (highFlat && lowSlope < -flat && diverging) {
      return {
        type: "right-angled-descending-broadening",
        bias: "bullish",
        category: "reversal",
        breakDirection: "above",
        description: `Flat resistance near ${fmt(endHigh)} with falling lows near ${fmt(endLow)}; the range widens downward.`,
      };
    }
    if (
      highSlope > flat &&
      lowSlope > flat &&
      highSlope - lowSlope > flat &&
      diverging
    ) {
      return {
        type: "ascending-broadening-wedge",
        bias: "bearish",
        category: "reversal",
        breakDirection: "below",
        description: `Both boundaries rise, but highs near ${fmt(endHigh)} outpace lows near ${fmt(endLow)} so the range widens upward.`,
      };
    }
    if (
      highSlope < -flat &&
      lowSlope < -flat &&
      lowSlope < highSlope - flat &&
      diverging
    ) {
      return {
        type: "descending-broadening-wedge",
        bias: "bullish",
        category: "reversal",
        breakDirection: "above",
        description: `Both boundaries fall, but lows near ${fmt(endLow)} outpace highs near ${fmt(endHigh)} so the range widens downward.`,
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

function intervalExtremes(
  candles: readonly PriceBar[],
  from: number,
  to: number,
): { high: number; low: number; highIndex: number; lowIndex: number } | null {
  const start = Math.max(0, from);
  const end = Math.min(candles.length - 1, to);
  if (end < start) return null;
  let high = -Infinity;
  let low = Infinity;
  let highIndex = start;
  let lowIndex = start;
  for (let index = start; index <= end; index += 1) {
    const candle = candles[index]!;
    if (candle.high > high) {
      high = candle.high;
      highIndex = index;
    }
    if (candle.low < low) {
      low = candle.low;
      lowIndex = index;
    }
  }
  return { high, low, highIndex, lowIndex };
}

/**
 * Keeps one hit per overlapping time region for the new range/continuation
 * detectors, earliest end first, so appending later sessions never rewrites an
 * earlier hit.
 */
function pushNonOverlapping(out: ChartPatternHit[], candidates: ChartPatternHit[]): void {
  const sorted = [...candidates].sort(
    (a, b) => a.endIndex - b.endIndex || b.confidence - a.confidence || a.type.localeCompare(b.type),
  );
  const kept: ChartPatternHit[] = [];
  for (const hit of sorted) {
    if (kept.some((other) => hit.startIndex <= other.endIndex && other.startIndex <= hit.endIndex)) {
      continue;
    }
    kept.push(hit);
  }
  out.push(...kept);
}

/**
 * Detects price gaps and classifies each from information available at the gap
 * bar (prior trend, prior range location and relative volume). Fill state is
 * reported separately as of the last stored session, so it can evolve without
 * changing the classification. Gaps are events, not forecasts.
 */
export function detectGaps(
  candles: readonly PriceBar[],
  options: GapOptions = {},
): ChartGap[] {
  const sorted = ascending(candles);
  if (sorted.length < 3) return [];
  const lookback = Math.max(1, options.lookback ?? 240);
  const minGapPct = Math.max(0, options.minGapPct ?? 0.5);
  const volumeWindow = Math.max(1, options.volumeWindow ?? 20);
  const from = Math.max(1, sorted.length - lookback);
  const out: ChartGap[] = [];

  for (let index = from; index < sorted.length; index += 1) {
    const current = sorted[index]!;
    const prev = sorted[index - 1]!;
    let direction: GapDirection | null = null;
    let gapLow = 0;
    let gapHigh = 0;
    if (current.low > prev.high) {
      direction = "up";
      gapLow = prev.high;
      gapHigh = current.low;
    } else if (current.high < prev.low) {
      direction = "down";
      gapLow = current.high;
      gapHigh = prev.low;
    }
    if (!direction) continue;
    const zone = gapHigh - gapLow;
    if (!(zone > 0) || !(prev.close > 0)) continue;
    const sizePct = (zone / prev.close) * 100;
    if (sizePct < minGapPct) continue;

    let volumeSum = 0;
    let volumeCount = 0;
    for (let i = Math.max(0, index - volumeWindow); i < index; i += 1) {
      const volume = sorted[i]!.volume;
      if (Number.isFinite(volume) && volume > 0) {
        volumeSum += volume;
        volumeCount += 1;
      }
    }
    const averageVolume = volumeCount > 0 ? volumeSum / volumeCount : 0;
    const volumeRatio =
      averageVolume > 0 && Number.isFinite(current.volume) && current.volume > 0
        ? current.volume / averageVolume
        : 1;

    const trendRefIndex = Math.max(0, index - 1 - 20);
    const trendRef = sorted[trendRefIndex]!;
    const trendPct =
      index - 1 > trendRefIndex && trendRef.close > 0
        ? ((prev.close - trendRef.close) / trendRef.close) * 100
        : 0;

    const prior = intervalExtremes(sorted, Math.max(0, index - 20), index - 1);
    const priorHigh = prior?.high ?? prev.high;
    const priorLow = prior?.low ?? prev.low;
    const clearsUp = current.close > priorHigh;
    const clearsDown = current.close < priorLow;
    const sideways = Math.abs(trendPct) <= 5;

    let kind: GapKind = "common";
    if (direction === "up") {
      if (trendPct >= 12 && volumeRatio >= 1.5) kind = "exhaustion";
      else if (clearsUp && sideways && volumeRatio >= 1.5) kind = "breakaway";
      else if (trendPct >= 5 && volumeRatio >= 0.8) kind = "runaway";
    } else {
      if (trendPct <= -12 && volumeRatio >= 1.5) kind = "exhaustion";
      else if (clearsDown && sideways && volumeRatio >= 1.5) kind = "breakaway";
      else if (trendPct <= -5 && volumeRatio >= 0.8) kind = "runaway";
    }

    const type: ChartPatternType =
      kind === "breakaway"
        ? "breakaway-gap"
        : kind === "runaway"
          ? "runaway-gap"
          : kind === "exhaustion"
            ? "exhaustion-gap"
            : direction === "up"
              ? "gap-up"
              : "gap-down";
    const bias: ChartPatternBias = direction === "up" ? "bullish" : "bearish";

    let fillIndex: number | null = null;
    for (let j = index + 1; j < sorted.length; j += 1) {
      const bar = sorted[j]!;
      if (direction === "up" ? bar.low <= gapLow : bar.high >= gapHigh) {
        fillIndex = j;
        break;
      }
    }

    const context =
      kind === "exhaustion"
        ? `after an extended ${direction === "up" ? "advance" : "decline"} of ${Math.abs(trendPct).toFixed(1)}% on ${volumeRatio.toFixed(1)}× average volume`
        : kind === "breakaway"
          ? `out of a sideways 20-session range on ${volumeRatio.toFixed(1)}× average volume`
          : kind === "runaway"
            ? `in the direction of a ${Math.abs(trendPct).toFixed(1)}% 20-session trend`
            : "without a clear trend or volume extreme";
    const fillText =
      fillIndex === null
        ? "not filled by the last stored session"
        : `filled on ${sorted[fillIndex]!.timestamp.slice(0, 10)}`;
    out.push({
      index,
      direction,
      kind,
      type,
      label: NAMES[type],
      bias,
      gapLow,
      gapHigh,
      sizePct,
      volumeRatio,
      trendPct,
      fillIndex,
      filled: fillIndex !== null,
      description: `Gap ${direction} ${sizePct.toFixed(1)}% (zone ${fmt(gapLow)}–${fmt(gapHigh)}) ${context}; ${fillText}.`,
    });
  }

  return out;
}

function gapToHit(candles: readonly PriceBar[], gap: ChartGap): ChartPatternHit {
  const prev = candles[gap.index - 1]!;
  const current = candles[gap.index]!;
  const up = gap.direction === "up";
  const neckline = up ? gap.gapLow : gap.gapHigh;
  const prior = intervalExtremes(candles, Math.max(0, gap.index - 20), gap.index - 1);
  const priorRange = prior ? prior.high - prior.low : 0;
  const measuredMove = Math.max(priorRange, gap.gapHigh - gap.gapLow);
  const target = up ? neckline + measuredMove : neckline - measuredMove;
  const { status } = patternStatus(
    candles,
    gap.index,
    neckline,
    up ? "above" : "below",
    neckline,
  );
  const points: ChartPatternPoint[] = up
    ? [
        { index: gap.index - 1, price: prev.high, kind: "high" },
        { index: gap.index, price: current.low, kind: "low" },
      ]
    : [
        { index: gap.index - 1, price: prev.low, kind: "low" },
        { index: gap.index, price: current.high, kind: "high" },
      ];
  return {
    type: gap.type,
    name: gap.label,
    category: "gap",
    bias: gap.bias,
    status,
    startIndex: gap.index - 1,
    endIndex: gap.index,
    neckline,
    target,
    confidence: clamp01(
      0.5 + Math.min(0.25, gap.sizePct / 5) + Math.min(0.2, (gap.volumeRatio - 1) * 0.15),
    ),
    points,
    description: gap.description,
  };
}

function detectRectangles(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  if (recentHighs.length < 2 || recentLows.length < 2) return;
  const candidates: ChartPatternHit[] = [];

  for (let hi = 0; hi < recentHighs.length; hi += 1) {
    for (let hj = hi + 1; hj < recentHighs.length; hj += 1) {
      const h1 = recentHighs[hi]!;
      const h2 = recentHighs[hj]!;
      const hGap = h2.index - h1.index;
      if (hGap < 4 || hGap > 100) continue;
      if (relativeDiff(h1.price, h2.price) > tolerance) continue;
      const resistance = (h1.price + h2.price) / 2;

      for (let li = 0; li < recentLows.length; li += 1) {
        for (let lj = li + 1; lj < recentLows.length; lj += 1) {
          const l1 = recentLows[li]!;
          const l2 = recentLows[lj]!;
          const lGap = l2.index - l1.index;
          if (lGap < 4 || lGap > 100) continue;
          if (relativeDiff(l1.price, l2.price) > tolerance) continue;
          const support = (l1.price + l2.price) / 2;
          if (!(support < resistance)) continue;
          const mid = (support + resistance) / 2;
          if (!(mid > 0)) continue;
          const height = resistance - support;
          if (height / mid < 0.025 || height / mid > 0.4) continue;

          const startIndex = Math.min(h1.index, h2.index, l1.index, l2.index);
          const endIndex = Math.max(h1.index, h2.index, l1.index, l2.index);
          if (endIndex - startIndex < 10 || endIndex - startIndex > 130) continue;
          const hMin = Math.min(h1.index, h2.index);
          const hMax = Math.max(h1.index, h2.index);
          const lMin = Math.min(l1.index, l2.index);
          const lMax = Math.max(l1.index, l2.index);
          if (!recentLows.some((low) => low.index > hMin && low.index < hMax)) continue;
          if (!recentHighs.some((high) => high.index > lMin && high.index < lMax)) continue;

          let outside = 0;
          for (let index = startIndex; index <= endIndex; index += 1) {
            const close = candles[index]!.close;
            if (close > resistance * (1 + tolerance) || close < support * (1 - tolerance)) {
              outside += 1;
            }
          }
          if (outside > Math.max(1, Math.floor((endIndex - startIndex + 1) * 0.1))) continue;

          const touchHighs = recentHighs.filter(
            (high) =>
              high.index >= startIndex &&
              high.index <= endIndex &&
              relativeDiff(high.price, resistance) <= tolerance,
          );
          const touchLows = recentLows.filter(
            (low) =>
              low.index >= startIndex &&
              low.index <= endIndex &&
              relativeDiff(low.price, support) <= tolerance,
          );
          if (touchHighs.length < 2 || touchLows.length < 2) continue;

          // The first close outside the box after the last touch decides the
          // break side; an unbroken box stays neutral and defaults upward.
          let breakDirection: "above" | "below" = "above";
          for (let index = endIndex + 1; index < candles.length; index += 1) {
            const close = candles[index]!.close;
            if (close > resistance) {
              breakDirection = "above";
              break;
            }
            if (close < support) {
              breakDirection = "below";
              break;
            }
          }
          const neckline = breakDirection === "above" ? resistance : support;
          const target =
            breakDirection === "above" ? resistance + height : support - height;
          const invalidation = breakDirection === "above" ? support : resistance;
          const { status } = patternStatus(
            candles,
            endIndex,
            neckline,
            breakDirection,
            invalidation,
          );
          const points: ChartPatternPoint[] = [
            ...touchHighs.map(toPoint),
            ...touchLows.map(toPoint),
          ].sort((a, b) => a.index - b.index);
          const equality =
            1 -
            ((touchHighs.reduce((sum, high) => sum + relativeDiff(high.price, resistance), 0) +
              touchLows.reduce((sum, low) => sum + relativeDiff(low.price, support), 0)) /
              (touchHighs.length + touchLows.length)) /
              Math.max(tolerance, 1e-9);
          candidates.push({
            type: "rectangle",
            name: NAMES.rectangle,
            category: "neutral",
            bias: "neutral",
            status,
            startIndex,
            endIndex,
            neckline,
            target,
            confidence: clamp01(
              0.5 +
                Math.max(0, Math.min(1, equality)) * 0.2 +
                Math.min(0.15, height / mid) +
                Math.min(0.1, (touchHighs.length + touchLows.length - 4) * 0.03),
            ),
            points,
            description: `Rectangle between support ${fmt(support)} and resistance ${fmt(resistance)} (${((height / mid) * 100).toFixed(1)}% tall) with ${touchHighs.length} high and ${touchLows.length} low touches; a close outside the box confirms.`,
          });
        }
      }
    }
  }
  pushNonOverlapping(out, candidates);
}

function detectChannels(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const windowFrom = Math.max(from, candles.length - 180);
  const windowHighs = highs.filter((swing) => swing.index >= windowFrom);
  const windowLows = lows.filter((swing) => swing.index >= windowFrom);
  if (windowHighs.length < 3 || windowLows.length < 3) return;
  const price = meanPrice(candles, windowFrom, candles.length - 1);
  if (!(price > 0)) return;
  const flat = Math.max(0.00025, tolerance / 400);
  const endpoints = [...windowHighs, ...windowLows]
    .map((swing) => swing.index)
    .sort((a, b) => a - b)
    .filter((index, position, all) => position === 0 || all[position - 1] !== index);
  const candidates: ChartPatternHit[] = [];

  for (const endpoint of endpoints) {
    // Each endpoint uses only pivots at or before it, so later sessions cannot
    // rewrite an earlier channel hit.
    const recentHighs = windowHighs.filter((swing) => swing.index <= endpoint).slice(-6);
    const recentLows = windowLows.filter((swing) => swing.index <= endpoint).slice(-6);
    if (recentHighs.length < 3 || recentLows.length < 3) continue;
    const highFit = fitLine(
      recentHighs.map((swing) => ({ index: swing.index, price: swing.price })),
    );
    const lowFit = fitLine(
      recentLows.map((swing) => ({ index: swing.index, price: swing.price })),
    );
    if (!highFit || !lowFit) continue;

    const highSlope = highFit.slope / price;
    const lowSlope = lowFit.slope / price;
    const slopeMag = Math.max(Math.abs(highSlope), Math.abs(lowSlope));
    if (!(slopeMag > flat)) continue;
    let type: ChartPatternType | null = null;
    if (highSlope > flat && lowSlope > flat) type = "ascending-channel";
    else if (highSlope < -flat && lowSlope < -flat) type = "descending-channel";
    if (!type) continue;
    if (Math.abs(highSlope - lowSlope) > Math.max(flat * 1.5, slopeMag * 0.35)) continue;

    const startIndex = Math.min(recentHighs[0]!.index, recentLows[0]!.index);
    const endIndex = Math.max(
      recentHighs[recentHighs.length - 1]!.index,
      recentLows[recentLows.length - 1]!.index,
    );
    if (endIndex !== endpoint || endIndex - startIndex < 15) continue;
    const at = (fit: LineFit, index: number): number => fit.intercept + fit.slope * index;
    const highStart = at(highFit, startIndex);
    const lowStart = at(lowFit, startIndex);
    const highEnd = at(highFit, endIndex);
    const lowEnd = at(lowFit, endIndex);
    const startHeight = highStart - lowStart;
    const endHeight = highEnd - lowEnd;
    if (!(startHeight > 0 && endHeight > 0)) continue;
    const height = (startHeight + endHeight) / 2;
    if (height / price < 0.015) continue;
    if (endHeight / startHeight < 0.6 || endHeight / startHeight > 1.6) continue;
    const fitQuality = clamp01((highFit.r2 + lowFit.r2) / 2);
    if (fitQuality < 0.25) continue;

    let breakDirection: "above" | "below" = "above";
    for (let index = endIndex + 1; index < candles.length; index += 1) {
      const close = candles[index]!.close;
      if (close > highEnd) {
        breakDirection = "above";
        break;
      }
      if (close < lowEnd) {
        breakDirection = "below";
        break;
      }
    }
    const neckline = breakDirection === "above" ? highEnd : lowEnd;
    const target = breakDirection === "above" ? neckline + height : neckline - height;
    const invalidation = breakDirection === "above" ? lowEnd : highEnd;
    const { status } = patternStatus(candles, endIndex, neckline, breakDirection, invalidation);
    const touches = clamp01((recentHighs.length + recentLows.length) / 12);
    const parallel = 1 - Math.min(1, Math.abs(highSlope - lowSlope) / Math.max(slopeMag, 1e-9));
    candidates.push({
      type,
      name: NAMES[type],
      category: "neutral",
      bias: "neutral",
      status,
      startIndex,
      endIndex,
      neckline,
      target,
      confidence: clamp01(0.45 + fitQuality * 0.3 + touches * 0.15 + parallel * 0.1),
      points: [...recentHighs.map(toPoint), ...recentLows.map(toPoint)],
      description:
        type === "ascending-channel"
          ? `Parallel rising boundaries near ${fmt(highEnd)} and ${fmt(lowEnd)} (height ${fmt(height)}); a close outside either line decides direction.`
          : `Parallel falling boundaries near ${fmt(highEnd)} and ${fmt(lowEnd)} (height ${fmt(height)}); a close outside either line decides direction.`,
    });
  }
  pushNonOverlapping(out, candidates);
}

function detectHighTightFlags(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  if (recentHighs.length === 0 || recentLows.length === 0) return;
  const candidates: ChartPatternHit[] = [];

  for (const poleHigh of recentHighs) {
    const poleLows = recentLows.filter(
      (low) =>
        low.index < poleHigh.index &&
        poleHigh.index - low.index >= 5 &&
        poleHigh.index - low.index <= 30,
    );
    if (poleLows.length === 0) continue;
    let poleLow = poleLows[0]!;
    for (const low of poleLows) if (low.price < poleLow.price) poleLow = low;
    const poleRange = poleHigh.price - poleLow.price;
    if (!(poleLow.price > 0) || poleRange / poleLow.price < 0.15) continue;

    const flagLows = recentLows.filter(
      (low) =>
        low.index > poleHigh.index &&
        low.index - poleHigh.index >= 5 &&
        low.index - poleHigh.index <= 25,
    );
    if (flagLows.length === 0) continue;
    for (const flagLow of flagLows) {
      const handle = intervalExtremes(candles, poleHigh.index + 1, flagLow.index);
      if (!handle) continue;
    const flagRange = handle.high - handle.low;
    const flagDepth = (poleHigh.price - handle.low) / poleRange;
      if (flagRange / poleHigh.price > 0.08) continue;
      if (flagRange / poleRange > 0.2) continue;
      if (flagDepth > 0.2) continue;
      const firstHandle = candles[poleHigh.index + 1];
      const lastHandle = candles[flagLow.index];
      if (!firstHandle || !lastHandle || !(firstHandle.close > 0)) continue;
      const drift = (lastHandle.close - firstHandle.close) / firstHandle.close;
      if (drift > 0.03 || drift < -0.08) continue;

      const neckline = handle.high;
      const target = neckline + poleRange;
      const { status } = patternStatus(candles, flagLow.index, neckline, "above", handle.low);
      candidates.push({
        type: "high-tight-flag",
        name: NAMES["high-tight-flag"],
        category: "continuation",
        bias: "bullish",
        status,
        startIndex: poleLow.index,
        endIndex: flagLow.index,
        neckline,
        target,
        confidence: clamp01(
          0.55 +
            Math.min(0.2, poleRange / poleLow.price) +
            (1 - flagRange / (poleHigh.price * 0.08)) * 0.15 +
            (1 - flagDepth / 0.2) * 0.1,
        ),
        points: [
          toPoint(poleLow),
          toPoint(poleHigh),
          { index: handle.highIndex, price: handle.high, kind: "high" },
          toPoint(flagLow),
        ],
        description: `A ${((poleRange / poleLow.price) * 100).toFixed(1)}% pole followed by a ${((flagRange / poleHigh.price) * 100).toFixed(1)}% tight flag holding the top ${((1 - flagDepth) * 100).toFixed(0)}% of the move; measured move is the pole height.`,
      });
    }
  }
  pushNonOverlapping(out, candidates);
}

function detectFlatBases(
  candles: readonly PriceBar[],
  swings: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  const firstEnd = Math.max(from + 14, 16);
  const candidates: ChartPatternHit[] = [];
  for (let end = firstEnd; end < n; end += 1) {
    let best: ChartPatternHit | null = null;
    for (const length of [15, 20, 25, 30]) {
      const start = end - length + 1;
      if (start < 1) continue;
      const base = intervalExtremes(candles, start, end);
      if (!base || !(base.high > 0)) continue;
      const range = base.high - base.low;
      if (!(range > 0) || range / base.high > 0.08) continue;
      const prior = intervalExtremes(candles, Math.max(0, start - 60), start - 1);
      if (!prior || !(prior.low > 0)) continue;
      const advance = (base.high - prior.low) / prior.low;
      if (advance < 0.12) continue;
      if (base.high < prior.high * 0.95) continue;
      let highTouches = 0;
      let lowTouches = 0;
      for (let index = start; index <= end; index += 1) {
        const candle = candles[index]!;
        if (candle.high >= base.high - range * 0.15) highTouches += 1;
        if (candle.low <= base.low + range * 0.15) lowTouches += 1;
      }
      if (highTouches < 2 || lowTouches < 2) continue;
      const inside = swings.filter((swing) => swing.index >= start && swing.index <= end);
      if (!inside.some((swing) => swing.type === "high") || !inside.some((swing) => swing.type === "low")) {
        continue;
      }
      const neckline = base.high;
      const target = neckline + range;
      const { status } = patternStatus(candles, end, neckline, "above", base.low);
      const hit: ChartPatternHit = {
        type: "flat-base",
        name: NAMES["flat-base"],
        category: "continuation",
        bias: "bullish",
        status,
        startIndex: start,
        endIndex: end,
        neckline,
        target,
        confidence: clamp01(
          0.5 +
            Math.min(0.2, advance) +
            (1 - range / (base.high * 0.08)) * 0.15 +
            Math.min(0.1, (highTouches + lowTouches) * 0.01),
        ),
        points: [
          { index: base.lowIndex, price: base.low, kind: "low" },
          { index: base.highIndex, price: base.high, kind: "high" },
          ...inside.slice(0, 4).map(toPoint),
        ],
        description: `A tight ${length}-session base (${((range / base.high) * 100).toFixed(1)}% tall) after a ${(advance * 100).toFixed(1)}% advance; a close above ${fmt(neckline)} confirms with measured move equal to the base height.`,
      };
      if (!best || hit.confidence > best.confidence) best = hit;
    }
    if (best) candidates.push(best);
  }
  pushNonOverlapping(out, candidates);
}

function detectThreeWeeksTight(
  candles: readonly PriceBar[],
  swings: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  const firstEnd = Math.max(from, 0) + 14;
  const candidates: ChartPatternHit[] = [];
  for (let end = firstEnd; end < n; end += 1) {
    const start = end - 14;
    if (start < 1) continue;
    const ext = intervalExtremes(candles, start, end);
    if (!ext || !(ext.high > 0)) continue;
    let minClose = Infinity;
    let maxClose = -Infinity;
    let sumClose = 0;
    for (let index = start; index <= end; index += 1) {
      const close = candles[index]!.close;
      if (close < minClose) minClose = close;
      if (close > maxClose) maxClose = close;
      sumClose += close;
    }
    const meanClose = sumClose / 15;
    if (!(meanClose > 0)) continue;
    if ((maxClose - minClose) / meanClose > 0.02) continue;
    if ((ext.high - ext.low) / meanClose > 0.07) continue;
    const prior = intervalExtremes(candles, Math.max(0, start - 40), start - 1);
    if (!prior || !(prior.low > 0)) continue;
    const priorRise = meanClose - prior.low;
    if (priorRise / prior.low < 0.08) continue;
    const neckline = ext.high;
    const target = neckline + priorRise;
    const { status } = patternStatus(candles, end, neckline, "above", ext.low);
    const inside = swings.filter((swing) => swing.index >= start && swing.index <= end);
    candidates.push({
      type: "three-weeks-tight",
      name: NAMES["three-weeks-tight"],
      category: "continuation",
      bias: "bullish",
      status,
      startIndex: start,
      endIndex: end,
      neckline,
      target,
      confidence: clamp01(
        0.5 +
          Math.min(0.2, priorRise / prior.low) +
          (1 - (maxClose - minClose) / (meanClose * 0.02)) * 0.2,
      ),
      points: [
        { index: ext.lowIndex, price: ext.low, kind: "low" },
        { index: ext.highIndex, price: ext.high, kind: "high" },
        ...inside.slice(0, 4).map(toPoint),
      ],
      description: `Fifteen sessions with closes inside a ${(((maxClose - minClose) / meanClose) * 100).toFixed(1)}% band after a ${((priorRise / prior.low) * 100).toFixed(1)}% advance; a close above ${fmt(neckline)} confirms with the prior advance as measured move.`,
    });
  }
  pushNonOverlapping(out, candidates);
}

function detectVReversals(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  if (recentHighs.length === 0 || recentLows.length === 0) return;

  const tops: ChartPatternHit[] = [];
  for (const peak of recentHighs) {
    const left = [...recentLows].reverse().find((low) => low.index < peak.index);
    const right = recentLows.find((low) => low.index > peak.index);
    if (!left || !right) continue;
    const leftGap = peak.index - left.index;
    const rightGap = right.index - peak.index;
    if (leftGap < 3 || leftGap > 25 || rightGap < 3 || rightGap > 25) continue;
    if (!(left.price > 0)) continue;
    const risePct = (peak.price - left.price) / left.price;
    const dropPct = (peak.price - right.price) / peak.price;
    if (risePct < 0.08 || dropPct < 0.08) continue;
    if (risePct / leftGap < 0.008 || dropPct / rightGap < 0.008) continue;
    const ratio = risePct / Math.max(dropPct, 1e-9);
    if (ratio < 0.6 || ratio > 1.7) continue;
    const neckline = right.price;
    const target = neckline - (peak.price - neckline);
    const { status } = patternStatus(candles, right.index, neckline, "below", peak.price);
    const symmetry = 1 - Math.min(1, Math.abs(1 - ratio) / 0.7);
    tops.push({
      type: "v-top",
      name: NAMES["v-top"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: left.index,
      endIndex: right.index,
      neckline,
      target,
      confidence: clamp01(0.5 + Math.min(0.25, (risePct + dropPct) / 2) + symmetry * 0.15),
      points: [toPoint(left), toPoint(peak), toPoint(right)],
      description: `A sharp ${(risePct * 100).toFixed(1)}% rally to ${fmt(peak.price)} reversed by a ${(dropPct * 100).toFixed(1)}% fall; a close below ${fmt(neckline)} confirms with the V depth as measured move.`,
    });
  }
  pushNonOverlapping(out, tops);

  const bottoms: ChartPatternHit[] = [];
  for (const trough of recentLows) {
    const left = [...recentHighs].reverse().find((high) => high.index < trough.index);
    const right = recentHighs.find((high) => high.index > trough.index);
    if (!left || !right) continue;
    const leftGap = trough.index - left.index;
    const rightGap = right.index - trough.index;
    if (leftGap < 3 || leftGap > 25 || rightGap < 3 || rightGap > 25) continue;
    if (!(trough.price > 0)) continue;
    const dropPct = (left.price - trough.price) / left.price;
    const risePct = (right.price - trough.price) / trough.price;
    if (dropPct < 0.08 || risePct < 0.08) continue;
    if (dropPct / leftGap < 0.008 || risePct / rightGap < 0.008) continue;
    const ratio = risePct / Math.max(dropPct, 1e-9);
    if (ratio < 0.6 || ratio > 1.7) continue;
    const neckline = right.price;
    const target = neckline + (neckline - trough.price);
    const { status } = patternStatus(candles, right.index, neckline, "above", trough.price);
    const symmetry = 1 - Math.min(1, Math.abs(1 - ratio) / 0.7);
    bottoms.push({
      type: "v-bottom",
      name: NAMES["v-bottom"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: left.index,
      endIndex: right.index,
      neckline,
      target,
      confidence: clamp01(0.5 + Math.min(0.25, (dropPct + risePct) / 2) + symmetry * 0.15),
      points: [toPoint(left), toPoint(trough), toPoint(right)],
      description: `A sharp ${(dropPct * 100).toFixed(1)}% fall to ${fmt(trough.price)} reversed by a ${(risePct * 100).toFixed(1)}% rally; a close above ${fmt(neckline)} confirms with the V depth as measured move.`,
    });
  }
  pushNonOverlapping(out, bottoms);
}

function detectDiamonds(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  if (recentHighs.length < 4 || recentLows.length < 4) return;
  const candidates: ChartPatternHit[] = [];

  for (let hi = 0; hi + 3 < recentHighs.length; hi += 1) {
    const hg = recentHighs.slice(hi, hi + 4);
    for (let li = 0; li + 3 < recentLows.length; li += 1) {
      const lg = recentLows.slice(li, li + 4);
      if (Math.abs(hg[0]!.index - lg[0]!.index) > 20) continue;
      if (Math.abs(hg[3]!.index - lg[3]!.index) > 20) continue;
      const startIndex = Math.min(hg[0]!.index, lg[0]!.index);
      const endIndex = Math.max(hg[3]!.index, lg[3]!.index);
      const span = endIndex - startIndex;
      if (span < 20 || span > 150) continue;

      let peakPos = 1;
      for (let k = 2; k < 4; k += 1) if (hg[k]!.price > hg[peakPos]!.price) peakPos = k;
      if (peakPos === 0 || peakPos === 3) continue;
      let troughPos = 1;
      for (let k = 2; k < 4; k += 1) if (lg[k]!.price < lg[troughPos]!.price) troughPos = k;
      if (troughPos === 0 || troughPos === 3) continue;
      const peak = hg[peakPos]!;
      const trough = lg[troughPos]!;
      if (Math.abs(peak.index - trough.index) > span * 0.4) continue;
      if (
        hg.some((high) => high !== peak && high.price >= peak.price) ||
        lg.some((low) => low !== trough && low.price <= trough.price)
      ) {
        continue;
      }
      if (!(hg[0]!.price < peak.price && hg[3]!.price < peak.price)) continue;
      if (!(lg[0]!.price > trough.price && lg[3]!.price > trough.price)) continue;
      if (
        peak.index <= startIndex + 3 ||
        peak.index >= endIndex - 3 ||
        trough.index <= startIndex + 3 ||
        trough.index >= endIndex - 3
      ) {
        continue;
      }

      const height = peak.price - trough.price;
      const mid = (peak.price + trough.price) / 2;
      if (!(mid > 0) || height / mid < 0.04 || height / mid > 0.4) continue;
      const startRange = hg[0]!.price - lg[0]!.price;
      const endRange = hg[3]!.price - lg[3]!.price;
      if (!(startRange > 0 && endRange > 0)) continue;
      if (!(height > startRange * 1.15 && height > endRange * 1.15)) continue;
      if (!(endRange < height * 0.8)) continue;

      const trendRef = startIndex - 20;
      if (trendRef < 0) continue;
      const before = candles[trendRef]!.close;
      const atStart = candles[startIndex]!.close;
      if (!(before > 0)) continue;
      const trendPct = (atStart - before) / before;
      const isTop = trendPct >= 0.04;
      const isBottom = trendPct <= -0.04;
      if (!isTop && !isBottom) continue;

      const type: ChartPatternType = isTop ? "diamond-top" : "diamond-bottom";
      const neckline = isTop ? lg[3]!.price : hg[3]!.price;
      const invalidation = isTop ? peak.price : trough.price;
      const breakDirection: "above" | "below" = isTop ? "below" : "above";
      const target = isTop ? neckline - height : neckline + height;
      const { status } = patternStatus(candles, endIndex, neckline, breakDirection, invalidation);
      const peakTroughGap = 1 - Math.min(1, Math.abs(peak.index - trough.index) / (span * 0.4));
      candidates.push({
        type,
        name: NAMES[type],
        category: "reversal",
        bias: isTop ? "bearish" : "bullish",
        status,
        startIndex,
        endIndex,
        neckline,
        target,
        confidence: clamp01(
          0.45 +
            Math.min(0.2, Math.abs(trendPct)) +
            Math.min(0.15, height / mid) +
            peakTroughGap * 0.1 +
            Math.min(0.1, Math.abs(endRange - startRange) / height),
        ),
        points: [...hg, ...lg].sort((a, b) => a.index - b.index).map(toPoint),
        description: `Broadening-then-converging diamond approximation between ${fmt(trough.price)} and ${fmt(peak.price)} after a ${(Math.abs(trendPct) * 100).toFixed(1)}% ${isTop ? "advance" : "decline"}; a close ${isTop ? "below" : "above"} ${fmt(neckline)} confirms with the diamond height as measured move.`,
      });
    }
  }
  pushNonOverlapping(out, candidates);
}

function detectBigDoubleTops(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  const tops: ChartPatternHit[] = [];
  for (let index = 1; index < recentHighs.length; index += 1) {
    const first = recentHighs[index - 1]!;
    const second = recentHighs[index]!;
    const gap = second.index - first.index;
    if (gap < 20 || gap > 140) continue;
    if (relativeDiff(first.price, second.price) > tolerance) continue;
    const between = recentLows.filter((low) => low.index > first.index && low.index < second.index);
    if (between.length === 0) continue;
    const trough = between.reduce((min, low) => (low.price < min.price ? low : min));
    const peak = Math.max(first.price, second.price);
    if (!(peak > 0)) continue;
    const depth = (peak - trough.price) / peak;
    if (depth < 0.08 || depth > 0.7) continue;
    const neckline = trough.price;
    const target = neckline - (peak - neckline);
    const { status } = patternStatus(candles, second.index, neckline, "below", peak);
    tops.push({
      type: "big-m",
      name: NAMES["big-m"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: first.index,
      endIndex: second.index,
      neckline,
      target,
      confidence: clamp01(
        0.55 +
          Math.min(0.2, depth) +
          0.15 * (1 - relativeDiff(first.price, second.price) / tolerance) +
          Math.min(0.1, gap / 1000),
      ),
      points: [toPoint(first), toPoint(trough), toPoint(second)],
      description: `A wide ${gap}-session double top near ${fmt(peak)} with a ${(depth * 100).toFixed(1)}% trough at ${fmt(neckline)}; a close below the trough confirms.`,
    });
  }
  pushNonOverlapping(out, tops);

  const bottoms: ChartPatternHit[] = [];
  for (let index = 1; index < recentLows.length; index += 1) {
    const first = recentLows[index - 1]!;
    const second = recentLows[index]!;
    const gap = second.index - first.index;
    if (gap < 20 || gap > 140) continue;
    if (relativeDiff(first.price, second.price) > tolerance) continue;
    const between = recentHighs.filter((high) => high.index > first.index && high.index < second.index);
    if (between.length === 0) continue;
    const peak = between.reduce((max, high) => (high.price > max.price ? high : max));
    const bottom = Math.min(first.price, second.price);
    if (!(peak.price > 0)) continue;
    const depth = (peak.price - bottom) / peak.price;
    if (depth < 0.08 || depth > 0.7) continue;
    const neckline = peak.price;
    const target = neckline + (neckline - bottom);
    const { status } = patternStatus(candles, second.index, neckline, "above", bottom);
    bottoms.push({
      type: "big-w",
      name: NAMES["big-w"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: first.index,
      endIndex: second.index,
      neckline,
      target,
      confidence: clamp01(
        0.55 +
          Math.min(0.2, depth) +
          0.15 * (1 - relativeDiff(first.price, second.price) / tolerance) +
          Math.min(0.1, gap / 1000),
      ),
      points: [toPoint(first), toPoint(peak), toPoint(second)],
      description: `A wide ${gap}-session double bottom near ${fmt(bottom)} with a ${(depth * 100).toFixed(1)}% peak at ${fmt(neckline)}; a close above the peak confirms.`,
    });
  }
  pushNonOverlapping(out, bottoms);
}

function detectThreeRisingFalling(
  candles: readonly PriceBar[],
  highs: SwingPoint[],
  lows: SwingPoint[],
  from: number,
  tolerance: number,
  out: ChartPatternHit[],
): void {
  const recentHighs = highs.filter((swing) => swing.index >= from);
  const recentLows = lows.filter((swing) => swing.index >= from);
  const minStep = Math.max(0.005, tolerance * 0.2);

  const rising: ChartPatternHit[] = [];
  for (let index = 0; index + 2 < recentLows.length; index += 1) {
    const l1 = recentLows[index]!;
    const l2 = recentLows[index + 1]!;
    const l3 = recentLows[index + 2]!;
    if (l2.index - l1.index < 4 || l3.index - l2.index < 4) continue;
    if (l3.index - l1.index > 140) continue;
    if (!(l1.price > 0 && l2.price > 0)) continue;
    const rise1 = (l2.price - l1.price) / l1.price;
    const rise2 = (l3.price - l2.price) / l2.price;
    if (rise1 < minStep || rise2 < minStep) continue;
    const h1s = recentHighs.filter((high) => high.index > l1.index && high.index < l2.index);
    const h2s = recentHighs.filter((high) => high.index > l2.index && high.index < l3.index);
    if (h1s.length === 0 || h2s.length === 0) continue;
    const h1 = h1s.reduce((max, high) => (high.price > max.price ? high : max));
    const h2 = h2s.reduce((max, high) => (high.price > max.price ? high : max));
    if (relativeDiff(h1.price, h2.price) > tolerance * 1.5) continue;
    if (!(h1.price > l3.price * 1.02) || !(h2.price > l3.price * 1.02)) continue;
    const neckline = (h1.price + h2.price) / 2;
    let brokeEarly = false;
    for (let bar = h2.index + 1; bar <= l3.index; bar += 1) {
      if (candles[bar]!.close > neckline) {
        brokeEarly = true;
        break;
      }
    }
    if (brokeEarly) continue;
    const target = neckline + (neckline - l1.price);
    const { status } = patternStatus(candles, l3.index, neckline, "above", l1.price);
    rising.push({
      type: "three-rising-valleys",
      name: NAMES["three-rising-valleys"],
      category: "reversal",
      bias: "bullish",
      status,
      startIndex: l1.index,
      endIndex: l3.index,
      neckline,
      target,
      confidence: clamp01(
        0.5 +
          Math.min(0.2, (l3.price - l1.price) / l1.price) +
          0.2 * (1 - relativeDiff(h1.price, h2.price) / (tolerance * 1.5)),
      ),
      points: [toPoint(l1), toPoint(h1), toPoint(l2), toPoint(h2), toPoint(l3)],
      description: `Three higher lows (${fmt(l1.price)} → ${fmt(l2.price)} → ${fmt(l3.price)}) beneath resistance near ${fmt(neckline)}; a close above the peaks confirms with the valley height as measured move.`,
    });
  }
  pushNonOverlapping(out, rising);

  const falling: ChartPatternHit[] = [];
  for (let index = 0; index + 2 < recentHighs.length; index += 1) {
    const h1 = recentHighs[index]!;
    const h2 = recentHighs[index + 1]!;
    const h3 = recentHighs[index + 2]!;
    if (h2.index - h1.index < 4 || h3.index - h2.index < 4) continue;
    if (h3.index - h1.index > 140) continue;
    if (!(h2.price > 0)) continue;
    const fall1 = (h1.price - h2.price) / h1.price;
    const fall2 = (h2.price - h3.price) / h2.price;
    if (fall1 < minStep || fall2 < minStep) continue;
    const l1s = recentLows.filter((low) => low.index > h1.index && low.index < h2.index);
    const l2s = recentLows.filter((low) => low.index > h2.index && low.index < h3.index);
    if (l1s.length === 0 || l2s.length === 0) continue;
    const l1 = l1s.reduce((min, low) => (low.price < min.price ? low : min));
    const l2 = l2s.reduce((min, low) => (low.price < min.price ? low : min));
    if (relativeDiff(l1.price, l2.price) > tolerance * 1.5) continue;
    if (!(l1.price < h3.price * 0.98) || !(l2.price < h3.price * 0.98)) continue;
    const neckline = (l1.price + l2.price) / 2;
    let brokeEarly = false;
    for (let bar = l2.index + 1; bar <= h3.index; bar += 1) {
      if (candles[bar]!.close < neckline) {
        brokeEarly = true;
        break;
      }
    }
    if (brokeEarly) continue;
    const target = neckline - (h1.price - neckline);
    const { status } = patternStatus(candles, h3.index, neckline, "below", h1.price);
    falling.push({
      type: "three-falling-peaks",
      name: NAMES["three-falling-peaks"],
      category: "reversal",
      bias: "bearish",
      status,
      startIndex: h1.index,
      endIndex: h3.index,
      neckline,
      target,
      confidence: clamp01(
        0.5 +
          Math.min(0.2, (h1.price - h3.price) / h1.price) +
          0.2 * (1 - relativeDiff(l1.price, l2.price) / (tolerance * 1.5)),
      ),
      points: [toPoint(h1), toPoint(l1), toPoint(h2), toPoint(l2), toPoint(h3)],
      description: `Three lower highs (${fmt(h1.price)} → ${fmt(h2.price)} → ${fmt(h3.price)}) above support near ${fmt(neckline)}; a close below the troughs confirms with the peak height as measured move.`,
    });
  }
  pushNonOverlapping(out, falling);
}

function detectMeasuredMoves(
  candles: readonly PriceBar[],
  swings: SwingPoint[],
  from: number,
  out: ChartPatternHit[],
): void {
  const recent = swings
    .filter((swing) => swing.index >= from)
    .sort((a, b) => a.index - b.index || (a.type === b.type ? 0 : a.type === "high" ? -1 : 1));
  const candidates: ChartPatternHit[] = [];
  for (let index = 0; index + 2 < recent.length; index += 1) {
    const a = recent[index]!;
    const b = recent[index + 1]!;
    const c = recent[index + 2]!;
    if (new Set([a.index, b.index, c.index]).size < 3) continue;
    if (a.type === "low" && b.type === "high" && c.type === "low") {
      const leg = b.price - a.price;
      if (!(a.price > 0) || leg / a.price < 0.06) continue;
      if (b.index - a.index < 4 || b.index - a.index > 50) continue;
      if (c.index - b.index < 3 || c.index - b.index > 30) continue;
      const retrace = (b.price - c.price) / leg;
      if (retrace < 0.25 || retrace > 0.75) continue;
      if (!(c.price > a.price)) continue;
      const referenceIndex = Math.max(0, a.index - 20);
      if (a.index - referenceIndex < 10) continue;
      const before = candles[referenceIndex]!.close;
      if (!(before > 0) || a.price < before * 1.02) continue;
      const neckline = b.price;
      const target = c.price + leg;
      const { status } = patternStatus(candles, c.index, neckline, "above", c.price);
      candidates.push({
        type: "measured-move",
        name: NAMES["measured-move"],
        category: "continuation",
        bias: "bullish",
        status,
        startIndex: a.index,
        endIndex: c.index,
        neckline,
        target,
        confidence: clamp01(
          0.5 +
            Math.min(0.2, leg / a.price) +
            (1 - Math.abs(retrace - 0.5) / 0.5) * 0.15 +
            0.1,
        ),
        points: [toPoint(a), toPoint(b), toPoint(c)],
        description: `Impulse leg ${((leg / a.price) * 100).toFixed(1)}% from ${fmt(a.price)} to ${fmt(b.price)}, a ${(retrace * 100).toFixed(0)}% pullback to ${fmt(c.price)}; a close above ${fmt(neckline)} confirms with a measured target of ${fmt(target)}.`,
      });
    } else if (a.type === "high" && b.type === "low" && c.type === "high") {
      const leg = a.price - b.price;
      if (!(a.price > 0) || leg / a.price < 0.06) continue;
      if (b.index - a.index < 4 || b.index - a.index > 50) continue;
      if (c.index - b.index < 3 || c.index - b.index > 30) continue;
      const retrace = (c.price - b.price) / leg;
      if (retrace < 0.25 || retrace > 0.75) continue;
      if (!(c.price < a.price)) continue;
      const referenceIndex = Math.max(0, a.index - 20);
      if (a.index - referenceIndex < 10) continue;
      const before = candles[referenceIndex]!.close;
      if (!(before > 0) || a.price > before * 0.98) continue;
      const neckline = b.price;
      const target = c.price - leg;
      const { status } = patternStatus(candles, c.index, neckline, "below", c.price);
      candidates.push({
        type: "measured-move",
        name: NAMES["measured-move"],
        category: "continuation",
        bias: "bearish",
        status,
        startIndex: a.index,
        endIndex: c.index,
        neckline,
        target,
        confidence: clamp01(
          0.5 +
            Math.min(0.2, leg / a.price) +
            (1 - Math.abs(retrace - 0.5) / 0.5) * 0.15 +
            0.1,
        ),
        points: [toPoint(a), toPoint(b), toPoint(c)],
        description: `Decline leg ${((leg / a.price) * 100).toFixed(1)}% from ${fmt(a.price)} to ${fmt(b.price)}, a ${(retrace * 100).toFixed(0)}% bounce to ${fmt(c.price)}; a close below ${fmt(neckline)} confirms with a measured target of ${fmt(target)}.`,
      });
    }
  }
  pushNonOverlapping(out, candidates);
}

function detectIslandReversals(
  candles: readonly PriceBar[],
  from: number,
  out: ChartPatternHit[],
): void {
  const n = candles.length;
  const firstStart = Math.max(1, from);
  const candidates: ChartPatternHit[] = [];
  for (let s = firstStart; s < n - 1; s += 1) {
    const prev = candles[s - 1]!;
    const first = candles[s]!;
    const upIn = first.low > prev.high * 1.005;
    const downIn = first.high < prev.low * 0.995;
    if (!upIn && !downIn) continue;
    for (let e = s; e <= Math.min(n - 2, s + 9); e += 1) {
      const island = intervalExtremes(candles, s, e);
      if (!island) continue;
      const next = candles[e + 1]!;
      if (upIn) {
        if (!(island.low > prev.high)) continue;
        if (!(next.high < island.low * 0.995)) continue;
        const height = island.high - island.low;
        if (!(height > 0)) continue;
        const neckline = island.low;
        const target = neckline - height;
        const { status } = patternStatus(candles, e, neckline, "below", island.high);
        candidates.push({
          type: "island-reversal",
          name: NAMES["island-reversal"],
          category: "reversal",
          bias: "bearish",
          status,
          startIndex: s - 1,
          endIndex: e,
          neckline,
          target,
          confidence: clamp01(0.55 + Math.min(0.2, height / Math.max(island.high, 1e-9)) + 0.1),
          points: [
            { index: s - 1, price: prev.high, kind: "high" },
            { index: island.highIndex, price: island.high, kind: "high" },
            { index: island.lowIndex, price: island.low, kind: "low" },
            { index: e + 1, price: next.low, kind: "low" },
          ],
          description: `Island top: ${e - s + 1} session${e === s ? "" : "s"} near ${fmt(island.high)} gapped up from ${fmt(prev.high)} then gapped down through the island low at ${fmt(neckline)}; measured move uses the island height.`,
        });
        break;
      }
      if (!(island.high < prev.low)) continue;
      if (!(next.low > island.high * 1.005)) continue;
      const height = island.high - island.low;
      if (!(height > 0)) continue;
      const neckline = island.high;
      const target = neckline + height;
      const { status } = patternStatus(candles, e, neckline, "above", island.low);
      candidates.push({
        type: "island-reversal",
        name: NAMES["island-reversal"],
        category: "reversal",
        bias: "bullish",
        status,
        startIndex: s - 1,
        endIndex: e,
        neckline,
        target,
        confidence: clamp01(0.55 + Math.min(0.2, height / Math.max(island.high, 1e-9)) + 0.1),
        points: [
          { index: s - 1, price: prev.low, kind: "low" },
          { index: island.lowIndex, price: island.low, kind: "low" },
          { index: island.highIndex, price: island.high, kind: "high" },
          { index: e + 1, price: next.high, kind: "high" },
        ],
        description: `Island bottom: ${e - s + 1} session${e === s ? "" : "s"} near ${fmt(island.low)} gapped down from ${fmt(prev.low)} then gapped up through the island high at ${fmt(neckline)}; measured move uses the island height.`,
      });
      break;
    }
  }
  pushNonOverlapping(out, candidates);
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

