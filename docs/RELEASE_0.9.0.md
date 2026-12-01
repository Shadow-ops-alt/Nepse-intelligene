# NEPSE Terminal 0.9.0

Release date: 1 December 2026
Starter data: sessions through **2026-11-27** — 471 companies, 508,465 candles,
361 quotes, 332 fundamentals and 204 corporate-action snapshots.

## Highlights

### Setup engine and scanner
- A unified setup engine with side, entry, stop, two targets, **risk per share**,
  **reward per share**, reward:risk, confidence and status.
- Systems: SMC order blocks, FVG, liquidity sweeps, BOS/CHoCH; ICT premium/
  discount/OTE; Wyckoff; VSA; smart trendlines; support/resistance and
  supply/demand; breakout/breakdown/retest; candlestick+volume; RSI/MACD
  divergence; chart patterns (W/M/H&S); momentum; and confluence when three or
  more systems agree.
- New **Setup scanner** page with system, side, status, watchlist/all,
  confidence and R:R filters.
- Company → **Trade setups** tab with all setups for the symbol, a position-size
  calculator, and a Python research export (no orders, no broker).

### Smarter trendlines and market structure
- Trendlines now score every same-side swing pair by touches, span, recency,
  proximity and breaks, returning up to three supports and three resistances.
- Swing labels mark **HH / HL / LH / LL**.

### Alerts and settings
- Setup alert rules by system, confidence, R:R and scope; watchlist/portfolio
  polling every five minutes.
- Settings → **Signals & automation**: per-system **Auto / Manual / Off**,
  confidence and R:R gates, setup notifications, and MCT mode.
- MACD divergence now emits a signal event and has a default alert rule.
- MCT is interpreted as the **Market Cycle Tracker**: auto follows the Wyckoff
  phase; manual pins a phase.

### Chart and scan additions
- Company chart: **Candles / Heikin Ashi / Line**.
- Screener: **Above VWAP**, **Below VWAP**, **Heikin bullish streak** and
  **Heikin bearish streak** presets.
- Double top/bottom labels now show **(M)** / **(W)**.

### Discoverability
- Smart search now covers pages, features, indicators, patterns, systems,
  settings and companies with token, synonym and fuzzy matching.
- New **Explore** page indexes every feature with links.
- Topbar search prompt is now “Search pages, stocks, features…”.
- New nav items: Setup scanner and Explore.

### Mobile
- APK **0.9.0** built with the same debug certificate as the 0.7.0 APK, so
  current phone installs can update in place.
- The Company **Trade setups** tab computes locally from the bundled candles and
  works offline.
- PC-only pages that the mobile LocalServer cannot serve (Signal desk, Setup
  scanner, Backtest) are hidden and redirected on the phone; the AI outlook tab
  is hidden.
- The pack was regenerated from the 2026-11-27 data and includes the new
  VWAP/Heikin screener fields.

## Verification

- `pnpm typecheck` — all packages pass.
- `pnpm test` — **408 tests / 41 files** pass (analytics 230, API 79).
- `pnpm build:web` and the Electron server bundle pass.
- Real archive: 40-symbol setup scan in **520 ms**, one best setup per system
  per symbol, no duplicate geometry.
- APK: versionCode 900, versionName 0.9.0, same debug certificate as the 0.7.0
  APK.

## Known limits

- Setup confidence is a rule-ranking, not a probability. The AI tab is the only
  calibrated probability and is labelled weak where it has not earned trust.
- Sell setups are research for exits or short-side study; NEPSE delivery has no
  general short leg.
- “Chart draw scanner” is implemented as chart-pattern scanning, not scanning
  the client’s own manual drawings.
- The Python export is research output; it does not execute or connect to a
  broker.
- Alerts run while the app is open; holiday calendar and conditional HTTP
  requests remain future work.
- Free Edition data is unofficial, terms-unverified and must not be
  redistributed as a licensed dataset.
