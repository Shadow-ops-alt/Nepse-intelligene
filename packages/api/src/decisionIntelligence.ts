/**
 * Decision Board + Decision Detail API bridge.
 *
 * Everything here composes the existing cached Intelligence service
 * (screener / signal-desk derived facts) with the pure Decision Board,
 * smart-money, supply/demand, reversal and chart-strategy detectors over
 * stored EOD candles. Nothing is fabricated: missing risk scores stay
 * `Unknown`, missing plans/levels stay `null`, insufficient candles return
 * absent/none detections with a reason, and swing horizons are counted in
 * stored sessions only (future NEPSE session dates are not invented).
 *
 * No live order book, depth, bid-ask or order flow is stored, and no real
 * order is ever placed — any order requires the user's manual action.
 */
import {
  DECISION_BOARD_BASIS,
  DECISION_STATES,
  adx,
  analyzeSmc,
  analyzeVsa,
  analyzeWyckoff,
  buildAnalysisTable,
  buildBoardMenus,
  buildBoardPredictions,
  buildBoardRow,
  buildBoardRows,
  buildStrategyPriority,
  buildSummaryChain,
  buildSwingModule,
  decisionStateReason,
  detectBasePatterns,
  detectChartStrategies,
  detectReversalSignals,
  detectSmartMoneyDetections,
  detectTradeLevels,
  macd,
  marketStructure,
  normalizeStoredSessions,
  summarizeDecisionBoard,
  summarizeReversalSignals,
  summarizeSmartMoneyDetections,
  type BasePatternBias,
  type BasePatternId,
  type BoardBonusCapacity,
  type BoardMenu,
  type BoardPrediction,
  type BoardReversalCounts,
  type BoardRow,
  type BoardRowFacts,
  type BoardValuationLabel,
  type ChartStrategyConfluence,
  type ChartStrategyId,
  type ChartStrategySide,
  type ChartStrategyStatus,
  type DecisionAnalysisRow,
  type DecisionSide,
  type DecisionState,
  type FundamentalOverviewResponse,
  type IntelligenceOverviewResponse,
  type IntelligenceStockDetail,
  type IntelligenceStockSummary,
  type ReversalBias,
  type ReversalSignalId,
  type ReversalSignalStatus,
  type ReversalSummary,
  type RiskLevel,
  type SmartMoneyBias,
  type SmartMoneyDetectionId,
  type SmartMoneyDetectionStatus,
  type SmartMoneySummary,
  type StrategyEvidenceSample,
  type StrategyPriorityId,
  type StrategyPriorityItem,
  type SummaryChainItem,
  type SwingModule,
  type TradeLevelPlan,
} from "@stock/analytics";
import type { Candle, Company } from "@stock/core";
import type { PersonalStore } from "@stock/store";

// ---------------------------------------------------------------------------
// Response types (contract shapes)
// ---------------------------------------------------------------------------

export interface DecisionBoardResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: {
    price: string;
    orderFlow: string;
    fundamentals: string;
    note: string;
  };
  scope: { activeEquities: number; scanned: number; rows: number };
  stateCounts: Record<DecisionState, number>;
  riskCounts: Record<RiskLevel, number>;
  noTradeCount: number;
  states: Array<{
    id: DecisionState;
    label: string;
    description: string;
    tone: "good" | "info" | "warn" | "bad" | "neutral";
  }>;
  menus: BoardMenu[];
  predictions: BoardPrediction[];
  strategyPriority: StrategyPriorityItem[];
  rows: BoardRow[];
  unavailable: Array<{ feature: string; reason: string }>;
}

export interface DecisionSmartMoneyItem {
  id: SmartMoneyDetectionId;
  label: string;
  status: SmartMoneyDetectionStatus;
  bias: SmartMoneyBias;
  date: string | null;
  price: number | null;
  confidence: number | null;
  evidence: string;
  note: string;
}

