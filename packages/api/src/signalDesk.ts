import {
  analyzeSmc,
  analyzeVsa,
  analyzeWyckoff,
  atr,
  detectChartPatterns,
  divergences,
  marketStructure,
  rsi,
  setupHistory,
  summarizeTimeframe,
  type ChartPatternHit,
  type Divergence,
  type ScreenerRow,
  type SetupSystem,
} from "@stock/analytics";
import type { Candle } from "@stock/core";
import type { PersonalStore } from "@stock/store";

/**
 * The Signal Desk scans the liquid part of the stored universe and ranks
 * symbols by a transparent confluence count. It is deliberately not a
 * prediction: every component is a rule applied to past candles, the score is
 * a sum of those rules, and the expectancy column is this symbol's own forward
 * history with its sample size attached.
 *
 * Freshness and liquidity are hard gates. A stale or thin symbol never reaches
 * the actionable list unless the caller explicitly asks to include it.
 */

export interface SignalDeskUniverseEntry {
  symbol: string;
  asOf: string;
  row: ScreenerRow;
}

export interface SignalDeskUniverse {
  latestSession: string | null;
  sessions: string[];
  entries: SignalDeskUniverseEntry[];
}

export interface SignalDeskOptions {
  /** Maximum symbols whose full analysis is computed (after pre-filtering). */
  limit: number;
  /** Minimum average daily turnover (NPR) over the last 5 sessions. */
  minTurnover: number;
  /** Include symbols that have not traded in the last four market sessions. */
  includeStale: boolean;
  /** Rows (best score first) that get a historical expectancy calculation. */
  expectancyLimit: number;
  /** Minimum stored sessions before a symbol is scanned. */
  minObservations: number;
}

export type SignalDeskBias = "bullish" | "bearish" | "neutral";
export type SignalDeskGrade = "A" | "B" | "C";
export type SignalDeskSetupKind =
  | "chart-pattern"
  | "smc-order-block"
  | "divergence"
  | "liquidity-sweep"
  | "trend";

export interface SignalDeskSetup {
  kind: SignalDeskSetupKind;
  label: string;
  status: string;
  entry: number | null;
  stop: number | null;
  target: number | null;
  riskReward: number | null;
  /** Distance from the last close to the entry, in percent. */
  distancePercent: number | null;
  /** Which setup-history detector this setup maps to (null when it has none). */
  signalSystem: SetupSystem | null;
  signalLabel: string | null;
  reasons: string[];
}

export interface SignalDeskExpectancy {
  sample: number;
  /** True when the sample is large enough to read as a rate. */
  reliable: boolean;
  /** "setup" is the exact label; "system" is the whole system as a fallback. */
  scope: "setup" | "system";
  winRate5: number | null;
  avgReturn5: number | null;
  winRate10: number | null;
  avgReturn10: number | null;
  basis: string;
}

export type CorporateActionFlag = "none" | "on-file" | "no-ex-date";

export interface SignalDeskRow {
  symbol: string;
  asOf: string;
  ageSessions: number;
  stale: boolean;
  price: number | null;
  changePercent: number | null;
  trend: ScreenerRow["trend"];
  score: number;
  bias: SignalDeskBias;
  grade: SignalDeskGrade;
  setup: SignalDeskSetup | null;
  /** True when the setup's entry is within 3% and reward:risk is at least 1.2. */
  actionable: boolean;
  signals: string[];
  wyckoff: string;
  htf: {
    weekly: "up" | "down" | "sideways" | null;
    monthly: "up" | "down" | "sideways" | null;
  };
  liquidity: {
    turnover5d: number | null;
    avgDailyTurnover: number | null;
    avgVolume20: number | null;
  };
  corporateAction: CorporateActionFlag;
  expectancy: SignalDeskExpectancy | null;
}

export interface SignalDeskResult {
  generatedAt: string;
  durationMs: number;
  latestSession: string | null;
  scanned: number;
  eligible: number;
  excludedStale: number;
  excludedIlliquid: number;
  totalCandidates: number;
  limited: boolean;
  rows: SignalDeskRow[];
}

interface DraftRow {
  row: SignalDeskRow;
}

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

