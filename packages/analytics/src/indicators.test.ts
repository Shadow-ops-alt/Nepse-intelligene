import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  OSCILLATORS,
  awesomeOscillator,
  cci,
  cmf,
  donchian,
  fibonacciRetracement,
  keltner,
  mfi,
  momentum,
  oscillatorSeries,
  relativeVolume,
  rollingVwap,
  roc,
  rvi,
  stochRsi,
  volumeProfile,
  williamsR,
} from "./indicators";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(
  day: string,
  open: number,
  high: number,
  low: number,
  close: number,
  volume = 1000,
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${day}T15:00:00+05:45`,
    open,
    high,
    low,
    close,
    volume,
    adjusted: false,
  };
}

/** One bar per integer point on a piecewise-linear price path. */
function pathSeries(points: Array<[number, number]>, volume = 1000): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      const price = y0 + ((y1 - y0) * step) / steps;
      out.push(bar(dayString(out.length), price, price + 0.5, price - 0.5, price, volume));
    }
  }
  return out;
}

const zigzag = pathSeries([
  [0, 100],
  [10, 112],
  [20, 104],
  [30, 118],
  [40, 108],
  [50, 120],
]);

describe("extended indicators", () => {
  it("keeps warm-up null and then produces finite aligned values", () => {
    const candles = zigzag;
    const n = candles.length;
    for (const series of [
      cci(candles, 20),
      mfi(candles, 14),
      williamsR(candles, 14),
      awesomeOscillator(candles),
      roc(candles, 12),
      momentum(candles, 10),
      cmf(candles, 20),
      rvi(candles, 10),
      relVol(candles),
    ]) {
      expect(series).toHaveLength(n);
      expect(series.slice(0, 5).every((value) => value === null)).toBe(true);
      expect(series.some((value) => value !== null)).toBe(true);
    }
  });

  it("bounds oscillators to their natural ranges", () => {
    const candles = zigzag;
    for (const value of mfi(candles, 14)) {
      if (value !== null) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
    for (const value of williamsR(candles, 14)) {
      if (value !== null) {
        expect(value).toBeGreaterThanOrEqual(-100);
        expect(value).toBeLessThanOrEqual(0);
      }
    }
    for (const value of rvi(candles, 10)) {
      if (value !== null) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
    const stoch = stochRsi(candles);
    for (const value of stoch.k) {
      if (value !== null) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
  });

  it("computes ROC and momentum on a linear series", () => {
    const candles = Array.from({ length: 30 }, (_, index) =>
      bar(dayString(index), 100 + index, 101 + index, 99 + index, 100 + index),
    );
    const rocValues = roc(candles, 12);
    expect(rocValues[12]).toBeCloseTo(12, 6);
    const momentumValues = momentum(candles, 10);
    expect(momentumValues[20]).toBeCloseTo(10, 6);
  });

  it("builds ordered Keltner and Donchian channels", () => {
    const candles = zigzag;
    const keltnerSeries = keltner(candles, 20, 10, 2);
    const done = donchian(candles, 10);
    for (let index = 0; index < candles.length; index += 1) {
      const upper = keltnerSeries.upper[index];
      const middle = keltnerSeries.middle[index];
      const lower = keltnerSeries.lower[index];
      if (
        typeof upper === "number" &&
        typeof middle === "number" &&
        typeof lower === "number"
      ) {
        expect(upper).toBeGreaterThan(middle);
        expect(middle).toBeGreaterThan(lower);
      }
      const doneUpper = done.upper[index];
      const doneLower = done.lower[index];
      if (typeof doneUpper === "number" && typeof doneLower === "number") {
        expect(doneUpper).toBeGreaterThanOrEqual(candles[index]!.high - 0.5);
        expect(doneLower).toBeLessThanOrEqual(candles[index]!.low + 0.5);
      }
    }
  });

  it("returns a rolling VWAP inside the traded range", () => {
    const candles = zigzag;
    const values = rollingVwap(candles, 10);
    expect(values[9]).not.toBeNull();
    for (let index = 9; index < candles.length; index += 1) {
      const window = candles.slice(index - 9, index + 1);
      const low = Math.min(...window.map((candle) => candle.low));
      const high = Math.max(...window.map((candle) => candle.high));
      expect(values[index]!).toBeGreaterThanOrEqual(low);
      expect(values[index]!).toBeLessThanOrEqual(high);
    }
  });

  it("computes Fibonacci retracement of the trailing swing", () => {
    const candles = pathSeries([
      [0, 100],
      [20, 120],
      [40, 110],
    ]);
    const fib = fibonacciRetracement(candles, 60);
    expect(fib).not.toBeNull();
    expect(fib!.direction).toBe("up");
    expect(fib!.high).toBeCloseTo(120.5, 5);
    expect(fib!.low).toBeCloseTo(99.5, 5);
    const half = fib!.levels.find((level) => level.ratio === 0.5)!;
    expect(half.price).toBeCloseTo(110, 5);
  });

  it("builds a volume profile with a POC and value area", () => {
    const candles = pathSeries([
      [0, 100],
      [20, 120],
      [40, 105],
    ]);
    const profile = volumeProfile(candles, 12, 60, 0.7);
    expect(profile).not.toBeNull();
    expect(profile!.bins).toHaveLength(12);
    expect(profile!.poc).toBeGreaterThanOrEqual(profile!.val);
    expect(profile!.poc).toBeLessThanOrEqual(profile!.vah);
    expect(profile!.totalVolume).toBeGreaterThan(0);
  });

  it("exposes every oscillator through the registry", () => {
    for (const spec of OSCILLATORS) {
      const values = spec.compute(zigzag);
      expect(values).toHaveLength(zigzag.length);
    }
    expect(oscillatorSeries(zigzag, "rsi")).toHaveLength(zigzag.length);
    expect(() => oscillatorSeries(zigzag, "nope" as never)).toThrow();
  });

  it("returns a relative volume near one for constant volume", () => {
    const values = relativeVolume(zigzag, 20);
    expect(values.at(-1)!).toBeCloseTo(1, 6);
  });
});

function relVol(candles: Candle[]): Array<number | null> {
  return relativeVolume(candles, 20);
}
