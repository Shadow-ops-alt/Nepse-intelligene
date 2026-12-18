import {
  analyzeFundamentals,
  analyzeWyckoff,
  assessRisk,
  buildChecklist,
  buildCorporateAlerts,
  buildEarlyWarnings,
  buildFundamentalChangeAlerts,
  buildLearning,
  buildMarketAlerts,
  buildMarketSignals,
  buildOrderFlowAlerts,
  buildRiskAlerts,
  buildSectorRotation,
  buildSetupAlerts,
  buildStockConclusion,
  buildStockInvalidation,
  buildStockSummary,
  buildTradeResultAlerts,
  buildWatchlists,
  classifyLargeTrade,
  computeBreadth,
  detectTradeLevels,
  eodPressureProxy,
  findFundamentalChanges,
  marketPsychology,
  mergeAlerts,
  priceVolumeFromCandles,
  priceVolumeScenarioFromChanges,
  roundNumber,
  setupHistory,
  smartMoneyPillsFallback,
  smartMoneyRead,
  INTELLIGENCE_BASIS,
  INTELLIGENCE_UNAVAILABLE,
  type BreadthResult,
  type CorporateActionAlertFact,
  type CorporateLedgerAlertFact,
  type FundamentalAnalysis,
  type FloorsheetTradeLike,
  type IntelligenceAlertItem,
  type IntelligenceEarlyWarning,
  type IntelligenceFundamentalChange,
  type IntelligenceLearningStrategy,
  type IntelligenceNewsInput,
  type IntelligenceOverviewResponse,
  type IntelligenceRiskCategory,
  type IntelligenceSectorRotationItem,
  type IntelligenceSetupFact,
  type IntelligenceStockDetail,
  type IntelligenceStockFacts,
  type IntelligenceStockSummary,
  type IntelligenceWatchlist,
  type LargeTradeClassification,
  type LearningSampleInput,
  type MarketPsychologyResult,
  type MarketRiskContext,
  type PressureProxyInput,
  type PressureProxyResult,
  type SectorStatInput,
  type SetupSystem,
  type StoredFundamentalsSnapshot,
  type TradeAlertPlan,
  type TradeLevelPlan,
  type WatchlistBuildInput,
} from "@stock/analytics";
import type { Company, Candle } from "@stock/core";
import type { PersonalStore } from "@stock/store";
import type {
  SignalDeskOptions,
  SignalDeskResult,
  SignalDeskRow,
  SignalDeskSetup,
} from "./signalDesk";
import {
  buildStocksPro,
  type StocksProCard,
  type StocksProResult,
} from "./stocksPro";
import type { ScreenerRow } from "@stock/analytics";

// ---------------------------------------------------------------------------
// Structural inputs from app.ts (kept structural to avoid an import cycle)
// ---------------------------------------------------------------------------

export interface IntelligenceScreenerEntry {
  row: ScreenerRow;
  asOf: string;
}

export interface IntelligenceScreenerData {
  key: string;
  generatedAt: string;
  entries: IntelligenceScreenerEntry[];
  sessions: string[];
}

export interface IntelligenceServiceDeps {
  store: PersonalStore;
  providerId: string;
  screenerData: (namespace: string) => Promise<IntelligenceScreenerData>;
  signalDeskData: (
    namespace: string,
    options: SignalDeskOptions,
  ) => Promise<{ result: SignalDeskResult; screener: { key: string } }>;
}

export interface IntelligenceService {
  getOverview(namespace: string): Promise<IntelligenceOverviewResponse>;
  getStockDetail(
    namespace: string,
    symbol: string,
  ): Promise<IntelligenceStockDetail | null>;
  /** All scanned summaries (not just top 25) from the cached overview pass. */
  getSummaries(namespace: string): Promise<IntelligenceStockSummary[]>;
}

const STOCKS_PRO_OPTIONS: SignalDeskOptions = {
  limit: 300,
  minTurnover: 500_000,
  includeStale: false,
  // Reuse the exact Stocks Pro cache key: the board needs ranked rows and
  // setup geometry, not the per-symbol expectancy pass.
  expectancyLimit: 0,
  minObservations: 120,
};

const INDEX_SYMBOL = "NEPSE";
const MAX_TRADE_ALERT_SYMBOLS = 15;
const MAX_FLOORSHEET_SEARCH_DATES = 60;

function isNum(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function dateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^\d{4}-\d{2}-\d{2}/.exec(value);
  return match ? match[0] : null;
}

function currentNptDate(): string {
  return new Date(Date.now() + (5 * 60 + 45) * 60_000)
    .toISOString()
    .slice(0, 10);
}

function meanOrNull(values: readonly (number | null | undefined)[]): number | null {
  const finite = values.filter(isNum);
  if (finite.length === 0) return null;
  return finite.reduce((sum, value) => sum + value, 0) / finite.length;
}

// ---------------------------------------------------------------------------
// Store snapshot readers
// ---------------------------------------------------------------------------

interface FundamentalsMaps {
  latest: Map<string, StoredFundamentalsSnapshot>;
  history: Map<string, StoredFundamentalsSnapshot[]>;
}

function normalizeHistory(value: unknown): StoredFundamentalsSnapshot[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item): item is StoredFundamentalsSnapshot =>
      Boolean(item && typeof item === "object"),
  );
}

function loadFundamentalsForSymbol(
  store: PersonalStore,
  namespace: string,
  symbol: string,
): { latest: StoredFundamentalsSnapshot | null; history: StoredFundamentalsSnapshot[] } {
  const latestEntry = store.getSnapshotWithProvenance<StoredFundamentalsSnapshot>(
    namespace,
    "fundamentals",
    symbol,
  );
  const historyEntry = store.getSnapshotWithProvenance<unknown>(
    namespace,
    "fundamentalsHistory",
    symbol,
  );
  const latest =
    latestEntry && latestEntry.data && typeof latestEntry.data === "object"
      ? latestEntry.data
      : null;
  return { latest, history: normalizeHistory(historyEntry?.data) };
}

function preloadFundamentals(
  store: PersonalStore,
  namespace: string,
): FundamentalsMaps {
  const latest = new Map<string, StoredFundamentalsSnapshot>();
  const history = new Map<string, StoredFundamentalsSnapshot[]>();
  for (const entry of store.listSnapshotsWithProvenance<StoredFundamentalsSnapshot>(
    namespace,
    "fundamentals",
  )) {
    if (!entry.data || typeof entry.data !== "object") continue;
    const symbol = (entry.data.symbol ?? entry.naturalKey).toUpperCase();
    latest.set(symbol, entry.data);
  }
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "fundamentalsHistory",
  )) {
    const symbol = entry.naturalKey.toUpperCase();
    history.set(symbol, normalizeHistory(entry.data));
  }
  return { latest, history };
}

function debtMetricsFromSnapshots(
  latest: StoredFundamentalsSnapshot | null,
  history: readonly StoredFundamentalsSnapshot[],
): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  const ordered = [...history].reverse();
  if (latest) ordered.push(latest);
  for (const snapshot of ordered) {
    if (!snapshot?.metrics) continue;
    for (const [key, raw] of Object.entries(snapshot.metrics)) {
      const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      const relevant =
        normalized.includes("debtequity") ||
        normalized.includes("debttoequity") ||
        normalized.includes("totaldebt") ||
        normalized.includes("borrowing") ||
        normalized === "npl" ||
        normalized.includes("nonperforming") ||
        normalized.includes("nplratio") ||
        normalized.includes("capitaladequacy") ||
        normalized.includes("cet1");
      if (!relevant) continue;
      let value: number | null = null;
      if (typeof raw === "number") value = raw;
      else if (raw && typeof raw === "object" && isNum(raw.value)) value = raw.value;
      if (value !== null) out[key] = value;
    }
  }
  return out;
}

function hasDividendMetric(snapshot: StoredFundamentalsSnapshot | null | undefined): boolean {
  if (!snapshot?.metrics) return false;
  for (const [key, raw] of Object.entries(snapshot.metrics)) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!normalized.includes("dividend")) continue;
    let value: number | null = null;
    if (typeof raw === "number") value = raw;
    else if (raw && typeof raw === "object" && isNum(raw.value)) value = raw.value;
    if (isNum(value) && value > 0) return true;
  }
  return false;
}

