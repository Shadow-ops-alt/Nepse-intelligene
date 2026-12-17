# NEPSE Terminal 0.9.6

Release date: 17 December 2026

Desktop starter archive: sessions through **2026-11-27**; the first automatic
update imports the current stored session (2026-12-17 on the build machine).
The mobile pack ships 2026-12-17 directly.

This release adds the client's rule-based **AI Intelligence** workspace, an
honest EOD order-flow/broker/corporate scanner, expanded alerts and
auto-watchlists, and a 45-pattern library. The free feed has no live order
book, depth, bid/ask, order cancellation or real-time broker order data — those
are shown as **Unavailable**, never invented. Everything else is derived from
stored EOD candles, volume, floorsheet, broker flows, fundamentals and
corporate actions. It is not a forecast or advice.

## Highlights

### AI Intelligence hub (`#/intelligence`)
- **Overview — NEPSE AI PRO**: EOD Buy/Sell pressure proxy (0–100; close
  location in the session range 60%, volume vs 20-session average 25%, day
  direction 15%), Order Imbalance, Smart Money state, Market Psychology
  (breadth/RSI/volatility rule), breadth, NEPSE index, Price–volume
  relationship, market signal chips, early warnings and sector rotation
  (avg change, strength, quadrant).
- **Top Stocks 25**: Trade Quality Score (weighted evidence minus risk
  penalty) with status Strong/Watch/Risk/Avoid and verdict BUY WATCH /
  ACCUMULATION WATCH / NEUTRAL / DISTRIBUTION WATCH / SELL WATCH / AVOID,
  strategy, entry, stop, TP1/TP2/TP3 (a labelled R-multiple projection fills
  TP3 when a setup carries only two targets), R:R, RSI, volume ratio,
  smart-money/accumulation/distribution/breakout pills, fundamental and risk
  scores. Filters by status and sector; click for Stock Detail.
