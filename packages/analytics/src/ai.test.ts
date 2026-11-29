import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  AI_FEATURE_NAMES,
  aiOutlook,
  buildDataset,
  featuresAt,
  predictLogistic,
  trainLogistic,
  walkForward,
  type AiSample,
} from "./ai";

function dayString(offset: number): string {
  const base = Date.parse("2020-01-01T00:00:00Z");
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function trendSeries(count: number): Candle[] {
  return Array.from({ length: count }, (_, index) => {
    const close = 100 + index * 0.12 + Math.sin(index / 4) * 2;
    return {
      symbol: "TEST",
      timeframe: "1day",
      timestamp: `${dayString(index)}T09:15:00.000Z`,
      open: close - 0.3,
      high: close + 0.8,
      low: close - 0.8,
      close,
      volume: 10_000 + (index % 7) * 500,
      adjusted: false,
    };
  });
}

const NAMES = [...AI_FEATURE_NAMES];

function syntheticRows(count: number): AiSample[] {
  return Array.from({ length: count }, (_, index) => {
    const y = index % 2 === 0 ? 1 : 0;
    const x = NAMES.map((_, feature) =>
      feature === 0 ? (y === 1 ? 1.6 : -1.6) + Math.sin(index / 3) * 0.3 : Math.cos(index + feature) * 0.5,
    );
    return {
      index,
      timestamp: `${dayString(index)}T09:15:00.000Z`,
      x,
      y: y as 0 | 1,
      forwardReturn: y === 1 ? 1 : -1,
    };
  });
}

describe("AI features", () => {
  it("returns a finite aligned feature row", () => {
    const row = featuresAt(trendSeries(700), 400);
    expect(row).not.toBeNull();
    expect(row!.names).toHaveLength(NAMES.length);
    expect(row!.values).toHaveLength(NAMES.length);
    expect(row!.values.every((value) => Number.isFinite(value))).toBe(true);
    expect(row!.atr).toBeGreaterThan(0);
  });

  it("does not let future candles change a past feature row", () => {
    const candles = trendSeries(700);
    const before = featuresAt(candles, 400);
    const perturbed = candles.map((candle, index) =>
      index > 400
        ? {
            ...candle,
            open: candle.open * 2,
            high: candle.high * 2,
            low: candle.low * 2,
            close: candle.close * 2,
            volume: candle.volume * 3,
          }
        : candle,
    );
    const after = featuresAt(perturbed, 400);
    expect(after!.values).toEqual(before!.values);
  });

  it("builds labels from the forward close", () => {
    const dataset = buildDataset(trendSeries(700), { horizon: 1 });
    expect(dataset.rows.length).toBeGreaterThan(300);
    expect(dataset.rows.every((row) => row.y === 0 || row.y === 1)).toBe(true);
    expect(dataset.rows.some((row) => row.y === 1)).toBe(true);
  });

  it("refuses an outlook without enough completed rows", () => {
    const outlook = aiOutlook(trendSeries(300));
    expect(outlook.available).toBe(false);
    expect(outlook.reason).toContain("completed feature rows");
  });
});

describe("logistic model", () => {
  it("separates a synthetic two-class dataset", () => {
    const rows = syntheticRows(400);
    const model = trainLogistic(rows, { lambda: 0.5 });
    const positive = NAMES.map(() => 1.6);
    const negative = NAMES.map(() => -1.6);
    expect(predictLogistic(model, positive)).toBeGreaterThan(0.8);
    expect(predictLogistic(model, negative)).toBeLessThan(0.2);
  });

  it("keeps walk-forward metrics out of sample", () => {
    const walk = walkForward(syntheticRows(600), { folds: 5 });
    expect(walk.predictions.length).toBeGreaterThan(100);
    expect(walk.metrics).not.toBeNull();
    expect(walk.metrics!.sample).toBe(walk.predictions.length);
    expect(walk.metrics!.accuracy).toBeGreaterThan(60);
    expect(walk.metrics!.auc).toBeGreaterThan(55);
    expect(walk.metrics!.calibration.length).toBeGreaterThan(0);
  });

  it("reports an outlook with a probability, range and contributions", () => {
    const outlook = aiOutlook(trendSeries(700));
    expect(outlook.available).toBe(true);
    expect(outlook.symbol).toBe("TEST");
    expect(outlook.probability).not.toBeNull();
    expect(outlook.probability!).toBeGreaterThanOrEqual(0);
    expect(outlook.probability!).toBeLessThanOrEqual(1);
    expect(outlook.baseRate).not.toBeNull();
    expect(outlook.metrics).not.toBeNull();
    expect(outlook.metrics!.sample).toBeGreaterThan(0);
    expect(outlook.contributions).toHaveLength(NAMES.length);
    expect(outlook.expectedRange).not.toBeNull();
    expect(outlook.expectedRange!.low).toBeLessThan(outlook.expectedRange!.high);
    expect(["bullish", "bearish", "neutral"]).toContain(outlook.direction);
  });
});
