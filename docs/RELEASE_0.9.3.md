# NEPSE Terminal 0.9.3

Release date: 5 December 2026

Desktop starter archive: sessions through **2026-11-27**; the first automatic
update imports **2026-12-04**. The mobile pack ships 2026-12-04 directly.

## Highlights

### Chart workspace
- **Chart styles**: Candles, Hollow candles, Heikin Ashi, Bars, Line and Area
  from one picker. Drawings, indicators, patterns and the OHLC legend follow
  the selected style.
- **Fullscreen chart** with Escape to exit, so the chart can use the whole
  window (and the whole phone screen in landscape).
- **Logarithmic price scale**, legend show/hide, and **Save image** (JPEG) for
  any chart, not only when the journal snapshot hook is present.
- **Indicator search** inside the overlays/panes panel. The panel keeps every
  existing overlay and study, including SMC/ICT, VWAP, Bollinger, Ichimoku,
  Keltner, Donchian, volume profile, divergence oscillators and the rest.
- **Pattern outlines** and **Smart money** are now one-click toggles in the
  chart Options menu. Company charts open with the latest pattern outline and
  no candle-pattern label cloud, so the price action stays readable.
- Existing drawing tools remain: trend/ray/extended lines, horizontal and
  vertical lines, channels, rectangles, ellipses, Fib retracement/extension/
  channel, pitchfork, brush, measure, text, magnet snapping, undo, delete,
  hide and clear.

### Stocks Pro: smart-money read
- Every card now carries the same rule-based metric row as the reference
  board: **Rule signal, Accumulation, Distribution, Smart money, Breakout,
  RSI**, plus **PUMP / DUMP / Support / Base** flags when the stored session
  triggers them.
- **Sector strength** and **Wyckoff-style phase** pills sit beside the sector
  name. The sector strip also exposes a 0–100 strength roll-up.
- **52-week high/low** and the close's position in that range are shown on the
  card.
- The setup is presented as a visible trade ladder (entry, upside scenarios,
  downside/stop, R:R, confidence, ATR) instead of being hidden in a details
  block.
- The board sorts Positive first, then Mixed, then Risk, with score ordering
  inside each group. The legend explains the three groups and states plainly
  that the read is rule-based, not advice.
- The smart-money label is intentionally **Rule signal**, not “AI signal”:
  every value is a transparent count of stored price/volume rules.

### Mobile
- The dashboard and mobile shell were rebuilt around the AskNepse-style
  market hub: a compact summary, sector strip, movers and a cleaner bottom
  navigation. Congested cards, charts and signal rows were re-spaced for
  one-hand use.
- Charts inherit the new style picker, fullscreen mode, log scale, legend
  toggle, indicator search and pattern/SMC toggles from the same web build.
- The mobile pack still carries the Stocks Pro board and setup/pattern
  snapshot for offline use.

### Data and reliability
- The 0.9.2 data pipeline remains: archive + bulk import before the slow
  company-details pass, partial-success reporting, per-phase timings, retry
  backoff and cache invalidation as soon as prices land.
- This release ships the current data pack and stable/versioned manifests so
  the phone updater keeps working.

## Verification
- `pnpm -r test`: 458 tests pass (analytics 258, API 93, personal 58, store
  20, core 14, providers 13, validation 2).
- `pnpm -r typecheck` passes.
- `pnpm build:web` succeeds.
- Browser checks cover desktop and a 390×844 mobile viewport for the chart
  style picker, fullscreen mode, Stocks Pro pills and the board's responsive
  layout.

## Limits
- All signals, phases and smart-money values are descriptions of stored
  end-of-day prices and volume. They are not predictions, AI probabilities or
  investment advice.
- “Smart money” counts detected order blocks, liquidity sweeps, BOS/CHoCH,
  fair-value gaps and unusual volume; it does not identify real institutions.
- Chart patterns are fitted from fractal pivots and can repaint as new
  sessions arrive. A forming pattern is not a confirmed pattern.
- The Windows installer and Android APK are unsigned development builds; the
  data source is the free unofficial feed.

## Downloads

| Asset | Size | SHA-256 |
|---|---:|---|
| `NEPSE-Terminal-0.9.3-x64-setup.exe` | 143,523,478 B | `a8e649a75086277ce83af320eacce89bea5f85886b45fa7241af3a77161ab41a` |
| `NEPSE-Terminal-0.9.3-standalone.apk` | 12,207,262 B | `aed2e6da36e325c46f24793322cc5414adb41857250cd97f9e88ab86e8c11b60` |
| `NEPSE-Terminal-0.9.3-mobile-pack.zip` | 11,553,922 B | `7181f3d78435208f551404fe96b35796b66d3cb169a552974676caa2e01659da` |
