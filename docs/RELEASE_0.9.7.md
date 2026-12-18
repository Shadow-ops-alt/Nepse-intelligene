# NEPSE Terminal 0.9.7

Release date: 18 December 2026

Desktop starter archive: sessions through **2026-11-27**; the first automatic
update imports the latest stored session (2026-12-17 on the build machine).
The mobile pack ships 2026-12-17 directly.

This release adds the second client batch on top of the 0.9.6 AI Intelligence
workspace: a 15-module Fundamental Master Engine, Decision Board and 6 client
states, Smart Money 12 / Advanced Reversal 15 / Supply-Demand RBR-DBR-DBD-RBD
detectors, a 3–10 day Swing module, News & Market Intelligence, the AI
Analysis Assistant and four chart strategy confluences. Everything is
rule-based/derived from stored free-source EOD data; missing inputs stay
Unknown/unavailable and are never estimated. Not a forecast, not advice, and
**no real order is ever placed** — any real order requires the user's manual
action outside this app.

## Highlights

### Fundamental Master Engine (`#/intelligence/fundamental`)
- New cached endpoints `GET /api/intelligence/fundamentals` and
  `GET /api/intelligence/fundamental?symbol=`.
- Universe: **285 active equities**, 285 with key ratios, **269** with a stored
  latest-quarter statement, **118** with a comparable FY082-083 → FY083-084
  pair. Funds, delisted and non-equity instruments are excluded and counted.
- Rating scale matches the client: **90–100 Excellent, 80–89 Very Strong,
  70–79 Strong, 60–69 Average, 40–59 Weak, 0–39 Very Weak**, plus **Unrated**
  when coverage is too low (never scored as zero/weak).
- **15 client modules**: Statement Analyzer (partial: latest-quarter schema),
  Profitability (computed), Growth (partial: FY pairs only), Balance Sheet
  (computed), Cash Flow (unavailable: no cash-flow statement stored),
  Dividend & Bonus (partial: capacity, **not a forecast**), Valuation
  (partial: sector-multiple indicative band), Sector-Wise (computed),
  Management & Governance (unavailable), Competitive Advantage/MOAT (partial
  derived proxy), Financial Red Flags (computed), Peer Comparison (computed),
  Ranking & Scoring (computed), Growth Outlook (partial derived, not a
  prediction) and Stock Finder (computed).
- **15 Finder lists** in client order (strong, high growth, consistent profit,
  high EPS, high ROE, undervalued, dividend potential, bonus capacity, low
  debt, strong cash flow, strong management, financially distressed,
  overvalued, turnaround, sector leaders) with status/reason; cash-flow and
  management lists are honestly unavailable, growth/turnaround lists bounded
  by stored FY pairs and sample counts.
- **10 ranking systems** (best fundamental, growth, value, dividend, bonus
  potential, cash flow unavailable, financial health, sector leaders,
  turnaround, financial warning), sector medians (P/E, P/B, ROE, EPS), peer
  comparison, indicative fair-value band (sector median P/E × EPS and P/B ×
  BVPS; explicitly not a target), red flags, dividend/bonus history, history
  periods and raw statement metrics with source/period.
- Clean panel: Overview (rating scale/universe/15 modules/sector medians),
  Companies explorer, Finder Lists, Rankings, Company Detail; works at 1400px
  and 390px.

### Decision Board & client scanner menus (`#/intelligence/decision`)
- **Six rule-based states**: `STRONG_BUY_SETUP` (BUY WATCH, buy side, score
  ≥ 65, risk not High), `SWING_SUITABLE` (BUY/ACCUMULATION WATCH, buy side,
  score ≥ 45, risk not High), `WAIT`, `HIGH_RISK` (riskScore ≥ 70),
  `AVOID` (SELL/DISTRIBUTION/AVOID or sell side), `NO_SETUP`. Risk bands:
  < 40 Low, 40–69 Medium, ≥ 70 High, missing Unknown. Counts sum to the 285
  scored rows; risk counts are independent; `noTradeCount = HIGH_RISK + AVOID
  + NO_SETUP` and is documented on the page.
- **12 client menus**: AI Best Stocks, Best Swing Stocks, Smart Money Stocks,
  Low Risk Stocks, Strong Fundamental Stocks, Breakout Stocks, Pullback
  Stocks, Undervalued Stocks, High Momentum Stocks, Avoid / High Risk Stocks,
  Sector Leaders and All NEPSE Stock Scanner — clickable chips/cards with open
  chart and full company detail actions.
