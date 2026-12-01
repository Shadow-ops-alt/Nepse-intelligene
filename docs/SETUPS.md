# Trade setups, scanner and alert settings

## What a setup is

A **setup** is a complete trade geometry derived from stored candles:

| Field | Meaning |
|---|---|
| System | SMC, ICT, Wyckoff, VSA, trendline, S/R, breakout/retest, candle+volume, divergence, chart pattern, momentum or confluence |
| Side | buy or sell |
| Entry | the price at which the setup becomes actionable |
| Stop | the invalidation level; risk per share = |entry − stop| |
| Targets | first target (usually 2R or the measured move) and a second 3.5R reference |
| Risk per share | rupee risk for one share |
| Reward per share | rupee reward to the first target for one share |
| Reward:risk | reward per share ÷ risk per share |
| Confidence | a 0–100 ranking of how much evidence agrees; not a probability |
| Status | triggered (price is at the level), waiting (price has not reached the level), confirmed (a pattern has broken out) |

These are geometric descriptions of past prices, not advice or a forecast.
Sell setups are research for exits or short-side study; NEPSE delivery has no
general short leg.

## Systems and what triggers them

- **SMC** — bullish/bearish order block retests, unfilled fair-value gaps,
  liquidity sweeps, BOS/CHoCH continuation and the dealing range.
- **ICT** — discount OTE long and premium OTE short inside the dealing range.
- **Wyckoff** — accumulation/markup buy, distribution/markdown sell, spring,
  upthrust and sign-of-strength/weakness events.
- **VSA** — stopping volume, spring, no supply, upthrust, no demand and tests.
- **Trendline** — the best-scoring support/resistance lines, a bullish candle
  with volume at support, a bearish candle at resistance, and broken-line
  retests.
- **Support/resistance and supply/demand** — a reaction at a clustered zone
  with above-average volume.
- **Breakout/retest** — a 20-session high/low break on volume, and a pullback
  to the breakout level within the next ten sessions.
- **Candlestick + volume** — a named bullish/bearish pattern at a level with
  at least 1.5× average volume.
- **Divergence** — RSI and MACD regular/hidden/exaggerated divergence.
- **Chart patterns** — W (double bottom), M (double top), head and shoulders,
  triangles, wedges, flags, cups and rounding patterns.
- **Momentum** — price above/below the SMA 20/50/200 stack with MACD and
  ten-session momentum agreeing.
- **Confluence** — at least three systems on the same side within five
  sessions; inherits the highest-confidence setup's geometry.

## Smarter trendlines and HH/HL

`smartTrendlines` scores every candidate line through same-side swing pairs in
the trailing 240 sessions. A line is ranked by touches, span, recency,
proximity to the current price and whether a close has broken it. Duplicates
within 0.8% collapse to the best line. The result is up to three supports and
three resistances with touch indexes, slope, distance and a `broken` flag.

`labeledSwings` labels consecutive swing highs as HH/LH and swing lows as HL/LL.
Both are exposed in the API and used by the trendline setups.

## Chart Pattern Scanner

The **Chart patterns** page scans the liquid universe for one best chart pattern
per symbol. It filters by pattern type (W/M, H&S, triangles, wedges, flags,
pennants, cups, rounding), side, confirmed/forming status, confidence and scan
depth. Each row shows the neckline, stop, two targets, reward:risk and the
pattern's bias/category. The reference card explains every pattern.

## Python exports

- **Single setup** — Company → Trade setups → Python research export writes the
  selected setup's geometry.
- **Backtest run** — Backtest → Trades → Python backtest export writes a
  self-contained script with the strategy, period, metrics, trade log, equity
  curve and an optional matplotlib chart. It reproduces the exact run; it does
  not re-detect signals, place orders or connect to a broker.

## Scanner vs Signal Desk

- **Signal Desk** — one ranked row per symbol, combining trend, pattern, SMC,
  divergence and volume into a single confluence score and one best setup.
- **Setup Scanner** — every individual setup from every enabled system, with
  its own geometry. It shows one best setup per system per symbol in the
  universe scan; the company **Trade setups** tab shows the unfiltered list.

## Auto / manual / off

Settings → **Signals & automation** controls each system:

- **Auto** — included in the Setup Scanner and in desktop setup alerts.
- **Manual** — visible in the Setup Scanner, but no automatic alert.
- **Off** — hidden from the scanner and alerts.

The same card holds the minimum confidence, minimum reward:risk, setup-alert
toggle and MCT mode. Settings are per-viewer and stored in localStorage.

## MCT

The client's “MCT” is interpreted as the **Market Cycle Tracker**:

- **Auto** — uses the Wyckoff phase read from stored candles.
- **Manual** — pins the phase selected in Settings.

It is displayed on the company **Trade setups** tab with an `MCT auto/manual`
badge.

## Alerts

The **Alert rules** tab can add a setup alert with:

- system (all or one),
- minimum confidence,
- minimum reward:risk,
- scope (watchlist, portfolio, both or all active equities).

`useAlerts` polls `/api/setups/scan?symbols=…` for the watchlist and portfolio
every five minutes and sends one desktop notification per setup. A setup fires
once per scan even if more than one rule matches. Automatic setup alerts are
skipped when **Setup notifications** is off or the system is not **Auto**.

## Python research export

The company Trade setups panel can download a `.py` file containing the selected
setup's entry, stop, targets, risk, reward and confidence. It is a research
export: it prints the geometry and places no orders, connects to no broker and
does not execute anything. The app has no Python runtime and does not automate
order placement.

## API

- `GET /api/setups?symbol=NABIL&minConfidence=0&minRiskReward=0&limit=40`
- `GET /api/setups/scan?limit=120&minConfidence=45&minRiskReward=1.2&maxSetups=200`
- `GET /api/setups/scan?symbols=NABIL,HDL&minConfidence=0&minRiskReward=0`

The scanner is cached by store data version and filter combination.

## Limits

- Confidence is a ranking of rules, not a probability; the AI tab is the only
  place with a calibrated probability, and it is labelled weak where it has not
  earned trust.
- Forming chart patterns can fail; a “waiting” setup is not a recommendation.
- Trendlines are fitted to pivots and can be fooled by a thin or noisy series.
- Free-edition data is end-of-day and unofficial; corporate-action gaps can
  distort older prices unless the adjusted view is used.
