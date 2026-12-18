# Client feature checklist

Status of every feature the client asked for (2026-11-14), where it lives in
the app, and what limits it. "Derived" means computed by the app from stored
data; "unofficial" means read from public pages or NEPSE's internal web
endpoints without a licence. Nothing is mocked: a feature whose data the
sources do not publish is shown as unavailable with the reason.

Legend: ✅ done · 🟡 partial (works, with a stated data limit) · ⛔ blocked by data

## Charts and drawing

| Feature | Status | Where | Notes |
|---|---|---|---|
| NEPSE chart (zoom fixed) | ✅ | Market → NEPSE Index | Wheel/pinch/drag zoom now persists; "Reset zoom" and axis double-click reset it. Cause was the chart being rebuilt on every mouse move. |
| Drawing tools like TradingView | ✅ | Company and index charts | Trend line, ray, extended line, horizontal line/ray, vertical line, cross line, rectangle/zone, ellipse, triangle, parallel channel, Fib retracement, Fib extension, Fib channel, pitchfork, arrow, polyline, freehand brush, measure, text; colours, magnet snap, undo (Ctrl Z), delete, hide, clear. Saved per symbol. |
| SMA / EMA | ✅ | Chart → Indicators | SMA 20/50/200, EMA 9/20/21. |
| Ichimoku | ✅ | Chart → Indicators | Conversion, base, spans (plotted 26 ahead within stored range), lagging span. |
| OBV, Bollinger bands | ✅ | Chart → Indicators | OBV in its own pane. |
| ADX, Parabolic SAR | ✅ | Chart → Indicators | ADX with +DI/−DI and a 25 guide; PSAR dots coloured by trend. |
| Supertrend | ✅ | Chart → Indicators | (10, 3), coloured by direction. |
| RSI, MACD | ✅ | Chart → panes | RSI with 30/50/70 guides. |

## Technical signals and screens

| Feature | Status | Where | Notes |
|---|---|---|---|
| Candlestick signal (name) | ✅ | Market, Company (markers + history), Screener | 26 named patterns with prior-trend context. The Company → Candlestick patterns tab groups every pattern by one, two or three candles, shows a diagram and description for each, and marks the ones seen in the last 120 sessions. |
| Multi-candle pattern zones | ✅ | Company chart → Pattern zones | Shades the two or three candles that together form each detected engulfing, harami, tweezer, star or three-candle pattern (most recent 12). The chart legend also reports the span beside each marker. |
| Support zone / resistance zone | ✅ | Chart → Auto analysis → S/R zones | Clustered swing highs/lows within 1.5%, with touch counts. |
| Trend line area (support, resistance) | ✅ | Chart → Auto analysis → Auto trendlines | Rising support / falling resistance from the last two swing pivots; broken lines dashed. Manual trend lines via drawing tools. |
| Swing high / swing low | ✅ | Chart → Auto analysis | 5/5 fractal pivots. |
| Market structure (BOS, CHoCH, fractals) | ✅ | Chart → Auto analysis; Signals | Close through the last confirmed swing; first break in a trend is BOS, a break against it is CHoCH. |
| Divergence signals | ✅ | Chart → Auto analysis; Signals | Regular, hidden and exaggerated divergence on RSI and 13 other oscillators (see Advanced analysis below). |
| Supply & demand zones | ✅ | Chart → Auto analysis | Tight base followed by a ≥1.5×ATR impulse; fresh vs tested. |
| Volume breakout | ✅ | Screener preset, Signals, alert rule | Close above the prior 20-session high on ≥1.5× average volume. |
| Company breakout and volume | ✅ | Screener (breakout, volume spike, 3-day volume) | |
| 3-day volume analysis | ✅ | Screener "3d vol ×", preset "3-day volume ×1.5" | Last 3 sessions vs the prior average 3-session volume, plus 3-day price change and up-days. |
| Indicator buy/sell | ✅ | Company → Signal tally; Screener "Signal" | Transparent bullish/bearish count of standard rules; labelled as not advice. |
| RSI 30–50 stocks + alert on crossing 30 and 50 | ✅ | Signals & alerts → RSI 30–50 zone; alert rules | Both cross alerts are on by default for all active equities, with desktop notifications. |
| MACD cross stocks | ✅ | Screener preset, Signals, alert rule | |
| EMA cross stocks | ✅ | Screener preset, Signals, alert rule | EMA 9 / EMA 21. |
| Supertrend cross stocks | ✅ | Screener preset, Signals, alert rule | |
| 52-week high / low | ✅ | Screener presets, Signals, Company range bar | Trailing 365 calendar days (no longer "last 252 rows"). |
| Up trend / down trend / sideways | ✅ | Screener presets | SMA 20/50/200 stacking. |
| Trending stocks (1 and 2 weeks) | ✅ | Screener presets "Trending 1W/2W" | Calendar 7/14-day returns with volume confirmation. |
| Volatile stocks 2% / 3% | ✅ | Screener presets | Average absolute daily move over 20 sessions. |
| Low / mid / high / large cap | 🟡 | Screener "Market cap" | Percentile classes (Large top 10%, High next 20%, Mid next 30%, Low bottom 40%). Needs company profiles (shares outstanding/market cap) from automatic updates. |

