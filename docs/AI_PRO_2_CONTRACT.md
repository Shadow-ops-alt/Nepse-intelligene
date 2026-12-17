# AI PRO 2 contract — Fundamental Engine, Decision Board, Reversals, Swing, News, Assistant

Second-wave feature contract for the client images (Fundamental Master Engine,
Decision Board, Smart Money 12, Advanced Reversal 15, Supply/Demand RBR/DBR/DBD/RBD,
Swing 3–10 days, News & Market Intelligence, AI Analysis Assistant and the chart
strategy overlays).

Data is **stored free-source EOD only**: daily candles, Merolagani ratios,
ShareSansar latest-quarter statements (269/285 active equities; banks/hydro/
insurance have different raw schemas), shallow fundamentals history (1–3 periods
per symbol), 80 stored Merolagani headlines, 32k company-event rows, 1,253
corporate-action rows (cash dividend / right only, no dates), 212 IPO rows,
floorsheet and broker flows. There is **no live order book/depth/bid-ask, no
cash-flow statement, no management/governance data, no forward estimates, no
multi-year statement history, no NRB/SEBON official notices, no economic
calendar, no trained news sentiment**. Missing inputs must be `null`/`Unknown`/
`unavailable` with a reason — never fabricated. No "predicts/guaranteed/sure
shot" claims; labels say rule-based/derived/proxy. No real orders are placed;
any real order requires the user's manual action outside this app.

## New endpoints (all GET, inside the existing API server, cached by provider + data version)

### 1. `GET /api/intelligence/fundamentals`
Universe: active equities only (`instrumentType === "Equity"` and `status ===
"active"`); exclude funds, delisted and non-equity instruments. Optional
`?provider=` namespace like `/api/intelligence`.

```ts
type FundamentalRating =
  | "Excellent" | "Very Strong" | "Strong" | "Average" | "Weak" | "Very Weak" | "Unrated";
type ValuationLabel = "Undervalued" | "Fair" | "Overvalued" | "Unknown";
type CoverageStatus = "computed" | "partial" | "unavailable";

interface FundamentalScoreComponent {
  key: "profitability" | "growth" | "balance-sheet" | "valuation" | "dividend-bonus" | "financial-health";
  label: string;
  score: number | null; // 0-100
  weight: number;
  note: string;
}

interface FundamentalModuleInfo {
  id:
    | "statement-analyzer" | "profitability" | "growth" | "balance-sheet" | "cash-flow"
    | "dividend-bonus" | "valuation" | "sector-wise" | "management-governance" | "moat"
    | "red-flags" | "peer-comparison" | "ranking-scoring" | "growth-outlook" | "stock-finder";
  title: string;
  status: CoverageStatus;
  coverage: number; // 0-1 fraction of inputs present
  note: string; // one-line honest basis/limit
}

interface FundamentalCompany {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  marketCap: number | null;
  fundamentalScore: number | null; // 0-100; null when coverage is too low
  rating: FundamentalRating;
  coverage: number; // 0-1
  scores: {
    profitability: number | null;
    growth: number | null;
    balanceSheet: number | null;
    valuation: number | null;
    dividendBonus: number | null;
    financialHealth: number | null;
  };
  valuation: {
    label: ValuationLabel;
    pe: number | null;
    pb: number | null;
    roe: number | null;
    eps: number | null;
    sectorPe: number | null;
    sectorPb: number | null;
    fairValueLow: number | null; // indicative sector-multiple band only; null if not derivable
    fairValueHigh: number | null;
    note: string;
  };
  growth: {
    available: boolean; // true only when a comparable FY082-083 -> FY083-084 pair exists
    epsGrowthPct: number | null;
    netProfitGrowthPct: number | null;
    basis: string;
  };
  dividend: { percent: number | null; yieldPct: number | null };
  bonus: {
    percent: number | null;
    capacity: "High" | "Medium" | "Low" | "None" | "Unknown"; // derived capacity, not a forecast
    basis: string;
  };
  flags: Array<{ id: string; label: string; tone: "good" | "warn" | "bad" | "info" }>;
}

interface FundamentalOverviewResponse {
  providerId: string;
  generatedAt: string;
  basis: {
    ratios: string;
    statements: string;
    history: string;
    corporateActions: string;
    unavailable: Array<{ feature: string; reason: string }>;
  };
  ratingScale: Array<{ min: number; max: number; label: FundamentalRating }>;
  universe: {
    activeEquities: number;
    ratioCoverage: number;
    statementCoverage: number;
    fyPairCoverage: number;
    excluded: number;
  };
  modules: FundamentalModuleInfo[]; // the 15 client modules in order, with honest status
  companies: FundamentalCompany[]; // active equities, score desc then symbol
  finderLists: Array<{
    id:
      | "fundamentally-strong" | "high-growth" | "consistent-profit" | "high-eps" | "high-roe"
      | "undervalued" | "dividend-potential" | "bonus-capacity" | "low-debt"
      | "strong-cash-flow" | "strong-management" | "financially-distressed"
      | "overvalued" | "turnaround" | "sector-leaders";
    title: string;
    description: string;
    status: CoverageStatus;
    reason: string | null; // required when unavailable/partial
    symbols: string[];
    count: number;
  }>; // exactly the 15 client finder lists, in this order
  rankings: Array<{
    id:
      | "best-fundamental" | "best-growth" | "best-value" | "best-dividend"
      | "best-bonus-potential" | "best-cash-flow" | "best-financial-health"
      | "best-sector-leaders" | "turnaround" | "financial-warning";
    title: string;
    description: string;
    status: CoverageStatus;
    reason: string | null;
    symbols: string[];
    count: number;
  }>; // exactly the 10 client ranking systems, in this order
  sectors: Array<{
    name: string;
    count: number;
    medianPe: number | null;
    medianPb: number | null;
    medianRoe: number | null;
    medianEps: number | null;
  }>;
  unavailable: Array<{ feature: string; reason: string }>;
}
```

