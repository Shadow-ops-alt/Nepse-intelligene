import { rsi, sma } from "./analysis";
import { adx } from "./technicals";
import { atr, bollinger, macd, stdev, type PriceBar } from "./quant";

/**
 * On-device next-session direction model.
 *
 * The model is deliberately small and transparent: a standardised L2 logistic
 * regression over causal price, volume and indicator features. Every number is
 * derived from stored candles only; nothing is sent anywhere. The walk-forward
 * metrics are the point of the exercise — a probability is shown next to the
 * symbol's historical base rate so the reader can see whether the model adds
 * anything at all.
 *
 * This is statistical output, not investment advice or a guarantee.
 */

export const AI_FEATURE_NAMES = [
  "1-session return",
  "5-session return",
  "10-session return",
  "20-session return",
  "60-session return",
  "RSI 14",
  "MACD histogram",
  "ATR %",
  "Bollinger %B",
  "Volume ratio",
  "Trend stack",
  "52-week position",
  "ADX 14",
  "Gap",
  "Distance from SMA 20",
] as const;

export interface AiSample {
  index: number;
  timestamp: string;
  x: number[];
  /** 1 when the close rose over the horizon, else 0. */
  y: 0 | 1;
  forwardReturn: number;
}

export interface AiDataset {
  names: string[];
  rows: AiSample[];
}

export interface AiFeatureRow {
  names: string[];
  values: number[];
  close: number;
  atr: number | null;
}

export interface LogisticModel {
  names: string[];
  /** Intercept at index 0, standardised weights after it. */
  weights: number[];
  mean: number[];
  std: number[];
  lambda: number;
  iterations: number;
  sample: number;
  positives: number;
}

export interface AiContribution {
  name: string;
  value: number;
  /** Weight × standardised feature; positive pushes the probability up. */
  contribution: number;
}

export interface CalibrationBin {
  low: number;
  high: number;
  count: number;
  /** Mean predicted probability, percent. */
  predicted: number;
  /** Actual up-rate, percent. */
  actual: number;
}

export interface AiMetrics {
  sample: number;
  /** Percent, 0–100. */
  accuracy: number | null;
  /** Historical up-rate in the test folds, percent. */
  baseRate: number | null;
  /** The larger of the up-rate and the down-rate: the always-predict-one-class baseline. */
  majorityRate: number | null;
  /** Percent, 50 = no discrimination. */
  auc: number | null;
  /** Brier score, 0–1; lower is better. */
  brier: number | null;
  logLoss: number | null;
  calibration: CalibrationBin[];
}

export interface AiPrediction {
  index: number;
  timestamp: string;
  probability: number;
  actual: 0 | 1;
}

export interface AiWalkForward {
  predictions: AiPrediction[];
  metrics: AiMetrics | null;
}

export type AiReliability = "insufficient" | "weak" | "low" | "moderate" | "good";

export interface AiExpectedRange {
  low: number;
  high: number;
  horizon: number;
  basis: string;
}

export interface AiReferenceLevels {
  stop: number;
  target: number;
  basis: string;
}

export interface AiOutlook {
  available: boolean;
  reason: string | null;
  symbol: string;
  asOf: string | null;
  horizon: number;
  probability: number | null;
  baseRate: number | null;
  /** Probability minus base rate, percentage points. */
  edge: number | null;
  direction: "bullish" | "bearish" | "neutral";
  expectedRange: AiExpectedRange | null;
  referenceLevels: AiReferenceLevels | null;
  contributions: AiContribution[];
  metrics: AiMetrics | null;
  reliability: AiReliability;
  sample: number;
  note: string;
}

export interface AiOptions {
  /** Label horizon in sessions; default 1 (next session). */
  horizon?: number;
  /** Minimum completed rows before a model is reported. */
  minRows?: number;
  /** L2 penalty. Default 1. */
  lambda?: number;
  /** Number of expanding walk-forward folds. Default 5. */
  folds?: number;
  /** Sessions used for the expected-range band; default 5. */
  rangeHorizon?: number;
}

