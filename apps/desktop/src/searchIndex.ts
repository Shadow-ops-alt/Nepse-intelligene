/**
 * Searchable feature index. The client's complaint was "I can't find things",
 * so the command palette and the Explore page search titles, descriptions,
 * keywords and common synonyms — not just page labels.
 */

/** Pages the Android shell hides and redirects to Market. */
export const MOBILE_HIDDEN_PATHS = new Set([
  "/backtest",
  "/signal-desk",
  "/setup-scanner",
  "/chart-patterns",
]);

export function isHiddenOnMobile(path: string): boolean {
  return MOBILE_HIDDEN_PATHS.has(path.split(/[?#]/)[0] ?? path);
}

export interface FeatureEntry {
  id: string;
  title: string;
  description: string;
  path: string;
  group: string;
  keywords: string[];
}

function f(
  id: string,
  title: string,
  description: string,
  path: string,
  group: string,
  keywords: string[],
): FeatureEntry {
  return { id, title, description, path, group, keywords };
}

export const FEATURES: FeatureEntry[] = [
  // Pages
  f("market", "Market overview", "Breadth, sectors, movers and the NEPSE index.", "/market", "Research", ["market", "breadth", "sectors", "movers", "index"]),
  f("intelligence", "AI Intelligence", "Rule-based NEPSE AI PRO read: EOD pressure proxy, top stocks, stock detail, watchlists, risk and learning.", "/intelligence", "Research", ["ai", "intelligence", "nepse ai pro", "rule based", "buy pressure", "sell pressure", "order imbalance", "smart money", "market psychology", "price volume", "early warning", "sector rotation", "top stocks", "verdict", "watchlists", "risk score", "risk categories", "buy checklist", "learning", "win rate", "trade plan", "accumulation", "distribution", "fundamental engine", "decision board", "reversals", "smart money", "swing trading", "news intelligence", "assistant", "rbr", "dbr", "dbd", "rbd", "tp1 tp2 tp3", "valuation", "bonus potential"]),
  f("fundamental-engine", "Fundamental Engine", "15-module fundamental analysis: rating scale, profitability, growth, balance sheet, valuation band, red flags, peers, bonus capacity, 15 finder lists and 10 rankings from stored data; cash flow/management/governance unavailable.", "/intelligence/fundamental", "Research", ["fundamental", "fundamental engine", "eps", "pe", "pb", "roe", "roa", "valuation", "fair value", "red flag", "peer", "bonus capacity", "dividend", "growth", "turnaround", "sector leaders", "finder"]),
  f("decision-board", "Decision Board", "6 rule-based states, counts, 12 client scanner menus, 7 ranking lists, 10 strategy priorities and searchable rows with entry, stop and targets; proposed priority is not a win-rate ranking.", "/intelligence/decision", "Signals & setups", ["decision board", "scanner", "strong buy setup", "swing suitable", "wait", "high risk", "avoid", "no setup", "menus", "ai best stocks", "best swing stocks", "smart money stocks", "low risk", "undervalued", "pullback", "high momentum", "sector leaders"]),
  f("reversals-smart-money", "Reversals & Smart Money", "12 smart-money detections (unusual volume, price/volume divergence, accumulation, selling pressure, liquidity sweep, volume breakout, large candle, OB retest, FVG, Wyckoff spring, SOS, relative strength), 15 advanced reversal signals and RBR/DBR/DBD/RBD supply-demand bases.", "/intelligence/reversals", "Signals & setups", ["reversal", "smart money", "unusual volume", "divergence", "accumulation", "selling pressure", "liquidity sweep", "volume breakout", "wyckoff spring", "sos", "rbr", "dbr", "dbd", "rbd", "failed breakout", "climax reversal", "exhaustion"]),
  f("swing-module", "Swing Trading Module", "3-10 day swing setups with entry modes (early, confirmation, pullback, breakout, retest), stop, TP1/2/3, risk/reward, setup expiry and journal link; manual journal only, no auto order.", "/intelligence/swing", "Signals & setups", ["swing", "swing trading", "3 day", "5 day", "7 day", "10 day", "entry mode", "pullback entry", "breakout entry", "retest entry", "expiry", "trade journal", "target 1", "target 2", "target 3"]),
  f("news-intelligence", "News & Market Intelligence", "Stored NEPSE headlines, company announcements, dividends, AGM/book closure, right, bonus, IPO/FPO, M&A, NRB/SEBON keyword mentions and sector news with honest coverage; economic calendar unavailable.", "/intelligence/news", "News & events", ["news", "announcement", "dividend", "agm", "book closure", "right share", "bonus share", "ipo", "fpo", "merger", "acquisition", "nrb", "sebon", "sector news", "economic calendar"]),
  f("ai-assistant", "AI Analysis Assistant", "Deterministic rule-based question chips (strongest, near support, breakout, accumulation, fundamentals, risk, swing, entry/SL/targets) and a one-screen company report; not a chatbot, prediction or advice.", "/intelligence/assistant", "Research", ["assistant", "ai analysis", "strongest stocks", "near support", "breakout candidates", "accumulation", "best fundamental", "high risk", "swing candidates", "entry", "stop loss", "targets", "company report"]),
  f("order-flow", "Order flow & corporate scanner", "EOD buy/sell pressure proxy, order imbalance, floorsheet large trades, broker activity, corporate actions, IPO and NAV scanners.", "/order-flow", "Research", ["order flow", "orderflow", "pressure", "buy pressure", "sell pressure", "order imbalance", "depth", "bid ask", "floorsheet", "large trade", "broker", "corporate actions", "bonus", "dividend", "right share", "agm", "book closure", "ipo", "mutual fund", "nav"]),
  f("auto-watchlists", "Auto watchlists", "Rule-generated watchlists: best BUY, best SELL, breakout, accumulation, swing 3-10 days, fundamental, dividend, bonus, high risk, recovery and sector lists.", "/auto-watchlists", "Research", ["auto watchlist", "watchlist generator", "best buy", "best sell", "breakout", "accumulation", "swing", "fundamental", "dividend", "bonus", "high risk", "recovery", "sector-wise"]),
  f("live", "Live market", "Unofficial live LTP and market depth during the session.", "/live", "Research", ["live", "ltp", "price", "market open", "depth"]),
  f("signal-desk", "Signal Desk", "One ranked confluence row per symbol with entry, stop and target.", "/signal-desk", "Signals & setups", ["signal", "scanner", "rank", "confluence", "setup", "entry", "stop", "target"]),
  f("setup-scanner", "Setup Scanner", "Every setup from every system with entry, stop, two targets and risk per share.", "/setup-scanner", "Signals & setups", ["setup", "scanner", "signal", "entry", "stop", "target", "risk", "reward", "chart pattern", "chart draw scanner"]),
  f("alerts", "Signals & alerts", "Alert inbox, smart brief, signal feed and rule editor.", "/alerts", "Signals & setups", ["alert", "notification", "inbox", "rules", "smart brief", "rsi", "macd", "setup"]),
  f("screener", "Quant screener", "Technical, volume, volatility and risk screens.", "/screener", "Research", ["screen", "filter", "scanner", "volatility 2", "volatility 3", "breakout", "trend"]),
  f("fundamentals", "Fundamental desk", "EPS, P/E, P/B, ROE, ROA, NPL, dividends and sector medians.", "/fundamentals", "Research", ["fundamental", "eps", "pe", "pb", "roe", "roa", "npl", "dividend", "value"]),
  f("sectors", "Sectors", "Sector members, volume and trending names.", "/sectors", "Research", ["sector", "banking", "hydropower", "insurance", "manufacturing"]),
  f("pattern-library", "Pattern library", "45 detected chart patterns plus gaps: rectangles, channels, flags, wedges, triangles, V/diamond/broadening, measured moves, island reversal and more, with entry/stop/target and the full client catalogue.", "/pattern-library", "Signals & setups", ["pattern library", "chart patterns", "rectangle", "channel", "high tight flag", "flat base", "three weeks tight", "breakaway gap", "runaway gap", "exhaustion gap", "diamond top", "diamond bottom", "v top", "v bottom", "measured move", "island reversal", "three rising valleys", "three falling peaks", "big w", "big m"]),
  f("floorsheet", "Floorsheet & brokers", "Top stocks, broker buy/sell, bulk trades and accumulation.", "/floorsheet", "Research", ["floorsheet", "broker", "bulk", "accumulation", "buy sell volume"]),
  f("events", "IPO, events & news", "IPO/FPO/right pipeline, dividends, mergers, lock-in and news.", "/events", "Research", ["ipo", "fpo", "right", "dividend", "news", "announcement", "merger", "book closure"]),
  f("companies", "Companies", "Security master with company charts and analytics.", "/companies", "Research", ["company", "stock", "chart", "symbol", "security"]),
  f("watchlist", "Watchlist", "Saved symbols with returns, risk and correlation.", "/watchlist", "Personal", ["watchlist", "saved", "correlation", "returns"]),
  f("portfolio", "Portfolio", "Local holdings, cost basis and P&L.", "/portfolio", "Personal", ["portfolio", "holdings", "pnl", "profit", "cost"]),
  f("calculator", "Share calculator", "Buy/sell cost, CGT, breakeven, bonus/right and dividend yield.", "/calculator", "Personal", ["calculator", "cgt", "fees", "breakeven", "bonus", "right", "dividend"]),
  f("backtest", "Backtest", "Strategy simulation with fees and corporate-action coverage.", "/backtest", "Personal", ["backtest", "strategy", "simulation", "smc", "turtle", "mean reversion", "python"]),
  f("trade-plan", "Trade plan", "Position sizing, risk/reward and an order sheet.", "/trade-plan", "Personal", ["trade plan", "position size", "risk", "stop loss", "target", "reward"]),
  f("journal", "Trade journal", "Paper and real trades, P&L, R multiples and review.", "/journal", "Personal", ["journal", "trade log", "review", "r multiple"]),
  f("reconciliation", "Reconciliation", "Broker/CDSC import, exposure, XIRR and corporate ledger.", "/reconciliation", "Personal", ["reconciliation", "xirr", "cdsc", "ledger", "exposure"]),
  f("data-quality", "Data quality", "Freshness, missing sessions and quote-versus-candle checks.", "/data-quality", "Data & automation", ["data quality", "freshness", "missing sessions", "stale"]),
  f("data", "Data & coverage", "Source, provenance, imports, automatic updates and backups.", "/data", "Data & automation", ["data", "update", "refresh", "backup", "import", "coverage", "auto refresh"]),
  f("settings", "Settings", "Appearance, signal auto/manual modes, MCT and edition information.", "/settings", "Data & automation", ["settings", "auto manual", "mct", "theme", "signals", "automation"]),
  f("learn", "Learn & guides", "Trading systems, price action, pattern cards, indicator glossary and AI model.", "/learn", "Learning", ["learn", "guide", "education", "course", "trading system"]),
  f("explore", "Explore features", "Search every page, indicator, pattern and setting.", "/explore", "Learning", ["explore", "search", "find", "features", "index"]),

  // Systems and setups
  f("smc", "SMC — Smart Money Concepts", "Order blocks, fair-value gaps, liquidity sweeps, BOS/CHoCH and dealing range.", "/setup-scanner", "Signals & setups", ["smc", "smart money", "order block", "ob", "fvg", "fair value gap", "imbalance", "liquidity", "sweep", "bos", "choch", "market structure", "premium", "discount", "ote"]),
  f("ict", "ICT — Inner Circle Trader", "Liquidity, dealing range, premium/discount, OTE, FVG and market structure shift.", "/setup-scanner", "Signals & setups", ["ict", "inner circle trader", "ote", "premium", "discount", "equilibrium", "liquidity pool", "judas swing", "killzone", "mss"]),
  f("wyckoff", "Wyckoff method", "Accumulation, markup, distribution, markdown, spring and upthrust.", "/setup-scanner", "Signals & setups", ["wyckoff", "accumulation", "markup", "distribution", "markdown", "spring", "upthrust", "phase"]),
  f("vsa", "VSA — Volume Spread Analysis", "Stopping volume, climax, no demand, no supply, spring and upthrust.", "/setup-scanner", "Signals & setups", ["vsa", "volume spread", "stopping volume", "climax", "no demand", "no supply", "absorption"]),
  f("trendlines", "Auto trendlines + HH/HL", "Scored support/resistance lines with touch counts and HH/HL/LH/LL labels.", "/companies", "Signals & setups", ["trendline", "auto trendline", "hh", "hl", "lh", "ll", "higher high", "higher low", "lower high", "lower low", "channel"]),
  f("support-resistance", "Support, resistance, supply and demand", "Zones from clustered swings plus supply/demand bases.", "/companies", "Signals & setups", ["support", "resistance", "supply", "demand", "zone", "sr"]),
  f("divergence", "RSI and MACD divergence", "Regular, hidden and exaggerated divergence, with setup geometry.", "/setup-scanner", "Signals & setups", ["divergence", "rsi divergence", "macd divergence", "bullish divergence", "bearish divergence", "hidden divergence", "exaggerated"]),
  f("breakout", "Breakout, breakdown and retest", "20-session breakouts and pullbacks to the breakout level.", "/setup-scanner", "Signals & setups", ["breakout", "breakdown", "retest", "20 session high", "20 session low"]),
  f("candle-volume", "Candlestick + volume", "Bullish or bearish candle at a level with above-average volume.", "/setup-scanner", "Signals & setups", ["candlestick", "candle", "volume", "engulfing", "pin bar", "hammer", "confirmation candle"]),
  f("chart-patterns", "Chart patterns (W / M / H&S)", "Dedicated scanner for double top (M), double bottom (W), head and shoulders, triangles, wedges, flags and cups.", "/chart-patterns", "Signals & setups", ["chart pattern", "chart draw scanner", "recent pattern", "pattern search", "company pattern", "w", "m", "double top", "double bottom", "head and shoulders", "h&s", "triangle", "wedge", "flag", "cup and handle", "rounding"]),
  f("confluence", "Confluence trading", "Multiple systems agreeing on the same side, ranked by confidence.", "/signal-desk", "Signals & setups", ["confluence", "agreement", "multiple signals", "rank"]),
  f("mct", "MCT — Market Cycle Tracker", "Auto Wyckoff phase or a manually pinned market-cycle phase.", "/settings", "Signals & setups", ["mct", "market cycle", "cycle tracker", "phase"]),
  f("setup-alerts", "Setup notifications", "Desktop alerts for new setups on the watchlist and portfolio.", "/alerts", "Signals & setups", ["setup alert", "notification", "push", "desktop alert", "auto alert"]) ,
  f("signal-settings", "Signal auto/manual settings", "Per-system Auto / Manual / Off, confidence and reward:risk gates.", "/settings", "Signals & setups", ["signal settings", "auto", "manual", "off", "minimum confidence", "reward risk"]),
  f("stocks-pro", "Stocks Pro", "The full signal board with sector leadership, company leaders, setups, scenarios and ATR references.", "/stocks-pro", "Signals & setups", ["stocks pro", "signal board", "market leaders", "sector leaders", "leading companies", "positive signals", "risk signals", "mixed signals", "setup card", "entry", "stop", "target"]),
  f("screens", "Technical screens", "Fifteen daily screens: golden cross, RSI, MACD, Ichimoku, stochastic, breakout, consensus and candle patterns.", "/screens", "Signals & setups", ["technical screens", "screens", "golden cross", "death cross", "rsi oversold", "rsi overbought", "macd bullish", "stochastic", "ichimoku", "oversold bounce", "momentum breakout", "pullback", "consensus", "bullish candle"]),
  f("key-levels", "Key level breakout", "Resistance breakouts and support breakdowns from prior-session pivot levels, with volume surge.", "/key-levels", "Signals & setups", ["key level", "breakout", "breakdown", "resistance", "support", "pivot", "r1", "r2", "r3", "s1", "s2", "s3", "volume surge"]),
  f("rrg", "RRG Studio", "Relative rotation graph for sectors and stocks against NEPSE, with trails, quadrants and rotation summaries.", "/rrg", "Research", ["rrg", "relative rotation graph", "rotation", "leading", "weakening", "lagging", "improving", "rs ratio", "rs momentum", "quadrant"]),
  f("sector-rotation", "Sector rotation", "Sector strength rankings, relative strength, momentum and rotation direction.", "/sector-rotation", "Research", ["sector rotation", "rotation", "sector strength", "sector leaders", "relative strength", "momentum", "leading sectors"]),
  f("python-export", "Python research export", "Download a setup as a Python research script. It places no orders.", "/setup-scanner", "Signals & setups", ["python", "algo", "algorithmic trading", "export", "script"]),
  f("trade-calculator", "Trade calculator", "Position size, risk per share, reward per share and R:R.", "/setup-scanner", "Personal", ["trade calculator", "risk per share", "reward per share", "position size", "rr"]),

  // Indicators
  f("vwap", "VWAP", "Rolling volume-weighted average price overlay.", "/companies", "Indicators", ["vwap", "volume weighted average"]),
  f("heikin", "Heikin Ashi chart", "Candles/Heikin/Line chart styles on a company chart.", "/companies", "Indicators", ["heikin ashi", "heikin", "line chart", "chart style"]),
  f("rsi", "RSI", "Relative Strength Index 14 with 30/50/70 guides.", "/companies", "Indicators", ["rsi", "relative strength", "oversold", "overbought"]),
  f("macd", "MACD", "MACD line, signal and histogram.", "/companies", "Indicators", ["macd", "moving average convergence divergence", "histogram"]),
  f("bollinger", "Bollinger Bands", "20-session, 2σ volatility bands.", "/companies", "Indicators", ["bollinger", "bands", "volatility", "percent b"]),
  f("atr", "ATR", "Average true range and ATR percent.", "/companies", "Indicators", ["atr", "average true range", "volatility"]),
  f("stochastic", "Stochastic and Stoch RSI", "Momentum oscillators.", "/companies", "Indicators", ["stochastic", "stoch rsi", "momentum"]),
  f("ichimoku", "Ichimoku", "Trend, support/resistance and the cloud.", "/companies", "Indicators", ["ichimoku", "cloud", "kumo", "tenkan", "kijun"]),
  f("supertrend", "Supertrend and PSAR", "Trailing-stop trend indicators.", "/companies", "Indicators", ["supertrend", "psar", "parabolic sar"]),
  f("volume-profile", "Volume profile", "POC, VAH, VAL, value area and HVN/LVN.", "/companies", "Indicators", ["volume profile", "poc", "vah", "val", "value area", "hvn", "lvn"]),
  f("keltner-donchian", "Keltner and Donchian channels", "Volatility and breakout channels.", "/companies", "Indicators", ["keltner", "donchian", "channel", "breakout"]),
  f("other-oscillators", "CCI, MFI, Williams %R, AO, ROC, CMF, RVI", "The wider oscillator set.", "/companies", "Indicators", ["cci", "mfi", "williams", "awesome oscillator", "ao", "roc", "cmf", "rvi", "relative volatility"]),
  f("fibonacci", "Fibonacci retracement", "Automatic swing retracement levels and drawing tools.", "/companies", "Indicators", ["fibonacci", "fib", "retracement", "extension"]),
  f("pivot", "Pivot points", "Classic pivots from the prior H/L/C.", "/companies", "Indicators", ["pivot", "r1", "s1", "support resistance"]),
  f("candlestick-patterns", "Candlestick patterns", "26 named patterns with prior-trend context.", "/companies", "Indicators", ["candlestick", "doji", "hammer", "engulfing", "harami", "morning star", "three white soldiers", "three black crows"]),

  // Data and AI
  f("ai-outlook", "AI outlook", "On-device next-session probability, walk-forward metrics, range and feature contributions.", "/learn", "Learning", ["ai", "prediction", "machine learning", "ml", "probability", "outlook", "forecast"]),
  f("adjusted", "Adjusted prices", "Apply stored ex-dates to the chart.", "/companies", "Data & automation", ["adjusted", "bonus", "right", "split", "dividend", "corporate action"]),
  f("backup", "Backups and restore", "Daily pre-refresh backups and the developer backup commands.", "/data", "Data & automation", ["backup", "restore", "database", "safety"]),
  f("auto-update", "Automatic data updates", "Launch catch-up, post-close retries, tray auto-launch and quarantine.", "/data", "Data & automation", ["automatic update", "auto update", "refresh", "schedule", "tray", "quarantine"]),
];

const SYNONYMS: Record<string, string[]> = {
  smc: ["smart money", "order block", "ob", "fvg", "liquidity", "sweep", "bos", "choch"],
  ict: ["inner circle trader", "ote", "premium", "discount", "fair value gap", "liquidity pool"],
  fvg: ["fair value gap", "imbalance", "inefficiency"],
  ob: ["order block", "supply", "demand"],
  bos: ["break of structure", "market structure"],
  choch: ["change of character", "mss", "market structure shift"],
  w: ["double bottom", "chart pattern"],
  m: ["double top", "chart pattern"],
  hs: ["head and shoulders", "h&s", "chart pattern"],
  hns: ["head and shoulders", "chart pattern"],
  rsi: ["relative strength", "divergence", "oversold", "overbought"],
  macd: ["moving average convergence divergence", "divergence"],
  vwap: ["volume weighted average price"],
  ha: ["heikin ashi"],
  rr: ["risk reward", "reward risk"],
  sl: ["stop loss", "stop"],
  tp: ["target", "take profit"],
  mct: ["market cycle", "cycle tracker"],
  wyckoff: ["accumulation", "distribution", "spring", "upthrust"],
  vsa: ["volume spread", "volume analysis"],
  ml: ["machine learning", "ai", "prediction"],
  ai: ["prediction", "outlook", "machine learning"],
  algo: ["algorithmic", "python", "automated strategy"],
  setup: ["signal", "entry", "stop", "target", "trade setup"],
  scanner: ["scan", "screen", "filter"],
  alert: ["notification", "notify", "push"],
  auto: ["automatic", "manual", "settings"],
};

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9&%]+/g, " ")
    .trim();
}

