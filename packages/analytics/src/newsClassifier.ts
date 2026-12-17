/**
 * News Intelligence classifier — deterministic keyword and structure helpers
 * for the 12 client news categories.
 *
 * Honesty rules:
 * - Classification is rule-based keyword/structure matching only. No trained
 *   news sentiment model exists, and no headline is turned into a numeric
 *   sentiment score.
 * - There is no official NRB/SEBON notice feed and no economic calendar in the
 *   stored free feed. `nrb-notices`, `sebon-notices` and `merger-acquisition`
 *   are keyword-only categories with an explicit caveat that matches are NOT
 *   official notices/data; `economic-calendar` is unavailable with a reason.
 * - Invalid stored dates (e.g. `0001-11-30`) become `date: null` with an
 *   honest `dateBasis`; dates are never fabricated. A book-closure date parsed
 *   from stored detail text is explicitly marked derived.
 * - Symbols are attached only from a real stored tag or an exact whole-word
 *   symbol/company-name match. `nepse-latest` uses stored tags only (no
 *   inferred symbol tags).
 */

export type NewsCategoryId =
  | "nepse-latest"
  | "company-announcements"
  | "dividend-news"
  | "agm-book-closure"
  | "right-share"
  | "bonus-share"
  | "ipo-fpo"
  | "merger-acquisition"
  | "nrb-notices"
  | "sebon-notices"
  | "sector-news"
  | "economic-calendar";

export const NEWS_CATEGORY_IDS: readonly NewsCategoryId[] = [
  "nepse-latest",
  "company-announcements",
  "dividend-news",
  "agm-book-closure",
  "right-share",
  "bonus-share",
  "ipo-fpo",
  "merger-acquisition",
  "nrb-notices",
  "sebon-notices",
  "sector-news",
  "economic-calendar",
];

export type NewsCoverage = "structured" | "keyword" | "partial" | "unavailable";
export type NewsItemBasis = "structured" | "keyword";

export const KEYWORD_ONLY_CAVEAT =
  "headline/announcement keyword matches only — not official notices/data";

export const NO_OFFICIAL_NOTICES_AVAILABLE = false;
export const NO_OFFICIAL_NOTICES_REASON =
  "No official NRB/SEBON notice feed is stored; keyword matches are only stored headline/announcement matches.";
export const NO_OFFICIAL_NOTICES_NOTE =
  "Keyword matches only; no official NRB/SEBON notices or circulars are stored — matches are not official notices/data. Verify with the regulator before acting.";

export const ECONOMIC_CALENDAR_UNAVAILABLE_REASON =
  "No economic calendar is stored in the free feed";

export interface NewsUnavailableItem {
  feature: string;
  reason: string;
}

export const NEWS_UNAVAILABLE_ITEMS: readonly NewsUnavailableItem[] = [
  {
    feature: "economic-calendar",
    reason: ECONOMIC_CALENDAR_UNAVAILABLE_REASON,
  },
  {
    feature: "official-notices",
    reason:
      "No official NRB/SEBON notice feed is stored; keyword matches are not official notices/data.",
  },
  {
    feature: "trained-news-sentiment",
    reason:
      "No trained news sentiment model is used; classification is deterministic keyword/structure rules only.",
  },
];

export interface NewsCategoryDefinition {
  id: NewsCategoryId;
  label: string;
  available: boolean;
  coverage: NewsCoverage;
  basis: string;
  sources: string[];
  unavailableReason: string | null;
  caveat: string | null;
}

const SECTOR_KEYWORDS: readonly string[] = [
  "commercial bank",
  "development bank",
  "banking",
  "finance",
  "microfinance",
  "life insurance",
  "non-life insurance",
  "insurance",
  "hydropower",
  "hydro power",
  "manufacturing",
  "trading",
  "hotels",
  "tourism",
  "telecom",
  "construction",
  "agriculture",
];

