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

| Asset | Size | SHA-256 |
|---|---:|---|
| `NEPSE-Terminal-0.9.5-x64-setup.exe` | 143,530,147 B | `56cc773bfd6a988d815a5e4b2eb486def531d01c951cfc73a7c3525f7008eb77` |
| `NEPSE-Terminal-0.9.5-standalone.apk` | 12,125,342 B | `83b4d46f3e0ee2d21c92dd5d0d7c5be76f88b4efb1ae110dec778d2cb2cbbac6` |
| `NEPSE-Terminal-0.9.5-mobile-pack.zip` | 11,460,313 B | `0551c7d18eb160624edb7ec11721af7105c1dbae6d73fc79eef405a1b3f35ab3` |
