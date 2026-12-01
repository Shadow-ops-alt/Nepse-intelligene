import { useState } from "react";
import { Badge, Card, Notice, Tabs } from "../components/ui";

type LearnTab =
  | "systems"
  | "price-action"
  | "patterns"
  | "indicators"
  | "smc"
  | "divergence"
  | "ai";

interface SystemInfo {
  name: string;
  nepali: string;
  idea: string;
  rules: string[];
  detected: string;
  tone: "info" | "good" | "warn" | "neutral";
}

const SYSTEMS: SystemInfo[] = [
  {
    name: "SMC — Smart Money Concepts",
    nepali: "संरचना, अर्डर ब्लक र तरलता हेरेर संस्थागत चाल पढ्ने प्रणाली।",
    idea: "Price moves from liquidity pool to liquidity pool. Structure shifts first, then price returns to an order block or fair-value gap before continuing.",
    rules: [
      "Mark the dealing range and its 50% equilibrium.",
      "Wait for BOS/CHoCH on a close, not a wick.",
      "Find the last opposing candle before the displacement (order block), or the three-candle imbalance (FVG).",
      "Enter only when price returns to the zone; stop beyond the zone, target the next liquidity pool.",
    ],
    detected: "Market structure, order blocks, fair-value gaps, equal highs/lows, sweeps, dealing range and OTE. Chart → Auto analysis → SMC / ICT; Company → Smart money.",
    tone: "good",
  },
  {
    name: "ICT — Inner Circle Trader",
    nepali: "तरलता, FVG, प्रिमियम/डिस्काउन्ट र समय-क्षेत्रमा आधारित प्रणाली।",
    idea: "The same structure as SMC, expressed with ICT vocabulary: liquidity pools, dealing range, premium/discount, order blocks, FVG, OTE and session timing.",
    rules: [
      "Draw the dealing range and mark premium, discount and equilibrium.",
      "Look for a liquidity sweep (stop hunt) before the reversal.",
      "Wait for a market-structure shift, then enter at the 62–79% OTE or an FVG.",
      "Avoid entries in the middle of the range; prefer the discount for longs and the premium for shorts.",
    ],
    detected: "Liquidity pools and sweeps, premium/discount position, OTE bands, FVGs and BOS/CHoCH. The daily archive has no session killzones; intraday is sparse and unverified.",
    tone: "info",
  },
  {
    name: "Wyckoff Method",
    nepali: "संचय, मार्कअप, वितरण र मार्कडाउन चक्र पहिचान गर्ने।",
    idea: "A large operator accumulates inside a range, marks price up, distributes, then marks it down. Volume and the close position reveal the phase.",
    rules: [
      "Identify the prior trend and the current range.",
      "Look for a spring below support or an upthrust above resistance on volume.",
      "Wait for a sign of strength (close above the range on volume) or weakness.",
      "Trade with the phase, not against it; the range high/low is the invalidation.",
    ],
    detected: "A coarse phase read (accumulation, markup, distribution, markdown) plus spring, upthrust, test and climax events. Company → Smart money; the chart legend shows the phase.",
    tone: "warn",
  },
  {
    name: "Volume Profile Strategy",
    nepali: "मूल्यअनुसारको भोल्युम (POC/VAH/VAL) हेरेर समर्थन-प्रतिरोध खोज्ने।",
    idea: "Volume is distributed by price, not by time. The point of control (POC) and value area show where the market accepted price; low-volume nodes are fast-travel zones.",
    rules: [
      "Mark the POC, value-area high and value-area low.",
      "Treat a rejection at the value-area edge as a rotation back to the POC.",
      "Treat acceptance outside the value area as a new balance area.",
      "Use low-volume nodes as targets, not entries.",
    ],
    detected: "POC, VAH, VAL, 70% value area and HVN/LVN bins. Chart → Indicators → Volume profile, or Auto analysis → Volume profile.",
    tone: "neutral",
  },
  {
    name: "VSA — Volume Spread Analysis",
    nepali: "भोल्युम र क्यान्डलको फैलावटबाट माग-आपूर्ति पढ्ने।",
    idea: "Compare the bar's range, close position and volume with its recent average. Heavy volume with no progress means absorption; light volume on a move means no demand or no supply.",
    rules: [
      "Classify each bar: wide/narrow range, close near high/low, volume versus average.",
      "Stopping volume: heavy selling that closes near the high.",
      "No demand: narrow up-bar on light volume; no supply: narrow down-bar on light volume.",
      "Upthrust and spring are failed breakouts that trap traders.",
    ],
    detected: "Stopping volume, climactic volume, no-demand, no-supply, upthrust, spring, test and absorption. Company → Smart money also shows Wyckoff events built from these.",
    tone: "info",
  },
  {
    name: "Turtle Trading System",
    nepali: "डोन्चियन च्यानल ब्रेकआउटमा प्रवेश, ATR मा जोखिम नियन्त्रण।",
    idea: "A trend-following breakout system: buy the 20- or 55-session high, exit on the 10- or 20-session low, and size the position from ATR.",
    rules: [
      "Entry: close above the 20-session high (or 55 for the slower system).",
      "Exit: close below the 10-session low (or 20).",
      "Stop: 2× ATR from entry.",
      "Risk a fixed fraction of capital per trade; add only after a winning breakout.",
    ],
    detected: "Donchian channels and ATR are available; the breakout screener preset and backtester's breakout strategy implement the mechanical version. Chart → Indicators → Donchian.",
    tone: "good",
  },
  {
    name: "Mean Reversion Strategy",
    nepali: "मूल्य औसतबाट धेरै टाढा गएपछि फर्किने सम्भावना हेर्ने।",
    idea: "Price stretched far from its mean tends to return. Measure the stretch with RSI, Bollinger bands or a z-score, and require a reversal trigger.",
    rules: [
      "Measure distance from the 20-session mean or Bollinger band.",
      "Require an oversold/overbought reading and a reversal candle.",
      "Target the mean; stop beyond the extreme.",
      "Avoid mean reversion when a strong trend or a structural break is in force.",
    ],
    detected: "RSI, Bollinger, CCI, MFI, Williams %R and the RSI-recovery screener presets. The backtester has an RSI strategy.",
    tone: "neutral",
  },
  {
    name: "Pairs Trading Strategy",
    nepali: "दुई सम्बन्धित कम्पनीको मूल्य अन्तर (spread) हेर्ने।",
    idea: "Two related stocks normally move together. When the spread stretches, buy the laggard and sell the leader, betting the spread converges.",
    rules: [
      "Pick two companies in the same sector with a stable historical relationship.",
      "Compute the spread and its z-score; enter beyond ±2 standard deviations.",
      "Exit at the mean; stop if the relationship breaks.",
      "NEPSE has no easy shorting for most retail accounts, so treat this as research unless you can actually short.",
    ],
    detected: "The watchlist correlation matrix and relative-risk tools help screen candidates. A dedicated spread/z-score panel is planned.",
    tone: "warn",
  },
  {
    name: "Market Neutral Strategy",
    nepali: "लामो र छोटो स्थिति मिलाएर बजारको दिशामा निर्भरता घटाउने।",
    idea: "Hold long and short positions with similar market exposure so the portfolio depends on relative performance rather than the index direction.",
    rules: [
      "Match long and short beta or rupee exposure.",
      "Rank candidates on relative strength within a sector.",
      "Rebalance when the net exposure drifts.",
      "Shorting constraints in NEPSE limit practical use; this is a research framework.",
    ],
    detected: "Portfolio exposure and sector allocation are shown; relative-strength ranking is available from the screener. No automated long/short book yet.",
    tone: "warn",
  },
  {
    name: "Momentum Factor Strategy",
    nepali: "तुलनात्मक रूपमा बलियो प्रदर्शन गर्ने स्टक छान्ने।",
    idea: "Stocks that outperformed over the past 3–12 months tend to keep outperforming over the next few months, and vice versa.",
    rules: [
      "Rank the universe by 3-, 6- and 12-month return.",
      "Skip the most recent month to avoid short-term reversal.",
      "Hold the top decile, rebalance monthly or quarterly.",
      "Filter for liquidity and avoid names with stale prices.",
    ],
    detected: "Screener has 1W/2W trend presets and period returns; the momentum factor ranking across the universe is planned.",
    tone: "info",
  },
  {
    name: "Machine Learning Trading System",
    nepali: "ऐतिहासिक डेटाबाट ढाँचा सिकेर सम्भावित बजार चाल अनुमान गर्ने।",
    idea: "Engineer features from price, volume and structure, then fit a transparent model to estimate the probability of the next move. Validate out-of-sample; never trust in-sample accuracy.",
    rules: [
      "Use only past data at each decision point (no look-ahead).",
      "Keep the model small and explainable; report feature contributions.",
      "Judge it on walk-forward accuracy, calibration and drawdown — not one backtest.",
      "Treat the output as a probability, not a promise.",
    ],
    detected: "The AI panel (planned next phase) will run an on-device logistic model with walk-forward validation; no data leaves the machine.",
    tone: "neutral",
  },
];