- **7 prediction/ranking lists** (Next-Session Watchlist, 3–10 Days Swing
  Candidates, Strongest 10, Weakest 10, Reversal Candidates, Breakout
  Candidates, Bonus Potential Ranking) explicitly labelled rule-based
  ranking, not a forecast.
- **Strategy priority** shows the client's ten proposed priorities
  (95…83) with the banner "proposed priority, not a proven win-rate ranking";
  real stored learning evidence is attached only to matching SMC, Wyckoff and
  RSI-divergence samples; other strategies stay priority-only.
- Severe performance fix: the board reuses the cached full-universe summaries
  instead of recomputing per-symbol details (cold first build 83s → ~10s
  after the overview; warm responses ~0.4s).

### Smart Money, Reversals & Supply/Demand (`#/intelligence/reversals`)
- **Smart Money Detection System — all 12 client items**: Unusual Volume,
  Price vs Volume Divergence, Accumulation Zone, Selling Pressure (labelled
  EOD proxy, not live order flow), Liquidity Sweep, Volume Breakout, Large
  Candle Detection, OB Retest, FVG Formation, Wyckoff Spring, SOS Confirmation
  and Relative Strength. Each returns detected/watch/absent with date, price,
  confidence, evidence and note.
- **Advanced Reversal Signal Engine — all 15 client items**: bullish/bearish
  early warning, failed breakdown/breakout reversal, selling/buying exhaustion,
  climax reversal, RSI+Volume reversal, MACD+Price reversal, trendline
  reversal, liquidity-sweep reversal, support-rejection reversal, divergence
  confirmation, market-structure reversal and failed-auction reversal.
- **Supply/Demand base patterns**: RBR, DBR, DBD and RBD with base range,
  prior leg, impulse index, bias and freshness, plus the AI Analysis table
  (10 rows), the 9-step summary chain (Stock → Strategy → Entry Zone → Stop →
  Targets → R:R → Score → Signal Status), and per-stock clues.

### Swing Trading Module (`#/intelligence/swing`)
- Plan geometry from the decision engine: entry/entry zone, stop, TP1/TP2/TP3,
  R:R, confidence and basis.
- **5 entry modes** (Early, Confirmation, Pullback, Breakout, Retest) with the
  active mode; **3 / 5 / 7 / 10-session horizons** with expiry date only when
  stored sessions exist, sessions remaining, status and note.
- Journal and trade-plan links via the existing pages (`#/journal`,
  `#/trade-plan`) and the explicit "manual journal only — no automatic order
  placement" note.

### Chart strategy overlays
- Added four client strategy confluences to the chart overlay:
  **Triple Bottom + FVG**, **FVG Institutional Pullback**, **OB + Demand
  (RBR)** and **Cup & Handle** (with bearish analogs where applicable).
- Draws the strategy label, entry/zone, stop, TP1/TP2/TP3, risk/reward bands
  and evidence labels (FVG, OB, BOS/CHoCH, liquidity, pattern, demand/supply)
  with the existing pill-collision leaders; RBR/DBR/DBD/RBD base-zone labels
  appear when the supply/demand or strategy overlay is active.
- "Strategy setups" toggle + separate "Strategy 1/N" cycle; defaults on only
  when ≥ 1 strategy is detected on a company chart; no-strategy charts stay
  quiet. Existing 0.9.4/0.9.5 Setup levels overlay, 1/N cycle, styles,
  fullscreen and saved zoom are preserved.
- Strategy stops tighten to the nearer FVG boundary/pattern extreme (0.25×ATR
  buffer) and sub-1R next-liquidity targets are skipped when a meaningful
  target exists; R-multiple projections fill TP2/TP3 so every detected plan
  shows a full TP1–TP3 ladder (e.g. ADBL Triple Bottom + FVG: entry 357.50,
  stop 341.89, TP1 394.40, TP2 412.14, TP3 435.56, R:R 2.36×).

### News & Market Intelligence (`#/intelligence/news`)
- `GET /api/intelligence/news` plus a 12-category panel: NEPSE Latest News,
  Company Announcements, Dividend News, AGM & Book Closure, Right Share,
  Bonus Share, IPO/FPO, Merger/Acquisition, NRB Notices, SEBON Notices, Sector
  News and Economic Calendar.
