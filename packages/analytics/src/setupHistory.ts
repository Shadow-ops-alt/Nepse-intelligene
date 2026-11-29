import type { PriceBar } from "./quant";
import { rsi } from "./analysis";
import { macd } from "./quant";
import { detectChartPatterns } from "./chartPatterns";
import { analyzeSmc } from "./smc";
import { analyzeVsa, analyzeWyckoff } from "./wyckoff";
import { divergences, marketStructure } from "./technicals";

/**
 * Setup history and forward-return statistics.
 *
 * Each detector emits a signal on the session whose close would have made the
 * setup visible. The evaluator then measures what the stored archive did over
 * the next 5/10/20 sessions, in the signal's direction. All numbers are gross
 * of fees and slippage (the backtester applies those) and overlapping signals
 * make the sample non-independent; the output says so.
 */

export type SetupSystem =
  | "chart-pattern"
  | "smc"
  | "vsa"
  | "wyckoff"
  | "divergence"
  | "mean-reversion"
  | "turtle"
  | "price-action"
  | "momentum";

export type SetupBias = "bullish" | "bearish";

export interface SetupSignal {
  system: SetupSystem;
  label: string;
  bias: SetupBias;
  /** Session whose close made the setup visible. */
  index: number;
  entry?: number;
  stop?: number;
  target?: number;
}

export interface SignalOutcome {
  horizon: number;
  /** Raw close-to-close return, percent. */
  returnPercent: number;
  /** Return in the signal's direction; a bearish win is positive here. */
  directionalReturn: number;
  win: boolean;
  /** Maximum favourable excursion over the horizon, percent (positive). */
  mfe: number;
  /** Maximum adverse excursion over the horizon, percent (positive). */
  mae: number;
}

export interface EvaluatedSetupSignal extends SetupSignal {
  /** Session timestamp the signal was evaluated on. */
  timestamp: string;
  close: number;
  outcomes: SignalOutcome[];
}

export interface HorizonStats {
  horizon: number;
  sample: number;
  wins: number;
  /** Percentage of directional wins, 0–100. */
  winRate: number | null;
  /** 95% Wilson interval for the win rate, 0–100. */
  winRateLow: number | null;
  winRateHigh: number | null;
  avgReturn: number | null;
  medianReturn: number | null;
  avgMfe: number | null;
  avgMae: number | null;
  best: number | null;
  worst: number | null;
}

export interface LabelSummary {
  label: string;
  count: number;
  stats: HorizonStats[];
}

export interface SetupHistory {
  system: SetupSystem;
  label: string | null;
  signals: EvaluatedSetupSignal[];
  stats: HorizonStats[];
  labels: LabelSummary[];
  note: string;
}

export interface SetupHistoryOptions {
  horizons?: number[];
  /** Keep only signals with this exact label. */
  label?: string;
  /** Keep only signals in this direction. */
  bias?: SetupBias;
}

function ascending(candles: readonly PriceBar[]): PriceBar[] {
  const copy = [...candles];
  copy.sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  return copy;
}

