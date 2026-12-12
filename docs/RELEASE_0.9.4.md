# NEPSE Terminal 0.9.4

Release date: 12 December 2026

## Highlights

### Auto trade levels on every company chart
- Each company chart — and the NEPSE index chart when a setup exists — now
  detects the latest actionable setup and draws the trade on the price axis:
  **entry**, **stop-loss**, **target 1 / exit**, **TP2** and **TP3**.
- A translucent **red risk zone** runs from entry to stop; a translucent
  **green reward zone** runs from entry to target. Both extend to the right
  edge so the geometry stays visible while price moves.
- Labels carry the price and distance from entry, e.g.
  `Entry 292.50`, `Stop 277.35 (-5.2%)`, `Target 322.80 (+10.4%)`.
- Bullish and bearish setups are direction-aware: bottoms, inverse shoulders,
  bull flags and demand blocks put stop below and target above; tops,
  shoulders, bear flags and supply blocks do the reverse.
- Levels come from real detected geometry — neckline, measured move, order
  block / FVG zone, setup-engine entry/stop/targets and an ATR buffer — never
  from invented numbers. A failed or stale setup draws nothing.
- A `Setup levels` chart control hides the overlay or cycles through the
  actionable setups for that company. Company charts default to the most
  recent, highest-confidence setup so the chart stays readable.

### Smart-money read
- `smartMoneyRead` adds an evidence level plus the nearest structural demand
  (buy) and supply (sell) targets and zones, with an ATR fallback when no
  structure exists. The company page and chart overlay use the same numbers.

### Coverage
- Chart patterns: double/triple top and bottom, head and shoulders (and
  inverse), ascending/descending/symmetrical triangle, rising/falling wedge,
  broadening triangle, bull/bear flag and pennant, cup and handle (and
  inverse), rounding top/bottom.
- Setup systems: SMC/ICT order blocks, fair-value gaps, BOS/CHoCH, liquidity
  sweeps, premium/discount OTE, Wyckoff, VSA, trendlines, support/resistance,
  supply/demand, breakout/retest, candle+volume, divergence, momentum and
  confluence.
- Not yet detected as named chart patterns: rectangles/range boxes, diamonds,
  island reversals, three-drives, harmonic patterns, Elliott-wave counts, VCP
  contractions, breakaway/runaway/exhaustion gap classification, and
  volume-profile setups. Channels are covered indirectly through the trendline
  engine. These are the next pattern-library increment; the overlay already
  draws levels for every setup the app does detect.

## Verification
- `pnpm -r test`: 467 tests pass (analytics 267, API 93, personal 58, store
  20, core 14, providers 13, validation 2).
- `pnpm typecheck` and `pnpm build:web` pass.
- Desktop and 390px mobile screenshots for bullish, bearish, target-hit and
  no-setup companies, plus the NEPSE index; no label pile-up, no console
  errors, no horizontal overflow. The overlay survives Candles/Hollow/Heikin/
  Bars/Line/Area, dark mode and fullscreen.

## Limits
- These are geometric levels from stored end-of-day prices, not predictions or
  investment advice. A measured move is the textbook objective, not a promise.
- Pattern detection uses confirmed fractal pivots; forming patterns can
  repaint as new sessions arrive.
- The free unofficial feed and unsigned development builds remain as before.

## Downloads

| Asset | Size | SHA-256 |
|---|---:|---|
| `NEPSE-Terminal-0.9.4-x64-setup.exe` | 143,530,382 B | `4569cddf3c6fae9c2900e754440eddc7ea6af337884c9b9ad565f717fba9adc4` |
| `NEPSE-Terminal-0.9.4-standalone.apk` | 12,125,342 B | `a68c5af3b0459eae99e382d044914fa24d4bdea2f5e46fe3afad40bd356895cc` |
| `NEPSE-Terminal-0.9.4-mobile-pack.zip` | 11,460,381 B | `fa5fe25d09691c30e63c3ed39d516626f4faefff4e5de2fd457098f4ac99bafc` |
