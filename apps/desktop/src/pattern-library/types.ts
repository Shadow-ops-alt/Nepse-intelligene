import type {
  ChartGap,
  ChartPatternHit,
  PatternLibraryCategory,
  TradeLevelPlan,
} from "@stock/analytics";

export type PatternSide = "buy" | "sell";

export interface DetectedPatternRow {
  id: string;
  hit: ChartPatternHit;
  plan: TradeLevelPlan | null;
  side: PatternSide | null;
  entry: number | null;
  stop: number | null;
  target: number | null;
  targets: number[];
  targetBases: string[];
  riskReward: number | null;
  confidencePct: number;
  formedDate: string | null;
}

export interface DetectedGapRow {
  gap: ChartGap;
  date: string | null;
}

export interface PatternAnalysis {
  loaded: boolean;
  patterns: DetectedPatternRow[];
  gaps: DetectedGapRow[];
  candlesCount: number;
  latestDate: string | null;
  latestClose: number | null;
}

export type CatalogueCategoryFilter = "all" | PatternLibraryCategory;
export type CatalogueStatusFilter = "all" | "detected" | "not-detected";

export interface CatalogueFilters {
  query: string;
  category: CatalogueCategoryFilter;
  status: CatalogueStatusFilter;
}