interface SeriesCache {
  candles: PriceBar[];
  closes: number[];
  sma20: Array<number | null>;
  sma50: Array<number | null>;
  sma200: Array<number | null>;
  rsi14: Array<number | null>;
  macdHistogram: Array<number | null>;
  atr14: Array<number | null>;
  bollinger: Array<{ upper: number; middle: number; lower: number } | null>;
  adx14: Array<number | null>;
  avgVolume20: Array<number | null>;
  high52: Array<number | null>;
  low52: Array<number | null>;
}

const MIN_INDEX = 252;

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function rollingExtremes(
  bars: PriceBar[],
  side: "high" | "low",
  period: number,
): Array<number | null> {
  const out = new Array<number | null>(bars.length).fill(null);
  for (let index = period - 1; index < bars.length; index += 1) {
    let best = side === "high" ? -Infinity : Infinity;
    for (let offset = index - period + 1; offset <= index; offset += 1) {
      const candle = bars[offset]!;
      if (side === "high" ? candle.high > best : candle.low < best) {
        best = side === "high" ? candle.high : candle.low;
      }
    }
    out[index] = best;
  }
  return out;
}

function computeSeries(candles: readonly PriceBar[]): SeriesCache {
  const bars = ascending(candles);
  const closes = bars.map((candle) => candle.close);
  const bands = bollinger(closes, 20, 2);
  const macdSeries = macd(closes);
  const dmi = adx(bars, 14);
  const atrSeries = atr(bars, 14);
  const volumes = bars.map((candle) => candle.volume);
  const avgVolume20 = new Array<number | null>(bars.length).fill(null);
  for (let index = 20; index < bars.length; index += 1) {
    let total = 0;
    for (let offset = index - 20; offset < index; offset += 1) {
      total += volumes[offset]!;
    }
    avgVolume20[index] = total / 20;
  }
  const volume20 = new Array<number | null>(bars.length).fill(null);
  for (let index = 20; index < bars.length; index += 1) {
    const values: number[] = [];
    for (let offset = index - 19; offset <= index; offset += 1) {
      values.push(volumes[offset]!);
    }
    const deviation = stdev(values);
    const average = mean(values);
    volume20[index] = average > 0 && isNum(deviation) ? deviation / average : null;
  }
  return {
    candles: bars,
    closes,
    sma20: sma(closes, 20),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    rsi14: rsi(closes, 14),
    macdHistogram: macdSeries.histogram,
    atr14: atrSeries,
    bollinger: bands,
    adx14: dmi.adx,
    avgVolume20,
    high52: rollingExtremes(bars, "high", 252),
    low52: rollingExtremes(bars, "low", 252),
  };
}

function featureAt(cache: SeriesCache, index: number): number[] | null {
  if (index < MIN_INDEX) return null;
  const candle = cache.candles[index];
  if (!candle) return null;
  const close = candle.close;
  if (!(close > 0)) return null;
  const previousClose = cache.closes[index - 1];
  if (!isNum(previousClose) || previousClose <= 0) return null;

  const ret = (period: number): number | null => {
    const base = cache.closes[index - period];
    if (!isNum(base) || base <= 0) return null;
    return (close - base) / base;
  };
  const sma20 = cache.sma20[index];
  const sma50 = cache.sma50[index];
  const sma200 = cache.sma200[index];
  const rsiValue = cache.rsi14[index];
  const macdHistogram = cache.macdHistogram[index];
  const atrValue = cache.atr14[index];
  const band = cache.bollinger[index];
  const adxValue = cache.adx14[index];
  const averageVolume = cache.avgVolume20[index];
  const high52 = cache.high52[index];
  const low52 = cache.low52[index];
  if (
    !isNum(sma20) ||
    !isNum(sma50) ||
    !isNum(sma200) ||
    !isNum(rsiValue) ||
    !isNum(macdHistogram) ||
    !isNum(atrValue) ||
    !band ||
    !isNum(adxValue) ||
    !isNum(averageVolume) ||
    !isNum(high52) ||
    !isNum(low52)
  ) {
    return null;
  }

  const trendStack =
    close > sma20 && sma20 > sma50 && sma50 > sma200
      ? 1
      : close < sma20 && sma20 < sma50 && sma50 < sma200
        ? -1
        : 0;
  const position52 =
    high52 > low52 ? (close - low52) / (high52 - low52) : 0.5;
  const percentB =
    band.upper > band.lower
      ? (close - band.lower) / (band.upper - band.lower)
      : 0.5;
  const volumeRatio =
    averageVolume > 0 ? clamp(candle.volume / averageVolume, 0, 5) : 1;
  const gap = (candle.open - previousClose) / previousClose;

  const values = [
    ret(1),
    ret(5),
    ret(10),
    ret(20),
    ret(60),
    (rsiValue - 50) / 50,
    (macdHistogram / close) * 100,
    (atrValue / close) * 100,
    percentB,
    volumeRatio,
    trendStack,
    position52,
    adxValue / 100,
    gap,
    (close - sma20) / sma20,
  ];
  if (values.some((value) => value === null || !Number.isFinite(value))) {
    return null;
  }
  return values as number[];
}

