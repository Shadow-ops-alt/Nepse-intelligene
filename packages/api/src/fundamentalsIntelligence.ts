/**
 * Fundamental Master Engine API bridge.
 *
 * Loads stored free-source EOD fundamentals, statements (stored as snapshot
 * history), corporate actions, companies and quotes/candles through the
 * PersonalStore API, then delegates all math to the pure analytics engine.
 * Results can be cached per provider namespace + store data fingerprint until
 * the stored data changes. No live fields, no fabricated metrics.
 */
import {
  computeFundamentals,
  type FundamentalCompanyInputData,
  type FundamentalCorporateActionInput,
  type FundamentalDetailResponse,
  type FundamentalEngineResult,
  type FundamentalMetricInput,
  type FundamentalMetricValue,
  type FundamentalOverviewResponse,
  type FundamentalSnapshotInput,
} from "@stock/analytics";
import type { PersonalStore } from "@stock/store";

export type {
  BonusCapacity,
  CoverageStatus,
  FundamentalCompany,
  FundamentalDetailResponse,
  FundamentalFinderList,
  FundamentalFlag,
  FundamentalGrowth,
  FundamentalHistoryRow,
  FundamentalModuleDetail,
  FundamentalModuleId,
  FundamentalModuleInfo,
  FundamentalOverviewResponse,
  FundamentalPeer,
  FundamentalRanking,
  FundamentalRating,
  FundamentalRedFlag,
  FundamentalSectorMedian,
  FundamentalStatementMetric,
  ValuationLabel,
} from "@stock/analytics";

export interface FundamentalsIntelligenceDeps {
  store: PersonalStore;
  providerId: string;
}