function round(value: number | null | undefined, digits = 2): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function riskReward(
  bias: SignalDeskBias,
  entry: number | null,
  stop: number | null,
  target: number | null,
): number | null {
  if (bias === "neutral") return null;
  if (entry === null || stop === null || target === null) return null;
  const risk = Math.abs(entry - stop);
  const reward = bias === "bullish" ? target - entry : entry - target;
  if (!(risk > 0) || !(reward > 0)) return null;
  return round(reward / risk, 2);
}

function corporateActionFlag(
  store: PersonalStore,
  providerId: string,
  symbol: string,
): CorporateActionFlag {
  const raw = store.getSnapshot<unknown[]>(providerId, "corporateActions", symbol);
  if (!Array.isArray(raw) || raw.length === 0) return "none";
  const hasExDate = raw.some((item) => {
    if (!item || typeof item !== "object") return false;
    const record = item as Record<string, unknown>;
    return Boolean(record.exDate ?? record.ex_date ?? record.exdate ?? record["ex-date"]);
  });
  return hasExDate ? "on-file" : "no-ex-date";
}

function setupExpectancy(
  candles: readonly Candle[],
  setup: SignalDeskSetup,
  bias: SignalDeskBias,
): SignalDeskExpectancy | null {
  if (!setup.signalSystem || !setup.signalLabel) return null;
  if (bias === "neutral") return null;
  const window = candles.slice(-2500);
  if (window.length < 120) return null;
  const history = setupHistory(window, setup.signalSystem, {
    label: setup.signalLabel,
    bias,
    horizons: [5, 10, 20],
  });
  const exactFive = history.stats.find((stats) => stats.horizon === 5);
  if (exactFive && exactFive.sample > 0) {
    const ten = history.stats.find((stats) => stats.horizon === 10);
    return {
      sample: exactFive.sample,
      reliable: exactFive.sample >= 8,
      scope: "setup",
      winRate5: exactFive.winRate,
      avgReturn5: exactFive.avgReturn,
      winRate10: ten?.winRate ?? null,
      avgReturn10: ten?.avgReturn ?? null,
      basis: `${setup.signalLabel} on this symbol; 95% CI ${exactFive.winRateLow ?? "—"}–${exactFive.winRateHigh ?? "—"}%`,
    };
  }
  // A forming pattern may have no confirmed historical instance. Fall back to
  // the system-wide base rate and label it clearly rather than showing nothing.
  const systemHistory = setupHistory(window, setup.signalSystem, {
    bias,
    horizons: [5, 10, 20],
  });
  const systemFive = systemHistory.stats.find((stats) => stats.horizon === 5);
  if (!systemFive || systemFive.sample === 0) return null;
  const systemTen = systemHistory.stats.find((stats) => stats.horizon === 10);
  return {
    sample: systemFive.sample,
    reliable: systemFive.sample >= 8,
    scope: "system",
    winRate5: systemFive.winRate,
    avgReturn5: systemFive.avgReturn,
    winRate10: systemTen?.winRate ?? null,
    avgReturn10: systemTen?.avgReturn ?? null,
    basis: `All ${setup.signalSystem} signals (${bias}) on this symbol; exact label had no confirmed sample; 95% CI ${systemFive.winRateLow ?? "—"}–${systemFive.winRateHigh ?? "—"}%`,
  };
}

function latestStructure(
  candles: readonly Candle[],
  lookback = 30,
): { direction: "bullish" | "bearish"; type: string; sessionsAgo: number } | null {
  const events = marketStructure(candles, 5, 5);
  const latest = events.at(-1);
  if (!latest) return null;
  const sessionsAgo = candles.length - 1 - latest.index;
  if (sessionsAgo > lookback) return null;
  return { direction: latest.direction, type: latest.type, sessionsAgo };
}

interface SetupCandidate {
  setup: SignalDeskSetup;
  quality: number;
  distance: number;
}