/** Feature row at one session, computed from data up to that session only. */
export function featuresAt(
  candles: readonly PriceBar[],
  index: number,
): AiFeatureRow | null {
  const cache = computeSeries(candles);
  const values = featureAt(cache, index);
  if (!values) return null;
  return {
    names: [...AI_FEATURE_NAMES],
    values,
    close: cache.closes[index]!,
    atr: cache.atr14[index] ?? null,
  };
}

/** Builds the supervised dataset for one symbol and label horizon. */
export function buildDataset(
  candles: readonly PriceBar[],
  options: AiOptions = {},
): AiDataset {
  const cache = computeSeries(candles);
  const horizon = Math.max(1, options.horizon ?? 1);
  const rows: AiSample[] = [];
  for (let index = MIN_INDEX; index + horizon < cache.candles.length; index += 1) {
    const x = featureAt(cache, index);
    if (!x) continue;
    const entry = cache.closes[index]!;
    const exit = cache.closes[index + horizon]!;
    if (!(entry > 0)) continue;
    const forwardReturn = ((exit - entry) / entry) * 100;
    rows.push({
      index,
      timestamp: cache.candles[index]!.timestamp,
      x,
      y: forwardReturn > 0 ? 1 : 0,
      forwardReturn,
    });
  }
  return { names: [...AI_FEATURE_NAMES], rows };
}

// ---------------------------------------------------------------------------
// logistic regression (Newton / IRLS with L2)
// ---------------------------------------------------------------------------

function sigmoid(value: number): number {
  if (value >= 0) return 1 / (1 + Math.exp(-value));
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

function solveLinear(matrix: number[][], vector: number[]): number[] | null {
  const n = matrix.length;
  const augmented = matrix.map((row, index) => [...row, vector[index]!]);
  for (let column = 0; column < n; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < n; row += 1) {
      if (Math.abs(augmented[row]![column]!) > Math.abs(augmented[pivot]![column]!)) {
        pivot = row;
      }
    }
    if (Math.abs(augmented[pivot]![column]!) < 1e-12) return null;
    [augmented[column], augmented[pivot]] = [augmented[pivot]!, augmented[column]!];
    const diagonal = augmented[column]![column]!;
    for (let row = column + 1; row < n; row += 1) {
      const factor = augmented[row]![column]! / diagonal;
      for (let k = column; k <= n; k += 1) {
        augmented[row]![k] = augmented[row]![k]! - factor * augmented[column]![k]!;
      }
    }
  }
  const solution = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row -= 1) {
    let sum = augmented[row]![n]!;
    for (let column = row + 1; column < n; column += 1) {
      sum -= augmented[row]![column]! * solution[column]!;
    }
    solution[row] = sum / augmented[row]![row]!;
  }
  return solution;
}

function standardise(
  rows: readonly AiSample[],
  dimension: number,
): { mean: number[]; std: number[]; z: number[][] } {
  const means = new Array<number>(dimension).fill(0);
  const stds = new Array<number>(dimension).fill(1);
  for (let j = 0; j < dimension; j += 1) {
    const values = rows.map((row) => row.x[j]!);
    means[j] = mean(values);
    const deviation = stdev(values);
    stds[j] = isNum(deviation) && deviation > 1e-9 ? deviation : 1;
  }
  const z = rows.map((row) =>
    row.x.map((value, j) =>
      clamp((value - means[j]!) / stds[j]!, -4, 4),
    ),
  );
  return { mean: means, std: stds, z };
}