interface PriceActionInfo {
  name: string;
  nepali: string;
  rule: string;
  detected: string;
}

const PRICE_ACTION: PriceActionInfo[] = [
  {
    name: "BOS & CHoCH",
    nepali: "Break of Structure र Change of Character बाट प्रवृत्ति परिवर्तन पहिचान।",
    rule: "A close through the last confirmed swing high/low is a break. The first break against the running trend is a CHoCH; continuation breaks are BOS.",
    detected: "Chart → Auto analysis → BOS / CHoCH; Signals; Company → Smart money → Structure.",
  },
  {
    name: "Support & Resistance",
    nepali: "माग र आपूर्तिको महत्त्वपूर्ण मूल्य क्षेत्रबाट प्रवेश खोज्ने।",
    rule: "Cluster swing highs/lows into zones. Buy a defended support with a reversal trigger; sell a rejected resistance. A close through the zone invalidates it.",
    detected: "Chart → Auto analysis → S/R zones and Supply/demand; Screener has near-high/near-low presets.",
  },
  {
    name: "Trendline Breakout",
    nepali: "ट्रेन्डलाइन ब्रेक भएपछि रिटेस्टमा ट्रेड खोज्ने।",
    rule: "Join the last two swing highs or lows. A close beyond the line is the break; the retest of the line is the lower-risk entry.",
    detected: "Chart → Auto analysis → Auto trendlines (broken lines are dashed); manual trend lines in the drawing toolbar.",
  },
  {
    name: "Inside Bar Breakout",
    nepali: "सानो क्यान्डलको High वा Low ब्रेक भएपछि ट्रेड गर्ने।",
    rule: "An inside bar's range sits inside the prior bar. Enter on a close beyond the inside bar's high/low; stop at the other side.",
    detected: "The candlestick engine already recognises inside-bar-derived patterns (harami, three-inside). A dedicated inside-bar scanner is planned.",
  },
  {
    name: "Candlestick Reversal",
    nepali: "Engulfing, Pin Bar र अन्य क्यान्डल प्याटर्नबाट सम्भावित रिभर्सल खोज्ने।",
    rule: "Use the pattern with prior trend and a level: hammer at support, shooting star at resistance, bullish/bearish engulfing after a stretch.",
    detected: "26 named candlestick patterns with prior-trend context. Company → Candlestick patterns; chart markers; Screener events.",
  },
];