function normalizeCorporateActions(
  symbol: string,
  raw: unknown,
): CorporateActionAlertFact[] {
  if (!Array.isArray(raw)) return [];
  const out: CorporateActionAlertFact[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const recordSymbol =
      typeof record.symbol === "string" && record.symbol.trim()
        ? record.symbol.trim().toUpperCase()
        : symbol.toUpperCase();
    const type =
      typeof record.type === "string" && record.type.trim()
        ? record.type.trim()
        : "other";
    const exDateRaw =
      record.exDate ?? record.ex_date ?? record.exdate ?? record["ex-date"];
    const recordDateRaw = record.recordDate ?? record.record_date;
    const announcedRaw = record.announcedAt ?? record.announced_at;
    const ratio =
      typeof record.ratio === "string"
        ? record.ratio
        : isNum(record.ratio as number)
          ? String(record.ratio)
          : null;
    out.push({
      symbol: recordSymbol,
      type,
      ratio,
      value: isNum(record.value as number) ? (record.value as number) : null,
      currency: typeof record.currency === "string" ? record.currency : null,
      exDate: typeof exDateRaw === "string" ? exDateRaw.slice(0, 10) : null,
      recordDate:
        typeof recordDateRaw === "string" ? recordDateRaw.slice(0, 10) : null,
      announcedAt:
        typeof announcedRaw === "string" ? announcedRaw.slice(0, 10) : null,
      notes: typeof record.notes === "string" ? record.notes : null,
    });
  }
  return out;
}

function preloadCorporateActions(
  store: PersonalStore,
  namespace: string,
): Map<string, CorporateActionAlertFact[]> {
  const map = new Map<string, CorporateActionAlertFact[]>();
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "corporateActions",
  )) {
    const actions = normalizeCorporateActions(entry.naturalKey, entry.data);
    for (const action of actions) {
      const symbol = action.symbol.toUpperCase();
      const list = map.get(symbol) ?? [];
      list.push(action);
      map.set(symbol, list);
    }
  }
  return map;
}

function ledgerFacts(
  store: PersonalStore,
  symbol?: string,
): CorporateLedgerAlertFact[] {
  return store.getCorporateLedger(symbol).map((entry) => ({
    symbol: entry.symbol.toUpperCase(),
    kind: entry.kind,
    exDate: entry.exDate,
    amount: entry.amount,
    shares: entry.shares,
    notes: entry.notes,
    createdAt: entry.createdAt,
  }));
}

interface NewsIndex {
  available: boolean;
  items: Array<{ title: string; symbols: string[] }>;
}

function loadNewsIndex(store: PersonalStore, namespace: string): NewsIndex {
  const entry = store.getSnapshotWithProvenance<unknown[]>(
    namespace,
    "news",
    "latest",
  );
  if (!entry || !Array.isArray(entry.data)) {
    return { available: false, items: [] };
  }
  const items: Array<{ title: string; symbols: string[] }> = [];
  for (const raw of entry.data) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const title = typeof record.title === "string" ? record.title.trim() : "";
    if (!title) continue;
    const symbols = Array.isArray(record.symbols)
      ? record.symbols
          .filter((symbol): symbol is string => typeof symbol === "string")
          .map((symbol) => symbol.trim().toUpperCase())
      : [];
    items.push({ title, symbols });
  }
  return { available: true, items };
}

function newsForSymbol(index: NewsIndex, symbol: string): IntelligenceNewsInput {
  if (!index.available) return { available: false, headlines: [] };
  const upper = symbol.toUpperCase();
  const pattern = new RegExp(`\\b${upper.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`);
  const headlines = index.items
    .filter(
      (item) =>
        item.symbols.includes(upper) || pattern.test(item.title),
    )
    .map((item) => item.title);
  return { available: true, headlines };
}

function hasSupplyOverhang(
  actions: readonly CorporateActionAlertFact[],
  ledger: readonly CorporateLedgerAlertFact[],
  referenceDate: string | null,
): boolean {
  const reference = referenceDate ?? currentNptDate();
  const upcoming = (exDate: string | null | undefined) =>
    !exDate || exDate >= reference;
  return (
    actions.some(
      (action) =>
        /(bonus|right)/i.test(action.type) && upcoming(action.exDate),
    ) ||
    ledger.some(
      (entry) =>
        /(bonus|right)/i.test(entry.kind) && upcoming(entry.exDate),
    )
  );
}

// ---------------------------------------------------------------------------
// Market index, breadth, pressure, price-volume and sector stats
// ---------------------------------------------------------------------------

interface IndexSnapshot {
  value: number | null;
  changePercent: number | null;
  close: number | null;
  sma20: number | null;
  sma50: number | null;
  priceChange5d: number | null;
}

function readIndexSnapshot(store: PersonalStore, namespace: string): IndexSnapshot {
  const entries = store
    .getCandlesWithProvenance({
      providerId: namespace,
      kind: "index",
      symbol: INDEX_SYMBOL,
    })
    .map((entry) => entry.data)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  if (entries.length > 0) {
    const closes = entries.map((candle) => candle.close);
    const latest = entries.at(-1)!;
    const previous = entries.at(-2);
    const changePercent =
      previous && previous.close > 0
        ? roundNumber(((latest.close - previous.close) / previous.close) * 100)
        : null;
    const averageLast = (period: number): number | null => {
      if (closes.length < period) return null;
      const slice = closes.slice(-period);
      return roundNumber(
        slice.reduce((sum, value) => sum + value, 0) / slice.length,
      );
    };
    const referenceIndex = entries.length - 6;
    const priceChange5d =
      referenceIndex >= 0 && entries[referenceIndex]!.close > 0
        ? roundNumber(
            ((latest.close - entries[referenceIndex]!.close) /
              entries[referenceIndex]!.close) *
              100,
          )
        : null;
    return {
      value: roundNumber(latest.close),
      changePercent,
      close: latest.close,
      sma20: averageLast(20),
      sma50: averageLast(50),
      priceChange5d,
    };
  }
  const summary = store.getSnapshot<{
    indexValue?: number;
    changePercent?: number;
  }>(namespace, "marketSummary", "latest");
  const value = isNum(summary?.indexValue) ? summary!.indexValue! : null;
  const changePercent = isNum(summary?.changePercent)
    ? summary!.changePercent!
    : null;
  return {
    value: roundNumber(value),
    changePercent: roundNumber(changePercent),
    close: value,
    sma20: null,
    sma50: null,
    priceChange5d: null,
  };
}

function sectorStatsFromCards(cards: StocksProResult["sectors"]): SectorStatInput[] {
  return cards.map((sector) => ({
    name: sector.name,
    count: sector.count,
    avgChange: sector.avgChange,
    avgScore: sector.avgScore,
    strength: sector.strength,
  }));
}

function sectorStatsFromSnapshot(
  store: PersonalStore,
  namespace: string,
): SectorStatInput[] {
  const entry = store.getSnapshotWithProvenance<unknown[]>(
    namespace,
    "sectorPerformance",
    "latest",
  );
  if (!entry || !Array.isArray(entry.data)) return [];
  const out: SectorStatInput[] = [];
  for (const raw of entry.data) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const name =
      typeof record.sector === "string"
        ? record.sector
        : typeof record.name === "string"
          ? record.name
          : null;
    if (!name) continue;
    const avgChange = isNum(record.changePercent as number)
      ? (record.changePercent as number)
      : isNum(record.avgChange as number)
        ? (record.avgChange as number)
        : null;
    const count = isNum(record.companies as number)
      ? (record.companies as number)
      : isNum(record.count as number)
        ? (record.count as number)
        : 0;
    out.push({ name, count, avgChange, strength: null });
  }
  return out;
}

function sectorStatsFromRows(
  companies: ReadonlyMap<string, Company>,
  entries: readonly { row: ScreenerRow }[],
): SectorStatInput[] {
  const bySector = new Map<string, { count: number; changes: number[] }>();
  for (const entry of entries) {
    const symbol = entry.row.symbol.toUpperCase();
    const sector = companies.get(symbol)?.sector ?? "Other";
    const bucket = bySector.get(sector) ?? { count: 0, changes: [] };
    bucket.count += 1;
    if (isNum(entry.row.changePercent)) bucket.changes.push(entry.row.changePercent);
    bySector.set(sector, bucket);
  }
  return [...bySector.entries()].map(([name, bucket]) => ({
    name,
    count: bucket.count,
    avgChange:
      bucket.changes.length > 0
        ? roundNumber(
            bucket.changes.reduce((sum, value) => sum + value, 0) /
              bucket.changes.length,
          )
        : null,
    strength: null,
  }));
}