## Alerts and assistant

| Feature | Status | Where | Notes |
|---|---|---|---|
| Stock alerts (smart assistant) | ✅ | Signals & alerts | Rule-based smart brief (market, holdings, watchlist, confluence of signals, RSI recoveries, breakouts, 52-week extremes), alert inbox with unread badge and desktop notifications, editable rules, price alerts (live LTP when available). Deterministic rules — no prediction. |

## Live market

| Feature | Status | Where | Notes |
|---|---|---|---|
| Live market view / live LTP | ✅ (unofficial) | Live market | nepalstock.com internal endpoints via the nepseman-api token method, with the public ShareSansar live-trading table as fallback when nepalstock.com is blocked. On Android the fallback is served by the app's local server, so no PC is needed. Labelled LIVE · unofficial, never stored as history. |
| Market depth | 🟡 | Live market → Depth | Wired; field mapping unconfirmed until a trading session. |
| Intraday candles (1m–1h, current session) | ✅ (session-only) | Company → Price, Market → NEPSE index | Latest-session points from NEPSE's own graph endpoint (unofficial, UNVERIFIED), resampled to 1m, 2m, 3m, 5m, 10m, 15m, 30m and 1h, with newer live samples appended while the chart is open. The source is sparse: many bars share one price and volume is unpublished, so it cannot match a full exchange trade tape. Never written to EOD history. `1D` shows the stored end-of-day series plus a provisional candle for the current session from the live feed (unverified, not stored); the provisional bar disappears once the official close is available. |

## Fundamentals and company data

| Feature | Status | Where | Notes |
|---|---|---|---|
| Fundamental desk | ✅ | Fundamentals (Alt 5) | Screen all companies: EPS, P/E, book value, P/B, ROE, ROA, NPL, diluted EPS, dividend/bonus %, market cap and cap class; presets (value, quality, high dividend, banks NPL<2%); CSV export. Key ratios from Merolagani, quarterly statement from ShareSansar; derived values marked "d". |
| Company financial detail | 🟡 | Company → Company detail | Profile, displayed ratios and quarterly figures as published; not full audited statements. |
| All-fundamentals compare desk | ✅ | Fundamentals → Screen all / Sector medians | Sector medians show how many companies each covers. |
| Manual compare of two companies (EPS, ROE, ROA, P/E, P/B, NPL, diluted EPS) | ✅ | Fundamentals → Compare | 2–4 companies side by side, best value starred by direction, period history, 5-year dividends and price returns. ROE/ROA/NPL/diluted EPS come from the latest quarterly statement (mainly banks and financials); "—" where a company does not publish them. |
| Monthly / yearly report (5 years) | 🟡 | Company → Seasonality; Fundamentals → Compare | Monthly and yearly price returns over 5+ years (derived). Audited 5-year financial reports are not published. |
| More company information | 🟡 | Company → Company detail | Every profile field the sources publish (shares, paid-up, market cap, listing/operation dates, registrar, contacts), dividends/rights, events, news, floorsheet. |
| Full financial statements (ROE, ROA, NPL, diluted EPS) | 🟡 | Company → Company detail → Fundamentals | The latest quarterly statement as displayed (balance sheet, P&L and key metrics incl. ROE, ROA, NPL, diluted EPS) is stored and shown; multi-year audited statements and cash-flow statements are not published. Note: Merolagani EPS can be part-year (quarter), which inflates P/E — the page shows the period. |
| Audited 5-year fundamentals | ⛔ | — | Not published by the free sources. |