interface PatternCardInfo {
  name: string;
  category: "Reversal" | "Continuation" | "Neutral";
  bias: "Bullish" | "Bearish" | "Neutral";
  points: string;
  note: string;
}

const PATTERNS: PatternCardInfo[] = [
  { name: "Double top", category: "Reversal", bias: "Bearish", points: "4,52 24,14 42,34 62,14 82,34 100,52", note: "Two equal highs; neckline at the trough. Confirmed on a close below it." },
  { name: "Double bottom", category: "Reversal", bias: "Bullish", points: "4,8 24,46 42,26 62,46 82,26 100,8", note: "Two equal lows; neckline at the peak. Confirmed on a close above it." },
  { name: "Triple top", category: "Reversal", bias: "Bearish", points: "2,52 16,14 30,32 44,14 58,32 72,14 86,32 104,52", note: "Three rejections of the same area; the more touches, the clearer the supply." },
  { name: "Triple bottom", category: "Reversal", bias: "Bullish", points: "2,8 16,46 30,28 44,46 58,28 72,46 86,28 104,8", note: "Three defences of the same area; confirmation is a close above the peaks." },
  { name: "Head & shoulders", category: "Reversal", bias: "Bearish", points: "2,52 16,24 30,34 50,8 70,34 84,24 102,52", note: "Left shoulder, higher head, right shoulder; neckline through the two troughs." },
  { name: "Inverse H&S", category: "Reversal", bias: "Bullish", points: "2,8 16,36 30,26 50,52 70,26 84,36 102,8", note: "Mirror of the head and shoulders; confirmed on a close above the neckline." },
  { name: "Ascending triangle", category: "Continuation", bias: "Bullish", points: "2,52 15,14 28,36 42,14 55,32 69,14 82,28 96,14 108,16", note: "Flat resistance with rising support; a close above resistance is the trigger." },
  { name: "Descending triangle", category: "Continuation", bias: "Bearish", points: "2,8 15,46 28,24 42,46 55,28 69,46 82,32 96,46 108,44", note: "Flat support with falling resistance; a close below support is the trigger." },
  { name: "Symmetrical triangle", category: "Neutral", bias: "Neutral", points: "2,10 16,16 30,42 44,22 58,36 72,26 86,32 100,30", note: "Falling highs and rising lows converge; trade the eventual break, not the apex." },
  { name: "Rising wedge", category: "Reversal", bias: "Bearish", points: "2,52 16,30 30,40 44,22 58,32 72,14 86,24 100,6", note: "Both boundaries rise, but support rises faster; a break below support is bearish." },
  { name: "Falling wedge", category: "Reversal", bias: "Bullish", points: "2,8 16,30 30,20 44,38 58,28 72,46 86,36 100,54", note: "Both boundaries fall, but resistance falls faster; a break above resistance is bullish." },
  { name: "Broadening triangle", category: "Neutral", bias: "Neutral", points: "2,30 14,14 28,46 42,8 58,52 74,4 92,56 108,2", note: "Highs rise while lows fall; the range expands and whipsaws are common." },
  { name: "Bull flag", category: "Continuation", bias: "Bullish", points: "4,52 20,20 30,26 40,21 50,27 60,22 70,28 78,24", note: "Sharp rally, then a tight sideways/down channel; breakout above the channel continues the move." },
  { name: "Bear flag", category: "Continuation", bias: "Bearish", points: "4,8 20,40 30,34 40,39 50,33 60,38 70,32 78,36", note: "Sharp drop, then a tight sideways/up channel; breakout below the channel continues the move." },
  { name: "Bull pennant", category: "Continuation", bias: "Bullish", points: "4,52 20,20 30,24 40,20 50,25 60,19 70,22 76,18", note: "A flag whose consolidation itself converges; shorter and sharper than a flag." },
  { name: "Bear pennant", category: "Continuation", bias: "Bearish", points: "4,8 20,40 30,36 40,40 50,35 60,41 70,38 76,42", note: "Mirror of the bull pennant after a sharp drop." },
  { name: "Cup & handle", category: "Continuation", bias: "Bullish", points: "4,12 10,30 18,44 28,52 40,55 52,52 62,44 70,34 76,26 82,30 88,24 96,12 108,6", note: "Rounded base with a shallow handle; a close above the rim is the trigger." },
  { name: "Inverted cup & handle", category: "Reversal", bias: "Bearish", points: "4,48 10,30 18,16 28,8 40,5 52,8 62,16 70,26 76,34 82,30 88,36 96,48 108,54", note: "Rounded top with a small bounce; a close below the rim is the trigger." },
  { name: "Rounding bottom", category: "Reversal", bias: "Bullish", points: "4,10 16,26 28,44 40,52 52,54 64,50 76,40 88,24 104,10", note: "A gradual saucer low with comparable rims; confirmation is a close above the rim." },
  { name: "Rounding top", category: "Reversal", bias: "Bearish", points: "4,50 16,34 28,16 40,8 52,6 64,10 76,20 88,36 104,50", note: "A gradual dome high with comparable rims; confirmation is a close below the rim." },
];