function round(value: number | null | undefined, digits = 2): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function dedupe(signals: SetupSignal[]): SetupSignal[] {
  const seen = new Set<string>();
  const out: SetupSignal[] = [];
  for (const signal of signals) {
    const key = `${signal.system}|${signal.label}|${signal.bias}|${signal.index}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(signal);
  }
  return out;
}

// ---------------------------------------------------------------------------
// detectors
// ---------------------------------------------------------------------------

function chartPatternSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const patterns = detectChartPatterns(candles, {
    lookback: candles.length,
    includeForming: false,
  });
  const out: SetupSignal[] = [];
  for (const pattern of patterns) {
    if (pattern.status !== "confirmed") continue;
    if (pattern.bias === "neutral" || pattern.neckline === undefined) continue;
    const direction = pattern.bias === "bullish" ? 1 : -1;
    let breakout: number | null = null;
    for (
      let index = pattern.endIndex + 1;
      index < Math.min(candles.length, pattern.endIndex + 60);
      index += 1
    ) {
      if (direction * (candles[index]!.close - pattern.neckline) > 0) {
        breakout = index;
        break;
      }
    }
    if (breakout === null) continue;
    out.push({
      system: "chart-pattern",
      label: pattern.name,
      bias: pattern.bias,
      index: breakout,
      entry: pattern.neckline,
      ...(pattern.target !== undefined ? { target: pattern.target } : {}),
    });
  }
  return out;
}

function smcSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const smc = analyzeSmc(candles, { lookback: candles.length });
  const out: SetupSignal[] = [];
  for (const sweep of smc.sweeps) {
    out.push({
      system: "smc",
      label: `${sweep.kind} sweep`,
      bias: sweep.kind,
      index: sweep.index,
      stop: sweep.extreme,
    });
  }
  for (const block of smc.orderBlocks) {
    if (block.invalidated) continue;
    for (
      let index = block.displacementIndex + 1;
      index < Math.min(candles.length, block.displacementIndex + 40);
      index += 1
    ) {
      const candle = candles[index]!;
      if (candle.low <= block.high && candle.high >= block.low) {
        out.push({
          system: "smc",
          label: `${block.kind} order block retest`,
          bias: block.kind,
          index,
          entry: block.kind === "bullish" ? block.high : block.low,
          stop: block.kind === "bullish" ? block.low : block.high,
        });
        break;
      }
    }
  }
  for (const event of smc.structure) {
    out.push({
      system: "smc",
      label: `${event.type} ${event.direction}`,
      bias: event.direction,
      index: event.index,
    });
  }
  return out;
}

function vsaSignals(candles: readonly PriceBar[]): SetupSignal[] {
  return analyzeVsa(candles, { lookback: candles.length })
    .filter((signal) => signal.bias !== "neutral")
    .map((signal) => ({
      system: "vsa" as const,
      label: signal.type,
      bias: signal.bias as SetupBias,
      index: signal.index,
    }));
}

function wyckoffSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const analysis = analyzeWyckoff(candles);
  const out: SetupSignal[] = [];
  for (const event of analysis.events) {
    if (event.bias === "neutral") continue;
    out.push({
      system: "wyckoff",
      label: event.type,
      bias: event.bias,
      index: event.index,
    });
  }
  return out;
}

function divergenceSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const oscillator = rsi(
    candles.map((candle) => candle.close),
    14,
  );
  return divergences(candles, oscillator, 3, 3, 60).map((divergence) => ({
    system: "divergence" as const,
    label: divergence.type.replaceAll("-", " "),
    bias: divergence.type.endsWith("bullish")
      ? ("bullish" as const)
      : ("bearish" as const),
    index: divergence.toIndex,
  }));
}

function meanReversionSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const values = rsi(
    candles.map((candle) => candle.close),
    14,
  );
  const out: SetupSignal[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    const previous = values[index - 1];
    const current = values[index];
    if (previous === null || previous === undefined) continue;
    if (current === null || current === undefined) continue;
    if (previous <= 30 && current > 30) {
      out.push({
        system: "mean-reversion",
        label: "RSI crossed above 30",
        bias: "bullish",
        index,
      });
    } else if (previous >= 70 && current < 70) {
      out.push({
        system: "mean-reversion",
        label: "RSI crossed below 70",
        bias: "bearish",
        index,
      });
    }
  }
  return out;
}

function turtleSignals(candles: readonly PriceBar[], period = 20): SetupSignal[] {
  const out: SetupSignal[] = [];
  for (let index = period; index < candles.length; index += 1) {
    let priorHigh = -Infinity;
    let priorLow = Infinity;
    for (let offset = index - period; offset < index; offset += 1) {
      const candle = candles[offset]!;
      if (candle.high > priorHigh) priorHigh = candle.high;
      if (candle.low < priorLow) priorLow = candle.low;
    }
    const close = candles[index]!.close;
    if (close > priorHigh) {
      out.push({
        system: "turtle",
        label: `${period}-session breakout`,
        bias: "bullish",
        index,
      });
    } else if (close < priorLow) {
      out.push({
        system: "turtle",
        label: `${period}-session breakdown`,
        bias: "bearish",
        index,
      });
    }
  }
  return out;
}

function priceActionSignals(candles: readonly PriceBar[]): SetupSignal[] {
  return marketStructure(candles, 5, 5).map((event) => ({
    system: "price-action" as const,
    label: `${event.type} ${event.direction}`,
    bias: event.direction,
    index: event.index,
  }));
}

function momentumSignals(candles: readonly PriceBar[]): SetupSignal[] {
  const closes = candles.map((candle) => candle.close);
  const series = macd(closes);
  const out: SetupSignal[] = [];
  for (let index = 1; index < candles.length; index += 1) {
    const linePrevious = series.macd[index - 1];
    const signalPrevious = series.signal[index - 1];
    const line = series.macd[index];
    const signal = series.signal[index];
    if (
      linePrevious === null ||
      linePrevious === undefined ||
      signalPrevious === null ||
      signalPrevious === undefined ||
      line === null ||
      line === undefined ||
      signal === null ||
      signal === undefined
    ) {
      continue;
    }
    if (linePrevious <= signalPrevious && line > signal) {
      out.push({
        system: "momentum",
        label: "MACD crossed above signal",
        bias: "bullish",
        index,
      });
    } else if (linePrevious >= signalPrevious && line < signal) {
      out.push({
        system: "momentum",
        label: "MACD crossed below signal",
        bias: "bearish",
        index,
      });
    }
  }
  return out;
}

/** Emits every signal a given system would have produced on the series. */
export function collectSetupSignals(
  candles: readonly PriceBar[],
  system: SetupSystem,
): SetupSignal[] {
  const sorted = ascending(candles);
  const signals =
    system === "chart-pattern"
      ? chartPatternSignals(sorted)
      : system === "smc"
        ? smcSignals(sorted)
        : system === "vsa"
          ? vsaSignals(sorted)
          : system === "wyckoff"
            ? wyckoffSignals(sorted)
            : system === "divergence"
              ? divergenceSignals(sorted)
              : system === "mean-reversion"
                ? meanReversionSignals(sorted)
                : system === "turtle"
                  ? turtleSignals(sorted)
                  : system === "price-action"
                    ? priceActionSignals(sorted)
                    : momentumSignals(sorted);
  return dedupe(signals).sort((a, b) => a.index - b.index);
}

// ---------------------------------------------------------------------------
// evaluation
// ---------------------------------------------------------------------------

function evaluateSignal(
  candles: readonly PriceBar[],
  signal: SetupSignal,
  horizons: readonly number[],
): EvaluatedSetupSignal {
  const entry = candles[signal.index]?.close ?? 0;
  const direction = signal.bias === "bullish" ? 1 : -1;
  const outcomes: SignalOutcome[] = [];
  for (const horizon of horizons) {
    const exitIndex = signal.index + horizon;
    if (exitIndex >= candles.length || !(entry > 0)) continue;
    const exit = candles[exitIndex]!.close;
    const returnPercent = ((exit - entry) / entry) * 100;
    let highest = -Infinity;
    let lowest = Infinity;
    for (let index = signal.index + 1; index <= exitIndex; index += 1) {
      const candle = candles[index]!;
      if (candle.high > highest) highest = candle.high;
      if (candle.low < lowest) lowest = candle.low;
    }
    const mfe =
      direction === 1
        ? ((highest - entry) / entry) * 100
        : ((entry - lowest) / entry) * 100;
    const mae =
      direction === 1
        ? ((entry - lowest) / entry) * 100
        : ((highest - entry) / entry) * 100;
    const directionalReturn = returnPercent * direction;
    outcomes.push({
      horizon,
      returnPercent: round(returnPercent, 2) ?? 0,
      directionalReturn: round(directionalReturn, 2) ?? 0,
      win: directionalReturn > 0,
      mfe: round(mfe, 2) ?? 0,
      mae: round(mae, 2) ?? 0,
    });
  }
  return { ...signal, timestamp: candles[signal.index]?.timestamp ?? "", close: entry, outcomes };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1]! + sorted[middle]!) / 2
    : sorted[middle]!;
}

function wilson(wins: number, sample: number): [number | null, number | null] {
  if (sample === 0) return [null, null];
  const z = 1.96;
  const proportion = wins / sample;
  const denominator = 1 + (z * z) / sample;
  const centre = proportion + (z * z) / (2 * sample);
  const margin = z * Math.sqrt((proportion * (1 - proportion)) / sample + (z * z) / (4 * sample * sample));
  return [
    round(Math.max(0, ((centre - margin) / denominator) * 100), 1),
    round(Math.min(100, ((centre + margin) / denominator) * 100), 1),
  ];
}

function horizonStats(
  signals: readonly EvaluatedSetupSignal[],
  horizon: number,
): HorizonStats {
  const outcomes = signals
    .flatMap((signal) => signal.outcomes)
    .filter((outcome) => outcome.horizon === horizon);
  const sample = outcomes.length;
  const values = outcomes.map((outcome) => outcome.directionalReturn);
  const wins = outcomes.filter((outcome) => outcome.win).length;
  const [winRateLow, winRateHigh] = wilson(wins, sample);
  return {
    horizon,
    sample,
    wins,
    winRate: sample > 0 ? round((wins / sample) * 100, 1) : null,
    winRateLow,
    winRateHigh,
    avgReturn:
      sample > 0
        ? round(values.reduce((sum, value) => sum + value, 0) / sample, 2)
        : null,
    medianReturn: round(median(values), 2),
    avgMfe:
      sample > 0
        ? round(
            outcomes.reduce((sum, outcome) => sum + outcome.mfe, 0) / sample,
            2,
          )
        : null,
    avgMae:
      sample > 0
        ? round(
            outcomes.reduce((sum, outcome) => sum + outcome.mae, 0) / sample,
            2,
          )
        : null,
    best: sample > 0 ? round(Math.max(...values), 2) : null,
    worst: sample > 0 ? round(Math.min(...values), 2) : null,
  };
}

/** Forward-return statistics for an evaluated signal set. */
export function signalStats(
  signals: readonly EvaluatedSetupSignal[],
  horizons: readonly number[] = [5, 10, 20],
): HorizonStats[] {
  return horizons.map((horizon) => horizonStats(signals, horizon));
}

/**
 * Full setup history for one system. Signals are evaluated on the same close
 * that revealed them; forward windows that run past the last stored session are
 * skipped rather than truncated.
 */
export function setupHistory(
  candles: readonly PriceBar[],
  system: SetupSystem,
  options: SetupHistoryOptions = {},
): SetupHistory {
  const sorted = ascending(candles);
  const horizons = options.horizons ?? [5, 10, 20];
  const signals = collectSetupSignals(sorted, system).filter(
    (signal) =>
      (!options.label || signal.label === options.label) &&
      (!options.bias || signal.bias === options.bias),
  );
  const evaluated = signals.map((signal) =>
    evaluateSignal(sorted, signal, horizons),
  );
  const byLabel = new Map<string, EvaluatedSetupSignal[]>();
  for (const signal of evaluated) {
    const list = byLabel.get(signal.label) ?? [];
    list.push(signal);
    byLabel.set(signal.label, list);
  }
  const labels: LabelSummary[] = [...byLabel.entries()]
    .map(([label, list]) => ({
      label,
      count: list.length,
      stats: signalStats(list, horizons),
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  return {
    system,
    label: options.label ?? null,
    signals: evaluated,
    stats: signalStats(evaluated, horizons),
    labels,
    note: "Evaluated on the signal close. Returns are gross of fees and slippage; overlapping signals make the sample non-independent.",
  };
}