- Coverage is shown per category with count, date range, source, structured
  vs keyword badge and caveats. On the 2026-12-17 archive: 80 stored headlines,
  28,812 announcements, 2,400 dividend events, 2,483 AGM/book-closure events,
  328 right-share, 1,373 bonus mentions, 149 IPO/FPO, 583 M&A mentions, 179
  NRB and 29 SEBON keyword mentions, 32,736 sector-derived events, and the
  economic calendar is unavailable (no source stored).
- NRB/SEBON are explicitly keyword mentions only, not official notices.
  Invalid dates (e.g. `0001-11-30`) become Unknown with a reason; undated rows
  are not given a fake date. Company announcements are paginated/searchable,
  not silently truncated.

### AI Analysis Assistant (`#/intelligence/assistant`)
- Deterministic, rule-based — **not a chatbot or LLM**, no prediction/advice.
- 8 question chips: Today's strongest stocks (buy-side Decision Board rows
  only — Strong Buy Setup / Swing Suitable; sell setups excluded), Near
  Support (documented ±3% entry-zone proxy), Breakout Candidates, Accumulation,
  Best Fundamentals, High Risk, Swing 3–10 Day Candidates, Entry/SL/Targets.
- Company lookup + one-screen Company Report: market status/price, state and
  score, strategy and plan levels, entry zone, stop, targets, R:R, risk,
  Smart Money detections, fundamental rating/valuation/bonus capacity/flags,
  large-trade/broker-flow context, pressure proxy, alerts and chart links.

### Alerts / navigation / docs
- The new modules are linked from the AI Intelligence tabs, desktop nav,
  mobile More menu, global search and Dashboard tiles; `/intelligence/<tab>`
  routes accept `?symbol=NABIL`.
- Client feature checklist updated (`docs/CLIENT_FEATURES.md`).

## Verification
- `pnpm typecheck` passes all workspaces (including desktop).
- `pnpm -r test`: **659 tests pass** — analytics 445 (new fundamentals engine
  + smart-money/base/reversal/strategy/decision/news tests), API 107 (new
  fundamentals, decision, news endpoint tests), personal 58, store 20, core 14,
  providers 13, validation 2.
- `pnpm build:web` passes.
- Browser checks with live stored data (EOD 2026-12-17) at 1400×1000 and
  390×844: Fundamental (overview/companies/lists/rankings/NABIL detail),
  Decision Board, Reversals (NABIL), Swing (NABIL), News, Assistant and
  Company Report, plus chart overlays on SANIMA, ADBL and NABIL. Zero console
  exceptions and zero page-level horizontal overflow; unavailable/404/error
  states verified.
- `/api/intelligence/fundamentals` ~0.25 s warm; `/fundamental?symbol=NABIL`
  ~0.2 s cold / 5 ms warm; `/board` ~0.4 s warm; `/decision?symbol=NABIL`
  ~1.2 s cold / cached warm; `/news` ~2.7 s cold / cached warm.

## Not available / limits (stated in the UI)
- No cash-flow statement, management/governance dataset, multi-year statement
  history, analyst/forward estimates or DCF inputs: those modules remain
  partial/unavailable and never invent values.
- No live order book/depth, bid-ask spread, order walls/cancellation or
  real-time broker orders; Selling Pressure and pressure proxies are EOD
  proxies only.
- NRB/SEBON notices, merger/acquisition data, bonus announcements and
  economic calendar are not stored as structured official datasets — they are
  shown only as labelled keyword/derived matches or unavailable.
- Bonus "capacity" and valuation bands are derived rules, not bonus
  predictions, fair-value guarantees or targets.
- No trained news sentiment model, no real order execution; every order
  requires the user's manual confirmation outside the app.

## Downloads

| Asset | Size | SHA-256 |
|---|---:|---|
| `NEPSE-Terminal-0.9.7-x64-setup.exe` | 143,751,237 B | `7ffd9a82a09233b580d3ac4ad4bf7d82873b882b1bb07a6b3a7123b389548175` |
| `NEPSE-Terminal-0.9.7-standalone.apk` | 12,244,279 B | `a3c154f91fc92791f492b6e5baa28e077f407a72d85583af1ea0da43a0efc543` |
| `NEPSE-Terminal-0.9.7-mobile-pack.zip` | 11,433,168 B | `be6d740881a465b69f337a8989300a8c694bdb2a43cc50292c930264e5ec9597` |