### 2. `GET /api/intelligence/fundamental?symbol=NABIL`
400 `{error:"symbol is required"}` when missing; 404 when unknown/not active equity.

```ts
interface FundamentalDetailResponse extends FundamentalCompany {
  modules: Array<FundamentalModuleInfo & {
    score: number | null;
    summary: string;
    inputs: string[];
    unavailableReason: string | null;
    metrics: Array<{ label: string; value: string | number; unit?: string; note?: string }>;
  }>; // all 15, in client order
  fairValue: {
    low: number | null;
    high: number | null;
    basis: string; // e.g. "Sector median P/E × EPS and median P/B × BVPS; indicative, not a target"
    note: string;
  } | null;
  peers: Array<{
    symbol: string; name: string; pe: number | null; pb: number | null;
    roe: number | null; eps: number | null; fundamentalScore: number | null;
  }>; // same sector, active equities, max 12, symbol asc; empty when no peers
  redFlags: Array<{ id: string; label: string; tone: "warn" | "bad"; detail: string }>;
  dividendHistory: Array<{ period: string; percent: number }>;
  bonusHistory: Array<{ period: string; percent: number }>;
  history: Array<{ period: string; asOf: string | null; quarter: number | null; eps: number | null; netProfit: number | null }>;
  statementMetrics: Array<{ key: string; label: string; value: number; unit: string; period: string }>;
  unavailable: Array<{ feature: string; reason: string }>;
}
```

### 3. `GET /api/intelligence/board`