## Sectors, floorsheet and brokers

| Feature | Status | Where | Notes |
|---|---|---|---|
| Sector name / sector company names | ✅ | Sectors; Companies | |
| Sector volume, 1-week volume by sector | ✅ | Sectors | Sum of members' last 5 sessions. |
| 1-week volume by stock | ✅ | Sectors | |
| Broker buy/sell (stock bought by brokers) | 🟡 | Floorsheet → Brokers / Stock by broker | From the stored floorsheet days only. |
| Broker holdings | ⛔ (estimate shown) | Floorsheet → Broker holding (estimate) | Actual broker/CDS holdings are not published; the app shows net flow over stored days, labelled as an estimate. |
| Bulk transactions | ✅ | Floorsheet → Bulk transactions | Trades ≥ Rs 1 crore (adjustable) or ≥ 10,000 units. |
| 3-day top buy stocks | 🟡 | Floorsheet → 3-day top buy | The free page publishes only the latest day; history accumulates one day per automatic update while the app is open. The page states how many days were used. |

## Events, IPO and news

| Feature | Status | Where | Notes |
|---|---|---|---|
| Upcoming IPO / FPO / right / auction | ✅ | Events | From the ShareSansar issue pipeline (203 issues). |
| Right share history, dividends, AGM | ✅ | Events; Company → Dividends & rights | |
| Lock-in periods | 🟡 | Events → Lock-in | Compiled from announcements; no dedicated published dataset. |
| Merger & acquisition | 🟡 | Events → Mergers & acquisitions | Compiled from announcements, news and merged/delisted securities; not a complete M&A history. |
| High dividend stocks (5 years) | 🟡 | Fundamentals presets; Company dividends | Uses the dividend history the pages display. |
| Mutual-fund investment stocks | ⛔ | — | Fund portfolio holdings are published only as PDFs; fund NAVs are available. |
| NEPSE news (company) | ✅ | Events → News; Company → Events & news | Market headlines and company news/announcements with links. |

## Tools

| Feature | Status | Where | Notes |
|---|---|---|---|
| Share calculator | ✅ | Calculator | Buy cost, sell proceeds with CGT, breakeven, WACC, bonus/right adjusted price, dividend yield and tax. Rates editable; confirm current SEBON/broker rates before relying on them. |

## Advanced analysis