export interface DecisionSupplyDemandItem {
  id: BasePatternId;
  label: string;
  bias: BasePatternBias;
  low: number;
  high: number;
  baseStart: number;
  baseEnd: number;
  impulseIndex: number;
  date: string | null;
  confidence: number;
  note: string;
}

export interface DecisionReversalItem {
  id: ReversalSignalId;
  label: string;
  bias: ReversalBias;
  status: ReversalSignalStatus;
  date: string | null;
  price: number | null;
  confidence: number | null;
  triggers: string[];
  note: string;
}

export interface DecisionChartStrategyItem {
  id: ChartStrategyId;
  label: string;
  side: ChartStrategySide;
  status: ChartStrategyStatus;
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  basis: string;
  note: string;
}

export interface DecisionDetailResponse {
  symbol: string;
  name: string;
  sector: string;
  latestSession: string | null;
  state: DecisionState;
  stateLabel: string;
  stateReason: string;
  score: number;
  riskScore: number | null;
  riskLevel: RiskLevel;
  verdict: string;
  side: DecisionSide;
  strategy: string | null;
  summaryChain: SummaryChainItem[];
  analysisTable: DecisionAnalysisRow[];
  smartMoney: DecisionSmartMoneyItem[];
  smartMoneySummary: SmartMoneySummary;
  supplyDemandBases: DecisionSupplyDemandItem[];
  reversals: DecisionReversalItem[];
  reversalSummary: ReversalSummary;
  swing: SwingModule;
  chartStrategies: DecisionChartStrategyItem[];
  unavailable: Array<{ feature: string; reason: string }>;
}

// ---------------------------------------------------------------------------
// Service deps
// ---------------------------------------------------------------------------

export interface DecisionIntelligenceDeps {
  store: PersonalStore;
  providerId: string;
  /** Existing cached Intelligence service (screener / signal-desk compose). */
  intelligence: {
    getOverview(namespace: string): Promise<IntelligenceOverviewResponse>;
    getStockDetail(
      namespace: string,
      symbol: string,
    ): Promise<IntelligenceStockDetail | null>;
    getSummaries(namespace: string): Promise<IntelligenceStockSummary[]>;
  };
  /** Existing cached Fundamental Master Engine overview for valuation/bonus groupings. */
  fundamentals: {
    getOverview(namespace: string): Promise<FundamentalOverviewResponse>;
  };
}

export interface DecisionIntelligenceService {
  getBoard(namespace: string): Promise<DecisionBoardResponse>;
  getDecisionDetail(
    namespace: string,
    symbol: string,
  ): Promise<DecisionDetailResponse | null>;
}

// ---------------------------------------------------------------------------
// Constants and helpers
// ---------------------------------------------------------------------------

/** Detector candle window; matches the existing Intelligence stock-detail window. */
const DETECTOR_WINDOW = 600;
const BENCHMARK_SYMBOL = "NEPSE";
const BOARD_CACHE_LIMIT = 8;
const DETAIL_CACHE_LIMIT = 128;

const DECISION_BOARD_UNAVAILABLE: readonly { feature: string; reason: string }[] = [
  {
    feature: "live-order-book-depth",
    reason:
      "No live order book, market depth or bid-ask is stored; all board rows use stored EOD data only.",
  },
  {
    feature: "real-time-order-flow",
    reason:
      "No live broker or order flow exists; smart-money levels are rule-based EOD candle evidence only.",
  },
  {
    feature: "forward-estimates",
    reason:
      "No analyst or company forward estimates exist; menus and rankings are rule-based groupings over stored data, not forecasts.",
  },
  {
    feature: "cash-flow-statement",
    reason: "No cash-flow statement is stored in the free-source feed.",
  },
  {
    feature: "management-governance",
    reason:
      "No management, board, promoter or governance data is stored in the free-source feed.",
  },
  {
    feature: "official-nrb-sebon-notices",
    reason:
      "No official NRB/SEBON notices, filings or regulatory data are stored.",
  },
  {
    feature: "economic-calendar",
    reason: "No economic calendar is stored in the free feed.",
  },
  {
    feature: "trained-news-sentiment",
    reason:
      "No trained news sentiment model exists; news is keyword/structure matched only.",
  },
];

