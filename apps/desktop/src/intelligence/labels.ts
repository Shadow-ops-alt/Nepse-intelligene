/** Plain-language labels and honesty notes shared across intelligence views. */

export const UNAVAILABLE_FALLBACK =
  "Not stored in the free EOD feed — left Unknown on purpose, never estimated.";

export const PRESSURE_FORMULA =
  "EOD proxy: the last stored candle's close location inside its high–low range, volume versus its 20-session average, and turnover/price direction. No live order book, depth, bid/ask or order cancellation is used.";

export const SMART_MONEY_HINT =
  "Counts detected smart-money evidence (order blocks, liquidity sweeps, structure breaks, fair-value gaps) plus unusual stored volume. High means several rules agree — derived, not live broker flow.";

export const ACCUMULATION_HINT =
  "Whether stored price and volume look like quiet buying: Strong = base plus rising participation, Moderate = some evidence, Weak = little detected.";

export const DISTRIBUTION_HINT =
  "Whether stored price and volume look like selling into strength: High = heavy evidence, Medium = some, Low/None = little detected.";

export const BREAKOUT_HINT =
  "How close price is to a confirmed breakout: High = volume breakout or pressing the 52-week high on rising volume, Medium = above trend and approaching resistance, Low = no setup.";

export const RSI_HINT =
  "RSI 14 on the last stored session. Above 70 is conventionally overbought, below 30 oversold.";

export const VOLUME_RATIO_HINT =
  "Latest stored volume divided by its 20-session average. 1.00× is average participation.";

export const LARGE_TRADE_HINT =
  "From stored floorsheet trade sizes for the latest session. Unknown means no floorsheet rows were stored for this symbol — it is not estimated.";

export const PSYCHOLOGY_HINT =
  "A descriptive state of stored price and volume behaviour, not a forecast of what comes next.";

export const SMART_MONEY_STATE_HINT =
  "Whether smart-money rules are firing across the scanned universe in the stored session.";

export const STATUS_HINT: Record<string, string> = {
  Strong: "Trade Quality Score at least 75.",
  Watch: "Trade Quality Score from 55 to 74.",
  Risk: "Distribution/SELL verdict or risk score at least 70.",
  Avoid: "Below the watch threshold or no valid setup.",
};

export const CHECKLIST_RESULTS = {
  yes: "Yes",
  no: "No",
  unknown: "Unknown",
} as const;

export const RISK_CATEGORY_ORDER = [
  "fundamental",
  "debt-financial",
  "technical",
  "smart-money",
  "market",
  "promoter-insider",
  "news-regulatory",
  "volatility-crash",
  "liquidity-supply",
  "valuation",
] as const;

export const RISK_CATEGORY_LABELS: Record<string, string> = {
  fundamental: "Fundamental",
  "debt-financial": "Debt & financial",
  technical: "Technical",
  "smart-money": "Smart money",
  market: "Market",
  "promoter-insider": "Promoter & insider",
  "news-regulatory": "News & regulatory",
  "volatility-crash": "Volatility & crash",
  "liquidity-supply": "Liquidity & supply",
  valuation: "Valuation",
};

export const RISK_CATEGORY_EXPLANATIONS: Record<string, string> = {
  fundamental:
    "Earnings quality, profitability and balance-sheet trend from the stored fundamentals snapshot.",
  "debt-financial":
    "Leverage, debt servicing and financial strength where stored. Missing inputs stay Unknown.",
  technical:
    "Trend, momentum and price structure of the stored daily candles.",
  "smart-money":
    "Accumulation, distribution and unusual-volume evidence from stored candles and floorsheet trades.",
  market:
    "Broad NEPSE trend, breadth and volatility backdrop around the stock.",
  "promoter-insider":
    "Promoter or insider holding changes. The free feed carries no holdings or insider filings, so this usually stays Unknown.",
  "news-regulatory":
    "Stored headlines and regulatory actions. Sentiment beyond stored headlines is not available.",
  "volatility-crash":
    "Recent volatility and crash-risk evidence from stored candles and gaps.",
  "liquidity-supply":
    "Turnover and trading activity plus share-supply events such as bonus, right or FPO issues.",
  valuation:
    "P/E and P/B against stored earnings and book value. Peer context is limited to what is stored.",
};

export function checklistResultLabel(result: "yes" | "no" | "unknown"): string {
  return CHECKLIST_RESULTS[result];
}