const INDICATORS: Array<{ name: string; measures: string; settings: string }> = [
  { name: "Moving average (SMA)", measures: "Average close over a period; trend direction and dynamic support.", settings: "20 / 50 / 200 sessions" },
  { name: "Exponential MA (EMA)", measures: "Weighted average that reacts faster to new prices.", settings: "9 / 21 / 20" },
  { name: "RSI", measures: "Speed and magnitude of moves; overbought above 70, oversold below 30.", settings: "14" },
  { name: "MACD", measures: "Difference between fast and slow EMAs, plus a signal line.", settings: "12 / 26 / 9" },
  { name: "MACD histogram", measures: "MACD minus its signal; momentum acceleration.", settings: "12 / 26 / 9" },
  { name: "Bollinger Bands", measures: "Volatility around a moving average.", settings: "20, 2σ" },
  { name: "ATR", measures: "Average true range; volatility and stop distance.", settings: "14" },
  { name: "Volume", measures: "Shares traded; participation and conviction.", settings: "per session" },
  { name: "OBV", measures: "Cumulative volume signed by price direction.", settings: "cumulative" },
  { name: "Stochastic", measures: "Close relative to the recent high–low range.", settings: "14, 3" },
  { name: "Parabolic SAR", measures: "Trailing stop that flips with trend.", settings: "0.02, 0.2" },
  { name: "Ichimoku", measures: "Trend, support/resistance and momentum in one cloud.", settings: "9 / 26 / 52" },
  { name: "VWAP", measures: "Volume-weighted average price; institutional reference.", settings: "20-session rolling" },
  { name: "Fibonacci retracement", measures: "Retracement levels of the last swing.", settings: "0–100% swing" },
  { name: "CCI", measures: "Deviation from the typical-price average.", settings: "20" },
  { name: "ADX", measures: "Trend strength; above 25 is trending.", settings: "14" },
  { name: "DMI (+DI / −DI)", measures: "Directional pressure between buyers and sellers.", settings: "14" },
  { name: "MFI", measures: "Volume-weighted RSI of typical price.", settings: "14" },
  { name: "RVI", measures: "Volatility-weighted directional strength.", settings: "10" },
  { name: "Keltner Channels", measures: "EMA envelope set by ATR.", settings: "20, 10, 2" },
  { name: "Donchian Channels", measures: "Highest high and lowest low over a period.", settings: "20" },
  { name: "Pivot points", measures: "Classic support/resistance from the prior H/L/C.", settings: "P, R1–R3, S1–S3" },
  { name: "Stochastic RSI", measures: "Stochastic of RSI; faster overbought/oversold.", settings: "14 / 14 / 3 / 3" },
  { name: "Rate of change (ROC)", measures: "Percentage price change over a period.", settings: "12" },
  { name: "Chaikin Money Flow", measures: "Volume-weighted buying/selling pressure.", settings: "20" },
];

