# NEPSE Terminal 0.8.0

Release date: 29 November 2026
Starter data: sessions through **2026-11-27** — 471 companies, 508,465 candles,
361 quotes, 332 fundamentals and 204 corporate-action snapshots.

## Highlights

### Signal Desk
- New ranked scanner over the liquid universe with a transparent confluence
  score: trend, BOS/CHoCH, chart pattern, SMC order block/sweep, divergence,
  VSA, Wyckoff, weekly/monthly trend, momentum and volume.
- Hard gates for minimum turnover, stale symbols and corporate-action flags.
- Entry, stop, target, reward:risk and distance from the last close, with a
  “near entry” filter.
- Historical expectancy for every setup kind, using the exact label where a
  confirmed sample exists and a clearly labelled system-wide fallback otherwise.
  Low samples are marked; the majority-class baseline is shown so accuracy is
  not mistaken for skill.

### Analysis and charts
- 15 new studies/overlays: VWAP, Keltner, Donchian, CCI, MFI, Williams %R,
  Awesome Oscillator, momentum, ROC, Chaikin MF, RVI, Stoch RSI, relative
  volume, Fibonacci levels and volume profile.
- Divergence on RSI, MACD, MACD histogram, Stochastic, Stoch RSI, CCI, MFI,
  Williams %R, AO, momentum, ROC, CMF, RVI and OBV, with regular, hidden and
  exaggerated types.
- 20 chart patterns fitted to confirmed pivots, with neckline, measured move,
  status and confidence.
- SMC/ICT order blocks, fair-value gaps, liquidity pools and sweeps, dealing
  range, premium/discount and OTE.
- VSA signals and a Wyckoff phase read.
- Company → **Adjusted** price chart using stored ex-dates, plus a
  **Higher timeframe** card for weekly/monthly structure.
- New **Learn** page: trading systems, price action, pattern cards, indicator
  glossary, ICT/SMC dictionary, divergence guide and AI model explanation.

### Backtest and expectancy
- New backtest strategies: `chartPattern`, `smc`, `vsa`, `priceAction`,
  `turtle`, `momentum` and `meanReversion`, long/flat with the existing fee,
  CGT and corporate-action gates.
- Company → **Signal history** with 5/10/20-session win rate, average return,
  MFE/MAE, sample size and a 95% Wilson interval, filterable by direction.

### AI outlook
- On-device logistic model over 15 causal features, with expanding-window
  walk-forward metrics, base rate, majority baseline, AUC, Brier, log loss and
  calibration.
- Expected ATR range, reference geometry and feature contributions.
- The first model is **weak** on next-day direction (AUC ~52–55 on most names).
  The app labels it weak and does not publish a ranked AI buy list until the
  pooled model beats the majority baseline with AUC ≥ 56.

### Automatic data
- Market-aware schedule: launch catch-up, the 15:10 NPT close and post-close
  retries until the session is published. NEPSE’s current Monday–Friday calendar
  is shared with the importer.
- Packaged installs register a login item and run in the tray, so closing the
  window does not stop the refresh (`NEPSE_AUTO_LAUNCH=0` opts out).
- A daily `pre-refresh-*.db` backup (newest five kept) before the first import.
- Candle quarantine for future dates, broken OHLC/volume, non-positive prices
  and duplicate session dates; rejected rows go to `reports/quarantine-*.csv`.

## Upgrade notes

- The Windows installer replaces the 0.7.0 build. The client database at
  `%APPDATA%\NEPSE Terminal\personal.db` is never overwritten; the bundled
  starter database is unpacked only on first launch.
- The installer is unsigned, so Windows SmartScreen will warn about an unknown
  publisher.
- The mobile APK remains 0.7.0 on the v0.7.0 release. Its pack updater now
  compares `build`, `latestSession` and `generatedAt` instead of only `version`,
  and the pack is published under the stable manifest name
  `NEPSE-Terminal-mobile-pack.json`. The rebuilt APK uses a new debug
  certificate, so existing installs must be uninstalled once before installing
  it.

## Verification

- `pnpm typecheck` — all packages.
- `pnpm test` — 392 tests across 40 files.
- `pnpm build:web` and `pnpm --filter @stock/desktop electron:server`.
- Starter database verifier: 471 companies, 508,465 candles, latest
  2026-11-27T09:15:00.000Z, integrity `ok`.

## Known limitations

- The AI model has no demonstrated daily-direction edge yet; it is an
  explanation tool, not a ranked recommendation engine.
- NEPSE public holidays are not in a calendar; the post-close retry window
  simply finds no session and moves to the next trading day.
- Web requests still use a 12-hour cache rather than conditional ETag
  requests; source-level health and run history are not yet shown.
- Free Edition data is unofficial, terms-unverified and must not be
  redistributed as a licensed dataset.
