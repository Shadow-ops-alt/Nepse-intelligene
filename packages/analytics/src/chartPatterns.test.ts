import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { detectChartPatterns, recentChartPatterns, type ChartPatternType } from "./chartPatterns";

function dayString(offset: number, start = "2025-01-01"): string {
  const base = Date.parse(`${start}T00:00:00Z`);
  return new Date(base + offset * 86_400_000).toISOString().slice(0, 10);
}

function bar(day: string, price: number, wick = 0.4, volume = 1000): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${day}T15:00:00+05:45`,
    open: price,
    high: price + wick,
    low: price - wick,
    close: price,
    volume,
    adjusted: false,
  };
}

/** One bar per integer point on a piecewise-linear price path. */
function pathSeries(points: Array<[number, number]>, wick = 0.4): Candle[] {
  const out: Candle[] = [];
  for (let segment = 1; segment < points.length; segment += 1) {
    const [x0, y0] = points[segment - 1]!;
    const [x1, y1] = points[segment]!;
    const steps = Math.max(1, x1 - x0);
    for (let step = segment === 1 ? 0 : 1; step <= steps; step += 1) {
      out.push(bar(dayString(out.length), y0 + ((y1 - y0) * step) / steps, wick));
    }
  }
  return out;
}

function typesFor(points: Array<[number, number]>): Set<ChartPatternType> {
  const hits = detectChartPatterns(pathSeries(points), {
    left: 2,
    right: 2,
    lookback: 400,
    tolerancePct: 0.03,
  });
  return new Set(hits.map((hit) => hit.type));
}

describe("chart pattern detection", () => {
  it("finds double tops and double bottoms", () => {
    expect(
      typesFor([
        [0, 100],
        [10, 120],
        [18, 110],
        [26, 120.5],
        [36, 104],
      ]).has("double-top"),
    ).toBe(true);
    expect(
      typesFor([
        [0, 120],
        [10, 100],
        [18, 110],
        [26, 99.5],
        [36, 116],
      ]).has("double-bottom"),
    ).toBe(true);
  });

  it("finds triple tops and triple bottoms", () => {
    expect(
      typesFor([
        [0, 100],
        [8, 120],
        [14, 110],
        [22, 120.5],
        [28, 110.5],
        [36, 120],
        [46, 104],
      ]).has("triple-top"),
    ).toBe(true);
    expect(
      typesFor([
        [0, 120],
        [8, 100],
        [14, 110],
        [22, 99.5],
        [28, 110],
        [36, 100],
        [46, 116],
      ]).has("triple-bottom"),
    ).toBe(true);
  });

  it("finds head and shoulders and the inverse", () => {
    expect(
      typesFor([
        [0, 100],
        [8, 115],
        [14, 108],
        [22, 125],
        [30, 108],
        [38, 115],
        [48, 100],
      ]).has("head-and-shoulders"),
    ).toBe(true);
    expect(
      typesFor([
        [0, 120],
        [8, 105],
        [14, 112],
        [22, 95],
        [30, 112],
        [38, 105],
        [48, 120],
      ]).has("inverse-head-and-shoulders"),
    ).toBe(true);
  });

  it("finds triangles and wedges", () => {
    expect(
      typesFor([
        [0, 100],
        [10, 115],
        [18, 105],
        [26, 115],
        [34, 108],
        [42, 115],
        [50, 110],
        [58, 115],
        [66, 118],
      ]).has("ascending-triangle"),
    ).toBe(true);

    expect(
      typesFor([
        [0, 100],
        [10, 110],
        [18, 104],
        [26, 115],
        [34, 110],
        [42, 120],
        [50, 116],
        [58, 125],
        [66, 112],
      ]).has("rising-wedge"),
    ).toBe(true);
  });

  it("finds a bull flag after an impulse", () => {
    expect(
      typesFor([
        [0, 100],
        [10, 130],
        [12, 126],
        [14, 129],
        [16, 125],
        [18, 128],
        [20, 126],
        [22, 129],
        [24, 126],
        [26, 128],
        [28, 127],
        [30, 126],
      ]).has("bull-flag"),
    ).toBe(true);
  });

  it("finds cup-and-handle and rounding patterns", () => {
    expect(
      typesFor([
        [0, 120],
        [8, 118],
        [16, 105],
        [30, 95],
        [45, 98],
        [60, 110],
        [75, 119],
        [82, 120],
        [86, 112],
        [90, 118],
        [95, 125],
      ]).has("cup-and-handle"),
    ).toBe(true);

    expect(
      typesFor([
        [0, 115],
        [15, 112],
        [30, 100],
        [45, 95],
        [60, 100],
        [75, 112],
        [90, 115],
      ]).has("rounding-bottom"),
    ).toBe(true);
  });

  it("returns an empty list for a short or flat series", () => {
    expect(detectChartPatterns([])).toEqual([]);
    const flat = Array.from({ length: 40 }, (_, index) =>
      bar(dayString(index), 100, 0.1),
    );
    expect(detectChartPatterns(flat)).toEqual([]);
  });

  it("caps recent patterns to the requested limit", () => {
    const candles = pathSeries([
      [0, 100],
      [10, 120],
      [18, 110],
      [26, 120.5],
      [36, 104],
    ]);
    expect(recentChartPatterns(candles, 2).length).toBeLessThanOrEqual(2);
  });
});