const ICT_SMC_ROWS: Array<[string, string]> = [
  ["Liquidity pools", "Liquidity grab / stop hunt"],
  ["Dealing range", "Range / fib swing"],
  ["Equilibrium (50%)", "Midrange / fair price"],
  ["Premium / discount", "Buy zone / sell zone"],
  ["Order block (OB)", "Supply / demand zone"],
  ["Fair value gap (FVG)", "Imbalance / inefficiency"],
  ["BOS (break of structure)", "BOS (same)"],
  ["CHoCH (change of character)", "MSS (market structure shift)"],
  ["Killzones (London/NY/Asia)", "Session highs & lows"],
  ["Judas swing", "False breakout / inducement"],
  ["OTE (optimal trade entry)", "61.8% retracement entry"],
];

const DIVERGENCE_TYPES: Array<{ name: string; reading: string; tone: "good" | "bad" | "warn" | "info" }> = [
  { name: "Regular bullish", reading: "Price makes a lower low, oscillator makes a higher low. Momentum is improving while price still falls.", tone: "good" },
  { name: "Regular bearish", reading: "Price makes a higher high, oscillator makes a lower high. Momentum fades while price still rises.", tone: "bad" },
  { name: "Hidden bullish", reading: "Price makes a higher low, oscillator makes a lower low. Trend continuation signal inside an uptrend.", tone: "info" },
  { name: "Hidden bearish", reading: "Price makes a lower high, oscillator makes a higher high. Trend continuation signal inside a downtrend.", tone: "warn" },
  { name: "Exaggerated bullish", reading: "A marginal lower low in price with a much larger improvement in the oscillator than usual.", tone: "good" },
  { name: "Exaggerated bearish", reading: "A marginal higher high in price with a much larger deterioration in the oscillator than usual.", tone: "bad" },
];