export const NEWS_CATEGORY_KEYWORDS: Record<NewsCategoryId, readonly string[]> = {
  "nepse-latest": [
    "nepse",
    "share market",
    "stock market",
    "secondary market",
    "market index",
    "turnover",
  ],
  "company-announcements": [
    "board meeting",
    "annual report",
    "quarterly report",
    "financial statement",
    "appointment",
    "resignation",
  ],
  "dividend-news": [
    "cash dividend",
    "bonus dividend",
    "stock dividend",
    "dividend",
  ],
  "agm-book-closure": [
    "annual general meeting",
    "book closure",
    "book-closure",
    "books closure",
    "record date",
    "agm",
  ],
  "right-share": [
    "right share",
    "right issue",
    "rights issue",
    "rights share",
    "right offering",
  ],
  "bonus-share": [
    "bonus share",
    "bonus stock",
    "bonus issue",
    "bonus",
  ],
  "ipo-fpo": [
    "initial public offering",
    "further public offering",
    "public offering",
    "public issue",
    "ipo",
    "fpo",
  ],
  "merger-acquisition": [
    "merger",
    "acquisition",
    "amalgamation",
    "amalgamated",
    "takeover",
    "take over",
    "joint venture",
  ],
  "nrb-notices": [
    "nepal rastra bank",
    "central bank",
    "monetary policy",
    "nrb directive",
    "nrb circular",
    "bank rate",
    "crr",
    "slr",
    "nrb",
  ],
  "sebon-notices": [
    "securities and exchange board",
    "securities board",
    "sebon directive",
    "securities board directive",
    "book building",
    "margin lending",
    "cdsc",
    "sebon",
  ],
  "sector-news": SECTOR_KEYWORDS,
  "economic-calendar": [],
};

export const NEWS_CATEGORY_DEFINITIONS: readonly NewsCategoryDefinition[] = [
  {
    id: "nepse-latest",
    label: "NEPSE latest",
    available: true,
    coverage: "keyword",
    basis:
      "Stored Merolagani market headlines; general market news only with no stored symbol tags.",
    sources: ["merolagani-news"],
    unavailableReason: null,
    caveat:
      "General stored market headlines; no symbol tags are inferred and no trained sentiment model is used. Not a live news feed.",
  },
  {
    id: "company-announcements",
    label: "Company announcements",
    available: true,
    coverage: "structured",
    basis:
      "Structured company-event announcement and companyNews rows from stored company events.",
    sources: ["company-events"],
    unavailableReason: null,
    caveat:
      "Stored company-event rows are unofficial; dates are shown only when stored and missing dates are never invented.",
  },
  {
    id: "dividend-news",
    label: "Dividend news",
    available: true,
    coverage: "structured",
    basis:
      "Structured dividend company events plus stored cashDividend corporate actions.",
    sources: ["company-events", "corporate-actions"],
    unavailableReason: null,
    caveat:
      "Structured rows only; corporate actions commonly lack ex-dates — no date is shown when absent.",
  },
  {
    id: "agm-book-closure",
    label: "AGM & book closure",
    available: true,
    coverage: "structured",
    basis:
      "Structured AGM company events plus book-closure dates parsed from stored detail text and marked derived.",
    sources: ["company-events"],
    unavailableReason: null,
    caveat:
      "Book-closure dates parsed from stored detail text are derived and approximate — not official notices.",
  },
  {
    id: "right-share",
    label: "Right share",
    available: true,
    coverage: "structured",
    basis:
      "Structured rightShare company events plus stored right corporate actions.",
    sources: ["company-events", "corporate-actions"],
    unavailableReason: null,
    caveat:
      "Structured rows only; dates are shown as stored and no missing date is inferred.",
  },
  {
    id: "bonus-share",
    label: "Bonus share",
    available: true,
    coverage: "keyword",
    basis:
      "Keyword 'bonus' in stored dividend/AGM titles plus stored bonusPercent ratio evidence; no canonical bonus event rows exist.",
    sources: ["company-events", "fundamentals"],
    unavailableReason: null,
    caveat:
      "Keyword/bonusPercent evidence only — no canonical bonus announcement rows; check official notices.",
  },
  {
    id: "ipo-fpo",
    label: "IPO / FPO",
    available: true,
    coverage: "structured",
    basis: "Structured IPO/FPO pipeline rows with dates as stored only.",
    sources: ["ipos"],
    unavailableReason: null,
    caveat:
      "Stored IPO/FPO pipeline rows may be stale; dates are shown as stored only and no official notice is implied.",
  },
  {
    id: "merger-acquisition",
    label: "Merger & acquisition",
    available: true,
    coverage: "keyword",
    basis:
      "Headline/announcement keyword matches only; no canonical M&A dataset is stored.",
    sources: ["company-events", "merolagani-news"],
    unavailableReason: null,
    caveat: KEYWORD_ONLY_CAVEAT,
  },
  {
    id: "nrb-notices",
    label: "NRB notices",
    available: true,
    coverage: "keyword",
    basis:
      "Keyword matches for NRB/central-bank terms in stored headlines/announcements; no official NRB notice feed is stored.",
    sources: ["company-events", "merolagani-news"],
    unavailableReason: null,
    caveat: KEYWORD_ONLY_CAVEAT,
  },
  {
    id: "sebon-notices",
    label: "SEBON notices",
    available: true,
    coverage: "keyword",
    basis:
      "Keyword matches for SEBON/securities-board terms in stored headlines/announcements; no official SEBON notice feed is stored.",
    sources: ["company-events", "merolagani-news"],
    unavailableReason: null,
    caveat: KEYWORD_ONLY_CAVEAT,
  },
  {
    id: "sector-news",
    label: "Sector news",
    available: true,
    coverage: "partial",
    basis:
      "Derived from company-events joined to companies by symbol, or stored sector names in titles; no dedicated sector-news feed.",
    sources: ["company-events", "companies", "merolagani-news"],
    unavailableReason: null,
    caveat:
      "Derived sector grouping from stored rows — not a dedicated sector news feed.",
  },
  {
    id: "economic-calendar",
    label: "Economic calendar",
    available: false,
    coverage: "unavailable",
    basis:
      "Unavailable: no economic calendar is stored in the free feed.",
    sources: [],
    unavailableReason: ECONOMIC_CALENDAR_UNAVAILABLE_REASON,
    caveat:
      "No economic calendar is stored in the free feed; no dates or events are invented.",
  },
];

