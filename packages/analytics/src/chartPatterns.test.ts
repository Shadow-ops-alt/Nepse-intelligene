import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  PATTERN_LIBRARY,
  detectChartPatterns,
  detectGaps,
  recentChartPatterns,
  type ChartPatternOptions,
  type ChartPatternType,
} from "./chartPatterns";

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
function pathSeries(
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
      out.push(bar(dayString(out.length), y0 + ((y1 - y0) * step) / steps, wick, volume));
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

// ---------------------------------------------------------------------------
// New pattern families
// ---------------------------------------------------------------------------

function ohlcBar(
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

const DETECT_OPTIONS: ChartPatternOptions = {
  left: 2,
  right: 2,
  lookback: 400,
  tolerancePct: 0.03,
};

function detectFixture(candles: Candle[], options: ChartPatternOptions = {}) {
  return detectChartPatterns(candles, { ...DETECT_OPTIONS, ...options });
}

function hitOf(
  candles: Candle[],
  type: ChartPatternType,
  options: ChartPatternOptions = {},
) {
  return detectFixture(candles, options).find((hit) => hit.type === type);
}

function rectangleFixture(): Candle[] {
  return pathSeries([
    [0, 100],
    [8, 110],
    [16, 100],
    [24, 110],
    [32, 100],
    [40, 110],
    [48, 100],
    [54, 110],
    [62, 120],
  ]);
}

function ascendingChannelFixture(): Candle[] {
  return pathSeries([
    [0, 100],
    [6, 108],
    [12, 104],
    [18, 116],
    [24, 112],
    [30, 124],
    [36, 120],
    [42, 132],
    [48, 128],
    [54, 136],
  ]);
}

function descendingChannelFixture(): Candle[] {
  return pathSeries([
    [0, 140],
    [6, 132],
    [12, 136],
    [18, 124],
    [24, 128],
    [30, 116],
    [36, 120],
    [42, 108],
    [48, 112],
    [54, 104],
  ]);
}

function highTightFlagFixture(): Candle[] {
  return pathSeries([
    [0, 105],
    [4, 95],
    [12, 125],
    [14, 124],
    [16, 124.6],
    [18, 123.8],
    [20, 124.4],
    [22, 123.6],
    [24, 124.2],
    [28, 129],
  ]);
}

function flatBaseFixture(): Candle[] {
  return pathSeries([
    [0, 80],
    [12, 100],
    [16, 98],
    [20, 101],
    [24, 99],
    [28, 101],
    [32, 99],
    [36, 101],
    [40, 99],
    [44, 102],
    [48, 108],
  ]);
}

function threeWeeksTightFixture(): Candle[] {
  return pathSeries(
    [
      [0, 90],
      [10, 100],
      [12, 100.4],
      [14, 99.7],
      [16, 100.3],
      [18, 99.8],
      [20, 100.2],
      [22, 99.9],
      [23, 100.1],
      [24, 100],
      [25, 100.2],
      [26, 99.9],
      [27, 100.1],
      [30, 103],
    ],
    0.2,
  );
}

function vTopFixture(): Candle[] {
  return pathSeries([
    [0, 110],
    [5, 95],
    [12, 125],
    [19, 97],
    [22, 100],
    [28, 90],
  ]);
}

function vBottomFixture(): Candle[] {
  return pathSeries([
    [0, 90],
    [5, 105],
    [12, 78],
    [19, 103],
    [22, 100],
    [28, 110],
  ]);
}

function diamondTopFixture(): Candle[] {
  return pathSeries([
    [0, 90],
    [10, 100],
    [16, 112],
    [22, 100],
    [28, 126],
    [34, 94],
    [40, 138],
    [46, 100],
    [52, 126],
    [58, 108],
    [64, 114],
    [70, 104],
    [74, 100],
    [80, 90],
  ]);
}

function diamondBottomFixture(): Candle[] {
  return pathSeries([
    [0, 160],
    [10, 150],
    [16, 138],
    [22, 150],
    [28, 124],
    [34, 156],
    [40, 112],
    [46, 150],
    [52, 124],
    [58, 142],
    [64, 136],
    [70, 146],
    [74, 150],
    [80, 160],
  ]);
}

function ascendingBroadeningWedgeFixture(): Candle[] {
  return pathSeries([
    [0, 102],
    [6, 102],
    [10, 110],
    [16, 102],
    [22, 120],
    [28, 108],
    [34, 132],
    [40, 116],
    [46, 146],
    [52, 126],
    [56, 130],
  ]);
}

function descendingBroadeningWedgeFixture(): Candle[] {
  return pathSeries([
    [0, 138],
    [6, 138],
    [10, 130],
    [16, 138],
    [22, 120],
    [28, 132],
    [34, 108],
    [40, 124],
    [46, 94],
    [52, 114],
    [56, 110],
  ]);
}

function rightAngledAscendingFixture(): Candle[] {
  return pathSeries([
    [0, 100],
    [5, 100],
    [10, 112],
    [15, 100],
    [20, 120],
    [25, 100],
    [30, 128],
    [35, 100],
    [40, 136],
    [46, 104],
  ]);
}

function rightAngledDescendingFixture(): Candle[] {
  return pathSeries([
    [0, 120],
    [5, 120],
    [10, 108],
    [15, 120],
    [20, 100],
    [25, 120],
    [30, 92],
    [35, 120],
    [40, 84],
    [46, 116],
  ]);
}

function bigWFixture(): Candle[] {
  return pathSeries([
    [0, 115],
    [10, 100],
    [22, 118],
    [36, 100.4],
    [46, 122],
  ]);
}

function bigMFixture(): Candle[] {
  return pathSeries([
    [0, 105],
    [10, 120],
    [22, 102],
    [36, 120.4],
    [46, 98],
  ]);
}

function threeRisingValleysFixture(): Candle[] {
  return pathSeries([
    [0, 122],
    [6, 100],
    [12, 120],
    [18, 106],
    [24, 121],
    [30, 112],
    [36, 122],
    [42, 126],
  ]);
}

function threeFallingPeaksFixture(): Candle[] {
  return pathSeries([
    [0, 98],
    [6, 120],
    [12, 100],
    [18, 114],
    [24, 100.5],
    [30, 108],
    [36, 100],
    [42, 96],
  ]);
}

function measuredMoveBullFixture(): Candle[] {
  return pathSeries([
    [0, 100],
    [12, 120],
    [20, 110],
    [32, 140],
    [42, 126],
    [54, 160],
  ]);
}

function measuredMoveBearFixture(): Candle[] {
  return pathSeries([
    [0, 150],
    [12, 130],
    [20, 140],
    [32, 110],
    [42, 124],
    [54, 90],
  ]);
}

function islandFixture(top: boolean): Candle[] {
  const out: Candle[] = [];
  for (let index = 0; index < 12; index += 1) {
    out.push(ohlcBar(index, 100, 100.5, 99.5, 100));
  }
  const level = top ? 110 : 90;
  for (let index = 12; index < 15; index += 1) {
    out.push(ohlcBar(index, level, level + 0.5, level - 0.5, level));
  }
  for (let index = 15; index < 24; index += 1) {
    out.push(ohlcBar(index, 100, 100.5, 99.5, 100));
  }
  return out;
}

function gapFixture(kind: "breakaway" | "runaway" | "exhaustion" | "down"): Candle[] {
  const out: Candle[] = [];
  if (kind === "breakaway") {
    for (let index = 0; index < 25; index += 1) {
      out.push(ohlcBar(index, 100, 100.5, 99.5, 100, 1000));
    }
    out.push(ohlcBar(25, 106, 108.2, 105.8, 108, 3000));
    out.push(ohlcBar(26, 108, 109.5, 107.5, 109, 1500));
    out.push(ohlcBar(27, 109, 110.5, 108.5, 110, 1500));
  } else if (kind === "runaway") {
    for (let index = 0; index < 22; index += 1) {
      const price = 100 + index * 0.45;
      out.push(ohlcBar(index, price, price + 0.5, price - 0.1, price, 1000));
    }
    const base = out.at(-1)!;
    const open = base.close + 2.5;
    out.push(ohlcBar(22, open, open + 1.5, open - 0.2, open + 1, 1100));
    out.push(ohlcBar(23, open + 1, open + 2.5, open, open + 2, 1100));
  } else if (kind === "exhaustion") {
    for (let index = 0; index < 22; index += 1) {
      const price = 100 + index * 0.75;
      out.push(ohlcBar(index, price, price + 0.5, price - 0.1, price, 1000));
    }
    const base = out.at(-1)!;
    const open = base.close + 3;
    out.push(ohlcBar(22, open, open + 2, open - 0.2, open + 1.5, 2500));
    out.push(ohlcBar(23, open + 1, open + 1.5, open - 3, open - 2, 2000));
  } else {
    for (let index = 0; index < 20; index += 1) {
      out.push(ohlcBar(index, 100, 100.5, 99.5, 100, 1000));
    }
    out.push(ohlcBar(20, 93, 94, 92, 93, 1200));
    out.push(ohlcBar(21, 93, 94, 92, 93, 1200));
  }
  return out;
}

describe("new geometric chart patterns", () => {
  it("detects a rectangle with two touches each side and a breakout", () => {
    const candles = rectangleFixture();
    const hit = hitOf(candles, "rectangle");
    expect(hit).toBeDefined();
    expect(hit!.status).toBe("confirmed");
    expect(hit!.bias).toBe("neutral");
    expect(hit!.category).toBe("neutral");
    expect(hit!.neckline).toBeCloseTo(110.4, 2);
    expect(hit!.target).toBeCloseTo(121.2, 2);
    expect(hit!.points.length).toBeGreaterThanOrEqual(4);
    expect(hitOf(candles, "rectangle")!.target!).toBeGreaterThan(hit!.neckline!);
  });

  it("rejects a rectangle on a monotonic trend", () => {
    const trending = pathSeries([
      [0, 100],
      [20, 120],
      [40, 140],
      [60, 160],
    ]);
    expect(hitOf(trending, "rectangle")).toBeUndefined();
  });

  it("detects ascending and descending parallel channels", () => {
    const up = hitOf(ascendingChannelFixture(), "ascending-channel");
    expect(up).toBeDefined();
    expect(up!.bias).toBe("neutral");
    expect(up!.status).not.toBe("failed");
    expect(up!.target).not.toBe(up!.neckline);
    expect(up!.points.length).toBeGreaterThanOrEqual(6);

    const down = hitOf(descendingChannelFixture(), "descending-channel");
    expect(down).toBeDefined();
    expect(down!.bias).toBe("neutral");
    expect(down!.status).not.toBe("failed");
    expect(down!.target).not.toBe(down!.neckline);
  });

  it("does not call a converging rising wedge a channel", () => {
    const wedge = pathSeries([
      [0, 112],
      [10, 110],
      [18, 102],
      [26, 114],
      [34, 109],
      [42, 118],
      [50, 116],
      [58, 122],
      [66, 112],
    ]);
    const hits = detectFixture(wedge);
    expect(hits.some((hit) => hit.type === "ascending-channel" || hit.type === "descending-channel")).toBe(false);
  });

  it("detects a high tight flag and rejects a deep flag", () => {
    const hit = hitOf(highTightFlagFixture(), "high-tight-flag");
    expect(hit).toBeDefined();
    expect(hit!.bias).toBe("bullish");
    expect(hit!.category).toBe("continuation");
    expect(hit!.status).toBe("confirmed");
    expect(hit!.target!).toBeGreaterThan(hit!.neckline!);

    const deepFlag = pathSeries([
      [0, 105],
      [4, 95],
      [12, 130],
      [16, 128],
      [20, 120],
      [24, 118],
      [28, 132],
      [34, 140],
    ]);
    expect(hitOf(deepFlag, "high-tight-flag")).toBeUndefined();
  });

  it("detects a flat base after an advance and rejects a sideways base", () => {
    const hit = hitOf(flatBaseFixture(), "flat-base");
    expect(hit).toBeDefined();
    expect(hit!.bias).toBe("bullish");
    expect(hit!.status).toBe("confirmed");
    expect(hit!.target!).toBeGreaterThan(hit!.neckline!);

    const sideways = pathSeries(
      [
        [0, 100],
        [4, 101.5],
        [8, 98.5],
        [12, 101.5],
        [16, 98.5],
        [20, 101.5],
        [24, 98.5],
        [28, 101.5],
        [32, 98.5],
        [36, 101.5],
        [40, 98.5],
        [44, 101.5],
        [48, 98.5],
      ],
      0.2,
    );
    expect(hitOf(sideways, "flat-base")).toBeUndefined();
  });

  it("detects three weeks tight and rejects it without a prior advance", () => {
    const hit = hitOf(threeWeeksTightFixture(), "three-weeks-tight");
    expect(hit).toBeDefined();
    expect(hit!.bias).toBe("bullish");
    expect(hit!.status).toBe("confirmed");
    expect(hit!.target!).toBeGreaterThan(hit!.neckline!);

    const flat = pathSeries(
      [
        [0, 100],
        [9, 100],
        [11, 100.2],
        [13, 99.9],
        [15, 100.1],
        [17, 99.95],
        [19, 100.05],
        [21, 99.9],
        [23, 100.1],
        [25, 100],
        [27, 100.15],
        [29, 99.95],
        [31, 100.1],
        [33, 100],
        [36, 103],
      ],
      0.2,
    );
    expect(hitOf(flat, "three-weeks-tight")).toBeUndefined();
  });

  it("detects confirmed V tops and V bottoms", () => {
    const top = hitOf(vTopFixture(), "v-top");
    expect(top).toBeDefined();
    expect(top!.bias).toBe("bearish");
    expect(top!.status).toBe("confirmed");
    expect(top!.target!).toBeLessThan(top!.neckline!);

    const bottom = hitOf(vBottomFixture(), "v-bottom");
    expect(bottom).toBeDefined();
    expect(bottom!.bias).toBe("bullish");
    expect(bottom!.status).toBe("confirmed");
    expect(bottom!.target!).toBeGreaterThan(bottom!.neckline!);
  });

  it("does not call a gradual arc a V reversal", () => {
    const arc = pathSeries([
      [0, 100],
      [15, 106],
      [30, 100],
      [45, 106],
      [60, 100],
    ]);
    const hits = detectFixture(arc);
    expect(hits.some((hit) => hit.type === "v-top" || hit.type === "v-bottom")).toBe(false);
  });

  it("detects diamond tops and bottoms as broadening-then-converging", () => {
    const top = hitOf(diamondTopFixture(), "diamond-top");
    expect(top).toBeDefined();
    expect(top!.bias).toBe("bearish");
    expect(top!.status).toBe("confirmed");
    expect(top!.target!).toBeLessThan(top!.neckline!);
    expect(top!.points.length).toBeGreaterThanOrEqual(8);

    const bottom = hitOf(diamondBottomFixture(), "diamond-bottom");
    expect(bottom).toBeDefined();
    expect(bottom!.bias).toBe("bullish");
    expect(bottom!.status).toBe("confirmed");
    expect(bottom!.target!).toBeGreaterThan(bottom!.neckline!);
  });

  it("does not call a rectangle a diamond", () => {
    const hits = detectFixture(rectangleFixture());
    expect(hits.some((hit) => hit.type === "diamond-top" || hit.type === "diamond-bottom")).toBe(false);
  });

  it("detects ascending and descending broadening wedges", () => {
    const up = hitOf(ascendingBroadeningWedgeFixture(), "ascending-broadening-wedge");
    expect(up).toBeDefined();
    expect(up!.bias).toBe("bearish");
    expect(up!.category).toBe("reversal");
    expect(up!.target!).toBeLessThan(up!.neckline!);

    const down = hitOf(descendingBroadeningWedgeFixture(), "descending-broadening-wedge");
    expect(down).toBeDefined();
    expect(down!.bias).toBe("bullish");
    expect(down!.category).toBe("reversal");
    expect(down!.target!).toBeGreaterThan(down!.neckline!);
  });

  it("detects right-angled ascending and descending broadening formations", () => {
    const up = hitOf(rightAngledAscendingFixture(), "right-angled-ascending-broadening");
    expect(up).toBeDefined();
    expect(up!.bias).toBe("bearish");
    expect(up!.target!).toBeLessThan(up!.neckline!);

    const down = hitOf(rightAngledDescendingFixture(), "right-angled-descending-broadening");
    expect(down).toBeDefined();
    expect(down!.bias).toBe("bullish");
    expect(down!.target!).toBeGreaterThan(down!.neckline!);
  });

  it("does not label parallel channels as broadening wedges", () => {
    const hits = detectFixture(ascendingChannelFixture());
    const broadeningTypes = new Set([
      "ascending-broadening-wedge",
      "descending-broadening-wedge",
      "right-angled-ascending-broadening",
      "right-angled-descending-broadening",
    ]);
    expect(hits.some((hit) => broadeningTypes.has(hit.type))).toBe(false);
  });

  it("detects Big W and Big M variants with wide, deep criteria", () => {
    const w = hitOf(bigWFixture(), "big-w");
    expect(w).toBeDefined();
    expect(w!.bias).toBe("bullish");
    expect(w!.status).toBe("confirmed");
    expect(w!.target!).toBeGreaterThan(w!.neckline!);

    const m = hitOf(bigMFixture(), "big-m");
    expect(m).toBeDefined();
    expect(m!.bias).toBe("bearish");
    expect(m!.status).toBe("confirmed");
    expect(m!.target!).toBeLessThan(m!.neckline!);

    const narrowBottom = pathSeries([
      [0, 120],
      [10, 100],
      [18, 110],
      [26, 99.5],
      [36, 116],
    ]);
    expect(hitOf(narrowBottom, "big-w")).toBeUndefined();
    const narrowTop = pathSeries([
      [0, 100],
      [10, 120],
      [18, 110],
      [26, 120.5],
      [36, 104],
    ]);
    expect(hitOf(narrowTop, "big-m")).toBeUndefined();
  });

  it("detects three rising valleys and three falling peaks", () => {
    const rising = hitOf(threeRisingValleysFixture(), "three-rising-valleys");
    expect(rising).toBeDefined();
    expect(rising!.bias).toBe("bullish");
    expect(rising!.status).toBe("confirmed");
    expect(rising!.target!).toBeGreaterThan(rising!.neckline!);

    const falling = hitOf(threeFallingPeaksFixture(), "three-falling-peaks");
    expect(falling).toBeDefined();
    expect(falling!.bias).toBe("bearish");
    expect(falling!.status).toBe("confirmed");
    expect(falling!.target!).toBeLessThan(falling!.neckline!);

    const tripleBottom = pathSeries([
      [0, 120],
      [8, 100],
      [14, 110],
      [22, 99.5],
      [28, 110],
      [36, 100],
      [46, 116],
    ]);
    expect(hitOf(tripleBottom, "three-rising-valleys")).toBeUndefined();
    const tripleTop = pathSeries([
      [0, 100],
      [8, 120],
      [14, 110],
      [22, 120.5],
      [28, 110.5],
      [36, 120],
      [46, 104],
    ]);
    expect(hitOf(tripleTop, "three-falling-peaks")).toBeUndefined();
  });

  it("detects bullish and bearish measured moves with targets one leg from the pullback", () => {
    const bull = hitOf(measuredMoveBullFixture(), "measured-move");
    expect(bull).toBeDefined();
    expect(bull!.bias).toBe("bullish");
    expect(bull!.status).toBe("confirmed");
    expect(bull!.neckline).toBeCloseTo(140.4, 1);
    expect(bull!.target).toBeCloseTo(156.4, 1);
    expect(bull!.target!).toBeGreaterThan(bull!.neckline!);

    const bear = hitOf(measuredMoveBearFixture(), "measured-move");
    expect(bear).toBeDefined();
    expect(bear!.bias).toBe("bearish");
    expect(bear!.status).toBe("confirmed");
    expect(bear!.neckline).toBeCloseTo(109.6, 1);
    expect(bear!.target).toBeCloseTo(93.6, 1);
    expect(bear!.target!).toBeLessThan(bear!.neckline!);

    const deepPullback = pathSeries([
      [0, 100],
      [8, 110],
      [12, 116],
      [20, 108],
      [30, 130],
      [38, 112],
      [50, 150],
    ]);
    expect(hitOf(deepPullback, "measured-move")).toBeUndefined();
  });

  it("detects island tops and bottoms and ignores continuous bars", () => {
    const top = hitOf(islandFixture(true), "island-reversal");
    expect(top).toBeDefined();
    expect(top!.bias).toBe("bearish");
    expect(top!.status).toBe("confirmed");
    expect(top!.target!).toBeLessThan(top!.neckline!);

    const bottom = hitOf(islandFixture(false), "island-reversal");
    expect(bottom).toBeDefined();
    expect(bottom!.bias).toBe("bullish");
    expect(bottom!.status).toBe("confirmed");
    expect(bottom!.target!).toBeGreaterThan(bottom!.neckline!);

    const continuous: Candle[] = [];
    for (let index = 0; index < 30; index += 1) {
      const price = 100 + index * 0.2;
      continuous.push(ohlcBar(index, price, price + 2, price - 2, price));
    }
    expect(hitOf(continuous, "island-reversal")).toBeUndefined();
    expect(detectGaps(continuous, { lookback: 100 })).toEqual([]);
  });
});

describe("gap detection and classification", () => {
  it("classifies breakaway, runaway and exhaustion gaps from trend, location and volume", () => {
    const breakaway = detectGaps(gapFixture("breakaway"), { lookback: 100 });
    const b = breakaway.find((gap) => gap.kind === "breakaway");
    expect(b).toBeDefined();
    expect(b!.direction).toBe("up");
    expect(b!.type).toBe("breakaway-gap");
    expect(b!.label).toBe("Breakaway gap");
    expect(b!.bias).toBe("bullish");
    expect(b!.gapLow).toBeLessThan(b!.gapHigh);
    expect(b!.sizePct).toBeGreaterThanOrEqual(0.5);
    expect(b!.volumeRatio).toBeGreaterThanOrEqual(1.5);
    expect(b!.filled).toBe(false);
    expect(b!.fillIndex).toBeNull();

    const runaway = detectGaps(gapFixture("runaway"), { lookback: 100 });
    const r = runaway.find((gap) => gap.kind === "runaway");
    expect(r).toBeDefined();
    expect(r!.type).toBe("runaway-gap");
    expect(r!.trendPct).toBeGreaterThanOrEqual(5);

    const exhaustion = detectGaps(gapFixture("exhaustion"), { lookback: 100 });
    const e = exhaustion.find((gap) => gap.kind === "exhaustion");
    expect(e).toBeDefined();
    expect(e!.type).toBe("exhaustion-gap");
    expect(e!.trendPct).toBeGreaterThanOrEqual(12);
    expect(e!.volumeRatio).toBeGreaterThanOrEqual(1.5);
  });

  it("reports common gap downs and updates fill state", () => {
    const down = detectGaps(gapFixture("down"), { lookback: 100 });
    const d = down.find((gap) => gap.index === 20);
    expect(d).toBeDefined();
    expect(d!.direction).toBe("down");
    expect(d!.kind).toBe("common");
    expect(d!.type).toBe("gap-down");
    expect(d!.label).toBe("Gap down");
    expect(d!.bias).toBe("bearish");

    const breakaway = gapFixture("breakaway");
    const gapLow = detectGaps(breakaway, { lookback: 100 }).find((gap) => gap.index === 25)!.gapLow;
    breakaway.push(ohlcBar(28, 102, 102.5, gapLow - 0.5, 100, 1500));
    const filled = detectGaps(breakaway, { lookback: 100 }).find((gap) => gap.index === 25)!;
    expect(filled.filled).toBe(true);
    expect(filled.fillIndex).toBe(28);
  });

  it("exposes gap hits only when requested and never by default", () => {
    const candles = gapFixture("breakaway");
    const defaultTypes = new Set(detectFixture(candles).map((hit) => hit.type));
    expect(defaultTypes.has("breakaway-gap")).toBe(false);
    expect(defaultTypes.has("gap-up")).toBe(false);

    const optIn = detectFixture(candles, { includeGaps: true });
    const hit = optIn.find((entry) => entry.type === "breakaway-gap");
    expect(hit).toBeDefined();
    expect(hit!.category).toBe("gap");
    expect(hit!.bias).toBe("bullish");
    expect(hit!.status).toBe("confirmed");
    expect(hit!.points.length).toBe(2);
    expect(hit!.target!).toBeGreaterThan(hit!.neckline!);
  });

  it("returns no gaps for a continuous, overlapping series", () => {
    const continuous = Array.from({ length: 40 }, (_, index) => {
      const price = 100 + Math.sin(index / 4) * 4;
      return ohlcBar(index, price, price + 2.5, price - 2.5, price);
    });
    expect(detectGaps(continuous, { lookback: 100 })).toEqual([]);
  });
});

describe("pattern catalogue", () => {
  const IMPLEMENTED: ChartPatternType[] = [
    "double-top",
    "double-bottom",
    "triple-top",
    "triple-bottom",
    "head-and-shoulders",
    "inverse-head-and-shoulders",
    "ascending-triangle",
    "descending-triangle",
    "symmetrical-triangle",
    "rising-wedge",
    "falling-wedge",
    "broadening-triangle",
    "bull-flag",
    "bear-flag",
    "bull-pennant",
    "bear-pennant",
    "cup-and-handle",
    "inverted-cup-and-handle",
    "rounding-top",
    "rounding-bottom",
    "rectangle",
    "ascending-channel",
    "descending-channel",
    "high-tight-flag",
    "flat-base",
    "three-weeks-tight",
    "breakaway-gap",
    "runaway-gap",
    "exhaustion-gap",
    "gap-up",
    "gap-down",
    "v-top",
    "v-bottom",
    "diamond-top",
    "diamond-bottom",
    "ascending-broadening-wedge",
    "descending-broadening-wedge",
    "right-angled-ascending-broadening",
    "right-angled-descending-broadening",
    "big-w",
    "big-m",
    "three-rising-valleys",
    "three-falling-peaks",
    "measured-move",
    "island-reversal",
  ];

  it("lists every implemented type and marks the not-yet-detected client names honestly", () => {
    const ids = PATTERN_LIBRARY.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    const detected = PATTERN_LIBRARY.filter((entry) => entry.detected);
    expect(detected.length).toBe(IMPLEMENTED.length);
    for (const type of IMPLEMENTED) {
      const entry = PATTERN_LIBRARY.find((item) => item.type === type);
      expect(entry).toBeDefined();
      expect(entry!.id).toBe(type);
      expect(entry!.detected).toBe(true);
      expect(entry!.name.length).toBeGreaterThan(0);
      expect(entry!.description.length).toBeGreaterThan(10);
      expect(entry!.howDetected.length).toBeGreaterThan(10);
    }
    for (const entry of detected) {
      expect(entry.type).toBe(entry.id);
      expect(["reversal", "bilateral", "continuation", "gap"]).toContain(entry.category);
    }
    for (const id of [
      "pipe-bottom",
      "pipe-top",
      "horn-bottom",
      "horn-top",
      "dead-cat-bounce",
      "complex-head-and-shoulders",
      "adam-and-eve-double-bottom",
      "adam-and-eve-double-top",
    ]) {
      const entry = PATTERN_LIBRARY.find((item) => item.id === id);
      expect(entry).toBeDefined();
      expect(entry!.detected).toBe(false);
      expect(entry!.type).toBeUndefined();
      expect(entry!.howDetected.toLowerCase()).toContain("not detected yet");
    }
    expect(new Set(PATTERN_LIBRARY.map((entry) => entry.category))).toEqual(
      new Set(["reversal", "bilateral", "continuation", "gap"]),
    );
  });
});

describe("new pattern causality and performance", () => {
  const NEW_GEOMETRIC_FIXTURES: Array<{
    type: ChartPatternType;
    candles: Candle[];
    pivotEnded: boolean;
  }> = [
    { type: "rectangle", candles: rectangleFixture(), pivotEnded: true },
    { type: "ascending-channel", candles: ascendingChannelFixture(), pivotEnded: true },
    { type: "descending-channel", candles: descendingChannelFixture(), pivotEnded: true },
    { type: "high-tight-flag", candles: highTightFlagFixture(), pivotEnded: true },
    { type: "flat-base", candles: flatBaseFixture(), pivotEnded: false },
    { type: "three-weeks-tight", candles: threeWeeksTightFixture(), pivotEnded: false },
    { type: "v-top", candles: vTopFixture(), pivotEnded: true },
    { type: "v-bottom", candles: vBottomFixture(), pivotEnded: true },
    { type: "diamond-top", candles: diamondTopFixture(), pivotEnded: true },
    { type: "diamond-bottom", candles: diamondBottomFixture(), pivotEnded: true },
    { type: "ascending-broadening-wedge", candles: ascendingBroadeningWedgeFixture(), pivotEnded: true },
    { type: "descending-broadening-wedge", candles: descendingBroadeningWedgeFixture(), pivotEnded: true },
    { type: "right-angled-ascending-broadening", candles: rightAngledAscendingFixture(), pivotEnded: true },
    { type: "right-angled-descending-broadening", candles: rightAngledDescendingFixture(), pivotEnded: true },
    { type: "big-w", candles: bigWFixture(), pivotEnded: true },
    { type: "big-m", candles: bigMFixture(), pivotEnded: true },
    { type: "three-rising-valleys", candles: threeRisingValleysFixture(), pivotEnded: true },
    { type: "three-falling-peaks", candles: threeFallingPeaksFixture(), pivotEnded: true },
    { type: "measured-move", candles: measuredMoveBullFixture(), pivotEnded: true },
    { type: "island-reversal", candles: islandFixture(true), pivotEnded: false },
  ];

  it("keeps earlier hits stable when later sessions are appended (no look-ahead)", () => {
    for (const fixture of NEW_GEOMETRIC_FIXTURES) {
      const full = detectFixture(fixture.candles);
      const fullHit = full.find((hit) => hit.type === fixture.type);
      expect(fullHit, fixture.type).toBeDefined();
      const cut = fixture.candles.length - 1;
      const preview = detectFixture(fixture.candles.slice(0, cut));
      const match = preview.find(
        (hit) =>
          hit.type === fixture.type &&
          hit.endIndex === fullHit!.endIndex &&
          hit.startIndex === fullHit!.startIndex,
      );
      expect(match, `${fixture.type} on prefix`).toBeDefined();
      expect(match!.bias).toBe(fullHit!.bias);
      expect(match!.neckline).toBeCloseTo(fullHit!.neckline!, 8);
      expect(match!.target).toBeCloseTo(fullHit!.target!, 8);
      expect(match!.points.map((point) => `${point.index}:${point.kind}:${point.price}`)).toEqual(
        fullHit!.points.map((point) => `${point.index}:${point.kind}:${point.price}`),
      );
      // A confirmation may appear later, but a confirmed/failed prefix hit
      // must never rewrite its status backwards.
      if (match!.status !== "forming") expect(fullHit!.status).toBe(match!.status);
      // Pivot-defined patterns never end inside the unconfirmed right edge.
      if (fixture.pivotEnded) {
        expect(fullHit!.endIndex).toBeLessThanOrEqual(fixture.candles.length - 1 - 2);
      }
    }
  });

  it("keeps gap classification and hit geometry stable on a prefix", () => {
    const candles = gapFixture("breakaway");
    const fullGap = detectGaps(candles, { lookback: 100 }).find((gap) => gap.index === 25)!;
    const prefix = candles.slice(0, 27);
    const prefixGap = detectGaps(prefix, { lookback: 100 }).find((gap) => gap.index === 25)!;
    expect(prefixGap.kind).toBe(fullGap.kind);
    expect(prefixGap.type).toBe(fullGap.type);
    expect(prefixGap.gapLow).toBe(fullGap.gapLow);
    expect(prefixGap.gapHigh).toBe(fullGap.gapHigh);
    expect(prefixGap.volumeRatio).toBeCloseTo(fullGap.volumeRatio, 8);

    const fullHit = hitOf(candles, "breakaway-gap", { includeGaps: true })!;
    const prefixHit = hitOf(prefix, "breakaway-gap", { includeGaps: true })!;
    expect(prefixHit.endIndex).toBe(fullHit.endIndex);
    expect(prefixHit.neckline).toBeCloseTo(fullHit.neckline!, 8);
    expect(prefixHit.target).toBeCloseTo(fullHit.target!, 8);
    expect(prefixHit.status).toBe(fullHit.status);
  });

  it("detects a 3,000-session series within a reasonable time", () => {
    const candles: Candle[] = [];
    for (let index = 0; index < 3000; index += 1) {
      const price = 100 + Math.sin(index / 17) * 12 + Math.sin(index / 5) * 2 + index * 0.01;
      candles.push(bar(dayString(index), price, 1, 1000 + (index % 7) * 100));
    }
    const started = Date.now();
    const hits = detectChartPatterns(candles);
    const elapsed = Date.now() - started;
    expect(Array.isArray(hits)).toBe(true);
    expect(elapsed).toBeLessThan(1500);
  });
});
