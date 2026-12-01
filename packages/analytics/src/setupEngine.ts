import { rsi } from "./analysis";
import {
  atr,
  detectPatternsAt,
  macd,
  type CandlePattern,
  type PriceBar,
} from "./quant";
import {
  divergences,
  supportResistanceZones,
  swingPoints,
  supplyDemandZones,
} from "./technicals";
import { analyzeSmc } from "./smc";
import { analyzeVsa, analyzeWyckoff } from "./wyckoff";
import { detectChartPatterns } from "./chartPatterns";
import {
  labeledSwings,
  smartTrendlines,
  type LabeledSwing,
  type SmartTrendline,
} from "./structure";

/**
 * Unified trade-setup engine.
 *
 * Each detector turns a structure or indicator reading into an actionable
 * geometry: side, entry, stop, first/second target, risk per share and reward
 * per share. The engine does not predict prices; it makes the rules visible and
 * comparable. Sell setups are research for exits or short-side study — NEPSE
 * delivery has no general short leg.
 */

export type TradeSetupSystem =
  | "smc"
  | "ict"
  | "wyckoff"
  | "vsa"
  | "trendline"
  | "support-resistance"
  | "breakout-retest"
  | "candlestick-volume"
  | "divergence"
  | "chart-pattern"
  | "momentum"
  | "confluence";

export type SetupSide = "buy" | "sell";
export type SetupStatus = "triggered" | "waiting" | "confirmed";

export interface TradeSetup {
  id: string;
  symbol: string;
  system: TradeSetupSystem;
  label: string;
  side: SetupSide;
  status: SetupStatus;
  index: number;
  timestamp: string;
  entry: number;
  stop: number;
  targets: number[];
  riskPerShare: number;
  rewardPerShare: number;
  riskReward: number;
  confidence: number;
  /** Chart-pattern id (double-top, head-and-shoulders, …) when applicable. */
  patternType?: string;
  reasons: string[];
}

export interface SetupOptions {
  symbol?: string;
  /** Setups older than this many sessions are dropped. Default 30. */
  maxAge?: number;
  /** Minimum reward:risk. Default 0.8. */
  minRiskReward?: number;
  /** Minimum confidence, 0–100. Default 30. */
  minConfidence?: number;
  /** Maximum setups returned. Default 60. */
  limit?: number;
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

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function volumeRatio(candles: readonly PriceBar[], index: number, period = 20): number {
  if (index < period) return 1;
  let total = 0;
  for (let offset = index - period; offset < index; offset += 1) {
    total += candles[offset]!.volume;
  }
  const average = total / period;
  return average > 0 ? candles[index]!.volume / average : 1;
}

function symbolOf(candles: readonly PriceBar[], explicit?: string): string {
  if (explicit) return explicit.toUpperCase();
  const first = candles[0] as { symbol?: string } | undefined;
  return (first?.symbol ?? "").toUpperCase();
}

interface SetupDraft {
  system: TradeSetupSystem;
  label: string;
  side: SetupSide;
  status: SetupStatus;
  index: number;
  entry: number;
  stop: number;
  target?: number;
  confidence: number;
  patternType?: string;
  reasons: string[];
}

function buildSetup(
  candles: readonly PriceBar[],
  symbol: string,
  draft: SetupDraft,
): TradeSetup | null {
  const direction = draft.side === "buy" ? 1 : -1;
  const entry = draft.entry;
  const stop = draft.stop;
  if (!(entry > 0) || !(stop > 0)) return null;
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return null;
  // The stop must be on the losing side of the entry.
  if (direction * (entry - stop) <= 0) return null;
  const primary =
    isNum(draft.target) && direction * (draft.target - entry) > 0
      ? draft.target
      : entry + direction * 2 * risk;
  const secondary = entry + direction * 3.5 * risk;
  const targets = [round(primary), round(secondary)]
    .filter((value, index, list) => value > 0 && list.indexOf(value) === index)
    .sort((a, b) => (direction === 1 ? a - b : b - a));
  if (targets.length === 0) return null;
  const reward = Math.abs(targets[0]! - entry);
  const riskReward = reward / risk;
  const candle = candles[draft.index];
  return {
    id: `${symbol}|${draft.system}|${draft.side}|${draft.label}|${draft.index}`,
    symbol,
    system: draft.system,
    label: draft.label,
    side: draft.side,
    status: draft.status,
    index: draft.index,
    timestamp: candle?.timestamp ?? "",
    entry: round(entry),
    stop: round(stop),
    targets,
    riskPerShare: round(risk),
    rewardPerShare: round(reward),
    riskReward: round(riskReward, 2),
    confidence: round(clamp(draft.confidence, 0, 100), 0),
    ...(draft.patternType ? { patternType: draft.patternType } : {}),
    reasons: draft.reasons,
  };
}

function push(
  out: TradeSetup[],
  candles: readonly PriceBar[],
  symbol: string,
  draft: SetupDraft,
): void {
  const setup = buildSetup(candles, symbol, draft);
  if (setup) out.push(setup);
}

// ---------------------------------------------------------------------------
// SMC / ICT
// ---------------------------------------------------------------------------

function smcSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const smc = analyzeSmc(candles, { lookback: Math.min(candles.length, 400) });
  const last = candles.at(-1)!;
  const lastIndex = candles.length - 1;
  const age = (index: number) => lastIndex - index;

