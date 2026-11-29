import { ema, rsi, sma } from "./analysis";
import { atr, macd, stdev, type PriceBar } from "./quant";
import { obv } from "./technicals";

/**
 * Extended chart-study indicators, computed purely from stored end-of-day
 * candles.
 *
 * Conventions match `technicals.ts`: candles are sorted ascending defensively,
 * every output is aligned to that index with `null` during warm-up, and a
 * session with no range or no volume is used exactly as stored (never filled
 * or interpolated). Everything here is DERIVED research from past prices — it
 * is not a forecast or investment advice.
 */

export type IndicatorSeries = Array<number | null>;

function nulls(length: number): IndicatorSeries {
  return new Array<number | null>(length).fill(null);
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function requirePositive(value: number, name: string): void {
  if (!(value > 0)) throw new Error(`${name} must be positive`);
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Typical price: the session's (high + low + close) / 3. */
export function typicalPrice(candle: PriceBar): number {
  return (candle.high + candle.low + candle.close) / 3;
}

/** Simple moving average that stays `null` until a full window is defined. */
function smoothNullable(values: IndicatorSeries, period: number): IndicatorSeries {
  const out = nulls(values.length);
  for (let index = period - 1; index < values.length; index += 1) {
    let sum = 0;
    for (let j = index - period + 1; j <= index; j += 1) {
      const value = values[j];
      if (!isNum(value)) {
        sum = NaN;
        break;
      }
      sum += value;
    }
    if (!Number.isNaN(sum)) out[index] = sum / period;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Volume-weighted and channel overlays
// ---------------------------------------------------------------------------

/**
 * Rolling volume-weighted average price over `period` sessions. A window whose
 * total volume is zero has no VWAP and stays `null` rather than falling back to
 * a plain average. (Intraday session VWAP lives in `intraday.ts`.)
 */
export function rollingVwap(candles: readonly PriceBar[], period = 20): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    let weighted = 0;
    let volume = 0;
    for (let j = index - period + 1; j <= index; j += 1) {
      const candle = sorted[j]!;
      weighted += typicalPrice(candle) * candle.volume;
      volume += candle.volume;
    }
    out[index] = volume > 0 ? weighted / volume : null;
  }
  return out;
}

export interface ChannelSeries {
  upper: IndicatorSeries;
  middle: IndicatorSeries;
  lower: IndicatorSeries;
}

/**
 * Keltner channels: an EMA of the close with bands one `multiplier` ATR away.
 */
export function keltner(
  candles: readonly PriceBar[],
  emaPeriod = 20,
  atrPeriod = 10,
  multiplier = 2,
): ChannelSeries {
  requirePositive(emaPeriod, "emaPeriod");
  requirePositive(atrPeriod, "atrPeriod");
  const sorted = ascending(candles);
  const middle = ema(
    sorted.map((candle) => candle.close),
    emaPeriod,
  );
  const range = atr(sorted, atrPeriod);
  const upper = nulls(sorted.length);
  const lower = nulls(sorted.length);
  for (let index = 0; index < sorted.length; index += 1) {
    const middleValue = middle[index];
    const rangeValue = range[index];
    if (!isNum(middleValue) || !isNum(rangeValue)) continue;
    upper[index] = middleValue + multiplier * rangeValue;
    lower[index] = middleValue - multiplier * rangeValue;
  }
  return { upper, middle, lower };
}

/** Donchian channel: the trailing `period` highest high, lowest low and midpoint. */
export function donchian(candles: readonly PriceBar[], period = 20): ChannelSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const upper = nulls(sorted.length);
  const middle = nulls(sorted.length);
  const lower = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = index - period + 1; j <= index; j += 1) {
      const candle = sorted[j]!;
      if (candle.high > highest) highest = candle.high;
      if (candle.low < lowest) lowest = candle.low;
    }
    upper[index] = highest;
    lower[index] = lowest;
    middle[index] = (highest + lowest) / 2;
  }
  return { upper, middle, lower };
}

// ---------------------------------------------------------------------------
// Momentum oscillators
// ---------------------------------------------------------------------------

/**
 * Commodity Channel Index: (typical price − SMA) / (0.015 × mean absolute
 * deviation). A flat window with zero deviation has no CCI and stays `null`.
 */
