/**
 * AI Intelligence (rule-based) analytics.
 *
 * Everything in this module is deterministic and derived from stored data:
 * end-of-day candles, stored floorsheet trades, fundamentals snapshots and
 * corporate-action ledgers. There is no live order book, no depth, no bid/ask
 * and no real-time institutional order flow. Missing inputs stay `null` or
 * `Unknown`; nothing is fabricated and nothing here is advice or a forecast.
 */

// ---------------------------------------------------------------------------
// Contract response types (docs/INTELLIGENCE_CONTRACT.md)
// ---------------------------------------------------------------------------

export interface IntelligenceBasis {
  price: string;
  orderFlow: string;
  fundamentals: string;
  floorsheet: string;
  liveDepth: "unavailable";
}

export interface IntelligenceSignalItem {
  tone: "good" | "warn" | "bad" | "info";
  label: string;
  value: string;
  detail?: string;
}

export interface IntelligenceEarlyWarning {
  level: "info" | "warn" | "risk";
  title: string;
  detail: string;
  symbols: string[];
}

export interface IntelligenceSectorRotationItem {
  name: string;
  count: number;
  avgChange: number | null;
  strength: number;
  quadrant: "leading" | "improving" | "weakening" | "lagging" | "unknown";
}

export interface IntelligencePriceVolume {
  scenario: "up-up" | "up-down" | "down-up" | "down-down" | "flat";
  label: string;
  conclusion: string;
}

export type IntelligenceStatus = "Strong" | "Watch" | "Risk" | "Avoid";

export type IntelligenceVerdict =
  | "BUY WATCH"
  | "ACCUMULATION WATCH"
  | "NEUTRAL"
  | "DISTRIBUTION WATCH"
  | "SELL WATCH"
  | "AVOID";

export type IntelligenceSide = "buy" | "sell" | "neutral";

export type IntelligenceSmartMoney =
  | "High"
  | "Medium"
  | "Low"
  | "None";

export type IntelligenceAccumulation = "Strong" | "Moderate" | "Weak";

export type IntelligenceDistribution = "High" | "Medium" | "Low" | "None";

export type IntelligenceBreakout = "High" | "Medium" | "Low";

export interface IntelligenceStockSummary {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  score: number;
  status: IntelligenceStatus;
  verdict: IntelligenceVerdict;
  side: IntelligenceSide;
  strategy: string | null;
  horizon: "3–10 day swing";
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  rsi: number | null;
  volumeRatio: number | null;
  smartMoney: IntelligenceSmartMoney;
  accumulation: IntelligenceAccumulation;
  distribution: IntelligenceDistribution;
  breakout: IntelligenceBreakout;
  fundamentalScore: number | null;
  riskScore: number | null;
  reasons: string[];
}

export interface IntelligenceWatchlist {
  id: string;
  title: string;
  description: string;
  symbols: string[];
}

export type IntelligenceAlertCategory =
  | "signal"
  | "trade"
  | "corporate"
  | "fundamental"
  | "risk"
  | "psychology"
  | "order-flow";

export interface IntelligenceAlertItem {
  id: string;
  category: IntelligenceAlertCategory;
  type: string;
  symbol: string | null;
  title: string;
  detail: string;
  date: string | null;
  tone: "good" | "warn" | "bad" | "info";
}

export interface IntelligenceLearningStrategy {
  id: string;
  label: string;
  sample: number;
  winRate: number | null;
  avgReturn: number | null;
  note: string;
}

export interface IntelligenceOverviewResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: IntelligenceBasis;
  counts: {
    scanned: number;
    strong: number;
    watch: number;
    risk: number;
    avoid: number;
  };
  market: {
    index: {
      symbol: "NEPSE";
      value: number | null;
      changePercent: number | null;
    };
    breadth: {
      advancing: number;
      declining: number;
      unchanged: number;
      ratio: number | null;
    };
    buyPressure: number | null;
    sellPressure: number | null;
    orderImbalance: number | null;
    smartMoney: "Active" | "Mixed" | "Quiet" | "Unknown";
    psychology: {
      state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown";
      score: number | null;
      label: string;
    };
    earlyWarning: IntelligenceEarlyWarning[];
    sectorRotation: IntelligenceSectorRotationItem[];
    signals: IntelligenceSignalItem[];
    priceVolume: IntelligencePriceVolume | null;
  };
  topStocks: IntelligenceStockSummary[];
  watchlists: IntelligenceWatchlist[];
  alerts: IntelligenceAlertItem[];
  learning: {
    strategies: IntelligenceLearningStrategy[];
    notes: string[];
  };
  unavailable: Array<{ feature: string; reason: string }>;
}

export type IntelligenceRiskKey =
  | "fundamental"
  | "debt-financial"
  | "technical"
  | "smart-money"
  | "market"
  | "promoter-insider"
  | "news-regulatory"
  | "volatility-crash"
  | "liquidity-supply"
  | "valuation";

export type IntelligenceRiskLevel = "Low" | "Medium" | "High" | "Unknown";

export interface IntelligenceRiskCategory {
  key: IntelligenceRiskKey;
  label: string;
  level: IntelligenceRiskLevel;
  score: number | null;
  note: string;
}

export interface IntelligenceChecklistItem {
  key: string;
  label: string;
  result: "yes" | "no" | "unknown";
  note: string;
}

export interface IntelligenceStockDetail extends IntelligenceStockSummary {
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  volumeVsAverage: number | null;
  largeTrade: "High" | "Normal" | "Unknown";
  fundamental: {
    score: number | null;
    rating: "Strong" | "Average" | "Weak" | "Unknown";
    pe: number | null;
    pb: number | null;
    roe: number | null;
    roa: number | null;
    eps: number | null;
    latestPeriod: string | null;
    notes: string[];
  };
  risk: {
    score: number | null;
    level: IntelligenceRiskLevel;
    categories: IntelligenceRiskCategory[];
  };
  checklist: IntelligenceChecklistItem[];
  conclusion: string[];
  invalidation: string | null;
  valuation: {
    label: "Cheap" | "Fair" | "Expensive" | "Unknown";
    note: string;
  };
  priceVolume: IntelligencePriceVolume | null;
  sectorCompare: {
    sector: string;
    sectorAvgChange: number | null;
    stockChange: number | null;
    rankInSector: number | null;
    sectorCount: number;
    relStrength: number | null;
  };
  targetsBasis: string[];
  holdingPeriod: "3–10 days";
  alerts: IntelligenceAlertItem[];
  unavailable: Array<{ feature: string; reason: string }>;
}

// ---------------------------------------------------------------------------
// Shared constants and helpers
// ---------------------------------------------------------------------------

export const PRESSURE_PROXY_FORMULA =
  "EOD proxy only: close location in the session high-low range (60%), volume vs the 20-session average capped at 2x (25%), and price direction from the day's close change capped at +/-5% as the turnover-direction proxy (15%). No live order book or depth.";

export const INTELLIGENCE_BASIS: IntelligenceBasis = {
  price: "stored EOD candles",
  orderFlow: `EOD pressure proxy; no live order book/depth. ${PRESSURE_PROXY_FORMULA}`,
  fundamentals: "stored fundamentals snapshots only; missing metrics stay null/Unknown",
  floorsheet:
    "latest stored floorsheet rows for the symbol; large-trade threshold = 2% of session turnover, minimum NPR 50,000; Unknown when no rows exist",
  liveDepth: "unavailable",
};

export const INTELLIGENCE_UNAVAILABLE: Array<{
  feature: string;
  reason: string;
}> = [
  {
    feature: "Live order book and market depth",
    reason:
      "The public NEPSE feed has no live depth; only an EOD pressure proxy is derived",
  },
  {
    feature: "Top 5 bid/ask and bid-ask spread",
    reason: "No live order book is stored",
  },
  {
    feature: "Order cancellation, order walls and bid/ask withdrawals",
    reason: "Order-level book events are not published or stored",
  },
  {
    feature: "Real-time broker order flow",
    reason:
      "Only stored EOD floorsheet and broker-flow aggregates exist; no live order feed",
  },
  {
    feature: "Promoter and insider holdings",
    reason: "Not stored in the free dataset",
  },
  {
    feature: "Institutional holdings",
    reason: "Not stored in the free dataset",
  },
  {
    feature: "Delivery percentage",
    reason: "Not published in the stored free feed",
  },
  {
    feature: "Live market sentiment",
    reason:
      "Psychology is a rule-based breadth/RSI/volatility proxy from stored data, not live sentiment",
  },
  {
    feature: "News sentiment classification",
    reason:
      "Only stored headlines can be keyword-checked; no trained sentiment model is used",
  },
];

export const LIQUIDITY_TURNOVER_THRESHOLD_NPR = 500_000;

export function roundNumber(
  value: number | null | undefined,
  digits = 2,
): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function clampNumber(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

// ---------------------------------------------------------------------------
// Order-flow pressure proxy (derived EOD only)
// ---------------------------------------------------------------------------

export interface PressureProxyInput {
  close: number | null;
  high: number | null;
  low: number | null;
  changePercent: number | null;
  volumeRatio: number | null;
}

export interface PressureProxyResult {
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  closeLocation: number | null;
  volumeIntensity: number | null;
  direction: number | null;
  formula: string;
}

export function eodPressureProxy(
  input: PressureProxyInput | null | undefined,
): PressureProxyResult {
  const empty: PressureProxyResult = {
    buyPressure: null,
    sellPressure: null,
    orderImbalance: null,
    closeLocation: null,
    volumeIntensity: null,
    direction: null,
    formula: PRESSURE_PROXY_FORMULA,
  };
  if (
    !input ||
    !isNum(input.close) ||
    !isNum(input.high) ||
    !isNum(input.low) ||
    input.close <= 0 ||
    input.high < input.low
  ) {
    return empty;
  }
  const range = input.high - input.low;
  const closeLocation =
    range > 0
      ? clampNumber((input.close - input.low) / range, 0, 1)
      : 0.5;
  const volumeIntensity = isNum(input.volumeRatio)
    ? clampNumber(input.volumeRatio / 2, 0, 1)
    : 0;
  const direction = isNum(input.changePercent)
    ? clampNumber(input.changePercent / 5, -1, 1)
    : 0;
  const buyRaw =
    0.6 * closeLocation +
    0.25 * volumeIntensity +
    0.15 * Math.max(direction, 0);
  const sellRaw =
    0.6 * (1 - closeLocation) +
    0.25 * volumeIntensity +
    0.15 * Math.max(-direction, 0);
  const buyPressure = Math.round(clampNumber(buyRaw, 0, 1) * 10_000) / 100;
  const sellPressure = Math.round(clampNumber(sellRaw, 0, 1) * 10_000) / 100;
  const orderImbalance = Math.round(
    clampNumber(buyPressure - sellPressure, -100, 100) * 100,
  ) / 100;
  return {
    buyPressure,
    sellPressure,
    orderImbalance,
    closeLocation: Math.round(closeLocation * 10_000) / 10_000,
    volumeIntensity: Math.round(volumeIntensity * 10_000) / 10_000,
    direction: Math.round(direction * 10_000) / 10_000,
    formula: PRESSURE_PROXY_FORMULA,
  };
}

// ---------------------------------------------------------------------------
// Price and volume relationship
// ---------------------------------------------------------------------------

export interface PriceVolumeBar {
  timestamp: string;
  close: number;
  volume: number;
}

const PRICE_FLAT_THRESHOLD_PERCENT = 0.5;
const VOLUME_FLAT_THRESHOLD_PERCENT = 5;

export function priceVolumeScenarioFromChanges(
  priceChangePercent: number | null | undefined,
  volumeChangePercent: number | null | undefined,
): IntelligencePriceVolume | null {
  if (!isNum(priceChangePercent) || !isNum(volumeChangePercent)) return null;
  const priceFlat = Math.abs(priceChangePercent) < PRICE_FLAT_THRESHOLD_PERCENT;
  const volumeFlat =
    Math.abs(volumeChangePercent) < VOLUME_FLAT_THRESHOLD_PERCENT;
  if (priceFlat || volumeFlat) {
    return {
      scenario: "flat",
      label: "Flat / indeterminate",
      conclusion:
        "Price and volume changes are flat or unavailable — no durable price-volume signal.",
    };
  }
  const priceUp = priceChangePercent > 0;
  const volumeUp = volumeChangePercent > 0;
  if (priceUp && volumeUp) {
    return {
      scenario: "up-up",
      label: "Uptrend supported by volume",
      conclusion:
        "Uptrend supported by volume — look for buying opportunities.",
    };
  }
  if (priceUp && !volumeUp) {
    return {
      scenario: "up-down",
      label: "Uptrend not supported by volume",
      conclusion:
        "Uptrend not supported by volume — consider exiting longs.",
    };
  }
  if (!priceUp && volumeUp) {
    return {
      scenario: "down-up",
      label: "Downtrend supported by volume",
      conclusion:
        "Downtrend supported by volume — look for selling opportunities.",
    };
  }
  return {
    scenario: "down-down",
    label: "Downtrend not supported by volume",
    conclusion:
      "Downtrend not supported by volume — consider exiting shorts.",
  };
}

/**
 * Compares the last 5 sessions' close vs the close 5 sessions earlier and the
 * last 5-session volume total vs the prior 5-session total (or the average of
 * earlier stored sessions when fewer than 10 bars exist).
 */
export function priceVolumeFromCandles(
  candles: readonly PriceVolumeBar[],
): IntelligencePriceVolume | null {
  if (candles.length < 6) return null;
  const sorted = [...candles].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  );
  const last = sorted.at(-1)!;
  const reference = sorted[sorted.length - 1 - 5]!;
  if (!(reference.close > 0)) return null;
  const priceChange = ((last.close - reference.close) / reference.close) * 100;

  const lastFive = sorted.slice(-5);
  const lastFiveVolume = lastFive.reduce(
    (sum, bar) => sum + (isNum(bar.volume) ? Math.max(0, bar.volume) : 0),
    0,
  );
  let priorExpectedVolume: number | null = null;
  if (sorted.length >= 10) {
    const priorFive = sorted.slice(-10, -5);
    priorExpectedVolume = priorFive.reduce(
      (sum, bar) => sum + (isNum(bar.volume) ? Math.max(0, bar.volume) : 0),
      0,
    );
  } else {
    const earlier = sorted.slice(0, -5);
    if (earlier.length > 0) {
      const average =
        earlier.reduce(
          (sum, bar) => sum + (isNum(bar.volume) ? Math.max(0, bar.volume) : 0),
          0,
        ) / earlier.length;
      priorExpectedVolume = average * 5;
    }
  }
  if (!isNum(priorExpectedVolume) || priorExpectedVolume <= 0) return null;
  const volumeChange = ((lastFiveVolume - priorExpectedVolume) / priorExpectedVolume) * 100;
  return priceVolumeScenarioFromChanges(priceChange, volumeChange);
}