const DECISION_DETAIL_UNAVAILABLE: readonly { feature: string; reason: string }[] = [
  {
    feature: "live-order-book-depth",
    reason:
      "No live order book, market depth or bid-ask is stored; detections and levels use stored EOD candles only.",
  },
  {
    feature: "real-time-order-flow",
    reason:
      "No live broker or order flow exists; smart-money and selling-pressure items are EOD volume/money-flow proxies only.",
  },
  {
    feature: "forward-estimates",
    reason:
      "No analyst or company forward estimates exist; levels and signals are rule-based geometry over stored data, not forecasts.",
  },
  {
    feature: "cash-flow-statement",
    reason: "No cash-flow statement is stored in the free-source feed.",
  },
  {
    feature: "management-governance",
    reason:
      "No management, board, promoter or governance data is stored in the free-source feed.",
  },
  {
    feature: "official-nrb-sebon-notices",
    reason:
      "No official NRB/SEBON notices, filings or regulatory data are stored.",
  },
  {
    feature: "economic-calendar",
    reason: "No economic calendar is stored in the free feed.",
  },
  {
    feature: "trained-news-sentiment",
    reason:
      "No trained news sentiment model exists; news is keyword/structure matched only.",
  },
];

/** Same active-equity rule as the Fundamental Master Engine. */
function isActiveEquityCompany(company: Company): boolean {
  return company.instrumentType === "Equity" && company.status === "active";
}

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function storeFingerprint(
  store: PersonalStore,
  providerId: string,
  namespace: string,
): string {
  const summary = store.summary(namespace);
  return [
    providerId,
    namespace,
    store.dataVersion(),
    summary.companies,
    summary.candles,
    summary.quotes,
    summary.snapshots,
    summary.syncRuns,
    summary.lastFetchedAt ?? "",
    store.latestMarketAsOf(namespace) ?? "",
  ].join("|");
}

function lastFinite(series: readonly (number | null | undefined)[]): number | null {
  for (let index = series.length - 1; index >= 0; index -= 1) {
    const value = series[index];
    if (isNum(value)) return value;
  }
  return null;
}

function loadBenchmarkCandles(store: PersonalStore, namespace: string): Candle[] {
  try {
    return store.getCandles({
      providerId: namespace,
      kind: "index",
      symbol: BENCHMARK_SYMBOL,
      timeframe: "1day",
    });
  } catch {
    return [];
  }
}

function rowFactsFromDetail(detail: IntelligenceStockDetail): BoardRowFacts {
  return {
    symbol: detail.symbol,
    name: detail.name,
    sector: detail.sector,
    price: detail.price,
    changePercent: detail.changePercent,
    score: detail.score,
    riskScore: detail.riskScore,
    verdict: detail.verdict,
    side: detail.side,
    strategy: detail.strategy,
    entry: detail.entry,
    stop: detail.stop,
    targets: detail.targets,
    riskReward: detail.riskReward,
    smartMoney: detail.smartMoney,
    breakout: detail.breakout,
    fundamentalScore: detail.fundamentalScore,
    hasSetup: detail.strategy !== null,
    reasons: detail.reasons,
  };
}

function rowFactsFromSummary(summary: IntelligenceStockSummary): BoardRowFacts {
  return {
    symbol: summary.symbol,
    name: summary.name,
    sector: summary.sector,
    price: summary.price,
    changePercent: summary.changePercent,
    score: summary.score,
    riskScore: summary.riskScore,
    verdict: summary.verdict,
    side: summary.side,
    strategy: summary.strategy,
    entry: summary.entry,
    stop: summary.stop,
    targets: summary.targets,
    riskReward: summary.riskReward,
    smartMoney: summary.smartMoney,
    breakout: summary.breakout,
    fundamentalScore: summary.fundamentalScore,
    hasSetup: summary.strategy !== null,
    reasons: summary.reasons,
  };
}