export function LearnPage({ initialTab }: { initialTab?: string }) {
  const [tab, setTab] = useState<LearnTab>(
    initialTab === "patterns" ? "patterns" : "systems",
  );

  return (
    <div className="stack">
      <Notice tone="info">
        Educational reference for the analysis features. It explains how each
        reading is computed; it is not investment advice and it does not predict
        prices. Free-edition NEPSE data is unofficial end-of-day data, and
        intraday samples are sparse and unverified.
      </Notice>

      <Card>
        <Tabs<LearnTab>
          label="Learning library"
          value={tab}
          onChange={setTab}
          items={[
            { value: "systems", label: "Trading systems", count: SYSTEMS.length },
            { value: "price-action", label: "Price action", count: PRICE_ACTION.length },
            { value: "patterns", label: "Chart patterns", count: PATTERNS.length },
            { value: "indicators", label: "Indicator glossary", count: INDICATORS.length },
            { value: "smc", label: "SMC / ICT", count: ICT_SMC_ROWS.length },
            { value: "divergence", label: "Divergence", count: DIVERGENCE_TYPES.length },
            { value: "ai", label: "AI model" },
          ]}
        />

        {tab === "systems" && (
          <div className="grid two">
            {SYSTEMS.map((system) => (
              <section className="card" key={system.name}>
                <header className="card-header">
                  <div>
                    <h3>{system.name}</h3>
                    <p className="muted">{system.nepali}</p>
                  </div>
                  <Badge tone={system.tone}>guide</Badge>
                </header>
                <p>{system.idea}</p>
                <ol className="stack-sm">
                  {system.rules.map((rule) => (
                    <li key={rule}>{rule}</li>
                  ))}
                </ol>
                <p className="muted small">
                  <strong>In the terminal:</strong> {system.detected}
                </p>
              </section>
            ))}
          </div>
        )}

        {tab === "price-action" && (
          <div className="stack">
            {PRICE_ACTION.map((item) => (
              <section className="card" key={item.name}>
                <header className="card-header">
                  <div>
                    <h3>{item.name}</h3>
                    <p className="muted">{item.nepali}</p>
                  </div>
                </header>
                <p>{item.rule}</p>
                <p className="muted small">
                  <strong>In the terminal:</strong> {item.detected}
                </p>
              </section>
            ))}
          </div>
        )}

        {tab === "patterns" && (
          <>
            <p className="muted small">
              Diagrams are schematic, not price-scaled. The terminal detects
              these from confirmed fractal pivots; a “forming” pattern can still
              fail, and the measured move is a projection, not a target promise.
            </p>
            <div className="grid three">
              {PATTERNS.map((pattern) => (
                <section className="card" key={pattern.name}>
                  <header className="card-header">
                    <div>
                      <h3>{pattern.name}</h3>
                      <p className="muted small">{pattern.category}</p>
                    </div>
                    <Badge
                      tone={
                        pattern.bias === "Bullish"
                          ? "good"
                          : pattern.bias === "Bearish"
                            ? "bad"
                            : "neutral"
                      }
                    >
                      {pattern.bias}
                    </Badge>
                  </header>
                  <svg
                    viewBox="0 0 112 60"
                    width="100%"
                    height="72"
                    role="img"
                    aria-label={`${pattern.name} schematic`}
                    style={{ color: "var(--text-2, currentColor)" }}
                  >
                    <polyline
                      points={pattern.points}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <p className="muted small">{pattern.note}</p>
                </section>
              ))}
            </div>
          </>
        )}

        {tab === "indicators" && (
          <div className="table-scroll tall">
            <table className="table">
              <thead>
                <tr>
                  <th>Indicator</th>
                  <th>What it measures</th>
                  <th>Default in the terminal</th>
                </tr>
              </thead>
              <tbody>
                {INDICATORS.map((indicator) => (
                  <tr key={indicator.name}>
                    <td>
                      <strong>{indicator.name}</strong>
                    </td>
                    <td className="muted">{indicator.measures}</td>
                    <td className="muted">{indicator.settings}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === "smc" && (
          <div className="stack">
            <Card
              title="ICT vs SMC vocabulary"
              subtitle="The same ideas, two dialects. The terminal uses these labels in its SMC panel and chart overlays."
            >
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>ICT term</th>
                      <th>SMC term</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ICT_SMC_ROWS.map(([ict, smc]) => (
                      <tr key={ict}>
                        <td>{ict}</td>
                        <td className="muted">{smc}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <Card
              title="The seven-step workflow"
              subtitle="The multi-timeframe routine from the client notes, adapted to the terminal's daily data."
            >
              <ol className="stack-sm">
                <li>
                  <strong>Identify the trend</strong> on the higher timeframe
                  (weekly/monthly here). Higher highs and higher lows = up;
                  lower highs and lower lows = down.
                </li>
                <li>
                  <strong>Mark key levels</strong> — support/resistance, prior
                  highs/lows and liquidity pools. This is where price reacts.
                </li>
                <li>
                  <strong>Drop to the lower timeframe</strong> (daily here) and
                  wait for price to reach the level. Do not rush entry.
                </li>
                <li>
                  <strong>Wait for confirmation</strong> — a BOS or CHoCH on a
                  close, not a wick.
                </li>
                <li>
                  <strong>Find the entry</strong> — an order block or fair-value
                  gap left by the displacement. Enter when price returns to the
                  zone.
                </li>
                <li>
                  <strong>Set the stop and target</strong> — stop beyond the
                  zone/structure; target the next liquidity pool or high/low.
                </li>
                <li>
                  <strong>Manage risk</strong> — 1–2% per trade, no
                  over-trading, wait for the setup.
                </li>
              </ol>
            </Card>
            <Notice tone="warn">
              The free archive is end-of-day and unverified. Session killzones,
              Judas swings and exchange trade-tape volume need intraday data the
              free source does not publish; the terminal will not fabricate
              them. Use the daily structure tools and treat intraday overlays as
              sparse samples only.
            </Notice>
          </div>
        )}

        {tab === "divergence" && (
          <div className="stack">
            <p className="muted small">
              A divergence compares the swing in price with the swing in an
              oscillator. The chart selector under Auto analysis → Divergence
              supports RSI, MACD, MACD histogram, Stochastic, Stoch RSI, CCI,
              MFI, Williams %R, Awesome Oscillator, momentum, ROC, CMF, RVI and
              OBV. More oscillators can be added from the same registry.
            </p>
            <div className="grid two">
              {DIVERGENCE_TYPES.map((item) => (
                <section className="card" key={item.name}>
                  <header className="card-header">
                    <h3>{item.name}</h3>
                    <Badge tone={item.tone}>divergence</Badge>
                  </header>
                  <p className="muted">{item.reading}</p>
                </section>
              ))}
            </div>
            <Card title="Names you will meet" subtitle="The same reading appears under several labels in trading literature.">
              <ul className="stack-sm">
                <li>Double divergence — two consecutive diverging swings.</li>
                <li>Triple divergence — three consecutive diverging swings.</li>
                <li>Multi-timeframe divergence — the same reading on two timeframes.</li>
                <li>Positive divergence is the bullish family; negative is the bearish family.</li>
              </ul>
            </Card>
            <Notice tone="info">
              A divergence is confirmation of fading momentum, not a standalone
              entry. Wait for structure (BOS/CHoCH) or a candlestick trigger,
              and place the stop beyond the swing that formed it.
            </Notice>
          </div>
        )}
        {tab === "ai" && (
          <div className="stack">
            <Notice tone="warn">
              The first walk-forward runs show that next-day direction is close
              to a coin flip for this feature set. Most symbols are labelled{" "}
              <strong>weak</strong>: AUC around 52–55 and accuracy below the
              always-one-class baseline. The AI tab reports that verdict
              instead of hiding it.
            </Notice>
            <div className="grid two">
              <Card
                title="What the model does"
                subtitle="On-device, causal and deliberately small."
              >
                <ul className="stack-sm">
                  <li>
                    Fits a logistic regression to one symbol's daily candles.
                  </li>
                  <li>
                    Uses 15 features: returns at 1/5/10/20/60 sessions, RSI,
                    MACD histogram, ATR %, Bollinger %B, volume ratio, trend
                    stack, 52-week position, ADX, gap and distance from SMA 20.
                  </li>
                  <li>
                    Predicts the probability that the next close is above the
                    last close.
                  </li>
                  <li>
                    Runs entirely locally; no price, portfolio or personal data
                    leaves the machine.
                  </li>
                </ul>
              </Card>
              <Card
                title="How it is checked"
                subtitle="Walk-forward only; in-sample accuracy is not reported."
              >
                <ul className="stack-sm">
                  <li>
                    Five expanding folds: each fold trains on rows before its
                    test chunk.
                  </li>
                  <li>
                    Compared with the historical up-rate and the{" "}
                    <strong>majority baseline</strong> — the score from always
                    predicting one class. A model that cannot beat it has no
                    demonstrated skill.
                  </li>
                  <li>
                    Also reports AUC (50 = no ranking ability), Brier score, log
                    loss and calibration bins.
                  </li>
                </ul>
              </Card>
            </div>
            <Card
              title="The gate for an AI buy list"
              subtitle="A ranking is a recommendation-shaped object; false precision is worse than no list."
            >
              <p>
                The app will not show a ranked “AI buy list” until the pooled
                walk-forward model beats the majority baseline by at least 3
                points with AUC ≥ 56 on a held-out period. Until then, the AI
                tab is an explanation tool: probability, base rate,
                contributions and calibration.
              </p>
            </Card>
            <Card title="What would improve it">
              <ul className="stack-sm">
                <li>
                  Market context: NEPSE index returns, trend, volatility and
                  sector breadth aligned by date.
                </li>
                <li>
                  Event features: book closure, dividend/bonus ex-dates and
                  announcements known in advance.
                </li>
                <li>
                  A pooled time-split model across the liquid universe, with
                  more samples than any single symbol.
                </li>
                <li>
                  A small nonlinear model only after the linear baseline is
                  beaten.
                </li>
              </ul>
            </Card>
            <Notice tone="info">
              The AI output is statistical description, not investment advice.
              A probability is not a guarantee, and a weak reliability label
              means exactly that.
            </Notice>
          </div>
        )}
      </Card>
    </div>
  );
}