export function cci(candles: readonly PriceBar[], period = 20): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const typical = sorted.map(typicalPrice);
  const out = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    const window = typical.slice(index - period + 1, index + 1);
    const average = mean(window);
    let deviation = 0;
    for (const value of window) deviation += Math.abs(value - average);
    deviation /= period;
    out[index] = deviation === 0 ? 0 : (typical[index]! - average) / (0.015 * deviation);
  }
  return out;
}

/**
 * Money Flow Index: the volume-weighted RSI of typical price. A window with no
 * money flow at all returns 50 (balanced), which mirrors RSI's flat behaviour.
 */
export function mfi(candles: readonly PriceBar[], period = 14): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const typical = sorted.map(typicalPrice);
  const out = nulls(sorted.length);
  for (let index = period; index < sorted.length; index += 1) {
    let positive = 0;
    let negative = 0;
    for (let j = index - period + 1; j <= index; j += 1) {
      const flow = typical[j]! * sorted[j]!.volume;
      if (typical[j]! > typical[j - 1]!) positive += flow;
      else if (typical[j]! < typical[j - 1]!) negative += flow;
    }
    if (positive === 0 && negative === 0) out[index] = 50;
    else if (negative === 0) out[index] = 100;
    else out[index] = clamp(100 - 100 / (1 + positive / negative), 0, 100);
  }
  return out;
}

/** Williams %R, scaled −100…0. A zero-range window returns −50. */
export function williamsR(candles: readonly PriceBar[], period = 14): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = index - period + 1; j <= index; j += 1) {
      const candle = sorted[j]!;
      if (candle.high > highest) highest = candle.high;
      if (candle.low < lowest) lowest = candle.low;
    }
    const range = highest - lowest;
    out[index] = range === 0 ? -50 : clamp(((highest - sorted[index]!.close) / range) * -100, -100, 0);
  }
  return out;
}

/** Awesome Oscillator: SMA(5) − SMA(34) of the median price. */
export function awesomeOscillator(
  candles: readonly PriceBar[],
  fastPeriod = 5,
  slowPeriod = 34,
): IndicatorSeries {
  requirePositive(fastPeriod, "fastPeriod");
  requirePositive(slowPeriod, "slowPeriod");
  const sorted = ascending(candles);
  const median = sorted.map((candle) => (candle.high + candle.low) / 2);
  const fast = sma(median, fastPeriod);
  const slow = sma(median, slowPeriod);
  const out = nulls(sorted.length);
  for (let index = 0; index < sorted.length; index += 1) {
    const a = fast[index];
    const b = slow[index];
    if (isNum(a) && isNum(b)) out[index] = a - b;
  }
  return out;
}

/** Rate of change of the close over `period` sessions, as a percentage. */
export function roc(candles: readonly PriceBar[], period = 12): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period; index < sorted.length; index += 1) {
    const previous = sorted[index - period]!.close;
    if (previous > 0) out[index] = ((sorted[index]!.close - previous) / previous) * 100;
  }
  return out;
}

/** Absolute momentum: close − close `period` sessions ago. */
export function momentum(candles: readonly PriceBar[], period = 10): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period; index < sorted.length; index += 1) {
    out[index] = sorted[index]!.close - sorted[index - period]!.close;
  }
  return out;
}

/** Chaikin Money Flow: volume-weighted accumulation/distribution over `period`. */
export function cmf(candles: readonly PriceBar[], period = 20): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    let flow = 0;
    let volume = 0;
    for (let j = index - period + 1; j <= index; j += 1) {
      const candle = sorted[j]!;
      const range = candle.high - candle.low;
      const multiplier =
        range === 0
          ? 0
          : ((candle.close - candle.low) - (candle.high - candle.close)) / range;
      flow += multiplier * candle.volume;
      volume += candle.volume;
    }
    out[index] = volume > 0 ? flow / volume : 0;
  }
  return out;
}

/**
 * Relative Volatility Index (Dorsey): a 0–100 oscillator where upward sessions
 * contribute their rolling close volatility and downward sessions contribute
 * to the denominator. A window with no volatility at all returns 50.
 */