function setupFrom(
  bias: SignalDeskBias,
  lastClose: number,
  atrValue: number,
  pattern: ChartPatternHit | null,
  block: ReturnType<typeof analyzeSmc>["orderBlocks"][number] | null,
  divergence: Divergence | null,
  sweep: ReturnType<typeof analyzeSmc>["sweeps"][number] | null,
  range: ReturnType<typeof analyzeSmc>["dealingRange"],
  candles: readonly Candle[],
): SignalDeskSetup | null {
  if (bias === "neutral") return null;
  const direction = bias === "bullish" ? 1 : -1;
  const risk = Math.max(atrValue, lastClose * 0.01);
  const candidates: SetupCandidate[] = [];

  const push = (
    setup: Omit<SignalDeskSetup, "distancePercent">,
    quality: number,
  ) => {
    if (
      setup.entry === null ||
      setup.stop === null ||
      setup.target === null
    ) {
      return;
    }
    const distance = (Math.abs(setup.entry - lastClose) / lastClose) * 100;
    candidates.push({
      setup: { ...setup, distancePercent: round(distance, 2) },
      quality,
      distance,
    });
  };

  if (pattern && pattern.neckline !== undefined && pattern.target !== undefined) {
    const entry = pattern.neckline;
    const height = Math.abs(pattern.target - pattern.neckline);
    const stop = entry - direction * Math.max(risk, height * 0.5);
    let target = pattern.target;
    if (direction * (target - entry) <= 0) {
      target = entry + direction * 2 * Math.abs(entry - stop);
    }
    push(
      {
        kind: "chart-pattern",
        label: pattern.name,
        status: pattern.status,
        entry: round(entry),
        stop: round(stop),
        target: round(target),
        riskReward: riskReward(bias, entry, stop, target),
        signalSystem: "chart-pattern",
        signalLabel: pattern.name,
        reasons: [
          `${pattern.name} (${pattern.status})`,
          `Neckline ${pattern.neckline.toFixed(2)}, measured move ${pattern.target.toFixed(2)}`,
        ],
      },
      pattern.status === "confirmed" ? 40 : 30,
    );
  }

  if (block) {
    const entry = bias === "bullish" ? block.high : block.low;
    const stop = bias === "bullish" ? block.low : block.high;
    const fallback = entry + direction * 2 * Math.abs(entry - stop);
    const target =
      bias === "bullish"
        ? range?.high ?? fallback
        : range?.low ?? fallback;
    push(
      {
        kind: "smc-order-block",
        label: `${block.kind} order block`,
        status: block.mitigated ? "mitigated" : "fresh",
        entry: round(entry),
        stop: round(stop),
        target: round(target),
        riskReward: riskReward(bias, entry, stop, target),
        signalSystem: "smc",
        signalLabel: `${block.kind} order block retest`,
        reasons: [
          `${block.kind} order block ${block.low.toFixed(2)}–${block.high.toFixed(2)}`,
          `${block.strength.toFixed(1)}× ATR displacement`,
        ],
      },
      block.mitigated ? 28 : 35,
    );
  }

  if (divergence) {
    const swing = candles[divergence.toIndex];
    if (swing) {
      const entry = lastClose;
      const stop = bias === "bullish" ? swing.low : swing.high;
      const target = entry + direction * 2 * Math.abs(entry - stop);
      push(
        {
          kind: "divergence",
          label: divergence.type.replaceAll("-", " "),
          status: "trigger",
          entry: round(entry),
          stop: round(stop),
          target: round(target),
          riskReward: riskReward(bias, entry, stop, target),
          signalSystem: "divergence",
          signalLabel: divergence.type.replaceAll("-", " "),
          reasons: [
            `${divergence.type.replaceAll("-", " ")} divergence`,
            `Stop beyond the ${bias === "bullish" ? "swing low" : "swing high"} at ${stop.toFixed(2)}`,
          ],
        },
        divergence.type.startsWith("exaggerated")
          ? 35
          : divergence.type.startsWith("hidden")
            ? 20
            : 30,
      );
    }
  }

  if (sweep) {
    const entry = lastClose;
    const stop = sweep.extreme;
    const target = entry + direction * 2 * Math.abs(entry - stop);
    push(
      {
        kind: "liquidity-sweep",
        label: `${sweep.kind} liquidity sweep`,
        status: "trigger",
        entry: round(entry),
        stop: round(stop),
        target: round(target),
        riskReward: riskReward(bias, entry, stop, target),
        signalSystem: "smc",
        signalLabel: `${sweep.kind} sweep`,
        reasons: [
          `${sweep.kind} sweep of ${sweep.level.toFixed(2)}, wick ${sweep.extreme.toFixed(2)}`,
        ],
      },
      30,
    );
  }

  const trendEntry = lastClose;
  const trendStop = trendEntry - direction * risk * 1.5;
  const trendTarget = trendEntry + direction * risk * 3;
  push(
    {
      kind: "trend",
      label: `${bias} trend continuation`,
      status: "context",
      entry: round(trendEntry),
      stop: round(trendStop),
      target: round(trendTarget),
      riskReward: riskReward(bias, trendEntry, trendStop, trendTarget),
      signalSystem: null,
      signalLabel: null,
      reasons: ["Trend and momentum alignment; ATR-based stop"],
    },
    10,
  );

  // Prefer quality, but penalise an entry far from the current price. A pattern
  // whose neckline is 15% away is a watchlist item, not today's trade.
  let best: { setup: SignalDeskSetup; score: number } | null = null;
  for (const candidate of candidates) {
    const rr = candidate.setup.riskReward ?? 0;
    if (rr < 1) continue;
    const proximity = Math.max(0, 20 - candidate.distance * 2);
    const score = candidate.quality + proximity + Math.min(10, rr * 2);
    if (!best || score > best.score) best = { setup: candidate.setup, score };
  }
  return best?.setup ?? null;
}

