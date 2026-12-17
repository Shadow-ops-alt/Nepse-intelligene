import type { IntelligenceWatchlist } from "../alert-intelligence";

/**
 * Pure helpers for the auto-watchlists page. The lists come straight from
 * `GET /api/intelligence`; nothing here invents symbols or lists. Ordering
 * follows the endpoint response.
 */

export type WatchlistGroupKey =
  | "buy-sell"
  | "momentum"
  | "fundamental"
  | "corporate"
  | "risk"
  | "recovery"
  | "sector"
  | "other";

export interface WatchlistGroup {
  key: WatchlistGroupKey;
  label: string;
}

export const WATCHLIST_GROUPS: readonly WatchlistGroup[] = [
  { key: "buy-sell", label: "Best BUY / SELL" },
  { key: "momentum", label: "Breakout · accumulation · swing" },
  { key: "fundamental", label: "Fundamental" },
  { key: "corporate", label: "Dividend & bonus" },
  { key: "risk", label: "High risk" },
  { key: "recovery", label: "Recovery" },
  { key: "sector", label: "Sector-wise" },
  { key: "other", label: "Other" },
];

export const WATCHLIST_GROUP_LABEL: Record<WatchlistGroupKey, string> = {
  "buy-sell": "Best BUY / SELL",
  momentum: "Momentum & swing",
  fundamental: "Fundamental",
  corporate: "Dividend & bonus",
  risk: "High risk",
  recovery: "Recovery",
  sector: "Sector-wise",
  other: "Other",
};

export interface WatchlistView {
  id: string;
  title: string;
  description: string;
  symbols: string[];
  group: WatchlistGroupKey;
}

export interface FilteredWatchlist {
  list: WatchlistView;
  symbols: string[];
  matchedByList: boolean;
}

function prettyId(id: string): string {
  return id
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function watchlistGroupKey(id: string, title: string): WatchlistGroupKey {
  const idLower = id.toLowerCase();
  const slug = `${idLower} ${title.toLowerCase()}`;
  if (idLower.startsWith("sector-") || slug.includes("sector")) return "sector";
  if (slug.includes("high-risk") || slug.includes("high risk")) return "risk";
  if (slug.includes("recovery")) return "recovery";
  if (slug.includes("dividend") || slug.includes("bonus")) return "corporate";
  if (slug.includes("fundamental")) return "fundamental";
  if (
    slug.includes("breakout") ||
    slug.includes("accumulation") ||
    slug.includes("swing")
  ) {
    return "momentum";
  }
  if (slug.includes("buy") || slug.includes("sell")) return "buy-sell";
  if (slug.includes("risk")) return "risk";
  return "other";
}

/** Normalise the endpoint's watchlist array; malformed rows are skipped. */
export function normalizeWatchlists(raw: unknown): WatchlistView[] {
  if (!Array.isArray(raw)) return [];
  const out: WatchlistView[] = [];
  const seen = new Set<string>();
  raw.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const entry = item as Partial<IntelligenceWatchlist>;
    const rawId = typeof entry.id === "string" ? entry.id.trim() : "";
    const rawTitle = typeof entry.title === "string" ? entry.title.trim() : "";
    if (!rawId && !rawTitle) return;
    const id = rawId || `watchlist-${index}`;
    if (seen.has(id)) return;
    seen.add(id);
    const title = rawTitle || prettyId(id);
    const description =
      typeof entry.description === "string" ? entry.description.trim() : "";
    const symbols = Array.isArray(entry.symbols)
      ? [
          ...new Set(
            entry.symbols
              .filter(
                (symbol): symbol is string =>
                  typeof symbol === "string" && symbol.trim() !== "",
              )
              .map((symbol) => symbol.trim().toUpperCase()),
          ),
        ]
      : [];
    out.push({
      id,
      title,
      description,
      symbols,
      group: watchlistGroupKey(id, title),
    });
  });
  return out;
}

export function filterWatchlists(
  lists: readonly WatchlistView[],
  query: string,
  group: WatchlistGroupKey | "all",
): FilteredWatchlist[] {
  const q = query.trim().toUpperCase();
  const out: FilteredWatchlist[] = [];
  for (const list of lists) {
    if (group !== "all" && list.group !== group) continue;
    if (!q) {
      out.push({ list, symbols: list.symbols, matchedByList: true });
      continue;
    }
    const matchedByList =
      list.title.toUpperCase().includes(q) ||
      list.id.toUpperCase().includes(q) ||
      list.description.toUpperCase().includes(q) ||
      (WATCHLIST_GROUP_LABEL[list.group] ?? "").toUpperCase().includes(q);
    const symbols = matchedByList
      ? list.symbols
      : list.symbols.filter((symbol) => symbol.includes(q));
    if (matchedByList || symbols.length > 0) {
      out.push({ list, symbols, matchedByList });
    }
  }
  return out;
}

export function groupCounts(
  lists: readonly WatchlistView[],
): Partial<Record<WatchlistGroupKey, number>> {
  const counts: Partial<Record<WatchlistGroupKey, number>> = {};
  for (const list of lists) {
    counts[list.group] = (counts[list.group] ?? 0) + 1;
  }
  return counts;
}

export function uniqueSymbolCount(lists: readonly WatchlistView[]): number {
  const symbols = new Set<string>();
  for (const list of lists) {
    for (const symbol of list.symbols) symbols.add(symbol);
  }
  return symbols.size;
}
