import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  REVERSAL_SIGNAL_IDS,
  REVERSAL_SIGNAL_LABELS,
  detectReversalSignals,
  summarizeReversalSignals,
  type ReversalSignal,
  type ReversalSignalId,
} from "./reversalSignals";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(
  index: number,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 1000,
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${dayString(index)}T15:00:00+05:45`,
    open,
    high,
    low,
    close,
    volume,
    adjusted: false,
  };
}

function flat(
  count: number,
  price = 100,
  wick = 0.5,
  start = 0,
  volume = 1000,
): Candle[] {
  return Array.from({ length: count }, (_, k) =>
    bar(start + k, price, price + wick, price - wick, price, volume),
  );
}

function ramp(
  count: number,
  from: number,
  to: number,
  start = 0,
  wick = 0.2,
  volume = 1000,
): Candle[] {
  const out: Candle[] = [];
  for (let k = 0; k < count; k += 1) {
    const open = from + ((to - from) * k) / count;
    const close = from + ((to - from) * (k + 1)) / count;
    out.push(
      bar(
        start + k,
        open,
        Math.max(open, close) + wick,
        Math.min(open, close) - wick,
        close,
        volume,
      ),
    );
  }
  return out;
}

function path(
  points: Array<[number, number]>,
  wick = 0.4,
  volume = 1000,
): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      const price = y0 + ((y1 - y0) * step) / steps;
      out.push(bar(out.length, price, price + wick, price - wick, price, volume));
    }
  }
  return out;
}

function pick(
  signals: readonly ReversalSignal[],
  id: ReversalSignalId,
): ReversalSignal {
  const found = signals.find((signal) => signal.id === id);
  if (!found) throw new Error(`missing signal ${id}`);
  return found;
}

function expectPositive(
  candles: readonly Candle[],
  id: ReversalSignalId,
  expected: { status: "confirmed" | "watch"; bias: "bullish" | "bearish" },
): ReversalSignal {
  const signal = pick(detectReversalSignals(candles), id);
  expect(signal.status).toBe(expected.status);
  expect(signal.bias).toBe(expected.bias);
  expect(signal.index).not.toBeNull();
  expect(signal.date).not.toBeNull();
  expect(signal.price).not.toBeNull();
  expect(signal.confidence).not.toBeNull();
  expect(signal.triggers.length).toBeGreaterThanOrEqual(1);
  return signal;
}

describe("advanced reversal signals", () => {
  it("exports exactly the 15 client ids in order with labels", () => {
    expect([...REVERSAL_SIGNAL_IDS]).toEqual([
      "bullish-reversal-early-warning",
      "bearish-reversal-early-warning",
      "failed-breakdown-reversal",
      "failed-breakout-reversal",
      "selling-exhaustion",
      "buying-exhaustion",
      "climax-reversal",
      "rsi-volume-reversal",
      "macd-price-reversal",
      "trendline-reversal",
      "liquidity-sweep-reversal",
      "support-rejection-reversal",
      "divergence-confirmation",
      "market-structure-reversal",
      "failed-auction-reversal",
    ]);
    for (const id of REVERSAL_SIGNAL_IDS) {
      expect(REVERSAL_SIGNAL_LABELS[id].length).toBeGreaterThan(3);
    }
  });

  it("returns all 15 as none with nulls when candles are insufficient or flat", () => {
    for (const candles of [flat(10), flat(60)]) {
      const signals = detectReversalSignals(candles);
      expect(signals.map((signal) => signal.id)).toEqual([...REVERSAL_SIGNAL_IDS]);
      for (const signal of signals) {
        expect(signal.status).toBe("none");
        expect(signal.bias).toBe("neutral");
        expect(signal.index).toBeNull();
        expect(signal.date).toBeNull();
        expect(signal.price).toBeNull();
        expect(signal.confidence).toBeNull();
        expect(signal.triggers).toEqual([]);
        expect(signal.note.length).toBeGreaterThan(5);
      }
      expect(summarizeReversalSignals(signals)).toEqual({ confirmed: 0, watch: 0 });
    }
  });

  it("never uses prediction, guarantee or sure-shot wording", () => {
    const candles = [...flat(30, 100, 0.4), ...ramp(12, 100, 88, 30, 0.3), ...ramp(6, 88, 95, 42, 0.3, 1800)];
    const signals = detectReversalSignals(candles);
    expect(JSON.stringify(signals)).not.toMatch(/predict|guarant|sure shot/i);
  });

  it("confirms bullish and bearish early warnings only with multiple inputs", () => {
    const bullish = [
      ...ramp(39, 120, 100, 0, 0.2),
      bar(39, 100, 103.2, 99.7, 102.5, 2500),
    ];
    const bull = expectPositive(bullish, "bullish-reversal-early-warning", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(bull.index).toBe(39);
    expect(bull.triggers.length).toBeGreaterThanOrEqual(4);
    expect(bull.triggers.join(" | ")).toMatch(/oversold/);

    const bearish = [
      ...ramp(39, 100, 120, 0, 0.2),
      bar(39, 120, 120.3, 116.8, 117.5, 2500),
    ];
    const bear = expectPositive(bearish, "bearish-reversal-early-warning", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(bear.triggers.join(" | ")).toMatch(/overbought/);

    // Oversold in a decline with no bullish turn is only a watch.
    const watchOnly = ramp(30, 120, 100, 0, 0.2);
    const watch = expectPositive(watchOnly, "bullish-reversal-early-warning", {
      status: "watch",
      bias: "bullish",
    });
    expect(watch.status).toBe("watch");
  });

  it("detects failed breakdown and failed breakout reversals, but keeps a bare probe at watch", () => {
    const breakdown = [
      ...flat(20, 100, 0.5),
      bar(20, 99.8, 100.8, 98.0, 100.2, 1800),
    ];
    const bull = expectPositive(breakdown, "failed-breakdown-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(bull.index).toBe(20);
    expect(bull.triggers[0]).toMatch(/prior 20-session low 99\.50/);

    const breakout = [
      ...flat(20, 100, 0.5),
      bar(20, 100.2, 102, 99.8, 99.8, 1800),
    ];
    const bear = expectPositive(breakout, "failed-breakout-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(bear.triggers[0]).toMatch(/prior 20-session high 100\.50/);

    // Bare probe: weak close location, no volume, down close, no RSI edge.
    const bare = [
      ...flat(20, 100, 0.5),
      bar(20, 100.2, 101, 98.4, 99.8, 1000),
    ];
    const watch = expectPositive(bare, "failed-breakdown-reversal", {
      status: "watch",
      bias: "bullish",
    });
    expect(watch.triggers.length).toBe(2);
  });

  it("detects selling exhaustion (bullish) and buying exhaustion (bearish) with follow-through", () => {
    const sell = [
      ...ramp(25, 120, 100, 0, 0.2),
      bar(25, 100, 100.2, 96.5, 98.8, 2500),
      bar(26, 98.8, 101, 98.5, 100.5, 1200),
    ];
    const selling = expectPositive(sell, "selling-exhaustion", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(selling.index).toBe(25);
    expect(selling.triggers.join(" | ")).toMatch(/Down session on 2\.50×/);

    const buy = [
      ...ramp(25, 100, 120, 0, 0.2),
      bar(25, 120, 123.5, 119.8, 121.2, 2500),
      bar(26, 121.2, 121.5, 119.5, 119.8, 1200),
    ];
    const buying = expectPositive(buy, "buying-exhaustion", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(buying.triggers.join(" | ")).toMatch(/Up session on 2\.50×/);

    // Without follow-through (climactic bar is the last stored session) it is a watch.
    const noFollow = sell.slice(0, 26);
    const watch = expectPositive(noFollow, "selling-exhaustion", {
      status: "watch",
      bias: "bullish",
    });
    expect(watch.status).toBe("watch");
  });

  it("detects climax reversals at both trend extremes", () => {
    const bull = [
      ...ramp(25, 120, 100, 0, 0.5),
      bar(25, 100, 101.5, 96, 100.8, 3000),
      bar(26, 100.8, 102, 100.2, 101.8, 1200),
    ];
    const up = expectPositive(bull, "climax-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.index).toBe(25);
    expect(up.triggers.join(" | ")).toMatch(/Wide bar range/);

    const bear = [
      ...ramp(25, 100, 120, 0, 0.5),
      bar(25, 120, 124, 118.5, 119.2, 3000),
      bar(26, 119.2, 119.5, 117.8, 118.2, 1200),
    ];
    const down = expectPositive(bear, "climax-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.triggers.join(" | ")).toMatch(/Volume 3\.00×/);
  });

  it("detects RSI + volume reversals from threshold reclaims with volume confirmation", () => {
    const bull = [
      ...ramp(25, 120, 100, 0, 0.2),
      ...ramp(5, 100, 104, 25, 0.2, 2500),
    ];
    const up = expectPositive(bull, "rsi-volume-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.triggers.join(" | ")).toMatch(/crossed back above 30/);
    expect(up.triggers.join(" | ")).toMatch(/Volume/);

    const bear = [
      ...ramp(25, 100, 120, 0, 0.2),
      ...ramp(5, 120, 116, 25, 0.2, 2500),
    ];
    const down = expectPositive(bear, "rsi-volume-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.triggers.join(" | ")).toMatch(/crossed back below 70/);
  });

  it("detects MACD + price reversals from signal crosses with RSI context", () => {
    const bull = [
      ...flat(30, 100, 0.4),
      ...ramp(12, 100, 88, 30, 0.3),
      ...ramp(6, 88, 95, 42, 0.3, 1800),
    ];
    const up = expectPositive(bull, "macd-price-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.triggers.join(" | ")).toMatch(/MACD line crossed above its signal/);
    expect(up.triggers.join(" | ")).toMatch(/RSI\(14\)/);

    const bear = [
      ...flat(30, 100, 0.4),
      ...ramp(12, 100, 112, 30, 0.3),
      ...ramp(6, 112, 105, 42, 0.3, 1800),
    ];
    const down = expectPositive(bear, "macd-price-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.triggers.join(" | ")).toMatch(/MACD line crossed below its signal/);
  });

  it("detects a trendline rejection at a support line with volume", () => {
    const candles = path(
      [
        [0, 100],
        [6, 110],
        [12, 102],
        [18, 112],
        [24, 104],
        [30, 114],
        [36, 106],
        [40, 110],
        [44, 107.6],
      ],
      0.4,
    );
    const lastIndex = candles.length - 1;
    candles[lastIndex] = bar(lastIndex, 107.0, 107.8, 106.9, 107.7, 2200);
    const signal = expectPositive(candles, "trendline-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(signal.index).toBe(lastIndex);
    expect(signal.triggers[0]).toMatch(/Support trendline with 3 stored touches/);
    expect(signal.triggers.join(" | ")).toMatch(/Volume 2\.20×/);
  });

  it("detects liquidity sweep reversals and downgrades an older sweep to watch", () => {
    const build = (flatTail: number): Candle[] => {
      const candles: Candle[] = [];
      for (let i = 0; i < 20; i += 1) candles.push(bar(i, 100, 100.5, 99.5, 100));
      candles.push(bar(20, 100, 100.5, 98, 100.2));
      candles.push(bar(21, 100.2, 102, 99.5, 101));
      candles.push(bar(22, 101, 103, 100, 102));
      candles.push(bar(23, 102, 104, 100.2, 103));
      candles.push(bar(24, 102.5, 102.8, 97.5, 102, 1500));
      candles.push(bar(25, 102, 103, 101, 102.5));
      candles.push(bar(26, 102.5, 103.5, 101.5, 103));
      for (let i = 0; i < flatTail; i += 1) {
        candles.push(bar(27 + i, 103, 103.5, 102.5, 103));
      }
      return candles;
    };
    const fresh = expectPositive(build(0), "liquidity-sweep-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(fresh.index).toBe(24);
    expect(fresh.triggers[0]).toMatch(/Sell-side liquidity swept at 98\.00/);

    const old = expectPositive(build(4), "liquidity-sweep-reversal", {
      status: "watch",
      bias: "bullish",
    });
    expect(old.index).toBe(24);
  });

  it("detects support and resistance rejections using clustered zones", () => {
    // Zigzag with three swing lows near 100 and three swing highs near 106.6,
    // then a high-volume wick test of the support cluster that closes above it.
    const supportCandles = [
      ...path(
        [
          [0, 108],
          [6, 100],
          [11, 106],
          [17, 100.2],
          [22, 106.5],
          [28, 100.4],
          [33, 107],
          [37, 103],
        ],
        0.2,
      ),
      bar(38, 102.8, 103.5, 100.1, 103.2, 1800),
    ];
    const support = expectPositive(supportCandles, "support-rejection-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(support.index).toBe(38);
    expect(support.triggers[0]).toMatch(/Support zone \[99\.80, 100\.20\] with 3 stored touches/);

    const resistanceCandles = [
      ...flat(20, 103, 0.5),
      bar(20, 103, 104.8, 102, 102.6, 1800),
    ];
    const resistance = pick(
      detectReversalSignals(resistanceCandles, {
        zones: [
          {
            kind: "resistance",
            low: 104.5,
            high: 106,
            mid: 105.25,
            touches: 3,
            lastIndex: 10,
          },
        ],
      }),
      "support-rejection-reversal",
    );
    expect(resistance.status).toBe("confirmed");
    expect(resistance.bias).toBe("bearish");
    expect(resistance.triggers[0]).toMatch(/Resistance zone \[104\.50, 106\.00\]/);

    const injected = detectReversalSignals(supportCandles, {
      zones: [
        {
          kind: "support",
          low: 99.8,
          high: 100.2,
          mid: 100,
          touches: 3,
          lastIndex: 28,
        },
      ],
    });
    expect(pick(injected, "support-rejection-reversal").status).toBe("confirmed");
    // Without zones or a computed cluster there is no rejection signal.
    expect(
      pick(detectReversalSignals(resistanceCandles), "support-rejection-reversal").status,
    ).toBe("none");
  });

  it("confirms RSI/OBV divergences with price confirmation in both directions", () => {
    const bearish = [
      ...ramp(10, 100, 110, 0, 0.2, 100),
      ...ramp(4, 110, 106, 10, 0.1, 800),
      ...ramp(10, 106, 111, 14, 0.2, 100),
      ...ramp(4, 111, 104, 24, 0.1, 500),
    ];
    const down = expectPositive(bearish, "divergence-confirmation", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.index).toBe(26);
    expect(down.triggers[0]).toMatch(/OBV regular-bearish divergence between swings 9 and 23/);

    const bullish = [
      ...ramp(10, 110, 100, 0, 0.2, 100),
      ...ramp(4, 100, 104, 10, 0.1, 800),
      ...ramp(10, 104, 99, 14, 0.2, 100),
      ...ramp(4, 99, 106, 24, 0.1, 500),
    ];
    const up = expectPositive(bullish, "divergence-confirmation", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.triggers[0]).toMatch(/OBV regular-bullish divergence between swings 9 and 23/);
  });

  it("detects market-structure CHoCH reversals with volume and follow-through", () => {
    const bullish = path(
      [
        [0, 100],
        [6, 120],
        [16, 106],
        [22, 112],
        [30, 100],
        [36, 108],
        [44, 118],
      ],
      0.4,
    );
    for (let i = 36; i < bullish.length; i += 1) bullish[i]!.volume = 2000;
    const up = expectPositive(bullish, "market-structure-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.index).toBe(40);
    expect(up.triggers[0]).toMatch(/CHoCH bullish at session 40 breaking swing level 112\.40/);

    const bearish = path(
      [
        [0, 120],
        [6, 100],
        [16, 114],
        [22, 108],
        [30, 120],
        [36, 112],
        [44, 102],
      ],
      0.4,
    );
    for (let i = 36; i < bearish.length; i += 1) bearish[i]!.volume = 2000;
    const down = expectPositive(bearish, "market-structure-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.index).toBe(40);
    expect(down.triggers[0]).toMatch(/CHoCH bearish/);
  });

  it("detects failed auctions in both directions", () => {
    const bull = [
      ...flat(20, 100, 0.5),
      bar(20, 99.8, 100.7, 98.2, 100.4, 1800),
      bar(21, 100.4, 101.5, 100.2, 101.2, 1200),
    ];
    const up = expectPositive(bull, "failed-auction-reversal", {
      status: "confirmed",
      bias: "bullish",
    });
    expect(up.index).toBe(20);
    expect(up.triggers[0]).toMatch(/prior 10-session low 99\.50 failed/);

    const bear = [
      ...flat(20, 100, 0.5),
      bar(20, 100.2, 102.8, 99.3, 99.6, 1800),
      bar(21, 99.6, 99.8, 98.4, 98.8, 1200),
    ];
    const down = expectPositive(bear, "failed-auction-reversal", {
      status: "confirmed",
      bias: "bearish",
    });
    expect(down.triggers[0]).toMatch(/prior 10-session high 100\.50 failed/);
  });

  it("summarizes confirmed and watch counts consistently", () => {
    const candles = [
      ...flat(20, 100, 0.5),
      bar(20, 99.8, 100.8, 98.0, 100.2, 1800),
    ];
    const signals = detectReversalSignals(candles);
    const summary = summarizeReversalSignals(signals);
    expect(summary.confirmed).toBe(signals.filter((s) => s.status === "confirmed").length);
    expect(summary.watch).toBe(signals.filter((s) => s.status === "watch").length);
    expect(summary.confirmed).toBeGreaterThanOrEqual(1);
  });
});