```ts
type DecisionState =
  | "STRONG_BUY_SETUP" | "SWING_SUITABLE" | "WAIT" | "HIGH_RISK" | "AVOID" | "NO_SETUP";
type RiskLevel = "Low" | "Medium" | "High" | "Unknown";

interface BoardRow {
  symbol: string; name: string; sector: string;
  price: number | null; changePercent: number | null;
  score: number; // existing Trade Quality Score 0-100
  riskScore: number | null; riskLevel: RiskLevel; // <40 Low, 40-69 Medium, >=70 High, null Unknown
  state: DecisionState; stateLabel: string;
  verdict: string; // existing BUY WATCH / ACCUMULATION WATCH / NEUTRAL / DISTRIBUTION WATCH / SELL WATCH / AVOID
  side: "buy" | "sell" | "neutral";
  strategy: string | null;
  entry: number | null; stop: number | null; targets: number[]; riskReward: number | null;
  smartMoney: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  fundamentalScore: number | null;
  swingSuitable: boolean;
  reasons: string[]; // max 3 short rule reasons
}

interface DecisionBoardResponse {
  providerId: string;
  generatedAt: string;
  latestSession: string | null;
  basis: { price: string; orderFlow: string; fundamentals: string; note: string };
  scope: { activeEquities: number; scanned: number; rows: number };
  stateCounts: Record<DecisionState, number>; // sum === rows
  riskCounts: Record<RiskLevel, number>;
  noTradeCount: number; // HIGH_RISK + AVOID + NO_SETUP; documented
  states: Array<{ id: DecisionState; label: string; description: string; tone: "good" | "info" | "warn" | "bad" | "neutral" }>;
  menus: Array<{
    id:
      | "ai-best-stocks" | "best-swing-stocks" | "smart-money-stocks" | "low-risk-stocks"
      | "strong-fundamental-stocks" | "breakout-stocks" | "pullback-stocks"
      | "undervalued-stocks" | "high-momentum-stocks" | "avoid-high-risk-stocks"
      | "sector-leaders" | "all-nepse-scanner";
    title: string; description: string; note: string | null; symbols: string[]; count: number;
  }>; // exactly the 12 client menus, in this order
  predictions: Array<{
    id:
      | "next-session-watchlist" | "swing-3-10-candidates" | "strongest-10" | "weakest-10"
      | "reversal-candidates" | "breakout-candidates" | "bonus-potential-ranking";
    title: string; description: string; note: string | null; symbols: string[]; count: number;
  }>; // exactly the 7 client prediction/ranking lists, in order; rule-based ranking, not a forecast
  strategyPriority: Array<{
    id:
      | "trend-pullback" | "smc-liquidity-bos" | "wyckoff-spring" | "breakout-retest"
      | "multi-timeframe" | "fibonacci-price-action" | "macd-rsi-volume"
      | "rsi-divergence" | "bollinger-squeeze" | "donchian-adx";
    rank: number; name: string; priority: number; // proposed priorities 95,94,92,91,90,88,87,85,84,83
    evidence: { label: string; sample: number; winRate: number | null } | null;
    status: "measured" | "partial" | "priority-only";
    note: string;
  }>; // ordered by rank; include the disclaimer "proposed priority, not a proven win-rate ranking"
  rows: BoardRow[]; // all active equities with a scored summary; sorted state priority then score desc then symbol
  unavailable: Array<{ feature: string; reason: string }>;
}
```

State derivation (must be exported and documented in `notes`/README):
`riskLevel`: null riskScore -> Unknown; >=70 High; >=40 Medium; else Low.
1. `HIGH_RISK`: riskLevel === "High".
2. `AVOID`: verdict in SELL WATCH / DISTRIBUTION WATCH / AVOID or side === "sell".
3. `STRONG_BUY_SETUP`: verdict === "BUY WATCH", side === "buy", score >= 65.
4. `SWING_SUITABLE`: verdict in BUY WATCH / ACCUMULATION WATCH, side === "buy", score >= 45.
5. `WAIT`: side === "buy" (or verdict NEUTRAL with a detected/waiting setup) and not above.
6. `NO_SETUP`: everything else (no setup/neutral).
Counts must sum to `rows`; `riskCounts` is independent across all rows; `noTradeCount = HIGH_RISK + AVOID + NO_SETUP`.

### 4. `GET /api/intelligence/decision?symbol=NABIL`
400 missing symbol; 404 unknown/not active equity.