// ---------------------------------------------------------------------------
// Board builder
// ---------------------------------------------------------------------------

async function buildBoard(
  deps: DecisionIntelligenceDeps,
  namespace: string,
): Promise<DecisionBoardResponse> {
  const overview = await deps.intelligence.getOverview(namespace);
  const activeEquities = deps.store
    .getCompanies(namespace)
    .filter(isActiveEquityCompany);
  const symbols = [
    ...new Set(activeEquities.map((company) => normalizeSymbol(company.symbol))),
  ].sort((a, b) => a.localeCompare(b));

  // The overview pass already computed one summary per active equity. Reusing
  // those summaries avoids re-running the heavy per-symbol detail detectors
  // N times (the previous loop took ~80s on the live archive).
  const summaries = await deps.intelligence.getSummaries(namespace);
  const summaryBySymbol = new Map(
    summaries.map((summary) => [normalizeSymbol(summary.symbol), summary]),
  );
  const rowFacts: BoardRowFacts[] = [];
  for (const symbol of symbols) {
    const summary = summaryBySymbol.get(symbol);
    if (summary) {
      rowFacts.push(rowFactsFromSummary(summary));
      continue;
    }
    // A handful of active equities (stale/no candles) are missing from the
    // screener summaries; fall back to the single-symbol detail for only those.
    const detail = await deps.intelligence.getStockDetail(namespace, symbol);
    if (detail) rowFacts.push(rowFactsFromDetail(detail));
  }
  const rows = buildBoardRows(rowFacts);

  // Optional factual groupings come from the cached Fundamental overview:
  // valuation labels and derived bonus capacity; missing labels exclude rows.
  const fundamentalOverview = await deps.fundamentals.getOverview(namespace);
  const valuationBySymbol: Record<string, BoardValuationLabel> = {};
  const bonusCapacityBySymbol: Record<string, BoardBonusCapacity> = {};
  for (const company of fundamentalOverview.companies) {
    const symbol = normalizeSymbol(company.symbol);
    if (!symbol) continue;
    valuationBySymbol[symbol] = company.valuation.label;
    bonusCapacityBySymbol[symbol] = company.bonus.capacity;
  }

  // Reversal prediction counts are computed from stored EOD candles once per
  // cached board build; insufficient history contributes no counts (excluded,
  // never guessed).
  const reversalBySymbol: Record<string, BoardReversalCounts> = {};
  for (const symbol of symbols) {
    const { candles } = deps.store.getCandleSeries(namespace, symbol);
    if (candles.length < 20) continue;
    const recent = candles.slice(-DETECTOR_WINDOW);
    reversalBySymbol[symbol] = summarizeReversalSignals(
      detectReversalSignals(recent),
    );
  }

  const groupingFacts = {
    valuationBySymbol,
    bonusCapacityBySymbol,
    reversalBySymbol,
  };
  const menus = buildBoardMenus(rows, groupingFacts);
  const predictions = buildBoardPredictions(rows, groupingFacts);

  // Real stored learning samples are mapped only to strategy ids they
  // describe (SMC / Wyckoff / RSI divergence systems). Other priorities stay
  // priority-only; no win rate is invented or transferred between strategies.
  const learning =
    overview.learning && Array.isArray(overview.learning.strategies)
      ? overview.learning.strategies
      : [];
  const learningById = new Map(learning.map((item) => [item.id, item]));
  const evidence: StrategyEvidenceSample[] = [];
  const evidenceMapping: ReadonlyArray<[StrategyPriorityId, string]> = [
    ["smc-liquidity-bos", "setup-smc"],
    ["wyckoff-spring", "setup-wyckoff"],
    ["rsi-divergence", "setup-divergence"],
  ];
  for (const [priorityId, learningId] of evidenceMapping) {
    const item = learningById.get(learningId);
    if (!item || !(item.sample > 0)) continue;
    evidence.push({
      id: priorityId,
      label: `${item.label} system (stored setup-history, 5-session horizon)`,
      sample: item.sample,
      winRate: item.winRate,
    });
  }
  const strategyPriority = buildStrategyPriority(evidence);
  const summary = summarizeDecisionBoard(rows);

  return {
    providerId: namespace,
    generatedAt: new Date().toISOString(),
    latestSession: overview.latestSession ?? null,
    basis: { ...DECISION_BOARD_BASIS },
    scope: {
      activeEquities: symbols.length,
      scanned: rowFacts.length,
      rows: rows.length,
    },
    stateCounts: summary.stateCounts,
    riskCounts: summary.riskCounts,
    noTradeCount: summary.noTradeCount,
    states: DECISION_STATES.map((state) => ({ ...state })),
    menus,
    predictions,
    strategyPriority,
    rows,
    unavailable: DECISION_BOARD_UNAVAILABLE.map((item) => ({ ...item })),
  };
}

