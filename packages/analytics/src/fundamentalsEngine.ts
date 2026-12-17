/**
 * Fundamental Master Engine — pure, rule-based analytics over stored
 * free-source EOD data only.
 *
 * Honesty rules baked into this module:
 * - Reads only stored fundamentals/ratio snapshots, stored quarterly
 *   statements (bs./pl./km. raw keys mapped only where observed), stored
 *   corporate actions, company master fields and a supplied stored price.
 * - Missing inputs stay null / "Unknown" / "unavailable" with a reason; they
 *   are never turned into zero, low risk, low growth or a fabricated rating.
 * - Quarterly (Q1) statements are kept on their own period and never folded
 *   into FY082-083 / FY083-084 ratio pairs or FY growth.
 * - Cash-flow, management/governance, forward estimates, official NRB/SEBON
 *   notices, economic calendar and trained news sentiment are unavailable.
 * - MOAT and growth outlook are clearly labelled derived proxies, never
 *   qualitative or forward-looking claims.
 * - No forward-looking or certainty wording; labels say rule-based / derived.
 */

// ---------------------------------------------------------------------------
// Contract types
// ---------------------------------------------------------------------------

export type FundamentalRating =
  | "Excellent"
  | "Very Strong"
  | "Strong"
  | "Average"
  | "Weak"
  | "Very Weak"
  | "Unrated";

export type ValuationLabel =
  | "Undervalued"
  | "Fair"
  | "Overvalued"
  | "Unknown";

export type CoverageStatus = "computed" | "partial" | "unavailable";

export type FundamentalScoreKey =
  | "profitability"
  | "growth"
  | "balance-sheet"
  | "valuation"
  | "dividend-bonus"
  | "financial-health";

export interface FundamentalScoreComponent {
  key: FundamentalScoreKey;
  label: string;
  score: number | null; // 0-100
  weight: number;
  note: string;
}

export type FundamentalModuleId =
  | "statement-analyzer"
  | "profitability"
  | "growth"
  | "balance-sheet"
  | "cash-flow"
  | "dividend-bonus"
  | "valuation"
  | "sector-wise"
  | "management-governance"
  | "moat"
  | "red-flags"
  | "peer-comparison"
  | "ranking-scoring"
  | "growth-outlook"
  | "stock-finder";

export interface FundamentalModuleInfo {
  id: FundamentalModuleId;
  title: string;
  status: CoverageStatus;
  coverage: number; // 0-1 fraction of inputs present
  note: string; // one-line honest basis/limit
}

export type FundamentalFinderId =
  | "fundamentally-strong"
  | "high-growth"
  | "consistent-profit"
  | "high-eps"
  | "high-roe"
  | "undervalued"
  | "dividend-potential"
  | "bonus-capacity"
  | "low-debt"
  | "strong-cash-flow"
  | "strong-management"
  | "financially-distressed"
  | "overvalued"
  | "turnaround"
  | "sector-leaders";

export type FundamentalRankingId =
  | "best-fundamental"
  | "best-growth"
  | "best-value"
  | "best-dividend"
  | "best-bonus-potential"
  | "best-cash-flow"
  | "best-financial-health"
  | "best-sector-leaders"
  | "turnaround"
  | "financial-warning";

export type FundamentalFlagTone = "good" | "warn" | "bad" | "info";
export type FundamentalRedFlagTone = "warn" | "bad";

export interface FundamentalFlag {
  id: string;
  label: string;
  tone: FundamentalFlagTone;
}

export interface FundamentalRedFlag {
  id: string;
  label: string;
  tone: FundamentalRedFlagTone;
  detail: string;
}

export interface FundamentalValuation {
  label: ValuationLabel;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  eps: number | null;
  sectorPe: number | null;
  sectorPb: number | null;
  fairValueLow: number | null;
  fairValueHigh: number | null;
  note: string;
}

export interface FundamentalGrowth {
  available: boolean;
  epsGrowthPct: number | null;
  netProfitGrowthPct: number | null;
  basis: string;
}

export interface FundamentalDividend {
  percent: number | null;
  yieldPct: number | null;
}

export type BonusCapacity = "High" | "Medium" | "Low" | "None" | "Unknown";

export interface FundamentalBonus {
  percent: number | null;
  capacity: BonusCapacity;
  basis: string;
}

export interface FundamentalCompanyScores {
  profitability: number | null;
  growth: number | null;
  balanceSheet: number | null;
  valuation: number | null;
  dividendBonus: number | null;
  financialHealth: number | null;
}

export interface FundamentalCompany {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  marketCap: number | null;
  fundamentalScore: number | null;
  rating: FundamentalRating;
  coverage: number;
  scores: FundamentalCompanyScores;
  valuation: FundamentalValuation;
  growth: FundamentalGrowth;
  dividend: FundamentalDividend;
  bonus: FundamentalBonus;
  flags: FundamentalFlag[];
}

export interface FundamentalRatingBand {
  min: number;
  max: number;
  label: FundamentalRating;
}

export interface FundamentalUnavailable {
  feature: string;
  reason: string;
}

export interface FundamentalBasis {
  ratios: string;
  statements: string;
  history: string;
  corporateActions: string;
  unavailable: FundamentalUnavailable[];
}

export interface FundamentalUniverseSummary {
  activeEquities: number;
  ratioCoverage: number;
  statementCoverage: number;
  fyPairCoverage: number;
  excluded: number;
}

