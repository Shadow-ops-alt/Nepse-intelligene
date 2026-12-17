# AI Intelligence contract (0.9.6)

The client's screenshots ask for "AI" order flow, ranking, alerts, risk,
fundamentals, watchlists and pattern recognition. The free NEPSE feed has
**stored end-of-day candles, floorsheet trades, broker flows, fundamentals and
corporate actions — no live order book, no depth, no bid/ask, no order
cancellation and no real-time institutional order feed.** Everything below is
therefore derived from stored data. Missing inputs stay `null`/`Unknown` and
are listed in `unavailable`; never fabricate them.

Product wording: "AI Intelligence (rule-based)" — deterministic rules and
scores from stored data; the only trained model is the existing walk-forward
logistic `aiOutlook`, and it is optional. Say "derived", "proxy" and "not
advice" wherever a user could mistake it for a live feed or a prediction.

## Endpoints

### `GET /api/intelligence`
Returns `IntelligenceOverviewResponse`. Cache it by provider/data version like
`/api/stocks-pro`.

```ts
export interface IntelligenceBasis {
  price: string;       // "stored EOD candles"
  orderFlow: string;   // "EOD pressure proxy; no live order book/depth"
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
  strength: number; // 0-100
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
  score: number;                 // 0-100 Trade Quality Score
  status: "Strong" | "Watch" | "Risk" | "Avoid";
  verdict:
    | "BUY WATCH"
    | "ACCUMULATION WATCH"
    | "NEUTRAL"
    | "DISTRIBUTION WATCH"
    | "SELL WATCH"
    | "AVOID";
  side: "buy" | "sell" | "neutral";
  strategy: string | null;       // detected setup label/system
  horizon: "3–10 day swing";
  entry: number | null;
  stop: number | null;
  targets: number[];             // up to 3
  riskReward: number | null;
  confidence: number | null;     // 0-100
  rsi: number | null;
  volumeRatio: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  accumulation: "Strong" | "Moderate" | "Weak";
  distribution: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null; // 0-100
  riskScore: number | null;        // 0-100, higher = riskier
  reasons: string[];
}

export interface IntelligenceWatchlist {
  id: string;      // e.g. "best-buy", "best-sell", "breakout", "accumulation",
                   // "swing", "fundamental", "dividend", "bonus", "high-risk",
                   // "recovery", "sector-<sector>"
  title: string;
  description: string;
  symbols: string[];
}

export interface IntelligenceAlertItem {
  id: string;
  category: "signal" | "trade" | "corporate" | "fundamental" | "risk" | "psychology" | "order-flow";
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
  winRate: number | null;   // percent
  avgReturn: number | null; // percent
  note: string;
}

export interface IntelligenceOverviewResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: IntelligenceBasis;
  counts: { scanned: number; strong: number; watch: number; risk: number; avoid: number };
  market: {
    index: { symbol: "NEPSE"; value: number | null; changePercent: number | null };
    breadth: { advancing: number; declining: number; unchanged: number; ratio: number | null };
    buyPressure: number | null;    // 0-100 EOD proxy
    sellPressure: number | null;   // 0-100 EOD proxy
    orderImbalance: number | null; // -100..100 = buy - sell proxy
    smartMoney: "Active" | "Mixed" | "Quiet" | "Unknown";
    psychology: {
      state: "Fear" | "Greed" | "Neutral" | "Panic" | "Euphoria" | "Unknown";
      score: number | null; // 0-100
      label: string;
    };
    earlyWarning: IntelligenceEarlyWarning[];
    sectorRotation: IntelligenceSectorRotationItem[];
    signals: IntelligenceSignalItem[];
    priceVolume: IntelligencePriceVolume | null;
  };
  topStocks: IntelligenceStockSummary[]; // up to 25, score desc
  watchlists: IntelligenceWatchlist[];
  alerts: IntelligenceAlertItem[];       // current actionable conditions, max ~60
  learning: {
    strategies: IntelligenceLearningStrategy[];
    notes: string[];
  };
  unavailable: Array<{ feature: string; reason: string }>;
}
```

### `GET /api/intelligence/stock?symbol=NABIL`
Returns `IntelligenceStockDetail`. `404` when the symbol is not in the stored
universe.