interface UniverseMarketContext {
  index: IndexSnapshot;
  breadth: BreadthResult;
  psychology: MarketPsychologyResult;
  marketRisk: MarketRiskContext;
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  pressureBySymbol: Map<string, PressureProxyResult>;
  priceVolume: ReturnType<typeof priceVolumeScenarioFromChanges>;
  topDecliners: string[];
  highVolSymbols: string[];
  avgVolatility3M: number | null;
  avgAtrPercent: number | null;
  sectorRotation: IntelligenceSectorRotationItem[];
}

interface Universe {
  namespace: string;
  providerId: string;
  key: string;
  screener: IntelligenceScreenerData;
  screenBySymbol: Map<string, ScreenerRow>;
  asOfBySymbol: Map<string, string>;
  companies: Map<string, Company>;
  desk: SignalDeskResult;
  deskBySymbol: Map<string, SignalDeskRow>;
  cards: StocksProCard[];
  cardBySymbol: Map<string, StocksProCard>;
  latestSession: string | null;
  market: UniverseMarketContext;
  marketRisk: MarketRiskContext;
  overview?: IntelligenceOverviewResponse;
  summaries?: IntelligenceStockSummary[];
  summaryBySymbol?: Map<string, IntelligenceStockSummary>;
  detailCache: Map<string, IntelligenceStockDetail>;
}

function pressureInputFromRow(
  row: ScreenerRow | null,
  card?: StocksProCard | null,
): PressureProxyInput {
  if (row) {
    return {
      close: row.lastClose,
      high: row.lastHigh,
      low: row.lastLow,
      changePercent: row.changePercent,
      volumeRatio: row.volumeRatio,
    };
  }
  if (card) {
    return {
      close: card.price,
      high: card.high,
      low: card.low,
      changePercent: card.changePercent,
      volumeRatio: card.volumeRatio,
    };
  }
  return {
    close: null,
    high: null,
    low: null,
    changePercent: null,
    volumeRatio: null,
  };
}

function buildMarketContext(
  store: PersonalStore,
  namespace: string,
  screener: IntelligenceScreenerData,
  companies: ReadonlyMap<string, Company>,
  sectorStats: SectorStatInput[],
): UniverseMarketContext {
  const index = readIndexSnapshot(store, namespace);
  const changes = screener.entries.map((entry) => entry.row.changePercent);
  const breadth = computeBreadth(changes);
  const rsis = screener.entries.map((entry) => entry.row.rsi14);
  const vols = screener.entries.map((entry) => entry.row.volatility3M);
  const atrs = screener.entries.map((entry) => entry.row.atrPercent);
  const psychology = marketPsychology({
    advancing: breadth.advancing,
    declining: breadth.declining,
    unchanged: breadth.unchanged,
    avgChangePercent: breadth.avgChangePercent,
    rsis,
    volatility3M: vols,
  });
  const marketRisk: MarketRiskContext = {
    indexChangePercent: index.changePercent,
    breadthRatio: breadth.ratio,
    psychologyState: psychology.state,
    psychologyScore: psychology.score,
  };

  const pressureBySymbol = new Map<string, PressureProxyResult>();
  let buySum = 0;
  let sellSum = 0;
  let pressureCount = 0;
  for (const entry of screener.entries) {
    const symbol = entry.row.symbol.toUpperCase();
    const pressure = eodPressureProxy(pressureInputFromRow(entry.row));
    pressureBySymbol.set(symbol, pressure);
    if (pressure.buyPressure !== null && pressure.sellPressure !== null) {
      buySum += pressure.buyPressure;
      sellSum += pressure.sellPressure;
      pressureCount += 1;
    }
  }
  const buyPressure =
    pressureCount > 0 ? roundNumber(buySum / pressureCount) : null;
  const sellPressure =
    pressureCount > 0 ? roundNumber(sellSum / pressureCount) : null;
  const orderImbalance =
    buyPressure !== null && sellPressure !== null
      ? roundNumber(buyPressure - sellPressure)
      : null;

  // 5-session market volume change: last 5-session volume vs the 20-session
  // average scaled to five sessions, aggregated across stored screener rows.
  let volume5Total = 0;
  let expected5Total = 0;
  for (const entry of screener.entries) {
    const row = entry.row;
    if (isNum(row.volume5d) && isNum(row.avgVolume20) && row.avgVolume20 > 0) {
      volume5Total += row.volume5d;
      expected5Total += row.avgVolume20 * 5;
    }
  }
  const volumeChange =
    expected5Total > 0
      ? ((volume5Total - expected5Total) / expected5Total) * 100
      : null;
  const priceVolume = priceVolumeScenarioFromChanges(
    index.priceChange5d,
    volumeChange,
  );

  const topDecliners = screener.entries
    .filter((entry) => isNum(entry.row.changePercent) && entry.row.changePercent < 0)
    .sort((a, b) => a.row.changePercent! - b.row.changePercent!)
    .slice(0, 5)
    .map((entry) => entry.row.symbol.toUpperCase());
  const highVolSymbols = screener.entries
    .filter((entry) => isNum(entry.row.volatility3M) && entry.row.volatility3M >= 35)
    .sort((a, b) => b.row.volatility3M! - a.row.volatility3M!)
    .slice(0, 5)
    .map((entry) => entry.row.symbol.toUpperCase());

  const effectiveSectorStats =
    sectorStats.length > 0
      ? sectorStats
      : sectorStatsFromRows(companies, screener.entries);

  return {
    index,
    breadth,
    psychology,
    marketRisk,
    buyPressure,
    sellPressure,
    orderImbalance,
    pressureBySymbol,
    priceVolume,
    topDecliners,
    highVolSymbols,
    avgVolatility3M: meanOrNull(vols),
    avgAtrPercent: meanOrNull(atrs),
    sectorRotation: buildSectorRotation(
      effectiveSectorStats,
      breadth.avgChangePercent,
    ),
  };
}

async function buildUniverse(
  deps: IntelligenceServiceDeps,
  namespace: string,
  screener: IntelligenceScreenerData,
): Promise<Universe> {
  const store = deps.store;
  const screenBySymbol = new Map<string, ScreenerRow>();
  const asOfBySymbol = new Map<string, string>();
  for (const entry of screener.entries) {
    const symbol = entry.row.symbol.toUpperCase();
    screenBySymbol.set(symbol, entry.row);
    asOfBySymbol.set(symbol, entry.asOf);
  }
  const companyList = store.getCompanies(namespace);
  const companies = new Map(
    companyList.map((company) => [company.symbol.toUpperCase(), company]),
  );
  const rawCompanies = new Map(
    companyList.map((company) => [company.symbol, company]),
  );
  const rawScreenBySymbol = new Map(
    screener.entries.map((entry) => [entry.row.symbol, entry.row]),
  );
  const { result: desk } = await deps.signalDeskData(namespace, STOCKS_PRO_OPTIONS);
  const cardResult = buildStocksPro(
    desk.rows,
    rawScreenBySymbol,
    rawCompanies,
    desk.latestSession,
    desk.scanned,
  );
  const cardBySymbol = new Map(
    cardResult.cards.map((card) => [card.symbol.toUpperCase(), card]),
  );
  const deskBySymbol = new Map(
    desk.rows.map((row) => [row.symbol.toUpperCase(), row]),
  );
  const snapshotSectors = sectorStatsFromSnapshot(store, namespace);
  const sectorStats =
    cardResult.sectors.length > 0
      ? sectorStatsFromCards(cardResult.sectors)
      : snapshotSectors.length > 0
        ? snapshotSectors
        : sectorStatsFromRows(companies, screener.entries);
  const market = buildMarketContext(
    store,
    namespace,
    screener,
    companies,
    sectorStats,
  );
  return {
    namespace,
    providerId: namespace,
    key: `${deps.providerId}|${namespace}|${screener.key}`,
    screener,
    screenBySymbol,
    asOfBySymbol,
    companies,
    desk,
    deskBySymbol,
    cards: cardResult.cards,
    cardBySymbol,
    latestSession: desk.latestSession ?? screener.sessions[0] ?? null,
    market,
    marketRisk: market.marketRisk,
    detailCache: new Map(),
  };
}

