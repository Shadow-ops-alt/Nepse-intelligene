/**
 * Local view of the AI Intelligence contract (docs/INTELLIGENCE_CONTRACT.md).
 * Kept inside src/intelligence/ so the shared src/types.ts is not edited by
 * this workstream. Everything here is derived from stored EOD data; missing
 * inputs stay null/Unknown and are listed in `unavailable`.
 */

export interface IntelligenceBasis {
  price: string;
  orderFlow: string;
  fundamentals: string;
  floorsheet: string;
  liveDepth: "unavailable";
}

export interface IntelligenceSignalItem {
  tone: "good" | "warn" | "bad" | "info";
  label: string;
  value: string;
  detail?: string;
}

export interface IntelligenceEarlyWarning {
  level: "info" | "warn" | "risk";
  title: string;
  detail: string;
  symbols: string[];
}

export interface IntelligenceSectorRotationItem {
  name: string;
  count: number;
  avgChange: number | null;
  strength: number;
  quadrant: "leading" | "improving" | "weakening" | "lagging" | "unknown";
}

export interface IntelligencePriceVolume {
  scenario: "up-up" | "up-down" | "down-up" | "down-down" | "flat";
  label: string;
  conclusion: string;
}

export interface IntelligenceStockSummary {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  score: number;
  status: "Strong" | "Watch" | "Risk" | "Avoid";
  verdict:
    | "BUY WATCH"
    | "ACCUMULATION WATCH"
    | "NEUTRAL"
    | "DISTRIBUTION WATCH"
    | "SELL WATCH"
    | "AVOID";
  side: "buy" | "sell" | "neutral";
  strategy: string | null;
  horizon: "3–10 day swing";
  entry: number | null;
  stop: number | null;
  targets: number[];
  riskReward: number | null;
  confidence: number | null;
  rsi: number | null;
  volumeRatio: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  accumulation: "Strong" | "Moderate" | "Weak";
  distribution: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null;
  riskScore: number | null;
  reasons: string[];
}

export interface IntelligenceWatchlist {
  id: string;
  title: string;
  description: string;
  symbols: string[];
}

export interface IntelligenceAlertItem {
  id: string;
  category:
    | "signal"
    | "trade"
    | "corporate"
    | "fundamental"
    | "risk"
    | "psychology"
    | "order-flow";
  type: string;
  symbol: string | null;
  title: string;
  detail: string;
  date: string | null;
  tone: "good" | "warn" | "bad" | "info";
}

export interface IntelligenceLearningStrategy {
  id: string;
  label: string;
  sample: number;
  winRate: number | null;
  avgReturn: number | null;
  note: string;
}

export interface IntelligenceOverviewResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: IntelligenceBasis;
  counts: {
    scanned: number;
    strong: number;
    watch: number;
    risk: number;
    avoid: number;
  };
  market: {
    index: {
      symbol: "NEPSE";
      value: number | null;
      changePercent: number | null;
    };
    breadth: {
      advancing: number;
      declining: number;
      unchanged: number;
      ratio: number | null;
    };
    buyPressure: number | null;
    sellPressure: number | null;
    orderImbalance: number | null;
    smartMoney: "Active" | "Mixed" | "Quiet" | "Unknown";
    psychology: {
      state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown";
      score: number | null;
      label: string;
    };
    earlyWarning: IntelligenceEarlyWarning[];
    sectorRotation: IntelligenceSectorRotationItem[];
    signals: IntelligenceSignalItem[];
    priceVolume: IntelligencePriceVolume | null;
  };
  topStocks: IntelligenceStockSummary[];
  watchlists: IntelligenceWatchlist[];
  alerts: IntelligenceAlertItem[];
  learning: {
    strategies: IntelligenceLearningStrategy[];
    notes: string[];
  };
  unavailable: Array<{ feature: string; reason: string }>;
}

export interface IntelligenceRiskCategory {
  key:
    | "fundamental"
    | "debt-financial"
    | "technical"
    | "smart-money"
    | "market"
    | "promoter-insider"
    | "news-regulatory"
    | "volatility-crash"
    | "liquidity-supply"
    | "valuation";
  label: string;
  level: "Low" | "Medium" | "High" | "Unknown";
  score: number | null;
  note: string;
}

export interface IntelligenceChecklistItem {
  key: string;
  label: string;
  result: "yes" | "no" | "unknown";
  note: string;
}

export interface IntelligenceStockDetail extends IntelligenceStockSummary {
  buyPressure: number | null;
  sellPressure: number | null;
  orderImbalance: number | null;
  volumeVsAverage: number | null;
  largeTrade: "High" | "Normal" | "Unknown";
  fundamental: {
    score: number | null;
    rating: "Strong" | "Average" | "Weak" | "Unknown";
    pe: number | null;
    pb: number | null;
    roe: number | null;
    roa: number | null;
    eps: number | null;
    latestPeriod: string | null;
    notes: string[];
  };
  risk: {
    score: number | null;
    level: "Low" | "Medium" | "High" | "Unknown";
    categories: IntelligenceRiskCategory[];
  };
  checklist: IntelligenceChecklistItem[];
  conclusion: string[];
  invalidation: string | null;
  valuation: {
    label: "Cheap" | "Fair" | "Expensive" | "Unknown";
    note: string;
  };
  priceVolume: IntelligencePriceVolume | null;
  sectorCompare: {
    sector: string;
    sectorAvgChange: number | null;
    stockChange: number | null;
    rankInSector: number | null;
    sectorCount: number;
    relStrength: number | null;
  };
  targetsBasis: string[];
  holdingPeriod: "3–10 days";
  alerts: IntelligenceAlertItem[];
  unavailable: Array<{ feature: string; reason: string }>;
}

export type IntelligenceTabId =
  | "overview"
  | "top"
  | "stock"
  | "watchlists"
  | "risk"
  | "learning"
  | "fundamental"
  | "decision"
  | "reversals"
  | "swing"
  | "news"
  | "assistant";
