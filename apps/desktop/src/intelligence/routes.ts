import type { IntelligenceTabId } from "./types";

export const INTELLIGENCE_TABS: Array<{ id: IntelligenceTabId; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "top", label: "Top Stocks" },
  { id: "stock", label: "Stock Detail" },
  { id: "watchlists", label: "Watchlists" },
  { id: "risk", label: "Risk" },
  { id: "learning", label: "Learning" },
  { id: "fundamental", label: "Fundamental" },
  { id: "decision", label: "Decision Board" },
  { id: "reversals", label: "Reversals" },
  { id: "swing", label: "Swing" },
  { id: "news", label: "News" },
  { id: "assistant", label: "Assistant" },
];

/** Tabs whose route may carry a company symbol (`?symbol=`) . */
const SYMBOL_TABS = new Set<IntelligenceTabId>([
  "stock",
  "risk",
  "fundamental",
  "decision",
  "reversals",
  "swing",
  "assistant",
]);

const TAB_IDS = new Set<string>(INTELLIGENCE_TABS.map((item) => item.id));

const TAB_ALIASES: Record<string, IntelligenceTabId> = {
  overview: "overview",
  top: "top",
  "top-stocks": "top",
  "topstocks": "top",
  stocks: "top",
  stock: "stock",
  detail: "stock",
  "stock-detail": "stock",
  watchlists: "watchlists",
  watchlist: "watchlists",
  risk: "risk",
  risks: "risk",
  learning: "learning",
  learn: "learning",
  fundamental: "fundamental",
  fundamentals: "fundamental",
  "fundamental-engine": "fundamental",
  "fundamental-master-engine": "fundamental",
  decision: "decision",
  board: "decision",
  "decision-board": "decision",
  scanner: "decision",
  reversals: "reversals",
  reversal: "reversals",
  "reversal-signals": "reversals",
  "smart-money": "reversals",
  swing: "swing",
  "swing-trading": "swing",
  news: "news",
  "news-intelligence": "news",
  "market-intelligence": "news",
  assistant: "assistant",
  "ai-assistant": "assistant",
  "ai-analysis-assistant": "assistant",
};

export function isIntelligenceTabId(value: string): value is IntelligenceTabId {
  return TAB_IDS.has(value);
}

function looksLikeSymbol(value: string): boolean {
  // Company tickers are short alphanumeric strings (e.g. NABIL, NTC, SCB).
  return /^[A-Za-z0-9][A-Za-z0-9&.-]{0,24}$/.test(value);
}

/**
 * Accepts `#/intelligence`, `#/intelligence/<tab>`, `#/intelligence/stock/NABIL`,
 * `#/intelligence/risk?symbol=NABIL` and the shorthand `#/intelligence/NABIL`.
 * The route string is the hash without the leading `#`.
 */
export function parseIntelligenceRoute(route: string): {
  tab: IntelligenceTabId;
  symbol: string | null;
} {
  const [pathPart = "", queryPart = ""] = route.split("?");
  const params = new URLSearchParams(queryPart);
  const raw = pathPart.split("/").filter(Boolean);
  const segments = (raw[0] === "intelligence" ? raw.slice(1) : raw).map(
    (segment) => {
      try {
        return decodeURIComponent(segment);
      } catch {
        return segment;
      }
    },
  );
  const first = segments[0] ?? "";
  const firstLower = first.toLowerCase();
  const aliased = TAB_ALIASES[firstLower];

  let tab: IntelligenceTabId = aliased ?? "overview";
  let symbol = params.get("symbol")?.trim().toUpperCase() || null;

  if (!aliased && first && looksLikeSymbol(first)) {
    tab = "stock";
    symbol = symbol ?? first.toUpperCase();
  }

  const second = segments[1];
  if (SYMBOL_TABS.has(tab) && second) {
    const candidate = second.trim().toUpperCase();
    if (candidate) symbol = candidate;
  }

  return { tab, symbol };
}

/** Hash path used for replaceState so a reload keeps the current tab/symbol. */
export function intelligenceHash(
  tab: IntelligenceTabId,
  symbol?: string | null,
): string {
  if (tab === "overview") return "#/intelligence";
  const clean = symbol?.trim().toUpperCase() ?? "";
  if (tab === "stock" && clean) {
    return `#/intelligence/stock/${encodeURIComponent(clean)}`;
  }
  if (SYMBOL_TABS.has(tab) && clean) {
    return `#/intelligence/${tab}?symbol=${encodeURIComponent(clean)}`;
  }
  return `#/intelligence/${tab}`;
}