// ---------------------------------------------------------------------------
// Stock facts assembly (reuses Stocks Pro pills/setup where available)
// ---------------------------------------------------------------------------

function confidenceFromCardLabel(
  label: NonNullable<StocksProCard["setup"]>["confidence"],
): number | null {
  switch (label) {
    case "High":
      return 85;
    case "Medium":
      return 70;
    case "Low":
      return 50;
    default:
      return null;
  }
}

function confidenceFromGrade(grade: SignalDeskRow["grade"]): number {
  return grade === "A" ? 85 : grade === "B" ? 70 : 50;
}

function uniqueTargets(values: readonly (number | null | undefined)[]): number[] {
  const out: number[] = [];
  for (const value of values) {
    if (!isNum(value) || value <= 0) continue;
    const rounded = roundNumber(value) ?? value;
    if (!out.includes(rounded)) out.push(rounded);
  }
  return out.slice(0, 3);
}

function appendProjectionTarget(
  entry: number,
  stop: number,
  side: "buy" | "sell",
  targets: number[],
  bases: string[],
): void {
  // The client's cards show TP1/TP2/TP3. Engine/card setups often carry two
  // targets; extend the ladder with the first R multiple beyond the last
  // stored target and label its derivation. No target is fabricated without
  // the entry/stop risk it comes from.
  if (targets.length === 0 || targets.length >= 3) return;
  const risk = Math.abs(entry - stop);
  if (!(risk > 0)) return;
  const direction = side === "buy" ? 1 : -1;
  const last = targets[targets.length - 1]!;
  for (const multiple of [3.5, 5, 7]) {
    const candidate = roundNumber(entry + direction * multiple * risk);
    if (candidate === null) continue;
    const beyond = direction > 0 ? candidate > last : candidate < last;
    if (!beyond || targets.includes(candidate)) continue;
    targets.push(candidate);
    bases.push(`${multiple}R projection`);
    return;
  }
}

function setupFactFromCard(
  setup: NonNullable<StocksProCard["setup"]>,
  deskRow: SignalDeskRow | null,
): IntelligenceSetupFact {
  const targets = uniqueTargets([setup.target1, setup.target2]);
  const targetBases = targets.map((_, index) =>
    index === 0 && targets.length === 1
      ? "Detected setup target"
      : index === 0
        ? "Detected setup target"
        : "2× target-1 extension",
  );
  appendProjectionTarget(setup.entry, setup.stop, setup.side, targets, targetBases);
  return {
    label: setup.label,
    status: setup.status,
    side: setup.side,
    entry: setup.entry,
    stop: setup.stop,
    targets,
    riskReward: setup.riskReward,
    confidence:
      confidenceFromCardLabel(setup.confidence) ??
      (deskRow ? confidenceFromGrade(deskRow.grade) : null),
    reasons: setup.reasons.slice(0, 4),
    targetBases,
  };
}

function setupFactFromDesk(row: SignalDeskRow): IntelligenceSetupFact | null {
  const setup: SignalDeskSetup | null = row.setup;
  if (!setup) return null;
  const side: IntelligenceSetupFact["side"] =
    row.bias === "bearish" ? "sell" : row.bias === "bullish" ? "buy" : "neutral";
  const targets = uniqueTargets([setup.target]);
  return {
    label: setup.label,
    status: setup.status,
    side,
    entry: setup.entry,
    stop: setup.stop,
    targets,
    riskReward: setup.riskReward,
    confidence: confidenceFromGrade(row.grade),
    reasons: setup.reasons.slice(0, 4),
    targetBases: targets.length > 0 ? ["Detected setup target"] : [],
  };
}

function setupFactFromPlan(plan: TradeLevelPlan): IntelligenceSetupFact {
  return {
    label: plan.name,
    status: plan.status,
    side: plan.side,
    entry: plan.entry,
    stop: plan.stop,
    targets: uniqueTargets(plan.targets),
    riskReward: plan.riskReward,
    confidence: plan.confidence,
    reasons: plan.reasons.slice(0, 4),
    targetBases: plan.targetBases.slice(0, 3),
  };
}

function pressureForSymbol(
  universe: Universe,
  symbol: string,
): PressureProxyResult {
  const fromRow = universe.market.pressureBySymbol.get(symbol);
  if (fromRow) return fromRow;
  const row = universe.screenBySymbol.get(symbol) ?? null;
  const card = universe.cardBySymbol.get(symbol) ?? null;
  return eodPressureProxy(pressureInputFromRow(row, card));
}

function factsForSymbol(
  universe: Universe,
  symbol: string,
  options: {
    candles?: readonly Candle[];
    plans?: readonly TradeLevelPlan[];
  } = {},
): IntelligenceStockFacts {
  const upper = symbol.toUpperCase();
  const card = universe.cardBySymbol.get(upper) ?? null;
  const deskRow = universe.deskBySymbol.get(upper) ?? null;
  const row = universe.screenBySymbol.get(upper) ?? null;
  const company = universe.companies.get(upper) ?? null;
  const candles = options.candles ?? [];

  let plans = options.plans ?? null;
  if (!card && !deskRow && !plans && candles.length >= 20) {
    plans = detectTradeLevels(candles.slice(-600), {
      symbol: upper,
      limit: 3,
      minConfidence: 25,
      minRiskReward: 0.8,
    });
  }

  let setup: IntelligenceSetupFact | null = null;
  if (card?.setup) {
    setup = setupFactFromCard(card.setup, deskRow);
  } else if (deskRow?.setup) {
    setup = setupFactFromDesk(deskRow);
  } else if (plans && plans.length > 0) {
    setup = setupFactFromPlan(plans[0]!);
  }

  let smartMoney: IntelligenceStockFacts["smartMoney"] = "None";
  let accumulation: IntelligenceStockFacts["accumulation"] = "Weak";
  let distribution: IntelligenceStockFacts["distribution"] = "None";
  let breakout: IntelligenceStockFacts["breakout"] = "Low";
  let pillsAvailable = false;
  let wyckoffPhase: string | null = deskRow?.wyckoff ?? null;

  if (card) {
    smartMoney = card.ai.smartMoney;
    accumulation = card.ai.accumulation;
    distribution = card.ai.distribution;
    breakout = card.ai.breakout;
    pillsAvailable = true;
  } else if (candles.length >= 15) {
    const recent = candles.slice(-400);
    const wyckoff = analyzeWyckoff(recent);
    const read = smartMoneyRead(recent);
    const fallback = smartMoneyPillsFallback({
      readLevel: read?.level ?? null,
      readBias: read?.bias ?? null,
      wyckoffPhase: wyckoff.phase,
      volumeRatio: row?.volumeRatio ?? null,
      volumeBreakout: row?.volumeBreakout ?? false,
      aboveSma20: row?.aboveSma20 ?? null,
      rsi14: row?.rsi14 ?? null,
      macdState: row?.macdState ?? null,
    });
    smartMoney = fallback.smartMoney;
    accumulation = fallback.accumulation;
    distribution = fallback.distribution;
    breakout = fallback.breakout;
    pillsAvailable = fallback.pillsAvailable;
    wyckoffPhase = wyckoff.phase;
  }

  const price = row?.lastClose ?? card?.price ?? null;
  const changePercent = row?.changePercent ?? card?.changePercent ?? null;
  const trend = row?.trend ?? card?.trend ?? null;
  const bias: IntelligenceStockFacts["bias"] =
    deskRow?.bias ??
    card?.bias ??
    (trend === "up" ? "bullish" : trend === "down" ? "bearish" : "neutral");
  const avgDailyTurnover =
    deskRow?.liquidity.avgDailyTurnover ??
    (isNum(row?.turnover5d) ? row!.turnover5d! / 5 : null);
  return {
    symbol: upper,
    name: card?.name ?? company?.name ?? upper,
    sector: card?.sector ?? company?.sector ?? "Other",
    price,
    changePercent,
    bias,
    trend,
    aboveSma20: row?.aboveSma20 ?? null,
    aboveSma50: row?.aboveSma50 ?? null,
    aboveSma200: row?.aboveSma200 ?? null,
    sma20: row?.sma20 ?? null,
    sma50: row?.sma50 ?? null,
    rsi14: row?.rsi14 ?? card?.rsi14 ?? null,
    rsiPrev: row?.rsiPrev ?? null,
    volumeRatio: row?.volumeRatio ?? card?.volumeRatio ?? null,
    volumeBreakout: row?.volumeBreakout ?? false,
    avgDailyTurnover,
    position52w: row?.position52w ?? card?.position52w ?? null,
    return1M: row?.return1M ?? null,
    volatility3M: row?.volatility3M ?? null,
    maxDrawdown1Y: row?.maxDrawdown1Y ?? null,
    atrPercent: row?.atrPercent ?? card?.atrPercent ?? null,
    avgAbsMove20: row?.avgAbsMove20 ?? null,
    macdState: row?.macdState ?? null,
    high: row?.lastHigh ?? card?.high ?? null,
    low: row?.lastLow ?? card?.low ?? null,
    smartMoney,
    accumulation,
    distribution,
    breakout,
    pillsAvailable,
    setup,
    wyckoff: wyckoffPhase,
    signals: deskRow?.signals ?? [],
    asOf: universe.asOfBySymbol.get(upper) ?? deskRow?.asOf ?? null,
  };
}