export const OFFICIAL_NOTICE_CATEGORIES: readonly NewsCategoryId[] = [
  "nrb-notices",
  "sebon-notices",
];

const CATEGORY_BY_ID: Record<NewsCategoryId, NewsCategoryDefinition> = Object.fromEntries(
  NEWS_CATEGORY_DEFINITIONS.map((definition) => [definition.id, definition]),
) as Record<NewsCategoryId, NewsCategoryDefinition>;

export function getNewsCategoryDefinition(id: NewsCategoryId): NewsCategoryDefinition {
  return CATEGORY_BY_ID[id];
}

export function newsCategoryCaveat(id: NewsCategoryId): string | null {
  return CATEGORY_BY_ID[id].caveat;
}

export function isOfficialNoticeCategory(id: NewsCategoryId): boolean {
  return OFFICIAL_NOTICE_CATEGORIES.includes(id);
}

/** True for categories whose coverage is keyword-only (merger/NRB/SEBON + bonus). */
export function isKeywordOnlyCategory(id: NewsCategoryId): boolean {
  const coverage = CATEGORY_BY_ID[id].coverage;
  return coverage === "keyword";
}

/** True when the category is explicitly unavailable in the stored free feed. */
export function isUnavailableCategory(id: NewsCategoryId): boolean {
  return !CATEGORY_BY_ID[id].available;
}

/** Explicit no-official-notice disclaimer for NRB/SEBON/M&A keyword matches. */
export function noOfficialNoticeDisclaimer(): string {
  return `${KEYWORD_ONLY_CAVEAT}. ${NO_OFFICIAL_NOTICES_REASON}`;
}

/**
 * Keyword match priority (most specific first): structured/event categories
 * are prioritized for `primaryCategory`, then broad M&A/regulatory matches,
 * then bonus/dividend/AGM/right/IPO, sector, company announcements and finally
 * general NEPSE headlines. `economic-calendar` is never matched.
 */
export const NEWS_MATCH_PRIORITY: readonly NewsCategoryId[] = [
  "merger-acquisition",
  "nrb-notices",
  "sebon-notices",
  "ipo-fpo",
  "right-share",
  "bonus-share",
  "dividend-news",
  "agm-book-closure",
  "sector-news",
  "company-announcements",
  "nepse-latest",
];

// ---------------------------------------------------------------------------
// Deterministic keyword matching
// ---------------------------------------------------------------------------

function phrasePattern(phrase: string): RegExp {
  const escaped = phrase
    .trim()
    .toLowerCase()
    .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  // Whole word/phrase, case-insensitive, optional plural "s"/"es"; prevents
  // "ipo" matching inside "shipowners".
  return new RegExp(`(?<![a-z0-9])${escaped}(?:s|es)?(?![a-z0-9])`, "i");
}

const PATTERN_CACHE = new Map<string, RegExp>();

function patternFor(keyword: string): RegExp {
  const key = keyword.trim().toLowerCase();
  const existing = PATTERN_CACHE.get(key);
  if (existing) return existing;
  const regex = phrasePattern(key);
  PATTERN_CACHE.set(key, regex);
  return regex;
}

/**
 * Returns keywords matched in `text`, in the keyword list's order. Matching is
 * case-insensitive, whole-word/phrase (with optional plural s/es), so short
 * acronyms never match inside larger words.
 */