/**
 * Fits an L2-regularised logistic regression. Features are standardised on the
 * training rows and clipped to ±4 standard deviations; the intercept is not
 * penalised. Newton/IRLS converges in a few iterations on this feature count.
 */
export function trainLogistic(
  rows: readonly AiSample[],
  options: { lambda?: number; maxIterations?: number; tolerance?: number } = {},
): LogisticModel {
  const dimension = AI_FEATURE_NAMES.length;
  const lambda = options.lambda ?? 1;
  const maxIterations = options.maxIterations ?? 15;
  const tolerance = options.tolerance ?? 1e-6;
  const { mean: means, std: stds, z } = standardise(rows, dimension);
  const positives = rows.filter((row) => row.y === 1).length;

  // Degenerate class balance: return the base-rate intercept and zero slopes.
  if (positives === 0 || positives === rows.length) {
    const rate = (positives + 0.5) / (rows.length + 1);
    return {
      names: [...AI_FEATURE_NAMES],
      weights: [Math.log(rate / (1 - rate)), ...new Array<number>(dimension).fill(0)],
      mean: means,
      std: stds,
      lambda,
      iterations: 0,
      sample: rows.length,
      positives,
    };
  }

  const design = z.map((row) => [1, ...row]);
  let weights = new Array<number>(dimension + 1).fill(0);

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const probability = design.map((row) =>
      clamp(sigmoid(row.reduce((sum, value, j) => sum + value * weights[j]!, 0)), 1e-6, 1 - 1e-6),
    );
    const gradient = new Array<number>(dimension + 1).fill(0);
    const hessian = Array.from({ length: dimension + 1 }, () =>
      new Array<number>(dimension + 1).fill(0),
    );
    for (let i = 0; i < design.length; i += 1) {
      const row = design[i]!;
      const residual = rows[i]!.y - probability[i]!;
      const weight = Math.max(1e-6, probability[i]! * (1 - probability[i]!));
      for (let j = 0; j <= dimension; j += 1) {
        gradient[j] = gradient[j]! + residual * row[j]!;
        for (let k = 0; k <= dimension; k += 1) {
          hessian[j]![k] = hessian[j]![k]! + weight * row[j]! * row[k]!;
        }
      }
    }
    for (let j = 1; j <= dimension; j += 1) {
      gradient[j] = gradient[j]! - lambda * weights[j]!;
      hessian[j]![j] = hessian[j]![j]! + lambda;
    }
    hessian[0]![0] = hessian[0]![0]! + 1e-9;
    const delta = solveLinear(hessian, gradient);
    if (!delta) break;
    weights = weights.map((value, j) => value + delta[j]!);
    if (Math.max(...delta.map((value) => Math.abs(value))) < tolerance) break;
  }

  return {
    names: [...AI_FEATURE_NAMES],
    weights,
    mean: means,
    std: stds,
    lambda,
    iterations: maxIterations,
    sample: rows.length,
    positives,
  };
}

export function predictLogistic(model: LogisticModel, values: readonly number[]): number {
  let score = model.weights[0]!;
  for (let j = 0; j < values.length; j += 1) {
    const z = clamp((values[j]! - model.mean[j]!) / model.std[j]!, -4, 4);
    score += model.weights[j + 1]! * z;
  }
  return sigmoid(score);
}

/** Per-feature contribution to the log-odds, largest absolute first. */
export function featureContributions(
  model: LogisticModel,
  values: readonly number[],
): AiContribution[] {
  return model.names
    .map((name, j) => {
      const z = clamp((values[j]! - model.mean[j]!) / model.std[j]!, -4, 4);
      return {
        name,
        value: values[j]!,
        contribution: model.weights[j + 1]! * z,
      };
    })
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));
}