  for (const block of smc.orderBlocks) {
    if (block.invalidated || age(block.displacementIndex) > 60) continue;
    const buy = block.kind === "bullish";
    const entry = buy ? block.high : block.low;
    const stop = buy ? block.low : block.high;
    const target = smc.dealingRange
      ? buy
        ? smc.dealingRange.high
        : smc.dealingRange.low
      : entry + (buy ? 2 : -2) * Math.abs(entry - stop);
    const inside = last.low <= block.high && last.high >= block.low;
    push(out, candles, symbol, {
      system: "smc",
      label: `${buy ? "Bullish" : "Bearish"} order block`,
      side: buy ? "buy" : "sell",
      status: inside ? "triggered" : "waiting",
      index: block.displacementIndex,
      entry,
      stop,
      target,
      confidence: 52 + Math.min(20, block.strength * 6) + (block.mitigated ? 0 : 8),
      reasons: [
        `${block.kind} order block ${round(block.low)}–${round(block.high)}`,
        `${block.strength.toFixed(1)}× ATR displacement`,
        inside ? "price is inside the zone" : "waiting for a retest",
      ],
    });
  }

  for (const gap of smc.fairValueGaps) {
    if (gap.filled || age(gap.index) > 60) continue;
    const buy = gap.kind === "bullish";
    const entry = buy ? gap.high : gap.low;
    const stop = buy ? gap.low : gap.high;
    const inside = last.low <= gap.high && last.high >= gap.low;
    push(out, candles, symbol, {
      system: "smc",
      label: `${buy ? "Bullish" : "Bearish"} fair-value gap`,
      side: buy ? "buy" : "sell",
      status: inside ? "triggered" : "waiting",
      index: gap.index,
      entry,
      stop,
      confidence: 48 + Math.min(18, gap.sizePct * 4),
      reasons: [
        `unfilled ${gap.kind} FVG ${round(gap.low)}–${round(gap.high)}`,
        inside ? "price is filling the gap" : "waiting for the gap retest",
      ],
    });
  }

  for (const sweep of smc.sweeps) {
    if (age(sweep.index) > 10) continue;
    const buy = sweep.kind === "bullish";
    const entry = last.close;
    const stop = sweep.extreme;
    push(out, candles, symbol, {
      system: "smc",
      label: `${buy ? "Bullish" : "Bearish"} liquidity sweep`,
      side: buy ? "buy" : "sell",
      status: "triggered",
      index: sweep.index,
      entry,
      stop,
      confidence: 55,
      reasons: [
        `${sweep.kind} sweep of ${round(sweep.level)}, wick ${round(sweep.extreme)}`,
      ],
    });
  }

