/**
 * News & Market Intelligence API bridge.
 *
 * Builds one deterministic corpus from stored free-source rows only:
 * - stored Merolagani news headlines (`news` snapshot),
 * - the existing `company-events.csv` reader (company announcements, dividend,
 *   AGM, right-share and sector-derived rows),
 * - stored corporate-action snapshots (cash dividend / right / bonus ratio
 *   evidence),
 * - stored IPO/FPO pipeline rows,
 * - stored `bonusPercent` ratio evidence.
 *
 * Every classification is the pure keyword/structure classifier from
 * `@stock/analytics`. There is no trained sentiment model, no official
 * NRB/SEBON notice feed and no economic calendar: those categories are marked
 * keyword-only or unavailable with reasons, and keyword matches carry an
 * explicit "not official notices/data" caveat. Dates are normalized; invalid
 * stored dates (for example `0001-11-30`) become `date: null` with a reason,
 * and symbols are attached only from stored tags or exact company/symbol
 * matches. Company-announcement rows are never silently truncated: the full
 * corpus is counted and paged with `limit`/`offset` (limit max 200).
 */
import {
  KEYWORD_ONLY_CAVEAT,
  NEWS_BASIS,
  NEWS_CATEGORY_DEFINITIONS,
  NEWS_CATEGORY_IDS,
  NEWS_UNAVAILABLE_ITEMS,
  classifyCompanyEvent,
  classifyIpoRow,
  classifyNewsHeadline,
  getNewsCategoryDefinition,
  normalizeNewsDate,
  parseNewsCategoryIds,
  resolveNewsSymbols,
  type IpoRowLike,
  type NewsCategoryId,
  type NewsCategoryMatch,
  type NewsCompanyRef,
  type NewsCoverage,
  type NewsItemBasis,
} from "@stock/analytics";
import type { PersonalStore } from "@stock/store";

// ---------------------------------------------------------------------------
// Response types (contract shapes) and inputs
// ---------------------------------------------------------------------------

export interface NewsCategoryInfo {
  id: NewsCategoryId;
  label: string;
  available: boolean;
  coverage: NewsCoverage;
  /** Matching items for this category BEFORE the `category` query filter. */
  count: number;
  basis: string;
  sources: string[];
  dateRange: { from: string | null; to: string | null } | null;
  unavailableReason: string | null;
}

export interface NewsIntelligenceItem {
  id: string;
  category: NewsCategoryId;
  categoryLabel: string;
  title: string;
  date: string | null;
  dateBasis: string;
  symbols: string[];
  sector: string | null;
  source: string;
  url: string | null;
  detail: string | null;
  basis: NewsItemBasis;
  caveat: string | null;
}

export interface NewsIntelligenceResponse {
  providerId: string;
  generatedAt: string;
  basis: {
    news: string;
    events: string;
    corporateActions: string;
    ipos: string;
    note: string;
  };
  categories: NewsCategoryInfo[];
  items: NewsIntelligenceItem[];
  total: number;
  limit: number;
  offset: number;
  unavailable: Array<{ feature: string; reason: string }>;
}

export interface NewsQuery {
  /** `null` means no category filter; `[]` means a filter with no valid ids. */
  categories: NewsCategoryId[] | null;
  symbol: string | null;
  sector: string | null;
  from: string | null;
  to: string | null;
  q: string | null;
  limit: number;
  offset: number;
}

/** Structural shape of the reader owned by app.ts (no import cycle). */
export interface NewsCompanyEvent {
  symbol: string;
  type: string;
  date: string | null;
  fiscalYear: string | null;
  title: string;
  detail: string | null;
  url: string | null;
  source: string | null;
  classification: string;
  fetchedAt: string | null;
}

export interface NewsCompanyEventsFileLike {
  modifiedAt: string;
  size: number;
  lastFetchedAt: string | null;
  events: NewsCompanyEvent[];
}

