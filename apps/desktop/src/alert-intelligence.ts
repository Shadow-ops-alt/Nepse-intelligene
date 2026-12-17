import { api } from "./api";
import type {
  AlertCategory,
  AlertRule,
  AlertScope,
  AlertTone,
  TriggeredAlert,
} from "./alerts";

/**
 * Client-side helpers for the rule-based intelligence feed
 * (`GET /api/intelligence`). Everything here is deterministic: the helpers
 * fetch/normalise the endpoint payload and map its `alerts` / `market` data
 * into the same `TriggeredAlert` shape the rest of the alert engine uses.
 *
 * Nothing is invented when the endpoint is missing or returns 404 — callers
 * receive an `unavailable` result and no alert rows. Order-flow items are
 * end-of-day pressure proxies from stored data; the client never claims live
 * order book, depth or bid/ask data.
 */

// ---------------------------------------------------------------------------
// Endpoint shapes (subset of IntelligenceOverviewResponse in the contract)
// ---------------------------------------------------------------------------

export interface IntelligenceAlertItem {
  id: string;
  category: AlertCategory | string;
  type: string;
  symbol: string | null;
  title: string;
  detail: string;
  date: string | null;
  tone: AlertTone | string;
}

export interface IntelligenceEarlyWarning {
  level: "info" | "warn" | "risk" | string;
  title: string;
  detail: string;
  symbols: string[];
}

export interface IntelligenceSignalItem {
  tone: AlertTone | string;
  label: string;
  value: string;
  detail?: string;
}

export interface IntelligenceWatchlist {
  id: string;
  title: string;
  description: string;
  symbols: string[];
}

export interface IntelligencePsychology {
  state: string;
  score: number | null;
  label: string;
}

export interface IntelligenceMarket {
  index?: { symbol: string; value: number | null; changePercent: number | null };
  breadth?: { advancing: number; declining: number; unchanged: number; ratio: number | null };
  buyPressure?: number | null;
  sellPressure?: number | null;
  orderImbalance?: number | null;
  smartMoney?: string;
  psychology?: IntelligencePsychology | null;
  earlyWarning?: IntelligenceEarlyWarning[];
  sectorRotation?: unknown[];
  signals?: IntelligenceSignalItem[];
  priceVolume?: { scenario: string; label: string; conclusion: string } | null;
}

export interface IntelligenceOverviewResponse {
  providerId?: string;
  generatedAt?: string;
  latestSession?: string | null;
  basis?: {
    price?: string;
    orderFlow?: string;
    fundamentals?: string;
    floorsheet?: string;
    liveDepth?: string;
  };
  counts?: { scanned: number; strong: number; watch: number; risk: number; avoid: number };
  market?: IntelligenceMarket | null;
  topStocks?: unknown[];
  watchlists?: IntelligenceWatchlist[];
  alerts?: IntelligenceAlertItem[];
  learning?: unknown;
  unavailable?: Array<{ feature: string; reason: string }>;
}

export interface IntelligenceFetchResult {
  status: "ok" | "unavailable";
  data: IntelligenceOverviewResponse | null;
  reason: string | null;
  notFound: boolean;
}

function isNotFoundMessage(message: string): boolean {
  return /^404\b/.test(message) || /\b404\b/.test(message) || /not found/i.test(message);
}

export function describeIntelligenceError(raw: string | null | undefined): string {
  if (!raw) return "";
  return isNotFoundMessage(raw)
    ? "The intelligence endpoint is not available on this server (404)."
    : raw;
}

/**
 * Fetch `/api/intelligence`. Never throws: a 404 or network error returns an
 * `unavailable` result so the caller can keep every other alert family alive.
 */
export async function loadIntelligence(signal?: AbortSignal): Promise<IntelligenceFetchResult> {
  try {
    const data = await api<IntelligenceOverviewResponse>(
      "/api/intelligence",
      signal ? { signal } : undefined,
    );
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return {
        status: "unavailable",
        data: null,
        reason: "The intelligence endpoint returned an unexpected response.",
        notFound: false,
      };
    }
    return { status: "ok", data, reason: null, notFound: false };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    const notFound = isNotFoundMessage(message);
    return {
      status: "unavailable",
      data: null,
      notFound,
      reason: notFound
        ? "The intelligence endpoint is not available on this server (404)."
        : message || "The intelligence endpoint could not be reached.",
    };
  }
}

// ---------------------------------------------------------------------------
// Alert catalogue (client alert families and friendly labels/descriptions)
// ---------------------------------------------------------------------------

export const ALERT_CATEGORIES: readonly AlertCategory[] = [
  "signal",
  "trade",
  "corporate",
  "fundamental",
  "risk",
  "psychology",
  "order-flow",
];

export const ALERT_CATEGORY_LABEL: Record<AlertCategory, string> = {
  signal: "Signal",
  trade: "Trade / setup",
  corporate: "Corporate action",
  fundamental: "Fundamental",
  risk: "Risk",
  psychology: "Market psychology",
  "order-flow": "Order-flow proxy",
};