function isSubsequence(needle: string, haystack: string): boolean {
  if (needle.length < 2) return false;
  let index = 0;
  for (const char of haystack) {
    if (char === needle[index]) index += 1;
    if (index === needle.length) return true;
  }
  return false;
}

/**
 * Ranked keyword search over the feature index. Tokens are expanded through a
 * synonym map (smc → order block, fvg, liquidity; w → double bottom; etc.), and
 * a light subsequence match catches partial words. An empty query returns the
 * first `limit` entries.
 */
export function searchFeatures(query: string, limit = 20): FeatureEntry[] {
  const normalized = normalize(query);
  if (normalized === "") return FEATURES.slice(0, limit);
  const tokens = normalized.split(/\s+/).filter(Boolean);
  const expanded = new Set(tokens);
  for (const token of tokens) {
    for (const synonym of SYNONYMS[token] ?? []) {
      for (const part of normalize(synonym).split(/\s+/)) expanded.add(part);
    }
  }
  const scored = FEATURES.map((entry) => {
    const title = normalize(entry.title);
    const description = normalize(entry.description);
    const keywords = entry.keywords.map(normalize);
    let score = 0;
    if (title === normalized) score += 120;
    else if (title.startsWith(normalized)) score += 90;
    else if (title.includes(normalized)) score += 60;
    for (const token of expanded) {
      if (token.length === 0) continue;
      if (title === token) score += 40;
      else if (title.split(" ").some((word) => word.startsWith(token))) score += 28;
      else if (title.includes(token)) score += 18;
      if (keywords.some((keyword) => keyword === token)) score += 30;
      else if (keywords.some((keyword) => keyword.includes(token))) score += 16;
      if (description.includes(token)) score += 9;
      if (entry.group.toLowerCase().includes(token)) score += 4;
    }
    if (score === 0 && isSubsequence(normalized, title)) score += 12;
    return { entry, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
  return scored.slice(0, limit).map((item) => item.entry);
}

export function featureGroups(entries: readonly FeatureEntry[] = FEATURES): Array<{
  group: string;
  entries: FeatureEntry[];
}> {
  const groups = new Map<string, FeatureEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.group) ?? [];
    list.push(entry);
    groups.set(entry.group, list);
  }
  return [...groups.entries()].map(([group, list]) => ({ group, entries: list }));
}