export interface NewsIntelligenceDeps {
  store: PersonalStore;
  providerId: string;
  readCompanyEvents: () => NewsCompanyEventsFileLike | null;
}

export interface NewsIntelligenceService {
  getNews(namespace: string, query: NewsQuery): Promise<NewsIntelligenceResponse>;
}

// ---------------------------------------------------------------------------
// Query parsing
// ---------------------------------------------------------------------------

const DEFAULT_NEWS_LIMIT = 50;
const MAX_NEWS_LIMIT = 200;
const MAX_NEWS_OFFSET = 1_000_000_000;

function isValidDay(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function integerParam(
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
): number | null {
  if (raw === null || raw.trim() === "") return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return null;
  return Math.min(max, Math.max(min, parsed));
}

/**
 * Parses `category, symbol, sector, from, to, q, limit, offset` query
 * parameters. Returns an `error` string for malformed limit/offset/dates;
 * unknown category ids are ignored by `parseNewsCategoryIds` (an all-invalid
 * filter selects nothing).
 */
export function parseNewsQuery(
  params: URLSearchParams,
): { query: NewsQuery } | { error: string } {
  const rawFrom = (params.get("from") ?? "").trim();
  const rawTo = (params.get("to") ?? "").trim();
  if (rawFrom && !isValidDay(rawFrom)) {
    return { error: "from must be a YYYY-MM-DD date" };
  }
  if (rawTo && !isValidDay(rawTo)) {
    return { error: "to must be a YYYY-MM-DD date" };
  }
  if (rawFrom && rawTo && rawFrom > rawTo) {
    return { error: "from must not be after to" };
  }
  const limit = integerParam(
    params.get("limit"),
    DEFAULT_NEWS_LIMIT,
    1,
    MAX_NEWS_LIMIT,
  );
  if (limit === null) return { error: "limit must be an integer" };
  const offset = integerParam(
    params.get("offset"),
    0,
    0,
    MAX_NEWS_OFFSET,
  );
  if (offset === null) return { error: "offset must be an integer" };

  const rawCategory = params.get("category");
  const categories =
    rawCategory !== null && rawCategory.trim() !== ""
      ? parseNewsCategoryIds(rawCategory)
      : null;
  const symbolRaw = normalizeSymbol(params.get("symbol") ?? "");
  const sectorRaw = (params.get("sector") ?? "").trim();
  const qRaw = (params.get("q") ?? "").trim();
  return {
    query: {
      categories,
      symbol: symbolRaw || null,
      sector: sectorRaw || null,
      from: rawFrom || null,
      to: rawTo || null,
      q: qRaw || null,
      limit,
      offset,
    },
  };
}

// ---------------------------------------------------------------------------
// Generic value helpers
// ---------------------------------------------------------------------------

function normalizeSymbol(value: string): string {
  return value.trim().toUpperCase();
}

function recordOf(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function stringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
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

function metricNumber(value: unknown): number | null {
  const direct = finiteOrNull(value);
  if (direct !== null) return direct;
  const record = recordOf(value);
  if (!record) return null;
  return finiteOrNull(record.value);
}

function storedTagList(value: unknown): string[] {
  const raw: unknown[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(/[;,]/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const symbol = normalizeSymbol(entry);
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push(symbol);
  }
  return out;
}

function categoryLabel(category: NewsCategoryId): string {
  return getNewsCategoryDefinition(category).label;
}

function categoryCaveat(category: NewsCategoryId): string | null {
  return getNewsCategoryDefinition(category).caveat;
}

// ---------------------------------------------------------------------------
// Source readers / item builders
// ---------------------------------------------------------------------------

function appendNewsHeadlineItems(
  items: NewsIntelligenceItem[],
  raw: unknown,
  index: number,
  companies: readonly NewsCompanyRef[],
): void {
  const record = recordOf(raw);
  if (!record) return;
  const title = stringOrNull(record.title);
  if (!title) return;
  const storedId = stringOrNull(record.id) ?? `news-${index + 1}`;
  const source = stringOrNull(record.source) ?? "Merolagani";
  const url = stringOrNull(record.url);
  const summary = stringOrNull(record.summary) ?? stringOrNull(record.detail);
  const storedSymbols = storedTagList(record.symbols);
  const publishedAt =
    stringOrNull(record.publishedAt) ??
    stringOrNull(record.published_at) ??
    stringOrNull(record.date);

  const classification = classifyNewsHeadline({
    title,
    detail: summary,
    storedSymbols,
    source,
    publishedAt,
    dateBasis: "stored publication date",
    companies,
    generalFeed: true,
  });
  const storedOnly = resolveNewsSymbols({
    storedSymbols,
    storedTagsOnly: true,
  });

  for (const match of classification.categories) {
    const definition = getNewsCategoryDefinition(match.category);
    const isNepseLatest = match.category === "nepse-latest";
    items.push({
      id: `news:${index}:${storedId}:${match.category}`,
      category: match.category,
      categoryLabel: definition.label,
      title,
      date: classification.date,
      dateBasis: classification.dateBasis,
      // General market headlines carry stored tags only; specific categories
      // may also attach exact stored company-name matches.
      symbols: isNepseLatest ? storedOnly : classification.symbols,
      sector: isNepseLatest ? null : classification.sector,
      source,
      url,
      detail: summary,
      basis: match.basis,
      caveat: match.caveat ?? definition.caveat,
    });
  }
}

function appendCompanyEventItems(
  items: NewsIntelligenceItem[],
  events: readonly NewsCompanyEvent[],
  index: number,
  companyBySymbol: ReadonlyMap<string, NewsCompanyRef>,
): void {
  const event = events[index];
  if (!event) return;
  const symbol = normalizeSymbol(event.symbol);
  const title = typeof event.title === "string" ? event.title.trim() : "";
  if (!symbol || !title) return;
  const company = companyBySymbol.get(symbol) ?? null;
  const classification = classifyCompanyEvent(
    {
      symbol,
      type: typeof event.type === "string" ? event.type : "",
      date: event.date,
      title,
      detail: event.detail,
      url: event.url,
      source: event.source,
      fiscalYear: event.fiscalYear,
    },
    { sector: company?.sector ?? null, includeSector: true },
  );
  const baseId = `event:${index}:${symbol}:${(event.type || "other").toLowerCase().replace(/[^a-z0-9]/g, "") || "other"}`;
  const source = stringOrNull(event.source) ?? "company-events";
  const url = stringOrNull(event.url);
  const detail = stringOrNull(event.detail);
  const symbols =
    classification.symbols.length > 0 ? classification.symbols : [symbol];
  const sector = classification.sector ?? company?.sector ?? null;

  const primary = classification.categories[0];
  const primaryCategory = classification.primaryCategory;
  items.push({
    id: `${baseId}:${primaryCategory}`,
    category: primaryCategory,
    categoryLabel: categoryLabel(primaryCategory),
    title,
    date: classification.date,
    dateBasis: classification.dateBasis,
    symbols,
    sector,
    source,
    url,
    detail,
    basis: classification.basis,
    caveat:
      classification.caveat ??
      primary?.caveat ??
      categoryCaveat(primaryCategory),
  });

  // Derived keyword-only matches on stored event text: bonus (dividend/AGM
  // titles only), M&A / NRB / SEBON regulatory keywords, and sector-news
  // derived from the stored company join or title sector names.
  const eventDate = normalizeNewsDate(event.date, "stored event date");
  for (const match of classification.categories.slice(1)) {
    addKeywordEventItem(items, {
      baseId,
      match,
      title,
      date: eventDate.date,
      dateBasis: eventDate.dateBasis,
      symbols,
      sector,
      source,
      url,
      detail,
    });
  }
}

function addKeywordEventItem(
  items: NewsIntelligenceItem[],
  args: {
    baseId: string;
    match: NewsCategoryMatch;
    title: string;
    date: string | null;
    dateBasis: string;
    symbols: string[];
    sector: string | null;
    source: string;
    url: string | null;
    detail: string | null;
  },
): void {
  const category = args.match.category;
  const definition = getNewsCategoryDefinition(category);
  items.push({
    id: `${args.baseId}:${category}`,
    category,
    categoryLabel: definition.label,
    title: args.title,
    date: args.date,
    dateBasis: args.dateBasis,
    symbols: args.symbols,
    sector: args.sector,
    source: args.source,
    url: args.url,
    detail: args.detail,
    basis: "keyword",
    caveat: args.match.caveat ?? definition.caveat,
  });
}

function actionAmountText(record: Record<string, unknown>): string {
  const ratio = stringOrNull(record.ratio);
  if (ratio) return ratio;
  const value = finiteOrNull(record.value);
  return value !== null ? `${value}%` : "";
}

function actionDate(record: Record<string, unknown>): {
  date: string | null;
  dateBasis: string;
} {
  const candidates: ReadonlyArray<[string, string]> = [
    ["exDate", "stored corporate-action ex-date"],
    ["ex_date", "stored corporate-action ex-date"],
    ["recordDate", "stored corporate-action record date"],
    ["record_date", "stored corporate-action record date"],
    ["announcedAt", "stored corporate-action announcement date"],
    ["announced_at", "stored corporate-action announcement date"],
  ];
  for (const [key, basis] of candidates) {
    const raw = stringOrNull(record[key]);
    if (!raw) continue;
    const normalized = normalizeNewsDate(raw, basis);
    return { date: normalized.date, dateBasis: normalized.dateBasis };
  }
  return {
    date: null,
    dateBasis: "no date stored (corporate-action rows carry no ex-date)",
  };
}

function actionDetail(record: Record<string, unknown>): string | null {
  const parts: string[] = [];
  const ratio = stringOrNull(record.ratio);
  if (ratio) parts.push(`Ratio ${ratio}`);
  const value = finiteOrNull(record.value);
  if (value !== null) parts.push(`Value ${value}`);
  const fiscalYear = stringOrNull(record.fiscalYear);
  if (fiscalYear) parts.push(`FY ${fiscalYear}`);
  const notes = stringOrNull(record.notes);
  if (notes) parts.push(notes);
  return parts.length > 0 ? parts.join(" · ") : null;
}

function appendCorporateActionItems(
  items: NewsIntelligenceItem[],
  raw: unknown,
  index: number,
  fallbackSymbol: string,
  companyBySymbol: ReadonlyMap<string, NewsCompanyRef>,
): void {
  const record = recordOf(raw);
  if (!record) return;
  const symbol = normalizeSymbol(
    stringOrNull(record.symbol) ?? fallbackSymbol,
  );
  if (!symbol) return;
  const rawType = stringOrNull(record.type) ?? "";
  const type = rawType.toLowerCase().replace(/[^a-z0-9]/g, "");
  const amount = actionAmountText(record);
  let category: NewsCategoryId | null = null;
  let title = "";
  let basis: NewsItemBasis = "structured";
  if (type.includes("cashdividend") || type === "dividend") {
    category = "dividend-news";
    title = `Cash dividend${amount ? ` ${amount}` : ""} (stored corporate action)`;
  } else if (type.includes("right")) {
    category = "right-share";
    title = `Right share${amount ? ` ${amount}` : ""} (stored corporate action)`;
  } else if (type.includes("bonus")) {
    // No canonical bonus announcement rows exist: stored bonus ratios are
    // reported as keyword-basis ratio evidence with the bonus caveat.
    category = "bonus-share";
    title = `Bonus share${amount ? ` ${amount}` : ""} (stored ratio evidence)`;
    basis = "keyword";
  }
  if (!category) return;

  const definition = getNewsCategoryDefinition(category);
  const { date, dateBasis } = actionDate(record);
  const company = companyBySymbol.get(symbol) ?? null;
  const url = stringOrNull(record.sourceUrl) ?? stringOrNull(record.url);
  items.push({
    id: `corporate-action:${index}:${symbol}:${type || "other"}:${category}`,
    category,
    categoryLabel: definition.label,
    title,
    date,
    dateBasis,
    symbols: [symbol],
    sector: company?.sector ?? null,
    source: "corporate-actions",
    url,
    detail: actionDetail(record),
    basis,
    caveat: definition.caveat,
  });
}

function appendIpoItems(
  items: NewsIntelligenceItem[],
  raw: unknown,
  index: number,
  companyBySymbol: ReadonlyMap<string, NewsCompanyRef>,
): void {
  const record = recordOf(raw);
  if (!record) return;
  const companyName = stringOrNull(record.companyName);
  if (!companyName) return;
  const typeRaw = stringOrNull(record.type);
  if (!typeRaw) return;
  const symbolRaw = stringOrNull(record.symbol);
  const price = finiteOrNull(record.price);
  const units = finiteOrNull(record.units);
  const row: IpoRowLike = {
    id: stringOrNull(record.id),
    companyName,
    symbol: symbolRaw,
    type: typeRaw,
    openDate: stringOrNull(record.openDate),
    closeDate: stringOrNull(record.closeDate),
    price,
    units,
    status: stringOrNull(record.status),
  };
  const classification = classifyIpoRow(row);
  if (!classification.primaryCategory) return;
  const category = classification.primaryCategory;
  const definition = getNewsCategoryDefinition(category);
  const symbol = symbolRaw ? normalizeSymbol(symbolRaw) : null;
  const company = symbol ? (companyBySymbol.get(symbol) ?? null) : null;
  const status = stringOrNull(record.status);
  const title = `${companyName}${symbol ? ` (${symbol})` : ""} ${typeRaw.toUpperCase()}${status ? ` — ${status}` : ""}`;
  const detailParts: string[] = [];
  if (price !== null) detailParts.push(`Price NPR ${price}`);
  if (units !== null) detailParts.push(`${units} units`);
  const notes = stringOrNull(record.notes);
  if (notes) detailParts.push(notes);
  items.push({
    id: `ipo:${stringOrNull(record.id) ?? index}:${category}`,
    category,
    categoryLabel: definition.label,
    title,
    date: classification.date,
    dateBasis: classification.dateBasis,
    symbols: classification.symbols,
    sector: company?.sector ?? null,
    source: "ipos",
    url: stringOrNull(record.sourceUrl) ?? stringOrNull(record.url),
    detail: detailParts.length > 0 ? detailParts.join(" · ") : null,
    basis: "structured",
    caveat: classification.caveat ?? definition.caveat,
  });
}

function bonusMetricFrom(metrics: Record<string, unknown>): number | null {
  for (const key of Object.keys(metrics).sort()) {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!normalized.includes("bonus") || normalized.includes("capacity")) {
      continue;
    }
    const value = metricNumber(metrics[key]);
    if (value !== null && value > 0) return value;
  }
  return null;
}

interface BonusEvidence {
  symbol: string;
  value: number;
  period: string | null;
}

function readBonusEvidence(
  store: PersonalStore,
  namespace: string,
): BonusEvidence[] {
  const map = new Map<string, BonusEvidence>();
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "fundamentals",
  )) {
    const snapshot = recordOf(entry.data);
    if (!snapshot) continue;
    const symbol = normalizeSymbol(
      stringOrNull(snapshot.symbol) ?? entry.naturalKey,
    );
    if (!symbol) continue;
    const metrics = recordOf(snapshot.metrics);
    if (!metrics) continue;
    const value = bonusMetricFrom(metrics);
    if (value === null) continue;
    map.set(symbol, {
      symbol,
      value,
      period: stringOrNull(snapshot.period),
    });
  }
  for (const entry of store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "fundamentalsHistory",
  )) {
    const symbol = normalizeSymbol(entry.naturalKey);
    if (!symbol || map.has(symbol)) continue;
    const snapshots = Array.isArray(entry.data) ? entry.data : [];
    for (let index = snapshots.length - 1; index >= 0; index -= 1) {
      const snapshot = recordOf(snapshots[index]);
      if (!snapshot) continue;
      const metrics = recordOf(snapshot.metrics);
      if (!metrics) continue;
      const value = bonusMetricFrom(metrics);
      if (value === null) continue;
      map.set(symbol, {
        symbol,
        value,
        period: stringOrNull(snapshot.period),
      });
      break;
    }
  }
  return [...map.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

function appendBonusEvidenceItems(
  items: NewsIntelligenceItem[],
  evidence: readonly BonusEvidence[],
  companyBySymbol: ReadonlyMap<string, NewsCompanyRef>,
): void {
  const definition = getNewsCategoryDefinition("bonus-share");
  for (const entry of evidence) {
    const company = companyBySymbol.get(entry.symbol) ?? null;
    items.push({
      id: `fundamentals:${entry.symbol}:bonus-share:${entry.value}`,
      category: "bonus-share",
      categoryLabel: definition.label,
      title: `${entry.symbol} stored bonusPercent ${entry.value}% (ratio evidence, not an announcement)`,
      date: null,
      dateBasis:
        "no announcement date stored (bonusPercent ratio evidence only)",
      symbols: [entry.symbol],
      sector: company?.sector ?? null,
      source: "stored fundamentals (bonusPercent)",
      url: null,
      detail: `Stored Merolagani bonusPercent=${entry.value}${entry.period ? ` for ${entry.period}` : ""}; ratio evidence only — no canonical bonus announcement row exists.`,
      basis: "keyword",
      caveat: definition.caveat,
    });
  }
}

// ---------------------------------------------------------------------------
// Corpus build + filtering
// ---------------------------------------------------------------------------

interface NewsCorpus {
  fingerprint: string;
  generatedAt: string;
  items: NewsIntelligenceItem[];
  unavailable: Array<{ feature: string; reason: string }>;
}

function compareNewsItems(a: NewsIntelligenceItem, b: NewsIntelligenceItem): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1;
    if (b.date === null) return -1;
    return a.date < b.date ? 1 : -1;
  }
  return a.id.localeCompare(b.id);
}