export interface FundamentalFinderList {
  id: FundamentalFinderId;
  title: string;
  description: string;
  status: CoverageStatus;
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalRanking {
  id: FundamentalRankingId;
  title: string;
  description: string;
  status: CoverageStatus;
  reason: string | null;
  symbols: string[];
  count: number;
}

export interface FundamentalSectorMedian {
  name: string;
  count: number;
  medianPe: number | null;
  medianPb: number | null;
  medianRoe: number | null;
  medianEps: number | null;
}

export interface FundamentalOverviewResponse {
  providerId: string;
  generatedAt: string;
  basis: FundamentalBasis;
  ratingScale: FundamentalRatingBand[];
  universe: FundamentalUniverseSummary;
  modules: FundamentalModuleInfo[];
  companies: FundamentalCompany[];
  finderLists: FundamentalFinderList[];
  rankings: FundamentalRanking[];
  sectors: FundamentalSectorMedian[];
  unavailable: FundamentalUnavailable[];
}

export interface FundamentalModuleMetric {
  label: string;
  value: string | number;
  unit?: string;
  note?: string;
}

export interface FundamentalModuleDetail extends FundamentalModuleInfo {
  score: number | null;
  summary: string;
  inputs: string[];
  unavailableReason: string | null;
  metrics: FundamentalModuleMetric[];
}

export interface FundamentalFairValue {
  low: number | null;
  high: number | null;
  basis: string;
  note: string;
}

export interface FundamentalPeer {
  symbol: string;
  name: string;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  eps: number | null;
  fundamentalScore: number | null;
}

export interface FundamentalHistoryRow {
  period: string;
  asOf: string | null;
  quarter: number | null;
  eps: number | null;
  netProfit: number | null;
}

export interface FundamentalStatementMetric {
  key: string;
  label: string;
  value: number;
  unit: string;
  period: string;
  /** Stored metric source or "stored"; the contract comment asks for source. */
  source: string;
}

export interface FundamentalDetailResponse extends FundamentalCompany {
  modules: FundamentalModuleDetail[];
  fairValue: FundamentalFairValue | null;
  peers: FundamentalPeer[];
  redFlags: FundamentalRedFlag[];
  dividendHistory: Array<{ period: string; percent: number }>;
  bonusHistory: Array<{ period: string; percent: number }>;
  history: FundamentalHistoryRow[];
  statementMetrics: FundamentalStatementMetric[];
  unavailable: FundamentalUnavailable[];
}

// ---------------------------------------------------------------------------
// Input types (structural, matching the stored snapshot shapes)
// ---------------------------------------------------------------------------

export interface FundamentalMetricValue {
  metric?: string | null;
  value?: number | null;
  unit?: string | null;
  currency?: string | null;
  fiscalYear?: string | null;
  quarter?: number | null;
  reportedAt?: string | null;
  source?: string | null;
  confidence?: string | null;
  notes?: string | null;
}

export type FundamentalMetricInput = FundamentalMetricValue | number | null | undefined;

export interface FundamentalSnapshotInput {
  symbol?: string;
  asOf?: string | null;
  period?: string | null;
  reportedAt?: string | null;
  fiscalYear?: string | null;
  quarter?: number | null;
  source?: string | null;
  metrics?: Record<string, FundamentalMetricInput> | null;
}

export interface FundamentalCorporateActionInput {
  symbol?: string;
  type?: string | null;
  ratio?: string | number | null;
  value?: number | null;
  currency?: string | null;
  exDate?: string | null;
  recordDate?: string | null;
  announcedAt?: string | null;
  bookClosureDate?: string | null;
  dateBasis?: string | null;
  notes?: string | null;
  fiscalYear?: string | null;
  paidUpValue?: number | null;
  dividendPerShare?: number | null;
  source?: string | null;
}

export interface FundamentalCompanyInput {
  symbol: string;
  name: string;
  sector: string;
  instrumentType?: string;
  status?: string;
  marketCap?: number | null;
  sharesOutstanding?: number | null;
  paidUpValue?: number | null;
  totalPaidUpValue?: number | null;
}

export interface FundamentalCompanyInputData {
  company: FundamentalCompanyInput;
  latest?: FundamentalSnapshotInput | null;
  history?: readonly FundamentalSnapshotInput[];
  corporateActions?: readonly FundamentalCorporateActionInput[];
  price?: number | null;
}

export interface FundamentalEngineInput {
  providerId: string;
  generatedAt?: string;
  companies: readonly FundamentalCompanyInputData[];
}

export interface FundamentalEngineResult {
  overview: FundamentalOverviewResponse;
  detail(symbol: string): FundamentalDetailResponse | null;
}

// ---------------------------------------------------------------------------
// Shared constants
// ---------------------------------------------------------------------------

export const FUNDAMENTAL_RATINGS: readonly FundamentalRating[] = [
  "Excellent",
  "Very Strong",
  "Strong",
  "Average",
  "Weak",
  "Very Weak",
  "Unrated",
] as const;

export const FUNDAMENTAL_RATING_SCALE: readonly FundamentalRatingBand[] = [
  { min: 85, max: 100, label: "Excellent" },
  { min: 75, max: 84.99, label: "Very Strong" },
  { min: 65, max: 74.99, label: "Strong" },
  { min: 45, max: 64.99, label: "Average" },
  { min: 30, max: 44.99, label: "Weak" },
  { min: 0, max: 29.99, label: "Very Weak" },
  // Unrated is assigned when the score is null (coverage gate failed); the
  // 0-0 entry documents the label in the scale without a rated range.
  { min: 0, max: 0, label: "Unrated" },
] as const;

export const FUNDAMENTAL_SCORE_WEIGHTS: Readonly<Record<FundamentalScoreKey, number>> = {
  profitability: 25,
  growth: 15,
  "balance-sheet": 15,
  valuation: 15,
  "dividend-bonus": 10,
  "financial-health": 20,
};

export const FUNDAMENTAL_SCORE_LABELS: Readonly<Record<FundamentalScoreKey, string>> = {
  profitability: "Profitability",
  growth: "Growth (FY pairs)",
  "balance-sheet": "Balance Sheet",
  valuation: "Valuation",
  "dividend-bonus": "Dividend & Bonus",
  "financial-health": "Financial Health",
};

export const FUNDAMENTAL_MIN_SCORE_COVERAGE = 0.4;
export const FUNDAMENTAL_MIN_SCORE_COMPONENTS = 3;

export const FUNDAMENTAL_MODULE_IDS: readonly FundamentalModuleId[] = [
  "statement-analyzer",
  "profitability",
  "growth",
  "balance-sheet",
  "cash-flow",
  "dividend-bonus",
  "valuation",
  "sector-wise",
  "management-governance",
  "moat",
  "red-flags",
  "peer-comparison",
  "ranking-scoring",
  "growth-outlook",
  "stock-finder",
] as const;

export const FUNDAMENTAL_FINDER_IDS: readonly FundamentalFinderId[] = [
  "fundamentally-strong",
  "high-growth",
  "consistent-profit",
  "high-eps",
  "high-roe",
  "undervalued",
  "dividend-potential",
  "bonus-capacity",
  "low-debt",
  "strong-cash-flow",
  "strong-management",
  "financially-distressed",
  "overvalued",
  "turnaround",
  "sector-leaders",
] as const;

export const FUNDAMENTAL_RANKING_IDS: readonly FundamentalRankingId[] = [
  "best-fundamental",
  "best-growth",
  "best-value",
  "best-dividend",
  "best-bonus-potential",
  "best-cash-flow",
  "best-financial-health",
  "best-sector-leaders",
  "turnaround",
  "financial-warning",
] as const;

export const FUNDAMENTAL_MODULE_TITLES: Readonly<Record<FundamentalModuleId, string>> = {
  "statement-analyzer": "Statement Analyzer",
  profitability: "Profitability",
  growth: "Growth (FY pairs)",
  "balance-sheet": "Balance Sheet",
  "cash-flow": "Cash Flow",
  "dividend-bonus": "Dividend & Bonus",
  valuation: "Valuation",
  "sector-wise": "Sector-wise Comparison",
  "management-governance": "Management & Governance",
  moat: "MOAT (Derived Proxy)",
  "red-flags": "Red Flags",
  "peer-comparison": "Peer Comparison",
  "ranking-scoring": "Ranking & Scoring",
  "growth-outlook": "Growth Outlook / Momentum (Derived)",
  "stock-finder": "Stock Finder",
};

export const FUNDAMENTAL_BASIS: FundamentalBasis = {
  ratios:
    "Latest stored Merolagani key-ratio snapshots (eps, peRatio, bookValue, pbv, marketCap, sharesOutstanding, marketPrice, dividendPercent, bonusPercent) for active equities; displayed unverified figures, not audited statements.",
  statements:
    "ShareSansar latest-quarter unaudited statements stored under raw bs./pl./km. keys plus canonical statement.* aliases; only observed keys are mapped, and quarterly figures are kept on their quarter period (never treated as FY annual figures).",
  history:
    "Shallow stored fundamentals history (1–3 periods per symbol). FY082-083 and FY083-084 ratio pairs exist for part of the universe; there is no multi-year statement history.",
  corporateActions:
    "Stored Merolagani corporate-action rows (cash dividend / right only; no canonical bonus rows and often no ex-dates; fiscal year parsed from stored notes when present).",
  unavailable: [],
};

export const FUNDAMENTAL_UNAVAILABLE: readonly FundamentalUnavailable[] = [
  {
    feature: "cash-flow-statement",
    reason: "No cash-flow statement is stored in the free-source feed; cash-flow analysis is unavailable.",
  },
  {
    feature: "management-governance",
    reason: "No management, board, promoter or governance data is stored in the free-source feed.",
  },
  {
    feature: "forward-estimates",
    reason: "No analyst or company forward estimates are stored; growth outlook is derived from stored FY ratios only, never a forecast.",
  },
  {
    feature: "multi-year-statement-history",
    reason: "Only a shallow history is stored (latest-quarter statements and at most three fundamentals periods); no multi-year audited statements are available.",
  },
  {
    feature: "official-nrb-sebon-notices",
    reason: "No official NRB/SEBON notices, filings or regulatory data are stored.",
  },
  {
    feature: "economic-calendar",
    reason: "No economic calendar is stored.",
  },
  {
    feature: "trained-news-sentiment",
    reason: "No trained news sentiment model or labelled training data is stored.",
  },
  {
    feature: "qualitative-moat",
    reason: "No qualitative moat, brand, management or competitive-advantage evidence is stored; the MOAT module is a derived return-ratio proxy only.",
  },
  {
    feature: "live-order-book-depth",
    reason: "No live order book, market depth or bid-ask data is stored; all inputs are stored free-source EOD data.",
  },
] as const;

// ---------------------------------------------------------------------------
// Small numeric / string helpers
// ---------------------------------------------------------------------------

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function cleanText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function roundNullable(value: number | null, digits = 2): number | null {
  return value === null || !Number.isFinite(value) ? null : round(value, digits);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function mean(values: readonly number[]): number | null {
  const finite = values.filter((value) => Number.isFinite(value));
  if (finite.length === 0) return null;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
}

function median(values: readonly number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const a = sorted[mid - 1];
  const b = sorted[mid];
  return a === undefined || b === undefined ? null : (a + b) / 2;
}

function round2OrNull(value: number | null): number | null {
  return roundNullable(value, 2);
}

// ---------------------------------------------------------------------------
// Fiscal period parsing (Bikram Sambat shorthand like 082-083 / 083-084)
// ---------------------------------------------------------------------------

function normalizeFiscalYear(value: number): number | null {
  if (!Number.isFinite(value)) return null;
  const n = Math.trunc(value);
  if (n >= 2000) return n;
  if (n >= 1000) return n;
  if (n >= 100) return 2000 + (n % 100);
  if (n >= 0) return 2000 + n;
  return null;
}

function parseFiscalSpan(value: string | null | undefined): { start: number; end: number } | null {
  if (!value) return null;
  const match = /(\d{2,4})\s*[-/]\s*(\d{2,4})/.exec(value);
  if (!match?.[1] || !match[2]) return null;
  const start = normalizeFiscalYear(Number(match[1]));
  const end = normalizeFiscalYear(Number(match[2]));
  if (start === null || end === null) return null;
  return { start, end };
}

function fyPeriodLabelFromSpan(start: number, end: number): string {
  return `FY${String(start).slice(-3)}-${String(end).slice(-3)}`;
}

function fyPeriodLabel(value: string | null | undefined): string | null {
  const span = parseFiscalSpan(value);
  return span ? fyPeriodLabelFromSpan(span.start, span.end) : null;
}

function parseQuarter(value: string | null | undefined): number | null {
  if (!value) return null;
  const ordinal = /([1-4])(?:st|nd|rd|th)\s+quarter/i.exec(value);
  if (ordinal?.[1]) return Number(ordinal[1]);
  const ordinal2 = /quarter\s*([1-4])(?:st|nd|rd|th)?/i.exec(value);
  if (ordinal2?.[1]) return Number(ordinal2[1]);
  const q = /\bq([1-4])\b/i.exec(value);
  if (q?.[1]) return Number(q[1]);
  return null;
}

function isFyRatioPeriod(period: string | null | undefined, fiscalYear: string | null | undefined): boolean {
  const p = (period ?? "").trim();
  if (p && /quarter|\bq[1-4]\b/i.test(p)) return false;
  if (/^fy/i.test(p)) return true;
  if (/^fy/i.test((fiscalYear ?? "").trim())) return true;
  if (/^\d{2,4}\s*[-/]\s*\d{2,4}$/.test(p)) return true;
  if (!p && /^\d{2,4}\s*[-/]\s*\d{2,4}$/.test((fiscalYear ?? "").trim())) return true;
  return false;
}

const FY_FROM_START = 2082;
const FY_FROM_END = 2083;
const FY_TO_START = 2083;
const FY_TO_END = 2084;

// ---------------------------------------------------------------------------
// Snapshot normalisation, dedupe and merge
// ---------------------------------------------------------------------------

interface NormalizedMetric {
  key: string;
  value: number;
  unit: string | null;
  fiscalYear: string | null;
  quarter: number | null;
  reportedAt: string | null;
  source: string | null;
  notes: string | null;
}

interface NormalizedSnapshot {
  period: string;
  canonicalPeriod: string;
  asOf: string | null;
  reportedAt: string | null;
  fiscalYear: string | null;
  quarter: number | null;
  metrics: Map<string, NormalizedMetric>;
  statement: boolean;
  hasCoreStatement: boolean;
  isLatest: boolean;
  fyStart: number | null;
  fyEnd: number | null;
  sortStart: number | null;
}

function normalizeSnapshot(raw: FundamentalSnapshotInput, isLatest: boolean): NormalizedSnapshot | null {
  if (!isRecord(raw)) return null;
  const metrics = new Map<string, NormalizedMetric>();
  const snapshotSource = cleanText(raw.source);
  const rawMetrics = isRecord(raw.metrics) ? raw.metrics : null;
  if (rawMetrics) {
    for (const [key, rawValue] of Object.entries(rawMetrics)) {
      if (typeof rawValue === "number") {
        if (!Number.isFinite(rawValue)) continue;
        metrics.set(key, {
          key,
          value: rawValue,
          unit: null,
          fiscalYear: null,
          quarter: null,
          reportedAt: null,
          source: snapshotSource,
          notes: null,
        });
        continue;
      }
      if (!isRecord(rawValue)) continue;
      const value = finiteNumber(rawValue.value);
      if (value === null) continue;
      metrics.set(key, {
        key,
        value,
        unit: cleanText(rawValue.unit),
        fiscalYear: cleanText(rawValue.fiscalYear),
        quarter: finiteNumber(rawValue.quarter),
        reportedAt: cleanText(rawValue.reportedAt),
        source: cleanText(rawValue.source) ?? snapshotSource,
        notes: cleanText(rawValue.notes),
      });
    }
  }
  if (metrics.size === 0) return null;

  const periodRaw = cleanText(raw.period) ?? cleanText(raw.fiscalYear);
  const period = periodRaw ?? "Period not stored";
  const fiscalYear = cleanText(raw.fiscalYear);
  const span =
    parseFiscalSpan(periodRaw) ??
    parseFiscalSpan(fiscalYear) ??
    parseFiscalSpan(metrics.get("eps")?.fiscalYear ?? null);
  const fyRatio = isFyRatioPeriod(periodRaw, fiscalYear);

  let newestMetricReported: string | null = null;
  let firstMetricQuarter: number | null = null;
  for (const metric of metrics.values()) {
    if (metric.reportedAt && (!newestMetricReported || metric.reportedAt > newestMetricReported)) {
      newestMetricReported = metric.reportedAt;
    }
    if (firstMetricQuarter === null && metric.quarter !== null) firstMetricQuarter = metric.quarter;
  }

  const statementKeys = [...metrics.keys()].filter(
    (key) =>
      key.startsWith("bs.") ||
      key.startsWith("pl.") ||
      key.startsWith("km.") ||
      key.startsWith("statement."),
  );
  const hasCoreStatement = statementKeys.some(
    (key) => key.startsWith("bs.") || key.startsWith("pl.") || key.startsWith("km."),
  );

  return {
    period,
    canonicalPeriod: period.toLowerCase().replace(/\s+/g, " ").trim(),
    asOf: cleanText(raw.asOf),
    reportedAt: cleanText(raw.reportedAt) ?? newestMetricReported,
    fiscalYear,
    quarter: finiteNumber(raw.quarter) ?? parseQuarter(periodRaw) ?? firstMetricQuarter,
    metrics,
    statement: statementKeys.length > 0,
    hasCoreStatement,
    isLatest,
    fyStart: fyRatio ? span?.start ?? null : null,
    fyEnd: fyRatio ? span?.end ?? null : null,
    sortStart: span?.start ?? null,
  };
}

function compareDesc(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return b.localeCompare(a);
}

function preferSnapshot(a: NormalizedSnapshot, b: NormalizedSnapshot): number {
  if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
  const reported = compareDesc(a.reportedAt ?? a.asOf, b.reportedAt ?? b.asOf);
  if (reported !== 0) return reported;
  if (a.metrics.size !== b.metrics.size) return b.metrics.size - a.metrics.size;
  if (a.hasCoreStatement !== b.hasCoreStatement) return a.hasCoreStatement ? -1 : 1;
  return a.period.localeCompare(b.period);
}

function comparePeriodsNewestFirst(a: NormalizedSnapshot, b: NormalizedSnapshot): number {
  if (a.sortStart !== b.sortStart) {
    if (a.sortStart === null) return 1;
    if (b.sortStart === null) return -1;
    return b.sortStart - a.sortStart;
  }
  const reported = compareDesc(a.reportedAt ?? a.asOf, b.reportedAt ?? b.asOf);
  if (reported !== 0) return reported;
  if (a.quarter !== b.quarter) return (b.quarter ?? 0) - (a.quarter ?? 0);
  if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
  return a.period.localeCompare(b.period);
}

function refreshSnapshotFlags(snapshot: NormalizedSnapshot): void {
  const keys = [...snapshot.metrics.keys()];
  snapshot.statement = keys.some(
    (key) =>
      key.startsWith("bs.") ||
      key.startsWith("pl.") ||
      key.startsWith("km.") ||
      key.startsWith("statement."),
  );
  snapshot.hasCoreStatement = keys.some(
    (key) => key.startsWith("bs.") || key.startsWith("pl.") || key.startsWith("km."),
  );
}

function mergeSnapshots(
  inputs: ReadonlyArray<{ raw: FundamentalSnapshotInput; isLatest: boolean }>,
): NormalizedSnapshot[] {
  const normalized: NormalizedSnapshot[] = [];
  for (const item of inputs) {
    const snap = normalizeSnapshot(item.raw, item.isLatest);
    if (snap) normalized.push(snap);
  }
  normalized.sort(preferSnapshot);
  const byPeriod = new Map<string, NormalizedSnapshot>();
  for (const snap of normalized) {
    const existing = byPeriod.get(snap.canonicalPeriod);
    if (!existing) {
      byPeriod.set(snap.canonicalPeriod, snap);
      continue;
    }
    for (const [key, metric] of snap.metrics) {
      if (!existing.metrics.has(key)) existing.metrics.set(key, metric);
    }
    if (!existing.reportedAt && snap.reportedAt) existing.reportedAt = snap.reportedAt;
    if (existing.quarter === null && snap.quarter !== null) existing.quarter = snap.quarter;
    if (existing.sortStart === null && snap.sortStart !== null) existing.sortStart = snap.sortStart;
    existing.isLatest = existing.isLatest || snap.isLatest;
    refreshSnapshotFlags(existing);
  }
  const periods = [...byPeriod.values()];
  periods.sort(comparePeriodsNewestFirst);
  return periods;
}

// ---------------------------------------------------------------------------
// Field extraction
// ---------------------------------------------------------------------------

interface ExtractedFact {
  value: number;
  key: string;
  period: string;
  source: string | null;
  quarter: number | null;
  notes: string | null;
  metricFiscalYear: string | null;
  derived: boolean;
}

function factFromMetric(snapshot: NormalizedSnapshot, key: string, metric: NormalizedMetric): ExtractedFact {
  return {
    value: metric.value,
    key,
    period: snapshot.period,
    source: metric.source,
    quarter: metric.quarter ?? snapshot.quarter,
    notes: metric.notes,
    metricFiscalYear: metric.fiscalYear,
    derived: false,
  };
}

function findFirstInSnapshot(snapshot: NormalizedSnapshot, keys: readonly string[]): ExtractedFact | null {
  for (const key of keys) {
    const metric = snapshot.metrics.get(key);
    if (metric) return factFromMetric(snapshot, key, metric);
  }
  return null;
}

function extractFirst(periods: readonly NormalizedSnapshot[], keys: readonly string[]): ExtractedFact | null {
  for (const snapshot of periods) {
    const fact = findFirstInSnapshot(snapshot, keys);
    if (fact) return fact;
  }
  return null;
}

function sumStatementMetrics(
  snapshot: NormalizedSnapshot,
  keys: readonly string[],
): ExtractedFact | null {
  const found: Array<{ key: string; metric: NormalizedMetric }> = [];
  for (const key of keys) {
    const metric = snapshot.metrics.get(key);
    if (metric) found.push({ key, metric });
  }
  if (found.length === 0) return null;
  const value = found.reduce((sum, item) => sum + item.metric.value, 0);
  const first = found[0]!;
  return {
    value,
    key: found.map((item) => item.key).join(" + "),
    period: snapshot.period,
    source: first.metric.source,
    quarter: first.metric.quarter ?? snapshot.quarter,
    notes: null,
    metricFiscalYear: null,
    derived: true,
  };
}

const EPS_RATIO_KEYS = ["eps"] as const;
const EPS_STATEMENT_KEYS = [
  "statement.eps",
  "km.basic_earnings_per_share",
  "km.earnings_per_share",
  "km.diluted_earnings_per_share",
  "statement.dilutedEps",
] as const;
const PE_RATIO_KEYS = ["peRatio"] as const;
const PE_STATEMENT_KEYS = [
  "statement.peRatio",
  "km.p_e_ratio",
  "km.price_to_earning_ratio",
] as const;
const BOOK_VALUE_RATIO_KEYS = ["bookValue"] as const;
const BOOK_VALUE_STATEMENT_KEYS = [
  "statement.netWorthPerShare",
  "km.net_worth_per_share",
  "km.networth_per_share",
] as const;
const PB_RATIO_KEYS = ["pbv"] as const;
const PB_STATEMENT_KEYS = ["statement.pbv", "km.price_to_book_ratio"] as const;
const ROE_KEYS = ["roe", "statement.roe", "km.return_on_equity", "km.roe"] as const;
const ROA_KEYS = ["roa", "statement.roa", "km.return_on_assets", "km.roa"] as const;
const NPL_KEYS = [
  "statement.npl",
  "npl",
  "km.non_performing_loan_to_total_loan",
] as const;
const DIVIDEND_KEYS = ["dividendPercent", "dividend"] as const;
const BONUS_KEYS = ["bonusPercent", "bonus"] as const;
const SHARES_RATIO_KEYS = ["sharesOutstanding"] as const;
const SHARES_STATEMENT_KEYS = [
  "statement.sharesOutstanding",
  "km.no_of_outstanding_shares",
] as const;
const MARKET_CAP_KEYS = ["marketCap"] as const;
const MARKET_PRICE_KEYS = ["marketPrice"] as const;

const NET_PROFIT_PRIORITY_KEYS = [
  "pl.net_profit",
  "pl.net_profit_for_the_period",
  "pl.net_profit_for_the_year",
  "pl.profit_for_the_period",
  "pl.profit_for_the_year",
  "pl.net_profit_after_tax",
  "pl.net_profit_for_period",
  "statement.netProfit",
] as const;

const TOTAL_ASSET_KEYS = [
  "bs.total_assets",
  "bs.application_of_fund_assets",
  "bs.total_asset",
] as const;
const TOTAL_EQUITY_KEYS = [
  "statement.totalEquity",
  "bs.total_equity",
  "bs.shareholders_equity",
  "bs.total_shareholders_equity",
  "bs.total_equity_attributable_to_equity_shareholders",
  "km.total_shareholder_s_equity",
  "bs.equity",
] as const;
const TOTAL_LIABILITY_KEYS = [
  "bs.total_liabilities",
  "bs.total_liabalities",
  "bs.total_liability",
] as const;
const SHARE_CAPITAL_KEYS = [
  "bs.share_capital",
  "bs.paid_up_capital",
  "bs.equity_share_capital",
  "bs.paid_up_share_capital",
  "bs.paid_up_capital_share_capital",
] as const;
const RESERVE_KEYS = [
  "bs.reserves",
  "bs.reserve",
  "bs.reserve_surplus",
  "bs.reserve_and_surplus",
  "bs.reserves_and_surplus",
  "bs.reserves_surplus",
  "bs.retained_earnings",
  "bs.retained_earning",
  "bs.share_premium",
  "bs.special_reserve",
  "bs.catastrophe_reserve",
  "bs.reserve_and_retained_earnings",
  "bs.other_reserve",
  "bs.other_reserves",
  "bs.revaluation_reserve",
  "bs.fair_value_reserve",
  "bs.investment_revaluation_reserve",
] as const;
const BORROWING_PRIMARY_KEYS = ["bs.borrowings", "bs.borrowings_2"] as const;
const BORROWING_FALLBACK_KEYS = [
  "bs.long_term_borrowings",
  "bs.short_term_borrowings",
  "bs.current_borrowings",
  "bs.non_current_borrowings",
  "bs.interest_bearing_borrowings",
] as const;
const CURRENT_RATIO_KEYS = ["km.current_ratio", "bs.current_ratio"] as const;

function extractNetProfitFromSnapshot(snapshot: NormalizedSnapshot): ExtractedFact | null {
  const direct = findFirstInSnapshot(snapshot, NET_PROFIT_PRIORITY_KEYS);
  if (direct) return direct;
  for (const [key, metric] of snapshot.metrics) {
    if (!key.startsWith("pl.")) continue;
    if (!/(net_profit|profit_for_(the_)?period|profit_for_(the_)?year|profit_after_tax)/i.test(key)) {
      continue;
    }
    if (/(before|operating|comprehensive|other)/i.test(key)) continue;
    return factFromMetric(snapshot, key, metric);
  }
  return null;
}

function extractRatioThenStatement(
  periods: readonly NormalizedSnapshot[],
  statementPeriods: readonly NormalizedSnapshot[],
  ratioKeys: readonly string[],
  statementKeys: readonly string[],
  options: { positiveOnly?: boolean } = {},
): ExtractedFact | null {
  const positiveOnly = options.positiveOnly ?? false;
  const direct = extractFirst(periods, ratioKeys);
  if (direct) {
    if (positiveOnly && direct.value <= 0) return null;
    return direct;
  }
  const statement = extractFirst(statementPeriods, statementKeys);
  if (statement) {
    if (positiveOnly && statement.value <= 0) return null;
    return statement;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Corporate action helpers
// ---------------------------------------------------------------------------

function actionType(action: FundamentalCorporateActionInput): string {
  return (action.type ?? "").toLowerCase();
}

function actionIsDividend(action: FundamentalCorporateActionInput): boolean {
  const type = actionType(action);
  if (type.includes("bonus") || type.includes("right")) return false;
  return type.includes("dividend") || type.includes("cash");
}

function actionIsBonus(action: FundamentalCorporateActionInput): boolean {
  const type = actionType(action);
  if (type.includes("right")) return false;
  return type.includes("bonus");
}

function actionPercent(action: FundamentalCorporateActionInput): number | null {
  const value = finiteNumber(action.value);
  if (value !== null) return value;
  if (typeof action.ratio === "number") return Number.isFinite(action.ratio) ? action.ratio : null;
  if (typeof action.ratio === "string") {
    const match = /(-?[\d.]+)\s*%/.exec(action.ratio);
    if (match?.[1]) return finiteNumber(match[1]);
    const plain = finiteNumber(action.ratio);
    if (plain !== null) return plain;
  }
  return null;
}

function actionFyLabel(action: FundamentalCorporateActionInput): string | null {
  const source = `${action.fiscalYear ?? ""} ${action.notes ?? ""}`;
  const span = parseFiscalSpan(source);
  return span ? fyPeriodLabelFromSpan(span.start, span.end) : null;
}

function actionPeriod(action: FundamentalCorporateActionInput): string {
  return actionFyLabel(action) ?? "Period not stored";
}

function comparePeriodLabelsDesc(a: string, b: string): number {
  const spanA = parseFiscalSpan(a);
  const spanB = parseFiscalSpan(b);
  if (spanA && spanB) {
    if (spanA.start !== spanB.start) return spanB.start - spanA.start;
    if (spanA.end !== spanB.end) return spanB.end - spanA.end;
  } else if (spanA && !spanB) {
    return -1;
  } else if (!spanA && spanB) {
    return 1;
  }
  return a.localeCompare(b);
}

// ---------------------------------------------------------------------------
// Prepared company facts (before sector medians are applied)
// ---------------------------------------------------------------------------

interface StatementFacts {
  totalAssets: ExtractedFact | null;
  totalEquity: ExtractedFact | null;
  totalLiabilities: ExtractedFact | null;
  shareCapital: ExtractedFact | null;
  reserves: ExtractedFact | null;
  borrowings: ExtractedFact | null;
  currentRatio: ExtractedFact | null;
  netProfit: ExtractedFact | null;
  npl: ExtractedFact | null;
  equityRatio: number | null;
  leverage: number | null;
  leverageSource: "borrowings" | "liabilities" | null;
  leverageBasis: string | null;
}

interface PreparedCompany {
  data: FundamentalCompanyInput;
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  periods: NormalizedSnapshot[];
  statementSnapshots: NormalizedSnapshot[];
  latestStatement: NormalizedSnapshot | null;
  statementSchema: string | null;
  statementAvailable: boolean;
  statementPeriod: string | null;
  hasCoreStatement: boolean;
  ratioAvailable: boolean;
  hasAnyData: boolean;
  facts: {
    eps: ExtractedFact | null;
    pe: ExtractedFact | null;
    bvps: ExtractedFact | null;
    pb: ExtractedFact | null;
    roe: ExtractedFact | null;
    roa: ExtractedFact | null;
    npl: ExtractedFact | null;
    dividend: ExtractedFact | null;
    bonus: ExtractedFact | null;
    marketCap: ExtractedFact | null;
    shares: ExtractedFact | null;
    marketPrice: ExtractedFact | null;
  };
  statement: StatementFacts;
  growth: FundamentalGrowth & {
    oldEps: number | null;
    newEps: number | null;
    oldShares: number | null;
    newShares: number | null;
    oldNetProfit: number | null;
    newNetProfit: number | null;
    netProfitDerived: boolean;
  };
  fyRaw: { oldEps: number; newEps: number } | null;
  fyRawPairCounted: boolean;
  peStored: boolean;
  pbStored: boolean;
  dividend: FundamentalDividend;
  dividendHistory: Array<{ period: string; percent: number }>;
  bonusHistory: Array<{ period: string; percent: number }>;
  bonus: FundamentalBonus & {
    reserveRatio: number | null;
    reserveBasisKeys: string[];
    historyBased: boolean;
  };
  statementKeyList: string[];
}

function detectStatementSchema(snapshot: NormalizedSnapshot | null): string | null {
  if (!snapshot) return null;
  const keys = [...snapshot.metrics.keys()];
  const has = (needle: string): boolean => keys.some((key) => key.includes(needle));
  if (
    has("deposits_from_customers") ||
    has("loans_and_advances_to_customers") ||
    has("due_to_nepal_rastra_bank") ||
    has("loan_and_advances_to_b_fis") ||
    has("statutory_balances_and_due_from_nrb")
  ) {
    return "bank";
  }
  if (
    has("insurance_receivables") ||
    has("insurance_contract_liabilities") ||
    has("catastrophe_reserve") ||
    has("reinsurance_assets") ||
    has("gross_insurance")
  ) {
    return "insurance";
  }
  if (
    has("income_from_sales_of_electricity") ||
    has("licensed_capacity") ||
    has("royalty") ||
    (has("paid_up_capital") && has("reserve_surplus") && has("application_of_fund_assets"))
  ) {
    return "hydropower";
  }
  if (
    has("inventory") ||
    has("trade_receivables") ||
    has("plant_property_and_equipment") ||
    has("equity_share_capital") ||
    has("reserve_and_surplus")
  ) {
    return "manufacturing";
  }
  return "general";
}

function extractStatementFacts(
  latestStatement: NormalizedSnapshot | null,
  npl: ExtractedFact | null,
): StatementFacts {
  const empty: StatementFacts = {
    totalAssets: null,
    totalEquity: null,
    totalLiabilities: null,
    shareCapital: null,
    reserves: null,
    borrowings: null,
    currentRatio: null,
    netProfit: null,
    npl,
    equityRatio: null,
    leverage: null,
    leverageSource: null,
    leverageBasis: null,
  };
  if (!latestStatement) return empty;

  const totalAssets = findFirstInSnapshot(latestStatement, TOTAL_ASSET_KEYS);
  const shareCapital = findFirstInSnapshot(latestStatement, SHARE_CAPITAL_KEYS);
  const reserves = sumStatementMetrics(latestStatement, RESERVE_KEYS);
  let totalEquity = findFirstInSnapshot(latestStatement, TOTAL_EQUITY_KEYS);
  if (!totalEquity && shareCapital && reserves) {
    totalEquity = {
      value: shareCapital.value + reserves.value,
      key: `${shareCapital.key} + reserves (${reserves.key})`,
      period: latestStatement.period,
      source: shareCapital.source ?? reserves.source,
      quarter: latestStatement.quarter,
      notes: null,
      metricFiscalYear: null,
      derived: true,
    };
  }
  let totalLiabilities = findFirstInSnapshot(latestStatement, TOTAL_LIABILITY_KEYS);
  if (!totalLiabilities && totalAssets && totalEquity) {
    totalLiabilities = {
      value: totalAssets.value - totalEquity.value,
      key: `${totalAssets.key} - equity (derived)`,
      period: latestStatement.period,
      source: totalAssets.source,
      quarter: latestStatement.quarter,
      notes: null,
      metricFiscalYear: null,
      derived: true,
    };
  }
  let borrowings = sumStatementMetrics(latestStatement, BORROWING_PRIMARY_KEYS);
  if (!borrowings) borrowings = sumStatementMetrics(latestStatement, BORROWING_FALLBACK_KEYS);
  const currentRatio = findFirstInSnapshot(latestStatement, CURRENT_RATIO_KEYS);
  const netProfit = extractNetProfitFromSnapshot(latestStatement);

  const equityRatio =
    totalAssets && totalAssets.value > 0 && totalEquity !== null
      ? totalEquity.value / totalAssets.value
      : null;

  let leverage: number | null = null;
  let leverageSource: "borrowings" | "liabilities" | null = null;
  let leverageBasis: string | null = null;
  if (totalAssets && totalAssets.value > 0) {
    if (borrowings) {
      leverage = borrowings.value / totalAssets.value;
      leverageSource = "borrowings";
      leverageBasis = `${borrowings.key} ÷ ${totalAssets.key}`;
    } else if (totalLiabilities) {
      leverage = totalLiabilities.value / totalAssets.value;
      leverageSource = "liabilities";
      leverageBasis = `${totalLiabilities.key} ÷ ${totalAssets.key}`;
    }
  }

  return {
    totalAssets,
    totalEquity,
    totalLiabilities,
    shareCapital,
    reserves,
    borrowings,
    currentRatio,
    netProfit,
    npl,
    equityRatio,
    leverage,
    leverageSource,
    leverageBasis,
  };
}

function extractDividendHistory(
  periods: readonly NormalizedSnapshot[],
  actions: readonly FundamentalCorporateActionInput[],
): Array<{ period: string; percent: number }> {
  const rows: Array<{ period: string; percent: number }> = [];
  const seen = new Set<string>();
  const add = (period: string, percent: number): void => {
    if (!Number.isFinite(percent)) return;
    const key = `${period}|${percent}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ period, percent: round(percent, 4) });
  };
  for (const snapshot of periods) {
    const fact = findFirstInSnapshot(snapshot, DIVIDEND_KEYS);
    if (!fact) continue;
    const period = fact.metricFiscalYear
      ? fyPeriodLabel(fact.metricFiscalYear) ?? fact.metricFiscalYear
      : snapshot.period;
    add(period, fact.value);
  }
  for (const action of actions) {
    if (!actionIsDividend(action)) continue;
    const percent = actionPercent(action);
    if (percent === null) continue;
    add(actionPeriod(action), percent);
  }
  rows.sort((a, b) => {
    const periodOrder = comparePeriodLabelsDesc(a.period, b.period);
    if (periodOrder !== 0) return periodOrder;
    if (a.percent !== b.percent) return b.percent - a.percent;
    return a.period.localeCompare(b.period);
  });
  return rows;
}

function extractBonusHistory(
  periods: readonly NormalizedSnapshot[],
  actions: readonly FundamentalCorporateActionInput[],
): Array<{ period: string; percent: number }> {
  const rows: Array<{ period: string; percent: number }> = [];
  const seen = new Set<string>();
  const add = (period: string, percent: number): void => {
    if (!Number.isFinite(percent)) return;
    const key = `${period}|${percent}`;
    if (seen.has(key)) return;
    seen.add(key);
    rows.push({ period, percent: round(percent, 4) });
  };
  for (const snapshot of periods) {
    const fact = findFirstInSnapshot(snapshot, BONUS_KEYS);
    if (!fact) continue;
    const period = fact.metricFiscalYear
      ? fyPeriodLabel(fact.metricFiscalYear) ?? fact.metricFiscalYear
      : snapshot.period;
    add(period, fact.value);
  }
  for (const action of actions) {
    if (!actionIsBonus(action)) continue;
    const percent = actionPercent(action);
    if (percent === null) continue;
    add(actionPeriod(action), percent);
  }
  rows.sort((a, b) => {
    const periodOrder = comparePeriodLabelsDesc(a.period, b.period);
    if (periodOrder !== 0) return periodOrder;
    if (a.percent !== b.percent) return b.percent - a.percent;
    return a.period.localeCompare(b.period);
  });
  return rows;
}

function computeDividendYield(
  percent: number | null,
  price: number | null,
  company: FundamentalCompanyInput,
  actions: readonly FundamentalCorporateActionInput[],
): number | null {
  if (percent === null || price === null || price <= 0) return null;
  const companyPaidUp = finiteNumber(company.paidUpValue);
  let paidUp = companyPaidUp !== null && companyPaidUp > 0 ? companyPaidUp : null;
  if (paidUp === null) {
    for (const action of actions) {
      if (!actionIsDividend(action)) continue;
      const actionPaidUp = finiteNumber(action.paidUpValue);
      if (actionPaidUp !== null && actionPaidUp > 0) {
        paidUp = actionPaidUp;
        break;
      }
    }
  }
  if (paidUp !== null) {
    const dps = (percent / 100) * paidUp;
    return round((dps / price) * 100, 2);
  }
  for (const action of actions) {
    if (!actionIsDividend(action)) continue;
    const dps = finiteNumber(action.dividendPerShare);
    if (dps !== null && dps >= 0) return round((dps / price) * 100, 2);
  }
  return null;
}

function computeBonusCapacity(
  company: FundamentalCompanyInput,
  statement: StatementFacts,
  latestStatement: NormalizedSnapshot | null,
  bonusHistory: ReadonlyArray<{ period: string; percent: number }>,
): FundamentalBonus & {
  reserveRatio: number | null;
  reserveBasisKeys: string[];
  historyBased: boolean;
} {
  if (
    latestStatement &&
    statement.shareCapital &&
    statement.shareCapital.value > 0 &&
    statement.reserves
  ) {
    const ratio = statement.reserves.value / statement.shareCapital.value;
    const capacity: BonusCapacity =
      ratio >= 1 ? "High" : ratio >= 0.3 ? "Medium" : ratio > 0 ? "Low" : "None";
    const roundRatio = round(ratio, 2);
    return {
      percent: null,
      capacity,
      basis: `Derived capacity (not a forecast): stored statement reserves ${round(statement.reserves.value, 2)} Rs '000 ÷ share capital ${round(statement.shareCapital.value, 2)} Rs '000 = ${ratio.toFixed(2)}× (${latestStatement.period}). Thresholds: High ≥1.0×, Medium ≥0.3×, Low >0, None ≤0. Keys: ${statement.reserves.key} ÷ ${statement.shareCapital.key}.`,
      reserveRatio: ratio,
      reserveBasisKeys: [statement.reserves.key, statement.shareCapital.key],
      historyBased: false,
    };
  }
  if (bonusHistory.length > 0) {
    const maxBonus = Math.max(...bonusHistory.map((row) => row.percent));
    const capacity: BonusCapacity =
      maxBonus >= 30 ? "High" : maxBonus >= 10 ? "Medium" : maxBonus > 0 ? "Low" : "None";
    return {
      percent: null,
      capacity,
      basis: `Derived capacity from stored bonus history only (max ${round(maxBonus, 2)}% over ${bonusHistory.length} stored period(s)); no statement reserves/paid-up ratio is available. Historical capacity label, not a forecast.`,
      reserveRatio: null,
      reserveBasisKeys: [],
      historyBased: true,
    };
  }
  return {
    percent: null,
    capacity: "Unknown",
    basis:
      "Bonus capacity Unknown: no stored statement reserves/paid-up ratio or bonus history is available for this symbol (not zero).",
    reserveRatio: null,
    reserveBasisKeys: [],
    historyBased: false,
  };
}

function prepareCompany(data: FundamentalCompanyInputData): PreparedCompany {
  const company = data.company;
  const symbol = company.symbol.trim().toUpperCase();
  const name = company.name.trim();
  const sector = company.sector.trim() || "Unclassified";

  const inputs: Array<{ raw: FundamentalSnapshotInput; isLatest: boolean }> = [];
  if (data.latest) inputs.push({ raw: data.latest, isLatest: true });
  for (const snapshot of data.history ?? []) {
    if (snapshot) inputs.push({ raw: snapshot, isLatest: false });
  }
  const periods = mergeSnapshots(inputs);
  const statementSnapshots = periods.filter((period) => period.statement);
  const latestStatement = statementSnapshots[0] ?? null;
  const statementAvailable = statementSnapshots.length > 0;
  const hasCoreStatement = statementSnapshots.some((snap) => snap.hasCoreStatement);

  const eps = extractRatioThenStatement(periods, statementSnapshots, EPS_RATIO_KEYS, EPS_STATEMENT_KEYS);
  const peRaw = extractRatioThenStatement(
    periods,
    statementSnapshots,
    PE_RATIO_KEYS,
    PE_STATEMENT_KEYS,
  );
  const pe = peRaw !== null && peRaw.value > 0 ? peRaw : null;
  const bvps = extractRatioThenStatement(
    periods,
    statementSnapshots,
    BOOK_VALUE_RATIO_KEYS,
    BOOK_VALUE_STATEMENT_KEYS,
  );
  const pbRaw = extractRatioThenStatement(
    periods,
    statementSnapshots,
    PB_RATIO_KEYS,
    PB_STATEMENT_KEYS,
  );
  const pb = pbRaw !== null && pbRaw.value > 0 ? pbRaw : null;
  const roe = extractFirst(periods, ROE_KEYS);
  const roa = extractFirst(periods, ROA_KEYS);
  const npl = extractFirst(periods, NPL_KEYS);
  const dividend = extractFirst(periods, DIVIDEND_KEYS);
  const bonus = extractFirst(periods, BONUS_KEYS);
  const marketCap = extractFirst(periods, MARKET_CAP_KEYS);
  const sharesRatio = extractFirst(periods, SHARES_RATIO_KEYS);
  const sharesStatement = extractFirst(statementSnapshots, SHARES_STATEMENT_KEYS);
  const shares =
    sharesRatio ??
    sharesStatement ??
    (() => {
      const companyShares = finiteNumber(company.sharesOutstanding);
      if (companyShares === null) return null;
      return {
        value: companyShares,
        key: "company.sharesOutstanding",
        period: "company profile",
        source: null,
        quarter: null,
        notes: null,
        metricFiscalYear: null,
        derived: false,
      } satisfies ExtractedFact;
    })();
  const marketPrice = extractFirst(periods, MARKET_PRICE_KEYS);
  const suppliedPrice = finiteNumber(data.price);
  const price =
    suppliedPrice !== null && suppliedPrice > 0
      ? suppliedPrice
      : marketPrice && marketPrice.value > 0
        ? marketPrice.value
        : null;

  const statement = extractStatementFacts(latestStatement, npl);
  const schema = detectStatementSchema(latestStatement);

  const actions = [...(data.corporateActions ?? [])];
  const dividendHistory = extractDividendHistory(periods, actions);
  const bonusHistory = extractBonusHistory(periods, actions);
  const dividendPercent =
    dividend !== null ? round(dividend.value, 2) : dividendHistory[0]?.percent ?? null;
  const dividendYield = computeDividendYield(dividendPercent, price, company, actions);
  const bonusCalc = computeBonusCapacity(company, statement, latestStatement, bonusHistory);
  const bonusPercent = bonus !== null ? round(bonus.value, 2) : bonusHistory[0]?.percent ?? null;
  const bonusResult: FundamentalBonus & {
    reserveRatio: number | null;
    reserveBasisKeys: string[];
    historyBased: boolean;
  } = {
    percent: bonusPercent,
    capacity: bonusCalc.capacity,
    basis: bonusCalc.basis,
    reserveRatio: bonusCalc.reserveRatio,
    reserveBasisKeys: bonusCalc.reserveBasisKeys,
    historyBased: bonusCalc.historyBased,
  };

  const oldSnapshot = periods.find(
    (period) => period.fyStart === FY_FROM_START && period.fyEnd === FY_FROM_END,
  );
  const newSnapshot = periods.find(
    (period) => period.fyStart === FY_TO_START && period.fyEnd === FY_TO_END,
  );
  const oldEpsFact = oldSnapshot ? findFirstInSnapshot(oldSnapshot, EPS_RATIO_KEYS) : null;
  const newEpsFact = newSnapshot ? findFirstInSnapshot(newSnapshot, EPS_RATIO_KEYS) : null;
  const oldEps = oldEpsFact?.value ?? null;
  const newEps = newEpsFact?.value ?? null;
  const oldSharesFact = oldSnapshot
    ? findFirstInSnapshot(oldSnapshot, [...SHARES_RATIO_KEYS, ...SHARES_STATEMENT_KEYS])
    : null;
  const newSharesFact = newSnapshot
    ? findFirstInSnapshot(newSnapshot, [...SHARES_RATIO_KEYS, ...SHARES_STATEMENT_KEYS])
    : null;
  const oldShares = oldSharesFact?.value ?? null;
  const newShares = newSharesFact?.value ?? null;
  const oldNetProfitFact = oldSnapshot ? extractNetProfitFromSnapshot(oldSnapshot) : null;
  const newNetProfitFact = newSnapshot ? extractNetProfitFromSnapshot(newSnapshot) : null;
  const oldNetProfit = oldNetProfitFact?.value ?? null;
  const newNetProfit = newNetProfitFact?.value ?? null;
  const rawPairStored = oldEps !== null && newEps !== null;

  const fyRaw = rawPairStored ? { oldEps: oldEps!, newEps: newEps! } : null;

  let growth: PreparedCompany["growth"];
  if (!oldSnapshot || !newSnapshot || !rawPairStored) {
    growth = {
      available: false,
      epsGrowthPct: null,
      netProfitGrowthPct: null,
      basis:
        "No comparable FY082-083 → FY083-084 ratio pair is stored for this symbol; growth is unavailable, not zero. No forward estimates are stored.",
      oldEps,
      newEps,
      oldShares,
      newShares,
      oldNetProfit,
      newNetProfit,
      netProfitDerived: false,
    };
  } else if (oldEps === null || oldEps <= 0) {
    growth = {
      available: false,
      epsGrowthPct: null,
      netProfitGrowthPct: null,
      basis: `FY082-083 and FY083-084 ratio snapshots are stored, but EPS growth is not comparable because FY082-083 EPS (${oldEps}) is zero or negative; growth is unavailable, not zero. No forward estimates.`,
      oldEps,
      newEps,
      oldShares,
      newShares,
      oldNetProfit,
      newNetProfit,
      netProfitDerived: false,
    };
  } else {
    const epsGrowthPct = round(((newEps! - oldEps) / oldEps) * 100, 2);
    let netProfitGrowthPct: number | null = null;
    let netProfitDerived = false;
    let netProfitNote = "";
    if (oldNetProfit !== null && newNetProfit !== null && oldNetProfit > 0) {
      netProfitGrowthPct = round(((newNetProfit - oldNetProfit) / oldNetProfit) * 100, 2);
      netProfitNote = "net-profit growth uses stored netProfit metrics in both FY periods";
    } else if (
      oldShares !== null &&
      newShares !== null &&
      oldShares > 0 &&
      newShares > 0
    ) {
      const proxyOld = oldEps * oldShares;
      const proxyNew = newEps! * newShares;
      if (proxyOld > 0) {
        netProfitGrowthPct = round(((proxyNew - proxyOld) / proxyOld) * 100, 2);
        netProfitDerived = true;
        netProfitNote =
          "net-profit growth uses the derived EPS × shares-outstanding proxy (not stored audited net profit)";
      } else {
        netProfitNote = "net-profit growth is unavailable because the derived base net profit is not positive";
      }
    } else {
      netProfitNote =
        "net-profit growth is unavailable because shares outstanding are not stored for both FY periods";
    }
    growth = {
      available: true,
      epsGrowthPct,
      netProfitGrowthPct,
      basis: `Derived from stored Merolagani FY082-083 → FY083-084 ratio snapshots: EPS ${oldEps} → ${newEps} (${epsGrowthPct}%); ${netProfitNote}. Historical derived growth only — not a forecast or forward estimate.`,
      oldEps,
      newEps,
      oldShares,
      newShares,
      oldNetProfit,
      newNetProfit,
      netProfitDerived,
    };
  }

  const ratioKeySet = new Set([
    "eps",
    "peRatio",
    "bookValue",
    "pbv",
    "marketCap",
    "sharesOutstanding",
    "marketPrice",
    "dividendPercent",
    "dividend",
    "bonusPercent",
    "bonus",
  ]);
  const ratioAvailable = periods.some((period) =>
    [...period.metrics.keys()].some((key) => ratioKeySet.has(key)),
  );

  return {
    data: company,
    symbol,
    name,
    sector,
    price,
    periods,
    statementSnapshots,
    latestStatement,
    statementSchema: schema,
    statementAvailable,
    statementPeriod: latestStatement?.period ?? null,
    hasCoreStatement,
    ratioAvailable,
    hasAnyData: periods.length > 0,
    facts: {
      eps,
      pe,
      bvps,
      pb,
      roe,
      roa,
      npl,
      dividend,
      bonus,
      marketCap,
      shares,
      marketPrice,
    },
    statement,
    growth,
    fyRaw,
    fyRawPairCounted: rawPairStored,
    peStored: peRaw !== null,
    pbStored: pbRaw !== null,
    dividend: { percent: dividendPercent, yieldPct: dividendYield },
    dividendHistory,
    bonusHistory,
    bonus: bonusResult,
    statementKeyList: latestStatement ? [...latestStatement.metrics.keys()].sort() : [],
  };
}

// ---------------------------------------------------------------------------
// Sector medians
// ---------------------------------------------------------------------------

function computeSectorMediansFromPrepared(
  prepared: readonly PreparedCompany[],
): FundamentalSectorMedian[] {
  const groups = new Map<string, PreparedCompany[]>();
  for (const company of prepared) {
    const list = groups.get(company.sector) ?? [];
    list.push(company);
    groups.set(company.sector, list);
  }
  const rows: FundamentalSectorMedian[] = [];
  for (const [name, list] of groups) {
    const peValues = list
      .map((company) => company.facts.pe?.value ?? null)
      .filter((value): value is number => value !== null && value > 0);
    const pbValues = list
      .map((company) => company.facts.pb?.value ?? null)
      .filter((value): value is number => value !== null && value > 0);
    const roeValues = list
      .map((company) => company.facts.roe?.value ?? null)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    const epsValues = list
      .map((company) => company.facts.eps?.value ?? null)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    rows.push({
      name,
      count: list.length,
      medianPe: roundNullable(median(peValues), 2),
      medianPb: roundNullable(median(pbValues), 2),
      medianRoe: roundNullable(median(roeValues), 2),
      medianEps: roundNullable(median(epsValues), 2),
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}

/** Sector medians for the active equities in the supplied company inputs. */
export function buildSectorMedians(
  companies: readonly FundamentalCompanyInputData[],
): FundamentalSectorMedian[] {
  const prepared = companies
    .filter((entry) => isActiveEquity(entry.company))
    .map((entry) => prepareCompany(entry));
  return computeSectorMediansFromPrepared(prepared);
}

export function isActiveEquity(
  company: Pick<FundamentalCompanyInput, "instrumentType" | "status">,
): boolean {
  return company.instrumentType === "Equity" && company.status === "active";
}

// ---------------------------------------------------------------------------
// Rating and score components
// ---------------------------------------------------------------------------

export function ratingForScore(score: number | null): FundamentalRating {
  if (score === null || !Number.isFinite(score)) return "Unrated";
  const clamped = clamp(score, 0, 100);
  if (clamped >= 85) return "Excellent";
  if (clamped >= 75) return "Very Strong";
  if (clamped >= 65) return "Strong";
  if (clamped >= 45) return "Average";
  if (clamped >= 30) return "Weak";
  return "Very Weak";
}

function roeScore(roe: number): number {
  if (roe >= 20) return 95;
  if (roe >= 15) return 85;
  if (roe >= 10) return 70;
  if (roe >= 5) return 50;
  if (roe >= 0) return 30;
  return 5;
}

function roaScore(roa: number): number {
  if (roa >= 5) return 95;
  if (roa >= 2) return 80;
  if (roa >= 1) return 60;
  if (roa >= 0) return 35;
  return 5;
}

function epsScore(eps: number): number {
  if (eps > 0) return 70;
  if (eps === 0) return 35;
  return 5;
}

function growthPctScore(pct: number): number {
  if (pct >= 50) return 98;
  if (pct >= 25) return 90;
  if (pct >= 15) return 78;
  if (pct >= 5) return 62;
  if (pct >= 0) return 50;
  if (pct >= -10) return 35;
  if (pct >= -25) return 20;
  return 5;
}

function relativeMultipleScore(ratio: number): number {
  if (ratio <= 0.6) return 95;
  if (ratio <= 0.8) return 88;
  if (ratio <= 0.95) return 78;
  if (ratio <= 1.05) return 65;
  if (ratio <= 1.2) return 50;
  if (ratio <= 1.5) return 32;
  if (ratio <= 2) return 18;
  return 8;
}

function absolutePeScore(pe: number): number {
  if (pe <= 10) return 95;
  if (pe <= 15) return 88;
  if (pe <= 20) return 78;
  if (pe <= 25) return 65;
  if (pe <= 35) return 48;
  if (pe <= 50) return 30;
  if (pe <= 80) return 15;
  return 5;
}

function absolutePbScore(pb: number): number {
  if (pb <= 1) return 95;
  if (pb <= 1.5) return 88;
  if (pb <= 2.5) return 75;
  if (pb <= 4) return 60;
  if (pb <= 6) return 42;
  if (pb <= 10) return 25;
  return 10;
}

function dividendScore(percent: number): number {
  if (percent >= 10) return 95;
  if (percent >= 5) return 80;
  if (percent >= 2) return 60;
  if (percent > 0) return 40;
  if (percent === 0) return 20;
  return 10;
}

function bonusPercentScore(percent: number): number {
  if (percent >= 20) return 95;
  if (percent >= 10) return 80;
  if (percent >= 5) return 60;
  if (percent > 0) return 40;
  if (percent === 0) return 20;
  return 10;
}

function nplScore(npl: number): number {
  if (npl <= 1) return 95;
  if (npl <= 2) return 80;
  if (npl <= 5) return 55;
  if (npl <= 10) return 30;
  return 10;
}

function currentRatioScore(value: number): number {
  if (value >= 2) return 90;
  if (value >= 1.5) return 75;
  if (value >= 1) return 55;
  if (value > 0) return 30;
  return 10;
}

function equityRatioScore(value: number): number {
  if (value >= 0.5) return 90;
  if (value >= 0.3) return 75;
  if (value >= 0.15) return 60;
  if (value >= 0.08) return 45;
  if (value > 0) return 30;
  return 5;
}

function leverageScore(value: number): number {
  if (value <= 0.25) return 85;
  if (value <= 0.5) return 65;
  if (value <= 0.75) return 45;
  if (value <= 1) return 25;
  return 10;
}

function profitabilityComponent(prep: PreparedCompany): FundamentalScoreComponent {
  const roe = prep.facts.roe?.value ?? null;
  const roa = prep.facts.roa?.value ?? null;
  const eps = prep.facts.eps?.value ?? null;
  const parts: Array<{ label: string; score: number; weight: number }> = [];
  if (roe !== null) parts.push({ label: "ROE", score: roeScore(roe), weight: 45 });
  if (roa !== null) parts.push({ label: "ROA", score: roaScore(roa), weight: 25 });
  if (eps !== null) parts.push({ label: "EPS", score: epsScore(eps), weight: 30 });
  if (parts.length === 0) {
    return {
      key: "profitability",
      label: FUNDAMENTAL_SCORE_LABELS.profitability,
      score: null,
      weight: FUNDAMENTAL_SCORE_WEIGHTS.profitability,
      note: "No stored ROE, ROA or EPS; profitability cannot be scored.",
    };
  }
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
  );
  const used = parts.map((part) => part.label).join(" + ");
  return {
    key: "profitability",
    label: FUNDAMENTAL_SCORE_LABELS.profitability,
    score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS.profitability,
    note: `Rule-based thresholds on stored ${used}${parts.length < 3 ? " (remaining inputs not stored; not treated as zero)" : ""}.`,
  };
}

function growthComponent(prep: PreparedCompany): FundamentalScoreComponent {
  if (!prep.growth.available || prep.growth.epsGrowthPct === null) {
    return {
      key: "growth",
      label: FUNDAMENTAL_SCORE_LABELS.growth,
      score: null,
      weight: FUNDAMENTAL_SCORE_WEIGHTS.growth,
      note: prep.growth.basis,
    };
  }
  const epsScoreValue = growthPctScore(prep.growth.epsGrowthPct);
  if (prep.growth.netProfitGrowthPct === null) {
    return {
      key: "growth",
      label: FUNDAMENTAL_SCORE_LABELS.growth,
      score: epsScoreValue,
      weight: FUNDAMENTAL_SCORE_WEIGHTS.growth,
      note: `Rule-based band on derived FY082-083 → FY083-084 EPS growth (${prep.growth.epsGrowthPct}%); net-profit growth unavailable. Historical, not a forecast.`,
    };
  }
  const netScore = growthPctScore(prep.growth.netProfitGrowthPct);
  const score = Math.round(epsScoreValue * 0.6 + netScore * 0.4);
  return {
    key: "growth",
    label: FUNDAMENTAL_SCORE_LABELS.growth,
    score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS.growth,
    note: `Rule-based bands on derived FY082-083 → FY083-084 EPS growth (${prep.growth.epsGrowthPct}%) and ${prep.growth.netProfitDerived ? "EPS × shares proxy " : ""}net-profit growth (${prep.growth.netProfitGrowthPct}%). Historical, not a forecast.`,
  };
}

function balanceSheetComponent(
  prep: PreparedCompany,
  sectorPb: number | null,
): FundamentalScoreComponent {
  const bvps = prep.facts.bvps?.value ?? null;
  const pb = prep.facts.pb?.value ?? null;
  const equityRatio = prep.statement.equityRatio;
  const parts: Array<{ label: string; score: number; weight: number }> = [];
  if (bvps !== null) {
    const score = bvps > 0 ? 75 : bvps === 0 ? 40 : 5;
    parts.push({ label: "book value per share", score, weight: 40 });
  }
  if (pb !== null) {
    const score =
      sectorPb !== null && sectorPb > 0
        ? relativeMultipleScore(pb / sectorPb)
        : absolutePbScore(pb);
    parts.push({
      label: sectorPb !== null ? "P/B vs sector median P/B" : "P/B absolute band",
      score,
      weight: 35,
    });
  }
  if (equityRatio !== null) {
    parts.push({ label: "statement equity/assets", score: equityRatioScore(equityRatio), weight: 25 });
  }
  if (parts.length === 0) {
    return {
      key: "balance-sheet",
      label: FUNDAMENTAL_SCORE_LABELS["balance-sheet"],
      score: null,
      weight: FUNDAMENTAL_SCORE_WEIGHTS["balance-sheet"],
      note: "No stored book value, P/B or statement equity/assets; balance-sheet score unavailable.",
    };
  }
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
  );
  return {
    key: "balance-sheet",
    label: FUNDAMENTAL_SCORE_LABELS["balance-sheet"],
    score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS["balance-sheet"],
    note: `Rule-based bands on stored ${parts.map((part) => part.label).join(", ")}${parts.length < 3 ? " (missing inputs excluded, not zero-filled)" : ""}; no cash-flow statement.`,
  };
}

function dividendBonusComponent(prep: PreparedCompany): FundamentalScoreComponent {
  const dividendPercent = prep.dividend.percent;
  const bonusPercent = prep.bonus.percent;
  const parts: Array<{ label: string; score: number; weight: number }> = [];
  if (dividendPercent !== null) {
    parts.push({ label: "cash dividend %", score: dividendScore(dividendPercent), weight: 65 });
  }
  if (bonusPercent !== null) {
    parts.push({ label: "bonus share %", score: bonusPercentScore(bonusPercent), weight: 35 });
  }
  if (parts.length === 0) {
    return {
      key: "dividend-bonus",
      label: FUNDAMENTAL_SCORE_LABELS["dividend-bonus"],
      score: null,
      weight: FUNDAMENTAL_SCORE_WEIGHTS["dividend-bonus"],
      note: "No stored dividend % or bonus %; dividend/bonus score unavailable (no forward dividend estimates).",
    };
  }
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
  );
  return {
    key: "dividend-bonus",
    label: FUNDAMENTAL_SCORE_LABELS["dividend-bonus"],
    score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS["dividend-bonus"],
    note: `Rule-based bands on stored ${parts.map((part) => part.label).join(" and ")}${parts.length < 2 ? " (the other input is not stored; not treated as zero)" : ""}. Bonus capacity is derived, not a forecast.`,
  };
}

function financialHealthComponent(prep: PreparedCompany): FundamentalScoreComponent {
  const statement = prep.statement;
  const parts: Array<{ label: string; score: number; weight: number }> = [];
  if (statement.npl !== null) {
    parts.push({ label: "NPL %", score: nplScore(statement.npl.value), weight: 25 });
  }
  if (statement.currentRatio !== null) {
    parts.push({
      label: "current ratio",
      score: currentRatioScore(statement.currentRatio.value),
      weight: 20,
    });
  }
  if (statement.equityRatio !== null) {
    parts.push({
      label: "equity/assets",
      score: equityRatioScore(statement.equityRatio),
      weight: 20,
    });
  }
  if (statement.netProfit !== null) {
    const score = statement.netProfit.value > 0 ? 72 : statement.netProfit.value === 0 ? 45 : 15;
    parts.push({ label: "statement profit", score, weight: 20 });
  }
  if (statement.leverage !== null && statement.leverageSource === "borrowings") {
    parts.push({ label: "borrowings/assets", score: leverageScore(statement.leverage), weight: 15 });
  }
  if (parts.length === 0) {
    return {
      key: "financial-health",
      label: FUNDAMENTAL_SCORE_LABELS["financial-health"],
      score: null,
      weight: FUNDAMENTAL_SCORE_WEIGHTS["financial-health"],
      note: "No observed statement health metrics (NPL, current ratio, equity/assets, profit, borrowings); financial health unavailable. No cash-flow statement is stored.",
    };
  }
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  const score = Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
  );
  return {
    key: "financial-health",
    label: FUNDAMENTAL_SCORE_LABELS["financial-health"],
    score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS["financial-health"],
    note: `Rule-based bands on observed statement inputs: ${parts.map((part) => part.label).join(", ")}${prep.statementPeriod ? ` (${prep.statementPeriod})` : ""}; no cash-flow statement.`,
  };
}

// ---------------------------------------------------------------------------
// Valuation, fair-value band and MOAT proxy
// ---------------------------------------------------------------------------

interface ComputedValuation {
  label: ValuationLabel;
  pe: number | null;
  pb: number | null;
  roe: number | null;
  eps: number | null;
  sectorPe: number | null;
  sectorPb: number | null;
  fairValueLow: number | null;
  fairValueHigh: number | null;
  fairValueNote: string;
  score: number | null;
  note: string;
}

function computeValuation(
  prep: PreparedCompany,
  sectorPe: number | null,
  sectorPb: number | null,
): ComputedValuation {
  const pe = prep.facts.pe !== null && prep.facts.pe.value > 0 ? prep.facts.pe.value : null;
  const pb = prep.facts.pb !== null && prep.facts.pb.value > 0 ? prep.facts.pb.value : null;
  const eps = prep.facts.eps?.value ?? null;
  const bvps = prep.facts.bvps?.value ?? null;
  const roe = prep.facts.roe?.value ?? null;
  const spPe = sectorPe !== null && sectorPe > 0 ? sectorPe : null;
  const spPb = sectorPb !== null && sectorPb > 0 ? sectorPb : null;

  const anchors: Array<{ method: "pe" | "pb"; value: number; text: string }> = [];
  if (pe !== null && eps !== null && eps > 0 && spPe !== null) {
    const value = round(spPe * eps, 2);
    anchors.push({
      method: "pe",
      value,
      text: `sector median P/E ${round(spPe, 2)} × EPS ${round(eps, 2)} = ${value}`,
    });
  }
  if (pb !== null && bvps !== null && bvps > 0 && spPb !== null) {
    const value = round(spPb * bvps, 2);
    anchors.push({
      method: "pb",
      value,
      text: `sector median P/B ${round(spPb, 2)} × BVPS ${round(bvps, 2)} = ${value}`,
    });
  }
  const anchorValues = anchors.map((anchor) => anchor.value);
  const fairValueLow = anchorValues.length > 0 ? round2OrNull(Math.min(...anchorValues)) : null;
  const fairValueHigh = anchorValues.length > 0 ? round2OrNull(Math.max(...anchorValues)) : null;
  let fairValueNote: string;
  if (anchors.length === 0) {
    fairValueNote =
      "No positive stored EPS/BVPS paired with a positive stored sector median P/E/P/B; fair-value band unavailable.";
  } else if (anchors.length === 1) {
    fairValueNote = `Single anchor only: ${anchors[0]!.text}. The other sector multiple or input is unavailable. Indicative only — not a target or forecast.`;
  } else {
    fairValueNote = `Indicative band: ${anchors[0]!.text} and ${anchors[1]!.text}. Derived from stored sector medians only — not a target or forecast.`;
  }

  const relativeParts: Array<{ label: string; ratio: number; weight: number }> = [];
  if (pe !== null && spPe !== null) {
    relativeParts.push({ label: "P/E", ratio: pe / spPe, weight: 55 });
  }
  if (pb !== null && spPb !== null) {
    relativeParts.push({ label: "P/B", ratio: pb / spPb, weight: 45 });
  }

  let label: ValuationLabel = "Unknown";
  let score: number | null = null;
  let note: string;

  if (relativeParts.length > 0) {
    const totalWeight = relativeParts.reduce((sum, part) => sum + part.weight, 0);
    const avgRatio =
      relativeParts.reduce((sum, part) => sum + part.ratio * part.weight, 0) / totalWeight;
    label = avgRatio <= 0.85 ? "Undervalued" : avgRatio <= 1.15 ? "Fair" : "Overvalued";
    score = Math.round(
      relativeParts.reduce(
        (sum, part) => sum + relativeMultipleScore(part.ratio) * part.weight,
        0,
      ) / totalWeight,
    );
    const comparisons = relativeParts
      .map((part) => {
        const value = part.label === "P/E" ? pe : pb;
        const sectorValue = part.label === "P/E" ? spPe : spPb;
        return `${part.label} ${round(value ?? 0, 2)} vs sector median ${round(sectorValue ?? 0, 2)}`;
      })
      .join("; ");
    note = `Rule-based relative valuation vs stored ${prep.sector} sector medians: ${comparisons} → ${label}.${anchors.length > 0 ? ` Indicative fair-value band ${fairValueLow}–${fairValueHigh} (not a target).` : ""}`;
  } else if (pe !== null || pb !== null) {
    const parts: Array<{ label: string; score: number; sign: number; weight: number }> = [];
    if (pe !== null) {
      parts.push({
        label: "P/E",
        score: absolutePeScore(pe),
        sign: pe <= 15 ? -1 : pe <= 30 ? 0 : 1,
        weight: 55,
      });
    }
    if (pb !== null) {
      parts.push({
        label: "P/B",
        score: absolutePbScore(pb),
        sign: pb <= 1.5 ? -1 : pb <= 4 ? 0 : 1,
        weight: 45,
      });
    }
    const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
    score = Math.round(
      parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
    );
    const avgSign =
      parts.reduce((sum, part) => sum + part.sign * part.weight, 0) / totalWeight;
    label = avgSign <= -0.5 ? "Undervalued" : avgSign >= 0.5 ? "Overvalued" : "Fair";
    note = `Rule-based absolute bands (no positive stored sector median for the available multiple): ${parts.map((part) => part.label).join(" and ")} → ${label}.${anchors.length > 0 ? ` Indicative fair-value band ${fairValueLow}–${fairValueHigh} (not a target).` : ""}`;
  } else {
    note =
      "Valuation Unknown: no positive stored P/E or P/B is available (non-positive or missing multiples are not treated as cheap).";
  }

  return {
    label,
    pe,
    pb,
    roe,
    eps,
    sectorPe: spPe,
    sectorPb: spPb,
    fairValueLow,
    fairValueHigh,
    fairValueNote,
    score,
    note,
  };
}

function moatProxyScore(
  profitability: FundamentalScoreComponent,
  balanceSheet: FundamentalScoreComponent,
): number | null {
  const parts: Array<{ score: number; weight: number }> = [];
  if (profitability.score !== null) parts.push({ score: profitability.score, weight: 60 });
  if (balanceSheet.score !== null) parts.push({ score: balanceSheet.score, weight: 40 });
  if (parts.length === 0) return null;
  const totalWeight = parts.reduce((sum, part) => sum + part.weight, 0);
  return Math.round(
    parts.reduce((sum, part) => sum + part.score * part.weight, 0) / totalWeight,
  );
}

// ---------------------------------------------------------------------------
// Flags and red flags
// ---------------------------------------------------------------------------

function buildRedFlags(
  prep: PreparedCompany,
  valuation: ComputedValuation,
  growth: FundamentalGrowth,
): FundamentalRedFlag[] {
  const flags: FundamentalRedFlag[] = [];
  const add = (id: string, label: string, tone: FundamentalRedFlagTone, detail: string): void => {
    flags.push({ id, label, tone, detail });
  };
  const epsFact = prep.facts.eps;
  const eps = epsFact?.value ?? null;
  if (eps !== null && eps < 0) {
    add(
      "negative-eps",
      "Negative EPS",
      "bad",
      `Stored EPS is negative (${round(eps, 2)}) from ${epsFact?.key ?? "eps"} (${epsFact?.period ?? "stored period"}).`,
    );
  }
  const bvps = prep.facts.bvps;
  if (bvps !== null && bvps.value < 0) {
    add(
      "negative-book-value",
      "Negative book value",
      "bad",
      `Stored book value per share is negative (${round(bvps.value, 2)}) from ${bvps.key} (${bvps.period}).`,
    );
  }
  const statement = prep.statement;
  if (statement.netProfit && statement.netProfit.value < 0) {
    add(
      "loss-making",
      "Statement loss",
      "bad",
      `Latest stored statement shows a negative profit (${round(statement.netProfit.value, 2)} Rs '000) at ${statement.netProfit.key} (${statement.netProfit.period}).`,
    );
  }
  if (statement.totalEquity && statement.totalEquity.value <= 0) {
    add(
      "negative-equity",
      "Non-positive total equity",
      "bad",
      `Stored statement total equity is ${round(statement.totalEquity.value, 2)} Rs '000 at ${statement.totalEquity.key} (${statement.totalEquity.period}).`,
    );
  }
  const npl = statement.npl;
  if (npl !== null && npl.value > 10) {
    add(
      "high-npl",
      "High NPL",
      "bad",
      `Stored NPL is ${round(npl.value, 2)}% at ${npl.key} (${npl.period}); alert threshold is >10%.`,
    );
  } else if (npl !== null && npl.value > 5) {
    add(
      "elevated-npl",
      "Elevated NPL",
      "warn",
      `Stored NPL is ${round(npl.value, 2)}% at ${npl.key} (${npl.period}); warn threshold is >5%.`,
    );
  }
  if (growth.available && growth.epsGrowthPct !== null) {
    if (growth.epsGrowthPct <= -50) {
      add(
        "severe-earnings-decline",
        "Severe FY EPS decline",
        "bad",
        `Derived FY082-083 → FY083-084 EPS growth is ${growth.epsGrowthPct}% from stored ratio snapshots.`,
      );
    } else if (growth.epsGrowthPct <= -25) {
      add(
        "earnings-decline",
        "FY EPS decline",
        "warn",
        `Derived FY082-083 → FY083-084 EPS growth is ${growth.epsGrowthPct}% from stored ratio snapshots.`,
      );
    }
  }
  if (statement.leverage !== null && statement.leverageSource === "borrowings") {
    if (statement.leverage > 1) {
      add(
        "high-leverage",
        "Borrowings exceed assets",
        "bad",
        `Stored borrowings ÷ total assets is ${round(statement.leverage, 2)} (${statement.leverageBasis ?? "derived"}).`,
      );
    } else if (statement.leverage > 0.5) {
      add(
        "elevated-leverage",
        "Elevated borrowings",
        "warn",
        `Stored borrowings ÷ total assets is ${round(statement.leverage, 2)} (${statement.leverageBasis ?? "derived"}); warn threshold is >0.50.`,
      );
    }
  }
  if (statement.currentRatio !== null) {
    if (statement.currentRatio.value < 0.5) {
      add(
        "low-current-ratio",
        "Very low current ratio",
        "bad",
        `Stored current ratio is ${round(statement.currentRatio.value, 2)} at ${statement.currentRatio.key} (${statement.currentRatio.period}).`,
      );
    } else if (statement.currentRatio.value < 1) {
      add(
        "current-ratio-below-one",
        "Current ratio below 1",
        "warn",
        `Stored current ratio is ${round(statement.currentRatio.value, 2)} at ${statement.currentRatio.key} (${statement.currentRatio.period}).`,
      );
    }
  }
  if (valuation.pe !== null) {
    const sectorPe = valuation.sectorPe;
    if (valuation.pe > 60 || (sectorPe !== null && valuation.pe > sectorPe * 3)) {
      add(
        "elevated-valuation",
        "Elevated P/E",
        "warn",
        `Stored P/E ${round(valuation.pe, 2)}${sectorPe !== null ? ` vs sector median ${round(sectorPe, 2)}` : ""}; rule threshold is >60 or >3× sector median.`,
      );
    }
  }
  if (valuation.label === "Overvalued") {
    add(
      "overvalued-valuation",
      "Overvalued label",
      "warn",
      valuation.note,
    );
  }
  flags.sort((a, b) => {
    if (a.tone !== b.tone) return a.tone === "bad" ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
  return flags;
}

function buildFlags(
  prep: PreparedCompany,
  valuation: ComputedValuation,
  growth: FundamentalGrowth,
  redFlags: readonly FundamentalRedFlag[],
  score: number | null,
  rating: FundamentalRating,
  coverage: number,
): FundamentalFlag[] {
  const map = new Map<string, FundamentalFlag>();
  const set = (id: string, label: string, tone: FundamentalFlagTone): void => {
    if (!map.has(id)) map.set(id, { id, label, tone });
  };
  for (const flag of redFlags) set(flag.id, flag.label, flag.tone);

  const eps = prep.facts.eps?.value ?? null;
  const profit = prep.statement.netProfit?.value ?? null;
  if ((eps !== null && eps > 0) || (profit !== null && profit > 0)) {
    set("profitable-earnings", "Positive stored earnings", "good");
  }
  const roe = prep.facts.roe?.value ?? null;
  if (roe !== null && roe >= 15) set("high-roe", `ROE ${round(roe, 2)}% (stored)`, "good");
  const npl = prep.statement.npl?.value ?? null;
  if (npl !== null && npl <= 2) set("low-npl", `NPL ${round(npl, 2)}% (stored)`, "good");
  if (growth.available && growth.epsGrowthPct !== null) {
    if (growth.epsGrowthPct > 0) {
      set(
        "fy-eps-growth",
        `FY EPS growth ${growth.epsGrowthPct}% (derived)`,
        "good",
      );
    } else if (growth.epsGrowthPct < 0 && !map.has("earnings-decline") && !map.has("severe-earnings-decline")) {
      set("fy-eps-decline", `FY EPS declined ${growth.epsGrowthPct}% (derived)`, "warn");
    }
  }
  if (prep.dividend.percent !== null) {
    if (prep.dividend.percent > 0) {
      set(
        "dividend-payer",
        `Cash dividend ${round(prep.dividend.percent, 2)}% of paid-up${prep.dividend.yieldPct !== null ? ` (yield ${prep.dividend.yieldPct}%)` : ""}`,
        "good",
      );
    } else {
      set("no-dividend", "Stored cash dividend is 0%", "info");
    }
  }
  if (prep.bonus.percent !== null && prep.bonus.percent > 0) {
    set("bonus-history", `Stored bonus share ${round(prep.bonus.percent, 2)}%`, "info");
  }
  if (prep.bonus.capacity !== "Unknown") {
    set(
      "bonus-capacity",
      `Bonus capacity ${prep.bonus.capacity} (derived, not a forecast)`,
      prep.bonus.capacity === "High" ? "good" : "info",
    );
  }
  if (valuation.label === "Undervalued") {
    set("undervalued", "Undervalued vs stored sector multiples/bands (indicative)", "good");
  }
  if (prep.statement.leverage !== null && prep.statement.leverage <= 0.25) {
    set(
      "low-debt",
      `Low stored leverage ${round(prep.statement.leverage, 2)}× (statement, ${prep.statement.leverageSource === "borrowings" ? "borrowings/assets" : "liabilities/assets"})`,
      "good",
    );
  }
  if (prep.statementAvailable) {
    set(
      "statement-stored",
      `Quarterly statement stored${prep.statementPeriod ? ` (${prep.statementPeriod})` : ""}`,
      "info",
    );
  } else {
    set("statement-missing", "No quarterly statement stored", "info");
  }
  if (!growth.available) {
    set("fy-pair-unavailable", "No comparable FY pair stored; growth unavailable", "info");
  }
  if (score === null) {
    set(
      "unrated",
      `Unrated: coverage ${Math.round(coverage * 100)}% below rating gate (${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥${FUNDAMENTAL_MIN_SCORE_COMPONENTS} components)`,
      "info",
    );
  } else {
    set("rating", `${rating} (${score}/100)`, score >= 65 ? "good" : score < 30 ? "bad" : "info");
  }
  const flags = [...map.values()];
  const order: Record<FundamentalFlagTone, number> = { bad: 0, warn: 1, good: 2, info: 3 };
  flags.sort((a, b) => {
    if (a.tone !== b.tone) return order[a.tone] - order[b.tone];
    return a.id.localeCompare(b.id);
  });
  return flags;
}

// ---------------------------------------------------------------------------
// Finalisation
// ---------------------------------------------------------------------------

interface FinalizedCompany {
  prep: PreparedCompany;
  summary: FundamentalCompany;
  redFlags: FundamentalRedFlag[];
  valuation: ComputedValuation;
  components: Record<FundamentalScoreKey, FundamentalScoreComponent>;
  scores: FundamentalCompanyScores;
  coverage: number;
  score: number | null;
  rating: FundamentalRating;
  moatScore: number | null;
  hasAnyData: boolean;
  valuationScore: number | null;
}

function finalizeCompany(
  prep: PreparedCompany,
  sectorMedians: ReadonlyMap<string, FundamentalSectorMedian>,
): FinalizedCompany {
  const medians = sectorMedians.get(prep.sector) ?? null;
  const sectorPe = medians?.medianPe ?? null;
  const sectorPb = medians?.medianPb ?? null;
  const valuation = computeValuation(prep, sectorPe, sectorPb);
  const profitability = profitabilityComponent(prep);
  const growthComp = growthComponent(prep);
  const balanceSheet = balanceSheetComponent(prep, sectorPb);
  const dividendBonus = dividendBonusComponent(prep);
  const financialHealth = financialHealthComponent(prep);

  const valuationComp: FundamentalScoreComponent = {
    key: "valuation",
    label: FUNDAMENTAL_SCORE_LABELS.valuation,
    score: valuation.score,
    weight: FUNDAMENTAL_SCORE_WEIGHTS.valuation,
    note:
      valuation.score === null
        ? valuation.note
        : `${valuation.note} Fair value band is indicative sector-multiple arithmetic only, not a target.`,
  };

  const components: Record<FundamentalScoreKey, FundamentalScoreComponent> = {
    profitability,
    growth: growthComp,
    "balance-sheet": balanceSheet,
    valuation: valuationComp,
    "dividend-bonus": dividendBonus,
    "financial-health": financialHealth,
  };

  const checks = [
    prep.facts.eps !== null,
    prep.peStored,
    prep.facts.bvps !== null,
    prep.pbStored,
    prep.facts.roe !== null,
    prep.facts.roa !== null,
    prep.dividend.percent !== null,
    prep.bonus.percent !== null,
    prep.statementAvailable,
    prep.growth.available,
  ];
  const coverage = round(
    checks.filter((present) => present).length / checks.length,
    2,
  );
  const availableComponents = Object.values(components).filter(
    (component) => component.score !== null,
  );
  let score: number | null = null;
  if (
    coverage >= FUNDAMENTAL_MIN_SCORE_COVERAGE &&
    availableComponents.length >= FUNDAMENTAL_MIN_SCORE_COMPONENTS
  ) {
    const totalWeight = availableComponents.reduce(
      (sum, component) => sum + component.weight,
      0,
    );
    const weighted = availableComponents.reduce(
      (sum, component) => sum + (component.score ?? 0) * component.weight,
      0,
    );
    score = Math.round(clamp(weighted / totalWeight, 0, 100));
  }
  const rating = ratingForScore(score);
  const redFlags = buildRedFlags(prep, valuation, prep.growth);
  const flags = buildFlags(prep, valuation, prep.growth, redFlags, score, rating, coverage);
  const moatScore = moatProxyScore(profitability, balanceSheet);

  const scores: FundamentalCompanyScores = {
    profitability: profitability.score,
    growth: growthComp.score,
    balanceSheet: balanceSheet.score,
    valuation: valuationComp.score,
    dividendBonus: dividendBonus.score,
    financialHealth: financialHealth.score,
  };

  const marketCapFact = prep.facts.marketCap;
  const companyMarketCap = finiteNumber(prep.data.marketCap);
  const shares = prep.facts.shares?.value ?? null;
  const marketCap =
    marketCapFact !== null && marketCapFact.value > 0
      ? round(marketCapFact.value, 2)
      : companyMarketCap !== null && companyMarketCap > 0
        ? round(companyMarketCap, 2)
        : shares !== null && shares > 0 && prep.price !== null && prep.price > 0
          ? round(shares * prep.price, 2)
          : null;

  const summary: FundamentalCompany = {
    symbol: prep.symbol,
    name: prep.name,
    sector: prep.sector,
    price: roundNullable(prep.price, 2),
    marketCap,
    fundamentalScore: score,
    rating,
    coverage,
    scores,
    valuation: {
      label: valuation.label,
      pe: roundNullable(valuation.pe, 2),
      pb: roundNullable(valuation.pb, 2),
      roe: roundNullable(valuation.roe, 2),
      eps: roundNullable(valuation.eps, 2),
      sectorPe: roundNullable(valuation.sectorPe, 2),
      sectorPb: roundNullable(valuation.sectorPb, 2),
      fairValueLow: roundNullable(valuation.fairValueLow, 2),
      fairValueHigh: roundNullable(valuation.fairValueHigh, 2),
      note: valuation.note,
    },
    growth: {
      available: prep.growth.available,
      epsGrowthPct: roundNullable(prep.growth.epsGrowthPct, 2),
      netProfitGrowthPct: roundNullable(prep.growth.netProfitGrowthPct, 2),
      basis: prep.growth.basis,
    },
    dividend: {
      percent: roundNullable(prep.dividend.percent, 2),
      yieldPct: roundNullable(prep.dividend.yieldPct, 2),
    },
    bonus: {
      percent: roundNullable(prep.bonus.percent, 2),
      capacity: prep.bonus.capacity,
      basis: prep.bonus.basis,
    },
    flags,
  };

  return {
    prep,
    summary,
    redFlags,
    valuation,
    components,
    scores,
    coverage,
    score,
    rating,
    moatScore,
    hasAnyData: prep.hasAnyData,
    valuationScore: valuation.score,
  };
}

// ---------------------------------------------------------------------------
// Finder lists and rankings
// ---------------------------------------------------------------------------

interface FinderDef {
  id: FundamentalFinderId;
  title: string;
  description: string;
}

interface RankingDef {
  id: FundamentalRankingId;
  title: string;
  description: string;
}

export const FUNDAMENTAL_FINDER_DEFS: readonly FinderDef[] = [
  {
    id: "fundamentally-strong",
    title: "Fundamentally Strong",
    description:
      "Rule-based weighted fundamental score of 65 or above (Strong, Very Strong or Excellent) from stored inputs only.",
  },
  {
    id: "high-growth",
    title: "High Growth",
    description:
      "Derived FY082-083 → FY083-084 EPS growth of 15% or more from stored comparable ratio pairs; historical, not a forecast.",
  },
  {
    id: "consistent-profit",
    title: "Consistent Profit",
    description:
      "Positive stored EPS in both FY082-083 and FY083-084 ratio snapshots (only two stored FY periods; no multi-year history).",
  },
  {
    id: "high-eps",
    title: "High EPS",
    description:
      "Stored EPS of Rs 10 or more; displayed EPS may be part-year because the source labels a quarter.",
  },
  {
    id: "high-roe",
    title: "High ROE",
    description:
      "Stored ROE of 15% or more from the ratio or latest quarterly statement (statement ROE is not annualised by this app).",
  },
  {
    id: "undervalued",
    title: "Undervalued (Indicative)",
    description:
      "Rule-based valuation label Undervalued vs stored sector median multiples or absolute bands; indicative only, not a target.",
  },
  {
    id: "dividend-potential",
    title: "Dividend Potential",
    description:
      "Positive stored cash dividend % of paid-up from ratios or corporate actions; no forward dividend estimates.",
  },
  {
    id: "bonus-capacity",
    title: "Bonus Capacity (Derived)",
    description:
      "Derived bonus capacity High or Medium from stored statement reserves/paid-up or bonus history; capacity label, not a forecast.",
  },
  {
    id: "low-debt",
    title: "Low Debt",
    description:
      "Stored statement borrowings ÷ total assets (or total liabilities ÷ total assets when borrowings are not stored) of 50% or less.",
  },
  {
    id: "strong-cash-flow",
    title: "Strong Cash Flow",
    description:
      "Requires a cash-flow statement, which is not stored in the free-source feed.",
  },
  {
    id: "strong-management",
    title: "Strong Management",
    description:
      "Requires management/governance data, which is not stored in the free-source feed.",
  },
  {
    id: "financially-distressed",
    title: "Financially Distressed",
    description:
      "One or more bad red flags from stored ratios/statements (negative EPS/profit/equity/book value, NPL >10%, severe FY EPS decline, borrowings > assets, current ratio <0.5).",
  },
  {
    id: "overvalued",
    title: "Overvalued (Indicative)",
    description:
      "Rule-based valuation label Overvalued vs stored sector median multiples or absolute bands; indicative only.",
  },
  {
    id: "turnaround",
    title: "Turnaround (Bounded)",
    description:
      "Loss/zero-base FY082-083 EPS improving in FY083-084 from stored ratio pairs; bounded to stored FY pairs, no multi-year history.",
  },
  {
    id: "sector-leaders",
    title: "Sector Leaders",
    description:
      "Top derived fundamental score per stored sector among active equities; no official sector classification or index is stored.",
  },
] as const;

export const FUNDAMENTAL_RANKING_DEFS: readonly RankingDef[] = [
  {
    id: "best-fundamental",
    title: "Best Fundamental",
    description:
      "Active equities sorted by the rule-based weighted fundamental score (only rated symbols; coverage gate applies).",
  },
  {
    id: "best-growth",
    title: "Best Growth",
    description:
      "Derived FY082-083 → FY083-084 EPS growth ranking over stored comparable ratio pairs; historical, not a forecast.",
  },
  {
    id: "best-value",
    title: "Best Value",
    description:
      "Indicative valuation score ranking vs stored sector medians/absolute rule bands; positive P/E or P/B required.",
  },
  {
    id: "best-dividend",
    title: "Best Dividend",
    description:
      "Stored cash dividend % of paid-up ranking; no forward dividend estimates.",
  },
  {
    id: "best-bonus-potential",
    title: "Best Bonus Potential (Derived)",
    description:
      "Derived bonus capacity ranking (High → None) from stored statement reserves/paid-up or bonus history; not a forecast.",
  },
  {
    id: "best-cash-flow",
    title: "Best Cash Flow",
    description:
      "Requires a cash-flow statement, which is not stored in the free-source feed.",
  },
  {
    id: "best-financial-health",
    title: "Best Financial Health",
    description:
      "Rule-based financial-health score from observed statement metrics (NPL, current ratio, equity/assets, profit, borrowings); no cash-flow statement.",
  },
  {
    id: "best-sector-leaders",
    title: "Best Sector Leaders",
    description:
      "Top rated active equity per stored sector ordered by derived fundamental score.",
  },
  {
    id: "turnaround",
    title: "Turnaround",
    description:
      "Loss/zero-base FY082-083 EPS improving in FY083-084 from stored ratio pairs; bounded to stored FY pairs.",
  },
  {
    id: "financial-warning",
    title: "Financial Warning",
    description:
      "Symbols with stored red flags or Weak/Very Weak ratings, ordered by rule-based severity; no management/governance or cash-flow data.",
  },
] as const;

function buildCoverageList<Id extends string>(
  id: Id,
  title: string,
  description: string,
  symbols: string[],
  covered: number,
  total: number,
  partialReason: string,
  unavailableReason: string,
  forcePartial = false,
): {
  id: Id;
  title: string;
  description: string;
  status: CoverageStatus;
  reason: string | null;
  symbols: string[];
  count: number;
} {
  let status: CoverageStatus;
  let reason: string | null;
  if (total <= 0 || covered <= 0) {
    status = "unavailable";
    reason = unavailableReason;
  } else if (covered < total || forcePartial) {
    status = "partial";
    reason = partialReason;
  } else {
    status = "computed";
    reason = null;
  }
  return { id, title, description, status, reason, symbols, count: symbols.length };
}

function sortSymbolsByScore(finalized: readonly FinalizedCompany[]): string[] {
  return [...finalized]
    .sort(
      (a, b) =>
        (b.summary.fundamentalScore ?? -1) - (a.summary.fundamentalScore ?? -1) ||
        a.prep.symbol.localeCompare(b.prep.symbol),
    )
    .map((company) => company.prep.symbol);
}

function sectorLeadersList(
  finalized: readonly FinalizedCompany[],
  sectorMedians: readonly FundamentalSectorMedian[],
): { symbols: string[]; covered: number; total: number; leaders: FinalizedCompany[] } {
  const bySector = new Map<string, FinalizedCompany[]>();
  for (const company of finalized) {
    const list = bySector.get(company.prep.sector) ?? [];
    list.push(company);
    bySector.set(company.prep.sector, list);
  }
  const leaders: FinalizedCompany[] = [];
  for (const sector of sectorMedians) {
    const list = (bySector.get(sector.name) ?? []).filter(
      (company) => company.summary.fundamentalScore !== null,
    );
    if (list.length === 0) continue;
    list.sort(
      (a, b) =>
        (b.summary.fundamentalScore ?? -1) - (a.summary.fundamentalScore ?? -1) ||
        a.prep.symbol.localeCompare(b.prep.symbol),
    );
    leaders.push(list[0]!);
  }
  leaders.sort(
    (a, b) =>
      (b.summary.fundamentalScore ?? -1) - (a.summary.fundamentalScore ?? -1) ||
      a.prep.symbol.localeCompare(b.prep.symbol),
  );
  return {
    symbols: leaders.map((company) => company.prep.symbol),
    covered: leaders.length,
    total: sectorMedians.length,
    leaders,
  };
}

function buildFinders(
  finalized: readonly FinalizedCompany[],
  sectorMedians: readonly FundamentalSectorMedian[],
): FundamentalFinderList[] {
  const total = finalized.length;
  const rated = finalized.filter((company) => company.summary.fundamentalScore !== null);
  const epsAvailable = finalized.filter((company) => company.prep.facts.eps !== null);
  const roeAvailable = finalized.filter((company) => company.prep.facts.roe !== null);
  const rawFyPairs = finalized.filter((company) => company.prep.fyRaw !== null);
  const growthComparable = finalized.filter(
    (company) =>
      company.prep.growth.available && company.prep.growth.epsGrowthPct !== null,
  );
  const valuationEvaluable = finalized.filter((company) => company.valuationScore !== null);
  const dividendKnown = finalized.filter((company) => company.prep.dividend.percent !== null);
  const capacityKnown = finalized.filter((company) => company.prep.bonus.capacity !== "Unknown");
  const leverageKnown = finalized.filter((company) => company.prep.statement.leverage !== null);
  const flagsEvaluated = finalized.filter((company) => company.prep.hasAnyData);
  const leaders = sectorLeadersList(finalized, sectorMedians);

  const results: FundamentalFinderList[] = [];

  for (const def of FUNDAMENTAL_FINDER_DEFS) {
    let symbols: string[] = [];
    let covered = 0;
    let coverageTotal = total;
    let forcePartial = false;
    let partialReason = "";
    let unavailableReason = "No active equities are stored in this provider namespace.";
    let forcedUnavailable: string | null = null;

    switch (def.id) {
      case "fundamentally-strong": {
        covered = rated.length;
        symbols = sortSymbolsByScore(
          rated.filter((company) => (company.summary.fundamentalScore ?? -1) >= 65),
        );
        partialReason = `Rating requires coverage ≥ ${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥ ${FUNDAMENTAL_MIN_SCORE_COMPONENTS} score components; ${rated.length} of ${total} active equities are rated.`;
        unavailableReason =
          "No active equity has enough stored fundamental inputs to reach a rating.";
        break;
      }
      case "high-growth": {
        covered = growthComparable.length;
        forcePartial = true;
        symbols = [...growthComparable]
          .filter((company) => (company.prep.growth.epsGrowthPct ?? -Infinity) >= 15)
          .sort(
            (a, b) =>
              (b.prep.growth.epsGrowthPct ?? -Infinity) -
                (a.prep.growth.epsGrowthPct ?? -Infinity) ||
              (b.prep.growth.netProfitGrowthPct ?? -Infinity) -
                (a.prep.growth.netProfitGrowthPct ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Bounded to ${growthComparable.length} active equities with comparable FY082-083 → FY083-084 ratio pairs (of ${total}); derived growth, not a forecast.`;
        unavailableReason =
          rawFyPairs.length > 0
            ? "FY pairs are stored but none has a positive FY082-083 EPS base for comparable growth; growth unavailable."
            : "No FY082-083 → FY083-084 ratio pairs are stored for any active equity; growth unavailable.";
        break;
      }
      case "consistent-profit": {
        covered = rawFyPairs.length;
        forcePartial = true;
        symbols = sortSymbolsByScore(
          rawFyPairs.filter(
            (company) =>
              (company.prep.fyRaw?.oldEps ?? -Infinity) > 0 &&
              (company.prep.fyRaw?.newEps ?? -Infinity) > 0,
          ),
        );
        partialReason = `Checked only stored FY082-083 → FY083-084 EPS pairs (${rawFyPairs.length} of ${total} active equities); no multi-year audited history.`;
        unavailableReason =
          "No symbol has both FY082-083 and FY083-084 EPS stored; consistent profit cannot be evaluated (no multi-year history).";
        break;
      }
      case "high-eps": {
        covered = epsAvailable.length;
        symbols = [...epsAvailable]
          .filter((company) => (company.prep.facts.eps?.value ?? -Infinity) >= 10)
          .sort(
            (a, b) =>
              (b.prep.facts.eps?.value ?? -Infinity) -
                (a.prep.facts.eps?.value ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `EPS ≥ Rs 10 threshold applied to ${epsAvailable.length} of ${total} active equities with stored EPS; EPS may be part-year (source quarter) and is not annualised.`;
        unavailableReason = "No stored EPS is available for any active equity.";
        break;
      }
      case "high-roe": {
        covered = roeAvailable.length;
        symbols = [...roeAvailable]
          .filter((company) => (company.prep.facts.roe?.value ?? -Infinity) >= 15)
          .sort(
            (a, b) =>
              (b.prep.facts.roe?.value ?? -Infinity) -
                (a.prep.facts.roe?.value ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `ROE ≥ 15% threshold applied to ${roeAvailable.length} of ${total} active equities with stored ROE (ratio or latest quarterly statement); statement ROE is not annualised.`;
        unavailableReason = "No stored ROE is available for any active equity.";
        break;
      }
      case "undervalued": {
        covered = valuationEvaluable.length;
        symbols = [...valuationEvaluable]
          .filter((company) => company.summary.valuation.label === "Undervalued")
          .sort(
            (a, b) =>
              (b.valuationScore ?? -1) - (a.valuationScore ?? -1) ||
              (b.summary.fundamentalScore ?? -1) - (a.summary.fundamentalScore ?? -1) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Valuation needs stored positive P/E or P/B; evaluated for ${valuationEvaluable.length} of ${total} active equities using stored sector medians/absolute rule bands (indicative).`;
        unavailableReason =
          "No active equity has a stored positive P/E or P/B; valuation is Unknown.";
        break;
      }
      case "overvalued": {
        covered = valuationEvaluable.length;
        symbols = [...valuationEvaluable]
          .filter((company) => company.summary.valuation.label === "Overvalued")
          .sort(
            (a, b) =>
              (a.valuationScore ?? 101) - (b.valuationScore ?? 101) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Valuation needs stored positive P/E or P/B; evaluated for ${valuationEvaluable.length} of ${total} active equities using stored sector medians/absolute rule bands (indicative).`;
        unavailableReason =
          "No active equity has a stored positive P/E or P/B; valuation is Unknown.";
        break;
      }
      case "dividend-potential": {
        covered = dividendKnown.length;
        symbols = [...dividendKnown]
          .filter((company) => (company.prep.dividend.percent ?? 0) > 0)
          .sort(
            (a, b) =>
              (b.prep.dividend.percent ?? -Infinity) -
                (a.prep.dividend.percent ?? -Infinity) ||
              (b.prep.dividend.yieldPct ?? -Infinity) -
                (a.prep.dividend.yieldPct ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Cash dividend % of paid-up is stored for ${dividendKnown.length} of ${total} active equities; no forward dividend estimates.`;
        unavailableReason =
          "No stored cash dividend % or cashDividend action is available for any active equity.";
        break;
      }
      case "bonus-capacity": {
        covered = capacityKnown.length;
        symbols = [...capacityKnown]
          .filter(
            (company) =>
              company.prep.bonus.capacity === "High" ||
              company.prep.bonus.capacity === "Medium",
          )
          .sort((a, b) => {
            const rank = (capacity: BonusCapacity): number =>
              capacity === "High" ? 0 : capacity === "Medium" ? 1 : capacity === "Low" ? 2 : 3;
            return (
              rank(a.prep.bonus.capacity) - rank(b.prep.bonus.capacity) ||
              (b.prep.bonus.percent ?? -Infinity) - (a.prep.bonus.percent ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol)
            );
          })
          .map((company) => company.prep.symbol);
        partialReason = `Derived bonus capacity is available from stored reserves/paid-up or bonus history for ${capacityKnown.length} of ${total} active equities; capacity label, not a forecast.`;
        unavailableReason =
          "No stored reserves/paid-up statement data or bonus history is available for any active equity; capacity is Unknown.";
        break;
      }
      case "low-debt": {
        covered = leverageKnown.length;
        symbols = [...leverageKnown]
          .filter((company) => (company.prep.statement.leverage ?? Infinity) <= 0.5)
          .sort(
            (a, b) =>
              (a.prep.statement.leverage ?? Infinity) -
                (b.prep.statement.leverage ?? Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Leverage (stored statement borrowings, or total liabilities when borrowings are not stored, ÷ total assets) is available for ${leverageKnown.length} of ${total} active equities; low-debt threshold ≤ 50%.`;
        unavailableReason =
          "No stored statement total assets with borrowings or liabilities is available to compute leverage.";
        break;
      }
      case "strong-cash-flow": {
        forcedUnavailable =
          "No cash-flow statement is stored in the free-source feed; strong cash flow cannot be evaluated.";
        break;
      }
      case "strong-management": {
        forcedUnavailable =
          "No management, board, promoter or governance data is stored; strong management cannot be evaluated.";
        break;
      }
      case "financially-distressed": {
        covered = flagsEvaluated.length;
        symbols = finalized
          .filter((company) => company.redFlags.some((flag) => flag.tone === "bad"))
          .sort((a, b) => {
            const badA = a.redFlags.filter((flag) => flag.tone === "bad").length;
            const badB = b.redFlags.filter((flag) => flag.tone === "bad").length;
            if (badA !== badB) return badB - badA;
            const warnA = a.redFlags.length - badA;
            const warnB = b.redFlags.length - badB;
            if (warnA !== warnB) return warnB - warnA;
            if (a.score !== b.score) {
              if (a.score === null) return 1;
              if (b.score === null) return -1;
              return a.score - b.score;
            }
            return a.prep.symbol.localeCompare(b.prep.symbol);
          })
          .map((company) => company.prep.symbol);
        partialReason = `Rule-based distress checks over stored ratios/statements for ${flagsEvaluated.length} of ${total} active equities; no cash-flow or management data.`;
        unavailableReason = "No stored fundamentals are available to evaluate distress.";
        break;
      }
      case "turnaround": {
        covered = rawFyPairs.length;
        forcePartial = true;
        symbols = rawFyPairs
          .filter((company) => {
            const pair = company.prep.fyRaw;
            return pair !== null && pair.oldEps <= 0 && pair.newEps > pair.oldEps;
          })
          .sort((a, b) => {
            const improveA =
              (a.prep.fyRaw?.newEps ?? 0) - (a.prep.fyRaw?.oldEps ?? 0);
            const improveB =
              (b.prep.fyRaw?.newEps ?? 0) - (b.prep.fyRaw?.oldEps ?? 0);
            return improveB - improveA || a.prep.symbol.localeCompare(b.prep.symbol);
          })
          .map((company) => company.prep.symbol);
        partialReason = `Bounded to ${rawFyPairs.length} active equities with both FY082-083 and FY083-084 EPS stored (of ${total}); loss/zero-base improvement rule, no multi-year history.`;
        unavailableReason =
          "No symbol has both FY082-083 and FY083-084 EPS stored; turnaround cannot be evaluated from stored history (no multi-year history).";
        break;
      }
      case "sector-leaders": {
        covered = leaders.covered;
        coverageTotal = leaders.total;
        symbols = leaders.symbols;
        partialReason = `Top derived fundamental score per sector; ${leaders.covered} of ${leaders.total} stored sectors have a rated leader.`;
        unavailableReason =
          leaders.total === 0
            ? "No stored sectors are available for active equities."
            : "No active equity has enough stored fundamentals for a sector leader.";
        break;
      }
    }

    if (forcedUnavailable !== null) {
      results.push({
        id: def.id,
        title: def.title,
        description: def.description,
        status: "unavailable",
        reason: forcedUnavailable,
        symbols: [],
        count: 0,
      });
      continue;
    }
    results.push(
      buildCoverageList(
        def.id,
        def.title,
        def.description,
        symbols,
        covered,
        coverageTotal,
        partialReason,
        unavailableReason,
        forcePartial,
      ),
    );
  }
  return results;
}

// ---------------------------------------------------------------------------
// Overview module summary
// ---------------------------------------------------------------------------

function coverageStatus(covered: number, total: number): CoverageStatus {
  if (total <= 0 || covered <= 0) return "unavailable";
  return covered >= total ? "computed" : "partial";
}

function moduleCoverageFraction(covered: number, total: number): number {
  if (total <= 0) return 0;
  return round(clamp(covered / total, 0, 1), 4);
}

function buildOverviewModules(
  finalized: readonly FinalizedCompany[],
  sectorMedians: readonly FundamentalSectorMedian[],
): FundamentalModuleInfo[] {
  const total = finalized.length;
  const statementCovered = finalized.filter((company) => company.prep.statementAvailable).length;
  const profitabilityCovered = finalized.filter(
    (company) => company.scores.profitability !== null,
  ).length;
  const growthCovered = finalized.filter((company) => company.prep.growth.available).length;
  const balanceCovered = finalized.filter(
    (company) => company.scores.balanceSheet !== null,
  ).length;
  const dividendBonusCovered = finalized.filter(
    (company) => company.scores.dividendBonus !== null,
  ).length;
  const valuationCovered = finalized.filter(
    (company) => company.valuationScore !== null,
  ).length;
  const sectorsWithMedian = new Set(
    sectorMedians
      .filter(
        (sector) =>
          sector.medianPe !== null ||
          sector.medianPb !== null ||
          sector.medianRoe !== null ||
          sector.medianEps !== null,
      )
      .map((sector) => sector.name),
  );
  const sectorCovered = finalized.filter((company) =>
    sectorsWithMedian.has(company.prep.sector),
  ).length;
  const moatCovered = finalized.filter((company) => company.moatScore !== null).length;
  const flagsCovered = finalized.filter((company) => company.prep.hasAnyData).length;
  const sectorsWithPeers = new Set(
    sectorMedians.filter((sector) => sector.count >= 2).map((sector) => sector.name),
  );
  const peerCovered = finalized.filter((company) =>
    sectorsWithPeers.has(company.prep.sector),
  ).length;
  const ratedCovered = finalized.filter(
    (company) => company.summary.fundamentalScore !== null,
  ).length;

  const make = (
    id: FundamentalModuleId,
    status: CoverageStatus,
    coverage: number,
    note: string,
  ): FundamentalModuleInfo => ({
    id,
    title: FUNDAMENTAL_MODULE_TITLES[id],
    status,
    coverage: round(clamp(coverage, 0, 1), 4),
    note,
  });

  return [
    make(
      "statement-analyzer",
      coverageStatus(statementCovered, total),
      moduleCoverageFraction(statementCovered, total),
      `${statementCovered} of ${total} active equities have a stored ShareSansar quarterly statement; only observed raw bs./pl./km. keys + statement.* aliases are mapped, kept on their quarter period (never treated as FY annual figures).`,
    ),
    make(
      "profitability",
      coverageStatus(profitabilityCovered, total),
      moduleCoverageFraction(profitabilityCovered, total),
      `Rule-based profitability score from stored ROE, ROA and EPS for ${profitabilityCovered} of ${total} active equities; missing inputs stay null and are not zero-filled.`,
    ),
    make(
      "growth",
      coverageStatus(growthCovered, total),
      moduleCoverageFraction(growthCovered, total),
      `Derived FY082-083 → FY083-084 EPS growth for ${growthCovered} of ${total} active equities with comparable stored ratio pairs; no forward estimates.`,
    ),
    make(
      "balance-sheet",
      coverageStatus(balanceCovered, total),
      moduleCoverageFraction(balanceCovered, total),
      `Rule-based balance-sheet score from stored book value, P/B and observed statement equity/assets for ${balanceCovered} of ${total} active equities; no cash-flow statement.`,
    ),
    make(
      "cash-flow",
      "unavailable",
      0,
      "No cash-flow statement is stored in the free-source feed; cash-flow analysis is unavailable.",
    ),
    make(
      "dividend-bonus",
      coverageStatus(dividendBonusCovered, total),
      moduleCoverageFraction(dividendBonusCovered, total),
      `Stored cash dividend % and bonus % for ${dividendBonusCovered} of ${total} active equities; bonus capacity is derived from stored reserves/paid-up or bonus history, never a forecast.`,
    ),
    make(
      "valuation",
      coverageStatus(valuationCovered, total),
      moduleCoverageFraction(valuationCovered, total),
      `Indicative rule-based valuation vs stored sector median multiples (positive P/E/P/B) or absolute bands for ${valuationCovered} of ${total} active equities; fair-value band is arithmetic, not a target.`,
    ),
    make(
      "sector-wise",
      coverageStatus(sectorCovered, total),
      moduleCoverageFraction(sectorCovered, total),
      `Sector medians computed across stored active equities for ${sectorsWithMedian.size} stored sector(s); no official sector index or classification is stored.`,
    ),
    make(
      "management-governance",
      "unavailable",
      0,
      "No management, board, promoter or governance data is stored in the free-source feed.",
    ),
    make(
      "moat",
      moatCovered > 0 ? "partial" : "unavailable",
      moduleCoverageFraction(moatCovered, total),
      `Derived return-ratio proxy only for ${moatCovered} of ${total} active equities (profitability + balance-sheet scores); not a qualitative moat, brand or management assessment.`,
    ),
    make(
      "red-flags",
      coverageStatus(flagsCovered, total),
      moduleCoverageFraction(flagsCovered, total),
      `Rule-based red flags from stored ratios/statements for ${flagsCovered} of ${total} active equities; no management/governance or cash-flow data is used.`,
    ),
    make(
      "peer-comparison",
      coverageStatus(peerCovered, total),
      moduleCoverageFraction(peerCovered, total),
      `Same-sector peer comparison from stored sector field for ${peerCovered} of ${total} active equities in sectors with at least two members; up to 12 peers shown per symbol.`,
    ),
    make(
      "ranking-scoring",
      coverageStatus(ratedCovered, total),
      moduleCoverageFraction(ratedCovered, total),
      `Weighted score from available components with coverage gate (≥40% coverage and ≥3 components) for ${ratedCovered} of ${total} active equities; below the gate the rating is Unrated and the score null.`,
    ),
    make(
      "growth-outlook",
      growthCovered > 0 ? "partial" : "unavailable",
      moduleCoverageFraction(growthCovered, total),
      `Derived growth outlook/momentum from stored FY082-083 → FY083-084 ratio pairs only for ${growthCovered} of ${total} active equities; no forward estimates or analyst forecasts exist.`,
    ),
    make(
      "stock-finder",
      total > 0 ? "computed" : "unavailable",
      total > 0 ? 1 : 0,
      "15 rule-based finder lists; lists with no evidence return empty symbols and an explicit reason (cash-flow and management lists are always unavailable).",
    ),
  ];
}

// ---------------------------------------------------------------------------
// History rows and statement metrics (detail-only)
// ---------------------------------------------------------------------------

function buildHistoryRows(prep: PreparedCompany): FundamentalHistoryRow[] {
  return prep.periods.map((snapshot) => {
    const epsFact =
      findFirstInSnapshot(snapshot, EPS_RATIO_KEYS) ??
      findFirstInSnapshot(snapshot, EPS_STATEMENT_KEYS);
    const netProfit = extractNetProfitFromSnapshot(snapshot);
    return {
      period: snapshot.period,
      asOf: snapshot.asOf,
      quarter: snapshot.quarter,
      eps: roundNullable(epsFact?.value ?? null, 2),
      netProfit: roundNullable(netProfit?.value ?? null, 2),
    };
  });
}

function inferMetricUnit(key: string, notes: string | null): string {
  if (key.includes("percent") || key.includes("roe") || key.includes("roa") || key.includes("npl")) {
    return "percent";
  }
  if (key.includes("ratio") || key.includes("current_ratio") || key.includes("pbv") || key.includes("pe_ratio")) {
    return "ratio";
  }
  if (key.startsWith("bs.") || key.startsWith("pl.")) return "currency";
  if (key.includes("shares")) return "shares";
  if (notes && /percent/i.test(notes)) return "percent";
  return "number";
}

function statementMetricLabel(key: string, notes: string | null): string {
  if (notes) {
    const first = notes.split(" · ")[0]?.trim() ?? "";
    const cleaned = first
      .replace(/\s*\(canonical alias[^)]*\)/i, "")
      .replace(/\s*\(in Rs '000'?\)/i, "")
      .trim();
    if (cleaned && !/^(reported|cash dividend|bonus share)/i.test(cleaned)) return cleaned;
  }
  const tail = key.includes(".") ? key.slice(key.indexOf(".") + 1) : key;
  const spaced = tail
    .replace(/_+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : key;
}

function statementPrefixOrder(key: string): number {
  if (key.startsWith("bs.")) return 0;
  if (key.startsWith("pl.")) return 1;
  if (key.startsWith("km.")) return 2;
  return 3;
}

function buildStatementMetricsRows(prep: PreparedCompany): FundamentalStatementMetric[] {
  const rows: FundamentalStatementMetric[] = [];
  for (const snapshot of prep.statementSnapshots) {
    const keys = [...snapshot.metrics.keys()]
      .filter(
        (key) =>
          key.startsWith("bs.") ||
          key.startsWith("pl.") ||
          key.startsWith("km.") ||
          key.startsWith("statement."),
      )
      .sort(
        (a, b) =>
          statementPrefixOrder(a) - statementPrefixOrder(b) || a.localeCompare(b),
      );
    for (const key of keys) {
      const metric = snapshot.metrics.get(key);
      if (!metric || !Number.isFinite(metric.value)) continue;
      rows.push({
        key,
        label: statementMetricLabel(key, metric.notes),
        value: metric.value,
        unit: metric.unit ?? inferMetricUnit(key, metric.notes),
        period: snapshot.period,
        source: metric.source ?? "stored",
      });
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Detail modules
// ---------------------------------------------------------------------------

function factUnit(fact: ExtractedFact, kind: "percent" | "ratio" | "currency" | "shares" | "number"): string {
  if (kind === "percent") return "%";
  if (kind === "ratio") return "×";
  if (kind === "shares") return "shares";
  if (kind === "currency") {
    if (fact.key.startsWith("bs.") || fact.key.startsWith("pl.") || fact.key.startsWith("statement.")) {
      return "Rs '000";
    }
    return "NPR";
  }
  return "number";
}

function factInputLabel(fact: ExtractedFact): string {
  return `${fact.key} (${fact.period})`;
}

function buildDetailModules(
  fin: FinalizedCompany,
  context: {
    finderLists: readonly FundamentalFinderList[];
    sectorPeerAll: readonly FinalizedCompany[];
    sectorMedians: readonly FundamentalSectorMedian[];
  },
): FundamentalModuleDetail[] {
  const prep = fin.prep;
  const medians = context.sectorMedians.find((sector) => sector.name === prep.sector) ?? null;
  const make = (
    id: FundamentalModuleId,
    status: CoverageStatus,
    coverage: number,
    note: string,
    score: number | null,
    summary: string,
    inputs: string[],
    unavailableReason: string | null,
    metrics: FundamentalModuleMetric[],
  ): FundamentalModuleDetail => ({
    id,
    title: FUNDAMENTAL_MODULE_TITLES[id],
    status,
    coverage: round(clamp(coverage, 0, 1), 4),
    note,
    score,
    summary,
    inputs,
    unavailableReason,
    metrics,
  });

  const result: FundamentalModuleDetail[] = [];

  // 1. statement-analyzer
  {
    const statement = prep.statement;
    const rawCount = prep.statementSnapshots.reduce(
      (sum, snapshot) => sum + snapshot.metrics.size,
      0,
    );
    const inputs: string[] = [];
    const metrics: FundamentalModuleMetric[] = [];
    const pushFact = (
      label: string,
      fact: ExtractedFact | null,
      kind: "percent" | "ratio" | "currency" | "shares" | "number",
    ): void => {
      if (!fact) return;
      inputs.push(factInputLabel(fact));
      metrics.push({
        label,
        value: round(fact.value, 2),
        unit: factUnit(fact, kind),
        note: `${fact.key} · ${fact.period}${fact.derived ? " · derived from stored keys" : ""}`,
      });
    };
    pushFact("Total assets", statement.totalAssets, "currency");
    pushFact("Total equity", statement.totalEquity, "currency");
    pushFact("Share capital", statement.shareCapital, "currency");
    pushFact("Reserves", statement.reserves, "currency");
    pushFact("Borrowings", statement.borrowings, "currency");
    pushFact("Current ratio", statement.currentRatio, "ratio");
    pushFact("NPL", statement.npl, "percent");
    pushFact("ROE", prep.facts.roe, "percent");
    pushFact("ROA", prep.facts.roa, "percent");
    if (statement.netProfit) {
      inputs.push(factInputLabel(statement.netProfit));
      metrics.push({
        label: "Statement profit",
        value: round(statement.netProfit.value, 2),
        unit: "Rs '000",
        note: `${statement.netProfit.key} · ${statement.netProfit.period}`,
      });
    }
    if (inputs.length === 0 && prep.latestStatement) {
      for (const key of [...prep.latestStatement.metrics.keys()].slice(0, 8)) {
        inputs.push(`${key} (${prep.latestStatement.period})`);
      }
    }
    result.push(
      make(
        "statement-analyzer",
        prep.statementAvailable ? "computed" : "unavailable",
        prep.statementAvailable ? (prep.hasCoreStatement ? 1 : 0.5) : 0,
        prep.statementAvailable
          ? `Only observed statement keys are mapped; raw schema detected from stored keys: ${prep.statementSchema ?? "general"}; quarterly figures stay on their quarter period.`
          : "No quarterly statement is stored for this symbol.",
        fin.components["financial-health"].score,
        prep.statementAvailable
          ? `Latest stored ShareSansar quarterly statement${prep.statementPeriod ? ` (${prep.statementPeriod})` : ""}; observed schema: ${prep.statementSchema ?? "general"}; ${rawCount} raw key row(s) across ${prep.statementSnapshots.length} statement period(s). Quarterly figures are never treated as FY annual figures. ${prep.hasCoreStatement ? "Raw balance-sheet/P&L/key-metric keys are present." : "Only canonical statement.* aliases are stored; raw bs./pl. rows are absent."}`
          : "No ShareSansar quarterly statement is stored for this symbol; statement analysis is unavailable.",
        inputs,
        prep.statementAvailable ? null : "No quarterly statement is stored for this symbol.",
        metrics,
      ),
    );
  }

  // 2. profitability
  {
    const roe = prep.facts.roe;
    const roa = prep.facts.roa;
    const eps = prep.facts.eps;
    const present = [roe, roa, eps].filter((fact): fact is ExtractedFact => fact !== null).length;
    const available = fin.scores.profitability !== null;
    const inputs = [roe, roa, eps]
      .filter((fact): fact is ExtractedFact => fact !== null)
      .map(factInputLabel);
    const metrics: FundamentalModuleMetric[] = [];
    if (roe) metrics.push({ label: "ROE", value: round(roe.value, 2), unit: "%", note: `${roe.key} · ${roe.period}` });
    if (roa) metrics.push({ label: "ROA", value: round(roa.value, 2), unit: "%", note: `${roa.key} · ${roa.period}` });
    if (eps) metrics.push({ label: "EPS", value: round(eps.value, 2), unit: "NPR", note: `${eps.key} · ${eps.period}` });
    result.push(
      make(
        "profitability",
        available ? (present < 3 ? "partial" : "computed") : "unavailable",
        present / 3,
        "Rule-based thresholds on stored ROE, ROA and EPS; missing inputs are null, not zero.",
        fin.scores.profitability,
        available
          ? `Stored ${roe ? `ROE ${round(roe.value, 2)}% (${roe.period})` : "ROE not stored"}, ${roa ? `ROA ${round(roa.value, 2)}% (${roa.period})` : "ROA not stored"}, ${eps ? `EPS ${round(eps.value, 2)} (${eps.period})` : "EPS not stored"} → profitability score ${fin.scores.profitability}. No cash-flow or forward data used.`
          : "No stored ROE, ROA or EPS; profitability cannot be scored.",
        inputs,
        available ? null : "No stored ROE, ROA or EPS; profitability cannot be scored.",
        metrics,
      ),
    );
  }

  // 3. growth
  {
    const growth = prep.growth;
    const available = growth.available;
    const netAvailable = growth.netProfitGrowthPct !== null;
    const oldPeriod =
      prep.periods.find((p) => p.fyStart === FY_FROM_START && p.fyEnd === FY_FROM_END)?.period ??
      "FY082-083";
    const newPeriod =
      prep.periods.find((p) => p.fyStart === FY_TO_START && p.fyEnd === FY_TO_END)?.period ??
      "FY083-084";
    const inputs = [`eps (${oldPeriod})`, `eps (${newPeriod})`];
    if (growth.oldShares !== null && growth.newShares !== null) {
      inputs.push(`sharesOutstanding (${oldPeriod}, ${newPeriod})`);
    }
    const metrics: FundamentalModuleMetric[] = [];
    if (growth.epsGrowthPct !== null) {
      metrics.push({ label: "EPS growth", value: growth.epsGrowthPct, unit: "%", note: `FY082-083 → FY083-084; derived from ${oldPeriod} and ${newPeriod} eps values` });
    }
    if (growth.netProfitGrowthPct !== null) {
      metrics.push({
        label: "Net-profit growth",
        value: growth.netProfitGrowthPct,
        unit: "%",
        note: growth.netProfitDerived
          ? "Derived EPS × shares-outstanding proxy, not stored audited net profit"
          : "Stored net profit metrics in both FY periods",
      });
    }
    result.push(
      make(
        "growth",
        available ? (netAvailable ? "computed" : "partial") : "unavailable",
        available ? (netAvailable ? 1 : 0.75) : 0,
        "Only comparable FY082-083 → FY083-084 ratio pairs are used; quarterly statement values are never folded into FY growth; no forward estimates.",
        fin.scores.growth,
        growth.basis,
        available ? inputs : [],
        available ? null : growth.basis,
        available ? metrics : [],
      ),
    );
  }

  // 4. balance-sheet
  {
    const bvps = prep.facts.bvps;
    const pb = prep.facts.pb;
    const statement = prep.statement;
    const present =
      (bvps ? 1 : 0) +
      (pb ? 1 : 0) +
      (statement.equityRatio !== null ? 1 : 0);
    const available = fin.scores.balanceSheet !== null;
    const inputs: string[] = [];
    if (bvps) inputs.push(factInputLabel(bvps));
    if (pb) inputs.push(factInputLabel(pb));
    if (statement.totalEquity) inputs.push(factInputLabel(statement.totalEquity));
    if (statement.totalAssets) inputs.push(factInputLabel(statement.totalAssets));
    const metrics: FundamentalModuleMetric[] = [];
    if (bvps) {
      metrics.push({ label: "Book value / share", value: round(bvps.value, 2), unit: "NPR", note: `${bvps.key} · ${bvps.period}` });
    }
    if (pb) {
      metrics.push({ label: "P/B", value: round(pb.value, 2), unit: "×", note: `${pb.key} · ${pb.period}` });
    }
    if (fin.valuation.sectorPb !== null) {
      metrics.push({ label: "Sector median P/B", value: round(fin.valuation.sectorPb, 2), unit: "×", note: `${prep.sector} active-equity median (positive stored P/B only)` });
    }
    if (statement.equityRatio !== null) {
      metrics.push({
        label: "Equity / assets",
        value: round(statement.equityRatio, 3),
        unit: "ratio",
        note: `${statement.totalEquity?.key ?? "equity"} ÷ ${statement.totalAssets?.key ?? "assets"}${statement.totalEquity?.derived ? " (equity derived from stored share capital + reserves)" : ""} · ${prep.statementPeriod ?? "statement"}`,
      });
    }
    result.push(
      make(
        "balance-sheet",
        available ? (present >= 2 ? "computed" : "partial") : "unavailable",
        present / 3,
        "Rule-based balance-sheet score from stored book value, P/B and observed statement equity/assets; missing inputs are excluded, not zero-filled; no cash-flow statement.",
        fin.scores.balanceSheet,
        available
          ? `Stored ${bvps ? `book value/share ${round(bvps.value, 2)} (${bvps.period})` : "book value not stored"}, ${pb ? `P/B ${round(pb.value, 2)} (${pb.period})` : "P/B not stored"}, ${statement.equityRatio !== null ? `statement equity/assets ${round(statement.equityRatio, 3)} (${prep.statementPeriod})` : "statement equity/assets not stored"} → balance-sheet score ${fin.scores.balanceSheet}.`
          : "No stored book value, P/B or statement equity/assets; balance-sheet score unavailable.",
        inputs,
        available ? null : "No stored book value, P/B or statement equity/assets; balance-sheet score unavailable.",
        metrics,
      ),
    );
  }

  // 5. cash-flow
  result.push(
    make(
      "cash-flow",
      "unavailable",
      0,
      "No cash-flow statement is stored in the free-source feed.",
      null,
      "No cash-flow statement is stored in the free-source feed; cash-flow analysis is unavailable.",
      [],
      "No cash-flow statement is stored in the free-source feed.",
      [],
    ),
  );

  // 6. dividend-bonus
  {
    const dividend = prep.dividend;
    const bonus = prep.bonus;
    const present = (dividend.percent !== null ? 1 : 0) + (bonus.percent !== null ? 1 : 0);
    const available = fin.scores.dividendBonus !== null;
    const inputs: string[] = [];
    if (prep.facts.dividend) inputs.push(factInputLabel(prep.facts.dividend));
    if (prep.facts.bonus) inputs.push(factInputLabel(prep.facts.bonus));
    inputs.push(...prep.bonus.reserveBasisKeys);
    if (prep.dividendHistory.length > 0) inputs.push("corporateActions cashDividend history");
    const metrics: FundamentalModuleMetric[] = [];
    if (dividend.percent !== null) {
      metrics.push({ label: "Cash dividend % of paid-up", value: dividend.percent, unit: "%", note: prep.facts.dividend ? `${prep.facts.dividend.key} · ${prep.facts.dividend.period}` : "Most recent stored cashDividend corporate action" });
    }
    if (dividend.yieldPct !== null) {
      metrics.push({ label: "Dividend yield", value: dividend.yieldPct, unit: "%", note: "Derived: dividend % × stored paid-up value ÷ stored price; not a forward yield" });
    }
    if (bonus.percent !== null) {
      metrics.push({ label: "Bonus share %", value: bonus.percent, unit: "%", note: prep.facts.bonus ? `${prep.facts.bonus.key} · ${prep.facts.bonus.period}` : "Most recent stored bonus history row" });
    }
    metrics.push({ label: "Bonus capacity", value: bonus.capacity, note: bonus.basis });
    result.push(
      make(
        "dividend-bonus",
        available ? (present >= 2 ? "computed" : "partial") : "unavailable",
        present / 2,
        "Stored dividend/bonus percentages and a derived bonus capacity only; no forward dividend or bonus estimates.",
        fin.scores.dividendBonus,
        available
          ? `Stored cash dividend ${dividend.percent === null ? "not stored" : `${dividend.percent}% of paid-up`}${dividend.yieldPct !== null ? ` (derived yield ${dividend.yieldPct}%)` : ""}; stored bonus ${bonus.percent === null ? "not stored" : `${bonus.percent}%`}; derived bonus capacity ${bonus.capacity}. ${bonus.basis}`
          : "No stored dividend % or bonus %; dividend/bonus analysis is unavailable (no forward estimates).",
        inputs,
        available ? null : "No stored dividend % or bonus %; dividend/bonus analysis is unavailable (no forward estimates).",
        metrics,
      ),
    );
  }

  // 7. valuation
  {
    const valuation = fin.valuation;
    const present =
      (valuation.pe !== null ? 1 : 0) +
      (valuation.pb !== null ? 1 : 0) +
      (valuation.sectorPe !== null ? 1 : 0) +
      (valuation.sectorPb !== null ? 1 : 0);
    const available = fin.valuationScore !== null;
    const inputs: string[] = [];
    if (prep.facts.pe) inputs.push(factInputLabel(prep.facts.pe));
    if (prep.facts.pb) inputs.push(factInputLabel(prep.facts.pb));
    if (prep.facts.eps) inputs.push(factInputLabel(prep.facts.eps));
    if (prep.facts.bvps) inputs.push(factInputLabel(prep.facts.bvps));
    if (valuation.sectorPe !== null) inputs.push(`${prep.sector} median positive P/E`);
    if (valuation.sectorPb !== null) inputs.push(`${prep.sector} median positive P/B`);
    const metrics: FundamentalModuleMetric[] = [];
    if (valuation.pe !== null) metrics.push({ label: "P/E", value: round(valuation.pe, 2), unit: "×", note: prep.facts.pe ? `${prep.facts.pe.key} · ${prep.facts.pe.period}` : "stored ratio" });
    if (valuation.pb !== null) metrics.push({ label: "P/B", value: round(valuation.pb, 2), unit: "×", note: prep.facts.pb ? `${prep.facts.pb.key} · ${prep.facts.pb.period}` : "stored ratio" });
    if (valuation.sectorPe !== null) metrics.push({ label: "Sector median P/E", value: round(valuation.sectorPe, 2), unit: "×", note: `${prep.sector}; positive stored P/E values only` });
    if (valuation.sectorPb !== null) metrics.push({ label: "Sector median P/B", value: round(valuation.sectorPb, 2), unit: "×", note: `${prep.sector}; positive stored P/B values only` });
    if (valuation.roe !== null) metrics.push({ label: "ROE", value: round(valuation.roe, 2), unit: "%", note: prep.facts.roe ? `${prep.facts.roe.key} · ${prep.facts.roe.period}` : "stored ROE" });
    if (valuation.eps !== null) metrics.push({ label: "EPS", value: round(valuation.eps, 2), unit: "NPR", note: prep.facts.eps ? `${prep.facts.eps.key} · ${prep.facts.eps.period}` : "stored EPS" });
    if (valuation.fairValueLow !== null && valuation.fairValueHigh !== null) {
      metrics.push({ label: "Indicative fair-value band", value: `${valuation.fairValueLow}–${valuation.fairValueHigh}`, unit: "NPR", note: valuation.fairValueNote });
    }
    result.push(
      make(
        "valuation",
        available ? (valuation.sectorPe !== null || valuation.sectorPb !== null ? "computed" : "partial") : "unavailable",
        present / 4,
        "Indicative sector-multiple/absolute rule bands only; non-positive P/E or P/B is treated as not meaningful; fair-value band is arithmetic, not a target or forecast.",
        fin.valuationScore,
        available ? `${valuation.note} ${valuation.fairValueNote}` : valuation.note,
        inputs,
        available ? null : valuation.note,
        metrics,
      ),
    );
  }

  // 8. sector-wise
  {
    const sectorRow = medians;
    const sameSector = fin.prep.sector
      ? [fin, ...context.sectorPeerAll]
      : [fin];
    const ratedPeers = sameSector
      .filter((company) => company.summary.fundamentalScore !== null)
      .sort(
        (a, b) =>
          (b.summary.fundamentalScore ?? -1) - (a.summary.fundamentalScore ?? -1) ||
          a.prep.symbol.localeCompare(b.prep.symbol),
      );
    const rankedIndex = ratedPeers.findIndex((company) => company.prep.symbol === prep.symbol);
    const rank = rankedIndex >= 0 ? rankedIndex + 1 : null;
    const rankScore =
      rank !== null && ratedPeers.length > 0
        ? Math.round((1 - (rank - 1) / ratedPeers.length) * 100)
        : null;
    const hasAnyMedian =
      sectorRow !== null &&
      (sectorRow.medianPe !== null ||
        sectorRow.medianPb !== null ||
        sectorRow.medianRoe !== null ||
        sectorRow.medianEps !== null);
    const available = sectorRow !== null;
    const metrics: FundamentalModuleMetric[] = [];
    if (sectorRow) {
      metrics.push({ label: "Active equities in sector", value: sectorRow.count });
      if (sectorRow.medianPe !== null) metrics.push({ label: "Median P/E", value: sectorRow.medianPe, unit: "×", note: "Positive stored P/E values only" });
      if (sectorRow.medianPb !== null) metrics.push({ label: "Median P/B", value: sectorRow.medianPb, unit: "×", note: "Positive stored P/B values only" });
      if (sectorRow.medianRoe !== null) metrics.push({ label: "Median ROE", value: sectorRow.medianRoe, unit: "%" });
      if (sectorRow.medianEps !== null) metrics.push({ label: "Median EPS", value: sectorRow.medianEps, unit: "NPR" });
    }
    if (rank !== null) {
      metrics.push({
        label: "Sector score rank",
        value: `${rank} of ${ratedPeers.length} rated`,
        note: "Ranked by derived fundamental score among active equities in the same stored sector",
      });
    }
    result.push(
      make(
        "sector-wise",
        !available ? "unavailable" : hasAnyMedian || sectorRow.count >= 2 ? "computed" : "partial",
        !available ? 0 : hasAnyMedian ? 1 : 0.5,
        "Sector medians from stored active equities only (positive P/E/P/B, all finite ROE/EPS); no official sector index is stored.",
        rankScore,
        available
          ? `Sector ${prep.sector}: ${sectorRow.count} active equities; median P/E ${sectorRow.medianPe ?? "unavailable"}, median P/B ${sectorRow.medianPb ?? "unavailable"}, median ROE ${sectorRow.medianRoe ?? "unavailable"}%, median EPS ${sectorRow.medianEps ?? "unavailable"}; this symbol${rank !== null ? ` ranks ${rank} of ${ratedPeers.length} rated peers by derived fundamental score` : " is unrated so no sector rank is assigned"}.`
          : `No stored sector row is available for ${prep.sector}; sector comparison is unavailable.`,
        ["stored sector field", "sector medians across active equities", "derived fundamental scores"],
        available ? null : `No stored sector row is available for ${prep.sector}.`,
        metrics,
      ),
    );
  }

  // 9. management-governance
  result.push(
    make(
      "management-governance",
      "unavailable",
      0,
      "No management, board, promoter or governance data is stored in the free-source feed.",
      null,
      "No management, board, promoter or governance data is stored in the free-source feed; management/governance analysis is unavailable.",
      [],
      "No management, board, promoter or governance data is stored in the free-source feed.",
      [],
    ),
  );

  // 10. moat
  {
    const proxy = fin.moatScore;
    const present =
      (fin.scores.profitability !== null ? 1 : 0) +
      (fin.scores.balanceSheet !== null ? 1 : 0);
    const inputs: string[] = [];
    if (fin.scores.profitability !== null) inputs.push("profitability component");
    if (fin.scores.balanceSheet !== null) inputs.push("balance-sheet component");
    const metrics: FundamentalModuleMetric[] = [];
    if (prep.facts.roe) metrics.push({ label: "ROE", value: round(prep.facts.roe.value, 2), unit: "%", note: `${prep.facts.roe.key} · ${prep.facts.roe.period}` });
    if (prep.facts.roa) metrics.push({ label: "ROA", value: round(prep.facts.roa.value, 2), unit: "%", note: `${prep.facts.roa.key} · ${prep.facts.roa.period}` });
    if (prep.facts.bvps) metrics.push({ label: "Book value / share", value: round(prep.facts.bvps.value, 2), unit: "NPR", note: `${prep.facts.bvps.key} · ${prep.facts.bvps.period}` });
    result.push(
      make(
        "moat",
        proxy !== null ? "partial" : "unavailable",
        present / 2,
        "Derived return-ratio proxy only (profitability + balance-sheet scores); not a qualitative moat, brand, management or governance assessment, which is not stored.",
        proxy,
        proxy !== null
          ? `Derived MOAT proxy ${proxy}/100 from stored profitability (${fin.scores.profitability ?? "unavailable"}) and balance-sheet (${fin.scores.balanceSheet ?? "unavailable"}) rule scores only — not a qualitative moat assessment.`
          : "No profitability or balance-sheet inputs for a derived moat proxy; qualitative moat data is not stored.",
        inputs,
        proxy !== null ? null : "No profitability or balance-sheet inputs for a derived moat proxy; qualitative moat data is not stored.",
        metrics,
      ),
    );
  }

  // 11. red-flags
  {
    const evaluated = prep.hasAnyData;
    const bad = fin.redFlags.filter((flag) => flag.tone === "bad").length;
    const warn = fin.redFlags.filter((flag) => flag.tone === "warn").length;
    const metrics: FundamentalModuleMetric[] = fin.redFlags.map((flag) => ({
      label: flag.label,
      value: flag.tone,
      note: flag.detail,
    }));
    result.push(
      make(
        "red-flags",
        evaluated ? "computed" : "unavailable",
        evaluated ? 1 : 0,
        "Rule-based red flags from stored ratios/statements only; no management/governance or cash-flow data is used.",
        null,
        evaluated
          ? `${fin.redFlags.length} red flag(s) (${bad} bad, ${warn} warn) and ${fin.summary.flags.length} total flags from stored ratios/statements; absence of a flag is not proof of safety where data is missing.`
          : "No stored fundamentals are available to evaluate red flags.",
        fin.redFlags.map((flag) => flag.id),
        evaluated ? null : "No stored fundamentals are available to evaluate red flags.",
        metrics,
      ),
    );
  }

  // 12. peer-comparison
  {
    const peers = context.sectorPeerAll;
    const peerPe = peers
      .map((peer) => peer.summary.valuation.pe)
      .filter((value): value is number => value !== null && value > 0);
    const peerPb = peers
      .map((peer) => peer.summary.valuation.pb)
      .filter((value): value is number => value !== null && value > 0);
    const peerRoe = peers
      .map((peer) => peer.summary.valuation.roe)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    const peerEps = peers
      .map((peer) => peer.summary.valuation.eps)
      .filter((value): value is number => value !== null && Number.isFinite(value));
    const metrics: FundamentalModuleMetric[] = [
      { label: "Same-sector peers", value: peers.length, note: `Active equities in ${prep.sector} excluding this symbol (detail shows up to 12, symbol asc)` },
    ];
    const medPe = roundNullable(median(peerPe), 2);
    const medPb = roundNullable(median(peerPb), 2);
    const medRoe = roundNullable(median(peerRoe), 2);
    const medEps = roundNullable(median(peerEps), 2);
    if (medPe !== null) metrics.push({ label: "Peer median P/E", value: medPe, unit: "×", note: "Positive stored P/E values only" });
    if (medPb !== null) metrics.push({ label: "Peer median P/B", value: medPb, unit: "×", note: "Positive stored P/B values only" });
    if (medRoe !== null) metrics.push({ label: "Peer median ROE", value: medRoe, unit: "%" });
    if (medEps !== null) metrics.push({ label: "Peer median EPS", value: medEps, unit: "NPR" });
    result.push(
      make(
        "peer-comparison",
        peers.length > 0 ? "computed" : "partial",
        peers.length > 0 ? 1 : 0,
        "Same-sector comparison from the stored sector field only; no official sector classification is stored.",
        null,
        peers.length > 0
          ? `${peers.length} other active ${prep.sector} equities stored; peer medians: P/E ${medPe ?? "unavailable"}, P/B ${medPb ?? "unavailable"}, ROE ${medRoe ?? "unavailable"}%, EPS ${medEps ?? "unavailable"}. Detail lists up to 12 peers in symbol order.`
          : `No other active equity in ${prep.sector} is stored; peer comparison is partial.`,
        peers.slice(0, 12).map((peer) => peer.prep.symbol),
        peers.length > 0 ? null : "No other active equity in the same sector is stored; comparison cannot be made.",
        metrics,
      ),
    );
  }

  // 13. ranking-scoring
  {
    const score = fin.score;
    const available = fin.score !== null;
    const components = fin.components;
    const inputs = Object.values(components)
      .filter((component) => component.score !== null)
      .map((component) => `${component.key} (${component.score})`);
    const metrics: FundamentalModuleMetric[] = [
      { label: "Fundamental score", value: score ?? "Unrated", unit: score !== null ? "/100" : undefined, note: "Weighted from available components; available weights renormalised" },
      { label: "Coverage", value: round(fin.coverage, 2), note: "Fraction of 10 stored inputs present" },
    ];
    for (const component of Object.values(components)) {
      metrics.push({
        label: component.label,
        value: component.score ?? "Unavailable",
        unit: component.score !== null ? "/100" : undefined,
        note: `Weight ${component.weight}% · ${component.note}`,
      });
    }
    result.push(
      make(
        "ranking-scoring",
        available ? "computed" : "unavailable",
        fin.coverage,
        "Weighted score from available components with coverage gating: Unrated when score is null (never treated as zero or low risk).",
        score,
        available
          ? `${fin.rating} (${score}/100) from ${Object.values(components).filter((c) => c.score !== null).length} available component(s); coverage ${Math.round(fin.coverage * 100)}% (gate: coverage ≥ ${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥ ${FUNDAMENTAL_MIN_SCORE_COMPONENTS} components). Weights: profitability 25, growth 15, balance-sheet 15, valuation 15, dividend-bonus 10, financial-health 20.`
          : `Unrated: coverage ${Math.round(fin.coverage * 100)}% and ${Object.values(components).filter((c) => c.score !== null).length} available component(s); gate requires coverage ≥ ${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥ ${FUNDAMENTAL_MIN_SCORE_COMPONENTS} components. Missing inputs are not treated as low scores.`,
        inputs,
        available
          ? null
          : `Insufficient stored inputs for a rating (coverage ${Math.round(fin.coverage * 100)}%; gate ≥ ${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥ ${FUNDAMENTAL_MIN_SCORE_COMPONENTS} components).`,
        metrics,
      ),
    );
  }

  // 14. growth-outlook
  {
    const growth = prep.growth;
    const available = growth.available;
    const metrics: FundamentalModuleMetric[] = [];
    if (growth.epsGrowthPct !== null) {
      metrics.push({ label: "EPS growth momentum", value: growth.epsGrowthPct, unit: "%", note: "Derived from stored FY082-083 → FY083-084 EPS; historical, not a forecast" });
    }
    if (growth.netProfitGrowthPct !== null) {
      metrics.push({ label: "Net-profit growth momentum", value: growth.netProfitGrowthPct, unit: "%", note: growth.netProfitDerived ? "Derived EPS × shares proxy, not audited net profit; historical, not a forecast" : "Stored net profit metrics; historical, not a forecast" });
    }
    result.push(
      make(
        "growth-outlook",
        available ? "partial" : "unavailable",
        available ? (growth.netProfitGrowthPct !== null ? 1 : 0.5) : 0,
        "Derived growth outlook/momentum from stored FY pairs only; no forward estimates, analyst forecasts or guidance are stored.",
        fin.scores.growth,
        available
          ? `${growth.basis} This module is historical growth momentum derived from stored ratios only, never a forecast.`
          : growth.basis,
        available
          ? ["FY082-083 eps", "FY083-084 eps", ...(growth.netProfitGrowthPct !== null ? ["net profit growth proxy"] : [])]
          : [],
        available ? null : growth.basis,
        available ? metrics : [],
      ),
    );
  }

  // 15. stock-finder
  {
    const matches = context.finderLists.filter(
      (list) => list.status !== "unavailable" && list.symbols.includes(prep.symbol),
    );
    const evaluated = prep.hasAnyData;
    const metrics: FundamentalModuleMetric[] = matches.map((list) => ({
      label: list.title,
      value: list.id,
      note: `${list.symbols.length} symbol(s) in list`,
    }));
    result.push(
      make(
        "stock-finder",
        !evaluated ? "unavailable" : matches.length > 0 ? "computed" : "partial",
        !evaluated ? 0 : matches.length > 0 ? 1 : 0.5,
        "Rule-based finder membership from stored fundamentals; lists with no evidence return empty symbols and a reason, never fake symbols.",
        null,
        matches.length > 0
          ? `Listed in ${matches.length} of ${context.finderLists.length} finder lists: ${matches.map((list) => list.title).join(", ")}.`
          : evaluated
            ? `Not listed in any of the ${context.finderLists.length} finder lists based on stored fundamentals.`
            : "No stored fundamentals; finder rules cannot evaluate this symbol.",
        matches.map((list) => list.id),
        evaluated ? null : "No stored fundamentals to evaluate finder rules.",
        metrics,
      ),
    );
  }

  // Return in contract order regardless of build order above.
  const byId = new Map(result.map((module) => [module.id, module]));
  return FUNDAMENTAL_MODULE_IDS.map((id) => byId.get(id)!);
}

// ---------------------------------------------------------------------------
// Main computation
// ---------------------------------------------------------------------------

function buildDetailUnavailable(
  fin: FinalizedCompany,
  peers: readonly FundamentalPeer[],
  fairValue: FundamentalFairValue | null,
): FundamentalUnavailable[] {
  const list: FundamentalUnavailable[] = FUNDAMENTAL_UNAVAILABLE.map((item) => ({ ...item }));
  if (!fin.prep.statementAvailable) {
    list.push({
      feature: "quarterly-statement",
      reason: "No ShareSansar quarterly statement is stored for this symbol; statement-dependent metrics are unavailable.",
    });
  }
  if (!fin.prep.growth.available) {
    list.push({
      feature: "fy-pair-growth",
      reason: fin.prep.growth.basis,
    });
  }
  if (fairValue === null) {
    list.push({
      feature: "fair-value-band",
      reason:
        "No positive stored EPS/BVPS paired with a positive stored sector median P/E or P/B; indicative fair-value band is unavailable.",
    });
  }
  if (peers.length === 0) {
    list.push({
      feature: "peer-comparison",
      reason: "No other active equity in the same sector is stored, so peer comparison is unavailable.",
    });
  }
  if (!fin.prep.hasAnyData) {
    list.push({
      feature: "stored-fundamentals",
      reason: "No stored fundamentals snapshot or history exists for this symbol.",
    });
  }
  return list;
}

export function computeFundamentals(input: FundamentalEngineInput): FundamentalEngineResult {
  const generatedAt = input.generatedAt ?? new Date().toISOString();
  const activeInputs = input.companies.filter((entry) => isActiveEquity(entry.company));
  const prepared = activeInputs.map((entry) => prepareCompany(entry));
  const sectorMedians = computeSectorMediansFromPrepared(prepared);
  const medianMap = new Map(sectorMedians.map((sector) => [sector.name, sector]));
  const finalized = prepared.map((company) => finalizeCompany(company, medianMap));

  const modules = buildOverviewModules(finalized, sectorMedians);
  const finderLists = buildFinders(finalized, sectorMedians);
  const rankings = buildRankings(finalized, sectorMedians);

  const sortedFinalized = [...finalized].sort((a, b) => {
    const scoreA = a.summary.fundamentalScore;
    const scoreB = b.summary.fundamentalScore;
    if (scoreA === null && scoreB === null) return a.prep.symbol.localeCompare(b.prep.symbol);
    if (scoreA === null) return 1;
    if (scoreB === null) return -1;
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.prep.symbol.localeCompare(b.prep.symbol);
  });

  const unavailableCopy = FUNDAMENTAL_UNAVAILABLE.map((item) => ({ ...item }));
  const universe: FundamentalUniverseSummary = {
    activeEquities: finalized.length,
    ratioCoverage: finalized.filter((company) => company.prep.ratioAvailable).length,
    statementCoverage: finalized.filter((company) => company.prep.statementAvailable).length,
    fyPairCoverage: finalized.filter((company) => company.prep.fyRawPairCounted).length,
    excluded: input.companies.length - activeInputs.length,
  };

  const overview: FundamentalOverviewResponse = {
    providerId: input.providerId,
    generatedAt,
    basis: {
      ratios: FUNDAMENTAL_BASIS.ratios,
      statements: FUNDAMENTAL_BASIS.statements,
      history: FUNDAMENTAL_BASIS.history,
      corporateActions: FUNDAMENTAL_BASIS.corporateActions,
      unavailable: unavailableCopy.map((item) => ({ ...item })),
    },
    ratingScale: FUNDAMENTAL_RATING_SCALE.map((band) => ({ ...band })),
    universe,
    modules,
    companies: sortedFinalized.map((company) => company.summary),
    finderLists,
    rankings,
    sectors: sectorMedians,
    unavailable: unavailableCopy,
  };

  const finalizedBySymbol = new Map(finalized.map((company) => [company.prep.symbol, company]));

  const detail = (symbolInput: string): FundamentalDetailResponse | null => {
    const symbol = symbolInput.trim().toUpperCase();
    if (!symbol) return null;
    const fin = finalizedBySymbol.get(symbol);
    if (!fin) return null;
    const prep = fin.prep;
    const sectorPeerAll = finalized
      .filter(
        (company) =>
          company.prep.symbol !== prep.symbol && company.prep.sector === prep.sector,
      )
      .sort((a, b) => a.prep.symbol.localeCompare(b.prep.symbol));
    const peerRows: FundamentalPeer[] = sectorPeerAll.slice(0, 12).map((peer) => ({
      symbol: peer.prep.symbol,
      name: peer.prep.name,
      pe: peer.summary.valuation.pe,
      pb: peer.summary.valuation.pb,
      roe: peer.summary.valuation.roe,
      eps: peer.summary.valuation.eps,
      fundamentalScore: peer.summary.fundamentalScore,
    }));
    const fairValue: FundamentalFairValue | null =
      fin.valuation.fairValueLow !== null && fin.valuation.fairValueHigh !== null
        ? {
            low: fin.valuation.fairValueLow,
            high: fin.valuation.fairValueHigh,
            basis: "Sector median P/E × EPS and median P/B × BVPS; indicative, not a target",
            note: fin.valuation.fairValueNote,
          }
        : null;
    const modulesDetail = buildDetailModules(fin, {
      finderLists,
      sectorPeerAll,
      sectorMedians,
    });
    return {
      ...fin.summary,
      modules: modulesDetail,
      fairValue,
      peers: peerRows,
      redFlags: fin.redFlags,
      dividendHistory: prep.dividendHistory,
      bonusHistory: prep.bonusHistory,
      history: buildHistoryRows(prep),
      statementMetrics: buildStatementMetricsRows(prep),
      unavailable: buildDetailUnavailable(fin, peerRows, fairValue),
    };
  };

  return { overview, detail };
}

export function buildFundamentalOverview(
  input: FundamentalEngineInput,
): FundamentalOverviewResponse {
  return computeFundamentals(input).overview;
}

export function buildFundamentalDetail(
  input: FundamentalEngineInput & { symbol: string },
): FundamentalDetailResponse | null {
  return computeFundamentals(input).detail(input.symbol);
}

function buildRankings(
  finalized: readonly FinalizedCompany[],
  sectorMedians: readonly FundamentalSectorMedian[],
): FundamentalRanking[] {
  const total = finalized.length;
  const rated = finalized.filter((company) => company.summary.fundamentalScore !== null);
  const rawFyPairs = finalized.filter((company) => company.prep.fyRaw !== null);
  const growthComparable = finalized.filter(
    (company) =>
      company.prep.growth.available && company.prep.growth.epsGrowthPct !== null,
  );
  const valuationEvaluable = finalized.filter((company) => company.valuationScore !== null);
  const dividendKnown = finalized.filter((company) => company.prep.dividend.percent !== null);
  const capacityKnown = finalized.filter((company) => company.prep.bonus.capacity !== "Unknown");
  const healthEvaluable = finalized.filter(
    (company) => company.scores.financialHealth !== null,
  );
  const flagsEvaluated = finalized.filter((company) => company.prep.hasAnyData);
  const leaders = sectorLeadersList(finalized, sectorMedians);

  const results: FundamentalRanking[] = [];
  for (const def of FUNDAMENTAL_RANKING_DEFS) {
    let symbols: string[] = [];
    let covered = 0;
    let coverageTotal = total;
    let forcePartial = false;
    let partialReason = "";
    let unavailableReason = "No active equities are stored in this provider namespace.";
    let forcedUnavailable: string | null = null;

    switch (def.id) {
      case "best-fundamental": {
        covered = rated.length;
        symbols = sortSymbolsByScore(rated);
        partialReason = `Rated only where coverage ≥ ${FUNDAMENTAL_MIN_SCORE_COVERAGE * 100}% and ≥ ${FUNDAMENTAL_MIN_SCORE_COMPONENTS} score components are available (${rated.length} of ${total} active equities).`;
        unavailableReason =
          "No active equity has enough stored fundamental inputs to reach a rating.";
        break;
      }
      case "best-growth": {
        covered = growthComparable.length;
        forcePartial = true;
        symbols = [...growthComparable]
          .sort(
            (a, b) =>
              (b.prep.growth.epsGrowthPct ?? -Infinity) -
                (a.prep.growth.epsGrowthPct ?? -Infinity) ||
              (b.prep.growth.netProfitGrowthPct ?? -Infinity) -
                (a.prep.growth.netProfitGrowthPct ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Bounded to ${growthComparable.length} comparable FY082-083 → FY083-084 pairs (of ${total}); derived growth, not a forecast.`;
        unavailableReason =
          rawFyPairs.length > 0
            ? "FY pairs are stored but none has a positive FY082-083 EPS base for comparable growth; growth unavailable."
            : "No FY082-083 → FY083-084 ratio pairs are stored for any active equity; growth unavailable.";
        break;
      }
      case "best-value": {
        covered = valuationEvaluable.length;
        symbols = [...valuationEvaluable]
          .sort(
            (a, b) =>
              (b.valuationScore ?? -1) - (a.valuationScore ?? -1) ||
              (a.summary.valuation.pe ?? Infinity) -
                (b.summary.valuation.pe ?? Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Valuation needs stored positive P/E or P/B; ranked for ${valuationEvaluable.length} of ${total} active equities using sector-median/absolute rule bands (indicative).`;
        unavailableReason =
          "No active equity has a stored positive P/E or P/B; valuation is Unknown.";
        break;
      }
      case "best-dividend": {
        covered = dividendKnown.length;
        symbols = [...dividendKnown]
          .filter((company) => (company.prep.dividend.percent ?? 0) > 0)
          .sort(
            (a, b) =>
              (b.prep.dividend.percent ?? -Infinity) -
                (a.prep.dividend.percent ?? -Infinity) ||
              (b.prep.dividend.yieldPct ?? -Infinity) -
                (a.prep.dividend.yieldPct ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Cash dividend % of paid-up is stored for ${dividendKnown.length} of ${total} active equities; no forward dividend estimates.`;
        unavailableReason =
          "No stored cash dividend % or cashDividend action is available for any active equity.";
        break;
      }
      case "best-bonus-potential": {
        covered = capacityKnown.length;
        const rank = (capacity: BonusCapacity): number =>
          capacity === "High" ? 0 : capacity === "Medium" ? 1 : capacity === "Low" ? 2 : 3;
        symbols = [...capacityKnown]
          .sort(
            (a, b) =>
              rank(a.prep.bonus.capacity) - rank(b.prep.bonus.capacity) ||
              (b.prep.bonus.percent ?? -Infinity) - (a.prep.bonus.percent ?? -Infinity) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Derived capacity from stored reserves/paid-up or bonus history for ${capacityKnown.length} of ${total} active equities; capacity is not a forecast.`;
        unavailableReason =
          "No stored reserves/paid-up statement data or bonus history is available for any active equity; capacity is Unknown.";
        break;
      }
      case "best-cash-flow": {
        forcedUnavailable =
          "No cash-flow statement is stored in the free-source feed; cash-flow ranking is unavailable.";
        break;
      }
      case "best-financial-health": {
        covered = healthEvaluable.length;
        symbols = [...healthEvaluable]
          .sort(
            (a, b) =>
              (b.scores.financialHealth ?? -1) - (a.scores.financialHealth ?? -1) ||
              a.prep.symbol.localeCompare(b.prep.symbol),
          )
          .map((company) => company.prep.symbol);
        partialReason = `Financial-health score uses only observed statement metrics (NPL, current ratio, equity/assets, profit, borrowings) for ${healthEvaluable.length} of ${total} active equities; no cash-flow statement.`;
        unavailableReason =
          "No quarterly statement metrics (or other financial-health inputs) are stored for any active equity.";
        break;
      }
      case "best-sector-leaders": {
        covered = leaders.covered;
        coverageTotal = leaders.total;
        symbols = leaders.symbols;
        partialReason = `Top derived fundamental score per sector; ${leaders.covered} of ${leaders.total} stored sectors have a rated leader.`;
        unavailableReason =
          leaders.total === 0
            ? "No stored sectors are available for active equities."
            : "No active equity has enough stored fundamentals for a sector leader.";
        break;
      }
      case "turnaround": {
        covered = rawFyPairs.length;
        forcePartial = true;
        symbols = rawFyPairs
          .filter((company) => {
            const pair = company.prep.fyRaw;
            return pair !== null && pair.oldEps <= 0 && pair.newEps > pair.oldEps;
          })
          .sort((a, b) => {
            const improveA =
              (a.prep.fyRaw?.newEps ?? 0) - (a.prep.fyRaw?.oldEps ?? 0);
            const improveB =
              (b.prep.fyRaw?.newEps ?? 0) - (b.prep.fyRaw?.oldEps ?? 0);
            return improveB - improveA || a.prep.symbol.localeCompare(b.prep.symbol);
          })
          .map((company) => company.prep.symbol);
        partialReason = `Bounded to ${rawFyPairs.length} active equities with both FY082-083 and FY083-084 EPS stored (of ${total}); loss/zero-base improvement rule, no multi-year history.`;
        unavailableReason =
          "No symbol has both FY082-083 and FY083-084 EPS stored; turnaround cannot be evaluated from stored history (no multi-year history).";
        break;
      }
      case "financial-warning": {
        covered = flagsEvaluated.length;
        symbols = finalized
          .filter(
            (company) =>
              company.redFlags.length > 0 ||
              company.summary.rating === "Weak" ||
              company.summary.rating === "Very Weak",
          )
          .sort((a, b) => {
            const badA = a.redFlags.filter((flag) => flag.tone === "bad").length;
            const badB = b.redFlags.filter((flag) => flag.tone === "bad").length;
            if (badA !== badB) return badB - badA;
            const warnA = a.redFlags.length - badA;
            const warnB = b.redFlags.length - badB;
            if (warnA !== warnB) return warnB - warnA;
            if (a.score !== b.score) {
              if (a.score === null) return 1;
              if (b.score === null) return -1;
              return a.score - b.score;
            }
            return a.prep.symbol.localeCompare(b.prep.symbol);
          })
          .map((company) => company.prep.symbol);
        partialReason = `Rule-based red-flag/score warnings over stored ratios and statements for ${flagsEvaluated.length} of ${total} active equities; no management/governance or cash-flow data.`;
        unavailableReason = "No stored fundamentals are available to evaluate financial warnings.";
        break;
      }
    }

    if (forcedUnavailable !== null) {
      results.push({
        id: def.id,
        title: def.title,
        description: def.description,
        status: "unavailable",
        reason: forcedUnavailable,
        symbols: [],
        count: 0,
      });
      continue;
    }
    results.push(
      buildCoverageList(
        def.id,
        def.title,
        def.description,
        symbols,
        covered,
        coverageTotal,
        partialReason,
        unavailableReason,
        forcePartial,
      ),
    );
  }
  return results;
}