export function rvi(candles: readonly PriceBar[], period = 10): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const closes = sorted.map((candle) => candle.close);
  const up = nulls(sorted.length);
  const down = nulls(sorted.length);
  for (let index = period; index < sorted.length; index += 1) {
    const deviation = stdev(closes.slice(index - period + 1, index + 1));
    if (!isNum(deviation)) continue;
    // Every session contributes to exactly one side; the other side is zero.
    // Leaving it null would break the rolling average below.
    if (closes[index]! > closes[index - 1]!) {
      up[index] = deviation;
      down[index] = 0;
    } else if (closes[index]! < closes[index - 1]!) {
      up[index] = 0;
      down[index] = deviation;
    } else {
      up[index] = 0;
      down[index] = 0;
    }
  }
  const upAvg = smoothNullable(up, period);
  const downAvg = smoothNullable(down, period);
  const out = nulls(sorted.length);
  for (let index = 0; index < sorted.length; index += 1) {
    const a = upAvg[index];
    const b = downAvg[index];
    if (!isNum(a) || !isNum(b)) continue;
    const total = a + b;
    out[index] = total === 0 ? 50 : clamp((100 * a) / total, 0, 100);
  }
  return out;
}

export interface StochRsiSeries {
  k: IndicatorSeries;
  d: IndicatorSeries;
}

/**
 * Stochastic RSI: the position of RSI inside its own `stochPeriod` range,
 * smoothed into %K and %D. A flat RSI window returns 50.
 */
export function stochRsi(
  candles: readonly PriceBar[],
  rsiPeriod = 14,
  stochPeriod = 14,
  kPeriod = 3,
  dPeriod = 3,
): StochRsiSeries {
  requirePositive(rsiPeriod, "rsiPeriod");
  requirePositive(stochPeriod, "stochPeriod");
  const sorted = ascending(candles);
  const values = rsi(
    sorted.map((candle) => candle.close),
    rsiPeriod,
  );
  const raw = nulls(sorted.length);
  for (let index = stochPeriod - 1; index < raw.length; index += 1) {
    let lowest = Infinity;
    let highest = -Infinity;
    let complete = true;
    for (let j = index - stochPeriod + 1; j <= index; j += 1) {
      const value = values[j];
      if (!isNum(value)) {
        complete = false;
        break;
      }
      if (value < lowest) lowest = value;
      if (value > highest) highest = value;
    }
    if (!complete) continue;
    const range = highest - lowest;
    raw[index] = range === 0 ? 50 : clamp(((values[index]! - lowest) / range) * 100, 0, 100);
  }
  const k = smoothNullable(raw, kPeriod);
  const d = smoothNullable(k, dPeriod);
  return { k, d };
}

