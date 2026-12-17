/**
 * Local view of `GET /api/intelligence/news` (docs/AI_PRO_2_CONTRACT.md §5).
 * Kept inside `intelligence/news/` so shared files are not edited. Missing
 * fields are represented as null/unavailable by the API — never invented here.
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

/** All 12 client categories in their documented display order. */
export const NEWS_CATEGORY_ORDER: readonly NewsCategoryId[] = [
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

export const NEWS_CATEGORY_LABELS: Record<NewsCategoryId, string> = {
  "nepse-latest": "NEPSE Latest",
  "company-announcements": "Company Announcements",
  "dividend-news": "Dividend News",
  "agm-book-closure": "AGM & Book Closure",
  "right-share": "Right Share",
  "bonus-share": "Bonus Share",
  "ipo-fpo": "IPO / FPO",
  "merger-acquisition": "Merger & Acquisition",
  "nrb-notices": "NRB Notices",
  "sebon-notices": "SEBON Notices",
  "sector-news": "Sector News",
  "economic-calendar": "Economic Calendar",
};

export type NewsCoverage = "structured" | "keyword" | "partial" | "unavailable";

export interface NewsCategoryInfo {
  id: NewsCategoryId;
  label: string;
  available: boolean;
  coverage: NewsCoverage;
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
  basis: "structured" | "keyword";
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