| Feature | Status | Where | Notes |
|---|---|---|---|
| Extended indicator library | ✅ | Chart → Indicators | Adds VWAP, Keltner, Donchian, CCI, MFI, Williams %R, Awesome Oscillator, momentum, ROC, Chaikin MF, RVI, Stoch RSI, Stochastic, relative volume and Fibonacci levels to the existing MA/EMA/RSI/MACD/Bollinger/ATR/OBV/Ichimoku/PSAR/Supertrend/ADX set. |
| Multi-indicator divergence | ✅ | Chart → Auto analysis → Divergence; Signals & alerts | Regular, hidden and exaggerated divergence on RSI, MACD, MACD histogram, Stochastic, Stoch RSI, CCI, MFI, Williams %R, Awesome Oscillator, momentum, ROC, CMF, RVI and OBV. MACD divergence also emits an alert event and has a default alert rule. |
| VWAP and Heikin Ashi screens | ✅ | Screener → Price levels & patterns; Company → Price → Candles/Heikin/Line | Above/below rolling 20-session VWAP and at least three consecutive bullish/bearish Heikin Ashi candles, with the stock name in every row. The company chart can render Candles, Heikin Ashi or a Line view. |
| Chart pattern recognition | ✅ | Company → Chart patterns; Chart → Auto analysis → Chart patterns | Double/triple top and bottom, head and shoulders (and inverse), ascending/descending/symmetrical triangle, rising/falling wedge, broadening, bull/bear flag and pennant, cup and handle (and inverse), rounding top/bottom — fitted to confirmed fractal pivots with neckline, measured move, status and confidence. When Chart patterns is on, the chart draws the latest pattern: the pivot outline for W/M/H&S, fitted upper and lower boundaries for triangles and wedges, pole plus channel for flags, a curved outline for rounding and cup formations, and the neckline and measured move. Only the latest pattern is overlaid so the chart stays readable. |
| Automatic trade levels on the chart | ✅ | Company chart; NEPSE index chart; Chart → Setup levels | Auto-detects the latest actionable setup and draws entry, stop-loss, TP1/TP2/TP3, a red risk band and green reward band, purple demand / red supply zones, and evidence callouts for liquidity sweeps, BOS/CHoCH, FVG and order blocks. Labels are pills with collision leaders, and a trade-result card shows Entry, Exit/Open/Waiting, points, percent, target-hit check, horizon and EMA/RSI confirmation. `Setup levels` toggles the overlay; `1/N` cycles the detected setups. Pattern outlines follow the active plan instead of a different formation. All levels are geometry from stored EOD candles — not a forecast or advice. |
| SMC / ICT structure | ✅ | Company → Smart money; Chart → Auto analysis → SMC / ICT | Order blocks, fair-value gaps, equal-high/low liquidity pools, sweeps, BOS/CHoCH, dealing range with premium/discount and OTE bands. |
| Volume profile | ✅ | Chart → Indicators → Volume profile | POC, VAH, VAL, 70% value area and HVN/LVN bins from the trailing 120 sessions. |
| VSA and Wyckoff | ✅ | Company → Smart money; chart legend | Stopping volume, climactic volume, no-demand, no-supply, upthrust, spring, test, absorption; a coarse accumulation/markup/distribution/markdown phase. |
| Trading-system guides | ✅ | Learn | SMC, ICT, Wyckoff, Volume Profile, VSA, Turtle, mean reversion, pairs, market neutral, momentum factor, ML, plus the five price-action systems and the 25-indicator glossary. |
| Signal desk and ranked scanner | ✅ | Signal desk | Scans the liquid part of the stored universe, ranks by a transparent confluence score (trend, structure, chart pattern, SMC zone/sweep, divergence, VSA, Wyckoff, momentum and volume), and shows entry/stop/target with distance from the last close. Hard gates: minimum 5-session average turnover, at least four recent market sessions, and a corporate-action flag. A “near entry” filter shows setups within 3%. Historical expectancy now covers every setup kind: the exact label where it has a confirmed sample, otherwise a clearly labelled system-wide fallback. Low-sample and system-wide readings are marked. |
| Setup scanner and trade setups | ✅ | Setup scanner; Chart patterns; Company → Trade setups | Every individual setup from SMC/ICT, order block, FVG, sweep, Wyckoff, VSA, trendline, S/R, supply-demand, breakout/retest, candle+volume, RSI/MACD divergence, chart patterns, momentum and confluence — with side, entry, stop, two targets, risk per share, reward per share, reward:risk, confidence and status. Filters for system, side, status, watchlist/all, confidence and R:R. A dedicated Chart Pattern Scanner filters W/M/H&S, triangles, wedges, flags and cups by pattern type and confirmed/forming status. The company tab adds a position-size calculator and a Python research export (no orders, no broker). |
| Technical screens | ✅ | Screens | Fifteen daily screens in four groups — golden/death cross, above all MAs, strong ADX uptrend, Ichimoku bullish, RSI oversold/overbought, MACD bullish, stochastic oversold cross, oversold bounce, momentum breakout, pullback in uptrend, strong buy/sell consensus and bullish candle pattern — with live match counts and a filtered company list. |
| Stocks Pro board | ✅ | Stocks Pro | A calm signal board: a one-line market summary naming the leading and weakest sectors, horizontal Positive / Mixed / Risk chips, a scrollable sector-chip row, search and a collapsed sort control, and one card per liquid active equity. Cards show price, trend, setup, entry/stop/T1/T2, R:R, tags and rule-based metric pills (signal, accumulation, distribution, smart money, breakout, RSI) plus sector-strength and Wyckoff-phase pills; OHLC and setup reasoning are collapsed. One primary action per card: Open chart. |
| Signal cards | ✅ | Signals (/signals) | The strongest rule-based positive and risk setup per liquid name, one card per direction, with entry, stop, two targets, risk per share, R:R, confidence, the signal tally, the geometric target band, tags and a collapsible setup-notes section. Horizontal filters and a search box stay out of the way until needed. |
| Key level breakout | ✅ | Key levels | Classic floor pivots from the previous session: resistance breakouts and support breakdowns with the cleared R1–R3 / S1–S3 level, distance and volume surge. |
| Smart auto trendlines and HH/HL | ✅ | Company → Trade setups; Chart | Trendlines score every candidate line through same-side swing pairs by touches, span, recency, proximity and breaks; up to three supports and three resistances. Swing labels mark HH/HL and LH/LL. |
| Setup alerts and auto/manual settings | ✅ | Signals & alerts → Alert rules; Settings → Signals & automation | Setup rules by system, confidence, reward:risk and scope. Each system is Auto (scans + alerts), Manual (scanner only) or Off (hidden). Setup notifications poll the watchlist/portfolio every five minutes. |
| MCT — Market Cycle Tracker | ✅ | Settings; Company → Trade setups | Auto follows the Wyckoff phase; manual pins the phase. Shown with an auto/manual badge on the setups tab. |
| Heikin Ashi and line charts | ✅ | Company → Price → Candles/Heikin/Line | Heikin Ashi is derived causally from stored OHLC; line mode uses the same close series. Volume is unchanged. |
| Smart search and Explore | ✅ | Topbar search; Explore | Token, synonym and fuzzy search over pages, features, indicators, patterns, systems and companies. Explore indexes every feature with links; searches like “smc”, “fvg”, “w pattern”, “rsi divergence” or “mct” resolve. |
| Dashboard and navigation | ✅ | Dashboard; Android APK 0.9.2 | A grouped, tile-first dashboard for desktop and phone: a NEPSE index strip, a factual market-today summary with one primary action (Open Stocks Pro), and sections for Signals & screens, Market & sectors, Events & research, with a collapsed More tools section. Counts are derived from the stored screener snapshot. The phone bottom bar is five primary items plus More (Home, Market, Stocks, Screens, Levels, More); More opens a bottom sheet with Signals, RRG, Sector rotation, Events, Watchlist, Portfolio, Alerts, Data pack and Settings, plus the full menu. Technical screens, Stocks Pro, Signals, Key levels and RRG work from the pack offline. |
| Adjusted prices around corporate actions | ✅ | Company → Price → Adjusted; Signal desk flags | Adjusts bars strictly before each stored ex-date (including the book-closure-derived ex-dates) and reports how many actions were applied and how many lacked an ex-date. The adjusted series is derived, never stored. The Signal desk flags symbols whose actions have no ex-date. |
| Higher-timeframe structure | ✅ | Company → Higher timeframe | Weekly (calendar-week aggregation; NEPSE now trades Monday–Friday) and monthly trend, RSI, ATR and the latest BOS/CHoCH, built from stored daily candles, plus an alignment badge against the daily trend. NEPSE has no 4H session, so weekly is the SMC higher timeframe. |
| Setup history and expectancy | ✅ | Company → Signal history; Signal desk | Every system's historical signals with 5/10/20-session directional win rate, average return, MFE/MAE, sample size and a 95% Wilson interval, filterable by direction. The desk attaches the same history to each ranked setup instead of only pattern rows. |
| Backtest each trading system | ✅ | Backtest | Adds chart-pattern breakout, SMC/ICT, VSA, price-action BOS/CHoCH, Turtle 55/20, momentum (MACD) and mean-reversion (RSI) to buy-and-hold, SMA/EMA cross, RSI, MACD and breakout. Long/flat only, with the existing fee, CGT and corporate-action gates. |

