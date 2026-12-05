# NEPSE Terminal 0.9.2

Release date: 5 December 2026
Desktop starter archive: sessions through **2026-11-27**; the first automatic
update imports **2026-12-04** (476 companies, 538,357 candles, 377 quotes).
The mobile pack ships 2026-12-04 directly.

## Highlights

### Stocks Pro board
- A full market board for the liquid active universe: sector leadership strip
  with average move and relative volume, a market-intelligence banner naming
  the leading and weakest sectors, and a leading-companies strip.
- Positive / Mixed / Risk groups, symbol/company/sector search, A–Z / Z–A sort.
- One card per stock with price and change, OHLC and volume, sector, trend,
  signal score, setup type and horizon, target range, entry/stop/targets (or an
  ATR reference band when no qualified setup exists), R:R, confidence and tags.
- The legacy `/signals` route now opens the same board.

### Chart pattern search
- The Chart Pattern Scanner can search by company name, symbol or pattern name
  and limit results to patterns formed in the last 3, 5, 10 or 20 sessions.
- Every row shows the formation date, age in sessions, neckline, measured move,
  status and trade geometry. Works on the phone from the bundled pack snapshot.

### Pattern outlines on the chart
- When Chart patterns is on, the chart draws the latest detected pattern:
  pivot outlines for W/M/H/S, fitted boundaries for triangles and wedges,
  pole plus channel for flags, and a smooth curve for rounding and cup
  formations. Neckline and measured move stay dashed.
- Chart patterns is now enabled by default on company charts.
- Fixed fractional chart coordinates (they previously collapsed to x=0 and
  drew horizontal stripes) and only the latest pattern is overlaid to avoid
  clutter.

### RRG Studio and sector rotation
- **RRG Studio** for Sectors vs NEPSE, Stocks vs NEPSE and Stocks vs Sector:
  JdK-normalised RS-Ratio / RS-Momentum, four quadrants, weekly trails,
  headings, quadrant counts, breadth, rotation direction, regime and a
  how-to-read guide.
- **Sector rotation** page: rotation map, sector ranking by RS-Ratio, momentum,
  1-week change, rank change, quadrant migration, members and each sector's
  leading stock.
- Both pages work on the phone from the screener/company snapshots and include
  a clear derived-approximation note.

### Data page redesign
- The Data page now reads as one deliberate surface: a fetch pipeline
  (archive → market data → price import → profiles), last check/success, next
  check, dataset health, local database, source/provenance, operator commands
  and known limits.
- Clear failure and partial-success states, no dead ends, and the same layout
  on the phone. The mobile data-pack updater shows checking, downloading,
  verifying and installing progress with retry guidance.

### Data fetching reliability
- Archive and bulk datasets are imported **before** the slow company-details
  pass, so prices, quotes, floorsheet, news and IPOs become visible even when
  profiles take 10–25 minutes or fail.
- Details failures only add warnings; they no longer block or undo the market
  import. The single pre-refresh backup is taken before the first import.
- Refresh status now distinguishes success, partial and failed runs, with
  per-phase timings, stall detection, retry delay, first-import time and
  cache invalidation as soon as prices are imported.
- Archive fetching retries transient network/timeout/408/429/5xx failures with
  backoff, does not retry permanent 4xx errors, and keeps the cached-checkout
  fallback.
- The Data page shows a live four-step timeline, progress, last/next check,
  prices-visible time, last-import counts, dataset health and actionable
  errors. The mobile pack updater shows checking/downloading/verifying/
  installing progress with retry and version/session details.

### Mobile
- APK **0.9.2** includes the Stocks Pro board, pattern search, pattern outlines
  and the refreshed 2026-12-04 data pack.
- The pack includes the Stocks Pro board and the setup/pattern snapshot, so the
  new screens work offline.
- Automatic pack updates are live again: the release carries the stable and
  versioned manifests plus the pack zip.

## Verification

- `pnpm typecheck` — all packages pass.
- `pnpm test` — **455 tests** pass (analytics 258, personal 58, API 90).
- `pnpm build:web` and the Electron server bundle pass.
- Real refresh run: 476 companies, 538,357 candles, latest session 2026-12-04,
  0 bulk failures, 0 quarantined candles, pre-refresh backup written.
- Pack: 1,525 files, every SHA-256 verified, tamper detection passes.
- Browser QA: 143/143 desktop and mobile checks pass; RRG Studio and Sector Rotation were additionally rendered and checked at 390px and desktop widths.

## Known limits

- All market data is end-of-day and unofficial; live quotes are labelled.
- Signals are a transparent tally of technical rules and detected setups, not
  AI predictions or advice.
- Sell/risk cards are exit or study material; NEPSE delivery has no general
  short leg.
- The Python export is research output and never places orders.
- RRG weekly paths are reconstructed from the pack's 1W/2W/1M/3M/1Y
  returns (the free pack has no full candle history for every script); the
  pages state this. Sector indices are equal-weight member averages, and the
  NEPSE proxy is the cross-sectional median. Shikhar-style Top 10 / My picks /
  Watchlist scopes, the relative-MACD card and the play animation are not
  included.