function analyzeSymbol(
  store: PersonalStore,
  providerId: string,
  entry: SignalDeskUniverseEntry,
  ageSessions: number,
): DraftRow | null {
  const { candles } = store.getCandleSeries(providerId, entry.symbol);
  if (candles.length < 60) return null;
  const recent = candles.slice(-400);
  const last = recent.at(-1)!;
  const previous = recent.at(-2);
  const atrValue =
    atr(recent, 14).at(-1) ?? Math.max(last.close * 0.02, 0.01);

  const patterns = detectChartPatterns(recent, { lookback: 240 }).filter(
    (pattern) => pattern.status !== "failed",
  );
  const smc = analyzeSmc(recent);
  const wyckoff = analyzeWyckoff(recent);
  const vsa = analyzeVsa(recent, { lookback: 60 });
  const oscillator = rsi(
    recent.map((candle) => candle.close),
    14,
  );
  const divergenceHits = divergences(recent, oscillator, 3, 3, 60).filter(
    (item) => recent.length - 1 - item.toIndex <= 15,
  );
  const structure = latestStructure(recent);
  const weekly =
    candles.length >= 60 ? summarizeTimeframe(candles, "1week") : null;
  const monthly =
    candles.length >= 120 ? summarizeTimeframe(candles, "1month") : null;

  let bullish = 0;
  let bearish = 0;
  const signals: string[] = [];
  const add = (side: "bullish" | "bearish", weight: number, label: string) => {
    if (side === "bullish") bullish += weight;
    else bearish += weight;
    if (!signals.includes(label)) signals.push(label);
  };

  if (entry.row.trend === "up") add("bullish", 15, "SMA 20/50/200 stacked up");
  else if (entry.row.trend === "down") add("bearish", 15, "SMA 20/50/200 stacked down");
  for (const value of [
    entry.row.aboveSma20,
    entry.row.aboveSma50,
    entry.row.aboveSma200,
  ]) {
    if (value === true) bullish += 5;
    else if (value === false) bearish += 5;
  }

  if (structure) {
    add(
      structure.direction,
      15,
      `${structure.type} ${structure.direction} ${structure.sessionsAgo} sessions ago`,
    );
  }

  const latestPattern = patterns
    .filter((pattern) => pattern.bias !== "neutral")
    .sort((a, b) => b.endIndex - a.endIndex)[0];
  if (latestPattern) {
    add(
      latestPattern.bias === "bullish" ? "bullish" : "bearish",
      latestPattern.status === "confirmed" ? 15 : 8,
      `${latestPattern.name} (${latestPattern.status})`,
    );
  }

  if (smc.dealingRange) {
    if (smc.dealingRange.zone === "discount") {
      add("bullish", 5, "Dealing range discount");
    } else if (smc.dealingRange.zone === "premium") {
      add("bearish", 5, "Dealing range premium");
    }
  }

  const sweep = smc.sweeps
    .filter((item) => recent.length - 1 - item.index <= 10)
    .sort((a, b) => b.index - a.index)[0];
  if (sweep) {
    add(sweep.kind, 12, `${sweep.kind} liquidity sweep`);
  }

  const nearBlocks = smc.orderBlocks
    .filter((block) => !block.invalidated)
    .filter((block) => last.close >= block.low * 0.97 && last.close <= block.high * 1.03)
    .sort((a, b) => b.candleIndex - a.candleIndex);
  const block = nearBlocks[0];
  if (block) {
    add(
      block.kind,
      10,
      `${block.kind} order block ${block.mitigated ? "tested" : "fresh"}`,
    );
  }

  const divergence = divergenceHits
    .sort((a, b) => b.toIndex - a.toIndex)
    .find((item) => item.type.endsWith("bullish") || item.type.endsWith("bearish"));
  if (divergence) {
    const side = divergence.type.endsWith("bullish") ? "bullish" : "bearish";
    const weight = divergence.type.startsWith("exaggerated")
      ? 12
      : divergence.type.startsWith("hidden")
        ? 6
        : 10;
    add(side, weight, `${divergence.type.replaceAll("-", " ")} divergence`);
  }

  const vsaSignal = vsa
    .filter((item) => recent.length - 1 - item.index <= 5)
    .sort((a, b) => b.index - a.index)[0];
  if (vsaSignal && vsaSignal.bias !== "neutral") {
    add(vsaSignal.bias, 8, `VSA ${vsaSignal.type.replaceAll("-", " ")}`);
  }

  if (wyckoff.phase === "accumulation" || wyckoff.phase === "markup") {
    add("bullish", 8, `Wyckoff ${wyckoff.phase}`);
  } else if (wyckoff.phase === "distribution" || wyckoff.phase === "markdown") {
    add("bearish", 8, `Wyckoff ${wyckoff.phase}`);
  }

  if (weekly?.trend === "up") add("bullish", 10, "Weekly trend up");
  else if (weekly?.trend === "down") add("bearish", 10, "Weekly trend down");
  if (monthly?.trend === "up") add("bullish", 5, "Monthly trend up");
  else if (monthly?.trend === "down") add("bearish", 5, "Monthly trend down");

  if (entry.row.macdState === "bullish") add("bullish", 5, "MACD bullish");
  else if (entry.row.macdState === "bearish") add("bearish", 5, "MACD bearish");

  if (entry.row.rsi14 !== null) {
    if (entry.row.rsi14 <= 35) add("bullish", 5, `RSI ${entry.row.rsi14.toFixed(1)}`);
    else if (entry.row.rsi14 >= 65) add("bearish", 5, `RSI ${entry.row.rsi14.toFixed(1)}`);
  }

  if (entry.row.volumeBreakout) {
    const side = previous && last.close >= previous.close ? "bullish" : "bearish";
    add(side, 5, "Volume breakout");
  }

  const net = bullish - bearish;
  const strength = Math.max(bullish, bearish);
  const score = Math.max(
    0,
    Math.min(100, Math.round(strength - Math.min(bullish, bearish) * 0.5)),
  );
  const bias: SignalDeskBias =
    bullish === bearish ? "neutral" : bullish > bearish ? "bullish" : "bearish";
  const grade: SignalDeskGrade = score >= 70 ? "A" : score >= 50 ? "B" : "C";

  const bestPattern =
    patterns
      .filter((pattern) => pattern.bias === bias)
      .sort((a, b) => b.endIndex - a.endIndex)[0] ?? null;
  const bestDivergence =
    divergenceHits
      .filter((item) => item.type.endsWith(bias))
      .sort((a, b) => b.toIndex - a.toIndex)[0] ?? null;
  const bestSweep =
    smc.sweeps
      .filter((item) => item.kind === bias && recent.length - 1 - item.index <= 10)
      .sort((a, b) => b.index - a.index)[0] ?? null;
  const bestBlock =
    nearBlocks.find((item) => item.kind === bias) ?? null;

  const setup =
    bias === "neutral"
      ? null
      : setupFrom(
          bias,
          last.close,
          atrValue,
          bestPattern,
          bestBlock,
          bestDivergence,
          bestSweep,
          smc.dealingRange,
          recent,
        );

  const avgDailyTurnover =
    entry.row.turnover5d === null ? null : entry.row.turnover5d / 5;
  const actionable =
    setup !== null &&
    (setup.distancePercent ?? 99) <= 3 &&
    (setup.riskReward ?? 0) >= 1.2;

  return {
    row: {
      symbol: entry.symbol,
      asOf: entry.asOf,
      ageSessions,
      stale: ageSessions > 3,
      price: round(last.close),
      changePercent:
        previous && previous.close > 0
          ? round(((last.close - previous.close) / previous.close) * 100)
          : null,
      trend: entry.row.trend,
      score,
      bias,
      grade,
      setup,
      actionable,
      signals: signals.slice(0, 8),
      wyckoff: wyckoff.phase,
      htf: {
        weekly: weekly?.trend ?? null,
        monthly: monthly?.trend ?? null,
      },
      liquidity: {
        turnover5d: round(entry.row.turnover5d, 0),
        avgDailyTurnover: round(avgDailyTurnover, 0),
        avgVolume20: round(entry.row.avgVolume20, 0),
      },
      corporateAction: corporateActionFlag(store, providerId, entry.symbol),
      expectancy: null,
    },
  };
}