// ---------------------------------------------------------------------------
// Floorsheet and sector compare helpers
// ---------------------------------------------------------------------------

function readLatestFloorsheetForSymbol(
  store: PersonalStore,
  namespace: string,
  symbol: string,
): { classification: LargeTradeClassification; date: string | null } {
  const keys = store.listSnapshotKeys(namespace, "floorsheet");
  let checked = 0;
  for (const key of keys) {
    if (checked >= MAX_FLOORSHEET_SEARCH_DATES) break;
    checked += 1;
    const data = store.getSnapshot<unknown[]>(namespace, "floorsheet", key);
    if (!Array.isArray(data)) continue;
    const trades: FloorsheetTradeLike[] = [];
    let latestBusinessDate: string | null = null;
    for (const raw of data) {
      if (!raw || typeof raw !== "object") continue;
      const record = raw as Record<string, unknown>;
      if (String(record.symbol ?? "").toUpperCase() !== symbol) continue;
      trades.push({
        symbol: String(record.symbol ?? symbol),
        amount: isNum(record.amount as number) ? (record.amount as number) : null,
        quantity: isNum(record.quantity as number)
          ? (record.quantity as number)
          : null,
        rate: isNum(record.rate as number) ? (record.rate as number) : null,
      });
      if (typeof record.businessDate === "string") {
        const day = dateOnly(record.businessDate);
        if (day && (!latestBusinessDate || day > latestBusinessDate)) {
          latestBusinessDate = day;
        }
      }
    }
    if (trades.length === 0) continue;
    return {
      classification: classifyLargeTrade(trades),
      date: latestBusinessDate ?? dateOnly(key) ?? key.slice(0, 10),
    };
  }
  return { classification: classifyLargeTrade([]), date: null };
}

function readLatestFloorsheetHighAlerts(
  store: PersonalStore,
  namespace: string,
  symbols: ReadonlySet<string>,
): Array<{
  symbol: string;
  date: string | null;
  status: "High" | "Normal" | "Unknown";
  threshold: number | null;
  largeCount: number;
  tradeCount: number;
}> {
  const keys = store.listSnapshotKeys(namespace, "floorsheet");
  if (keys.length === 0) return [];
  const key = keys[0]!;
  const data = store.getSnapshot<unknown[]>(namespace, "floorsheet", key);
  if (!Array.isArray(data)) return [];
  const bySymbol = new Map<string, FloorsheetTradeLike[]>();
  for (const raw of data) {
    if (!raw || typeof raw !== "object") continue;
    const record = raw as Record<string, unknown>;
    const symbol = String(record.symbol ?? "").toUpperCase();
    if (!symbol || !symbols.has(symbol)) continue;
    const list = bySymbol.get(symbol) ?? [];
    list.push({
      symbol,
      amount: isNum(record.amount as number) ? (record.amount as number) : null,
      quantity: isNum(record.quantity as number)
        ? (record.quantity as number)
        : null,
      rate: isNum(record.rate as number) ? (record.rate as number) : null,
    });
    bySymbol.set(symbol, list);
  }
  const out: Array<{
    symbol: string;
    date: string | null;
    status: "High" | "Normal" | "Unknown";
    threshold: number | null;
    largeCount: number;
    tradeCount: number;
  }> = [];
  for (const [symbol, trades] of bySymbol.entries()) {
    const classification = classifyLargeTrade(trades);
    if (classification.status !== "High") continue;
    out.push({
      symbol,
      date: dateOnly(key) ?? key.slice(0, 10),
      status: classification.status,
      threshold: classification.threshold,
      largeCount: classification.largeCount,
      tradeCount: classification.tradeCount,
    });
  }
  return out.slice(0, 10);
}

function computeSectorCompare(
  universe: Universe,
  symbol: string,
  sector: string,
  stockChange: number | null,
): IntelligenceStockDetail["sectorCompare"] {
  const peers: Array<{ symbol: string; change: number | null }> = [];
  const seen = new Set<string>();
  for (const [peerSymbol, company] of universe.companies.entries()) {
    if (company.sector !== sector) continue;
    seen.add(peerSymbol);
    const row = universe.screenBySymbol.get(peerSymbol);
    peers.push({
      symbol: peerSymbol,
      change: isNum(row?.changePercent) ? row!.changePercent! : null,
    });
  }
  if (!seen.has(symbol)) {
    seen.add(symbol);
    peers.push({ symbol, change: stockChange });
  } else if (isNum(stockChange)) {
    const existing = peers.find((peer) => peer.symbol === symbol);
    if (existing) existing.change = stockChange;
  }
  if (peers.length === 0) {
    return {
      sector,
      sectorAvgChange: null,
      stockChange: roundNumber(stockChange),
      rankInSector: null,
      sectorCount: 0,
      relStrength: null,
    };
  }
  const changes = peers
    .map((peer) => peer.change)
    .filter(isNum);
  const sectorAvgChange =
    changes.length > 0
      ? roundNumber(
          changes.reduce((sum, value) => sum + value, 0) / changes.length,
        )
      : null;
  const ranked = peers
    .filter((peer): peer is { symbol: string; change: number } => isNum(peer.change))
    .sort((a, b) => b.change - a.change || a.symbol.localeCompare(b.symbol));
  const rankIndex = ranked.findIndex((peer) => peer.symbol === symbol);
  return {
    sector,
    sectorAvgChange,
    stockChange: roundNumber(stockChange),
    rankInSector: rankIndex >= 0 ? rankIndex + 1 : null,
    sectorCount: peers.length,
    relStrength:
      isNum(stockChange) && isNum(sectorAvgChange)
        ? roundNumber(stockChange - sectorAvgChange)
        : null,
  };
}