| Python backtest export | ✅ | Backtest → Trades | Downloads a self-contained `.py` report of the exact run: strategy, period, metrics, trade log, equity curve and an optional matplotlib chart. It places no orders and connects to no broker. |
| AI prediction and analysis | 🟡 | Company → AI outlook | On-device logistic model of next-session direction over 15 causal price/volume features. Shows the probability next to the historical base rate and majority-class baseline, walk-forward accuracy, AUC, Brier score, log loss, calibration bins, an ATR expected-range band and the feature contributions that moved the probability. First runs are weak on most symbols (AUC ~52–55) and the UI labels them weak; there is no ranked AI buy list until the pooled model beats the majority baseline with AUC ≥ 56. No data leaves the machine. |

**Caveat:** chart patterns, SMC zones and Wyckoff phases are geometric readings of
past candles. A “forming” pattern can fail, measured moves are projections, and
none of it is a forecast or recommendation.

## AI Intelligence, order flow, alerts and pattern library (0.9.6)

| Feature | Status | Where | Notes |
|---|---|---|---|
| AI Intelligence hub | ✅ | AI Intelligence (`#/intelligence`) | Rule-based NEPSE AI PRO overview: EOD buy/sell pressure proxy, order imbalance, smart-money state, market psychology, breadth, index, price-volume relationship, signals, early warnings and sector rotation. Explicit basis strip: stored EOD data, no live order book/depth, not advice. |
| Today's AI Top Stocks | ✅ | AI Intelligence → Top Stocks | 25 ranked stocks by a transparent Trade Quality Score; status Strong/Watch/ Risk/Avoid; verdict BUY/ACCUMULATION/NEUTRAL/DISTRIBUTION/SELL/AVOID; strategy, entry, stop, TP1/TP2/TP3 (R-multiple projection fills TP3 when a setup has two targets), R:R, RSI, volume ratio, smart-money/accumulation/distribution/breakout pills, fundamental and risk scores, reasons. |
| Stock AI detail and 12-question checklist | ✅ | AI Intelligence → Stock Detail; `#/intelligence/stock/SYMBOL` | Verdict/score reasons; pressure proxy, volume vs average, large trade; fundamental score with P/E, P/B, ROE, ROA, EPS; all 10 risk categories (Unknown where no stored input); 12-point buy checklist; conclusion bullets; trade plan and 3–10 day horizon; invalidation condition; valuation band; price/volume; sector comparison; alerts; unavailable list. |
| AI risk radar | ✅ | AI Intelligence → Risk | Top-stock risk ranking (High ≥ 70, Medium 40–69, Low < 40) and selected-symbol detail across fundamental, debt/financial, technical, smart money, market, promoter/insider, news/regulatory, volatility/crash, liquidity/supply and valuation. Missing categories stay Unknown and are never treated as Low. |
| AI learning / self-improvement | ✅ | AI Intelligence → Learning | Real stored setup outcomes only (chart patterns, SMC order blocks/sweeps, VSA, Wyckoff, RSI divergence); sample count, win rate and average forward return; < 8 samples shows "insufficient sample" with no number; overlap and no-guarantee caveats. |
| Order flow & corporate scanner | ✅ | Order flow (`#/order-flow`) | EOD pressure proxy, market pulse, 18-system availability matrix (computed proxy / stored data / not available), stock detail with floorsheet large trades and broker activity, order-flow alerts, 1,069-row corporate/IPO scanner with type/upcoming/30-day/search filters, NAV-only funds tab, explicit unavailable list (depth, bid/ask, walls, cancellation, holdings, delivery %). |
| Expanded alerts | ✅ | Signals & alerts (`#/alerts`) | Intelligence rule kind (trade, corporate, fundamental, risk, psychology, order-flow categories; scope; tone; watchlist/portfolio/all), 66-type client catalogue, Intelligence feed tab, 19 enabled defaults with existing RSI 30/50 preserved, v3 rule migration. Alerts are current stored conditions with session dates, not live push events. |
| Auto watchlists | ✅ | Auto watchlists (`#/auto-watchlists`); AI Intelligence → Watchlists | 22 generated lists: Best BUY/SELL, Breakout, Accumulation, 3–10 day Swing, Fundamental, Dividend, Bonus, High Risk, Recovery and sector-wise. Search/family filters, collapsed long lists, add-to-local-watchlist, open chart. |
| Pattern library expansion | ✅ | Pattern library (`#/pattern-library`) | 45 detected chart patterns (20 existing + Rectangle, Asc/ Desc channel, High tight flag, Flat base, Three weeks tight, V top/bottom, Diamond top/bottom, Asc/Desc broadening wedge, Right-angled broadening, Big W/M, Three rising valleys/falling peaks, Measured move, Island reversal) plus 5 gap types (breakaway, runaway, exhaustion, gap up, gap down; opt-in for the auto overlay). 53-entry catalogue; 8 named patterns honestly marked Not detected yet. New patterns feed the 0.9.4 chart trade-level overlay. |
| Honest data limits | ✅ | Basis strips, Unknown badges, unavailable disclosures, release notes | No live order book/depth, top-5 bid/ask, spread, order walls, order cancellation, real-time broker order flow, promoter/insider or institutional/mutual-fund holdings, delivery %, live sentiment or trained news sentiment. No bonus forecast model, Elliott/harmonic/VCP/volume-footprint engine; no free-form chat assistant. |

