import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import type { PersonalStore } from "@stock/store";
import { computeSetupScan } from "./setups";

function dayString(offset: number): string {
  const base = Date.parse("2026-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(index: number, price: number, volume = 10_000): Candle {
  return {
    symbol: "AAA",
    timeframe: "1day",
    timestamp: `${dayString(index)}T09:15:00.000Z`,
    open: price - 0.2,
    high: price + 0.5,
    low: price - 0.5,
    close: price,
    volume,
    adjusted: false,
  };
}

function breakoutSeries(): Candle[] {
  const candles = Array.from({ length: 30 }, (_, index) => bar(index, 100));
  candles.push({
    ...bar(30, 110),
    open: 100,
    high: 111,
    low: 99,
    close: 110,
    volume: 50_000,
  });
  return candles;
}

describe("computeSetupScan", () => {
  it("scans the requested symbols and records the as-of session", async () => {
    const candles = breakoutSeries();
    const store = {
      getCandleSeries: (providerId: string, symbol: string) =>
        providerId === "free-source" && symbol === "AAA"
          ? { candles, latest: null }
          : { candles: [], latest: null },
    } as unknown as PersonalStore;
    const result = await computeSetupScan(
      store,
      "free-source",
      ["AAA", "MISSING"],
      { minConfidence: 0, minRiskReward: 0, perSymbol: 5, maxSetups: 10 },
    );
    expect(result.scanned).toBe(1);
    expect(result.setups.length).toBeGreaterThan(0);
    expect(result.setups.every((setup) => setup.symbol === "AAA")).toBe(true);
    expect(result.setups[0]!.asOf).toBe(candles.at(-1)!.timestamp);
    expect(result.setups[0]!.riskPerShare).toBeGreaterThan(0);
  });

  it("returns an empty scan when no requested symbol has candles", async () => {
    const store = {
      getCandleSeries: () => ({ candles: [], latest: null }),
    } as unknown as PersonalStore;
    const result = await computeSetupScan(store, "free-source", ["NONE"], {
      minConfidence: 0,
      minRiskReward: 0,
    });
    expect(result.scanned).toBe(0);
    expect(result.setups).toEqual([]);
  });
});