function detailUnavailable(
  symbol: string,
  checks: {
    hasFundamentals: boolean;
    hasFloorsheet: boolean;
    hasNews: boolean;
  },
): Array<{ feature: string; reason: string }> {
  const out = INTELLIGENCE_UNAVAILABLE.map((item) => ({ ...item }));
  if (!checks.hasFundamentals) {
    out.push({
      feature: "Stored fundamentals snapshot",
      reason: `No stored fundamentals snapshot for ${symbol}; fundamental score, ratios and valuation are Unknown.`,
    });
  }
  if (!checks.hasFloorsheet) {
    out.push({
      feature: "Floorsheet large-trade classification",
      reason: `No stored floorsheet rows exist for ${symbol}; largeTrade is Unknown.`,
    });
  }
  if (!checks.hasNews) {
    out.push({
      feature: "Stored news headlines for this symbol",
      reason: `No stored headline mentions ${symbol}; news risk and the no-negative-news checklist stay Unknown.`,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Learning from real stored setup history (small liquid sample, cached)
// ---------------------------------------------------------------------------

const LEARNING_SYMBOL_LIMIT = 4;
const LEARNING_WINDOW = 500;
const LEARNING_MIN_CANDLES = 160;

function computeLearning(
  store: PersonalStore,
  universe: Universe,
): { strategies: IntelligenceLearningStrategy[]; notes: string[] } {
  const deskSymbols = universe.desk.rows
    .filter((row) => !row.stale)
    .slice(0, 16)
    .map((row) => row.symbol.toUpperCase());
  const candidateSymbols =
    deskSymbols.length > 0
      ? deskSymbols
      : [...universe.screenBySymbol.values()]
          .sort(
            (a, b) =>
              (b.turnover5d ?? 0) - (a.turnover5d ?? 0) ||
              a.symbol.localeCompare(b.symbol),
          )
          .slice(0, 16)
          .map((row) => row.symbol.toUpperCase());
  const loaded: Candle[][] = [];
  for (const symbol of candidateSymbols) {
    if (loaded.length >= LEARNING_SYMBOL_LIMIT) break;
    const { candles } = store.getCandleSeries(universe.namespace, symbol);
    if (candles.length >= LEARNING_MIN_CANDLES) {
      loaded.push(candles.slice(-LEARNING_WINDOW));
    }
  }
  const systems: Array<{
    id: string;
    label: string;
    system: SetupSystem;
  }> = [
    { id: "setup-chart-pattern", label: "Chart patterns", system: "chart-pattern" },
    { id: "setup-smc", label: "SMC order blocks & sweeps", system: "smc" },
    { id: "setup-vsa", label: "VSA volume signals", system: "vsa" },
    { id: "setup-wyckoff", label: "Wyckoff phases", system: "wyckoff" },
    { id: "setup-divergence", label: "RSI divergence", system: "divergence" },
  ];
  const samples: LearningSampleInput[] = systems.map(({ id, label, system }) => {
    let sample = 0;
    let wins = 0;
    let returnSum = 0;
    let symbols = 0;
    for (const candles of loaded) {
      const history = setupHistory(candles, system, { horizons: [5] });
      const five = history.stats.find((stats) => stats.horizon === 5);
      if (!five || five.sample <= 0) continue;
      sample += five.sample;
      wins += five.wins;
      returnSum += (five.avgReturn ?? 0) * five.sample;
      symbols += 1;
    }
    return { id, label, sample, wins, returnSum, symbols };
  });
  return buildLearning(samples);
}

// ---------------------------------------------------------------------------
// Overview computation (cached on the data-version universe)
// ---------------------------------------------------------------------------

function computeOverview(
  deps: IntelligenceServiceDeps,
  universe: Universe,
): IntelligenceOverviewResponse {
  const store = deps.store;
  const namespace = universe.namespace;
  const fundamentalsMaps = preloadFundamentals(store, namespace);
  const actionsBySymbol = preloadCorporateActions(store, namespace);
  const ledgerAll = ledgerFacts(store);
  const ledgerBySymbol = new Map<string, CorporateLedgerAlertFact[]>();
  for (const entry of ledgerAll) {
    const list = ledgerBySymbol.get(entry.symbol) ?? [];
    list.push(entry);
    ledgerBySymbol.set(entry.symbol, list);
  }
  const newsIndex = loadNewsIndex(store, namespace);
  const referenceDate = universe.latestSession ?? currentNptDate();

  const computed: Array<{
    symbol: string;
    facts: IntelligenceStockFacts;
    fundamental: FundamentalAnalysis;
    risk: ReturnType<typeof assessRisk>;
    summary: IntelligenceStockSummary;
    pressure: PressureProxyResult;
  }> = [];

  for (const card of universe.cards) {
    const symbol = card.symbol.toUpperCase();
    const latestSnap = fundamentalsMaps.latest.get(symbol) ?? null;
    const historySnap = fundamentalsMaps.history.get(symbol) ?? [];
    const fundamental = analyzeFundamentals({
      latest: latestSnap,
      history: historySnap,
    });
    const facts = factsForSymbol(universe, symbol);
    const actions = actionsBySymbol.get(symbol) ?? [];
    const ledger = ledgerBySymbol.get(symbol) ?? [];
    const risk = assessRisk({
      facts,
      fundamentals: fundamental,
      market: universe.marketRisk,
      news: newsForSymbol(newsIndex, symbol),
      hasCorporateSupplyOverhang: hasSupplyOverhang(
        actions,
        ledger,
        referenceDate,
      ),
      debtMetrics: debtMetricsFromSnapshots(latestSnap, historySnap),
    });
    const summary = buildStockSummary(facts, fundamental, risk);
    const pressure = pressureForSymbol(universe, symbol);
    computed.push({ symbol, facts, fundamental, risk, summary, pressure });
  }

  const summaries = computed
    .map((item) => item.summary)
    .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
  const summaryBySymbol = new Map(
    summaries.map((summary) => [summary.symbol, summary]),
  );
  const counts = {
    scanned: summaries.length,
    strong: summaries.filter((summary) => summary.status === "Strong").length,
    watch: summaries.filter((summary) => summary.status === "Watch").length,
    risk: summaries.filter((summary) => summary.status === "Risk").length,
    avoid: summaries.filter((summary) => summary.status === "Avoid").length,
  };

  let pillSymbols = 0;
  let activeCount = 0;
  let distributionCount = 0;
  for (const item of computed) {
    if (!item.facts.pillsAvailable) continue;
    pillSymbols += 1;
    if (
      item.facts.smartMoney === "High" ||
      item.facts.smartMoney === "Medium" ||
      item.facts.accumulation === "Strong" ||
      item.facts.accumulation === "Moderate"
    ) {
      activeCount += 1;
    }
    if (
      item.facts.distribution === "High" ||
      item.facts.distribution === "Medium"
    ) {
      distributionCount += 1;
    }
  }
  let marketSmartMoney: "Active" | "Mixed" | "Quiet" | "Unknown" = "Unknown";
  if (computed.length > 0 && pillSymbols > 0) {
    if (activeCount === 0 && distributionCount === 0) marketSmartMoney = "Quiet";
    else if (activeCount > 0 && distributionCount > 0) marketSmartMoney = "Mixed";
    else if (activeCount > 0) marketSmartMoney = "Active";
    else marketSmartMoney = "Mixed";
  }

  const risky = computed
    .filter((item) => isNum(item.risk.score) && item.risk.score >= 70)
    .sort(
      (a, b) =>
        (b.risk.score ?? 0) - (a.risk.score ?? 0) ||
        a.symbol.localeCompare(b.symbol),
    );
  const earlyWarning = buildEarlyWarnings({
    advancing: universe.market.breadth.advancing,
    declining: universe.market.breadth.declining,
    unchanged: universe.market.breadth.unchanged,
    advancesDeclinesRatio: universe.market.breadth.ratio,
    indexClose: universe.market.index.close,
    indexSma20: universe.market.index.sma20,
    indexSma50: universe.market.index.sma50,
    indexChangePercent: universe.market.index.changePercent,
    avgVolatility3M: universe.market.avgVolatility3M,
    avgAtrPercent: universe.market.avgAtrPercent,
    riskySymbols: risky.slice(0, 10).map((item) => item.symbol),
    scanned: summaries.length,
    topDecliners: universe.market.topDecliners,
    highVolSymbols: universe.market.highVolSymbols,
  });
  const signals = buildMarketSignals({
    index: {
      symbol: INDEX_SYMBOL,
      value: universe.market.index.value,
      changePercent: universe.market.index.changePercent,
    },
    breadth: universe.market.breadth,
    buyPressure: universe.market.buyPressure,
    sellPressure: universe.market.sellPressure,
    orderImbalance: universe.market.orderImbalance,
    smartMoney: marketSmartMoney,
    psychology: universe.market.psychology,
    priceVolume: universe.market.priceVolume,
    sectorRotation: universe.market.sectorRotation,
  });

  const dividendSymbols = new Set<string>();
  const bonusSymbols = new Set<string>();
  for (const [symbol, actions] of actionsBySymbol.entries()) {
    for (const action of actions) {
      if (/dividend/i.test(action.type)) dividendSymbols.add(symbol);
      if (/bonus/i.test(action.type)) bonusSymbols.add(symbol);
    }
  }
  for (const [symbol, entries] of ledgerBySymbol.entries()) {
    for (const entry of entries) {
      if (/dividend/i.test(entry.kind)) dividendSymbols.add(symbol);
      if (/bonus/i.test(entry.kind)) bonusSymbols.add(symbol);
    }
  }
  for (const [symbol, snapshot] of fundamentalsMaps.latest.entries()) {
    if (hasDividendMetric(snapshot)) dividendSymbols.add(symbol.toUpperCase());
  }
  for (const [symbol, snapshots] of fundamentalsMaps.history.entries()) {
    if (snapshots.some((snapshot) => hasDividendMetric(snapshot))) {
      dividendSymbols.add(symbol.toUpperCase());
    }
  }
  const factsBySymbol = new Map(
    computed.map((item) => [item.symbol, item.facts]),
  );
  const watchlists: IntelligenceWatchlist[] = buildWatchlists({
    summaries,
    factsBySymbol,
    dividendSymbols,
    bonusSymbols,
  });

  const allAlerts: IntelligenceAlertItem[] = [];
  const setupAlertRows: Array<{
    symbol: string;
    setup: IntelligenceSetupFact;
    date: string | null;
  }> = [];
  for (const row of universe.desk.rows) {
    if (setupAlertRows.length >= 25) break;
    if (!row.setup || row.stale) continue;
    const symbol = row.symbol.toUpperCase();
    if (!summaryBySymbol.has(symbol)) continue;
    const setup = setupFactFromDesk(row);
    if (!setup) continue;
    setupAlertRows.push({
      symbol,
      setup,
      date:
        dateOnly(row.asOf) ??
        dateOnly(universe.asOfBySymbol.get(symbol)) ??
        referenceDate,
    });
  }
  allAlerts.push(...buildSetupAlerts(setupAlertRows));

  const tradePlans: TradeAlertPlan[] = [];
  for (const summary of summaries.slice(0, MAX_TRADE_ALERT_SYMBOLS)) {
    const { candles } = store.getCandleSeries(namespace, summary.symbol);
    if (candles.length < 30) continue;
    const recent = candles.slice(-600);
    const plans = detectTradeLevels(recent, {
      symbol: summary.symbol,
      limit: 3,
      minConfidence: 25,
      minRiskReward: 0.8,
    });
    for (const plan of plans) {
      if (plan.result.state !== "target-hit" && plan.result.state !== "stopped") {
        continue;
      }
      const exitCandle =
        plan.result.exitIndex !== null
          ? recent[plan.result.exitIndex]
          : undefined;
      tradePlans.push({
        symbol: summary.symbol,
        planId: plan.id,
        name: plan.name,
        side: plan.side,
        entry: plan.entry,
        stop: plan.stop,
        targets: plan.targets,
        state: plan.result.state,
        exitDate: dateOnly(exitCandle?.timestamp ?? null),
        exitPrice: plan.result.exitPrice,
        hitTargetIndex: plan.result.hitTargetIndex,
        profitPercent: plan.result.profitPercent,
      });
    }
  }
  allAlerts.push(...buildTradeResultAlerts(tradePlans));

  allAlerts.push(
    ...buildCorporateAlerts({
      actions: [...actionsBySymbol.values()].flat(),
      ledger: ledgerAll,
      referenceDate,
    }),
  );

  const allChanges: IntelligenceFundamentalChange[] = [];
  const fundamentalSymbols = new Set([
    ...fundamentalsMaps.latest.keys(),
    ...fundamentalsMaps.history.keys(),
  ]);
  for (const symbol of [...fundamentalSymbols].sort()) {
    allChanges.push(
      ...findFundamentalChanges({
        symbol,
        latest: fundamentalsMaps.latest.get(symbol) ?? null,
        history: fundamentalsMaps.history.get(symbol) ?? [],
      }),
    );
  }
  allChanges.sort(
    (a, b) =>
      (b.date ?? "").localeCompare(a.date ?? "") ||
      a.symbol.localeCompare(b.symbol),
  );
  allAlerts.push(...buildFundamentalChangeAlerts(allChanges.slice(0, 40)));

  allAlerts.push(
    ...buildRiskAlerts(
      risky.slice(0, 20).map((item) => ({
        symbol: item.symbol,
        riskScore: item.risk.score,
        riskLevel: item.risk.level,
        categories: item.risk.categories,
        date: referenceDate,
      })),
    ),
  );

  allAlerts.push(
    ...buildMarketAlerts({
      latestSession: universe.latestSession,
      psychology: universe.market.psychology,
      earlyWarnings: earlyWarning,
    }),
  );

  const orderRows = computed
    .map((item) => ({
      symbol: item.symbol,
      buyPressure: item.pressure.buyPressure,
      sellPressure: item.pressure.sellPressure,
      orderImbalance: item.pressure.orderImbalance,
      volumeRatio: item.facts.volumeRatio,
      date:
        dateOnly(universe.asOfBySymbol.get(item.symbol)) ?? universe.latestSession,
    }))
    .filter(
      (row) => row.orderImbalance !== null && Math.abs(row.orderImbalance) >= 40,
    )
    .sort(
      (a, b) =>
        Math.abs(b.orderImbalance ?? 0) - Math.abs(a.orderImbalance ?? 0) ||
        a.symbol.localeCompare(b.symbol),
    )
    .slice(0, 25);
  const floorsheetAlerts = readLatestFloorsheetHighAlerts(
    store,
    namespace,
    new Set(computed.map((item) => item.symbol)),
  );
  allAlerts.push(
    ...buildOrderFlowAlerts({ rows: orderRows, largeTrades: floorsheetAlerts }),
  );

  const alerts = mergeAlerts(allAlerts, 60);
  const learning = computeLearning(store, universe);
  const unavailable = INTELLIGENCE_UNAVAILABLE.map((item) => ({ ...item }));

  const response: IntelligenceOverviewResponse = {
    providerId: namespace,
    generatedAt: new Date().toISOString(),
    latestSession: universe.latestSession,
    basis: { ...INTELLIGENCE_BASIS },
    counts,
    market: {
      index: {
        symbol: INDEX_SYMBOL,
        value: universe.market.index.value,
        changePercent: universe.market.index.changePercent,
      },
      breadth: {
        advancing: universe.market.breadth.advancing,
        declining: universe.market.breadth.declining,
        unchanged: universe.market.breadth.unchanged,
        ratio: universe.market.breadth.ratio,
      },
      buyPressure: universe.market.buyPressure,
      sellPressure: universe.market.sellPressure,
      orderImbalance: universe.market.orderImbalance,
      smartMoney: marketSmartMoney,
      psychology: {
        state: universe.market.psychology.state,
        score: universe.market.psychology.score,
        label: universe.market.psychology.label,
      },
      earlyWarning,
      sectorRotation: universe.market.sectorRotation,
      signals,
      priceVolume: universe.market.priceVolume,
    },
    topStocks: summaries.slice(0, 25),
    watchlists,
    alerts,
    learning,
    unavailable,
  };
  universe.overview = response;
  universe.summaries = summaries;
  universe.summaryBySymbol = summaryBySymbol;
  return response;
}

// ---------------------------------------------------------------------------
// Stock detail computation (one symbol, reuses cached universe maps)
// ---------------------------------------------------------------------------

function computeStockDetail(
  deps: IntelligenceServiceDeps,
  universe: Universe,
  namespace: string,
  rawSymbol: string,
): IntelligenceStockDetail | null {
  const symbol = rawSymbol.trim().toUpperCase();
  if (!symbol) return null;
  const cached = universe.detailCache.get(symbol);
  if (cached) return cached;
  const store = deps.store;
  const company = universe.companies.get(symbol) ?? null;
  const row = universe.screenBySymbol.get(symbol) ?? null;
  const card = universe.cardBySymbol.get(symbol) ?? null;
  const deskRow = universe.deskBySymbol.get(symbol) ?? null;
  const series = store.getCandleSeries(namespace, symbol);
  const candles = series.candles ?? [];
  if (!company && !row && !card && !deskRow && candles.length === 0) {
    return null;
  }

  const recent = candles.slice(-600);
  const plans =
    recent.length >= 20
      ? detectTradeLevels(recent, {
          symbol,
          limit: 5,
          minConfidence: 25,
          minRiskReward: 0.8,
        })
      : [];
  const fundamentalRaw = loadFundamentalsForSymbol(store, namespace, symbol);
  const fundamentals = analyzeFundamentals({
    latest: fundamentalRaw.latest,
    history: fundamentalRaw.history,
  });
  const facts = factsForSymbol(universe, symbol, { candles, plans });
  const actionsEntry = store.getSnapshotWithProvenance<unknown[]>(
    namespace,
    "corporateActions",
    symbol,
  );
  const actions = normalizeCorporateActions(symbol, actionsEntry?.data);
  const ledger = ledgerFacts(store, symbol);
  const newsIndex = loadNewsIndex(store, namespace);
  const news = newsForSymbol(newsIndex, symbol);
  const referenceDate = universe.latestSession ?? currentNptDate();
  const risk = assessRisk({
    facts,
    fundamentals,
    market: universe.marketRisk,
    news,
    hasCorporateSupplyOverhang: hasSupplyOverhang(actions, ledger, referenceDate),
    debtMetrics: debtMetricsFromSnapshots(
      fundamentalRaw.latest,
      fundamentalRaw.history,
    ),
  });
  const summary =
    universe.summaryBySymbol?.get(symbol) ??
    buildStockSummary(facts, fundamentals, risk);
  const pressure = pressureForSymbol(universe, symbol);
  const large = readLatestFloorsheetForSymbol(store, namespace, symbol);
  const priceVolume =
    candles.length >= 6
      ? priceVolumeFromCandles(candles.slice(-30))
      : null;
  const sectorCompare = computeSectorCompare(
    universe,
    symbol,
    summary.sector,
    summary.changePercent,
  );
  const checklist = buildChecklist({
    facts,
    fundamentals,
    risk,
    market: universe.marketRisk,
    news,
  });
  const conclusion = buildStockConclusion({
    facts,
    summary,
    pressure,
    largeTrade: large.classification,
    largeTradeDate: large.date,
    fundamentals,
    risk,
    priceVolume,
    sectorCompare,
  });
  const invalidation = buildStockInvalidation(facts);

  const alerts: IntelligenceAlertItem[] = [];
  if (facts.setup) {
    alerts.push(
      ...buildSetupAlerts([
        {
          symbol,
          setup: facts.setup,
          date: dateOnly(facts.asOf) ?? universe.latestSession,
        },
      ]),
    );
  }
  const tradePlans: TradeAlertPlan[] = [];
  for (const plan of plans) {
    if (plan.result.state !== "target-hit" && plan.result.state !== "stopped") {
      continue;
    }
    const exitCandle =
      plan.result.exitIndex !== null ? recent[plan.result.exitIndex] : undefined;
    tradePlans.push({
      symbol,
      planId: plan.id,
      name: plan.name,
      side: plan.side,
      entry: plan.entry,
      stop: plan.stop,
      targets: plan.targets,
      state: plan.result.state,
      exitDate: dateOnly(exitCandle?.timestamp ?? null),
      exitPrice: plan.result.exitPrice,
      hitTargetIndex: plan.result.hitTargetIndex,
      profitPercent: plan.result.profitPercent,
    });
  }
  if (tradePlans.length > 0) {
    alerts.push(...buildTradeResultAlerts(tradePlans));
  }
  alerts.push(
    ...buildCorporateAlerts({ actions, ledger, referenceDate }),
  );
  const fundamentalChanges = findFundamentalChanges({
    symbol,
    latest: fundamentalRaw.latest,
    history: fundamentalRaw.history,
  });
  if (fundamentalChanges.length > 0) {
    alerts.push(...buildFundamentalChangeAlerts(fundamentalChanges));
  }
  alerts.push(
    ...buildRiskAlerts([
      {
        symbol,
        riskScore: risk.score,
        riskLevel: risk.level,
        categories: risk.categories,
        date: universe.latestSession,
      },
    ]),
  );
  const orderRows =
    pressure.orderImbalance !== null
      ? [
          {
            symbol,
            buyPressure: pressure.buyPressure,
            sellPressure: pressure.sellPressure,
            orderImbalance: pressure.orderImbalance,
            volumeRatio: facts.volumeRatio,
            date: universe.latestSession,
          },
        ]
      : [];
  const largeTradeAlerts = large.date
    ? [
        {
          symbol,
          date: large.date,
          status: large.classification.status,
          threshold: large.classification.threshold,
          largeCount: large.classification.largeCount,
          tradeCount: large.classification.tradeCount,
        },
      ]
    : [];
  alerts.push(
    ...buildOrderFlowAlerts({ rows: orderRows, largeTrades: largeTradeAlerts }),
  );
  alerts.push(
    ...buildMarketAlerts({
      latestSession: universe.latestSession,
      psychology: universe.market.psychology,
      earlyWarnings:
        universe.overview?.market.earlyWarning ??
        buildEarlyWarnings({
          advancing: universe.market.breadth.advancing,
          declining: universe.market.breadth.declining,
          unchanged: universe.market.breadth.unchanged,
          advancesDeclinesRatio: universe.market.breadth.ratio,
          indexClose: universe.market.index.close,
          indexSma20: universe.market.index.sma20,
          indexSma50: universe.market.index.sma50,
          indexChangePercent: universe.market.index.changePercent,
          avgVolatility3M: universe.market.avgVolatility3M,
          avgAtrPercent: universe.market.avgAtrPercent,
          riskySymbols: [],
          scanned: 0,
          topDecliners: universe.market.topDecliners,
          highVolSymbols: universe.market.highVolSymbols,
        }),
    }),
  );
  const mergedAlerts = mergeAlerts(alerts, 60);

  const detail: IntelligenceStockDetail = {
    ...summary,
    buyPressure: roundNumber(pressure.buyPressure),
    sellPressure: roundNumber(pressure.sellPressure),
    orderImbalance: roundNumber(pressure.orderImbalance),
    volumeVsAverage: roundNumber(facts.volumeRatio),
    largeTrade: large.classification.status,
    fundamental: {
      score: fundamentals.score,
      rating: fundamentals.rating,
      pe: fundamentals.pe,
      pb: fundamentals.pb,
      roe: fundamentals.roe,
      roa: fundamentals.roa,
      eps: fundamentals.eps,
      latestPeriod: fundamentals.latestPeriod,
      notes: fundamentals.notes,
    },
    risk: {
      score: risk.score,
      level: risk.level,
      categories: risk.categories,
    },
    checklist,
    conclusion,
    invalidation,
    valuation: fundamentals.valuation,
    priceVolume,
    sectorCompare,
    targetsBasis: facts.setup?.targetBases ?? [],
    holdingPeriod: "3–10 days",
    alerts: mergedAlerts,
    unavailable: detailUnavailable(symbol, {
      hasFundamentals: fundamentals.hasSnapshot,
      hasFloorsheet: large.classification.status !== "Unknown",
      hasNews: news.available && news.headlines.length > 0,
    }),
  };
  if (universe.detailCache.size >= 128) universe.detailCache.clear();
  universe.detailCache.set(symbol, detail);
  return detail;
}

// ---------------------------------------------------------------------------
// Cached service factory
// ---------------------------------------------------------------------------

export function createIntelligenceService(
  deps: IntelligenceServiceDeps,
): IntelligenceService {
  const universeByKey = new Map<string, Universe>();
  const universeInFlight = new Map<string, Promise<Universe>>();

  const ensureUniverse = async (namespace: string): Promise<Universe> => {
    const screener = await deps.screenerData(namespace);
    const key = `${deps.providerId}|${namespace}|${screener.key}`;
    const cached = universeByKey.get(key);
    if (cached) return cached;
    const pending = universeInFlight.get(key);
    if (pending) return pending;
    const work = buildUniverse(deps, namespace, screener)
      .then((universe) => {
        if (universeByKey.size >= 8) universeByKey.clear();
        universeByKey.set(key, universe);
        return universe;
      })
      .finally(() => {
        universeInFlight.delete(key);
      });
    universeInFlight.set(key, work);
    return work;
  };

  return {
    async getOverview(namespace: string): Promise<IntelligenceOverviewResponse> {
      const universe = await ensureUniverse(namespace);
      if (universe.overview) return universe.overview;
      return computeOverview(deps, universe);
    },
    async getStockDetail(
      namespace: string,
      symbol: string,
    ): Promise<IntelligenceStockDetail | null> {
      const trimmed = symbol.trim();
      if (!trimmed) return null;
      const universe = await ensureUniverse(namespace);
      return computeStockDetail(deps, universe, namespace, trimmed.toUpperCase());
    },
    async getSummaries(
      namespace: string,
    ): Promise<IntelligenceStockSummary[]> {
      const universe = await ensureUniverse(namespace);
      if (!universe.summaries) await computeOverview(deps, universe);
      return universe.summaries ?? [];
    },
  };
}