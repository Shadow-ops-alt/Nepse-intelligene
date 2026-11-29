import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { quarantineCandles, type QuarantineEntry } from "./sync";

function candle(overrides: Partial<Candle>): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: "2026-11-02T09:15:00.000Z",
    open: 100,
    high: 105,
    low: 99,
    close: 104,
    volume: 1000,
    adjusted: false,
    ...overrides,
  };
}

describe("candle quarantine", () => {
  it("keeps valid rows and rejects future dates, bad OHLC and duplicates", () => {
    const rejected: QuarantineEntry[] = [];
    const valid = quarantineCandles(
      "TEST",
      "equity",
      [
        candle({}),
        candle({ timestamp: "2027-01-01T09:15:00.000Z" }),
        candle({
          timestamp: "2026-11-03T09:15:00.000Z",
          high: 98,
          low: 99,
        }),
        candle({
          timestamp: "2026-11-02T10:15:00.000Z",
          close: 103,
        }),
      ],
      "2026-11-03",
      rejected,
    );
    expect(valid).toHaveLength(1);
    expect(rejected).toHaveLength(3);
    expect(rejected.map((entry) => entry.reason)).toEqual([
      "future-dated session",
      "high below low",
      "duplicate session date",
    ]);
  });

  it("accepts a zero-volume index row", () => {
    const rejected: QuarantineEntry[] = [];
    const valid = quarantineCandles(
      "NEPSE",
      "index",
      [candle({ symbol: "NEPSE", volume: 0 })],
      "2026-11-03",
      rejected,
    );
    expect(valid).toHaveLength(1);
    expect(rejected).toHaveLength(0);
  });

  it("rejects non-positive prices and negative volume", () => {
    const rejected: QuarantineEntry[] = [];
    quarantineCandles(
      "TEST",
      "equity",
      [
        candle({ timestamp: "2026-11-02T09:15:00.000Z", low: 0 }),
        candle({ timestamp: "2026-11-03T09:15:00.000Z", volume: -1 }),
      ],
      "2026-11-03",
      rejected,
    );
    expect(rejected.map((entry) => entry.reason)).toEqual([
      "non-positive or non-finite price",
      "negative or non-finite volume",
    ]);
  });
});