  const range = smc.dealingRange;
  if (range) {
    const latestStructure = smc.structure.at(-1);
    if (range.position <= 0.35 && latestStructure?.direction === "bullish") {
      const entry = range.oteBuyHigh;
      const stop = range.low;
      push(out, candles, symbol, {
        system: "ict",
        label: "Discount OTE long",
        side: "buy",
        status: range.position <= 0.25 ? "triggered" : "waiting",
        index: lastIndex,
        entry,
        stop,
        target: range.equilibrium,
        confidence: 58,
        reasons: [
          `price in the discount (${(range.position * 100).toFixed(0)}% of range)`,
          `OTE ${round(range.oteBuyLow)}–${round(range.oteBuyHigh)}`,
          `structure ${latestStructure.type} ${latestStructure.direction}`,
        ],
      });
    }
    if (range.position >= 0.65 && latestStructure?.direction === "bearish") {
      const entry = range.oteSellLow;
      const stop = range.high;
      push(out, candles, symbol, {
        system: "ict",
        label: "Premium OTE short",
        side: "sell",
        status: range.position >= 0.75 ? "triggered" : "waiting",
        index: lastIndex,
        entry,
        stop,
        target: range.equilibrium,
        confidence: 58,
        reasons: [
          `price in the premium (${(range.position * 100).toFixed(0)}% of range)`,
          `OTE ${round(range.oteSellLow)}–${round(range.oteSellHigh)}`,
          `structure ${latestStructure.type} ${latestStructure.direction}`,
        ],
      });
    }
  }

  const structure = smc.structure.at(-1);
  if (structure && age(structure.index) <= 20) {
    const buy = structure.direction === "bullish";
    const swing = swingPoints(candles, 3, 3)
      .filter((point) =>
        buy ? point.type === "low" : point.type === "high",
      )
      .filter((point) => point.index <= structure.index)
      .at(-1);
    const entry = last.close;
    const stop = swing
      ? swing.price
      : entry - (buy ? 1.5 : -1.5) * atrValue;
    push(out, candles, symbol, {
      system: "smc",
      label: `${structure.type} ${buy ? "bullish" : "bearish"} continuation`,
      side: buy ? "buy" : "sell",
      status: "triggered",
      index: structure.index,
      entry,
      stop,
      confidence: structure.type === "CHoCH" ? 56 : 50,
      reasons: [
        `${structure.type} ${structure.direction} at ${round(structure.level)}`,
      ],
    });
  }
}

// ---------------------------------------------------------------------------
// Wyckoff, VSA
// ---------------------------------------------------------------------------

function wyckoffSetups(
  candles: PriceBar[],
  symbol: string,
  out: TradeSetup[],
): void {
  const analysis = analyzeWyckoff(candles);
  if (!analysis.range) return;
  const lastIndex = candles.length - 1;
  const last = candles.at(-1)!;
  if (analysis.phase === "accumulation" || analysis.phase === "markup") {
    push(out, candles, symbol, {
      system: "wyckoff",
      label: `Wyckoff ${analysis.phase}`,
      side: "buy",
      status: analysis.phase === "markup" ? "triggered" : "waiting",
      index: lastIndex,
      entry: last.close,
      stop: analysis.range.low,
      target: analysis.range.high,
      confidence: 45 + analysis.confidence * 35,
      reasons: [
        `phase ${analysis.phase} (${(analysis.confidence * 100).toFixed(0)}% fit)`,
        `range ${round(analysis.range.low)}–${round(analysis.range.high)}`,
      ],
    });
  } else if (analysis.phase === "distribution" || analysis.phase === "markdown") {
    push(out, candles, symbol, {
      system: "wyckoff",
      label: `Wyckoff ${analysis.phase}`,
      side: "sell",
      status: analysis.phase === "markdown" ? "triggered" : "waiting",
      index: lastIndex,
      entry: last.close,
      stop: analysis.range.high,
      target: analysis.range.low,
      confidence: 45 + analysis.confidence * 35,
      reasons: [
        `phase ${analysis.phase} (${(analysis.confidence * 100).toFixed(0)}% fit)`,
        `range ${round(analysis.range.low)}–${round(analysis.range.high)}`,
      ],
    });
  }
  const event = analysis.events.at(-1);
  if (event && lastIndex - event.index <= 5) {
    const buy = event.bias === "bullish";
    if (event.bias !== "neutral") {
      push(out, candles, symbol, {
        system: "wyckoff",
        label: `Wyckoff ${event.type}`,
        side: buy ? "buy" : "sell",
        status: "triggered",
        index: event.index,
        entry: last.close,
        stop: buy ? analysis.range.low : analysis.range.high,
        confidence: 58,
        reasons: [event.description],
      });
    }
  }
}

function vsaSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  const last = candles.at(-1)!;
  const signal = analyzeVsa(candles, { lookback: 60 })
    .filter((item) => item.bias !== "neutral")
    .filter((item) => lastIndex - item.index <= 5)
    .at(-1);
  if (!signal) return;
  const buy = signal.bias === "bullish";
  push(out, candles, symbol, {
    system: "vsa",
    label: `VSA ${signal.type.replaceAll("-", " ")}`,
    side: buy ? "buy" : "sell",
    status: "triggered",
    index: signal.index,
    entry: last.close,
    stop: buy ? last.low - 0.5 * atrValue : last.high + 0.5 * atrValue,
    confidence: 44 + Math.min(20, signal.volumeRatio * 5),
    reasons: [signal.description],
  });
}

// ---------------------------------------------------------------------------
// Trendlines, support/resistance, breakout/retest, candle+volume
// ---------------------------------------------------------------------------

function trendlineSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const last = candles.at(-1)!;
  const lastIndex = candles.length - 1;
  const ratio = volumeRatio(candles, lastIndex);
  const bullishCandle = last.close > last.open;
  const bearishCandle = last.close < last.open;
  const lines = smartTrendlines(candles);
  for (const line of lines) {
    if (!line.nearPrice && Math.abs(line.distancePercent) > 3) continue;
    const at = line.currentPrice;
    if (line.kind === "support") {
      if (line.broken) {
        push(out, candles, symbol, {
          system: "trendline",
          label: "Broken support retest (short)",
          side: "sell",
          status: Math.abs(line.distancePercent) <= 1 ? "triggered" : "waiting",
          index: lastIndex,
          entry: at,
          stop: at + 0.5 * atrValue,
          confidence: 42 + line.touches * 4,
          reasons: [
            `support ${round(at)} broke at ${round(candles[line.breakIndex ?? lastIndex]!.close)}`,
            `${line.touches} touches`,
          ],
        });
      } else if (bullishCandle && ratio >= 1.2) {
        push(out, candles, symbol, {
          system: "trendline",
          label: "Trendline support bounce",
          side: "buy",
          status: "triggered",
          index: lastIndex,
          entry: at,
          stop: at - 0.6 * atrValue,
          confidence: 48 + line.touches * 5 + Math.min(10, ratio * 3),
          reasons: [
            `rising support at ${round(at)} (${line.touches} touches)`,
            `bullish candle on ${ratio.toFixed(1)}× volume`,
          ],
        });
      }
    } else {
      if (line.broken) {
        push(out, candles, symbol, {
          system: "trendline",
          label: "Broken resistance retest (long)",
          side: "buy",
          status: Math.abs(line.distancePercent) <= 1 ? "triggered" : "waiting",
          index: lastIndex,
          entry: at,
          stop: at - 0.5 * atrValue,
          confidence: 42 + line.touches * 4,
          reasons: [
            `resistance ${round(at)} broke; waiting for the retest`,
            `${line.touches} touches`,
          ],
        });
      } else if (bearishCandle && ratio >= 1.2) {
        push(out, candles, symbol, {
          system: "trendline",
          label: "Trendline resistance rejection",
          side: "sell",
          status: "triggered",
          index: lastIndex,
          entry: at,
          stop: at + 0.6 * atrValue,
          confidence: 48 + line.touches * 5 + Math.min(10, ratio * 3),
          reasons: [
            `falling resistance at ${round(at)} (${line.touches} touches)`,
            `bearish candle on ${ratio.toFixed(1)}× volume`,
          ],
        });
      }
    }
  }
}

function levelSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const last = candles.at(-1)!;
  const lastIndex = candles.length - 1;
  const ratio = volumeRatio(candles, lastIndex);
  const bullishCandle = last.close > last.open;
  const bearishCandle = last.close < last.open;
  const zones = supportResistanceZones(candles);
  for (const zone of zones) {
    const distance = Math.abs(last.close - zone.mid) / last.close;
    if (distance > 0.02) continue;
    if (zone.kind === "support" && bullishCandle && ratio >= 1.2) {
      push(out, candles, symbol, {
        system: "support-resistance",
        label: "Support bounce with volume",
        side: "buy",
        status: "triggered",
        index: lastIndex,
        entry: last.close,
        stop: zone.low - 0.4 * atrValue,
        confidence: 50 + zone.touches * 4 + Math.min(8, ratio * 2),
        reasons: [
          `support ${round(zone.low)}–${round(zone.high)} (${zone.touches} touches)`,
          `bullish candle on ${ratio.toFixed(1)}× volume`,
        ],
      });
    }
    if (zone.kind === "resistance" && bearishCandle && ratio >= 1.2) {
      push(out, candles, symbol, {
        system: "support-resistance",
        label: "Resistance rejection with volume",
        side: "sell",
        status: "triggered",
        index: lastIndex,
        entry: last.close,
        stop: zone.high + 0.4 * atrValue,
        confidence: 50 + zone.touches * 4 + Math.min(8, ratio * 2),
        reasons: [
          `resistance ${round(zone.low)}–${round(zone.high)} (${zone.touches} touches)`,
          `bearish candle on ${ratio.toFixed(1)}× volume`,
        ],
      });
    }
  }
  const supply = supplyDemandZones(candles);
  for (const zone of supply) {
    const distance = Math.abs(last.close - (zone.low + zone.high) / 2) / last.close;
    if (distance > 0.02) continue;
    const buy = zone.kind === "demand";
    if (buy ? !bullishCandle : !bearishCandle) continue;
    if (ratio < 1.2) continue;
    push(out, candles, symbol, {
      system: "support-resistance",
      label: `${buy ? "Demand" : "Supply"} zone ${zone.fresh ? "fresh" : "tested"}`,
      side: buy ? "buy" : "sell",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: buy ? zone.low - 0.4 * atrValue : zone.high + 0.4 * atrValue,
      confidence: 50 + (zone.fresh ? 8 : 0) + Math.min(8, ratio * 2),
      reasons: [
        `${zone.kind} ${round(zone.low)}–${round(zone.high)}`,
        `${ratio.toFixed(1)}× volume on the reaction candle`,
      ],
    });
  }
}

function breakoutSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  if (lastIndex < 21) return;
  const last = candles[lastIndex]!;
  const ratio = volumeRatio(candles, lastIndex);
  let priorHigh = -Infinity;
  let priorLow = Infinity;
  for (let index = lastIndex - 20; index < lastIndex; index += 1) {
    priorHigh = Math.max(priorHigh, candles[index]!.high);
    priorLow = Math.min(priorLow, candles[index]!.low);
  }
  if (last.close > priorHigh && ratio >= 1.5) {
    push(out, candles, symbol, {
      system: "breakout-retest",
      label: "20-session breakout",
      side: "buy",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: priorHigh - 0.5 * atrValue,
      confidence: 55 + Math.min(10, ratio * 3),
      reasons: [
        `close ${round(last.close)} above the prior 20-session high ${round(priorHigh)}`,
        `${ratio.toFixed(1)}× average volume`,
      ],
    });
  }
  if (last.close < priorLow && ratio >= 1.5) {
    push(out, candles, symbol, {
      system: "breakout-retest",
      label: "20-session breakdown",
      side: "sell",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: priorLow + 0.5 * atrValue,
      confidence: 55 + Math.min(10, ratio * 3),
      reasons: [
        `close ${round(last.close)} below the prior 20-session low ${round(priorLow)}`,
        `${ratio.toFixed(1)}× average volume`,
      ],
    });
  }
  // A breakout in the last 10 sessions followed by a pullback to the level.
  for (let index = Math.max(21, lastIndex - 10); index < lastIndex; index += 1) {
    const candle = candles[index]!;
    let high = -Infinity;
    let low = Infinity;
    for (let offset = index - 20; offset < index; offset += 1) {
      high = Math.max(high, candles[offset]!.high);
      low = Math.min(low, candles[offset]!.low);
    }
    if (candle.close > high && Math.abs(last.close - high) / high <= 0.012) {
      push(out, candles, symbol, {
        system: "breakout-retest",
        label: "Breakout retest",
        side: "buy",
        status: "waiting",
        index,
        entry: high,
        stop: high - 0.7 * atrValue,
        confidence: 52,
        reasons: [
          `breakout at ${round(high)} on ${round(candle.close)}`,
          "price is back at the breakout level",
        ],
      });
      break;
    }
    if (candle.close < low && Math.abs(last.close - low) / low <= 0.012) {
      push(out, candles, symbol, {
        system: "breakout-retest",
        label: "Breakdown retest",
        side: "sell",
        status: "waiting",
        index,
        entry: low,
        stop: low + 0.7 * atrValue,
        confidence: 52,
        reasons: [
          `breakdown at ${round(low)} on ${round(candle.close)}`,
          "price is back at the breakdown level",
        ],
      });
      break;
    }
  }
}

function candleVolumeSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  const last = candles[lastIndex]!;
  const ratio = volumeRatio(candles, lastIndex);
  if (ratio < 1.5) return;
  const patterns: CandlePattern[] = detectPatternsAt(candles, lastIndex);
  const bullish = patterns.find((pattern) => pattern.bias === "bullish");
  const bearish = patterns.find((pattern) => pattern.bias === "bearish");
  const zones = supportResistanceZones(candles);
  const nearSupport = zones.some(
    (zone) =>
      zone.kind === "support" &&
      Math.abs(last.close - zone.mid) / last.close <= 0.025,
  );
  const nearResistance = zones.some(
    (zone) =>
      zone.kind === "resistance" &&
      Math.abs(last.close - zone.mid) / last.close <= 0.025,
  );
  if (bullish && (nearSupport || !nearResistance)) {
    push(out, candles, symbol, {
      system: "candlestick-volume",
      label: `${bullish.name} at a level`,
      side: "buy",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: last.low - 0.4 * atrValue,
      confidence: 46 + Math.min(15, ratio * 4) + (nearSupport ? 8 : 0),
      reasons: [
        `${bullish.name} on ${ratio.toFixed(1)}× volume`,
        nearSupport ? "at support" : "with the trend",
      ],
    });
  }
  if (bearish && (nearResistance || !nearSupport)) {
    push(out, candles, symbol, {
      system: "candlestick-volume",
      label: `${bearish.name} at a level`,
      side: "sell",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: last.high + 0.4 * atrValue,
      confidence: 46 + Math.min(15, ratio * 4) + (nearResistance ? 8 : 0),
      reasons: [
        `${bearish.name} on ${ratio.toFixed(1)}× volume`,
        nearResistance ? "at resistance" : "against the trend",
      ],
    });
  }
}

// ---------------------------------------------------------------------------
// Divergence, chart patterns, momentum
// ---------------------------------------------------------------------------