- **Stock Detail**: symbol search and quick pick; verdict and score reasons;
  buy/sell pressure, imbalance, volume vs average and large-trade read;
  fundamental score/rating with P/E, P/B, ROE, ROA, EPS and period; all 10
  risk categories (fundamental, debt/financial, technical, smart money,
  market, promoter/insider, news/regulatory, volatility/crash,
  liquidity/supply, valuation — Unknown where the feed has no input); the
  client's 12-point buy checklist (yes/no/unknown); conclusion bullets;
  trade plan with holding horizon 3–10 days; invalidation ("setup cancelled
  when…"); valuation band; price/volume; sector comparison; alerts and
  unavailable list.
- **Watchlists**: 22 auto-generated lists (Best BUY, Best SELL, Breakout,
  Accumulation, 3–10 day Swing, Fundamental, Dividend, Bonus, High Risk,
  Recovery and sector-wise). Long lists collapse to 12 symbols.
- **Risk**: top-stock risk ranking and the selected symbol's 10-category
  breakdown, with Unknown kept visible and sorted last.
- **Learning**: realised setup outcomes only — strategy sample, win rate and
  average forward return; fewer than 8 samples shows "insufficient sample"
  instead of a number. States that overlapping signals are not independent.
- Routes: `#/intelligence`, `#/intelligence/top`, `#/intelligence/stock/SYMBOL`,
  `#/intelligence/watchlists`, `#/intelligence/risk`, `#/intelligence/learning`;
  added to desktop nav, mobile More menu, global search and Dashboard tiles.

### Order flow, broker & corporate scanner (`#/order-flow`)
- **NEPSE AI PRO — EOD order-flow proxy**: pressure, imbalance, market pulse,
  price–volume conclusion, signals and early warnings with an explicit
  "not live order book or depth" basis strip.
- **Order-flow systems matrix**: the client's systems split into *computed
  proxy*, *stored data* and *not available in the free feed* — e.g. volume
  spike, large orders (floorsheet), smart-money footprint and breakout/
  exhaustion heuristics; order-book depth, spread, walls, cancellation,
  volume/cumulative delta and absorption are explicitly unavailable.
- **Stock detail**: pressure, volume, large trades from the latest stored
  floorsheet (≥2% of session turnover, minimum NPR 50,000), broker activity,
  risk categories and alerts.
- **Alerts**: intelligence feed grouped by category with proxy wording.
- **Corporates & IPO**: 1,069 stored corporate action/event rows with search,
  type and Upcoming / Next 30 days filters; bonus, cash dividend, right,
  AGM/SGM, book closure and IPO pipeline, noting fields the feed does not
  store.
- **Funds & ownership**: stored mutual-fund NAV rows only; holdings,
  promoter/insider and institutional holdings and delivery % are unavailable.

### Alerts expansion (`#/alerts`)
- New **Intelligence** rule kind consuming `/api/intelligence`,
  persisted with a v3 migration that preserves existing rules.
- Alert families: trade (BUY/SELL setup, swing 3–10 days, TP1/TP2/TP3,
  stop, trailing/partial), corporate (bonus, cash dividend, right, AGM,
  book closure and related events), fundamental changes, risk and early
  warnings, market psychology (panic/fear/greed) and EOD order-flow proxy.
- 66-type alert catalogue and rule editor (category, type, tone, scope,
  watchlist/portfolio/all), an Intelligence tab in the feed and 19 sensible
  enabled defaults (existing RSI 30/50 rules remain enabled).
- All intelligence alerts are current conditions from stored data with their
  stored session date — no fake push timestamps.

### Auto watchlists (`#/auto-watchlists`)
- Rule-generated lists from `/api/intelligence`, with counts, search, family
  filter, show-all collapse, symbol -> Stock Detail and add-to-local-watchlist
  (`POST /api/watchlist`). Unavailable state when the endpoint is absent.

### Chart pattern library (`#/pattern-library`)
- **45 detected chart patterns**: the previous 20 plus Rectangle (range box),
  Ascending/Descending channel, High tight flag, Flat base, Three weeks
  tight, V top/bottom, Diamond top/bottom, Ascending/Descending broadening
  wedge, Right-angled ascending/descending broadening, Big W/M, Three rising
  valleys / Three falling peaks, Measured move and Island reversal.
- **Gap detection**: Breakaway gap, Runaway gap, Exhaustion gap, Gap up and
  Gap down classified by prior trend, volume and location, with fill state.
  Gaps are opt-in for `detectChartPatterns`; the chart overlay is not flooded
  by gap events.
- **Catalogue**: 53 client-named entries with category, bias, description and
  how detected. Eight are marked "Not detected yet": Pipe bottom/top, Horn
  bottom/top, Dead cat bounce, Complex head-and-shoulders, Adam and Eve
  double bottom and double top.
- New non-gap patterns automatically participate in the 0.9.4 chart
  trade-level overlay (entry, stop, TP1–TP3, risk/reward zones).
- Page: company selector, detected pattern cards (status, bias, neckline
  entry, stop, target, confidence, description, target ladder), gap events
  and the filterable catalogue.

### Backend
- `GET /api/intelligence` and `GET /api/intelligence/stock?symbol=`
  (cached by provider/data version); `docs/INTELLIGENCE_CONTRACT.md` defines
  the response, nullability, Unknown rules and unavailable list.
- Learning uses real stored setup-history samples (up to four liquid symbols)
  and never invents a win rate.
- Alert types aligned with the client catalogue (`trade-buy`, `trade-tp1-hit`,
  `trade-stop-hit`, `cash-dividend`, `bonus-share`, `risk-high`, …).

## Verification
- `pnpm typecheck` passes; `pnpm -r test` passes **530** tests (analytics 328,
  API 95, personal 58, store 20, core 14, providers 13, validation 2).
- `pnpm build:web` passes.
- Browser checks with real stored data at 1400 px and 390 px: AI Intelligence
  Overview, Top Stocks, Stock Detail, Watchlists, Risk, Learning; Order Flow
  Market, Stock detail, Alerts, Corporates & IPO, Funds; Auto watchlists;
  Alerts (including Intelligence tab); Pattern library; Dashboard. No
  horizontal overflow, no console exceptions; unavailable states verified.
- `/api/intelligence` ~67 KB / ~0.06 s warm; `/api/intelligence/stock` ~10 KB /
  ~0.005 s warm on the test archive.

## Not included / unavailable (stated in the UI)
- Live order book and depth, top-5 bid/ask, bid-ask spread, order walls,
  order cancellation/withdrawal, real-time broker order flow, promoter/insider
  holdings, institutional/mutual-fund holdings, delivery %, live sentiment and
  trained news sentiment.
- A bonus-prediction forecast model (only stored bonus history/actions are
  shown; no probability is invented).
- Elliott-wave counts, harmonic patterns (Gartley/Butterfly/Bat/Crab), VCP
  and volume-footprint engines; the eight pattern names listed above.
- A free-form chat assistant: Stock Detail answers the client's questions
  through deterministic fields (setup, entry, stop, targets, volume, smart
  money, fundamentals, risk, valuation, invalidation, 3–10 day horizon).
- These scores and levels are rule-based geometry/statistics over stored EOD
  data, not predictions or investment advice.

## Downloads

| Asset | Size | SHA-256 |
|---|---:|---|
| `NEPSE-Terminal-0.9.6-x64-setup.exe` | 143,626,434 B | `bce83d5f33162a9bcf91a56a93f3e213185dec6f67bc20ffd91ea048c75c5c8f` |
| `NEPSE-Terminal-0.9.6-standalone.apk` | 12,162,359 B | `d1a845ee3a45718200fe9a41067fb6b6d843c5cab54791b237846298d87932db` |
| `NEPSE-Terminal-0.9.6-mobile-pack.zip` | 11,431,858 B | `8874bb4a22f51378ea26538e570586fca853e774d4812983a237101c9465b26b` |
