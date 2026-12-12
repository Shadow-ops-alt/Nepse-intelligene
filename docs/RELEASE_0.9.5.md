# NEPSE Terminal 0.9.5

Release date: 12 December 2026

## Highlights

### Swing horizon is now 3–10 days
- The chart trade-level card, its legend tooltip and the setup cards all use a
  single **3–10 day swing** horizon instead of mixing 5–20, 10–30 and 5–15 day
  buckets.
- This matches the client's reference workflow: detect the latest actionable
  setup, then manage it as a short 3–10 day swing with entry, stop and
  TP1/TP2/TP3.
- The level geometry itself is unchanged: it is still derived from the stored
  pattern/setup, never from a time-based prediction.

## Verification
- `pnpm --filter @stock/analytics test` — 25 files, 267 tests passed.
- `pnpm --filter @stock/api test` — 11 files, 93 tests passed.
- `pnpm typecheck` and `pnpm build:web` pass.
- Browser check: NABIL and the NEPSE index show `3–10 day swing` in the trade
  result card, with no console errors or overflow.

## Downloads

The installer, APK and mobile pack are attached to this release. See the
SHA-256 values below after the assets are uploaded.