```ts
interface DecisionDetailResponse {
  symbol: string; name: string; sector: string; latestSession: string | null;
  state: DecisionState; stateLabel: string; stateReason: string;
  score: number; riskScore: number | null; riskLevel: RiskLevel;
  verdict: string; side: "buy" | "sell" | "neutral"; strategy: string | null;
  // Client's per-stock card chain: Stock Name → Strategy Matched → Entry Zone → Stop Loss → Target 1 → Target 2 → Risk/Reward → Score → Signal Status
  summaryChain: Array<{ key: string; label: string; value: string }>; // 9 items in that order
  // AI Analysis table (10 rows in order)
  analysisTable: Array<{
    key: "market-structure" | "trend-strength" | "smart-money" | "volume" | "momentum" | "liquidity" | "breakout" | "risk" | "swing-suitability" | "final-signal";
    label: string; value: string; tone: "good" | "warn" | "bad" | "info" | "neutral"; note: string;
  }>;
  // Smart Money Detection System — all 12 client items, in order
  smartMoney: Array<{
    id:
      | "unusual-volume" | "price-volume-divergence" | "accumulation-zone" | "selling-pressure"
      | "liquidity-sweep" | "volume-breakout" | "large-candle" | "ob-retest"
      | "fvg-formation" | "wyckoff-spring" | "sos-confirmation" | "relative-strength";
    label: string; status: "detected" | "watch" | "absent"; bias: "bullish" | "bearish" | "neutral";
    date: string | null; price: number | null; confidence: number | null; evidence: string; note: string;
  }>;
  smartMoneySummary: { detected: number; watch: number };
  // Supply / Demand base patterns RBR/DBR/DBD/RBD (0..N detected)
  supplyDemandBases: Array<{
    id: "rbr" | "dbr" | "dbd" | "rbd"; label: string; bias: "bullish" | "bearish";
    low: number; high: number; baseStart: number; baseEnd: number; impulseIndex: number;
    date: string | null; confidence: number; note: string;
  }>;
  // Advanced Reversal Signal Engine — all 15 client items, in order
  reversals: Array<{
    id:
      | "bullish-reversal-early-warning" | "bearish-reversal-early-warning"
      | "failed-breakdown-reversal" | "failed-breakout-reversal" | "selling-exhaustion"
      | "buying-exhaustion" | "climax-reversal" | "rsi-volume-reversal"
      | "macd-price-reversal" | "trendline-reversal" | "liquidity-sweep-reversal"
      | "support-rejection-reversal" | "divergence-confirmation"
      | "market-structure-reversal" | "failed-auction-reversal";
    label: string; bias: "bullish" | "bearish" | "neutral";
    status: "confirmed" | "watch" | "none"; date: string | null; price: number | null;
    confidence: number | null; triggers: string[]; note: string;
  }>;
  reversalSummary: { confirmed: number; watch: number };
  // Swing Trading Module (3-10 days)
  swing: {
    plan: {
      entry: number | null; entryZoneLow: number | null; entryZoneHigh: number | null;
      stop: number | null; targets: number[]; riskReward: number | null; confidence: number | null;
      basis: string;
    };
    entryModes: Array<{ id: "early" | "confirmation" | "pullback" | "breakout" | "retest"; label: string; description: string; active: boolean }>;
    horizons: Array<{
      sessions: 3 | 5 | 7 | 10; label: string; expiryDate: string | null;
      sessionsRemaining: number | null; status: "eligible" | "waiting" | "expired" | "unavailable";
      entryMode: "early" | "confirmation" | "pullback" | "breakout" | "retest" | "none";
      note: string;
    }>;
    journalLink: string; // relative app hash e.g. "#/journal?symbol=NABIL"
    note: string; // manual journal only; no automatic order
  };
  // Chart strategy confluences (client images)
  chartStrategies: Array<{
    id: "triple-bottom-fvg" | "fvg-institutional-pullback" | "ob-demand-rbr" | "cup-handle";
    label: string; side: "buy" | "sell"; status: "detected" | "watch" | "none";
    entry: number | null; stop: number | null; targets: number[]; riskReward: number | null;
    confidence: number | null; basis: string; note: string;
  }>;
  unavailable: Array<{ feature: string; reason: string }>;
}
```

### 5. `GET /api/intelligence/news`
Query: `category` (comma-separated category ids), `symbol`, `sector`, `from`
(YYYY-MM-DD), `to`, `q`, `limit` (default 50, max 200), `offset` (default 0).