export const ALERT_CATEGORY_DESCRIPTION: Record<AlertCategory, string> = {
  signal: "Rule-based signals computed from stored end-of-day data.",
  trade:
    "BUY/SELL trade setups, 3–10 day swing setups, TP1/TP2 hits, stop hits, trailing and partial-profit notices.",
  corporate:
    "Bonus, cash dividend, right share, AGM, book closure, eligibility, proposed bonus, dividend capacity, bonus history/listing/payment and profit distribution.",
  fundamental:
    "Changes between stored fundamental snapshots: EPS, net profit, revenue, reserves, net worth, valuation ratios, ROE/ROA, debt, NPL, capital adequacy.",
  risk:
    "Fundamental, debt, technical, smart-money, market, promoter/insider, news/regulatory, volatility/crash, liquidity/supply and valuation risk flags plus early warnings.",
  psychology:
    "Market mood and crowd behaviour derived from stored breadth and pressure: panic, FOMO, sudden pressure, traps, retail surge, fear, greed, reversals.",
  "order-flow":
    "End-of-day pressure / imbalance / large-trade proxies from stored candles and floorsheet. No live order book, depth, bid/ask or cancellations.",
};

export const ORDER_FLOW_PROXY_NOTE =
  "Order-flow alerts are EOD proxies from stored data — never live order book, depth or bid/ask.";

export interface AlertTypeInfo {
  type: string;
  category: AlertCategory;
  label: string;
  description: string;
  aliases: readonly string[];
}