/** Session volume divided by the trailing `period` average. */
export function relativeVolume(
  candles: readonly PriceBar[],
  period = 20,
): IndicatorSeries {
  requirePositive(period, "period");
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  for (let index = period - 1; index < sorted.length; index += 1) {
    let total = 0;
    for (let j = index - period + 1; j <= index; j += 1) total += sorted[j]!.volume;
    const average = total / period;
    out[index] = average > 0 ? sorted[index]!.volume / average : null;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Fibonacci levels and volume profile
// ---------------------------------------------------------------------------

export interface FibLevel {
  ratio: number;
  price: number;
  label: string;
}

export interface FibonacciRetracement {
  high: number;
  low: number;
  /** "up" when the low precedes the high (a retracement of a rally). */
  direction: "up" | "down";
  levels: FibLevel[];
}

const FIB_RATIOS: Array<[number, string]> = [
  [0, "0"],
  [0.236, "23.6"],
  [0.382, "38.2"],
  [0.5, "50"],
  [0.618, "61.8"],
  [0.786, "78.6"],
  [1, "100"],
];

/**
 * Fibonacci retracement levels of the trailing `lookback` swing. The direction
 * is inferred from which extreme came first: low-then-high is retraced
 * downward from the high; high-then-low is retraced upward from the low.
 */
export function fibonacciRetracement(
  candles: readonly PriceBar[],
  lookback = 120,
): FibonacciRetracement | null {
  requirePositive(lookback, "lookback");
  const sorted = ascending(candles);
  const window = sorted.slice(Math.max(0, sorted.length - lookback));
  if (window.length < 2) return null;
  let high = -Infinity;
  let low = Infinity;
  let highIndex = -1;
  let lowIndex = -1;
  window.forEach((candle, index) => {
    if (candle.high > high) {
      high = candle.high;
      highIndex = index;
    }
    if (candle.low < low) {
      low = candle.low;
      lowIndex = index;
    }
  });
  if (!(high > low)) return null;
  const direction: "up" | "down" = lowIndex < highIndex ? "up" : "down";
  const span = high - low;
  const levels = FIB_RATIOS.map(([ratio, label]) => ({
    ratio,
    label,
    price: direction === "up" ? high - span * ratio : low + span * ratio,
  }));
  return { high, low, direction, levels };
}

export interface VolumeProfileBin {
  low: number;
  high: number;
  mid: number;
  volume: number;
  /** ≥ 1.5× the average bin volume. */
  hvn: boolean;
  /** ≤ 0.5× the average bin volume. */
  lvn: boolean;
}

export interface VolumeProfile {
  bins: VolumeProfileBin[];
  /** Point of control: the mid price of the highest-volume bin. */
  poc: number;
  /** Value-area high: upper edge covering 70% of volume around the POC. */
  vah: number;
  /** Value-area low: lower edge covering 70% of volume around the POC. */
  val: number;
  totalVolume: number;
}

/**
 * Volume-at-price profile over the trailing `lookback` sessions. Each candle's
 * volume is spread evenly across the bins its high–low range overlaps, so a
 * wide session contributes across the whole range rather than one price. The
 * value area is grown outward from the POC until it holds `valueArea` (0–1) of
 * total volume. Returns null when there is no volume to profile.
 */
export function volumeProfile(
  candles: readonly PriceBar[],
  bins = 24,
  lookback = 120,
  valueArea = 0.7,
): VolumeProfile | null {
  requirePositive(bins, "bins");
  requirePositive(lookback, "lookback");
  const sorted = ascending(candles);
  const window = sorted.slice(Math.max(0, sorted.length - lookback));
  if (window.length === 0) return null;
  let low = Infinity;
  let high = -Infinity;
  for (const candle of window) {
    if (candle.low < low) low = candle.low;
    if (candle.high > high) high = candle.high;
  }
  if (!(high > low)) return null;
  const width = (high - low) / bins;
  const totals = new Array<number>(bins).fill(0);
  for (const candle of window) {
    if (candle.volume <= 0) continue;
    const from = Math.min(bins - 1, Math.max(0, Math.floor((candle.low - low) / width)));
    const to = Math.min(bins - 1, Math.max(0, Math.floor((candle.high - low) / width)));
    const touched = to - from + 1;
    const share = candle.volume / touched;
    for (let bin = from; bin <= to; bin += 1) totals[bin] = totals[bin]! + share;
  }
  const totalVolume = totals.reduce((sum, value) => sum + value, 0);
  if (totalVolume <= 0) return null;
  const average = totalVolume / bins;
  const result: VolumeProfileBin[] = totals.map((volume, index) => {
    const binLow = low + width * index;
    const binHigh = binLow + width;
    return {
      low: binLow,
      high: binHigh,
      mid: (binLow + binHigh) / 2,
      volume,
      hvn: volume >= average * 1.5,
      lvn: volume <= average * 0.5,
    };
  });
  let pocIndex = 0;
  for (let index = 1; index < result.length; index += 1) {
    if (result[index]!.volume > result[pocIndex]!.volume) pocIndex = index;
  }
  let lower = pocIndex;
  let upper = pocIndex;
  let accumulated = result[pocIndex]!.volume;
  const target = totalVolume * valueArea;
  while (accumulated < target && (lower > 0 || upper < bins - 1)) {
    const below = lower > 0 ? result[lower - 1]!.volume : -1;
    const above = upper < bins - 1 ? result[upper + 1]!.volume : -1;
    if (above >= below) {
      upper += 1;
      accumulated += result[upper]!.volume;
    } else {
      lower -= 1;
      accumulated += result[lower]!.volume;
    }
  }
  return {
    bins: result,
    poc: result[pocIndex]!.mid,
    vah: result[upper]!.high,
    val: result[lower]!.low,
    totalVolume,
  };
}

// ---------------------------------------------------------------------------
// Oscillator registry (for charts, scanners and divergence)
// ---------------------------------------------------------------------------

export type OscillatorId =
  | "rsi"
  | "macd"
  | "macd-histogram"
  | "stochastic"
  | "stoch-rsi"
  | "cci"
  | "mfi"
  | "williams-r"
  | "awesome-oscillator"
  | "momentum"
  | "roc"
  | "cmf"
  | "rvi"
  | "obv"
  | "relative-volume";

export interface OscillatorSpec {
  id: OscillatorId;
  label: string;
  /** Horizontal reference levels drawn on a pane (empty for unbounded ones). */
  guides: number[];
  compute: (candles: readonly PriceBar[]) => IndicatorSeries;
}

/**
 * Every oscillator that can be plotted or scanned for divergence. MACD here
 * returns the MACD line; the histogram is a separate id because divergences on
 * the line and on the bars tell different stories.
 */
export const OSCILLATORS: readonly OscillatorSpec[] = [
  { id: "rsi", label: "RSI 14", guides: [30, 50, 70], compute: (c) => rsi(c.map((x) => x.close), 14) },
  { id: "macd", label: "MACD", guides: [0], compute: (c) => macd(c.map((x) => x.close)).macd },
  { id: "macd-histogram", label: "MACD histogram", guides: [0], compute: (c) => macd(c.map((x) => x.close)).histogram },
  { id: "stochastic", label: "Stochastic %K", guides: [20, 50, 80], compute: (c) => stochasticK(c) },
  { id: "stoch-rsi", label: "Stoch RSI", guides: [20, 50, 80], compute: (c) => stochRsi(c).k },
  { id: "cci", label: "CCI 20", guides: [-100, 0, 100], compute: (c) => cci(c, 20) },
  { id: "mfi", label: "MFI 14", guides: [20, 50, 80], compute: (c) => mfi(c, 14) },
  { id: "williams-r", label: "Williams %R", guides: [-80, -50, -20], compute: (c) => williamsR(c, 14) },
  { id: "awesome-oscillator", label: "Awesome Oscillator", guides: [0], compute: (c) => awesomeOscillator(c) },
  { id: "momentum", label: "Momentum 10", guides: [0], compute: (c) => momentum(c, 10) },
  { id: "roc", label: "Rate of change 12", guides: [0], compute: (c) => roc(c, 12) },
  { id: "cmf", label: "Chaikin Money Flow", guides: [0], compute: (c) => cmf(c, 20) },
  { id: "rvi", label: "Relative Volatility Index", guides: [30, 50, 70], compute: (c) => rvi(c, 10) },
  { id: "obv", label: "On-balance volume", guides: [], compute: (c) => obv(c) },
  { id: "relative-volume", label: "Relative volume", guides: [1], compute: (c) => relativeVolume(c, 20) },
];

function stochasticK(candles: readonly PriceBar[]): IndicatorSeries {
  // Re-implemented locally so the registry stays dependency-light and aligned.
  const sorted = ascending(candles);
  const out = nulls(sorted.length);
  const period = 14;
  for (let index = period - 1; index < sorted.length; index += 1) {
    let highest = -Infinity;
    let lowest = Infinity;
    for (let j = index - period + 1; j <= index; j += 1) {
      const candle = sorted[j]!;
      if (candle.high > highest) highest = candle.high;
      if (candle.low < lowest) lowest = candle.low;
    }
    const range = highest - lowest;
    out[index] = range === 0 ? 50 : clamp(((sorted[index]!.close - lowest) / range) * 100, 0, 100);
  }
  return out;
}

/** Computes one oscillator by id. Unknown ids throw rather than returning null. */
export function oscillatorSeries(
  candles: readonly PriceBar[],
  id: OscillatorId,
): IndicatorSeries {
  const spec = OSCILLATORS.find((item) => item.id === id);
  if (!spec) throw new Error(`unknown oscillator "${String(id)}"`);
  return spec.compute(candles);
}

/** All finite values of a series, used for divergence sampling. */
export function finiteValues(series: IndicatorSeries): number[] {
  return series.filter((value): value is number => isNum(value));
}