/**
 * Runs the desk scan. Symbols are pre-ranked by the screener's cheap signal
 * score, then liquidity, and only the top `limit` get the full pattern/SMC
 * pass. The computation yields between chunks so a cold scan does not block
 * other local API requests.
 */
export async function computeSignalDesk(
  store: PersonalStore,
  providerId: string,
  universe: SignalDeskUniverse,
  options: SignalDeskOptions,
): Promise<SignalDeskResult> {
  const started = performance.now();
  const sessionIndex = new Map(
    universe.sessions.map((session, index) => [session, index]),
  );
  let excludedStale = 0;
  let excludedIlliquid = 0;
  const eligible: Array<SignalDeskUniverseEntry & { ageSessions: number }> = [];

  for (const entry of universe.entries) {
    if (entry.row.lastClose === null || entry.row.observations < options.minObservations) {
      continue;
    }
    const avgTurnover =
      entry.row.turnover5d === null ? 0 : entry.row.turnover5d / 5;
    if (avgTurnover < options.minTurnover) {
      excludedIlliquid += 1;
      continue;
    }
    const ageSessions = sessionIndex.get(entry.asOf.slice(0, 10)) ?? 99;
    if (!options.includeStale && ageSessions > 3) {
      excludedStale += 1;
      continue;
    }
    eligible.push({ ...entry, ageSessions });
  }

  const preRanked = [...eligible].sort((a, b) => {
    const score = (b.row.signalScore ?? -1) - (a.row.signalScore ?? -1);
    if (score !== 0) return score;
    return (b.row.turnover5d ?? 0) - (a.row.turnover5d ?? 0);
  });
  const selected = preRanked.slice(0, options.limit);
  const drafts: DraftRow[] = [];
  for (let index = 0; index < selected.length; index += 1) {
    if (index > 0 && index % 8 === 0) await yieldToEventLoop();
    const entry = selected[index]!;
    const analyzed = analyzeSymbol(store, providerId, entry, entry.ageSessions);
    if (analyzed) drafts.push(analyzed);
  }

  drafts.sort(
    (a, b) =>
      b.row.score - a.row.score ||
      (b.row.liquidity.avgDailyTurnover ?? 0) -
        (a.row.liquidity.avgDailyTurnover ?? 0),
  );

  const rows = drafts.map((draft) => draft.row);
  const expectancyCount = Math.min(options.expectancyLimit, drafts.length);
  for (let index = 0; index < expectancyCount; index += 1) {
    if (index > 0 && index % 3 === 0) await yieldToEventLoop();
    const draft = drafts[index]!;
    if (!draft.row.setup) continue;
    const { candles } = store.getCandleSeries(providerId, draft.row.symbol);
    draft.row.expectancy = setupExpectancy(
      candles,
      draft.row.setup,
      draft.row.bias,
    );
  }

  return {
    generatedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
    latestSession: universe.latestSession,
    scanned: drafts.length,
    eligible: eligible.length,
    excludedStale,
    excludedIlliquid,
    totalCandidates: universe.entries.length,
    limited: eligible.length > options.limit,
    rows,
  };
}