export function matchKeywords(
  text: string | null | undefined,
  keywords: readonly string[],
): string[] {
  if (typeof text !== "string" || text.trim().length === 0) return [];
  const matched: string[] = [];
  const seen = new Set<string>();
  for (const keyword of keywords) {
    const trimmed = keyword.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    if (patternFor(key).test(text)) {
      seen.add(key);
      matched.push(trimmed);
    }
  }
  return matched;
}

export function matchSectorKeywords(text: string | null | undefined): string[] {
  return matchKeywords(text, SECTOR_KEYWORDS);
}

function keywordCaveatFor(category: NewsCategoryId): string {
  if (
    category === "merger-acquisition" ||
    category === "nrb-notices" ||
    category === "sebon-notices"
  ) {
    return KEYWORD_ONLY_CAVEAT;
  }
  if (category === "sector-news") {
    return "Derived sector keyword match in stored text — not a dedicated sector news feed.";
  }
  const caveat = CATEGORY_BY_ID[category].caveat;
  return caveat ?? "Keyword match in stored text only; verify the original source.";
}

export interface NewsCategoryMatch {
  category: NewsCategoryId;
  label: string;
  basis: NewsItemBasis;
  matchedKeywords: string[];
  caveat: string | null;
}

/** Keyword-only category matches for stored headline text, in match priority order. */
export function matchNewsCategories(text: string | null | undefined): NewsCategoryMatch[] {
  if (typeof text !== "string" || text.trim().length === 0) return [];
  const out: NewsCategoryMatch[] = [];
  for (const category of NEWS_MATCH_PRIORITY) {
    const keywords = NEWS_CATEGORY_KEYWORDS[category];
    if (keywords.length === 0) continue;
    const matched = matchKeywords(text, keywords);
    if (matched.length === 0) continue;
    out.push({
      category,
      label: CATEGORY_BY_ID[category].label,
      basis: "keyword",
      matchedKeywords: matched,
      caveat: keywordCaveatFor(category),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Date handling
// ---------------------------------------------------------------------------

export interface NewsDateResult {
  date: string | null;
  dateBasis: string;
  valid: boolean;
}

function isValidGregorianDay(year: number, month: number, day: number): boolean {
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

function parseDay(text: string): string | null {
  const match = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?![0-9])/.exec(text);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidGregorianDay(year, month, day)) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Normalizes a stored date/ISO timestamp to YYYY-MM-DD. Missing dates return
 * null with "no date stored"; invalid dates (including 0001-11-30 or
 * impossible calendar days) return null with "invalid stored date ignored".
 */
export function normalizeNewsDate(
  raw: string | null | undefined,
  basis = "stored date",
): NewsDateResult {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return { date: null, dateBasis: "no date stored", valid: false };
  }
  const trimmed = raw.trim();
  if (!/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(trimmed)) {
    return { date: null, dateBasis: "invalid stored date ignored", valid: false };
  }
  const day = parseDay(trimmed);
  if (!day) {
    return { date: null, dateBasis: "invalid stored date ignored", valid: false };
  }
  return { date: day, dateBasis: basis, valid: true };
}

export interface BookClosureDateResult {
  date: string | null;
  dateBasis: string;
  derived: boolean;
  rawTextMatch: string | null;
}

const CLOSURE_MENTION = /book[\s-]*closure|books\s+closure|record\s+date|\bclosure\b/i;
const DATE_TOKEN = /\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/g;

/**
 * Parses a book-closure date from stored detail text. Returns a derived date
 * only when a closure/record-date phrase is present and a valid Gregorian
 * date is found (preferring the first valid date after the phrase). Invalid
 * tokens stay null with a reason; no date is invented.
 */
export function deriveBookClosureDate(
  detail: string | null | undefined,
): BookClosureDateResult {
  if (typeof detail !== "string" || detail.trim().length === 0) {
    return {
      date: null,
      dateBasis: "no detail text stored",
      derived: false,
      rawTextMatch: null,
    };
  }
  const mention = CLOSURE_MENTION.exec(detail);
  if (!mention) {
    return {
      date: null,
      dateBasis: "no book-closure mention in stored detail",
      derived: false,
      rawTextMatch: null,
    };
  }
  const phraseEnd = mention.index + mention[0].length;
  interface Token {
    raw: string;
    day: string | null;
    index: number;
  }
  const tokens: Token[] = [];
  DATE_TOKEN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = DATE_TOKEN.exec(detail)) !== null) {
    const raw = match[0];
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    tokens.push({
      raw,
      day: isValidGregorianDay(year, month, day)
        ? `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
        : null,
      index: match.index,
    });
  }
  if (tokens.length === 0) {
    const maybe = /(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(detail);
    if (maybe) {
      return {
        date: null,
        dateBasis: "invalid stored detail date ignored",
        derived: false,
        rawTextMatch: maybe[0],
      };
    }
    return {
      date: null,
      dateBasis: "no date found in stored detail",
      derived: false,
      rawTextMatch: null,
    };
  }
  const after = tokens.find((token) => token.index >= phraseEnd && token.day !== null);
  const chosen = after ?? tokens.find((token) => token.day !== null) ?? null;
  if (!chosen || chosen.day === null) {
    return {
      date: null,
      dateBasis: "invalid stored detail date ignored",
      derived: false,
      rawTextMatch: tokens[0]!.raw,
    };
  }
  return {
    date: chosen.day,
    dateBasis: "derived from stored detail text",
    derived: true,
    rawTextMatch: chosen.raw,
  };
}

// ---------------------------------------------------------------------------
// Symbol resolution (never inferred)
// ---------------------------------------------------------------------------

export interface NewsCompanyRef {
  symbol: string;
  name: string;
  sector?: string | null;
}

export interface NewsSymbolInput {
  title?: string | null;
  detail?: string | null;
  summary?: string | null;
  storedSymbols?: readonly string[] | null;
  companies?: readonly NewsCompanyRef[] | null;
  /** Skip exact text matching; used for nepse-latest where only stored tags count. */
  storedTagsOnly?: boolean;
}

function normalizeSymbolList(values: readonly string[] | null | undefined): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values ?? []) {
    if (typeof value !== "string") continue;
    const symbol = value.trim().toUpperCase();
    if (!symbol || seen.has(symbol)) continue;
    seen.add(symbol);
    out.push(symbol);
  }
  return out;
}

function escapeText(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function exactPhraseMatch(text: string, phrase: string): boolean {
  const trimmed = phrase.trim();
  if (trimmed.length < 2) return false;
  const pattern = new RegExp(
    `(?<![A-Za-z0-9])${escapeText(trimmed).replace(/\s+/g, "\\s+")}(?![A-Za-z0-9])`,
    "i",
  );
  return pattern.test(text);
}

/**
 * Resolves symbols for a news item: normalized stored tags plus exact
 * whole-word symbol/company-name matches from supplied company references.
 * Never infers a symbol from substrings or from a category guess.
 */
export function resolveNewsSymbols(input: NewsSymbolInput): string[] {
  const out = new Set(normalizeSymbolList(input.storedSymbols));
  if (input.storedTagsOnly === true) {
    return [...out].sort((a, b) => a.localeCompare(b));
  }
  const text = [input.title, input.detail, input.summary]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  if (text.length > 0 && input.companies && input.companies.length > 0) {
    for (const company of input.companies) {
      const symbol = typeof company.symbol === "string" ? company.symbol.trim().toUpperCase() : "";
      if (!symbol) continue;
      if (out.has(symbol)) continue;
      const bySymbol = exactPhraseMatch(text, symbol);
      const byName =
        typeof company.name === "string" && exactPhraseMatch(text, company.name);
      if (bySymbol || byName) out.add(symbol);
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b));
}

// ---------------------------------------------------------------------------
// Headline classification
// ---------------------------------------------------------------------------

export interface NewsClassificationInput {
  title: string;
  detail?: string | null;
  summary?: string | null;
  /** Stored symbol tags only; no symbols are guessed from these. */
  storedSymbols?: readonly string[];
  /** Stored sector tag, when available. */
  sector?: string | null;
  source?: string | null;
  publishedAt?: string | null;
  /** Label for a valid stored date; default "stored publication date". */
  dateBasis?: string;
  /** Optional company master used for exact symbol/company-name matching. */
  companies?: readonly NewsCompanyRef[];
  /** Treat as general Merolagani market feed (adds nepse-latest category). */
  generalFeed?: boolean;
}

export interface NewsClassification {
  categories: NewsCategoryMatch[];
  primaryCategory: NewsCategoryId;
  basis: NewsItemBasis;
  date: string | null;
  dateBasis: string;
  symbols: string[];
  sector: string | null;
  caveat: string | null;
}

function nepseLatestFallbackMatch(reasonNote?: string): NewsCategoryMatch {
  const definition = CATEGORY_BY_ID["nepse-latest"];
  return {
    category: "nepse-latest",
    label: definition.label,
    basis: "keyword",
    matchedKeywords: [],
    caveat:
      reasonNote ??
      definition.caveat ??
      "General stored market headline; no symbol tags are inferred.",
  };
}

/**
 * Deterministically classifies a stored news headline. Keyword categories are
 * returned in match-priority order; general headlines without a specific
 * category fall back to `nepse-latest`. Dates pass through `normalizeNewsDate`
 * (invalid dates become null with a reason). Symbols follow the stored-tag /
 * exact-match rule and `nepse-latest` uses stored tags only.
 */
export function classifyNewsHeadline(input: NewsClassificationInput): NewsClassification {
  const text = [input.title, input.detail, input.summary]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ");
  const matches = matchNewsCategories(text);
  const isGeneralFeed =
    input.generalFeed ??
    (typeof input.source === "string" && /merolagani/i.test(input.source));
  if (isGeneralFeed && !matches.some((match) => match.category === "nepse-latest")) {
    matches.push(nepseLatestFallbackMatch());
  }
  if (matches.length === 0) {
    matches.push(
      nepseLatestFallbackMatch(
        "General stored headline with no specific category keyword match; no symbol tags are inferred and no sentiment model is applied.",
      ),
    );
  }
  const primary = matches[0]!;
  const primaryCategory = primary.category;
  const date = normalizeNewsDate(
    input.publishedAt,
    input.dateBasis ?? "stored publication date",
  );
  const storedTagsOnly = primaryCategory === "nepse-latest";
  const symbols = resolveNewsSymbols({
    title: input.title,
    detail: input.detail,
    summary: input.summary,
    storedSymbols: input.storedSymbols ?? [],
    companies: input.companies ?? null,
    storedTagsOnly,
  });
  const sectorMatch = matches.find((match) => match.category === "sector-news");
  const storedSector =
    typeof input.sector === "string" && input.sector.trim().length > 0
      ? input.sector.trim()
      : null;
  const sector =
    storedSector ?? sectorMatch?.matchedKeywords[0] ?? null;
  return {
    categories: matches,
    primaryCategory,
    basis: "keyword",
    date: date.date,
    dateBasis: date.dateBasis,
    symbols,
    sector,
    caveat:
      primary.caveat ??
      newsCategoryCaveat(primaryCategory) ??
      CATEGORY_BY_ID[primaryCategory].caveat,
  };
}

// ---------------------------------------------------------------------------
// Structured company-event classification
// ---------------------------------------------------------------------------

export interface CompanyEventLike {
  symbol?: string | null;
  type: string;
  date?: string | null;
  title: string;
  detail?: string | null;
  url?: string | null;
  source?: string | null;
  fiscalYear?: string | null;
}

export interface CompanyEventClassificationOptions {
  /** Sector joined from the stored company master, when available. */
  sector?: string | null;
  companies?: readonly NewsCompanyRef[];
  /** Include derived sector-news from the company join/keywords. Default true. */
  includeSector?: boolean;
}

export interface NewsStructuredClassification {
  categories: NewsCategoryMatch[];
  primaryCategory: NewsCategoryId;
  basis: NewsItemBasis;
  date: string | null;
  dateBasis: string;
  derivedDate: boolean;
  bookClosureDate: string | null;
  symbols: string[];
  sector: string | null;
  caveat: string | null;
}

type NormalizedEventType =
  | "dividend"
  | "agm"
  | "rightshare"
  | "announcement"
  | "companynews"
  | "ipo"
  | "fpo"
  | "other";

function normalizeEventType(type: string): NormalizedEventType {
  const value = type.trim().toLowerCase().replace(/[\s_-]+/g, "");
  if (value === "dividend") return "dividend";
  if (value === "agm" || value === "agmbookclosure" || value === "bookclosure") return "agm";
  if (value === "rightshare" || value === "right") return "rightshare";
  if (value === "announcement") return "announcement";
  if (value === "companynews" || value === "news") return "companynews";
  if (value === "ipo") return "ipo";
  if (value === "fpo") return "fpo";
  return "other";
}

const STRUCTURED_EVENT_CATEGORY: Record<
  Exclude<NormalizedEventType, "other">,
  NewsCategoryId
> = {
  dividend: "dividend-news",
  agm: "agm-book-closure",
  rightshare: "right-share",
  announcement: "company-announcements",
  companynews: "company-announcements",
  ipo: "ipo-fpo",
  fpo: "ipo-fpo",
};

/** Structured category implied by a stored company-event type (if any). */
export function newsCategoriesForEventType(type: string): NewsCategoryId[] {
  const normalized = normalizeEventType(type);
  if (normalized === "other") return [];
  return [STRUCTURED_EVENT_CATEGORY[normalized]];
}

function structuredMatch(
  category: NewsCategoryId,
  matchedKeywords: string[] = [],
): NewsCategoryMatch {
  const definition = CATEGORY_BY_ID[category];
  return {
    category,
    label: definition.label,
    basis: "structured",
    matchedKeywords,
    caveat: definition.caveat,
  };
}

function keywordMatchFor(
  category: NewsCategoryId,
  matchedKeywords: string[],
): NewsCategoryMatch {
  return {
    category,
    label: CATEGORY_BY_ID[category].label,
    basis: "keyword",
    matchedKeywords,
    caveat:
      category === "bonus-share"
        ? CATEGORY_BY_ID["bonus-share"].caveat
        : keywordCaveatFor(category),
  };
}

/**
 * Classifies a stored structured company-event row. Known stored types map to
 * structured categories (dividend → dividend-news, agm → agm-book-closure,
 * rightShare → right-share, announcement/companyNews → company-announcements).
 * M&A/NRB/SEBON keyword matches are added with the explicit keyword-only
 * caveat; bonus is keyword-matched only in dividend/AGM titles. Unknown types
 * fall back to deterministic headline classification. Never fabricates dates,
 * and book-closure dates parsed from detail text are marked derived.
 */
export function classifyCompanyEvent(
  event: CompanyEventLike,
  options: CompanyEventClassificationOptions = {},
): NewsStructuredClassification {
  const normalized = normalizeEventType(event.type);
  const title = typeof event.title === "string" ? event.title : "";
  const detail = typeof event.detail === "string" ? event.detail : null;
  const text = [title, detail].filter((part): part is string => Boolean(part)).join(" ");
  const storedSymbols = event.symbol ? [event.symbol] : [];
  const companies = options.companies ?? null;
  const includeSector = options.includeSector ?? true;
  const storedSector =
    typeof options.sector === "string" && options.sector.trim().length > 0
      ? options.sector.trim()
      : null;

  if (normalized === "other") {
    const headline = classifyNewsHeadline({
      title,
      detail,
      storedSymbols,
      sector: storedSector,
      source: event.source ?? null,
      publishedAt: event.date ?? null,
      dateBasis: "stored event date",
      companies: companies ?? undefined,
    });
    return {
      categories: headline.categories,
      primaryCategory: headline.primaryCategory,
      basis: headline.basis,
      date: headline.date,
      dateBasis: headline.dateBasis,
      derivedDate: false,
      bookClosureDate: null,
      symbols: headline.symbols,
      sector: headline.sector,
      caveat: headline.caveat,
    };
  }

  const primaryCategory = STRUCTURED_EVENT_CATEGORY[normalized];
  const primaryMatch = structuredMatch(primaryCategory);
  const extras: NewsCategoryMatch[] = [];
  const seen = new Set<NewsCategoryId>([primaryCategory]);

  const addExtra = (match: NewsCategoryMatch) => {
    if (seen.has(match.category)) return;
    seen.add(match.category);
    extras.push(match);
  };

  // Keyword-only regulatory / M&A matches on stored event text.
  for (const category of [
    "merger-acquisition",
    "nrb-notices",
    "sebon-notices",
  ] as const) {
    const matched = matchKeywords(text, NEWS_CATEGORY_KEYWORDS[category]);
    if (matched.length > 0) addExtra(keywordMatchFor(category, matched));
  }

  // Bonus is keyword-matched only in dividend/AGM titles (no canonical rows).
  if (normalized === "dividend" || normalized === "agm") {
    const matched = matchKeywords(title, NEWS_CATEGORY_KEYWORDS["bonus-share"]);
    if (matched.length > 0) addExtra(keywordMatchFor("bonus-share", matched));
  }

  // Sector-news: derived from a stored company-event/company join or sector
  // names in the title.
  const sectorMatches = matchSectorKeywords(text);
  const sector = storedSector ?? sectorMatches[0] ?? null;
  if (includeSector && sector !== null) {
    addExtra({
      category: "sector-news",
      label: CATEGORY_BY_ID["sector-news"].label,
      basis: "keyword",
      matchedKeywords: storedSector ? [storedSector] : sectorMatches,
      caveat:
        "Derived sector grouping from a stored company-event/company join or title — not a dedicated sector news feed.",
    });
  }
  extras.sort(
    (a, b) =>
      NEWS_MATCH_PRIORITY.indexOf(a.category) - NEWS_MATCH_PRIORITY.indexOf(b.category),
  );

  const categories = [primaryMatch, ...extras];
  const currentBasis = normalizeNewsDate(event.date, "stored event date");
  let date = currentBasis.date;
  let dateBasis = currentBasis.dateBasis;
  let derivedDate = false;
  let bookClosureDate: string | null = null;

  if (normalized === "agm") {
    const closure = deriveBookClosureDate(detail);
    bookClosureDate = closure.date;
    if (date === null && closure.date !== null) {
      date = closure.date;
      dateBasis = closure.dateBasis;
      derivedDate = true;
    } else if (
      date === null &&
      currentBasis.dateBasis === "no date stored" &&
      closure.dateBasis === "invalid stored detail date ignored"
    ) {
      dateBasis = closure.dateBasis;
    }
  }

  const storedTagsOnly = primaryCategory === "nepse-latest";
  const symbols = resolveNewsSymbols({
    title,
    detail,
    storedSymbols,
    companies,
    storedTagsOnly,
  });

  return {
    categories,
    primaryCategory,
    basis: "structured",
    date,
    dateBasis,
    derivedDate,
    bookClosureDate,
    symbols,
    sector,
    caveat:
      primaryMatch.caveat ??
      CATEGORY_BY_ID[primaryCategory].caveat,
  };
}

// ---------------------------------------------------------------------------
// Structured IPO row helper
// ---------------------------------------------------------------------------

export interface IpoRowLike {
  id?: string | null;
  companyName?: string | null;
  symbol?: string | null;
  type: string;
  openDate?: string | null;
  closeDate?: string | null;
  price?: number | null;
  units?: number | null;
  status?: string | null;
}

export interface IpoClassification {
  primaryCategory: "ipo-fpo" | "right-share" | null;
  basis: "structured";
  date: string | null;
  dateBasis: string;
  symbols: string[];
  caveat: string | null;
}

/**
 * Classifies a stored IPO/FPO/right pipeline row. Dates use the stored opening
 * date, else the stored closing date, normalized; no date is inferred.
 */
export function classifyIpoRow(row: IpoRowLike): IpoClassification {
  const type = row.type.trim().toLowerCase();
  const primaryCategory: "ipo-fpo" | "right-share" | null =
    type === "ipo" || type === "fpo"
      ? "ipo-fpo"
      : type === "right"
        ? "right-share"
        : null;
  const open = normalizeNewsDate(row.openDate, "stored IPO opening date");
  const close = normalizeNewsDate(row.closeDate, "stored IPO closing date");
  const chosen =
    open.date !== null
      ? open
      : close.date !== null
        ? close
        : open.dateBasis !== "no date stored"
          ? open
          : close;
  const symbols = row.symbol ? normalizeSymbolList([row.symbol]) : [];
  return {
    primaryCategory,
    basis: "structured",
    date: chosen.date,
    dateBasis: chosen.dateBasis,
    symbols,
    caveat:
      primaryCategory === null
        ? "Stored issue row type is neither IPO/FPO nor right; no news category is assigned."
        : primaryCategory === "ipo-fpo"
          ? CATEGORY_BY_ID["ipo-fpo"].caveat
          : CATEGORY_BY_ID["right-share"].caveat,
  };
}

// ---------------------------------------------------------------------------
// Small formatting/convenience helpers for API builders
// ---------------------------------------------------------------------------

/** Normalizes a category query parameter list to valid category ids in input order. */
export function parseNewsCategoryIds(
  raw: string | null | undefined,
): NewsCategoryId[] {
  if (typeof raw !== "string") return [];
  const out: NewsCategoryId[] = [];
  const seen = new Set<NewsCategoryId>();
  for (const token of raw.split(",")) {
    const id = token.trim() as NewsCategoryId;
    if (!NEWS_CATEGORY_IDS.includes(id) || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** Honest basis summary for the news response builder. */
export const NEWS_BASIS = {
  news: "Stored Merolagani headlines (general market news; keyword classification only, no trained sentiment model).",
  events: "Stored company-event CSV rows (dividend, AGM, right share, announcements, company news) as displayed.",
  corporateActions: "Stored corporate-action rows (cash dividend / right); dates are shown only when stored and book-closure dates are derived.",
  ipos: "Stored IPO/FPO pipeline rows; dates are shown as stored only and the pipeline may be stale.",
  note: "Deterministic keyword/structure rules only. M&A, NRB and SEBON matches are keyword-only and not official notices/data; no economic calendar or official notice feed is stored.",
} as const;