## AI PRO 2 — Fundamental Engine, Decision Board, Reversals, Swing, News, Assistant (0.9.7)

| Feature | Status | Where | Notes |
|---|---|---|---|
| Fundamental Master Engine | ✅ / 🟡 | AI Intelligence → Fundamental (`#/intelligence/fundamental`); `/api/intelligence/fundamentals`, `/fundamental?symbol=` | 285 active equities, 269 latest-quarter statements, 118 FY pairs. Rating scale 90–100 Excellent … 0–39 Very Weak + Unrated coverage gate. 15 modules with honest status: statement (partial), profitability, growth (FY pairs only), balance sheet, cash flow (unavailable — no statement stored), dividend/bonus capacity (derived capacity, not forecast), valuation (sector-multiple indicative band, not a target), sector-wise + medians, management/governance (unavailable), MOAT (partial proxy), red flags, peer comparison, ranking/scoring, growth outlook (derived, not prediction), stock finder. 15 Finder lists + 10 ranking systems in client order, with reasons where partial/unavailable. |
| Decision Board and six states | ✅ | AI Intelligence → Decision Board (`#/intelligence/decision`); `/api/intelligence/board` | STRONG_BUY_SETUP / SWING_SUITABLE / WAIT / HIGH_RISK / AVOID / NO_SETUP over all 285 active equities; counts sum to rows; risk bands <40 Low, 40–69 Medium, ≥70 High, Unknown; documented no-trade formula. 12 client menus, 7 rule-based prediction/ranking lists (labelled not a forecast), the 10 client strategy priorities with fixed proposed priorities and the disclaimer "not a proven win-rate ranking"; stored learning evidence only for SMC/Wyckoff/RSI-divergence. |
| Smart Money / Reversals / Supply-Demand | ✅ | AI Intelligence → Reversals (`#/intelligence/reversals`); `/api/intelligence/decision?symbol=` | All 12 client Smart Money detections, all 15 Advanced Reversal signals, RBR/DBR/DBD/RBD base patterns with range/bias/freshness, 10-row AI Analysis table and 9-step summary chain; absent/watch/confirmed statuses with evidence and notes. Selling pressure is an EOD proxy, not live order flow. |
| Swing Trading Module (3–10 days) | ✅ | AI Intelligence → Swing (`#/intelligence/swing`) | Entry/zone, stop, TP1–3, R:R, confidence; 5 entry modes (early/confirmation/pullback/breakout/retest); 3/5/7/10-session horizons with expiry only from stored sessions, sessions remaining and status; journal/trade-plan links via existing pages; manual journal only, no automatic order. |
| Chart strategy overlays | ✅ | Company chart → Options → Strategy setups | Triple Bottom + FVG, FVG Institutional Pullback, OB + Demand (RBR), Cup & Handle (plus bearish analogs); entry/zone, stop, TP1–3, risk/reward bands and FVG/OB/BOS/CHoCH/liquidity/pattern/supply-demand evidence labels; RBR/DBR/DBD/RBD zone labels; separate Strategy 1/N cycle; existing Setup levels overlay preserved. Stops tightened to nearer FVG/pattern boundary and R-multiple targets complete TP1–3. |
| News & Market Intelligence | ✅ / 🟡 | AI Intelligence → News (`#/intelligence/news`); `/api/intelligence/news` | 12 client categories with count/date range/source/coverage badges and caveats: stored headlines, company announcements (paginated), dividends, AGM/book closure, right share, bonus keywords, IPO/FPO, M&A keywords, NRB/SEBON keyword mentions (not official notices), derived sector news; Economic Calendar is unavailable (no stored source). Invalid dates become Unknown with reason. |
| AI Analysis Assistant | ✅ | AI Intelligence → Assistant (`#/intelligence/assistant`) | Deterministic question chips (strongest buy-side stocks, near support ±3% entry-zone proxy, breakout, accumulation, best fundamentals, high risk, swing 3–10 days, entry/SL/targets) and a one-screen Company Report (market status, plan, risk, smart money, fundamentals/valuation/bonus capacity, large trades/pressure proxy, alerts, chart links). Not a chatbot/LLM, not a prediction or advice. |
| Data limits for this batch | ✅ | Basis strips, Unknown badges, unavailable disclosures, release notes | No cash-flow statement, management/governance data, multi-year statement history, forward estimates; no live depth/bid-ask/order-book/order cancellation; no structured official NRB/SEBON notices, M&A or economic calendar; no trained news sentiment; bonus/valuation are derived capacity/proxies, never forecasts. No order is ever placed automatically. |

## Keeping the client's work low

- Automatic updates refresh the public data on launch and after the NEPSE close
  (15:10 NPT), retrying until that session is published, while the app is
  running. A packaged install registers a login item and starts in the tray, so
  closing the window does not stop the check. The client never runs a command
  or copies CSV files. Every import is preceded by a `pre-refresh-*.db` backup
  (newest five kept) and impossible candle rows are quarantined before they can
  enter the store.
- Manual CSV import is an offline fallback only.
- Alerts arrive as desktop notifications; the smart brief summarises a session on one page.
- Screener presets turn each requested screen into one click; every table exports to CSV.
- Every number shows its source, as-of time and whether it is unofficial or derived.
