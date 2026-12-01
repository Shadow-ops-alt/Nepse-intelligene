import type { BacktestResult } from "../types";

/**
 * Builds a self-contained Python research report for one backtest run. The
 * script embeds the exact trade log, equity curve, strategy and metrics; it
 * does not re-detect signals, place orders, or connect to a broker.
 */
export function buildPythonBacktestScript(
  result: BacktestResult,
  rule: string,
): string {
  const literal = (value: unknown) =>
    JSON.stringify(value, null, 2)
      .replace(/\bnull\b/g, "None")
      .replace(/\btrue\b/g, "True")
      .replace(/\bfalse\b/g, "False");
  const trades = result.trades.map((trade) => ({
    symbol: trade.symbol,
    entry_date: trade.entryDate,
    entry_price: trade.entryPrice,
    exit_date: trade.exitDate,
    exit_price: trade.exitPrice,
    quantity: trade.quantity,
    net_profit: trade.netProfit,
    return_percent: trade.returnPercent,
    holding_days: trade.holdingDays,
    exit_reason: trade.exitReason,
    fees: trade.fees,
    cgt: trade.cgt,
  }));
  const equity = result.equityCurve.map((point) => [point.date, point.equity]);
  const escapedRule = rule.replaceAll("\\", "\\\\").replaceAll('"', '\\"');
  return `#!/usr/bin/env python3
"""NEPSE Terminal ${__APP_VERSION__} - Python research export.

This is a self-contained report of the exact backtest run. It reproduces the
trade log, equity curve and metrics for research. It does NOT re-detect
signals, place orders, or connect to a broker. Verify every result before
using it.

Strategy: ${result.strategy.kind}
Rule: ${escapedRule}
"""
import math
import sys

STRATEGY = ${literal(result.strategy)}
PERIOD = ${literal(result.period)}
METRICS = ${literal(result.metrics)}
TRADES = ${literal(trades)}
EQUITY = ${literal(equity)}


def max_drawdown(values):
    peak = -math.inf
    worst = 0.0
    for value in values:
        peak = max(peak, value)
        if peak > 0:
            worst = min(worst, value / peak - 1.0)
    return worst * 100.0


def plot_equity():
    try:
        import matplotlib.pyplot as plt
    except ImportError:
        print("matplotlib is not installed; skipping the chart.")
        return
    values = [point[1] for point in EQUITY]
    plt.figure(figsize=(10, 4))
    plt.plot(range(len(values)), values)
    plt.title(f"{STRATEGY['kind']} equity curve")
    plt.xlabel("Trading sessions")
    plt.ylabel("Equity (NPR)")
    plt.tight_layout()
    plt.show()


def main():
    print("NEPSE Terminal - Python research report")
    print(f"Strategy: {STRATEGY['kind']}")
    print(f"Period: {PERIOD['from']} -> {PERIOD['to']} ({PERIOD['sessions']} sessions)")
    print(f"Initial capital: {METRICS['initialCapital']:,.2f}")
    print(f"Final equity:    {METRICS['finalEquity']:,.2f}")
    print(f"Total return:    {METRICS['totalReturnPercent']:.2f}%")
    print(f"Max drawdown:    {METRICS['maxDrawdownPercent']:.2f}%")
    print(f"Win rate:        {METRICS['winRatePercent']}")
    print(f"Trades:          {METRICS['trades']}")
    print(f"Trade log:       {len(TRADES)} rows")
    values = [point[1] for point in EQUITY]
    if values:
        print(f"Computed max drawdown from equity: {max_drawdown(values):.2f}%")
    print("Research only. No order is placed and no broker is connected.")
    plot_equity()


if __name__ == "__main__":
    sys.exit(main())
`;
}

/** Triggers a browser download of the generated research report. */
export function downloadPythonBacktest(
  result: BacktestResult,
  rule: string,
): void {
  const script = buildPythonBacktestScript(result, rule);
  const blob = new Blob([script], { type: "text/x-python;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `nepse-backtest-${result.strategy.kind}.py`;
  anchor.click();
  URL.revokeObjectURL(url);
}