export const ALERT_TYPE_CATALOGUE: readonly AlertTypeInfo[] = [
  // --- signal ---------------------------------------------------------------
  {
    type: "market-signal",
    category: "signal",
    label: "Market condition signal",
    description: "A market-level signal item returned by the intelligence feed (breadth, index or smart-money reading).",
    aliases: ["market-signal", "market-condition", "market-condition-signal", "market-breadth-signal", "breadth-signal", "index-signal"],
  },
  {
    type: "price-volume",
    category: "signal",
    label: "Price / volume relationship",
    description: "Five-session price direction compared with volume confirmation.",
    aliases: ["price-volume", "price-volume-relationship", "price-volume-scenario", "volume-price-relationship"],
  },

  // --- trade ----------------------------------------------------------------
  {
    type: "trade-buy",
    category: "trade",
    label: "BUY setup alert",
    description: "A triggered BUY trade setup on a stored session.",
    aliases: ["trade-buy", "buy-setup", "buy-setup-alert", "setup-buy", "trade-setup-buy", "trade-buy-setup", "strong-buy", "strong-buy-setup", "buy-alert", "buy", "buy-signal"],
  },
  {
    type: "trade-sell",
    category: "trade",
    label: "SELL setup alert",
    description: "A triggered SELL trade setup on a stored session.",
    aliases: ["trade-sell", "sell-setup", "sell-setup-alert", "setup-sell", "trade-setup-sell", "trade-sell-setup", "strong-sell", "strong-sell-setup", "sell-alert", "sell", "sell-signal"],
  },
  {
    type: "trade-tp1-hit",
    category: "trade",
    label: "TP1 hit",
    description: "The first profit target of a triggered setup was reached.",
    aliases: ["trade-tp1-hit", "tp1-hit", "tp1", "tp-1-hit", "t1-hit", "target-1-hit", "target1-hit", "target-hit-1", "target-1-reached", "tp1-reached", "first-target-hit"],
  },
  {
    type: "trade-tp2-hit",
    category: "trade",
    label: "TP2 hit",
    description: "The second profit target of a triggered setup was reached.",
    aliases: ["trade-tp2-hit", "tp2-hit", "tp2", "tp-2-hit", "t2-hit", "target-2-hit", "target2-hit", "target-hit-2", "target-2-reached", "tp2-reached", "second-target-hit"],
  },
  {
    type: "trade-tp3-hit",
    category: "trade",
    label: "TP3 hit",
    description: "The third profit target of a triggered setup was reached.",
    aliases: ["trade-tp3-hit", "tp3-hit", "tp3", "tp-3-hit", "t3-hit", "target-3-hit", "target3-hit", "target-hit-3", "target-3-reached", "tp3-reached", "third-target-hit"],
  },
  {
    type: "trade-stop-hit",
    category: "trade",
    label: "Stop-loss hit",
    description: "Price reached the setup's stop-loss level.",
    aliases: ["trade-stop-hit", "stop-hit", "stop-loss-hit", "stop-loss-triggered", "stop-loss", "stoploss-hit", "stoploss", "sl-hit", "sl-triggered", "stop-triggered", "stop-reached"],
  },
  {
    type: "trade-trailing-profit",
    category: "trade",
    label: "Trailing profit",
    description: "A trailing-stop or trailing-profit condition moved in the trade's favour.",
    aliases: ["trade-trailing-profit", "trailing-profit", "trailing-stop", "trailing-stop-profit", "trailing-stop-moved", "trail-profit", "trailing"],
  },
  {
    type: "trade-partial-profit",
    category: "trade",
    label: "Partial profit",
    description: "A partial profit-booking or partial-exit condition on a triggered setup.",
    aliases: ["trade-partial-profit", "partial-profit", "partial-profit-booking", "partial-booking", "partial-book", "partial-exit", "book-partial", "profit-booking"],
  },
  {
    type: "swing-buy",
    category: "trade",
    label: "Swing BUY setup (3–10 days)",
    description: "A BUY swing setup with a 3–10 day holding horizon.",
    aliases: ["swing-buy", "swing-buy-alert", "swing-setup-buy", "swing-buy-setup", "swing-trade-buy", "swing-3-10-buy", "swing-buy-3-10", "swing-buy-3-10-days", "swing-3-10-days-buy"],
  },
  {
    type: "swing-sell",
    category: "trade",
    label: "Swing SELL setup (3–10 days)",
    description: "A SELL swing setup with a 3–10 day holding horizon.",
    aliases: ["swing-sell", "swing-sell-alert", "swing-setup-sell", "swing-sell-setup", "swing-trade-sell", "swing-3-10-sell", "swing-sell-3-10", "swing-sell-3-10-days", "swing-3-10-days-sell"],
  },

  // --- corporate ------------------------------------------------------------
  {
    type: "bonus-share",
    category: "corporate",
    label: "Bonus share",
    description: "A bonus-share announcement or event in the stored ledger/news.",
    aliases: ["bonus-share", "bonus-shares", "bonus-issue", "bonus-stock", "bonus", "bonus-announcement", "bonus-declared"],
  },
  {
    type: "cash-dividend",
    category: "corporate",
    label: "Cash dividend",
    description: "A cash-dividend announcement or event in the stored ledger/news.",
    aliases: ["cash-dividend", "dividend", "cash-dividend-announcement", "dividend-announcement", "dividend-declared", "cash-dividend-proposed"],
  },
  {
    type: "right-share",
    category: "corporate",
    label: "Right share",
    description: "A rights issue announcement or event.",
    aliases: ["right-share", "right-shares", "right-issue", "rights-issue", "rights-share", "rights", "right"],
  },
  {
    type: "agm",
    category: "corporate",
    label: "AGM",
    description: "Annual general meeting notice or date.",
    aliases: ["agm", "annual-general-meeting", "agm-notice", "agm-date", "agm-announcement"],
  },
  {
    type: "book-closure",
    category: "corporate",
    label: "Book closure",
    description: "Book-closure or record date for a corporate action.",
    aliases: ["book-closure", "book-close", "book-closure-date", "record-date"],
  },
  {
    type: "bonus-eligibility",
    category: "corporate",
    label: "Bonus share eligibility",
    description: "Bonus-share eligibility window or entitlement notice.",
    aliases: ["bonus-eligibility", "bonus-eligible", "eligible-for-bonus", "bonus-share-eligibility", "bonus-entitlement"],
  },
  {
    type: "dividend-eligibility",
    category: "corporate",
    label: "Dividend eligibility",
    description: "Dividend eligibility window or entitlement notice.",
    aliases: ["dividend-eligibility", "dividend-eligible", "eligible-for-dividend", "cash-dividend-eligibility", "dividend-entitlement"],
  },
  {
    type: "proposed-bonus",
    category: "corporate",
    label: "Proposed bonus",
    description: "A proposed bonus-share issue from stored disclosures.",
    aliases: ["proposed-bonus", "bonus-proposal", "proposed-bonus-share", "bonus-proposed", "proposed-bonus-shares"],
  },
  {
    type: "dividend-capacity",
    category: "corporate",
    label: "Dividend capacity",
    description: "Dividend-paying capacity or distributable profit available from stored fundamentals.",
    aliases: ["dividend-capacity", "dividend-payment-capacity", "dividend-paying-capacity", "distributable-profit", "free-profit"],
  },
  {
    type: "bonus-history",
    category: "corporate",
    label: "Bonus history",
    description: "Historical bonus-share record from stored data.",
    aliases: ["bonus-history", "bonus-share-history", "historical-bonus"],
  },
  {
    type: "bonus-listing",
    category: "corporate",
    label: "Bonus share listing",
    description: "Listing of bonus shares on the exchange.",
    aliases: ["bonus-listing", "bonus-share-listing", "listing-of-bonus-share", "bonus-listed"],
  },
  {
    type: "bonus-payment",
    category: "corporate",
    label: "Bonus payment",
    description: "Bonus-share payment, credit or distribution status.",
    aliases: ["bonus-payment", "bonus-share-payment", "bonus-distribution", "bonus-credit", "bonus-allotment"],
  },
  {
    type: "profit-distribution",
    category: "corporate",
    label: "Profit distribution",
    description: "Profit distribution or allocation proposal from stored disclosures.",
    aliases: ["profit-distribution", "profit-distribution-proposal", "dividend-distribution", "profit-allocation"],
  },

  // --- fundamental ----------------------------------------------------------
  {
    type: "fundamental-change",
    category: "fundamental",
    label: "Fundamental change",
    description: "A stored metric changed between the last two fundamental snapshots.",
    aliases: ["fundamental-change", "fundamental-update", "fundamental-alert"],
  },
  {
    type: "eps-up",
    category: "fundamental",
    label: "EPS up",
    description: "Earnings per share increased between stored fundamental snapshots.",
    aliases: ["eps-up", "eps-growth", "eps-increase", "eps-increased", "eps-rose", "eps-risen", "eps-improved", "eps-improvement"],
  },
  {
    type: "eps-down",
    category: "fundamental",
    label: "EPS down",
    description: "Earnings per share decreased between stored fundamental snapshots.",
    aliases: ["eps-down", "eps-decline", "eps-decreased", "eps-decrease", "eps-fell", "eps-fallen", "eps-drop", "eps-dropped"],
  },
  {
    type: "net-profit-up",
    category: "fundamental",
    label: "Net profit up",
    description: "Net profit increased between stored fundamental snapshots.",
    aliases: ["net-profit-up", "net-profit-growth", "net-profit-increase", "net-profit-increased", "net-profit-rose", "net-profit-grew", "profit-up", "profit-growth"],
  },
  {
    type: "net-profit-down",
    category: "fundamental",
    label: "Net profit down",
    description: "Net profit decreased between stored fundamental snapshots.",
    aliases: ["net-profit-down", "net-profit-decline", "net-profit-decreased", "net-profit-decrease", "net-profit-fell", "net-profit-fallen", "profit-down"],
  },
  {
    type: "revenue-growth",
    category: "fundamental",
    label: "Revenue growth",
    description: "Revenue grew between stored fundamental snapshots.",
    aliases: ["revenue-growth", "revenue-up", "revenue-increase", "revenue-increased", "revenue-grew", "revenue-rose", "sales-growth", "sales-up"],
  },
  {
    type: "reserve-increase",
    category: "fundamental",
    label: "Reserve increase",
    description: "Reserves or retained earnings increased between stored snapshots.",
    aliases: ["reserve-increase", "reserve-increased", "reserves-up", "reserve-growth", "reserve-growth-up", "retained-earnings-up", "retained-earnings-increase"],
  },
  {
    type: "net-worth-change",
    category: "fundamental",
    label: "Net worth change",
    description: "Net worth or book value changed between stored snapshots.",
    aliases: ["net-worth-change", "net-worth-up", "net-worth-down", "net-worth-increase", "net-worth-decrease", "net-worth-changed", "book-value-change", "net-worth"],
  },
  {
    type: "pe-ratio",
    category: "fundamental",
    label: "P/E ratio",
    description: "Price-to-earnings ratio condition or change from stored fundamentals.",
    aliases: ["pe-ratio", "pe", "p-e", "price-to-earnings", "price-earnings", "price-earnings-ratio", "high-pe", "low-pe", "pe-change"],
  },
  {
    type: "pb-ratio",
    category: "fundamental",
    label: "P/B ratio",
    description: "Price-to-book ratio condition or change from stored fundamentals.",
    aliases: ["pb-ratio", "pb", "p-b", "price-to-book", "price-book", "price-book-ratio", "high-pb", "low-pb", "pb-change"],
  },
  {
    type: "roe",
    category: "fundamental",
    label: "ROE",
    description: "Return on equity condition or change from stored fundamentals.",
    aliases: ["roe", "return-on-equity", "roe-change", "roe-up", "roe-down"],
  },
  {
    type: "roa",
    category: "fundamental",
    label: "ROA",
    description: "Return on assets condition or change from stored fundamentals.",
    aliases: ["roa", "return-on-assets", "roa-change", "roa-up", "roa-down"],
  },
  {
    type: "debt-increase",
    category: "fundamental",
    label: "Debt increase",
    description: "Borrowings or debt increased between stored snapshots.",
    aliases: ["debt-increase", "debt-increased", "debt-up", "debt-growth", "debt-rising", "borrowing-increase", "borrowings-increase", "borrowings-up"],
  },
  {
    type: "npl-increase",
    category: "fundamental",
    label: "NPL increase",
    description: "Non-performing loans increased between stored snapshots.",
    aliases: ["npl-increase", "npl-increased", "npl-up", "npl-growth", "npl-rising", "non-performing-loan-increase", "non-performing-loans-up", "bad-loan-increase"],
  },
  {
    type: "capital-adequacy",
    category: "fundamental",
    label: "Capital adequacy",
    description: "Capital adequacy ratio condition or change from stored fundamentals.",
    aliases: ["capital-adequacy", "capital-adequacy-ratio", "car", "car-ratio", "capital-fund", "capital-adequacy-change", "capital-adequacy-low"],
  },
  {
    type: "negative-net-worth",
    category: "fundamental",
    label: "Negative net worth",
    description: "Negative net worth or shareholders' equity in stored fundamentals.",
    aliases: ["negative-net-worth", "negative-equity", "negative-reserve", "negative-shareholders-equity", "net-worth-negative"],
  },

  // --- risk -----------------------------------------------------------------
  {
    type: "risk-fundamental",
    category: "risk",
    label: "Fundamental risk",
    description: "Fundamental risk flag from stored fundamental data.",
    aliases: ["risk-fundamental", "fundamental-risk", "risk-fundamental-analysis", "fundamental"],
  },
  {
    type: "risk-debt",
    category: "risk",
    label: "Debt / financial risk",
    description: "Debt or financial risk flag from stored data.",
    aliases: ["risk-debt", "risk-debt-financial", "debt-risk", "debt-financial-risk", "financial-risk", "debt-financial"],
  },
  {
    type: "risk-technical",
    category: "risk",
    label: "Technical risk",
    description: "Technical risk flag from stored price/volume data.",
    aliases: ["risk-technical", "technical-risk", "technical"],
  },
  {
    type: "risk-smart-money",
    category: "risk",
    label: "Smart-money risk",
    description: "Smart-money distribution or exit risk flag.",
    aliases: ["risk-smart-money", "smart-money-risk", "smart-money"],
  },
  {
    type: "risk-market",
    category: "risk",
    label: "Market risk",
    description: "Market-wide risk flag from stored breadth or index data.",
    aliases: ["risk-market", "market-risk", "market"],
  },
  {
    type: "risk-promoter-insider",
    category: "risk",
    label: "Promoter / insider risk",
    description: "Promoter or insider risk flag.",
    aliases: ["risk-promoter-insider", "promoter-insider-risk", "promoter-risk", "insider-risk", "promoter-insider"],
  },
  {
    type: "risk-news-regulatory",
    category: "risk",
    label: "News / regulatory risk",
    description: "News or regulatory risk flag from stored disclosures.",
    aliases: ["risk-news-regulatory", "news-regulatory-risk", "news-risk", "regulatory-risk", "news-regulatory"],
  },
  {
    type: "risk-volatility-crash",
    category: "risk",
    label: "Volatility / crash risk",
    description: "Volatility or crash risk flag.",
    aliases: ["risk-volatility-crash", "volatility-crash-risk", "volatility-risk", "crash-risk", "volatility-crash"],
  },
  {
    type: "risk-liquidity-supply",
    category: "risk",
    label: "Liquidity / supply risk",
    description: "Liquidity or supply risk flag.",
    aliases: ["risk-liquidity-supply", "liquidity-supply-risk", "liquidity-risk", "supply-risk", "liquidity-supply"],
  },
  {
    type: "risk-valuation",
    category: "risk",
    label: "Valuation risk",
    description: "Valuation risk flag from stored fundamentals.",
    aliases: ["risk-valuation", "valuation-risk", "valuation"],
  },
  {
    type: "early-warning",
    category: "risk",
    label: "Early warning",
    description: "Market or stock early-warning item from the intelligence feed.",
    aliases: ["early-warning", "early-warnings", "early-warning-alert", "market-warning", "warning"],
  },
  {
    type: "risk-high",
    category: "risk",
    label: "High-risk warning",
    description: "High-risk flag or warning from stored data.",
    aliases: ["risk-high", "high-risk", "high-risk-warning", "high-risk-flag", "risk-alert", "risk-warning", "risk-flag"],
  },

  // --- psychology -----------------------------------------------------------
  {
    type: "panic-selling",
    category: "psychology",
    label: "Panic selling",
    description: "Broad or stock-level panic selling pressure.",
    aliases: ["panic-selling", "panic", "panic-sell", "panic-sale", "selling-panic", "market-panic", "extreme-fear"],
  },
  {
    type: "fomo-buying",
    category: "psychology",
    label: "FOMO buying",
    description: "Fear-of-missing-out / chase buying pressure.",
    aliases: ["fomo-buying", "fomo", "fomo-buy", "fomo-buying-alert", "chase-buying", "euphoria-buying", "fear-of-missing-out"],
  },
  {
    type: "sudden-pressure",
    category: "psychology",
    label: "Sudden pressure",
    description: "A sudden buying or selling pressure reading.",
    aliases: ["sudden-pressure", "sudden-buying-pressure", "sudden-selling-pressure", "pressure-spike", "sudden-pressure-alert", "sudden-move", "sudden-surge"],
  },
  {
    type: "bull-trap",
    category: "psychology",
    label: "Bull trap",
    description: "A bull-trap condition derived from stored price/volume behaviour.",
    aliases: ["bull-trap", "bull-trap-risk", "bull-trap-alert"],
  },
  {
    type: "bear-trap",
    category: "psychology",
    label: "Bear trap",
    description: "A bear-trap condition derived from stored price/volume behaviour.",
    aliases: ["bear-trap", "bear-trap-opportunity", "bear-trap-alert"],
  },
  {
    type: "retail-surge",
    category: "psychology",
    label: "Retail surge",
    description: "A retail buying or participation surge.",
    aliases: ["retail-surge", "retail-buying-surge", "retail-participation", "retail-frenzy", "retail-inflow", "retail-surge-alert"],
  },
  {
    type: "fear",
    category: "psychology",
    label: "Fear",
    description: "Fear reading in market or stock psychology.",
    aliases: ["fear", "market-fear", "fear-gauge", "fear-zone", "fear-extreme"],
  },
  {
    type: "greed",
    category: "psychology",
    label: "Greed",
    description: "Greed or euphoria reading in market or stock psychology.",
    aliases: ["greed", "market-greed", "greed-gauge", "greed-zone", "euphoria", "extreme-greed"],
  },
  {
    type: "sentiment-reversal",
    category: "psychology",
    label: "Sentiment reversal",
    description: "A shift or reversal in market sentiment.",
    aliases: ["sentiment-reversal", "market-reversal", "mood-reversal", "psychology-reversal", "sentiment-shift", "sentiment-flip"],
  },

  // --- order-flow (proxy only) ---------------------------------------------
  {
    type: "order-flow-proxy",
    category: "order-flow",
    label: "Order-flow pressure proxy (EOD)",
    description: "Buy/sell pressure proxy from stored end-of-day candles — not live order flow.",
    aliases: ["order-flow-proxy", "order-flow", "pressure-proxy", "order-flow-pressure-proxy", "buy-pressure-proxy", "sell-pressure-proxy", "buy-pressure", "sell-pressure", "pressure", "eod-pressure-proxy", "order-flow-eod", "eod-order-flow"],
  },
  {
    type: "order-flow-imbalance-proxy",
    category: "order-flow",
    label: "Order imbalance proxy (EOD)",
    description: "Buy-minus-sell pressure proxy from stored EOD data — no live bid/ask or depth.",
    aliases: ["order-flow-imbalance-proxy", "order-imbalance-proxy", "order-imbalance", "imbalance", "imbalance-proxy", "order-imbalance-eod"],
  },
  {
    type: "large-trade-proxy",
    category: "order-flow",
    label: "Large-trade floorsheet signal",
    description: "Large-trade signal from stored floorsheet rows — not a live trade feed.",
    aliases: ["large-trade-proxy", "large-trade", "large-trade-signal", "large-trade-alert", "floorsheet-large-trade", "block-trade-proxy"],
  },
  {
    type: "order-flow-absorption",
    category: "order-flow",
    label: "Absorption / supply proxy (EOD)",
    description: "Absorption or supply proxy derived from stored EOD volume and range.",
    aliases: ["order-flow-absorption", "absorption-proxy", "supply-proxy", "order-flow-absorption-proxy", "absorption"],
  },
];