function divergenceSetups(
  candles: PriceBar[],
  symbol: string,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  const last = candles[lastIndex]!;
  const closes = candles.map((candle) => candle.close);
  const pairs: Array<{ name: string; series: Array<number | null> }> = [
    { name: "RSI", series: rsi(closes, 14) },
    { name: "MACD", series: macd(closes).macd },
  ];
  for (const pair of pairs) {
    const latest = divergences(candles, pair.series, 3, 3, 60)
      .filter((item) => lastIndex - item.toIndex <= 12)
      .at(-1);
    if (!latest) continue;
    const buy = latest.type.endsWith("bullish");
    const swing = candles[latest.toIndex]!;
    push(out, candles, symbol, {
      system: "divergence",
      label: `${pair.name} ${latest.type.replaceAll("-", " ")}`,
      side: buy ? "buy" : "sell",
      status: "triggered",
      index: latest.toIndex,
      entry: last.close,
      stop: buy ? swing.low : swing.high,
      confidence: latest.type.startsWith("exaggerated")
        ? 64
        : latest.type.startsWith("hidden")
          ? 48
          : 55,
      reasons: [
        `${pair.name} ${latest.type.replaceAll("-", " ")} divergence`,
        `swing ${candles[latest.fromIndex]!.timestamp.slice(0, 10)} → ${swing.timestamp.slice(0, 10)}`,
      ],
    });
  }
}

function chartPatternSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  const patterns = detectChartPatterns(candles, { lookback: 240 });
  for (const pattern of patterns) {
    if (pattern.bias === "neutral" || pattern.status === "failed") continue;
    if (lastIndex - pattern.endIndex > 20) continue;
    if (pattern.neckline === undefined || pattern.target === undefined) continue;
    const buy = pattern.bias === "bullish";
    const height = Math.abs(pattern.target - pattern.neckline);
    const risk = Math.max(atrValue, height * 0.5);
    push(out, candles, symbol, {
      system: "chart-pattern",
      label: `${pattern.name} breakout`,
      side: buy ? "buy" : "sell",
      status: pattern.status === "confirmed" ? "triggered" : "waiting",
      index: pattern.endIndex,
      entry: pattern.neckline,
      stop: pattern.neckline - (buy ? 1 : -1) * risk,
      target: pattern.target,
      confidence: pattern.confidence * 100,
      patternType: pattern.type,
      reasons: [
        `${pattern.name} (${pattern.status})`,
        `neckline ${round(pattern.neckline)}, measured move ${round(pattern.target)}`,
      ],
    });
  }
}

function momentumSetups(
  candles: PriceBar[],
  symbol: string,
  atrValue: number,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  if (lastIndex < 200) return;
  const last = candles[lastIndex]!;
  const closes = candles.map((candle) => candle.close);
  const sma20 = closes.slice(-20).reduce((sum, value) => sum + value, 0) / 20;
  const sma50 = closes.slice(-50).reduce((sum, value) => sum + value, 0) / 50;
  const sma200 = closes.slice(-200).reduce((sum, value) => sum + value, 0) / 200;
  const macdSeries = macd(closes);
  const line = macdSeries.macd[lastIndex];
  const signal = macdSeries.signal[lastIndex];
  const momentum = last.close - closes[lastIndex - 10]!;
  if (
    last.close > sma20 &&
    sma20 > sma50 &&
    sma50 > sma200 &&
    isNum(line) &&
    isNum(signal) &&
    line > signal &&
    momentum > 0
  ) {
    push(out, candles, symbol, {
      system: "momentum",
      label: "Momentum continuation",
      side: "buy",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: last.close - 1.5 * atrValue,
      confidence: 50,
      reasons: [
        "close above SMA 20 > SMA 50 > SMA 200",
        "MACD above signal and 10-session momentum positive",
      ],
    });
  }
  if (
    last.close < sma20 &&
    sma20 < sma50 &&
    sma50 < sma200 &&
    isNum(line) &&
    isNum(signal) &&
    line < signal &&
    momentum < 0
  ) {
    push(out, candles, symbol, {
      system: "momentum",
      label: "Momentum breakdown",
      side: "sell",
      status: "triggered",
      index: lastIndex,
      entry: last.close,
      stop: last.close + 1.5 * atrValue,
      confidence: 50,
      reasons: [
        "close below SMA 20 < SMA 50 < SMA 200",
        "MACD below signal and 10-session momentum negative",
      ],
    });
  }
}