function buildCorpus(
  deps: NewsIntelligenceDeps,
  namespace: string,
  eventsFile: NewsCompanyEventsFileLike | null,
): Omit<NewsCorpus, "fingerprint"> {
  const generatedAt = new Date().toISOString();
  const items: NewsIntelligenceItem[] = [];
  const missing: Array<{ feature: string; reason: string }> = [];

  const companyRows = deps.store.getCompanies(namespace);
  const companies: NewsCompanyRef[] = companyRows.map((company) => ({
    symbol: normalizeSymbol(company.symbol),
    name: company.name,
    sector: company.sector,
  }));
  const companyBySymbol = new Map<string, NewsCompanyRef>(
    companies.map((company) => [company.symbol, company]),
  );

  // 1. Stored Merolagani news headlines.
  const newsData = deps.store.getSnapshot<unknown[]>(
    namespace,
    "news",
    "latest",
  );
  if (!Array.isArray(newsData)) {
    missing.push({
      feature: "stored-news",
      reason:
        "No stored news snapshot exists for this provider; nepse-latest and headline keyword categories are empty.",
    });
  } else {
    if (newsData.length === 0) {
      missing.push({
        feature: "stored-news",
        reason: "Stored news snapshot has no headlines.",
      });
    }
    newsData.forEach((raw, index) => {
      appendNewsHeadlineItems(items, raw, index, companies);
    });
  }

  // 2. Company events CSV (structured events + keyword-derived extras).
  if (!eventsFile) {
    missing.push({
      feature: "company-events",
      reason:
        "company-events.csv has not been written to the data folder yet (run personal:details); company announcement, dividend, AGM, right-share and sector-derived event rows are empty.",
    });
  } else {
    const events = Array.isArray(eventsFile.events) ? eventsFile.events : [];
    if (events.length === 0) {
      missing.push({
        feature: "company-events",
        reason: "company-events.csv has no event rows.",
      });
    }
    for (let index = 0; index < events.length; index += 1) {
      appendCompanyEventItems(items, events, index, companyBySymbol);
    }
  }

  // 3. Stored corporate actions (cash dividend / right / bonus ratio evidence).
  const actionEntries = deps.store.listSnapshotsWithProvenance<unknown>(
    namespace,
    "corporateActions",
  );
  let actionRows = 0;
  for (const entry of actionEntries) {
    const list = Array.isArray(entry.data) ? entry.data : [];
    actionRows += list.length;
    list.forEach((raw, index) => {
      appendCorporateActionItems(
        items,
        raw,
        index,
        entry.naturalKey,
        companyBySymbol,
      );
    });
  }
  if (actionRows === 0) {
    missing.push({
      feature: "corporate-actions",
      reason:
        "No stored corporate-action rows exist for this provider; dividend and right-share corporate-action rows are empty.",
    });
  }

  // 4. Stored IPO/FPO pipeline rows.
  const ipoData = deps.store.getSnapshot<unknown[]>(namespace, "ipos", "all");
  if (!Array.isArray(ipoData)) {
    missing.push({
      feature: "stored-ipos",
      reason:
        "No stored IPO/FPO snapshot exists for this provider; ipo-fpo and right IPO rows are empty.",
    });
  } else {
    if (ipoData.length === 0) {
      missing.push({
        feature: "stored-ipos",
        reason: "Stored IPO/FPO snapshot has no rows.",
      });
    }
    ipoData.forEach((raw, index) => {
      appendIpoItems(items, raw, index, companyBySymbol);
    });
  }

  // 5. Stored bonusPercent ratio evidence (keyword-basis bonus category).
  appendBonusEvidenceItems(
    items,
    readBonusEvidence(deps.store, namespace),
    companyBySymbol,
  );

  items.sort(compareNewsItems);
  return {
    generatedAt,
    items,
    unavailable: [
      ...NEWS_UNAVAILABLE_ITEMS.map((item) => ({ ...item })),
      ...missing,
    ],
  };
}