export interface FundamentalsIntelligenceService {
  getOverview(namespace: string): Promise<FundamentalOverviewResponse>;
  getFundamentalDetail(
    namespace: string,
    symbol: string,
  ): Promise<FundamentalDetailResponse | null>;
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function finiteOrNull(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

/**
 * Converts one stored snapshot payload (unknown JSON from SQLite) into the
 * structural input accepted by the pure engine. Only observed finite metric
 * values are kept; null/missing metrics stay absent, never zero.
 */
function normalizeSnapshot(
  raw: unknown,
  fallbackSymbol: string,
): FundamentalSnapshotInput | null {
  const record = recordOf(raw);
  if (!record) return null;
  const metricsInput = recordOf(record.metrics);
  const metrics: Record<string, FundamentalMetricInput> = {};
  if (metricsInput) {
    for (const [key, value] of Object.entries(metricsInput)) {
      if (typeof value === "number") {
        if (Number.isFinite(value)) metrics[key] = value;
        continue;
      }
      const metric = recordOf(value);
      if (!metric) continue;
      const parsedValue = finiteOrNull(metric.value);
      if (parsedValue === null) continue;
      const normalized: FundamentalMetricValue = { value: parsedValue };
      const metricName = stringOrNull(metric.metric);
      if (metricName) normalized.metric = metricName;
      const unit = stringOrNull(metric.unit);
      if (unit) normalized.unit = unit;
      const currency = stringOrNull(metric.currency);
      if (currency) normalized.currency = currency;
      const fiscalYear = stringOrNull(metric.fiscalYear);
      if (fiscalYear) normalized.fiscalYear = fiscalYear;
      const quarter = finiteOrNull(metric.quarter);
      if (quarter !== null) normalized.quarter = quarter;
      const reportedAt = stringOrNull(metric.reportedAt);
      if (reportedAt) normalized.reportedAt = reportedAt;
      const source = stringOrNull(metric.source);
      if (source) normalized.source = source;
      const confidence = stringOrNull(metric.confidence);
      if (confidence) normalized.confidence = confidence;
      const notes = stringOrNull(metric.notes);
      if (notes) normalized.notes = notes;
      metrics[key] = normalized;
    }
  }
  return {
    symbol: stringOrNull(record.symbol) ?? fallbackSymbol,
    asOf: stringOrNull(record.asOf),
    period: stringOrNull(record.period),
    reportedAt: stringOrNull(record.reportedAt),
    fiscalYear: stringOrNull(record.fiscalYear),
    quarter: finiteOrNull(record.quarter),
    source: stringOrNull(record.source),
    metrics,
  };
}

function normalizeAction(
  raw: unknown,
  fallbackSymbol: string,
): FundamentalCorporateActionInput | null {
  const record = recordOf(raw);
  if (!record) return null;
  const ratioValue = record.ratio;
  const ratio =
    typeof ratioValue === "string"
      ? ratioValue
      : typeof ratioValue === "number" && Number.isFinite(ratioValue)
        ? ratioValue
        : null;
  return {
    symbol: stringOrNull(record.symbol)?.toUpperCase() ?? fallbackSymbol.toUpperCase(),
    type: stringOrNull(record.type),
    ratio,
    value: finiteOrNull(record.value),
    currency: stringOrNull(record.currency),
    exDate: stringOrNull(record.exDate) ?? stringOrNull(record.ex_date),
    recordDate: stringOrNull(record.recordDate) ?? stringOrNull(record.record_date),
    announcedAt: stringOrNull(record.announcedAt) ?? stringOrNull(record.announced_at),
    bookClosureDate:
      stringOrNull(record.bookClosureDate) ?? stringOrNull(record.book_closure_date),
    dateBasis: stringOrNull(record.dateBasis) ?? stringOrNull(record.date_basis),
    notes: stringOrNull(record.notes),
    fiscalYear: stringOrNull(record.fiscalYear),
    paidUpValue: finiteOrNull(record.paidUpValue),
    dividendPerShare: finiteOrNull(record.dividendPerShare),
    source: stringOrNull(record.source) ?? stringOrNull(record.matchSource),
  };
}

function loadFundamentalInputs(
  store: PersonalStore,
  namespace: string,
): FundamentalCompanyInputData[] {
  const companies = store.getCompanies(namespace);
  const latestBySymbol = new Map<string, FundamentalSnapshotInput>();
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "fundamentals",
  )) {
    const normalized = normalizeSnapshot(entry.data, entry.naturalKey);
    if (!normalized) continue;
    const symbol = (normalized.symbol ?? entry.naturalKey).trim().toUpperCase();
    latestBySymbol.set(symbol, normalized);
  }
  const historyBySymbol = new Map<string, FundamentalSnapshotInput[]>();
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "fundamentalsHistory",
  )) {
    const list = Array.isArray(entry.data) ? entry.data : [];
    const snapshots: FundamentalSnapshotInput[] = [];
    for (const raw of list) {
      const normalized = normalizeSnapshot(raw, entry.naturalKey);
      if (normalized) snapshots.push(normalized);
    }
    historyBySymbol.set(entry.naturalKey.trim().toUpperCase(), snapshots);
  }
  const actionsBySymbol = new Map<string, FundamentalCorporateActionInput[]>();
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "corporateActions",
  )) {
    const list = Array.isArray(entry.data) ? entry.data : [];
    for (const raw of list) {
      const action = normalizeAction(raw, entry.naturalKey);
      if (!action) continue;
      const symbol = (action.symbol ?? entry.naturalKey).trim().toUpperCase();
      const group = actionsBySymbol.get(symbol) ?? [];
      group.push(action);
      actionsBySymbol.set(symbol, group);
    }
  }
  const quotePriceBySymbol = new Map<string, number>();
  for (const quote of store.getQuotes(namespace)) {
    const symbol = quote.symbol.trim().toUpperCase();
    if (Number.isFinite(quote.ltp) && quote.ltp > 0) {
      quotePriceBySymbol.set(symbol, quote.ltp);
    }
  }

  const entries: FundamentalCompanyInputData[] = [];
  for (const company of companies) {
    const symbol = company.symbol.trim().toUpperCase();
    const activeEquity =
      company.instrumentType === "Equity" && company.status === "active";
    let price = quotePriceBySymbol.get(symbol) ?? null;
    if (activeEquity && price === null) {
      const candle = store.getLatestCandle(namespace, symbol);
      if (candle && Number.isFinite(candle.close) && candle.close > 0) {
        price = candle.close;
      }
    }
    entries.push({
      company: {
        symbol: company.symbol,
        name: company.name,
        sector: company.sector,
        instrumentType: company.instrumentType,
        status: company.status,
        marketCap: finiteOrNull(company.marketCap),
        sharesOutstanding: finiteOrNull(company.sharesOutstanding),
        paidUpValue: finiteOrNull(company.paidUpValue),
        totalPaidUpValue: finiteOrNull(company.totalPaidUpValue),
      },
      latest: latestBySymbol.get(symbol) ?? null,
      history: historyBySymbol.get(symbol) ?? [],
      corporateActions: actionsBySymbol.get(symbol) ?? [],
      price,
    });
  }
  return entries;
}

/**
 * Creates the cached fundamentals service. Cache key is the provider
 * namespace plus store data_version and cheap summary counts/timestamp, so an
 * external sync or about-to-refresh data invalidates the derived response.
 */
export function createFundamentalsIntelligenceService(
  deps: FundamentalsIntelligenceDeps,
): FundamentalsIntelligenceService {
  const { store, providerId } = deps;
  const cache = new Map<
    string,
    { fingerprint: string; result: FundamentalEngineResult }
  >();

  const fingerprintFor = (namespace: string): string => {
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
    ].join("|");
  };

  const getResult = (namespace: string): FundamentalEngineResult => {
    const fingerprint = fingerprintFor(namespace);
    const cached = cache.get(namespace);
    if (cached && cached.fingerprint === fingerprint) return cached.result;
    const result = computeFundamentals({
      providerId: namespace,
      companies: loadFundamentalInputs(store, namespace),
    });
    if (cache.size >= 8) cache.clear();
    cache.set(namespace, { fingerprint, result });
    return result;
  };

  return {
    async getOverview(namespace: string): Promise<FundamentalOverviewResponse> {
      return getResult(namespace).overview;
    },
    async getFundamentalDetail(
      namespace: string,
      symbol: string,
    ): Promise<FundamentalDetailResponse | null> {
      const trimmed = symbol.trim();
      if (!trimmed) return null;
      return getResult(namespace).detail(trimmed.toUpperCase());
    },
  };
}