function confluenceSetups(
  candles: PriceBar[],
  symbol: string,
  out: TradeSetup[],
): void {
  const lastIndex = candles.length - 1;
  for (const side of ["buy", "sell"] as const) {
    const recent = out.filter(
      (setup) => setup.side === side && lastIndex - setup.index <= 5,
    );
    const systems = [...new Set(recent.map((setup) => setup.system))].filter(
      (system) => system !== "confluence",
    );
    if (systems.length < 3) continue;
    const base = recent.sort((a, b) => b.confidence - a.confidence)[0]!;
    push(out, candles, symbol, {
      system: "confluence",
      label: `Confluence: ${systems.join(" + ")}`,
      side,
      status: "triggered",
      index: Math.max(...recent.map((setup) => setup.index)),
      entry: base.entry,
      stop: base.stop,
      target: base.targets[0],
      confidence: Math.min(95, 50 + systems.length * 9),
      reasons: [
        `${systems.length} systems agree: ${systems.join(", ")}`,
        ...recent.slice(0, 3).map((setup) => setup.label),
      ],
    });
  }
}

// ---------------------------------------------------------------------------
// Public entry point
// ---------------------------------------------------------------------------

/**
 * Detects every current/recent setup, deduplicates them and returns the
 * highest-confidence geometry first. `confluence` is appended when at least
 * three different systems point the same way within five sessions.
 */
export function detectTradeSetups(
  candles: readonly PriceBar[],
  options: SetupOptions = {},
): TradeSetup[] {
  const sorted = ascending(candles);
  if (sorted.length < 20) return [];
  const symbol = symbolOf(sorted, options.symbol);
  const lastIndex = sorted.length - 1;
  const atrValue = atr(sorted, 14).at(-1) ?? sorted[lastIndex]!.close * 0.02;
  const out: TradeSetup[] = [];

  smcSetups(sorted, symbol, atrValue, out);
  wyckoffSetups(sorted, symbol, out);
  vsaSetups(sorted, symbol, atrValue, out);
  trendlineSetups(sorted, symbol, atrValue, out);
  levelSetups(sorted, symbol, atrValue, out);
  breakoutSetups(sorted, symbol, atrValue, out);
  candleVolumeSetups(sorted, symbol, atrValue, out);
  divergenceSetups(sorted, symbol, out);
  chartPatternSetups(sorted, symbol, atrValue, out);
  momentumSetups(sorted, symbol, atrValue, out);
  confluenceSetups(sorted, symbol, out);

  const maxAge = options.maxAge ?? 30;
  const minRiskReward = options.minRiskReward ?? 0.8;
  const minConfidence = options.minConfidence ?? 30;
  const seen = new Set<string>();
  const filtered = out
    .filter(
      (setup) =>
        lastIndex - setup.index <= maxAge &&
        setup.riskReward >= minRiskReward &&
        setup.confidence >= minConfidence,
    )
    .filter((setup) => {
      const key = `${setup.system}|${setup.side}|${setup.label}|${setup.index}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort(
      (a, b) =>
        b.confidence - a.confidence ||
        b.index - a.index ||
        a.system.localeCompare(b.system),
    );
  const limit = options.limit ?? 60;
  return filtered.slice(0, limit);
}

/** A compact read of the structure labels and strongest trendlines. */
export function structureSummary(candles: readonly PriceBar[]): {
  swings: LabeledSwing[];
  trendlines: SmartTrendline[];
} {
  return {
    swings: labeledSwings(candles),
    trendlines: smartTrendlines(candles),
  };
}