// ---------------------------------------------------------------------------
// Detail builder
// ---------------------------------------------------------------------------

interface StructureFact {
  label: string;
  bias: "bullish" | "bearish" | "neutral";
  detail: string;
}

function structureFactFrom(
  events: ReturnType<typeof marketStructure>,
  candleCount: number,
  maxAgeSessions = 30,
): StructureFact | null {
  const last = events.at(-1);
  if (!last) return null;
  const sessionsAgo = candleCount - 1 - last.index;
  if (sessionsAgo < 0 || sessionsAgo > maxAgeSessions) return null;
  return {
    label: `${last.direction === "bullish" ? "Bullish" : "Bearish"} ${last.type}`,
    bias: last.direction,
    detail: `Latest stored ${last.type} at session ${last.index} (${sessionsAgo} session${sessionsAgo === 1 ? "" : "s"} ago), breaking level ${last.level.toFixed(2)}.`,
  };
}

function mapSmartMoneyItem(
  detection: ReturnType<typeof detectSmartMoneyDetections>[number],
): DecisionSmartMoneyItem {
  return {
    id: detection.id,
    label: detection.label,
    status: detection.status,
    bias: detection.bias,
    date: detection.date,
    price: detection.price,
    confidence: detection.confidence,
    evidence: detection.evidence,
    note: detection.note,
  };
}

function mapBasePattern(
  hit: ReturnType<typeof detectBasePatterns>[number],
): DecisionSupplyDemandItem {
  return {
    id: hit.id,
    label: hit.label,
    bias: hit.bias,
    low: hit.low,
    high: hit.high,
    baseStart: hit.baseStart,
    baseEnd: hit.baseEnd,
    impulseIndex: hit.impulseIndex,
    date: hit.date,
    confidence: hit.confidence,
    note: `${hit.description} ${hit.note}`.trim(),
  };
}

function mapReversal(
  signal: ReturnType<typeof detectReversalSignals>[number],
): DecisionReversalItem {
  return {
    id: signal.id,
    label: signal.label,
    bias: signal.bias,
    status: signal.status,
    date: signal.date,
    price: signal.price,
    confidence: signal.confidence,
    triggers: [...signal.triggers],
    note: signal.note,
  };
}

function mapChartStrategy(
  strategy: ChartStrategyConfluence,
): DecisionChartStrategyItem {
  return {
    id: strategy.id,
    label: strategy.label,
    side: strategy.side,
    status: strategy.status,
    entry: strategy.entry,
    stop: strategy.stop,
    targets: [...strategy.targets],
    riskReward: strategy.riskReward,
    confidence: strategy.confidence,
    basis: strategy.basis,
    note: strategy.note,
  };
}

function averageTurnover5(candles: readonly Candle[]): number | null {
  const lastFive = candles.slice(-5);
  if (lastFive.length < 5) return null;
  let total = 0;
  for (const candle of lastFive) {
    if (!isNum(candle.turnover)) return null;
    total += candle.turnover;
  }
  return total / 5;
}