```ts
type NewsCategoryId =
  | "nepse-latest" | "company-announcements" | "dividend-news" | "agm-book-closure"
  | "right-share" | "bonus-share" | "ipo-fpo" | "merger-acquisition"
  | "nrb-notices" | "sebon-notices" | "sector-news" | "economic-calendar";

interface NewsCategoryInfo {
  id: NewsCategoryId; label: string;
  available: boolean;
  coverage: "structured" | "keyword" | "partial" | "unavailable";
  count: number; // before category filters? total matching the other filters; document
  basis: string; sources: string[];
  dateRange: { from: string | null; to: string | null } | null;
  unavailableReason: string | null;
}

interface NewsIntelligenceItem {
  id: string; category: NewsCategoryId; categoryLabel: string;
  title: string; date: string | null; dateBasis: string;
  symbols: string[]; sector: string | null;
  source: string; url: string | null; detail: string | null;
  basis: "structured" | "keyword";
  caveat: string | null;
}

interface NewsIntelligenceResponse {
  providerId: string; generatedAt: string;
  basis: { news: string; events: string; corporateActions: string; ipos: string; note: string };
  categories: NewsCategoryInfo[]; // all 12 in client order
  items: NewsIntelligenceItem[]; // filtered, sorted date desc then id
  total: number; limit: number; offset: number;
  unavailable: Array<{ feature: string; reason: string }>;
}
```

Category honesty rules:
- `company-announcements`: structured company-event `announcement` + `companyNews`
  (large; query/paginate from the CSV reader, don't cap at 5000 silently — expose
  a limit/offset, note if sample-limited).
- `dividend-news`: structured `dividend` company events + `cashDividend`
  corporate actions (state no dates if absent); `agm-book-closure`: structured
  `agm` events + book-closure text parsed from detail as `derived` date.
- `right-share`: structured `rightShare` events + right corporate actions.
- `bonus-share`: bonusPercent ratio/watch evidence or keyword "Bonus" in
  dividend/AGM titles, always `basis:"keyword"` + caveat (no canonical bonus rows).
- `ipo-fpo`: structured IPO/FPO rows; dates as stored only; note stale pipeline.
- `merger-acquisition`, `nrb-notices`, `sebon-notices`: keyword matches with
  `coverage:"keyword"`, explicit caveat "headline/announcement keyword matches
  only — not official notices/data".