function matchesNonCategoryFilters(
  item: NewsIntelligenceItem,
  query: NewsQuery,
): boolean {
  if (query.symbol && !item.symbols.includes(query.symbol)) return false;
  if (query.sector) {
    if (
      item.sector === null ||
      item.sector.toLowerCase() !== query.sector.toLowerCase()
    ) {
      return false;
    }
  }
  if (query.from && (item.date === null || item.date < query.from)) return false;
  if (query.to && (item.date === null || item.date > query.to)) return false;
  if (query.q) {
    const needle = query.q.toLowerCase();
    const haystack = [
      item.title,
      item.detail ?? "",
      item.source,
      item.symbols.join(" "),
    ]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function categoryInfoFor(
  category: NewsCategoryId,
  matching: readonly NewsIntelligenceItem[],
): NewsCategoryInfo {
  const definition = getNewsCategoryDefinition(category);
  const dates = matching
    .map((item) => item.date)
    .filter((date): date is string => date !== null)
    .sort((a, b) => a.localeCompare(b));
  return {
    id: category,
    label: definition.label,
    available: definition.available,
    coverage: definition.coverage,
    count: matching.length,
    basis: definition.basis,
    sources: [...definition.sources],
    dateRange:
      dates.length > 0
        ? {
            from: dates[0] ?? null,
            to: dates[dates.length - 1] ?? null,
          }
        : null,
    unavailableReason: definition.unavailableReason,
  };
}

function newsFingerprint(
  deps: NewsIntelligenceDeps,
  namespace: string,
  eventsFile: NewsCompanyEventsFileLike | null,
): string {
  const summary = deps.store.summary(namespace);
  return [
    deps.providerId,
    namespace,
    deps.store.dataVersion(),
    summary.companies,
    summary.candles,
    summary.quotes,
    summary.snapshots,
    summary.syncRuns,
    summary.lastFetchedAt ?? "",
    eventsFile
      ? `${eventsFile.modifiedAt}|${eventsFile.size}|${eventsFile.lastFetchedAt ?? ""}`
      : "no-events-file",
  ].join("|");
}

const NEWS_BASIS_NOTE = `${NEWS_BASIS.note} Category counts and dateRange ignore the category filter and apply symbol/sector/from/to/q; items apply every filter including category, sorted date desc then id (undated last), then limit/offset. Company-announcement rows are not truncated: the full corpus is counted and paged.`;

// ---------------------------------------------------------------------------
// Cached service factory
// ---------------------------------------------------------------------------

export function createNewsIntelligenceService(
  deps: NewsIntelligenceDeps,
): NewsIntelligenceService {
  const corpusCache = new Map<string, NewsCorpus>();

  const ensureCorpus = (
    namespace: string,
    eventsFile: NewsCompanyEventsFileLike | null,
  ): NewsCorpus => {
    const fingerprint = newsFingerprint(deps, namespace, eventsFile);
    const cached = corpusCache.get(namespace);
    if (cached && cached.fingerprint === fingerprint) return cached;
    const built = buildCorpus(deps, namespace, eventsFile);
    const corpus: NewsCorpus = { fingerprint, ...built };
    if (corpusCache.size >= 8) corpusCache.clear();
    corpusCache.set(namespace, corpus);
    return corpus;
  };

  return {
    async getNews(
      namespace: string,
      query: NewsQuery,
    ): Promise<NewsIntelligenceResponse> {
      // The CSV reader is mtime/size cached; calling it per request detects a
      // file rewrite without re-parsing or re-classifying an unchanged file.
      const eventsFile = deps.readCompanyEvents();
      const corpus = ensureCorpus(namespace, eventsFile);
      const limitValue = Number.isFinite(query.limit)
        ? query.limit
        : DEFAULT_NEWS_LIMIT;
      const offsetValue = Number.isFinite(query.offset) ? query.offset : 0;
      const limit = Math.min(
        MAX_NEWS_LIMIT,
        Math.max(1, Math.trunc(limitValue)),
      );
      const offset = Math.max(0, Math.trunc(offsetValue));
      const categoryFilter = query.categories ?? null;

      const base = corpus.items.filter((item) =>
        matchesNonCategoryFilters(item, query),
      );
      const categories = NEWS_CATEGORY_IDS.map((category) =>
        categoryInfoFor(
          category,
          base.filter((item) => item.category === category),
        ),
      );
      const selected =
        categoryFilter === null
          ? base
          : base.filter((item) => categoryFilter.includes(item.category));
      const total = selected.length;
      const items = selected.slice(offset, offset + limit);

      return {
        providerId: namespace,
        generatedAt: corpus.generatedAt,
        basis: {
          news: NEWS_BASIS.news,
          events: NEWS_BASIS.events,
          corporateActions: NEWS_BASIS.corporateActions,
          ipos: NEWS_BASIS.ipos,
          note: NEWS_BASIS_NOTE,
        },
        categories,
        items,
        total,
        limit,
        offset,
        unavailable: corpus.unavailable.map((item) => ({ ...item })),
      };
    },
  };
}

// Re-export the keyword-only caveat for tests/consumers that want to assert it
// without importing the analytics package directly.
export { KEYWORD_ONLY_CAVEAT };
export type { NewsCategoryId, NewsCoverage, NewsItemBasis };
export const NEWS_CATEGORY_ORDER: readonly NewsCategoryId[] = NEWS_CATEGORY_IDS;
export const NEWS_CATEGORY_DEFINITIONS_LIST = NEWS_CATEGORY_DEFINITIONS;