export function normalizeAlertType(value: unknown): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const TYPE_LOOKUP = new Map<string, AlertTypeInfo>();
const TYPE_ALIAS_SETS = new Map<string, Set<string>>();

for (const info of ALERT_TYPE_CATALOGUE) {
  const tokens = new Set<string>();
  for (const key of [info.type, ...info.aliases]) {
    const normalized = normalizeAlertType(key);
    if (!normalized) continue;
    tokens.add(normalized);
    if (!TYPE_LOOKUP.has(normalized)) TYPE_LOOKUP.set(normalized, info);
  }
  TYPE_ALIAS_SETS.set(info.type, tokens);
}

export function resolveAlertTypeInfo(rawType: unknown): AlertTypeInfo | null {
  const normalized = normalizeAlertType(rawType);
  return normalized ? TYPE_LOOKUP.get(normalized) ?? null : null;
}

function prettySlug(value: string): string {
  if (!value) return "Alert";
  return value
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function describeAlertType(rawType: unknown): string {
  const info = resolveAlertTypeInfo(rawType);
  if (info) return info.label;
  const normalized = normalizeAlertType(rawType);
  return prettySlug(normalized);
}

export function describeAlertTypeDescription(rawType: unknown): string {
  const info = resolveAlertTypeInfo(rawType);
  if (info) return info.description;
  return "Alert type reported by the intelligence endpoint.";
}

export function alertTypesForCategory(category: AlertCategory): AlertTypeInfo[] {
  return ALERT_TYPE_CATALOGUE.filter((info) => info.category === category);
}

export function normalizeAlertCategory(value: unknown, typeHint?: unknown): AlertCategory {
  const raw = String(value ?? "").trim().toLowerCase();
  const normalised = raw.replace(/[^a-z0-9]+/g, "-");
  if ((ALERT_CATEGORIES as readonly string[]).includes(normalised)) {
    return normalised as AlertCategory;
  }
  if (normalised === "corporate-action" || normalised === "corporate-actions") return "corporate";
  if (normalised === "orderflow" || normalised === "order-flow-proxy") return "order-flow";
  if (normalised === "fundamentals" || normalised === "fundamental-analysis") return "fundamental";
  if (normalised === "trade-setup" || normalised === "setups") return "trade";
  if (normalised === "sentiment" || normalised === "market-psychology") return "psychology";
  if (normalised === "risks") return "risk";
  const inferred = resolveAlertTypeInfo(typeHint ?? "");
  return inferred?.category ?? "signal";
}

export function normalizeAlertTone(value: unknown): AlertTone {
  const raw = String(value ?? "").trim().toLowerCase();
  if (raw === "good" || raw === "positive" || raw === "bullish" || raw === "up") return "good";
  if (raw === "bad" || raw === "risk" || raw === "negative" || raw === "bearish" || raw === "down") return "bad";
  if (raw === "warn" || raw === "warning" || raw === "caution" || raw === "medium") return "warn";
  return "info";
}

// ---------------------------------------------------------------------------
// Mapping the endpoint's alerts + market feed into normalised records
// ---------------------------------------------------------------------------

export interface IntelligenceAlertRecord {
  id: string;
  key: string;
  category: AlertCategory;
  rawType: string;
  type: string;
  label: string;
  symbol: string | null;
  symbols: string[];
  title: string;
  detail: string;
  session: string;
  tone: AlertTone;
  direction: "bullish" | "bearish" | "neutral";
  marketWide: boolean;
  derivedFrom: "alerts" | "market";
}

function hashString(value: string): string {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function normaliseSymbol(value: unknown): string | null {
  const text = asText(value).toUpperCase();
  return text || null;
}

function dateOnly(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const direct = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (direct?.[1]) return direct[1];
  const ms = Date.parse(trimmed);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

function directionFromTone(
  tone: AlertTone,
  category: AlertCategory,
): TriggeredAlert["direction"] {
  if (tone === "good") return "bullish";
  if (tone === "bad") return "bearish";
  if (tone === "warn" && (category === "risk" || category === "psychology")) {
    return "bearish";
  }
  return "neutral";
}

function makeRecord(input: {
  id: string;
  category: AlertCategory;
  rawType: string;
  symbol: string | null;
  symbols?: string[];
  title: string;
  detail: string;
  session: string;
  tone: AlertTone;
  derivedFrom: "alerts" | "market";
}): IntelligenceAlertRecord {
  const symbols =
    input.symbols && input.symbols.length > 0
      ? [...new Set(input.symbols)]
      : input.symbol
        ? [input.symbol]
        : [];
  const symbol = input.symbol ?? (symbols.length === 1 ? symbols[0] ?? null : null);
  const session = input.session;
  const key = `intelligence|${input.id}|${session}`;
  return {
    id: input.id,
    key,
    category: input.category,
    rawType: input.rawType,
    type: normalizeAlertType(input.rawType) || input.category,
    label: describeAlertType(input.rawType),
    symbol,
    symbols,
    title: input.title,
    detail: input.detail,
    session,
    tone: input.tone,
    direction: directionFromTone(input.tone, input.category),
    marketWide: !symbol,
    derivedFrom: input.derivedFrom,
  };
}

function mapRawAlert(
  raw: IntelligenceAlertItem,
  fallbackSession: string,
): IntelligenceAlertRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const rawType = asText(raw.type);
  const category = normalizeAlertCategory(raw.category, rawType);
  const symbol = normaliseSymbol(raw.symbol);
  const title = asText(raw.title);
  const detail = asText(raw.detail);
  if (!title && !detail && !rawType) return null;
  const id =
    asText(raw.id) ||
    `alerts-${hashString(`${symbol ?? ""}|${category}|${rawType}|${title}|${detail}`)}`;
  const session = dateOnly(raw.date) ?? fallbackSession;
  const tone = normalizeAlertTone(raw.tone);
  const resolvedTitle =
    title ||
    `${symbol ? `${symbol}: ` : ""}${describeAlertType(rawType || category)}`;
  return makeRecord({
    id,
    category,
    rawType: rawType || category,
    symbol,
    title: resolvedTitle,
    detail,
    session,
    tone,
    derivedFrom: "alerts",
  });
}

const PSYCHOLOGY_TYPE: Record<string, string> = {
  panic: "panic-selling",
  fear: "fear",
  greed: "greed",
  euphoria: "greed",
};

function mapMarketPsychology(
  market: IntelligenceMarket,
  fallbackSession: string,
): IntelligenceAlertRecord | null {
  const psychology = market.psychology;
  if (!psychology || typeof psychology !== "object") return null;
  const state = asText(psychology.state);
  if (!state || state.toLowerCase() === "unknown") return null;
  const type = PSYCHOLOGY_TYPE[state.toLowerCase()];
  if (!type) return null;
  const tone: AlertTone = state.toLowerCase() === "panic" ? "bad" : "warn";
  const label = asText(psychology.label);
  const score =
    typeof psychology.score === "number" && Number.isFinite(psychology.score)
      ? `score ${psychology.score}/100`
      : "";
  const detail =
    [label, score].filter(Boolean).join(" · ") ||
    "Market-wide psychology reading from stored breadth and pressure.";
  return makeRecord({
    id: `market-psychology-${normalizeAlertType(state)}`,
    category: "psychology",
    rawType: type,
    symbol: null,
    symbols: [],
    title: `Market psychology: ${state}`,
    detail,
    session: fallbackSession,
    tone,
    derivedFrom: "market",
  });
}

function mapEarlyWarning(
  warning: IntelligenceEarlyWarning,
  index: number,
  fallbackSession: string,
): IntelligenceAlertRecord | null {
  if (!warning || typeof warning !== "object") return null;
  const title = asText(warning.title);
  const detailText = asText(warning.detail);
  if (!title && !detailText) return null;
  const symbols = Array.isArray(warning.symbols)
    ? [
        ...new Set(
          warning.symbols
            .map((symbol) => normaliseSymbol(symbol))
            .filter((symbol): symbol is string => Boolean(symbol)),
        ),
      ]
    : [];
  const level = asText(warning.level).toLowerCase();
  const tone: AlertTone = level === "risk" ? "bad" : level === "warn" ? "warn" : "info";
  const session = fallbackSession;
  const resolvedTitle = title || "Market early warning";
  const detail = [
    detailText,
    symbols.length > 0 ? `Symbols: ${symbols.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  const id = `market-warning-${hashString(`${title}|${detailText}|${symbols.join(",")}`)}`;
  return makeRecord({
    id: id || `market-warning-${index}`,
    category: "risk",
    rawType: "early-warning",
    symbol: symbols.length === 1 ? symbols[0] ?? null : null,
    symbols,
    title: resolvedTitle,
    detail,
    session,
    tone,
    derivedFrom: "market",
  });
}

function mapMarketSignal(
  signal: IntelligenceSignalItem,
  fallbackSession: string,
): IntelligenceAlertRecord | null {
  if (!signal || typeof signal !== "object") return null;
  const label = asText(signal.label);
  const value = asText(signal.value);
  const detailText = asText(signal.detail);
  if (!label && !value) return null;
  const title = label ? (value ? `${label}: ${value}` : label) : value;
  const tone = normalizeAlertTone(signal.tone);
  const id = `market-signal-${hashString(`${label}|${value}|${detailText}`)}`;
  return makeRecord({
    id,
    category: "signal",
    rawType: "market-signal",
    symbol: null,
    symbols: [],
    title,
    detail: detailText,
    session: fallbackSession,
    tone,
    derivedFrom: "market",
  });
}

/**
 * Turn a `/api/intelligence` payload into de-duplicated alert records, using
 * only the endpoint's `alerts` array and its derived `market` readings
 * (psychology state, early warnings and market signal items). Returns an empty
 * array when the payload is absent or has no alert data.
 */
export function intelligenceAlertRecords(
  data: IntelligenceOverviewResponse | null | undefined,
): IntelligenceAlertRecord[] {
  if (!data || typeof data !== "object") return [];
  const fallbackSession =
    dateOnly(data.latestSession) ??
    dateOnly(data.generatedAt) ??
    "";
  const seen = new Set<string>();
  const records: IntelligenceAlertRecord[] = [];

  const push = (record: IntelligenceAlertRecord | null): void => {
    if (!record || seen.has(record.key)) return;
    seen.add(record.key);
    records.push(record);
  };

  const rawAlerts = Array.isArray(data.alerts) ? data.alerts : [];
  for (const raw of rawAlerts) {
    push(mapRawAlert(raw, fallbackSession));
  }

  const market = data.market;
  if (market && typeof market === "object") {
    push(mapMarketPsychology(market, fallbackSession));
    const warnings = Array.isArray(market.earlyWarning) ? market.earlyWarning : [];
    warnings.forEach((warning, index) => {
      push(mapEarlyWarning(warning, index, fallbackSession));
    });
    const signals = Array.isArray(market.signals) ? market.signals : [];
    for (const signal of signals) {
      push(mapMarketSignal(signal, fallbackSession));
    }
  }

  return records.sort(
    (a, b) =>
      b.session.localeCompare(a.session) ||
      a.title.localeCompare(b.title) ||
      a.id.localeCompare(b.id),
  );
}

export function intelligenceRecordToTriggered(
  record: IntelligenceAlertRecord,
  ruleId = "intelligence",
): TriggeredAlert {
  return {
    key: record.key,
    ruleId,
    symbol: record.symbol ?? "MARKET",
    title: record.title,
    detail: record.detail,
    direction: record.direction,
    session: record.session,
    source: "intelligence",
    category: record.category,
    alertType: record.rawType,
    tone: record.tone,
    marketWide: record.marketWide,
  };
}

/**
 * Map every alert in the payload (no rule filtering) into `TriggeredAlert`
 * rows. Useful for the intelligence feed tab and for callers that apply their
 * own filters.
 */
export function mapIntelligenceToTriggeredAlerts(
  data: IntelligenceOverviewResponse | null | undefined,
): TriggeredAlert[] {
  return intelligenceAlertRecords(data).map((record) =>
    intelligenceRecordToTriggered(record),
  );
}

// ---------------------------------------------------------------------------
// Rule matching
// ---------------------------------------------------------------------------

function selectedTypesMatch(
  selected: readonly string[],
  record: IntelligenceAlertRecord,
): boolean {
  if (selected.length === 0) return true;
  const normalizedRaw = normalizeAlertType(record.rawType);
  const resolved = resolveAlertTypeInfo(record.rawType);
  for (const choice of selected) {
    const choiceNormalized = normalizeAlertType(choice);
    if (!choiceNormalized) continue;
    if (normalizedRaw && normalizedRaw === choiceNormalized) return true;
    if (resolved && normalizeAlertType(resolved.type) === choiceNormalized) {
      return true;
    }
    const info = resolveAlertTypeInfo(choice);
    const canonical = info?.type ?? choiceNormalized;
    const tokens = TYPE_ALIAS_SETS.get(canonical);
    if (tokens?.has(normalizedRaw)) return true;
  }
  return false;
}

function recordInScope(
  record: IntelligenceAlertRecord,
  scope: AlertScope,
  watchlist: ReadonlySet<string>,
  holdings: ReadonlySet<string>,
): boolean {
  if (scope === "all") {
    // The endpoint's feed is already restricted to the stored universe; scope
    // "all" keeps market-wide rows (no single symbol) as well as stock rows.
    return true;
  }
  const candidates =
    record.symbols.length > 0
      ? record.symbols
      : record.symbol
        ? [record.symbol]
        : [];
  if (candidates.length === 0) return false;
  const upperWatchlist = new Set(
    [...watchlist].map((symbol) => symbol.trim().toUpperCase()),
  );
  const upperHoldings = new Set(
    [...holdings].map((symbol) => symbol.trim().toUpperCase()),
  );
  switch (scope) {
    case "watchlist":
      return candidates.some((symbol) => upperWatchlist.has(symbol));
    case "portfolio":
      return candidates.some((symbol) => upperHoldings.has(symbol));
    case "watch-or-portfolio":
      return candidates.some(
        (symbol) => upperWatchlist.has(symbol) || upperHoldings.has(symbol),
      );
    default:
      return false;
  }
}

export interface IntelligenceMatchInput {
  rules: readonly AlertRule[];
  intelligence: IntelligenceOverviewResponse | null | undefined;
  watchlist: ReadonlySet<string>;
  holdings: ReadonlySet<string>;
}

/**
 * Match enabled `IntelligenceRule`s against the payload's alerts and market
 * feed. Records are deduplicated by alert id + session, and an alert that
 * matches several rules fires once (first matching rule wins, mirroring setup
 * alerts).
 */
export function matchIntelligenceRules(
  input: IntelligenceMatchInput,
): TriggeredAlert[] {
  const records = intelligenceAlertRecords(input.intelligence);
  if (records.length === 0) return [];
  const matched = new Map<string, TriggeredAlert>();
  for (const rule of input.rules) {
    if (rule.kind !== "intelligence" || !rule.enabled) continue;
    for (const record of records) {
      if (matched.has(record.key)) continue;
      if (rule.category !== "all" && record.category !== rule.category) continue;
      if (!selectedTypesMatch(rule.types ?? [], record)) continue;
      if (rule.tone && rule.tone !== "any" && record.tone !== rule.tone) continue;
      if (!recordInScope(record, rule.scope, input.watchlist, input.holdings)) {
        continue;
      }
      matched.set(record.key, intelligenceRecordToTriggered(record, rule.id));
    }
  }
  return [...matched.values()].sort(
    (a, b) =>
      b.session.localeCompare(a.session) ||
      a.symbol.localeCompare(b.symbol) ||
      a.title.localeCompare(b.title),
  );
}