```ts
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
  score: number | null; // 0-100, higher = riskier
  note: string;
}

export interface IntelligenceChecklistItem {
  key: string;
  label: string;
  result: "yes" | "no" | "unknown";
  note: string;
}

export interface IntelligenceStockDetail extends IntelligenceStockSummary {
  buyPressure: number | null;    // 0-100
  sellPressure: number | null;   // 0-100
  orderImbalance: number | null; // -100..100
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
    score: number | null; // 0-100
    level: "Low" | "Medium" | "High" | "Unknown";
    categories: IntelligenceRiskCategory[]; // all 10, unknown where no data
  };
  checklist: IntelligenceChecklistItem[]; // the client's 12 checks
  conclusion: string[]; // rule-based bullets, each true for this stock
  invalidation: string | null;
  valuation: { label: "Cheap" | "Fair" | "Expensive" | "Unknown"; note: string };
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
```

## Required honesty rules

1. `buyPressure` / `sellPressure` / `orderImbalance` are **EOD proxies** from
   the last candle's close location in its high-low range, volume vs its
   20-session average, and turnover/price direction. State the formula in a
   note; never call it live order flow.
2. `largeTrade` comes from the stored floorsheet for the latest session
   (large trade threshold derived from the symbol's turnover, e.g. top decile
   of trade amounts or a stated fixed threshold). If no floorsheet rows exist
   for the symbol, return `"Unknown"`.
3. Do **not** invent: live order book, top 5 bid/ask, bid-ask spread, order
   cancellation, order walls, bid/ask withdrawal, real-time broker buy/sell
   orders, promoter/insider holdings, institutional holdings, news sentiment
   beyond stored headlines, delivery %. Add these to `unavailable`.
4. Risk categories with no stored input must be `"Unknown"` and `score: null`.
   Never turn missing data into "Low risk".
5. `score` (Trade Quality Score) is a transparent weighted sum of available
   evidence: setup confidence/R:R, trend alignment, smart-money pills, volume
   confirmation, fundamental score (if available) and risk penalty. Return the
   component breakdown in `reasons`; clamp to 0-100. No random numbers.
6. `status`: Strong >= 75; Watch >= 55; Risk when verdict is Distribution/SELL
   or risk >= 70; otherwise Avoid/Neutral. Status and verdict must agree with
   `side`, `setup`, and `reasons`.
7. `benchmark`/`brokerage` claims, "AI prediction", "guaranteed", "sure shot"
   are banned. Use "derived", "rule-based", "proxy", "not advice".
8. `learning` must only report strategy performance where a real stored sample
   exists (e.g. setup expectancy/history or backtests). If sample < 8, say
   "insufficient sample" and keep winRate/avgReturn null. Never fabricate a
   win rate.
9. `alerts` are conditions true now from stored data: current setups,
   T1/T2/stop levels reached after setup trigger (use execute/result geometry),
   corporate actions in the stored ledger/news (upcoming ex-dates, bonus,
   dividend, right, AGM, book closure), fundamental changes between the last
   two stored snapshots, risk flags, and market psychology. Include the date
   or session; no fake notification timestamps.
10. All prices/percentages in NPR, rounded to 2 decimals. Empty arrays instead
    of placeholders like "N/A" rows.

## Checklist (the client's 12 buy-filter items)

Keys and labels:
1. `market-trend` — Market trend favourable
2. `stock-trend` — Stock trend bullish
3. `near-support` — Entry near support
4. `volume-confirm` — Volume confirmation
5. `breakout-pullback` — Breakout or pullback confirmed
6. `smart-money` — Smart-money signal
7. `no-fundamental-problem` — No serious fundamental problem
8. `risk-reward` — Risk/reward at least 1:2
9. `stop-reasonable` — Stop loss reasonable
10. `no-negative-news` — No major negative news
11. `liquidity` — Sufficient trading liquidity
12. `entry-valid` — Entry still valid

Use `"unknown"` when the input is not stored (e.g. news classification).

## Price & volume relationship

Compare 5-session price change with 5-session volume vs the prior 5-session
average (or 20-session average):
- up + up: "Uptrend supported by volume — look for buying opportunities."
- up + down: "Uptrend not supported by volume — consider exiting longs."
- down + up: "Downtrend supported by volume — look for selling opportunities."
- down + down: "Downtrend not supported by volume — consider exiting shorts."
- flat otherwise.
