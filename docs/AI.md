# AI outlook (on-device model)

## What it is

The **Company → AI outlook** tab fits a small logistic-regression model to one
symbol's stored daily candles and reports the probability that the **next
session's close is higher than the last close**. Everything runs locally on the
same SQLite archive; no candidate data, personal data or request leaves the
machine.

It is deliberately **not** a price target, a buy/sell call or a promise. The
probability is shown next to the symbol's historical up-rate and the
majority-class baseline, and the model is labelled **weak** when it does not beat
them.

## Features (15, all causal)

At each session `i`, using only data up to and including `i`:

| Feature | Meaning |
|---|---|
| 1/5/10/20/60-session return | Recent momentum at several horizons |
| RSI 14 | `(RSI − 50) / 50` |
| MACD histogram | Histogram ÷ close × 100 |
| ATR % | ATR 14 ÷ close × 100 |
| Bollinger %B | Position inside the 20-session, 2σ bands |
| Volume ratio | Session volume ÷ prior 20-session average, capped at 5 |
| Trend stack | +1 when close > SMA20 > SMA50 > SMA200, −1 when the mirror holds, else 0 |
| 52-week position | Close inside the trailing 252-session high/low range |
| ADX 14 | ADX ÷ 100 |
| Gap | Open ÷ previous close − 1 |
| Distance from SMA 20 | Close ÷ SMA20 − 1 |

The label is `1` when `close[i+1] > close[i]`, else `0`. The horizon is
configurable; the default is one session.

**Causal check:** a test perturbs every candle after index `i` and asserts the
feature row at `i` is unchanged. No future data enters a past feature row.

## Model

- Standardise each feature on the training rows; clip the standardised value to
  ±4 standard deviations so a single outlier cannot dominate.
- L2-regularised logistic regression (λ = 1 by default), intercept unpenalised.
- Fit with Newton/IRLS (15 iterations max, tolerance 1e-6). A closed-form solve
  of the 16×16 Hessian keeps training fast enough to run inside a local request.
- Degenerate one-class data falls back to the base-rate intercept rather than
  producing a fake slope.

## Validation

- **Expanding-window walk-forward, five folds.** Each fold trains only on rows
  before its test chunk; no prediction uses its own future.
- Reported metrics:
  - **Accuracy** — threshold 0.5.
  - **Base rate** — the historical up-rate in the test folds.
  - **Majority baseline** — the larger of the up-rate and the down-rate. This is
    the score from always predicting one class; a model that cannot beat it has
    no demonstrated skill, even if its accuracy looks high.
  - **AUC** — 50 means no ranking ability.
  - **Brier score** and **log loss** — probability quality.
  - **Calibration bins** — mean predicted probability versus the actual up-rate
    in each decile.
- Reliability labels:
  - `insufficient` — fewer than 100 out-of-sample predictions.
  - `weak` — AUC below 55, or accuracy at or below the base rate / majority
    baseline.
  - `low` — at least 100 predictions but fewer than 300.
  - `good` — AUC ≥ 58 and accuracy at least 3 points above the majority
    baseline and 5 points above the base rate.
  - `moderate` — everything else.

## First run on the starter archive

These are **walk-forward** results, not in-sample fits:

| Symbol | Probability | Base rate | Accuracy | Majority baseline | AUC | Verdict |
|---|---:|---:|---:|---:|---:|---|
| NABIL | 45.2% | 41.6% | 57.1% | 59.2% | 52.7 | weak |
| SCB | 44.9% | 44.6% | 53.3% | 55.7% | 48.5 | weak |
| NTC | 48.1% | 45.2% | 52.9% | 54.5% | 51.2 | weak |
| NHPC | 37.1% | 37.8% | 61.0% | 62.0% | 53.0 | weak |
| PRSF | 22.7% | 50.2% | 57.8% | 52.0% | 62.0 | low (n=254) |
| TRH | 32.6% | 44.3% | 54.2% | 55.2% | 54.6 | weak |

A pooled cross-symbol test (60 liquid symbols, 30,000 recent rows, 80/20 time
split) gave accuracy 56.9% versus a 57.3% majority baseline and AUC 54.5 —
also weak.

A follow-up test added NEPSE index context to that pooled model: index 1/5/20-
session returns, whether the index is above its 50-session average, and index
volatility. AUC stayed at 54.5 and Brier worsened slightly (0.2441 → 0.2472), so
market context is not a free win and was not shipped as a claimed improvement.

**Conclusion:** next-day direction in NEPSE is close to a coin flip for this
feature set. The app says so instead of presenting the model as an oracle.

## Why there is no AI buy list yet

A ranked universe list is a recommendation-shaped object. With AUC around 52–55
and accuracy below the majority baseline, ranking would add false precision. The
gate is explicit:

> Do not surface a ranked AI list until the pooled walk-forward model beats the
> majority baseline by at least 3 points with AUC ≥ 56 on a held-out period.

Until then, the AI tab is an **explanation tool**: probability, base rate,
contributions, calibration and a reliability label — all visible.

## What would improve it

1. **Market context** — NEPSE index returns, trend and volatility aligned by
   date; sector breadth; relative strength. A stock's next-day direction is
   partly a market call.
2. **Event features** — book closure, dividend/bonus ex-dates and corporate
   announcements. These are known in advance and can move the next session.
3. **Better labels** — a 5- or 10-session direction may be less noisy than one
   session, but the first tests were not better; validate before switching.
4. **Pooled training with a proper time split** once more symbols and features
   are available, with the same majority-baseline gate.
5. **A nonlinear model** (small gradient-boosted trees) only after the linear
   baseline is beaten; otherwise the nonlinearity is overfitting.

## API

`GET /api/ai/outlook?symbol=NABIL&horizon=1`

Returns the outlook, the walk-forward metrics, feature contributions, the ATR
expected-range band and the reference geometry. The response is cached by the
store's data version so reopening the tab does not retrain.