- `nepse-latest`: stored Merolagani headlines; note general market news and no
  symbol tags; `symbols: []` unless a real stored tag (don't pretend).
- `sector-news`: derived from company-events joined to companies by symbol, or
  structured sector names in title; label derived.
- `economic-calendar`: `available:false`, `coverage:"unavailable"`, reason "No
  economic calendar is stored in the free feed"; still return the category row.
- Invalid dates (`0001-11-30`) and undated rows: date null + dateBasis reason.
- Keyword matching must be deterministic and documented; never attach a symbol
  unless the stored tag or exact symbol/company-name match exists.

## New pure analytics modules (owner: backend detection agent)

- `packages/analytics/src/fundamentalsEngine.ts` — all fundamental math/scores/
  finder/ranking/valuation/red-flag/bonus-capacity helpers. Export from index.ts.
- `packages/analytics/src/smartMoneyDetection.ts` — `SmartMoneyDetectionId` 12
  items + detector over candles with optional SmcAnalysis/WyckoffAnalysis/VSA/
  benchmark. Every item can be `detected|watch|absent`, with basis/evidence.
- `packages/analytics/src/basePatterns.ts` — `detectBasePatterns` RBR/DBR/DBD/RBD
  (base = tight range; prior leg = rally/drop; post-base impulse confirmed by
  body/ATR; return zone low/high/baseStart/baseEnd/impulseIndex/fresh).
- `packages/analytics/src/reversalSignals.ts` — all 15 client reversal ids;
  conservative rules over RSI/MACD/volume/structure/liquidity sweeps/support/
  divergence/trendlines/failed auctions; `confirmed|watch|none`.
- `packages/analytics/src/strategyConfluence.ts` — detect the 4 client chart
  strategies (`triple-bottom-fvg`, `fvg-institutional-pullback`,
  `ob-demand-rbr`, `cup-handle` bullish + bearish analogs where meaningful) as
  `StrategyConfluence` with entry/stop/targets/evidence/basis, reusing existing
  chartPatterns/smc/basePatterns; target next liquidity or measured move only.
- `packages/analytics/src/decisionBoard.ts` — 6-state mapping, strategy
  priority list (exact proposed priorities with disclaimer and real learning
  evidence if available), 12 menus, 7 predictions, analysis table, swing
  horizons/entry modes/expiry from stored sessions, summary chain.
- `packages/analytics/src/newsClassifier.ts` — deterministic keyword/structure
  helpers for news, with basis/caveat (used by API news builder).
Export new modules from `packages/analytics/src/index.ts`. Existing analytics
behaviour must stay green; add focused tests for each new module.

## Chart overlay integration

- Strategy confluences feed the existing chart trade overlay as an optional
  "Strategy setups" layer/toggle (default on for company charts when detected,
  never break the existing 0.9.4 `Setup levels`/`1/N` cycle, styles,
  fullscreen, or saved zoom).
- Draw strategy label (e.g. "Triple Bottom + FVG", "FVG Pullback", "OB + Demand
  (RBR)", "Cup & Handle"), entry, stop, TP1/TP2/TP3, risk/reward zones and
  evidence (FVG/OB/liquidity/BOS) using the existing pill collision leaders.
- Supply/demand base zones can be labelled RBR/DBR/DBD/RBD when the `sd`
  analysis overlay is on (or as evidence for strategy plans); no clutter on
  390px.
- Honest wording: geometric rules from stored EOD candles; not predictions.

## Frontend panel contract (parallel agents own new subfolders only)

Shared prop shape (define locally in each panel or import from shared):
```ts
interface IntelligencePanelProps {
  initialSymbol?: string | null;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onNavigate?: (path: string) => void;
}
```
- Fundamental panel: `apps/desktop/src/intelligence/fundamental/FundamentalEnginePanel.tsx`,
  subfiles + `fundamental.css` (imported by panel). Tabs/sections: Overview
  (rating scale, universe coverage, 15 module cards, sectors), Companies
  (search, score, rating, valuation, bonus capacity, flags), Finder lists (15),
  Rankings (10), Company detail (15 modules, fair value band, peers, red flags,
  history, statement metrics, unavailable). Calls `/api/intelligence/fundamentals`
  and `/api/intelligence/fundamental?symbol=`. Never blocks the hub if 404.
- Decision/Reversal/Swing panels: `apps/desktop/src/intelligence/decision/`,
  files `DecisionBoardPanel.tsx`, `ReversalsPanel.tsx`, `SwingPanel.tsx`, local
  types/hooks/parts + CSS. Calls `/api/intelligence/board` and
  `/api/intelligence/decision?symbol=`. Decision Board: state count cards,
  risk counts, no-trade count, client-state chips, 12 menus, 7 prediction
  lists, strategy priority table with disclaimer + evidence, rows table/cards
  with click -> onSelectStock (and chart action). Reversals: selected-symbol
  smart-money 12 grid, reversal 15 list, RBR/DBR/DBD/RBD cards, supply-demand
  states. Swing: selected symbol plan, entry modes, 3/5/7/10 horizons with
  expiry/remaining, journal/trade-plan links via onNavigate, no auto order.
- News & Assistant panels: `apps/desktop/src/intelligence/news/NewsPanel.tsx`
  (+ CSS) calls `/api/intelligence/news` with category chips, search, date/
  symbol filters, coverage/unavailable notices, structured vs keyword badges,
  source/url links. `apps/desktop/src/intelligence/assistant/AssistantPanel.tsx`
  (+ CSS): question chips (today's strongest, near support, breakout
  candidates, accumulation, best fundamentals, high risk, swing 3–10 days,
  entry/SL/targets) answered deterministically from `/api/intelligence`,
  `/api/intelligence/fundamentals`, `/api/intelligence/board` and
  `/api/intelligence/decision?symbol=`; company search + one-screen report
  (market status, financial condition, smart money, large trades/broker flow
  where stored, buy/sell zone, stop, targets, risk, chart link). Label
  "rule-based, deterministic; not a chatbot, prediction or advice".

Panel agents work in isolated git worktrees, commit, and report their commit
hash. They do not edit `IntelligencePage.tsx`, `routes.ts`, `types.ts`,
`intelligence.css`, `App.tsx`, `searchIndex.ts`, `DashboardPage.tsx`,
backend files, or release versions — the integrator wires them after merge.
