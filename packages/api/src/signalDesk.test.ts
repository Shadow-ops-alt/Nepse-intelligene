import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { screenCandles } from "@stock/analytics";
import type { PersonalStore } from "@stock/store";
import { computeSignalDesk } from "./signalDesk";

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function uptrend(): Candle[] {
  return Array.from({ length: 140 }, (_, index) => {
    const price = 100 + index * 0.8 + Math.sin(index / 3) * 3;
    return {
      symbol: "TEST",
      timeframe: "1day",
      timestamp: `${dayString(index)}T09:15:00.000Z`,
      open: price - 0.5,
      high: price + 1.2,
      low: price - 1.2,
      close: price,
      volume: 12_000,
      turnover: price * 12_000,
      adjusted: false,
    };
  });
}

function fakeStore(candles: Candle[], actions: unknown[] = []): PersonalStore {
  return {
    getCandleSeries: () => ({ candles, latest: null }),
    getSnapshot: () => actions,
  } as unknown as PersonalStore;
}

function universe(candles: Candle[], asOf = candles.at(-1)!.timestamp.slice(0, 10)) {
  const sessions = candles
    .slice(-20)
    .map((candle) => candle.timestamp.slice(0, 10))
    .reverse();
  return {
    latestSession: sessions[0]!,
    sessions,
    entries: [
      {
        symbol: "TEST",
        asOf,
        row: screenCandles(candles),
      },
    ],
  };
}

const baseOptions = {
  limit: 10,
  minTurnover: 0,
  includeStale: false,
  expectancyLimit: 1,
  minObservations: 30,
};

describe("signal desk", () => {
  it("ranks an uptrend with a directional setup and honest flags", async () => {
    const candles = uptrend();
    const result = await computeSignalDesk(
      fakeStore(candles, [{ type: "bonus", percent: 10 }]),
      "free-source",
      universe(candles),
      baseOptions,
    );
    expect(result.rows).toHaveLength(1);
    const row = result.rows[0]!;
    expect(row.bias).toBe("bullish");
    expect(row.score).toBeGreaterThan(0);
    expect(row.stale).toBe(false);
    expect(row.corporateAction).toBe("no-ex-date");
    expect(row.setup).not.toBeNull();
    expect(row.setup!.entry).not.toBeNull();
    expect(row.setup!.stop).not.toBeNull();
    expect(row.setup!.target).not.toBeNull();
    expect(row.setup!.target!).toBeGreaterThan(row.setup!.entry!);
    expect(row.setup!.entry!).toBeGreaterThan(row.setup!.stop!);
  });

  it("excludes stale symbols unless asked to include them", async () => {
    const candles = uptrend();
    const sessions = candles
      .slice(-20)
      .map((candle) => candle.timestamp.slice(0, 10))
      .reverse();
    const staleAsOf = sessions[10]!;
    const withoutStale = await computeSignalDesk(
      fakeStore(candles),
      "free-source",
      universe(candles, staleAsOf),
      baseOptions,
    );
    expect(withoutStale.rows).toHaveLength(0);
    expect(withoutStale.excludedStale).toBe(1);

    const withStale = await computeSignalDesk(
      fakeStore(candles),
      "free-source",
      universe(candles, staleAsOf),
      { ...baseOptions, includeStale: true },
    );
    expect(withStale.rows).toHaveLength(1);
    expect(withStale.rows[0]!.stale).toBe(true);
  });

  it("excludes symbols below the turnover gate", async () => {
    const candles = uptrend();
    const result = await computeSignalDesk(
      fakeStore(candles),
      "free-source",
      universe(candles),
      { ...baseOptions, minTurnover: 100_000_000 },
    );
    expect(result.rows).toHaveLength(0);
    expect(result.excludedIlliquid).toBe(1);
  });

  it("reports a corporate action that has no ex-date", async () => {
    const candles = uptrend();
    const result = await computeSignalDesk(
      fakeStore(candles, [{ type: "right", ratio: "1:1" }]),
      "free-source",
      universe(candles),
      baseOptions,
    );
    expect(result.rows[0]!.corporateAction).toBe("no-ex-date");
  });
});