// ---------------------------------------------------------------------------
// walk-forward and metrics
// ---------------------------------------------------------------------------

function aucOf(predictions: readonly AiPrediction[]): number | null {
  const positives = predictions.filter((item) => item.actual === 1);
  const negatives = predictions.filter((item) => item.actual === 0);
  if (positives.length === 0 || negatives.length === 0) return null;
  let score = 0;
  for (const positive of positives) {
    for (const negative of negatives) {
      if (positive.probability > negative.probability) score += 1;
      else if (positive.probability === negative.probability) score += 0.5;
    }
  }
  return (score / (positives.length * negatives.length)) * 100;
}

function metricsOf(predictions: readonly AiPrediction[]): AiMetrics | null {
  if (predictions.length === 0) return null;
  const correct = predictions.filter(
    (item) => (item.probability >= 0.5 ? 1 : 0) === item.actual,
  ).length;
  const baseRate =
    (predictions.filter((item) => item.actual === 1).length / predictions.length) * 100;
  const brier =
    predictions.reduce(
      (sum, item) => sum + (item.probability - item.actual) ** 2,
      0,
    ) / predictions.length;
  const logLoss =
    -predictions.reduce(
      (sum, item) =>
        sum +
        (item.actual === 1
          ? Math.log(clamp(item.probability, 1e-6, 1))
          : Math.log(clamp(1 - item.probability, 1e-6, 1))),
      0,
    ) / predictions.length;
  const bins: CalibrationBin[] = [];
  for (let bin = 0; bin < 10; bin += 1) {
    const low = bin / 10;
    const high = (bin + 1) / 10;
    const members = predictions.filter(
      (item) =>
        item.probability >= low &&
        (bin === 9 ? item.probability <= high : item.probability < high),
    );
    if (members.length === 0) continue;
    bins.push({
      low,
      high,
      count: members.length,
      predicted: (members.reduce((sum, item) => sum + item.probability, 0) / members.length) * 100,
      actual: (members.filter((item) => item.actual === 1).length / members.length) * 100,
    });
  }
  return {
    sample: predictions.length,
    accuracy: (correct / predictions.length) * 100,
    baseRate,
    majorityRate: Math.max(baseRate, 100 - baseRate),
    auc: aucOf(predictions),
    brier,
    logLoss,
    calibration: bins,
  };
}

/**
 * Expanding-window walk-forward with `folds` test chunks. Each fold trains only
 * on rows before its chunk, so no prediction uses its own future.
 */
export function walkForward(
  rows: readonly AiSample[],
  options: { minTrain?: number; folds?: number } = {},
): AiWalkForward {
  const folds = Math.max(1, options.folds ?? 5);
  const minTrain = Math.min(
    options.minTrain ?? 300,
    Math.max(100, Math.floor(rows.length * 0.5)),
  );
  const testCount = rows.length - minTrain;
  if (testCount < 30) return { predictions: [], metrics: null };
  const foldSize = Math.ceil(testCount / folds);
  const predictions: AiPrediction[] = [];
  for (let fold = 0; fold < folds; fold += 1) {
    const start = minTrain + fold * foldSize;
    const end = Math.min(rows.length, start + foldSize);
    if (start >= end) continue;
    const model = trainLogistic(rows.slice(0, start));
    for (let index = start; index < end; index += 1) {
      const row = rows[index]!;
      predictions.push({
        index: row.index,
        timestamp: row.timestamp,
        probability: predictLogistic(model, row.x),
        actual: row.y,
      });
    }
  }
  return { predictions, metrics: metricsOf(predictions) };
}

// ---------------------------------------------------------------------------
// outlook
// ---------------------------------------------------------------------------

