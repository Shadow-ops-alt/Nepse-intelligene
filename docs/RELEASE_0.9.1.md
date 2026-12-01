# NEPSE Terminal 0.9.1

Release date: 1 December 2026
Desktop-only patch release. The mobile APK stays on 0.9.0; the new page is
desktop-only and is hidden on phones.

## Highlights

### Chart Pattern Scanner
- New **Chart patterns** page (`#/chart-patterns`) scans the liquid universe and
  shows one best chart pattern per symbol.
- Filters for all 20 pattern types, bullish/bearish side, confirmed breakout vs
  forming, minimum confidence and scan depth (120/200/300 symbols).
- Every row carries entry, stop, two targets, reward:risk, confidence, category
  and status. Clicking a symbol opens its chart.
- A **Pattern guide** button deep-links to the Learn page's chart-pattern tab
  (`#/learn/patterns`), and the page itself includes a quick reference for all
  20 patterns.
- Setups now carry `patternType`, so scanners and alerts can filter by the exact
  pattern instead of matching label text.

### Python backtest export
- Every backtest's Trades card now has **Python backtest export**.
- Downloads a self-contained `.py` report with the strategy, period, metrics,
  full trade log, equity curve, recomputed max drawdown and an optional
  matplotlib chart.
- The report is research output only: it re-detects no signals, places no
  orders and connects to no broker.
- The report header takes its version from the app package, so exported files
  are labelled with the build that produced them.

## Verification

- `pnpm typecheck` — all packages pass.
- `pnpm test` — **408 tests** pass (analytics 230, API 79).
- `pnpm build:web` and the Electron server bundle pass.
- Live archive scan: 80 symbols returned 75 chart patterns in ~0.9 s, every row
  with a pattern type (23 bull flags, 14 rising wedges, 12 double bottoms, …).
- Python export generated from a real NABIL chart-pattern run compiled with
  `py_compile` and reproduced the UI numbers: 25.35% return, −22.68% max
  drawdown, 1 trade.

## Known limits

- The Pattern Scanner is automatic pattern recognition, not matching shapes the
  client draws by hand.
- A forming pattern can fail; the measured move is a projection, not a target
  promise.
- The Python export does not execute trades or connect to a broker.
- Mobile 0.9.0 is unchanged: Signal desk, Setup scanner, Chart patterns and
  Backtest remain PC-only, and the phone continues to hide them.