// ---------------------------------------------------------------------------
// Fundamentals extraction (stored snapshots only)
// ---------------------------------------------------------------------------

export interface StoredFundamentalsMetric {
  value?: number | null;
  unit?: string | null;
  period?: string | null;
  reportedAt?: string | null;
  metric?: string | null;
}

export interface StoredFundamentalsSnapshot {
  symbol?: string;
  asOf?: string | null;
  period?: string | null;
  reportedAt?: string | null;
  fiscalYear?: string | null;
  metrics?: Record<string, StoredFundamentalsMetric | number | null> | null;
}

export type FundamentalRating = "Strong" | "Average" | "Weak" | "Unknown";

export interface FundamentalAnalysis {
  hasSnapshot: boolean;
  score: number | null;
  rating: FundamentalRating;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  roa: number | null;
  eps: number | null;
  latestPeriod: string | null;
  notes: string[];
  valuation: {
    label: "Cheap" | "Fair" | "Expensive" | "Unknown";
    note: string;
  };
}

interface MetricEntry {
  key: string;
  normalized: string;
  tokens: string[];
  value: number;
  unit: string;
}

function normalizeKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function tokenize(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function entriesOfSnapshot(
  snapshot: StoredFundamentalsSnapshot | null | undefined,
): MetricEntry[] {
  if (!snapshot || !snapshot.metrics) return [];
  const out: MetricEntry[] = [];
  for (const [key, raw] of Object.entries(snapshot.metrics)) {
    let value: number | null = null;
    let unit = "";
    let metricName = key;
    if (typeof raw === "number") {
      value = raw;
    } else if (raw && typeof raw === "object") {
      if (isNum(raw.value)) value = raw.value;
      if (typeof raw.unit === "string") unit = raw.unit;
      if (typeof raw.metric === "string" && raw.metric) metricName = raw.metric;
    }
    if (!isNum(value)) continue;
    out.push({
      key,
      normalized: normalizeKey(key),
      tokens: [...tokenize(key), ...tokenize(metricName)],
      value,
      unit,
    });
  }
  return out;
}

function findMetric(
  entries: readonly MetricEntry[],
  aliases: readonly string[],
): MetricEntry | null {
  for (const alias of aliases) {
    const normalizedAlias = normalizeKey(alias);
    const exact = entries.find((entry) => entry.normalized === normalizedAlias);
    if (exact) return exact;
    const token = entries.find((entry) =>
      entry.tokens.includes(alias.toLowerCase()),
    );
    if (token) return token;
  }
  return null;
}

function percentMetric(entry: MetricEntry | null): number | null {
  if (!entry) return null;
  const unit = entry.unit.toLowerCase();
  if (unit.includes("percent") || unit.includes("%")) return entry.value;
  if (unit.includes("ratio") && Math.abs(entry.value) <= 1.5) {
    return entry.value * 100;
  }
  return entry.value;
}

function snapshotRank(snapshot: StoredFundamentalsSnapshot): string {
  return (
    snapshot.reportedAt ??
    snapshot.asOf ??
    snapshot.period ??
    ""
  );
}

const EPS_ALIASES = [
  "eps",
  "basiceps",
  "dilutedeps",
  "statement.eps",
  "statementeps",
  "km.eps",
];
const PE_ALIASES = [
  "peratio",
  "pe",
  "pricetoearnings",
  "price-to-earnings",
  "statement.pe",
  "km.pe",
];
const PB_ALIASES = [
  "pbv",
  "pb",
  "pricetobook",
  "pricetobookvalue",
  "price-to-book",
  "statement.pb",
];
const ROE_ALIASES = [
  "roe",
  "returnonequity",
  "statement.roe",
  "statementroe",
  "km.roe",
];
const ROA_ALIASES = [
  "roa",
  "returnonassets",
  "statement.roa",
  "statementroa",
  "km.roa",
];

function fieldFromSnapshots(
  orderedSnapshots: readonly StoredFundamentalsSnapshot[],
  aliases: readonly string[],
  percent = false,
): number | null {
  for (const snapshot of orderedSnapshots) {
    const entry = findMetric(entriesOfSnapshot(snapshot), aliases);
    if (entry) {
      const value = percent ? percentMetric(entry) : entry.value;
      if (isNum(value)) return value;
    }
  }
  return null;
}

function valuationComponent(value: number, kind: "pe" | "pb"): number {
  if (value <= 0) return 10;
  if (kind === "pe") {
    if (value <= 15) return 90;
    if (value <= 25) return 70;
    if (value <= 40) return 45;
    return 25;
  }
  if (value <= 2) return 85;
  if (value <= 4) return 65;
  if (value <= 8) return 40;
  return 20;
}

export function analyzeFundamentals(input: {
  latest?: StoredFundamentalsSnapshot | null;
  history?: readonly StoredFundamentalsSnapshot[] | null;
}): FundamentalAnalysis {
  const latest = input.latest ?? null;
  const history = [...(input.history ?? [])]
    .filter((snapshot): snapshot is StoredFundamentalsSnapshot =>
      Boolean(snapshot && typeof snapshot === "object"),
    )
    .sort((a, b) => snapshotRank(b).localeCompare(snapshotRank(a)));
  const ordered = [...(latest ? [latest] : []), ...history];
  const hasSnapshot = ordered.length > 0;

  if (!hasSnapshot) {
    return {
      hasSnapshot: false,
      score: null,
      rating: "Unknown",
      pe: null,
      pb: null,
      roe: null,
      roa: null,
      eps: null,
      latestPeriod: null,
      notes: ["No stored fundamentals snapshot for this symbol."],
      valuation: {
        label: "Unknown",
        note: "No stored fundamentals snapshot; P/E and P/B are unavailable.",
      },
    };
  }

  const eps = fieldFromSnapshots(ordered, EPS_ALIASES);
  const pe = fieldFromSnapshots(ordered, PE_ALIASES);
  const pb = fieldFromSnapshots(ordered, PB_ALIASES);
  const roe = fieldFromSnapshots(ordered, ROE_ALIASES, true);
  const roa = fieldFromSnapshots(ordered, ROA_ALIASES, true);
  const latestPeriod = latest?.period ?? latest?.asOf?.slice(0, 10) ?? null;

  const components: Array<{ value: number; weight: number }> = [];
  if (isNum(roe)) {
    const value =
      roe >= 15 ? 100 : roe >= 10 ? 80 : roe >= 5 ? 55 : roe >= 0 ? 30 : 0;
    components.push({ value, weight: 25 });
  }
  if (isNum(roa)) {
    const value =
      roa >= 5 ? 100 : roa >= 2 ? 75 : roa >= 1 ? 55 : roa >= 0 ? 25 : 0;
    components.push({ value, weight: 20 });
  }
  if (isNum(eps)) {
    components.push({ value: eps > 0 ? 75 : eps === 0 ? 40 : 0, weight: 15 });
  }
  if (isNum(pe)) {
    components.push({ value: valuationComponent(pe, "pe"), weight: 20 });
  }
  if (isNum(pb)) {
    components.push({ value: valuationComponent(pb, "pb"), weight: 20 });
  }
  const totalWeight = components.reduce((sum, item) => sum + item.weight, 0);
  const score =
    totalWeight > 0
      ? Math.round(
          components.reduce((sum, item) => sum + item.value * item.weight, 0) /
            totalWeight,
        )
      : null;
  const rating: FundamentalRating =
    score === null ? "Unknown" : score >= 70 ? "Strong" : score >= 45 ? "Average" : "Weak";

  const valuationComponents: Array<{ value: number; weight: number }> = [];
  if (isNum(pe)) {
    valuationComponents.push({ value: valuationComponent(pe, "pe"), weight: 1 });
  }
  if (isNum(pb)) {
    valuationComponents.push({ value: valuationComponent(pb, "pb"), weight: 1 });
  }
  let valuationLabel: FundamentalAnalysis["valuation"]["label"] = "Unknown";
  let valuationNote =
    "No stored P/E or P/B in fundamentals snapshots; valuation is Unknown.";
  if (valuationComponents.length > 0) {
    const valuationScore = Math.round(
      valuationComponents.reduce((sum, item) => sum + item.value, 0) /
        valuationComponents.length,
    );
    valuationLabel =
      valuationScore >= 70 ? "Cheap" : valuationScore <= 35 ? "Expensive" : "Fair";
    const parts = [
      isNum(pe) ? `P/E ${roundNumber(pe)}` : null,
      isNum(pb) ? `P/B ${roundNumber(pb)}` : null,
    ].filter((item): item is string => item !== null);
    valuationNote = `Rule-based absolute bands on stored ${parts.join(" / ")} (no sector comparison stored): ${valuationLabel.toLowerCase()}.`;
  }

  const notes: string[] = [
    "Values read from stored fundamentals snapshots only; missing metrics stay null.",
  ];
  if (latestPeriod) notes.push(`Latest stored period: ${latestPeriod}.`);
  const missing = [
    isNum(pe) ? null : "P/E",
    isNum(pb) ? null : "P/B",
    isNum(roe) ? null : "ROE",
    isNum(roa) ? null : "ROA",
    isNum(eps) ? null : "EPS",
  ].filter((item): item is string => item !== null);
  if (missing.length > 0) {
    notes.push(`Not stored in snapshots: ${missing.join(", ")}.`);
  }
  if (history.length > 0 && latest) {
    notes.push(
      "Missing latest-snapshot metrics were filled from newer stored history periods where available.",
    );
  }

  return {
    hasSnapshot: true,
    score,
    rating,
    pe: roundNumber(pe),
    pb: roundNumber(pb),
    roe: roundNumber(roe),
    roa: roundNumber(roa),
    eps: roundNumber(eps),
    latestPeriod,
    notes,
    valuation: { label: valuationLabel, note: valuationNote },
  };
}

export interface IntelligenceFundamentalMetricChange {
  key: string;
  label: string;
  previous: number;
  current: number;
  delta: number;
  percentChange: number | null;
  direction: "up" | "down";
}

export interface IntelligenceFundamentalChange {
  symbol: string;
  period: string | null;
  previousPeriod: string | null;
  date: string | null;
  changes: IntelligenceFundamentalMetricChange[];
}

/**
 * Compares the last two stored fundamentals snapshots. Returns an empty array
 * when fewer than two snapshots exist or no comparable metric changed.
 */
export function findFundamentalChanges(input: {
  symbol: string;
  latest?: StoredFundamentalsSnapshot | null;
  history?: readonly StoredFundamentalsSnapshot[] | null;
}): IntelligenceFundamentalChange[] {
  const byKey = new Map<string, StoredFundamentalsSnapshot>();
  const add = (snapshot: StoredFundamentalsSnapshot | null | undefined) => {
    if (!snapshot || typeof snapshot !== "object") return;
    const key = `${snapshot.period ?? ""}|${snapshot.asOf ?? ""}|${snapshot.reportedAt ?? ""}`;
    byKey.set(key, snapshot);
  };
  for (const snapshot of input.history ?? []) add(snapshot);
  add(input.latest);
  const ordered = [...byKey.values()].sort((a, b) =>
    snapshotRank(a).localeCompare(snapshotRank(b)),
  );
  if (ordered.length < 2) return [];
  const current = ordered.at(-1)!;
  const previous = ordered.at(-2)!;
  const fields: Array<{
    key: string;
    label: string;
    aliases: readonly string[];
    percent?: boolean;
  }> = [
    { key: "eps", label: "EPS", aliases: EPS_ALIASES },
    { key: "roe", label: "ROE %", aliases: ROE_ALIASES, percent: true },
    { key: "roa", label: "ROA %", aliases: ROA_ALIASES, percent: true },
    { key: "pe", label: "P/E", aliases: PE_ALIASES },
    { key: "pb", label: "P/B", aliases: PB_ALIASES },
  ];
  const changes: IntelligenceFundamentalMetricChange[] = [];
  for (const field of fields) {
    const beforeEntry = findMetric(entriesOfSnapshot(previous), field.aliases);
    const afterEntry = findMetric(entriesOfSnapshot(current), field.aliases);
    if (!beforeEntry || !afterEntry) continue;
    const before = field.percent
      ? percentMetric(beforeEntry)
      : beforeEntry.value;
    const after = field.percent ? percentMetric(afterEntry) : afterEntry.value;
    if (!isNum(before) || !isNum(after)) continue;
    const delta = after - before;
    const threshold = Math.max(0.01, Math.abs(before) * 0.02);
    if (Math.abs(delta) <= threshold) continue;
    changes.push({
      key: field.key,
      label: field.label,
      previous: roundNumber(before, 2) ?? before,
      current: roundNumber(after, 2) ?? after,
      delta: roundNumber(delta, 2) ?? delta,
      percentChange:
        before !== 0
          ? roundNumber((delta / Math.abs(before)) * 100, 2)
          : null,
      direction: delta > 0 ? "up" : "down",
    });
  }
  if (changes.length === 0) return [];
  return [
    {
      symbol: input.symbol.toUpperCase(),
      period: current.period ?? null,
      previousPeriod: previous.period ?? null,
      date:
        current.reportedAt ??
        current.asOf?.slice(0, 10) ??
        previous.reportedAt ??
        previous.asOf?.slice(0, 10) ??
        null,
      changes,
    },
  ];
}

// ---------------------------------------------------------------------------
// Stock facts and risk assessment (all 10 categories)
// ---------------------------------------------------------------------------

export interface IntelligenceSetupFact {
  label: string;
  status: string;
  side: "buy" | "sell" | "neutral";
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  reasons: string[];
  targetBases: string[];
}

export interface IntelligenceNewsInput {
  available: boolean;
  headlines: string[];
}

export interface IntelligenceStockFacts {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  bias: "bullish" | "bearish" | "neutral";
  trend: "up" | "down" | "sideways" | null;
  aboveSma20: boolean | null;
  aboveSma50: boolean | null;
  aboveSma200: boolean | null;
  sma20: number | null;
  sma50: number | null;
  rsi14: number | null;
  rsiPrev: number | null;
  volumeRatio: number | null;
  volumeBreakout: boolean;
  avgDailyTurnover: number | null;
  position52w: number | null;
  return1M: number | null;
  volatility3M: number | null;
  maxDrawdown1Y: number | null;
  atrPercent: number | null;
  avgAbsMove20: number | null;
  macdState: "bullish" | "bearish" | null;
  high: number | null;
  low: number | null;
  smartMoney: IntelligenceSmartMoney;
  accumulation: IntelligenceAccumulation;
  distribution: IntelligenceDistribution;
  breakout: IntelligenceBreakout;
  pillsAvailable: boolean;
  setup: IntelligenceSetupFact | null;
  wyckoff: string | null;
  signals: string[];
  asOf: string | null;
}

export interface MarketRiskContext {
  indexChangePercent: number | null;
  breadthRatio: number | null;
  psychologyState: string | null;
  psychologyScore: number | null;
}

export interface RiskAssessmentInput {
  facts: IntelligenceStockFacts;
  fundamentals: FundamentalAnalysis | null;
  market?: MarketRiskContext | null;
  news?: IntelligenceNewsInput | null;
  hasCorporateSupplyOverhang?: boolean;
  debtMetrics?: Record<string, number | null> | null;
}

export interface RiskAssessment {
  score: number | null;
  level: IntelligenceRiskLevel;
  categories: IntelligenceRiskCategory[];
}

export function riskLevelFromScore(score: number | null): IntelligenceRiskLevel {
  if (!isNum(score)) return "Unknown";
  if (score <= 33) return "Low";
  if (score <= 66) return "Medium";
  return "High";
}

const RISK_LABELS: Record<IntelligenceRiskKey, string> = {
  fundamental: "Fundamental quality",
  "debt-financial": "Debt / financial stability",
  technical: "Technical trend",
  "smart-money": "Smart-money / flow",
  market: "Market environment",
  "promoter-insider": "Promoter / insider activity",
  "news-regulatory": "News / regulatory",
  "volatility-crash": "Volatility / crash risk",
  "liquidity-supply": "Liquidity / supply",
  valuation: "Valuation",
};

function unknownCategory(
  key: IntelligenceRiskKey,
  note: string,
): IntelligenceRiskCategory {
  return { key, label: RISK_LABELS[key], level: "Unknown", score: null, note };
}

function scoredCategory(
  key: IntelligenceRiskKey,
  score: number,
  note: string,
): IntelligenceRiskCategory {
  const rounded = Math.round(clampNumber(score, 0, 100));
  return {
    key,
    label: RISK_LABELS[key],
    level: riskLevelFromScore(rounded),
    score: rounded,
    note,
  };
}

const NEGATIVE_NEWS_HIGH =
  /fraud|probe|investigation|penalty|fine|suspend|default|insolven|liquidat|delist|scam|misappropriat|embezzl|regulatory action|nepse action/i;
const NEGATIVE_NEWS_MEDIUM =
  /loss|downgrade|dispute|lawsuit|warning|audit qualification|delay|penalty|qualified/i;

export function scanHeadlineRisk(headlines: readonly string[]): {
  level: "none" | "medium" | "high";
  matched: string[];
} {
  const matchedHigh: string[] = [];
  const matchedMedium: string[] = [];
  for (const headline of headlines) {
    if (NEGATIVE_NEWS_HIGH.test(headline)) matchedHigh.push(headline);
    else if (NEGATIVE_NEWS_MEDIUM.test(headline)) matchedMedium.push(headline);
  }
  if (matchedHigh.length > 0) {
    return { level: "high", matched: [...matchedHigh, ...matchedMedium].slice(0, 3) };
  }
  if (matchedMedium.length > 0) {
    return { level: "medium", matched: matchedMedium.slice(0, 3) };
  }
  return { level: "none", matched: [] };
}

function debtFinancialCategory(
  input: RiskAssessmentInput,
): IntelligenceRiskCategory {
  const raw = input.debtMetrics;
  if (!raw || Object.keys(raw).length === 0) {
    return unknownCategory(
      "debt-financial",
      "No debt, NPL or capital-adequacy metric is stored in fundamentals snapshots.",
    );
  }
  const values = Object.entries(raw).filter(
    (entry): entry is [string, number] => isNum(entry[1]),
  );
  if (values.length === 0) {
    return unknownCategory(
      "debt-financial",
      "No debt, NPL or capital-adequacy metric is stored in fundamentals snapshots.",
    );
  }
  const components: number[] = [];
  const used: string[] = [];
  for (const [key, value] of values) {
    const normalized = normalizeKey(key);
    if (
      normalized.includes("debtequity") ||
      normalized.includes("debttoequity") ||
      normalized === "totaldebt" ||
      normalized.includes("borrowing")
    ) {
      components.push(value <= 0.5 ? 20 : value <= 1 ? 40 : value <= 2 ? 60 : 85);
      used.push(key);
    } else if (
      normalized === "npl" ||
      normalized.includes("nonperforming") ||
      normalized.includes("nplratio")
    ) {
      components.push(value <= 1 ? 20 : value <= 2 ? 45 : value <= 5 ? 70 : 90);
      used.push(key);
    } else if (
      normalized.includes("capitaladequacy") ||
      normalized.includes("cet1")
    ) {
      components.push(value >= 15 ? 20 : value >= 12 ? 35 : value >= 10 ? 55 : 85);
      used.push(key);
    }
  }
  if (components.length === 0) {
    return unknownCategory(
      "debt-financial",
      "Stored fundamentals have no debt, NPL or capital-adequacy metric.",
    );
  }
  const score =
    components.reduce((sum, value) => sum + value, 0) / components.length;
  return scoredCategory(
    "debt-financial",
    score,
    `Rule-based score from stored metric(s): ${used.join(", ")}.`,
  );
}

function technicalRiskCategory(facts: IntelligenceStockFacts): IntelligenceRiskCategory {
  const parts: number[] = [];
  const notes: string[] = [];
  if (facts.trend !== null) {
    parts.push(facts.trend === "down" ? 80 : facts.trend === "sideways" ? 50 : 20);
    notes.push(`trend ${facts.trend}`);
  }
  for (const [label, value] of [
    ["SMA20", facts.aboveSma20],
    ["SMA50", facts.aboveSma50],
    ["SMA200", facts.aboveSma200],
  ] as const) {
    if (value !== null) {
      parts.push(value ? 25 : 75);
      notes.push(`${value ? "above" : "below"} ${label}`);
    }
  }
  if (isNum(facts.rsi14)) {
    parts.push(
      facts.rsi14 > 75 ? 70 : facts.rsi14 < 25 ? 55 : facts.rsi14 > 70 ? 60 : 35,
    );
    notes.push(`RSI ${roundNumber(facts.rsi14, 1)}`);
  }
  if (facts.macdState !== null) {
    parts.push(facts.macdState === "bearish" ? 65 : 35);
    notes.push(`MACD ${facts.macdState}`);
  }
  if (facts.bias === "bearish") {
    parts.push(70);
    notes.push("bearish signal bias");
  } else if (facts.bias === "bullish") {
    parts.push(30);
    notes.push("bullish signal bias");
  }
  if (parts.length === 0) {
    return unknownCategory(
      "technical",
      "No stored price trend, SMA, RSI or MACD observation is available.",
    );
  }
  const score = parts.reduce((sum, value) => sum + value, 0) / parts.length;
  return scoredCategory(
    "technical",
    score,
    `Derived from stored EOD technicals: ${notes.join(", ")}.`,
  );
}

function smartMoneyRiskCategory(facts: IntelligenceStockFacts): IntelligenceRiskCategory {
  if (!facts.pillsAvailable) {
    return unknownCategory(
      "smart-money",
      "Stocks Pro smart-money pills are unavailable for this symbol.",
    );
  }
  const smartRisk: Record<IntelligenceSmartMoney, number> = {
    High: 20,
    Medium: 40,
    Low: 65,
    None: 80,
  };
  const accumulationRisk: Record<IntelligenceAccumulation, number> = {
    Strong: 20,
    Moderate: 40,
    Weak: 65,
  };
  const distributionRisk: Record<IntelligenceDistribution, number> = {
    High: 90,
    Medium: 65,
    Low: 40,
    None: 20,
  };
  const score =
    smartRisk[facts.smartMoney] * 0.35 +
    accumulationRisk[facts.accumulation] * 0.25 +
    distributionRisk[facts.distribution] * 0.4;
  return scoredCategory(
    "smart-money",
    score,
    `From Stocks Pro pills: smart money ${facts.smartMoney}, accumulation ${facts.accumulation}, distribution ${facts.distribution}.`,
  );
}

function marketRiskCategory(
  market: MarketRiskContext | null | undefined,
): IntelligenceRiskCategory {
  if (
    !market ||
    (!isNum(market.indexChangePercent) &&
      !isNum(market.breadthRatio) &&
      !market.psychologyState)
  ) {
    return unknownCategory(
      "market",
      "No stored market breadth, index change or psychology context is available.",
    );
  }
  const parts: number[] = [];
  const notes: string[] = [];
  if (isNum(market.indexChangePercent)) {
    const change = market.indexChangePercent;
    parts.push(change <= -1.5 ? 80 : change <= -0.5 ? 60 : change >= 1 ? 30 : 50);
    notes.push(`index ${change >= 0 ? "+" : ""}${roundNumber(change)}%`);
  }
  if (isNum(market.breadthRatio)) {
    const ratio = market.breadthRatio;
    parts.push(ratio < 0.5 ? 80 : ratio < 1 ? 60 : ratio >= 1.5 ? 30 : 40);
    notes.push(`A/D ratio ${roundNumber(ratio)}`);
  }
  if (market.psychologyState && market.psychologyState !== "Unknown") {
    const map: Record<string, number> = {
      Panic: 90,
      Fear: 70,
      Neutral: 50,
      Greed: 35,
      Euphoria: 80,
    };
    const value = map[market.psychologyState];
    if (value !== undefined) {
      parts.push(value);
      notes.push(`psychology ${market.psychologyState}`);
    }
  }
  if (parts.length === 0) {
    return unknownCategory(
      "market",
      "No stored market breadth, index change or psychology context is available.",
    );
  }
  return scoredCategory(
    "market",
    parts.reduce((sum, value) => sum + value, 0) / parts.length,
    `Rule-based read of stored market context: ${notes.join(", ")}.`,
  );
}

function volatilityRiskCategory(facts: IntelligenceStockFacts): IntelligenceRiskCategory {
  const parts: number[] = [];
  const notes: string[] = [];
  if (isNum(facts.volatility3M)) {
    parts.push(
      facts.volatility3M >= 45
        ? 90
        : facts.volatility3M >= 30
          ? 70
          : facts.volatility3M >= 20
            ? 50
            : 25,
    );
    notes.push(`3M volatility ${roundNumber(facts.volatility3M, 1)}%`);
  }
  if (isNum(facts.maxDrawdown1Y)) {
    const drawdown = Math.abs(facts.maxDrawdown1Y);
    parts.push(drawdown >= 40 ? 90 : drawdown >= 25 ? 70 : drawdown >= 15 ? 50 : 25);
    notes.push(`1Y max drawdown ${roundNumber(drawdown, 1)}%`);
  }
  if (isNum(facts.atrPercent)) {
    parts.push(
      facts.atrPercent >= 4 ? 85 : facts.atrPercent >= 2.5 ? 65 : facts.atrPercent >= 1.5 ? 45 : 25,
    );
    notes.push(`ATR ${roundNumber(facts.atrPercent, 2)}% of close`);
  }
  if (isNum(facts.avgAbsMove20)) {
    parts.push(facts.avgAbsMove20 >= 3 ? 85 : facts.avgAbsMove20 >= 2 ? 60 : 30);
    notes.push(`20-session avg move ${roundNumber(facts.avgAbsMove20, 2)}%`);
  }
  if (parts.length === 0) {
    return unknownCategory(
      "volatility-crash",
      "No stored volatility, ATR or drawdown metric is available.",
    );
  }
  return scoredCategory(
    "volatility-crash",
    parts.reduce((sum, value) => sum + value, 0) / parts.length,
    `Derived from stored EOD risk metrics: ${notes.join(", ")}.`,
  );
}

function liquidityRiskCategory(facts: IntelligenceStockFacts, supplyOverhang: boolean): IntelligenceRiskCategory {
  if (!isNum(facts.avgDailyTurnover)) {
    return unknownCategory(
      "liquidity-supply",
      "No stored turnover or volume is available for a liquidity read.",
    );
  }
  const turnover = facts.avgDailyTurnover;
  let score =
    turnover <= 0
      ? 100
      : turnover < 200_000
        ? 95
        : turnover < 500_000
          ? 75
          : turnover < 1_500_000
            ? 55
            : turnover < 5_000_000
              ? 35
              : 20;
  const notes = [`5-session average daily turnover NPR ${Math.round(turnover).toLocaleString("en-US")}`];
  if (supplyOverhang) {
    score = clampNumber(score + 15, 0, 100);
    notes.push("stored bonus/right action on file (supply overhang)");
  }
  return scoredCategory(
    "liquidity-supply",
    score,
    `Rule-based liquidity read: ${notes.join("; ")}.`,
  );
}

function valuationRiskCategory(
  fundamentals: FundamentalAnalysis | null,
): IntelligenceRiskCategory {
  if (!fundamentals || (!isNum(fundamentals.pe) && !isNum(fundamentals.pb))) {
    return unknownCategory(
      "valuation",
      "No stored P/E or P/B in fundamentals snapshots.",
    );
  }
  const components: Array<{ value: number; label: string }> = [];
  if (isNum(fundamentals.pe)) {
    const pe = fundamentals.pe;
    const risk =
      pe <= 0 ? 75 : pe <= 15 ? 25 : pe <= 25 ? 45 : pe <= 40 ? 70 : 85;
    components.push({ value: risk, label: `P/E ${roundNumber(pe)}` });
  }
  if (isNum(fundamentals.pb)) {
    const pb = fundamentals.pb;
    const risk =
      pb <= 0 ? 75 : pb <= 2 ? 25 : pb <= 4 ? 45 : pb <= 8 ? 70 : 85;
    components.push({ value: risk, label: `P/B ${roundNumber(pb)}` });
  }
  return scoredCategory(
    "valuation",
    components.reduce((sum, item) => sum + item.value, 0) / components.length,
    `Rule-based absolute valuation bands on stored ${components.map((item) => item.label).join(" / ")} (no sector comparison stored).`,
  );
}

function newsRiskCategory(news: IntelligenceNewsInput | null | undefined): IntelligenceRiskCategory {
  if (!news || !news.available) {
    return unknownCategory(
      "news-regulatory",
      "No stored news snapshot is available for this symbol.",
    );
  }
  if (news.headlines.length === 0) {
    return unknownCategory(
      "news-regulatory",
      "No stored headline mentions this symbol; news/regulatory risk cannot be assessed.",
    );
  }
  const scan = scanHeadlineRisk(news.headlines);
  if (scan.level === "high") {
    return scoredCategory(
      "news-regulatory",
      85,
      `Stored headline matches a risk keyword (keyword rule, not sentiment analysis): "${scan.matched[0]}"`,
    );
  }
  if (scan.level === "medium") {
    return scoredCategory(
      "news-regulatory",
      60,
      `Stored headline matches a caution keyword (keyword rule, not sentiment analysis): "${scan.matched[0]}"`,
    );
  }
  return scoredCategory(
    "news-regulatory",
    25,
    `No risk keyword in ${news.headlines.length} stored headline(s) mentioning this symbol (keyword rule, not sentiment analysis).`,
  );
}

const RISK_WEIGHTS: Record<IntelligenceRiskKey, number> = {
  fundamental: 15,
  "debt-financial": 15,
  technical: 15,
  "smart-money": 10,
  market: 10,
  "promoter-insider": 0,
  "news-regulatory": 10,
  "volatility-crash": 10,
  "liquidity-supply": 5,
  valuation: 10,
};

export function assessRisk(input: RiskAssessmentInput): RiskAssessment {
  const facts = input.facts;
  const categories: IntelligenceRiskCategory[] = [];

  if (!input.fundamentals || input.fundamentals.score === null) {
    categories.push(
      unknownCategory(
        "fundamental",
        "No stored fundamentals score is available; fundamental quality is Unknown.",
      ),
    );
  } else {
    categories.push(
      scoredCategory(
        "fundamental",
        100 - input.fundamentals.score,
        `Inverse of the stored-fundamentals score ${input.fundamentals.score}/100 (${input.fundamentals.rating}).`,
      ),
    );
  }
  categories.push(debtFinancialCategory(input));
  categories.push(technicalRiskCategory(facts));
  categories.push(smartMoneyRiskCategory(facts));
  categories.push(marketRiskCategory(input.market));
  categories.push(
    unknownCategory(
      "promoter-insider",
      "Promoter and insider holdings are not stored in the free dataset.",
    ),
  );
  categories.push(newsRiskCategory(input.news));
  categories.push(volatilityRiskCategory(facts));
  categories.push(
    liquidityRiskCategory(facts, input.hasCorporateSupplyOverhang === true),
  );
  categories.push(valuationRiskCategory(input.fundamentals));

  let weightedTotal = 0;
  let weightSum = 0;
  for (const category of categories) {
    if (category.score === null) continue;
    const weight = RISK_WEIGHTS[category.key];
    if (weight <= 0) continue;
    weightedTotal += category.score * weight;
    weightSum += weight;
  }
  if (weightSum === 0) {
    return {
      score: null,
      level: "Unknown",
      categories,
    };
  }
  const score = Math.round(weightedTotal / weightSum);
  const level = riskLevelFromScore(score);
  return { score, level, categories };
}

// ---------------------------------------------------------------------------
// Trade Quality Score, verdict, status and side
// ---------------------------------------------------------------------------

export interface StockScoreResult {
  score: number;
  status: IntelligenceStatus;
  verdict: IntelligenceVerdict;
  side: IntelligenceSide;
  confidence: number | null;
  riskScore: number | null;
  reasons: string[];
}

export function scoreStockFacts(
  facts: IntelligenceStockFacts,
  fundamentals: FundamentalAnalysis | null,
  risk: RiskAssessment | null,
): StockScoreResult {
  const reasons: string[] = [];
  const components: Array<{
    key: string;
    value: number | null;
    weight: number;
    note: string;
  }> = [];

  // 1. Setup confidence / risk-reward (weight 30). No setup is evidence too.
  const setup = facts.setup;
  if (setup) {
    const rrScore = isNum(setup.riskReward)
      ? clampNumber((setup.riskReward / 2) * 100, 0, 100)
      : null;
    const conf = setup.confidence;
    let setupScore: number;
    if (isNum(conf) && rrScore !== null) {
      setupScore = 0.6 * conf + 0.4 * rrScore;
    } else if (isNum(conf)) {
      setupScore = conf;
    } else if (rrScore !== null) {
      setupScore = rrScore;
    } else {
      setupScore = 30;
    }
    const parts = [
      isNum(conf) ? `confidence ${Math.round(conf)}/100` : null,
      isNum(setup.riskReward) ? `R:R ${roundNumber(setup.riskReward)}` : null,
      `status ${setup.status}`,
    ].filter((item): item is string => item !== null);
    components.push({
      key: "setup",
      value: setupScore,
      weight: 30,
      note: `Setup ${setup.label} (${parts.join(", ") || "detected"})`,
    });
  } else {
    components.push({
      key: "setup",
      value: 0,
      weight: 30,
      note: "No detected setup",
    });
  }

  // 2. Trend alignment (weight 20).
  const trendParts: number[] = [];
  const trendNotes: string[] = [];
  if (facts.trend !== null) {
    if (facts.bias === "bearish") {
      trendParts.push(
        facts.trend === "down" ? 90 : facts.trend === "up" ? 15 : 45,
      );
    } else if (facts.bias === "bullish") {
      trendParts.push(
        facts.trend === "up" ? 90 : facts.trend === "down" ? 15 : 45,
      );
    } else {
      trendParts.push(
        facts.trend === "up" ? 60 : facts.trend === "down" ? 40 : 50,
      );
    }
    trendNotes.push(`trend ${facts.trend}`);
  }
  for (const [label, value] of [
    ["SMA20", facts.aboveSma20],
    ["SMA50", facts.aboveSma50],
    ["SMA200", facts.aboveSma200],
  ] as const) {
    if (value === null) continue;
    if (facts.bias === "bearish") {
      trendParts.push(value ? 20 : 85);
      trendNotes.push(`${value ? "above" : "below"} ${label}`);
    } else if (facts.bias === "bullish") {
      trendParts.push(value ? 85 : 20);
      trendNotes.push(`${value ? "above" : "below"} ${label}`);
    } else {
      trendParts.push(50);
      trendNotes.push(`${value ? "above" : "below"} ${label}`);
    }
  }
  if (trendParts.length > 0) {
    components.push({
      key: "trend",
      value: trendParts.reduce((sum, value) => sum + value, 0) / trendParts.length,
      weight: 20,
      note: `Trend alignment: ${trendNotes.join(", ")}`,
    });
  } else {
    components.push({
      key: "trend",
      value: null,
      weight: 20,
      note: "Trend unavailable — weight excluded",
    });
  }

  // 3. Smart-money pills (weight 15).
  if (facts.pillsAvailable) {
    const smartScore: Record<IntelligenceSmartMoney, number> = {
      High: 100,
      Medium: 75,
      Low: 40,
      None: 0,
    };
    const accumulationScore: Record<IntelligenceAccumulation, number> = {
      Strong: 100,
      Moderate: 65,
      Weak: 25,
    };
    const distributionInverse: Record<IntelligenceDistribution, number> = {
      High: 0,
      Medium: 35,
      Low: 70,
      None: 100,
    };
    const value =
      smartScore[facts.smartMoney] * 0.4 +
      accumulationScore[facts.accumulation] * 0.35 +
      distributionInverse[facts.distribution] * 0.25;
    components.push({
      key: "smart-money",
      value,
      weight: 15,
      note: `Smart money ${facts.smartMoney}, accumulation ${facts.accumulation}, distribution ${facts.distribution}`,
    });
  } else {
    components.push({
      key: "smart-money",
      value: null,
      weight: 15,
      note: "Smart-money pills unavailable — weight excluded",
    });
  }

  // 4. Volume confirmation (weight 15).
  if (isNum(facts.volumeRatio)) {
    const ratio = facts.volumeRatio;
    let value =
      ratio >= 2
        ? 100
        : ratio >= 1.5
          ? 80
          : ratio >= 1.2
            ? 60
            : ratio >= 1
              ? 45
              : ratio >= 0.7
                ? 25
                : 10;
    if (facts.volumeBreakout) value = Math.min(100, value + 10);
    components.push({
      key: "volume",
      value,
      weight: 15,
      note: `Volume ${roundNumber(ratio)}× the 20-session average${facts.volumeBreakout ? " (stored volume breakout)" : ""}`,
    });
  } else {
    components.push({
      key: "volume",
      value: null,
      weight: 15,
      note: "Volume ratio unavailable — weight excluded",
    });
  }

  // 5. Fundamental score (weight 20) when stored.
  if (fundamentals && fundamentals.score !== null) {
    components.push({
      key: "fundamental",
      value: fundamentals.score,
      weight: 20,
      note: `Fundamental score ${fundamentals.score}/100 (${fundamentals.rating})`,
    });
  } else {
    components.push({
      key: "fundamental",
      value: null,
      weight: 20,
      note: "Fundamentals unavailable — weight excluded",
    });
  }

  let weightedTotal = 0;
  let availableWeight = 0;
  for (const component of components) {
    if (component.value === null) continue;
    weightedTotal += component.value * component.weight;
    availableWeight += component.weight;
  }
  const weightedAverage =
    availableWeight > 0 ? weightedTotal / availableWeight : 0;
  const riskScore = risk?.score ?? null;
  const riskPenalty = isNum(riskScore)
    ? Math.round((20 * riskScore / 100) * 10) / 10
    : 0;
  const score = Math.round(
    clampNumber(weightedAverage - riskPenalty, 0, 100),
  );

  for (const component of components) {
    if (component.value === null) {
      reasons.push(`${component.key}: ${component.note}`);
    } else {
      reasons.push(
        `${component.key} ${Math.round(component.value)}/100: ${component.note}`,
      );
    }
  }
  reasons.push(
    isNum(riskScore)
      ? `risk penalty -${riskPenalty}: risk score ${riskScore}/100 (${risk?.level ?? "Unknown"})`
      : "risk penalty 0: risk score unknown",
  );

  let verdict: IntelligenceVerdict;
  const riskHigh = isNum(riskScore) && riskScore >= 70;
  const smartSupport =
    facts.smartMoney === "High" ||
    facts.smartMoney === "Medium" ||
    facts.accumulation === "Strong" ||
    facts.accumulation === "Moderate";
  if (riskHigh) {
    verdict = "AVOID";
  } else if (facts.bias === "bearish") {
    if (setup && setup.side === "sell") {
      verdict = "SELL WATCH";
    } else if (
      facts.distribution === "High" ||
      facts.distribution === "Medium"
    ) {
      verdict = "DISTRIBUTION WATCH";
    } else {
      verdict = "NEUTRAL";
    }
  } else if (facts.bias === "bullish") {
    if (setup && score >= 55) {
      verdict = "BUY WATCH";
    } else if (smartSupport && score >= 55) {
      verdict = "ACCUMULATION WATCH";
    } else {
      verdict = "NEUTRAL";
    }
  } else if (smartSupport && score >= 55 && facts.distribution !== "High") {
    verdict = "ACCUMULATION WATCH";
  } else {
    verdict = "NEUTRAL";
  }
  if (verdict === "NEUTRAL" && score < 55) verdict = "AVOID";

  let status: IntelligenceStatus;
  if (
    riskHigh ||
    verdict === "SELL WATCH" ||
    verdict === "DISTRIBUTION WATCH"
  ) {
    status = "Risk";
  } else if (verdict === "AVOID") {
    status = "Avoid";
  } else if (score >= 75) {
    status = "Strong";
  } else if (score >= 55) {
    status = "Watch";
  } else {
    status = "Avoid";
  }
  if (verdict === "NEUTRAL" && status === "Avoid") verdict = "AVOID";

  const side: IntelligenceSide =
    verdict === "BUY WATCH" || verdict === "ACCUMULATION WATCH"
      ? "buy"
      : verdict === "SELL WATCH" || verdict === "DISTRIBUTION WATCH"
        ? "sell"
        : "neutral";

  reasons.push(
    `Trade Quality Score ${score}/100 (rule-based weighted sum of available evidence minus risk penalty); status ${status}, verdict ${verdict}, side ${side}. Not advice.`,
  );

  return {
    score,
    status,
    verdict,
    side,
    confidence: setup?.confidence ?? null,
    riskScore,
    reasons,
  };
}

export function buildStockSummary(
  facts: IntelligenceStockFacts,
  fundamentals: FundamentalAnalysis | null,
  risk: RiskAssessment | null,
): IntelligenceStockSummary {
  const scored = scoreStockFacts(facts, fundamentals, risk);
  const setup = facts.setup;
  return {
    symbol: facts.symbol,
    name: facts.name,
    sector: facts.sector,
    price: roundNumber(facts.price),
    changePercent: roundNumber(facts.changePercent),
    score: scored.score,
    status: scored.status,
    verdict: scored.verdict,
    side: scored.side,
    strategy: setup?.label ?? null,
    horizon: "3–10 day swing",
    entry: roundNumber(setup?.entry ?? null),
    stop: roundNumber(setup?.stop ?? null),
    targets: (setup?.targets ?? []).slice(0, 3).map((value) => roundNumber(value) ?? value),
    riskReward: roundNumber(setup?.riskReward ?? null),
    confidence: roundNumber(scored.confidence, 0),
    rsi: roundNumber(facts.rsi14),
    volumeRatio: roundNumber(facts.volumeRatio),
    smartMoney: facts.smartMoney,
    accumulation: facts.accumulation,
    distribution: facts.distribution,
    breakout: facts.breakout,
    fundamentalScore: fundamentals?.score ?? null,
    riskScore: risk?.score ?? null,
    reasons: scored.reasons,
  };
}

// ---------------------------------------------------------------------------
// Checklist (12 buy-filter items)
// ---------------------------------------------------------------------------

export interface ChecklistInput {
  facts: IntelligenceStockFacts;
  fundamentals: FundamentalAnalysis | null;
  risk: RiskAssessment | null;
  market: MarketRiskContext | null;
  news: IntelligenceNewsInput | null;
}

const CHECKLIST_DEFS: Array<{ key: string; label: string }> = [
  { key: "market-trend", label: "Market trend favourable" },
  { key: "stock-trend", label: "Stock trend bullish" },
  { key: "near-support", label: "Entry near support" },
  { key: "volume-confirm", label: "Volume confirmation" },
  { key: "breakout-pullback", label: "Breakout or pullback confirmed" },
  { key: "smart-money", label: "Smart-money signal" },
  { key: "no-fundamental-problem", label: "No serious fundamental problem" },
  { key: "risk-reward", label: "Risk/reward at least 1:2" },
  { key: "stop-reasonable", label: "Stop loss reasonable" },
  { key: "no-negative-news", label: "No major negative news" },
  { key: "liquidity", label: "Sufficient trading liquidity" },
  { key: "entry-valid", label: "Entry still valid" },
];

function checklistItem(
  key: string,
  result: "yes" | "no" | "unknown",
  note: string,
): IntelligenceChecklistItem {
  const def = CHECKLIST_DEFS.find((item) => item.key === key)!;
  return { key: def.key, label: def.label, result, note };
}

export function buildChecklist(input: ChecklistInput): IntelligenceChecklistItem[] {
  const { facts, fundamentals, risk, market, news } = input;
  const items: IntelligenceChecklistItem[] = [];

  // 1. Market trend favourable
  {
    const signals: boolean[] = [];
    const notes: string[] = [];
    if (isNum(market?.indexChangePercent)) {
      signals.push(market!.indexChangePercent >= 0);
      notes.push(`NEPSE ${roundNumber(market!.indexChangePercent)}%`);
    }
    if (isNum(market?.breadthRatio)) {
      signals.push(market!.breadthRatio >= 1);
      notes.push(`A/D ratio ${roundNumber(market!.breadthRatio)}`);
    }
    if (market?.psychologyState && market.psychologyState !== "Unknown") {
      signals.push(
        market.psychologyState !== "Fear" && market.psychologyState !== "Panic",
      );
      notes.push(`psychology ${market.psychologyState}`);
    }
    if (signals.length === 0) {
      items.push(
        checklistItem(
          "market-trend",
          "unknown",
          "Market index, breadth and psychology inputs are not stored.",
        ),
      );
    } else {
      const favourable = signals.every(Boolean);
      items.push(
        checklistItem(
          "market-trend",
          favourable ? "yes" : "no",
          `Derived from stored ${notes.join(", ")}.`,
        ),
      );
    }
  }

  // 2. Stock trend bullish
  {
    if (facts.trend === null && facts.aboveSma20 === null) {
      items.push(
        checklistItem("stock-trend", "unknown", "No stored trend/SMA observation."),
      );
    } else {
      const bullish =
        facts.trend === "up" && facts.aboveSma20 !== false;
      const parts = [
        facts.trend ? `trend ${facts.trend}` : null,
        facts.aboveSma20 !== null
          ? `${facts.aboveSma20 ? "above" : "below"} SMA20`
          : null,
      ].filter((item): item is string => item !== null);
      items.push(
        checklistItem(
          "stock-trend",
          bullish ? "yes" : "no",
          `Stored technicals: ${parts.join(", ")}.`,
        ),
      );
    }
  }

  // 3. Entry near support
  {
    const price = facts.price;
    if (
      !isNum(price) ||
      (facts.setup?.entry == null &&
        facts.sma20 === null &&
        facts.sma50 === null &&
        facts.position52w === null)
    ) {
      items.push(
        checklistItem(
          "near-support",
          "unknown",
          "No stored price, support average or range position.",
        ),
      );
    } else {
      const nearEntry =
        facts.setup?.entry != null &&
        Math.abs(price - facts.setup.entry) / facts.setup.entry <= 0.03;
      const nearSma =
        (facts.sma20 !== null && Math.abs(price - facts.sma20) / facts.sma20 <= 0.02) ||
        (facts.sma50 !== null && Math.abs(price - facts.sma50) / facts.sma50 <= 0.02);
      const lowInRange = facts.position52w !== null && facts.position52w <= 25;
      const near = nearEntry || nearSma || lowInRange;
      const reasons: string[] = [];
      if (nearEntry && facts.setup?.entry != null) reasons.push(`setup entry ${roundNumber(facts.setup.entry)} within 3%`);
      if (nearSma) reasons.push("within 2% of a stored moving average");
      if (lowInRange) reasons.push(`52-week range position ${roundNumber(facts.position52w!, 0)}%`);
      items.push(
        checklistItem(
          "near-support",
          near ? "yes" : "no",
          near
            ? `Price ${roundNumber(price)} is ${reasons.join("; ")}.`
            : "Price is not within 3% of setup entry or 2% of SMA20/50, and position52w is above 25%.",
        ),
      );
    }
  }

  // 4. Volume confirmation
  {
    if (facts.volumeRatio === null) {
      items.push(
        checklistItem(
          "volume-confirm",
          "unknown",
          "No stored 20-session volume average.",
        ),
      );
    } else {
      const confirmed = facts.volumeRatio >= 1.2 || facts.volumeBreakout;
      items.push(
        checklistItem(
          "volume-confirm",
          confirmed ? "yes" : "no",
          `Last volume ${roundNumber(facts.volumeRatio)}× the 20-session average${facts.volumeBreakout ? " with a stored volume breakout" : ""}.`,
        ),
      );
    }
  }

  // 5. Breakout or pullback confirmed
  {
    if (facts.setup) {
      items.push(
        checklistItem(
          "breakout-pullback",
          "yes",
          `Detected ${facts.setup.label} (${facts.setup.status}).`,
        ),
      );
    } else if (facts.volumeBreakout || facts.breakout === "High") {
      items.push(
        checklistItem(
          "breakout-pullback",
          "yes",
          facts.volumeBreakout
            ? "Stored volume breakout confirmed."
            : "Stocks Pro breakout pill is High.",
        ),
      );
    } else if (facts.price === null && facts.volumeRatio === null) {
      items.push(
        checklistItem(
          "breakout-pullback",
          "unknown",
          "No stored setup or price/volume observation.",
        ),
      );
    } else {
      items.push(
        checklistItem(
          "breakout-pullback",
          "no",
          "No stored setup, volume breakout or High breakout pill.",
        ),
      );
    }
  }

  // 6. Smart-money signal
  {
    if (!facts.pillsAvailable) {
      items.push(
        checklistItem(
          "smart-money",
          "unknown",
          "Stocks Pro smart-money pills unavailable for this symbol.",
        ),
      );
    } else {
      const yes =
        facts.smartMoney === "High" ||
        facts.smartMoney === "Medium" ||
        facts.accumulation === "Strong" ||
        facts.accumulation === "Moderate";
      items.push(
        checklistItem(
          "smart-money",
          yes ? "yes" : "no",
          `Stored pills: smart money ${facts.smartMoney}, accumulation ${facts.accumulation}, distribution ${facts.distribution}.`,
        ),
      );
    }
  }

  // 7. No serious fundamental problem
  {
    if (!fundamentals || fundamentals.score === null) {
      items.push(
        checklistItem(
          "no-fundamental-problem",
          "unknown",
          "No stored fundamentals score.",
        ),
      );
    } else {
      const fundamentalRisk = risk?.categories.find(
        (category) => category.key === "fundamental",
      );
      const ok =
        fundamentals.rating !== "Weak" &&
        fundamentalRisk?.level !== "High";
      items.push(
        checklistItem(
          "no-fundamental-problem",
          ok ? "yes" : "no",
          `Stored fundamentals score ${fundamentals.score}/100 (${fundamentals.rating}); fundamental risk ${fundamentalRisk?.level ?? "Unknown"}.`,
        ),
      );
    }
  }

  // 8. Risk/reward at least 1:2
  {
    if (facts.setup?.riskReward == null) {
      items.push(
        checklistItem(
          "risk-reward",
          "unknown",
          "No detected setup risk/reward is stored.",
        ),
      );
    } else {
      items.push(
        checklistItem(
          "risk-reward",
          facts.setup.riskReward >= 2 ? "yes" : "no",
          `Setup risk/reward ${roundNumber(facts.setup.riskReward)}:1 (threshold 2:1).`,
        ),
      );
    }
  }

  // 9. Stop loss reasonable
  {
    const entry = facts.setup?.entry ?? null;
    const stop = facts.setup?.stop ?? null;
    const side = facts.setup?.side ?? "neutral";
    if (entry === null || stop === null || entry <= 0 || side === "neutral") {
      items.push(
        checklistItem(
          "stop-reasonable",
          "unknown",
          "No captured setup entry and stop.",
        ),
      );
    } else {
      const riskPercent = (Math.abs(entry - stop) / entry) * 100;
      const sideOk =
        side === "buy" ? stop < entry : stop > entry;
      const reasonable = sideOk && riskPercent >= 0.5 && riskPercent <= 12;
      items.push(
        checklistItem(
          "stop-reasonable",
          reasonable ? "yes" : "no",
          `Stop is ${roundNumber(riskPercent)}% from entry (rule band 0.5%–12%), side ${side}, geometry ${sideOk ? "valid" : "inverted"}.`,
        ),
      );
    }
  }

  // 10. No major negative news
  {
    if (!news || !news.available) {
      items.push(
        checklistItem(
          "no-negative-news",
          "unknown",
          "No stored news snapshot is available for this symbol.",
        ),
      );
    } else if (news.headlines.length === 0) {
      items.push(
        checklistItem(
          "no-negative-news",
          "unknown",
          "No stored headline mentions this symbol; news classification is unknown.",
        ),
      );
    } else {
      const scan = scanHeadlineRisk(news.headlines);
      items.push(
        checklistItem(
          "no-negative-news",
          scan.level === "none" ? "yes" : "no",
          scan.level === "none"
            ? `No risk keyword in ${news.headlines.length} stored headline(s) (keyword rule, not sentiment analysis).`
            : `Stored headline matches a risk keyword: "${scan.matched[0]}".`,
        ),
      );
    }
  }

  // 11. Sufficient trading liquidity
  {
    if (!isNum(facts.avgDailyTurnover)) {
      items.push(
        checklistItem(
          "liquidity",
          "unknown",
          "No stored 5-session turnover is available.",
        ),
      );
    } else {
      items.push(
        checklistItem(
          "liquidity",
          facts.avgDailyTurnover >= LIQUIDITY_TURNOVER_THRESHOLD_NPR ? "yes" : "no",
          `5-session average daily turnover NPR ${Math.round(facts.avgDailyTurnover).toLocaleString("en-US")} (threshold NPR 500,000).`,
        ),
      );
    }
  }

  // 12. Entry still valid
  {
    const setup = facts.setup;
    const price = facts.price;
    if (
      !setup ||
      setup.entry === null ||
      setup.stop === null ||
      !isNum(price) ||
      setup.side === "neutral"
    ) {
      items.push(
        checklistItem(
          "entry-valid",
          "unknown",
          "No captured setup entry/stop and current price.",
        ),
      );
    } else {
      const valid =
        setup.side === "buy"
          ? price > setup.stop && price <= setup.entry * 1.03
          : price < setup.stop && price >= setup.entry * 0.97;
      items.push(
        checklistItem(
          "entry-valid",
          valid ? "yes" : "no",
          `Price ${roundNumber(price)} vs ${setup.side} entry ${roundNumber(setup.entry)} and stop ${roundNumber(setup.stop)}; entry is valid within 3% of entry and on the correct side of the stop.`,
        ),
      );
    }
  }

  // Preserve the contract order/labels even if a branch is ever added.
  return CHECKLIST_DEFS.map((def) => {
    const found = items.find((item) => item.key === def.key);
    return (
      found ?? {
        key: def.key,
        label: def.label,
        result: "unknown",
        note: "No stored input.",
      }
    );
  });
}

// ---------------------------------------------------------------------------
// Watchlists
// ---------------------------------------------------------------------------

export interface WatchlistBuildInput {
  summaries: readonly IntelligenceStockSummary[];
  factsBySymbol: ReadonlyMap<string, IntelligenceStockFacts>;
  dividendSymbols: ReadonlySet<string>;
  bonusSymbols: ReadonlySet<string>;
}

function slugify(value: string): string {
  const slug = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "sector";
}

function uniqueSortedSymbols(
  symbols: Iterable<string>,
  summaryBySymbol: ReadonlyMap<string, IntelligenceStockSummary>,
  scoreOrder = true,
): string[] {
  const unique = [...new Set([...symbols].map((symbol) => symbol.toUpperCase()))];
  if (!scoreOrder) return unique;
  return unique.sort((a, b) => {
    const scoreA = summaryBySymbol.get(a)?.score ?? -1;
    const scoreB = summaryBySymbol.get(b)?.score ?? -1;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.localeCompare(b);
  });
}

export function buildWatchlists(input: WatchlistBuildInput): IntelligenceWatchlist[] {
  const summaryBySymbol = new Map(
    input.summaries.map((summary) => [summary.symbol, summary]),
  );
  const facts = input.factsBySymbol;
  const lists: IntelligenceWatchlist[] = [];

  const bestBuy = input.summaries
    .filter(
      (summary) =>
        summary.verdict === "BUY WATCH" &&
        (summary.status === "Strong" || summary.status === "Watch"),
    )
    .map((summary) => summary.symbol);
  lists.push({
    id: "best-buy",
    title: "Best buy watchlist",
    description:
      "Symbols with a BUY WATCH verdict and Strong/Watch status from stored setup and trend evidence, sorted by Trade Quality Score.",
    symbols: uniqueSortedSymbols(bestBuy, summaryBySymbol),
  });

  const bestSell = input.summaries
    .filter(
      (summary) =>
        summary.verdict === "SELL WATCH" ||
        summary.verdict === "DISTRIBUTION WATCH" ||
        (summary.status === "Risk" && summary.side === "sell"),
    )
    .sort(
      (a, b) =>
        (b.riskScore ?? -1) - (a.riskScore ?? -1) ||
        b.score - a.score ||
        a.symbol.localeCompare(b.symbol),
    )
    .map((summary) => summary.symbol);
  lists.push({
    id: "best-sell",
    title: "Best sell / distribution watchlist",
    description:
      "Bearish or distribution setups detected from stored candles and smart-money pills; research for exits or short-side study, not advice.",
    symbols: uniqueSortedSymbols(bestSell, summaryBySymbol, false),
  });

  const breakoutSymbols: string[] = [];
  const accumulationSymbols: string[] = [];
  const swingSymbols: string[] = [];
  const highRiskSymbols: string[] = [];
  const recoverySymbols: string[] = [];

  for (const summary of input.summaries) {
    const fact = facts.get(summary.symbol);
    if (!fact) continue;
    if (
      fact.breakout === "High" ||
      fact.volumeBreakout ||
      fact.signals.some((signal) => /breakout/i.test(signal))
    ) {
      breakoutSymbols.push(summary.symbol);
    }
    if (
      fact.accumulation === "Strong" ||
      fact.accumulation === "Moderate" ||
      fact.smartMoney === "High" ||
      fact.smartMoney === "Medium" ||
      (fact.wyckoff ?? "").toLowerCase().includes("accumul")
    ) {
      accumulationSymbols.push(summary.symbol);
    }
    const setup = fact.setup;
    if (
      setup &&
      setup.side !== "neutral" &&
      setup.riskReward !== null &&
      setup.riskReward >= 2 &&
      setup.entry !== null &&
      fact.price !== null &&
      Math.abs(fact.price - setup.entry) / setup.entry <= 0.03
    ) {
      swingSymbols.push(summary.symbol);
    }
    if ((summary.riskScore !== null && summary.riskScore >= 65) || fact.bias === "bearish" && (summary.riskScore ?? 0) >= 65) {
      highRiskSymbols.push(summary.symbol);
    }
    if (
      fact.aboveSma20 === true &&
      fact.aboveSma200 === false &&
      ((fact.return1M ?? 0) > 0 ||
        (isNum(fact.rsi14) &&
          isNum(fact.rsiPrev) &&
          fact.rsi14 > fact.rsiPrev))
    ) {
      recoverySymbols.push(summary.symbol);
    }
  }

  lists.push({
    id: "breakout",
    title: "Breakout watchlist",
    description:
      "Symbols with a stored volume breakout, High Stocks Pro breakout pill or breakout signal; sorted by Trade Quality Score.",
    symbols: uniqueSortedSymbols(breakoutSymbols, summaryBySymbol),
  });
  lists.push({
    id: "accumulation",
    title: "Accumulation watchlist",
    description:
      "Symbols with Strong/Moderate accumulation or High/Medium smart-money pills (or a Wyckoff accumulation phase) from stored data.",
    symbols: uniqueSortedSymbols(accumulationSymbols, summaryBySymbol),
  });
  lists.push({
    id: "swing",
    title: "3–10 day swing setup watchlist",
    description:
      "Detected setups with risk/reward at least 2:1 and price within 3% of entry; sorted by Trade Quality Score.",
    symbols: uniqueSortedSymbols(swingSymbols, summaryBySymbol),
  });

  const fundamentalSymbols = input.summaries
    .filter(
      (summary) =>
        summary.fundamentalScore !== null && summary.fundamentalScore >= 60,
    )
    .sort(
      (a, b) =>
        (b.fundamentalScore ?? -1) - (a.fundamentalScore ?? -1) ||
        b.score - a.score ||
        a.symbol.localeCompare(b.symbol),
    )
    .map((summary) => summary.symbol);
  lists.push({
    id: "fundamental",
    title: "Fundamental strength watchlist",
    description:
      "Symbols with a stored-fundamentals score of 60/100 or higher; missing fundamentals never enter this list.",
    symbols: uniqueSortedSymbols(fundamentalSymbols, summaryBySymbol, false),
  });

  lists.push({
    id: "dividend",
    title: "Dividend watchlist",
    description:
      "Symbols with a stored cash-dividend corporate action, dividend ledger entry or stored dividend metric; not a yield forecast.",
    symbols: uniqueSortedSymbols(input.dividendSymbols, summaryBySymbol),
  });
  lists.push({
    id: "bonus",
    title: "Bonus share watchlist",
    description:
      "Symbols with a stored bonus-share corporate action or bonus ledger entry; check official notices for dates.",
    symbols: uniqueSortedSymbols(input.bonusSymbols, summaryBySymbol),
  });

  lists.push({
    id: "high-risk",
    title: "High-risk watchlist",
    description:
      "Symbols whose computed risk score is at or above 65/100 from available stored inputs; missing risk categories stay Unknown and are not treated as Low.",
    symbols: uniqueSortedSymbols(highRiskSymbols, summaryBySymbol, false)
      .sort((a, b) => {
        const riskA = summaryBySymbol.get(a)?.riskScore ?? -1;
        const riskB = summaryBySymbol.get(b)?.riskScore ?? -1;
        return riskB - riskA || a.localeCompare(b);
      }),
  });

  lists.push({
    id: "recovery",
    title: "Recovery watchlist",
    description:
      "Symbols below the 200-session average but above the 20-session average with a positive 1-month return or rising RSI — a rule-based recovery watch, not a forecast.",
    symbols: uniqueSortedSymbols(recoverySymbols, summaryBySymbol, false).sort(
      (a, b) => {
        const retA = facts.get(a)?.return1M ?? -Infinity;
        const retB = facts.get(b)?.return1M ?? -Infinity;
        return retB - retA || a.localeCompare(b);
      },
    ),
  });

  const bySector = new Map<string, IntelligenceStockSummary[]>();
  for (const summary of input.summaries) {
    const sector = summary.sector || "Other";
    const list = bySector.get(sector) ?? [];
    list.push(summary);
    bySector.set(sector, list);
  }
  const usedIds = new Set(lists.map((list) => list.id));
  for (const [sector, sectorSummaries] of [...bySector.entries()].sort((a, b) =>
    a[0].localeCompare(b[0]),
  )) {
    let id = `sector-${slugify(sector)}`;
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `sector-${slugify(sector)}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    lists.push({
      id,
      title: `${sector} sector watchlist`,
      description: `Stocks classified in the stored ${sector} sector, sorted by Trade Quality Score.`,
      symbols: uniqueSortedSymbols(
        sectorSummaries.map((summary) => summary.symbol),
        summaryBySymbol,
      ),
    });
  }

  return lists;
}

// ---------------------------------------------------------------------------
// Market breadth, psychology, sector rotation and early warnings
// ---------------------------------------------------------------------------

export interface BreadthResult {
  advancing: number;
  declining: number;
  unchanged: number;
  ratio: number | null;
  avgChangePercent: number | null;
}

export function computeBreadth(changes: readonly (number | null)[]): BreadthResult {
  let advancing = 0;
  let declining = 0;
  let unchanged = 0;
  const values: number[] = [];
  for (const change of changes) {
    if (!isNum(change)) continue;
    values.push(change);
    if (change > 0) advancing += 1;
    else if (change < 0) declining += 1;
    else unchanged += 1;
  }
  const avgChangePercent =
    values.length > 0
      ? roundNumber(values.reduce((sum, value) => sum + value, 0) / values.length)
      : null;
  return {
    advancing,
    declining,
    unchanged,
    ratio: declining > 0 ? roundNumber(advancing / declining) : null,
    avgChangePercent,
  };
}

export interface MarketPsychologyInput {
  advancing: number;
  declining: number;
  unchanged: number;
  avgChangePercent: number | null;
  rsis: readonly (number | null)[];
  volatility3M: readonly (number | null)[];
}

export interface MarketPsychologyResult {
  state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown";
  score: number | null;
  label: string;
}

export function marketPsychology(
  input: MarketPsychologyInput,
): MarketPsychologyResult {
  const parts: Array<{ score: number; weight: number; note: string }> = [];
  const total = input.advancing + input.declining;
  if (total > 0) {
    const breadthScore = (input.advancing / total) * 100;
    parts.push({
      score: breadthScore,
      weight: 0.35,
      note: `${input.advancing} up / ${input.declining} down`,
    });
  }
  const rsiValues = input.rsis.filter(isNum);
  if (rsiValues.length > 0) {
    const avgRsi =
      rsiValues.reduce((sum, value) => sum + value, 0) / rsiValues.length;
    parts.push({
      score: clampNumber(avgRsi, 0, 100),
      weight: 0.3,
      note: `avg RSI ${roundNumber(avgRsi, 1)}`,
    });
  }
  if (isNum(input.avgChangePercent)) {
    parts.push({
      score: clampNumber(50 + input.avgChangePercent * 12, 0, 100),
      weight: 0.2,
      note: `avg change ${roundNumber(input.avgChangePercent)}%`,
    });
  }
  const volValues = input.volatility3M.filter(isNum);
  if (volValues.length > 0) {
    const avgVol =
      volValues.reduce((sum, value) => sum + value, 0) / volValues.length;
    parts.push({
      score: clampNumber(100 - avgVol * 1.6, 0, 100),
      weight: 0.15,
      note: `avg 3M volatility ${roundNumber(avgVol, 1)}%`,
    });
  }
  if (parts.length === 0) {
    return {
      state: "Unknown",
      score: null,
      label: "Insufficient stored market inputs for a psychology read.",
    };
  }
  const weightSum = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / weightSum,
  );
  const state: MarketPsychologyResult["state"] =
    score <= 20
      ? "Panic"
      : score <= 40
        ? "Fear"
        : score < 60
          ? "Neutral"
          : score < 80
            ? "Greed"
            : "Euphoria";
  return {
    state,
    score,
    label: `${state} (${score}/100) derived from stored ${parts
      .map((part) => part.note)
      .join(", ")}; rule-based proxy, not live sentiment.`,
  };
}

export interface SectorStatInput {
  name: string;
  count: number;
  avgChange: number | null;
  avgScore?: number | null;
  strength?: number | null;
}

export function buildSectorRotation(
  sectors: readonly SectorStatInput[],
  marketAvgChange: number | null,
): IntelligenceSectorRotationItem[] {
  return sectors
    .map((sector): IntelligenceSectorRotationItem => {
      const strength =
        isNum(sector.strength)
          ? Math.round(clampNumber(sector.strength, 0, 100))
          : Math.round(
              clampNumber(
                50 +
                  (sector.avgChange ?? 0) * 8 +
                  ((sector.avgScore ?? 50) - 50) * 0.4,
                0,
                100,
              ),
            );
      let quadrant: IntelligenceSectorRotationItem["quadrant"] = "unknown";
      if (isNum(sector.avgChange) && isNum(marketAvgChange)) {
        const relative = sector.avgChange - marketAvgChange;
        if (relative > 0) quadrant = strength >= 55 ? "leading" : "improving";
        else quadrant = strength >= 55 ? "weakening" : "lagging";
      }
      return {
        name: sector.name,
        count: sector.count,
        avgChange: roundNumber(sector.avgChange),
        strength,
        quadrant,
      };
    })
    .sort(
      (a, b) =>
        (b.avgChange ?? -Infinity) - (a.avgChange ?? -Infinity) ||
        b.strength - a.strength ||
        a.name.localeCompare(b.name),
    );
}

export interface EarlyWarningInput {
  advancing: number;
  declining: number;
  unchanged: number;
  advancesDeclinesRatio: number | null;
  indexClose: number | null;
  indexSma20: number | null;
  indexSma50: number | null;
  indexChangePercent: number | null;
  avgVolatility3M: number | null;
  avgAtrPercent: number | null;
  riskySymbols: string[];
  scanned: number;
  topDecliners: string[];
  highVolSymbols?: string[];
}

export function buildEarlyWarnings(
  input: EarlyWarningInput,
): IntelligenceEarlyWarning[] {
  const warnings: IntelligenceEarlyWarning[] = [];
  const total = input.advancing + input.declining;
  if (total >= 5 && input.advancesDeclinesRatio !== null) {
    const advanceShare = input.advancing / total;
    if (advanceShare <= 0.4) {
      warnings.push({
        level: advanceShare <= 0.25 ? "risk" : "warn",
        title: "Breadth collapse",
        detail: `${input.advancing} advancing vs ${input.declining} declining (A/D ratio ${roundNumber(input.advancesDeclinesRatio)}; advance share ${roundNumber(advanceShare * 100, 1)}%).`,
        symbols: [...new Set(input.topDecliners)].slice(0, 5),
      });
    }
  }
  if (
    isNum(input.indexClose) &&
    isNum(input.indexSma20) &&
    input.indexClose < input.indexSma20
  ) {
    warnings.push({
      level: "warn",
      title: "NEPSE below 20-session average",
      detail: `Index close ${roundNumber(input.indexClose)} is below its 20-session average ${roundNumber(input.indexSma20)}.`,
      symbols: ["NEPSE"],
    });
  }
  if (
    isNum(input.indexClose) &&
    isNum(input.indexSma50) &&
    input.indexClose < input.indexSma50
  ) {
    warnings.push({
      level: "risk",
      title: "NEPSE below 50-session average",
      detail: `Index close ${roundNumber(input.indexClose)} is below its 50-session average ${roundNumber(input.indexSma50)}.`,
      symbols: ["NEPSE"],
    });
  }
  if (isNum(input.indexChangePercent) && input.indexChangePercent <= -1.5) {
    warnings.push({
      level: input.indexChangePercent <= -2.5 ? "risk" : "warn",
      title: "NEPSE sharp decline",
      detail: `Stored index session change ${roundNumber(input.indexChangePercent)}%.`,
      symbols: ["NEPSE"],
    });
  }
  const volHigh =
    (isNum(input.avgVolatility3M) && input.avgVolatility3M >= 35) ||
    (isNum(input.avgAtrPercent) && input.avgAtrPercent >= 3.5);
  if (volHigh) {
    const severe =
      (isNum(input.avgVolatility3M) && input.avgVolatility3M >= 50) ||
      (isNum(input.avgAtrPercent) && input.avgAtrPercent >= 5);
    warnings.push({
      level: severe ? "risk" : "warn",
      title: "Volatility spike",
      detail: `Average stored inputs: 3M volatility ${isNum(input.avgVolatility3M) ? `${roundNumber(input.avgVolatility3M, 1)}%` : "unavailable"}, ATR ${isNum(input.avgAtrPercent) ? `${roundNumber(input.avgAtrPercent, 2)}%` : "unavailable"}.`,
      symbols: [...new Set(input.highVolSymbols ?? [])].slice(0, 5),
    });
  }
  const risky = [...new Set(input.riskySymbols.map((symbol) => symbol.toUpperCase()))];
  if (
    risky.length >= 2 &&
    input.scanned > 0 &&
    risky.length / input.scanned >= 0.15
  ) {
    warnings.push({
      level: risky.length / input.scanned >= 0.3 ? "risk" : "warn",
      title: "High-risk cluster",
      detail: `${risky.length} of ${input.scanned} scanned symbols carry a risk score of 70/100 or higher.`,
      symbols: risky.slice(0, 5),
    });
  }
  return warnings;
}

export interface MarketSignalInput {
  index: { symbol: "NEPSE"; value: number | null; changePercent: number | null };
  breadth: BreadthResult;
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  smartMoney: "Active" | "Mixed" | "Quiet" | "Unknown";
  psychology: MarketPsychologyResult;
  priceVolume: IntelligencePriceVolume | null;
  sectorRotation: readonly IntelligenceSectorRotationItem[];
}

export function buildMarketSignals(
  input: MarketSignalInput,
): IntelligenceSignalItem[] {
  const signals: IntelligenceSignalItem[] = [];
  if (isNum(input.index.value)) {
    const change = input.index.changePercent;
    const tone: IntelligenceSignalItem["tone"] =
      isNum(change) && change > 0
        ? "good"
        : isNum(change) && change < 0
          ? "bad"
          : "info";
    signals.push({
      tone,
      label: "NEPSE index",
      value: `${roundNumber(input.index.value)}${isNum(change) ? ` (${change >= 0 ? "+" : ""}${roundNumber(change)}%)` : ""}`,
      detail: "Latest stored NEPSE index close.",
    });
  }
  const breadthTotal = input.breadth.advancing + input.breadth.declining;
  if (breadthTotal > 0) {
    const advanceShare = input.breadth.advancing / breadthTotal;
    signals.push({
      tone:
        advanceShare >= 0.55 ? "good" : advanceShare <= 0.4 ? "bad" : "warn",
      label: "Market breadth",
      value: `${input.breadth.advancing} up / ${input.breadth.declining} down / ${input.breadth.unchanged} flat`,
      detail: `A/D ratio ${input.breadth.ratio ?? "undefined"} across screened stored EOD rows.`,
    });
  }
  if (input.buyPressure !== null && input.sellPressure !== null) {
    signals.push({
      tone:
        (input.orderImbalance ?? 0) > 10
          ? "good"
          : (input.orderImbalance ?? 0) < -10
            ? "bad"
            : "info",
      label: "EOD pressure proxy",
      value: `Buy ${roundNumber(input.buyPressure)} / Sell ${roundNumber(input.sellPressure)} (imbalance ${roundNumber(input.orderImbalance)})`,
      detail: `${PRESSURE_PROXY_FORMULA} Derived EOD proxy, not live order flow.`,
    });
  }
  if (input.psychology.state !== "Unknown") {
    signals.push({
      tone:
        input.psychology.state === "Fear" || input.psychology.state === "Panic"
          ? "bad"
          : input.psychology.state === "Greed" ||
              input.psychology.state === "Euphoria"
            ? "warn"
            : "info",
      label: "Market psychology",
      value: `${input.psychology.state}${isNum(input.psychology.score) ? ` (${input.psychology.score}/100)` : ""}`,
      detail: input.psychology.label,
    });
  }
  if (input.priceVolume) {
    signals.push({
      tone:
        input.priceVolume.scenario === "up-up"
          ? "good"
          : input.priceVolume.scenario === "down-down" ||
              input.priceVolume.scenario === "up-down"
            ? "warn"
            : input.priceVolume.scenario === "down-up"
              ? "bad"
              : "info",
      label: "5-session price-volume",
      value: input.priceVolume.label,
      detail: input.priceVolume.conclusion,
    });
  }
  if (input.sectorRotation.length > 0) {
    const leading = input.sectorRotation.filter(
      (sector) => sector.quadrant === "leading",
    );
    const lagging = input.sectorRotation.filter(
      (sector) => sector.quadrant === "lagging",
    );
    const top = input.sectorRotation[0]!;
    signals.push({
      tone: leading.length > lagging.length ? "good" : lagging.length > 0 ? "warn" : "info",
      label: "Sector rotation",
      value: `${leading.length} leading / ${lagging.length} lagging`,
      detail: `2×2 rule on stored sector average change vs market average and sector strength. Strongest stored sector: ${top.name} (${top.avgChange === null ? "change unavailable" : `${roundNumber(top.avgChange)}%`}, ${top.quadrant}).`,
    });
  }
  if (input.smartMoney !== "Unknown") {
    signals.push({
      tone:
        input.smartMoney === "Active"
          ? "good"
          : input.smartMoney === "Mixed"
            ? "warn"
            : "info",
      label: "Smart-money footprint",
      value: input.smartMoney,
      detail:
        "Derived from Stocks Pro smart-money, accumulation and distribution pills across the scanned universe.",
    });
  }
  return signals;
}

// ---------------------------------------------------------------------------
// Learning (real stored setup-history samples only)
// ---------------------------------------------------------------------------

export interface LearningSampleInput {
  id: string;
  label: string;
  sample: number;
  wins: number;
  returnSum: number;
  symbols: number;
}

export const LEARNING_MIN_SAMPLE = 8;

export function buildLearning(samples: readonly LearningSampleInput[]): {
  strategies: IntelligenceLearningStrategy[];
  notes: string[];
} {
  const strategies = samples.map((sample): IntelligenceLearningStrategy => {
    const count = Math.max(0, Math.trunc(sample.sample));
    if (count < LEARNING_MIN_SAMPLE) {
      return {
        id: sample.id,
        label: sample.label,
        sample: count,
        winRate: null,
        avgReturn: null,
        note: `insufficient sample (${count} signal${count === 1 ? "" : "s"} across ${Math.max(0, sample.symbols)} symbol${sample.symbols === 1 ? "" : "s"}; minimum ${LEARNING_MIN_SAMPLE})`,
      };
    }
    const wins = clampNumber(sample.wins, 0, count);
    return {
      id: sample.id,
      label: sample.label,
      sample: count,
      winRate: roundNumber((wins / count) * 100, 1),
      avgReturn: roundNumber(sample.returnSum / count, 2),
      note: `5-session forward directional return across ${sample.symbols} stored symbol${sample.symbols === 1 ? "" : "s"}; gross of fees and slippage; overlapping signals are not independent.`,
    };
  });
  return {
    strategies,
    notes: [
      "Only stored EOD candle history is used; no win rate is reported when the sample is below 8.",
      "Forward returns are gross of fees and slippage; overlapping signals are not independent.",
      "Rule-based setup detectors, not a forecast or advice.",
    ],
  };
}

// ---------------------------------------------------------------------------
// Floorsheet large-trade classification
// ---------------------------------------------------------------------------

export interface FloorsheetTradeLike {
  symbol?: string | null;
  amount?: number | null;
  quantity?: number | null;
  rate?: number | null;
}

export interface LargeTradeClassification {
  status: "High" | "Normal" | "Unknown";
  threshold: number | null;
  tradeCount: number;
  largeCount: number;
  largeValue: number;
  totalAmount: number;
}

export function classifyLargeTrade(
  trades: readonly FloorsheetTradeLike[],
): LargeTradeClassification {
  if (trades.length === 0) {
    return {
      status: "Unknown",
      threshold: null,
      tradeCount: 0,
      largeCount: 0,
      largeValue: 0,
      totalAmount: 0,
    };
  }
  const amounts = trades
    .map((trade) => {
      if (isNum(trade.amount)) return Math.max(0, trade.amount);
      if (isNum(trade.quantity) && isNum(trade.rate)) {
        return Math.max(0, trade.quantity * trade.rate);
      }
      return 0;
    });
  const totalAmount = amounts.reduce((sum, value) => sum + value, 0);
  const threshold = Math.max(50_000, Math.round(totalAmount * 0.02));
  let largeCount = 0;
  let largeValue = 0;
  for (const amount of amounts) {
    if (amount >= threshold) {
      largeCount += 1;
      largeValue += amount;
    }
  }
  return {
    status: largeCount > 0 ? "High" : "Normal",
    threshold,
    tradeCount: trades.length,
    largeCount,
    largeValue: roundNumber(largeValue) ?? largeValue,
    totalAmount: roundNumber(totalAmount) ?? totalAmount,
  };
}

// ---------------------------------------------------------------------------
// Alert builders (conditions true now, at most one stable id each)
// ---------------------------------------------------------------------------

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

export function buildSetupAlerts(
  rows: readonly {
    symbol: string;
    setup: IntelligenceSetupFact;
    date: string | null;
  }[],
): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  for (const row of rows) {
    const setup = row.setup;
    const symbol = row.symbol.toUpperCase();
    const targets = setup.targets
      .slice(0, 3)
      .map((target) => roundNumber(target))
      .join(", ");
    const details = [
      `Entry NPR ${roundNumber(setup.entry) ?? "—"}`,
      `stop NPR ${roundNumber(setup.stop) ?? "—"}`,
      targets ? `target(s) NPR ${targets}` : null,
      setup.riskReward !== null ? `R:R ${roundNumber(setup.riskReward)}` : null,
      `status ${setup.status}`,
      "rule-based setup, not advice",
    ].filter((part): part is string => part !== null);
    alerts.push({
      id: `setup-${symbol}-${slug(setup.label)}-${row.date ?? "session"}`,
      category: setup.side === "neutral" ? "signal" : "trade",
      type:
        setup.side === "buy"
          ? "trade-buy"
          : setup.side === "sell"
            ? "trade-sell"
            : "setup",
      symbol,
      title: `${symbol}: ${setup.label} (${setup.status})`,
      detail: details.join(" · "),
      date: row.date,
      tone: setup.side === "sell" ? "warn" : setup.side === "buy" ? "good" : "info",
    });
  }
  return alerts;
}

export interface TradeAlertPlan {
  symbol: string;
  planId: string;
  name: string;
  side: "buy" | "sell";
  entry: number;
  stop: number;
  targets: number[];
  state: "waiting" | "open" | "target-hit" | "stopped";
  exitDate: string | null;
  exitPrice: number | null;
  hitTargetIndex: number | null;
  profitPercent: number | null;
}

export function buildTradeResultAlerts(
  plans: readonly TradeAlertPlan[],
): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  for (const plan of plans) {
    if (plan.state !== "target-hit" && plan.state !== "stopped") continue;
    const symbol = plan.symbol.toUpperCase();
    if (plan.state === "target-hit") {
      const targetLabel =
        plan.hitTargetIndex === null
          ? "target"
          : `T${plan.hitTargetIndex + 1}`;
      const level = plan.targets[plan.hitTargetIndex ?? 0];
      const hitIndex = plan.hitTargetIndex ?? 0;
      alerts.push({
        id: `trade-${symbol}-${slug(plan.planId)}-target-hit`,
        category: "trade",
        type:
          hitIndex <= 0
            ? "trade-tp1-hit"
            : hitIndex === 1
              ? "trade-tp2-hit"
              : "trade-tp3-hit",
        symbol,
        title: `${symbol}: ${targetLabel} reached after ${plan.name} trigger`,
        detail: `Stored bars reached ${targetLabel} at NPR ${roundNumber(plan.exitPrice ?? level ?? null) ?? "—"} from entry NPR ${roundNumber(plan.entry)} (${plan.side} plan); result profit ${plan.profitPercent === null ? "unavailable" : `${roundNumber(plan.profitPercent)}%`}. Derived from setup geometry, not advice.`,
        date: plan.exitDate,
        tone: "good",
      });
    } else {
      alerts.push({
        id: `trade-${symbol}-${slug(plan.planId)}-stopped`,
        category: "trade",
        type: "trade-stop-hit",
        symbol,
        title: `${symbol}: stop hit after ${plan.name} trigger`,
        detail: `Stored bars reached the stop at NPR ${roundNumber(plan.exitPrice ?? plan.stop) ?? roundNumber(plan.stop)} from entry NPR ${roundNumber(plan.entry)} (${plan.side} plan); setup invalidated. Derived from setup geometry, not advice.`,
        date: plan.exitDate,
        tone: "bad",
      });
    }
  }
  return alerts;
}

export interface CorporateActionAlertFact {
  symbol: string;
  type: string;
  ratio?: string | null;
  value?: number | null;
  currency?: string | null;
  exDate?: string | null;
  recordDate?: string | null;
  announcedAt?: string | null;
  notes?: string | null;
}

export interface CorporateLedgerAlertFact {
  symbol: string;
  kind: string;
  exDate?: string | null;
  amount?: number | null;
  shares?: number | null;
  notes?: string | null;
  createdAt?: string | null;
}

/** Canonical alert slug for a corporate action label. */
function corporateAlertType(label: string): string {
  const normalized = label.toLowerCase();
  if (normalized.includes("cash dividend")) return "cash-dividend";
  if (normalized.includes("bonus")) return "bonus-share";
  if (normalized.includes("right")) return "right-share";
  if (normalized === "agm") return "agm";
  if (normalized.includes("book closure")) return "book-closure";
  return slug(label);
}

function corporateLabel(type: string): string {
  const normalized = type.toLowerCase();
  if (normalized.includes("cashdividend") || normalized === "dividend") {
    return "Cash dividend";
  }
  if (normalized.includes("bonus")) return "Bonus share";
  if (normalized.includes("right")) return "Right share";
  if (normalized.includes("split")) return "Stock split";
  if (normalized.includes("merger")) return "Merger";
  if (normalized.includes("acquisition")) return "Acquisition";
  if (normalized === "agm") return "AGM";
  if (normalized.includes("book")) return "Book closure";
  return type || "Corporate action";
}

export function buildCorporateAlerts(input: {
  actions: readonly CorporateActionAlertFact[];
  ledger: readonly CorporateLedgerAlertFact[];
  referenceDate: string | null;
}): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  const seen = new Set<string>();
  const reference = input.referenceDate;
  const push = (alert: IntelligenceAlertItem) => {
    if (seen.has(alert.id)) return;
    seen.add(alert.id);
    alerts.push(alert);
  };
  for (const action of input.actions) {
    const symbol = action.symbol.toUpperCase();
    const exDate = action.exDate ?? null;
    if (reference && exDate && exDate < reference) continue;
    const label = corporateLabel(action.type);
    const typeSlug = corporateAlertType(label);
    const parts = [
      action.ratio ? `ratio ${action.ratio}` : null,
      action.value !== undefined && action.value !== null
        ? `value ${roundNumber(action.value)}${action.currency ? ` ${action.currency}` : ""}`
        : null,
      action.recordDate ? `record date ${action.recordDate}` : null,
      action.notes ? action.notes : null,
      exDate ? null : "no ex-date stored",
      "stored corporate-action ledger; confirm official notice",
    ].filter((part): part is string => part !== null);
    push({
      id: `corporate-${symbol}-${typeSlug}-${exDate ?? "nodate"}`,
      category: "corporate",
      type: typeSlug,
      symbol,
      title: `${symbol}: ${label}${exDate ? ` ex-date ${exDate}` : " on file"}`,
      detail: parts.join(" · "),
      date: exDate ?? action.recordDate ?? action.announcedAt ?? null,
      tone: "info",
    });
  }
  for (const entry of input.ledger) {
    const symbol = entry.symbol.toUpperCase();
    const exDate = entry.exDate ?? null;
    if (reference && exDate && exDate < reference) continue;
    if (!exDate && !entry.createdAt) continue;
    const label = corporateLabel(entry.kind);
    const typeSlug = corporateAlertType(label);
    const parts = [
      entry.amount !== null && entry.amount !== undefined
        ? `amount ${roundNumber(entry.amount)}`
        : null,
      entry.shares !== null && entry.shares !== undefined
        ? `shares ${entry.shares}`
        : null,
      entry.notes ?? null,
      exDate ? null : "no ex-date stored",
      "stored corporate ledger; confirm official notice",
    ].filter((part): part is string => part !== null);
    push({
      id: `corporate-${symbol}-ledger-${typeSlug}-${exDate ?? entry.createdAt?.slice(0, 10) ?? "nodate"}`,
      category: "corporate",
      type: `ledger-${typeSlug}`,
      symbol,
      title: `${symbol}: ${label}${exDate ? ` ex-date ${exDate}` : " in ledger"}`,
      detail: parts.join(" · "),
      date: exDate ?? entry.createdAt?.slice(0, 10) ?? null,
      tone: "info",
    });
  }
  return alerts;
}

export function buildFundamentalChangeAlerts(
  changes: readonly IntelligenceFundamentalChange[],
): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  for (const change of changes) {
    const symbol = change.symbol.toUpperCase();
    const detail = change.changes
      .map((item) => {
        const pct =
          item.percentChange === null
            ? ""
            : ` (${item.percentChange >= 0 ? "+" : ""}${roundNumber(item.percentChange)}%)`;
        return `${item.label} ${roundNumber(item.previous)} → ${roundNumber(item.current)}${pct}`;
      })
      .join("; ");
    const positive = change.changes.filter(
      (item) =>
        ["eps", "roe", "roa"].includes(item.key) && item.direction === "up",
    ).length;
    const negative = change.changes.filter(
      (item) =>
        ["eps", "roe", "roa"].includes(item.key) && item.direction === "down",
    ).length;
    const tone: IntelligenceAlertItem["tone"] =
      positive > negative ? "good" : negative > positive ? "bad" : "info";
    alerts.push({
      id: `fundamental-${symbol}-${change.period ?? change.date ?? "latest"}`,
      category: "fundamental",
      type: "fundamental-change",
      symbol,
      title: `${symbol}: fundamentals updated${change.period ? ` (${change.period})` : ""}`,
      detail: `Changed between the last two stored snapshots${change.previousPeriod ? ` (${change.previousPeriod} → ${change.period ?? "latest"})` : ""}: ${detail}. Stored snapshot values only.`,
      date: change.date,
      tone,
    });
  }
  return alerts;
}

export function buildRiskAlerts(
  rows: readonly {
    symbol: string;
    riskScore: number | null;
    riskLevel?: IntelligenceRiskLevel | null;
    categories?: readonly IntelligenceRiskCategory[];
    date: string | null;
  }[],
): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  for (const row of rows) {
    const high =
      (isNum(row.riskScore) && row.riskScore >= 70) ||
      row.riskLevel === "High";
    if (!high) continue;
    const symbol = row.symbol.toUpperCase();
    const drivers = (row.categories ?? [])
      .filter(
        (category) =>
          category.score !== null && category.score >= 60 && category.level !== "Unknown",
      )
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 3)
      .map((category) => `${category.label} (${category.score})`);
    const unknown = (row.categories ?? [])
      .filter((category) => category.level === "Unknown")
      .map((category) => category.key);
    alerts.push({
      id: `risk-${symbol}-${row.date ?? "session"}`,
      category: "risk",
      type: "risk-high",
      symbol,
      title: `${symbol}: high risk score${isNum(row.riskScore) ? ` (${row.riskScore}/100)` : ""}`,
      detail: [
        drivers.length > 0 ? `Main stored-input drivers: ${drivers.join(", ")}.` : null,
        unknown.length > 0 ? `Unknown categories: ${unknown.join(", ")}.` : null,
        "Rule-based risk assessment, not advice.",
      ]
        .filter((part): part is string => part !== null)
        .join(" "),
      date: row.date,
      tone: "bad",
    });
  }
  return alerts;
}

export function buildMarketAlerts(input: {
  latestSession: string | null;
  psychology: MarketPsychologyResult;
  earlyWarnings: readonly IntelligenceEarlyWarning[];
}): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  const date = input.latestSession;
  if (
    input.psychology.state !== "Unknown" &&
    input.psychology.state !== "Neutral"
  ) {
    alerts.push({
      id: `psychology-${input.psychology.state.toLowerCase()}-${date ?? "session"}`,
      category: "psychology",
      type:
        input.psychology.state === "Panic"
          ? "panic-selling"
          : input.psychology.state === "Fear"
            ? "fear"
            : input.psychology.state === "Greed" ||
                input.psychology.state === "Euphoria"
              ? "greed"
              : "sentiment-reversal",
      symbol: null,
      title: `Market psychology: ${input.psychology.state}${isNum(input.psychology.score) ? ` (${input.psychology.score}/100)` : ""}`,
      detail: input.psychology.label,
      date,
      tone:
        input.psychology.state === "Panic"
          ? "bad"
          : input.psychology.state === "Fear"
            ? "warn"
            : "warn",
    });
  }
  for (const warning of input.earlyWarnings) {
    alerts.push({
      id: `warning-${slug(warning.title)}-${date ?? "session"}`,
      category: warning.level === "risk" ? "risk" : "psychology",
      type: "early-warning",
      symbol: null,
      title: warning.title,
      detail: warning.detail,
      date,
      tone:
        warning.level === "risk"
          ? "bad"
          : warning.level === "warn"
            ? "warn"
            : "info",
    });
  }
  return alerts;
}

export interface OrderFlowAlertRow {
  symbol: string;
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  volumeRatio: number | null;
  date: string | null;
}

export function buildOrderFlowAlerts(input: {
  rows: readonly OrderFlowAlertRow[];
  largeTrades?: readonly {
    symbol: string;
    date: string | null;
    status: "High" | "Normal" | "Unknown";
    threshold: number | null;
    largeCount: number;
    tradeCount: number;
  }[];
}): IntelligenceAlertItem[] {
  const alerts: IntelligenceAlertItem[] = [];
  for (const row of input.rows) {
    const imbalance = row.orderImbalance;
    if (!isNum(imbalance)) continue;
    const symbol = row.symbol.toUpperCase();
    if (imbalance >= 40 && (row.volumeRatio ?? 0) >= 1.5) {
      alerts.push({
        id: `order-flow-${symbol}-buy-${row.date ?? "session"}`,
        category: "order-flow",
        type: "buy-pressure-proxy",
        symbol,
        title: `${symbol}: EOD buy-pressure proxy ${roundNumber(imbalance)}`,
        detail: `Derived EOD proxy: buy ${roundNumber(row.buyPressure)} / sell ${roundNumber(row.sellPressure)} with volume ${roundNumber(row.volumeRatio)}× the 20-session average. ${PRESSURE_PROXY_FORMULA} Not live order flow.`,
        date: row.date,
        tone: "good",
      });
    } else if (imbalance <= -40 && (row.volumeRatio ?? 0) >= 1.5) {
      alerts.push({
        id: `order-flow-${symbol}-sell-${row.date ?? "session"}`,
        category: "order-flow",
        type: "sell-pressure-proxy",
        symbol,
        title: `${symbol}: EOD sell-pressure proxy ${roundNumber(imbalance)}`,
        detail: `Derived EOD proxy: buy ${roundNumber(row.buyPressure)} / sell ${roundNumber(row.sellPressure)} with volume ${roundNumber(row.volumeRatio)}× the 20-session average. ${PRESSURE_PROXY_FORMULA} Not live order flow.`,
        date: row.date,
        tone: "warn",
      });
    }
  }
  for (const large of input.largeTrades ?? []) {
    if (large.status !== "High" || large.threshold === null) continue;
    const symbol = large.symbol.toUpperCase();
    alerts.push({
      id: `order-flow-${symbol}-large-trade-${large.date ?? "session"}`,
      category: "order-flow",
      type: "large-trade",
      symbol,
      title: `${symbol}: large trade in stored floorsheet`,
      detail: `${large.largeCount} of ${large.tradeCount} stored trade(s) at or above NPR ${Math.round(large.threshold).toLocaleString("en-US")} (threshold 2% of session turnover, minimum NPR 50,000) on the latest stored floorsheet session for this symbol. Stored EOD floorsheet only.`,
      date: large.date,
      tone: "warn",
    });
  }
  return alerts;
}

export function mergeAlerts(
  alerts: readonly IntelligenceAlertItem[],
  max = 60,
): IntelligenceAlertItem[] {
  const byId = new Map<string, IntelligenceAlertItem>();
  for (const alert of alerts) {
    if (!byId.has(alert.id)) byId.set(alert.id, alert);
  }
  return [...byId.values()]
    .sort((a, b) => {
      if (a.date !== b.date) {
        if (a.date === null) return 1;
        if (b.date === null) return -1;
        return a.date < b.date ? 1 : -1;
      }
      return a.id.localeCompare(b.id);
    })
    .slice(0, max);
}

// ---------------------------------------------------------------------------
// Smart-money pill fallback (when a symbol has no Stocks Pro card)
// ---------------------------------------------------------------------------

export interface SmartMoneyFallbackInput {
  readLevel?: IntelligenceSmartMoney | null;
  readBias?: "buy" | "sell" | "neutral" | null;
  wyckoffPhase?: string | null;
  volumeRatio?: number | null;
  volumeBreakout?: boolean;
  aboveSma20?: boolean | null;
  rsi14?: number | null;
  macdState?: "bullish" | "bearish" | null;
}

export function smartMoneyPillsFallback(input: SmartMoneyFallbackInput): {
  smartMoney: IntelligenceSmartMoney;
  accumulation: IntelligenceAccumulation;
  distribution: IntelligenceDistribution;
  breakout: IntelligenceBreakout;
  pillsAvailable: boolean;
} {
  const phase = (input.wyckoffPhase ?? "").toLowerCase();
  if (!input.readLevel && !phase) {
    return {
      smartMoney: "None",
      accumulation: "Weak",
      distribution: "None",
      breakout: "Low",
      pillsAvailable: false,
    };
  }
  const smartMoney = input.readLevel ?? "None";

  let accumulationPoints = 0;
  if (phase.includes("accumul")) accumulationPoints += 2;
  if (phase.includes("markup")) accumulationPoints += 1;
  if (input.readBias === "buy") accumulationPoints += 2;
  if ((input.volumeRatio ?? 0) >= 1.3) accumulationPoints += 1;
  if (input.aboveSma20 === true) accumulationPoints += 1;
  if (input.macdState === "bullish") accumulationPoints += 1;
  const accumulation: IntelligenceAccumulation =
    accumulationPoints >= 5
      ? "Strong"
      : accumulationPoints >= 3
        ? "Moderate"
        : "Weak";

  let distributionPoints = 0;
  if (phase.includes("distribut") || phase.includes("markdown")) {
    distributionPoints += 3;
  }
  if (input.readBias === "sell") distributionPoints += 2;
  if (
    (input.volumeRatio ?? 0) >= 1.3 &&
    input.aboveSma20 === false
  ) {
    distributionPoints += 1;
  }
  if (input.macdState === "bearish") distributionPoints += 1;
  if ((input.rsi14 ?? 0) > 70) distributionPoints += 1;
  const distribution: IntelligenceDistribution =
    distributionPoints >= 5
      ? "High"
      : distributionPoints >= 3
        ? "Medium"
        : distributionPoints >= 1
          ? "Low"
          : "None";

  let breakout: IntelligenceBreakout = "Low";
  if (input.volumeBreakout) {
    breakout = input.aboveSma20 === true ? "High" : "Medium";
  } else if (
    input.aboveSma20 === true &&
    ((input.rsi14 ?? 0) >= 55 || (input.volumeRatio ?? 0) >= 1.5)
  ) {
    breakout = "Medium";
  }

  return {
    smartMoney,
    accumulation,
    distribution,
    breakout,
    pillsAvailable: true,
  };
}

// ---------------------------------------------------------------------------
// Stock detail conclusion / invalidation helpers
// ---------------------------------------------------------------------------

export function buildStockInvalidation(
  facts: IntelligenceStockFacts,
): string | null {
  const setup = facts.setup;
  if (!setup || setup.stop === null || setup.side === "neutral") return null;
  const stop = roundNumber(setup.stop);
  return setup.side === "buy"
    ? `Buy setup invalidated on a close below NPR ${stop} (setup stop).`
    : `Sell setup invalidated on a close above NPR ${stop} (setup stop).`;
}

export function buildStockConclusion(input: {
  facts: IntelligenceStockFacts;
  summary: IntelligenceStockSummary;
  pressure: PressureProxyResult;
  largeTrade: LargeTradeClassification;
  largeTradeDate: string | null;
  fundamentals: FundamentalAnalysis | null;
  risk: RiskAssessment | null;
  priceVolume: IntelligencePriceVolume | null;
  sectorCompare: IntelligenceStockDetail["sectorCompare"];
}): string[] {
  const { facts, summary, pressure, largeTrade, fundamentals, risk } = input;
  const bullets: string[] = [];
  bullets.push(
    `${summary.symbol}: ${summary.verdict} (side ${summary.side}, status ${summary.status}) with Trade Quality Score ${summary.score}/100 from rule-based stored EOD data; not advice.`,
  );
  if (facts.setup) {
    const targets = facts.setup.targets
      .slice(0, 3)
      .map((target) => roundNumber(target))
      .join(", ");
    bullets.push(
      `Detected setup: ${facts.setup.label} (${facts.setup.status}, ${facts.setup.side}). Entry NPR ${roundNumber(facts.setup.entry) ?? "—"}, stop NPR ${roundNumber(facts.setup.stop) ?? "—"}${targets ? `, targets NPR ${targets}` : ""}${facts.setup.riskReward !== null ? `, risk/reward ${roundNumber(facts.setup.riskReward)}:1` : ""}.`,
    );
  } else {
    bullets.push(
      "No current setup is detected from stored candles; setup entry/stop/targets are null.",
    );
  }
  if (pressure.buyPressure !== null && pressure.sellPressure !== null) {
    const volumePart = facts.volumeRatio !== null ? `${roundNumber(facts.volumeRatio)}× the 20-session average` : "volume average unavailable";
    bullets.push(
      `EOD pressure proxy: buy ${pressure.buyPressure} / sell ${pressure.sellPressure}, imbalance ${pressure.orderImbalance}; close location ${pressure.closeLocation}, volume ${volumePart}, day change ${facts.changePercent === null ? "unavailable" : `${facts.changePercent >= 0 ? "+" : ""}${roundNumber(facts.changePercent)}%`}. ${PRESSURE_PROXY_FORMULA} This is a derived EOD proxy, not live order flow.`,
    );
  } else {
    bullets.push(
      "EOD pressure proxy is unavailable because the stored candle range/close is missing.",
    );
  }
  if (largeTrade.status === "Unknown") {
    bullets.push(
      "No stored floorsheet rows exist for this symbol; large-trade classification is Unknown.",
    );
  } else {
    bullets.push(
      `Latest stored floorsheet for this symbol${input.largeTradeDate ? ` (${input.largeTradeDate})` : ""}: ${largeTrade.tradeCount} trade(s), ${largeTrade.largeCount} at or above NPR ${Math.round(largeTrade.threshold ?? 0).toLocaleString("en-US")} (threshold 2% of session turnover, minimum NPR 50,000) → large trade ${largeTrade.status}.`,
    );
  }
  if (fundamentals && fundamentals.hasSnapshot) {
    bullets.push(
      `Stored fundamentals${fundamentals.latestPeriod ? ` (${fundamentals.latestPeriod})` : ""}: score ${fundamentals.score ?? "Unknown"}/100 (${fundamentals.rating}); P/E ${fundamentals.pe ?? "—"}, P/B ${fundamentals.pb ?? "—"}, ROE ${fundamentals.roe ?? "—"}%, ROA ${fundamentals.roa ?? "—"}%, EPS ${fundamentals.eps ?? "—"}. Valuation ${fundamentals.valuation.label}: ${fundamentals.valuation.note}`,
    );
  } else {
    bullets.push(
      "No stored fundamentals snapshot; fundamental score, ratios and valuation are Unknown.",
    );
  }
  if (risk) {
    const unknown = risk.categories
      .filter((category) => category.level === "Unknown")
      .map((category) => category.key);
    bullets.push(
      `Risk ${risk.level}${risk.score === null ? " (score Unknown)" : ` (${risk.score}/100, higher = riskier)`}. Computed from available stored inputs only${unknown.length > 0 ? `; Unknown categories: ${unknown.join(", ")}` : ""}; missing inputs are not treated as Low.`,
    );
  }
  if (input.priceVolume) {
    bullets.push(
      `5-session price-volume: ${input.priceVolume.label}. ${input.priceVolume.conclusion}`,
    );
  }
  if (input.sectorCompare.sectorCount > 0) {
    bullets.push(
      `Sector ${input.sectorCompare.sector}: stock change ${input.sectorCompare.stockChange === null ? "unavailable" : `${roundNumber(input.sectorCompare.stockChange)}%`}, sector average ${input.sectorCompare.sectorAvgChange === null ? "unavailable" : `${roundNumber(input.sectorCompare.sectorAvgChange)}%`}${input.sectorCompare.rankInSector !== null ? `, rank ${input.sectorCompare.rankInSector} of ${input.sectorCompare.sectorCount}` : ""}.`,
    );
  }
  return bullets;
}