function reliabilityOf(metrics: AiMetrics | null): AiReliability {
  if (!metrics || metrics.sample < 100) return "insufficient";
  if (metrics.auc === null || metrics.auc < 55 || metrics.accuracy === null) {
    return "weak";
  }
  // Always predicting the majority class is the baseline to beat. A model that
  // cannot beat it has no skill, however impressive its accuracy looks.
  if (
    metrics.majorityRate !== null &&
    metrics.accuracy <= metrics.majorityRate
  ) {
    return "weak";
  }
  if (metrics.baseRate !== null && metrics.accuracy <= metrics.baseRate) {
    return "weak";
  }
  if (metrics.sample < 300) return "low";
  if (
    metrics.auc >= 58 &&
    metrics.baseRate !== null &&
    metrics.majorityRate !== null &&
    metrics.accuracy >= metrics.majorityRate + 3 &&
    metrics.accuracy >= metrics.baseRate + 5
  ) {
    return "good";
  }
  return "moderate";
}

/**
 * The latest model read for one symbol. The probability is trained on every
 * completed label before the latest session; metrics are walk-forward only.
 */
export function aiOutlook(
  candles: readonly PriceBar[],
  options: AiOptions = {},
): AiOutlook {
  const horizon = Math.max(1, options.horizon ?? 1);
  const rangeHorizon = Math.max(1, options.rangeHorizon ?? 5);
  const minRows = options.minRows ?? 300;
  const dataset = buildDataset(candles, { horizon });
  const empty: AiOutlook = {
    available: false,
    reason: `Needs at least ${minRows} completed feature rows (roughly ${minRows + 260} sessions).`,
    symbol: "",
    asOf: null,
    horizon,
    probability: null,
    baseRate: null,
    edge: null,
    direction: "neutral",
    expectedRange: null,
    referenceLevels: null,
    contributions: [],
    metrics: null,
    reliability: "insufficient",
    sample: dataset.rows.length,
    note: "A model is not shown until there is enough history for an out-of-sample check.",
  };
  if (dataset.rows.length < minRows) return empty;

  const cache = computeSeries(candles);
  const latestIndex = cache.candles.length - 1;
  const latestValues = featureAt(cache, latestIndex);
  if (!latestValues) return { ...empty, reason: "The latest session is missing an indicator value." };
  const symbol = cache.candles[0]?.timestamp ? (cache.candles[0] as { symbol?: string }).symbol ?? "" : "";

  const walk = walkForward(dataset.rows, { folds: options.folds ?? 5 });
  const model = trainLogistic(dataset.rows, { lambda: options.lambda ?? 1 });
  const probability = predictLogistic(model, latestValues);
  const baseRate =
    (dataset.rows.filter((row) => row.y === 1).length / dataset.rows.length) * 100;
  const edge = probability * 100 - baseRate;
  const direction =
    probability >= 0.55 ? "bullish" : probability <= 0.45 ? "bearish" : "neutral";
  const close = cache.closes[latestIndex]!;
  const atrValue = cache.atr14[latestIndex];
  const expectedRange: AiExpectedRange | null = isNum(atrValue)
    ? {
        low: close - 1.28 * atrValue * Math.sqrt(rangeHorizon),
        high: close + 1.28 * atrValue * Math.sqrt(rangeHorizon),
        horizon: rangeHorizon,
        basis: `ATR 14 band over ${rangeHorizon} sessions (±1.28 ATR·√h); a volatility envelope, not a forecast.`,
      }
    : null;
  const referenceLevels: AiReferenceLevels | null =
    isNum(atrValue) && direction !== "neutral"
      ? direction === "bullish"
        ? {
            stop: close - 1.5 * atrValue,
            target: close + 3 * atrValue,
            basis: "1.5 ATR stop / 3 ATR target; a reference geometry, not advice.",
          }
        : {
            stop: close + 1.5 * atrValue,
            target: close - 3 * atrValue,
            basis: "1.5 ATR stop / 3 ATR target; a reference geometry, not advice.",
          }
      : null;

  return {
    available: true,
    reason: null,
    symbol,
    asOf: cache.candles[latestIndex]!.timestamp,
    horizon,
    probability,
    baseRate,
    edge,
    direction,
    expectedRange,
    referenceLevels,
    contributions: featureContributions(model, latestValues),
    metrics: walk.metrics,
    reliability: reliabilityOf(walk.metrics),
    sample: dataset.rows.length,
    note: "Walk-forward logistic model on stored daily candles. Probability is descriptive statistics, not investment advice; compare it with the base rate and the out-of-sample sample size.",
  };
}