async function buildDetail(
  deps: DecisionIntelligenceDeps,
  namespace: string,
  symbol: string,
): Promise<DecisionDetailResponse | null> {
  const company = deps.store
    .getCompanies(namespace)
    .find((entry) => normalizeSymbol(entry.symbol) === symbol);
  if (!company || !isActiveEquityCompany(company)) return null;

  const detail = await deps.intelligence.getStockDetail(namespace, symbol);
  if (!detail) return null;

  const { candles } = deps.store.getCandleSeries(namespace, symbol);
  const recent = candles.slice(-DETECTOR_WINDOW);
  const storedSessions = normalizeStoredSessions(
    candles.map((candle) => candle.timestamp),
  );
  const latestSession = storedSessions.at(-1) ?? null;

  const row = buildBoardRow(rowFactsFromDetail(detail));
  const state = row.state;
  const stateReason = decisionStateReason({
    verdict: row.verdict,
    side: row.side,
    score: row.score,
    riskScore: row.riskScore,
    riskLevel: row.riskLevel,
    hasSetup: detail.strategy !== null,
  });

  // Shared analyses are reused across smart-money, reversal and chart
  // strategy detectors so the same stored candles drive every list.
  const smc = recent.length >= 20 ? analyzeSmc(recent) : null;
  const wyckoff = recent.length >= 15 ? analyzeWyckoff(recent) : null;
  const vsa = recent.length >= 15 ? analyzeVsa(recent, { lookback: 60 }) : null;
  const benchmark = loadBenchmarkCandles(deps.store, namespace).slice(
    -DETECTOR_WINDOW,
  );

  const smartMoneyRaw = detectSmartMoneyDetections(recent, {
    ...(smc ? { smc } : {}),
    ...(wyckoff ? { wyckoff } : {}),
    ...(vsa ? { vsa } : {}),
    ...(benchmark.length > 0 ? { benchmark } : {}),
  });
  const smartMoney = smartMoneyRaw.map(mapSmartMoneyItem);
  const smartMoneySummary = summarizeSmartMoneyDetections(smartMoneyRaw);

  const reversalRaw = detectReversalSignals(recent, {
    ...(smc ? { smc } : {}),
    ...(vsa ? { vsa } : {}),
  });
  const reversals = reversalRaw.map(mapReversal);
  const reversalSummary = summarizeReversalSignals(reversalRaw);

  const supplyDemandBases = detectBasePatterns(recent).map(mapBasePattern);
  const chartStrategies = detectChartStrategies(
    recent,
    smc ? { smc } : {},
  ).map(mapChartStrategy);

  // Swing plan: geometry from the decision summary; the reference session is
  // the detected trigger session when it maps to stored sessions, otherwise
  // the latest stored session (documented in the plan basis). Expiry dates
  // past the stored range stay null — future session dates are not invented.
  const plans =
    recent.length >= 20
      ? detectTradeLevels(recent, {
          symbol,
          limit: 5,
          minConfidence: 25,
          minRiskReward: 0.8,
        })
      : [];
  const strategyName = detail.strategy?.trim().toLowerCase() ?? "";
  let matchedPlan: TradeLevelPlan | null =
    strategyName.length > 0
      ? (plans.find(
          (plan) => plan.name.trim().toLowerCase() === strategyName,
        ) ?? null)
      : null;
  if (!matchedPlan && (detail.side === "buy" || detail.side === "sell")) {
    const sameSidePlans = plans.filter((plan) => plan.side === detail.side);
    matchedPlan =
      sameSidePlans.find(
        (plan) =>
          (detail.entry === null ||
            Math.abs(plan.entry - detail.entry) / Math.max(1, detail.entry) <=
              0.005) &&
          (detail.stop === null ||
            Math.abs(plan.stop - detail.stop) / Math.max(1, detail.stop) <=
              0.005),
      ) ??
      sameSidePlans[0] ??
      null;
  }

  let referenceIndex: number | undefined;
  let triggerNote = "";
  if (
    matchedPlan &&
    Number.isInteger(matchedPlan.triggerIndex) &&
    matchedPlan.triggerIndex >= 0 &&
    matchedPlan.triggerIndex < recent.length
  ) {
    const triggerCandle = recent[matchedPlan.triggerIndex];
    const triggerDay = triggerCandle?.timestamp.slice(0, 10) ?? null;
    const index = triggerDay ? storedSessions.indexOf(triggerDay) : -1;
    if (index >= 0) {
      referenceIndex = index;
      triggerNote = `Trigger stored session ${triggerDay} (index ${index} of ${storedSessions.length} stored sessions).`;
    }
  }
  if (referenceIndex === undefined) {
    triggerNote =
      latestSession === null
        ? "No valid stored session was available for horizon counting."
        : `No earlier trigger session index was matched; horizons reference the latest stored session ${latestSession}.`;
  }
  const entryZone =
    matchedPlan &&
    detail.entry !== null &&
    Math.abs(matchedPlan.entry - detail.entry) < 0.01
      ? matchedPlan.entryZone
      : null;
  const swingBasis = `Decision plan geometry from stored EOD candles (rule-based levels, not a forecast). ${triggerNote}${
    detail.entry === null || detail.stop === null
      ? " Entry or stop is unavailable, so the plan is incomplete."
      : ""
  }`;
  const swing = buildSwingModule({
    symbol,
    storedSessions,
    ...(referenceIndex !== undefined ? { referenceIndex } : {}),
    ...(storedSessions.length > 0
      ? { currentIndex: storedSessions.length - 1 }
      : {}),
    state,
    plan: {
      entry: detail.entry,
      stop: detail.stop,
      targets: detail.targets,
      confidence: detail.confidence,
      ...(entryZone ? { entryZone } : {}),
      basis: swingBasis,
    },
  });

  const summaryChain = buildSummaryChain({
    symbol,
    name: detail.name,
    strategy: detail.strategy,
    entry: detail.entry,
    entryZone:
      swing.plan.entryZoneLow !== null && swing.plan.entryZoneHigh !== null
        ? { low: swing.plan.entryZoneLow, high: swing.plan.entryZoneHigh }
        : null,
    stop: detail.stop,
    targets: detail.targets,
    riskReward: detail.riskReward,
    score: row.score,
    state,
  });

  // Analysis table facts: structure, ADX trend strength, MACD histogram,
  // 5-session stored turnover and existing summary fields.
  const structureEvents =
    smc?.structure ??
    (recent.length >= 12 ? marketStructure(recent, 5, 5) : []);
  const structureFact = structureFactFrom(structureEvents, recent.length);

  let trendStrength: number | null = null;
  let trendBias: "bullish" | "bearish" | "neutral" | null = null;
  if (recent.length > 15) {
    const adxResult = adx(recent, 14);
    const adxValue = lastFinite(adxResult.adx);
    if (adxValue !== null) {
      trendStrength = adxValue;
      const plus = lastFinite(adxResult.plusDi);
      const minus = lastFinite(adxResult.minusDi);
      if (plus !== null && minus !== null) {
        trendBias =
          plus > minus ? "bullish" : minus > plus ? "bearish" : "neutral";
      }
    }
  }

  let macdHistogram: number | null = null;
  if (recent.length >= 35) {
    const closes = recent.map((candle) => candle.close);
    macdHistogram = lastFinite(macd(closes, 12, 26, 9).histogram);
  }

  let bullishDetected = 0;
  let bearishDetected = 0;
  for (const item of smartMoneyRaw) {
    if (item.status !== "detected") continue;
    if (item.bias === "bullish") bullishDetected += 1;
    else if (item.bias === "bearish") bearishDetected += 1;
  }
  const smartMoneyBias: "bullish" | "bearish" | "neutral" =
    bullishDetected > bearishDetected
      ? "bullish"
      : bearishDetected > bullishDetected
        ? "bearish"
        : "neutral";

  const analysisTable = buildAnalysisTable({
    state,
    score: row.score,
    riskScore: row.riskScore,
    structure: structureFact,
    trendStrength,
    trendBias,
    smartMoney: {
      detected: smartMoneySummary.detected,
      watch: smartMoneySummary.watch,
      bias: smartMoneyBias,
    },
    volumeRatio: detail.volumeRatio,
    volumeBreakout: null,
    rsi14: detail.rsi,
    macdHistogram,
    changePercent: detail.changePercent,
    avgTurnover: averageTurnover5(recent),
    breakout: row.breakout,
    swingSuitable: row.swingSuitable,
    strategy: detail.strategy,
    stateReason,
  });

  const unavailable: Array<{ feature: string; reason: string }> =
    DECISION_DETAIL_UNAVAILABLE.map((item) => ({ ...item }));
  if (recent.length < 20) {
    unavailable.push({
      feature: "Chart strategy, smart-money and reversal detection",
      reason: `Only ${recent.length} stored EOD session${recent.length === 1 ? "" : "s"} exist for ${symbol}; at least 20 are needed, so detections stay absent/none with reasons.`,
    });
  }
  if (benchmark.length === 0) {
    unavailable.push({
      feature: "Relative strength vs benchmark",
      reason:
        "No stored NEPSE index benchmark candles are available; relative-strength detection stays absent.",
    });
  }
  if (detail.fundamentalScore === null) {
    unavailable.push({
      feature: "Stored fundamentals snapshot",
      reason: `No stored fundamentals snapshot exists for ${symbol}; fundamental score and valuation stay Unknown.`,
    });
  }

  return {
    symbol,
    name: detail.name,
    sector: detail.sector,
    latestSession,
    state,
    stateLabel: row.stateLabel,
    stateReason,
    score: row.score,
    riskScore: row.riskScore,
    riskLevel: row.riskLevel,
    verdict: row.verdict,
    side: row.side,
    strategy: row.strategy,
    summaryChain,
    analysisTable,
    smartMoney,
    smartMoneySummary,
    supplyDemandBases,
    reversals,
    reversalSummary,
    swing,
    chartStrategies,
    unavailable,
  };
}

// ---------------------------------------------------------------------------
// Cached service factory
// ---------------------------------------------------------------------------

export function createDecisionIntelligenceService(
  deps: DecisionIntelligenceDeps,
): DecisionIntelligenceService {
  const boardCache = new Map<
    string,
    { fingerprint: string; result: DecisionBoardResponse }
  >();
  const detailCache = new Map<
    string,
    { fingerprint: string; result: DecisionDetailResponse }
  >();

  const fingerprintFor = (namespace: string): string =>
    storeFingerprint(deps.store, deps.providerId, namespace);

  return {
    async getBoard(namespace: string): Promise<DecisionBoardResponse> {
      const fingerprint = fingerprintFor(namespace);
      const key = `${deps.providerId}|${namespace}`;
      const cached = boardCache.get(key);
      if (cached && cached.fingerprint === fingerprint) return cached.result;
      const result = await buildBoard(deps, namespace);
      if (boardCache.size >= BOARD_CACHE_LIMIT) boardCache.clear();
      boardCache.set(key, { fingerprint, result });
      return result;
    },

    async getDecisionDetail(
      namespace: string,
      rawSymbol: string,
    ): Promise<DecisionDetailResponse | null> {
      const symbol = normalizeSymbol(rawSymbol);
      if (!symbol) return null;
      const fingerprint = fingerprintFor(namespace);
      const key = `${deps.providerId}|${namespace}|${symbol}`;
      const cached = detailCache.get(key);
      if (cached && cached.fingerprint === fingerprint) return cached.result;
      const result = await buildDetail(deps, namespace, symbol);
      if (result === null) return null;
      if (detailCache.size >= DETAIL_CACHE_LIMIT) detailCache.clear();
      detailCache.set(key, { fingerprint, result });
      return result;
    },
  };
}
