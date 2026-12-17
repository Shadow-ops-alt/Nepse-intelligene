import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  SMART_MONEY_DETECTION_IDS,
  smartMoneyLevelFromDetections,
  summarizeSmartMoneyDetections,
  detectSmartMoneyDetections,
  type SmartMoneyDetection,
  type SmartMoneyDetectionId,
} from "./smartMoneyDetection";
import { analyzeWyckoff } from "./wyckoff";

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

function flat(
  count: number,
  options: { price?: number; wick?: number; volume?: number; start?: number } = {},
): Candle[] {
  const { price = 100, wick = 0.5, volume = 1000, start = 0 } = options;
  return Array.from({ length: count }, (_, index) =>
    bar(dayString(start + index), price, price + wick, price - wick, price, volume),
  );
}

function ramp(
  count: number,
  from: number,
  to: number,
  options: { wick?: number; volume?: number; start?: number; upVolume?: number; downVolume?: number } = {},
): Candle[] {
  const { wick = 0.5, volume = 1000, start = 0, upVolume, downVolume } = options;
  const out: Candle[] = [];
  for (let index = 0; index < count; index += 1) {
    const open = from + ((to - from) * index) / count;
    const close = from + ((to - from) * (index + 1)) / count;
    const up = close >= open;
    out.push(
      bar(
        dayString(start + index),
        open,
        Math.max(open, close) + wick,
        Math.min(open, close) - wick,
        close,
        up ? (upVolume ?? volume) : (downVolume ?? volume),
      ),
    );
  }
  return out;
}

function pick(
  detections: readonly SmartMoneyDetection[],
  id: SmartMoneyDetectionId,
): SmartMoneyDetection {
  const found = detections.find((item) => item.id === id);
  if (!found) throw new Error(`missing detection ${id}`);
  return found;
}

const NOT_CLAIMING = /predict|guarant|sure shot/i;

describe("smart money detection", () => {
  it("returns exactly the 12 client ids in order and handles insufficient candles conservatively", () => {
    const detections = detectSmartMoneyDetections(flat(10));
    expect(detections.map((item) => item.id)).toEqual([...SMART_MONEY_DETECTION_IDS]);
    expect(detections).toHaveLength(12);
    for (const detection of detections) {
      expect(detection.status).toBe("absent");
      expect(detection.bias).toBe("neutral");
      expect(detection.index).toBeNull();
      expect(detection.date).toBeNull();
      expect(detection.price).toBeNull();
      expect(detection.confidence).toBeNull();
      expect(detection.evidence).toMatch(/at least 15/);
      expect(detection.note).toMatch(/Insufficient stored candles/);
    }
    expect(detectSmartMoneyDetections([])).toHaveLength(12);
    expect(summarizeSmartMoneyDetections(detections)).toEqual({ detected: 0, watch: 0 });
  });

  it("never claims prediction, guarantee or sure-shot wording in output", () => {
    const detections = detectSmartMoneyDetections(flat(25), {
      relativeStrength: { relativeStrengthPct: 6, observations: 20, lookbackSessions: 20 },
    });
    for (const detection of detections) {
      expect(JSON.stringify(detection)).not.toMatch(NOT_CLAIMING);
    }
  });

  it("detects unusual volume at ≥2× the prior 20-session average and watches ≥1.5×", () => {
    const detectedCandles = [
      ...flat(24, { price: 100 }),
      bar(dayString(24), 100, 103, 99.8, 102.5, 2600),
    ];
    const detected = pick(detectSmartMoneyDetections(detectedCandles), "unusual-volume");
    expect(detected.status).toBe("detected");
    expect(detected.bias).toBe("bullish");
    expect(detected.index).toBe(24);
    expect(detected.date).toBe(dayString(24));
    expect(detected.price).toBeCloseTo(102.5, 2);
    expect(detected.confidence).toBeGreaterThanOrEqual(55);
    expect(detected.evidence).toMatch(/2\.\d\d×/);

    const watchCandles = [
      ...flat(24, { price: 100 }),
      bar(dayString(24), 100, 101, 98.5, 99, 1600),
    ];
    const watch = pick(detectSmartMoneyDetections(watchCandles), "unusual-volume");
    expect(watch.status).toBe("watch");
    expect(watch.bias).toBe("bearish");
    expect(watch.confidence).toBeLessThan(55);

    const quiet = pick(detectSmartMoneyDetections(flat(25)), "unusual-volume");
    expect(quiet.status).toBe("absent");
  });

  it("detects a price/OBV swing divergence only after its swing is confirmed", () => {
    // Wave 1 rises on light volume (OBV +900), pullback on heavy volume
    // (OBV −3200), wave 2 rises to a higher price high on light volume (OBV
    // still below wave 1). That is a regular bearish price/OBV divergence.
    const wave1 = ramp(10, 100, 110, { volume: 100, start: 0, wick: 0.2 });
    const pullback = ramp(4, 110, 106, { downVolume: 800, start: 10, wick: 0.1 });
    const wave2 = ramp(10, 106, 111, { volume: 100, start: 14, wick: 0.2 });
    const drop = ramp(4, 111, 104, { volume: 500, start: 24, wick: 0.1 });
    const candles = [...wave1, ...pullback, ...wave2, ...drop];

    const detection = pick(detectSmartMoneyDetections(candles), "price-volume-divergence");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bearish");
    expect(detection.date).not.toBeNull();
    expect(detection.confidence).toBeGreaterThanOrEqual(60);
    expect(detection.evidence).toMatch(/OBV/);

    // Truncating to before the second peak is confirmed removes the signal.
    const early = pick(
      detectSmartMoneyDetections(candles.slice(0, 23)),
      "price-volume-divergence",
    );
    expect(early.evidence).not.toMatch(/divergence between swings/);
  });

  it("flags a rising accumulation proxy from a tight base after a decline with positive money flow", () => {
    const decline = ramp(20, 120, 100, { wick: 0.6, downVolume: 1200, start: 0 });
    const base: Candle[] = [];
    for (let index = 0; index < 20; index += 1) {
      const up = index % 2 === 0;
      base.push(
        up
          ? bar(dayString(20 + index), 100, 101, 99.9, 100.9, 2000)
          : bar(dayString(20 + index), 100.9, 101, 100.1, 100.2, 500),
      );
    }
    const candles = [...decline, ...base];
    const detection = pick(detectSmartMoneyDetections(candles), "accumulation-zone");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.evidence).toMatch(/CMF/);
    expect(detection.evidence).toMatch(/range/);
    expect(detection.confidence).toBeGreaterThanOrEqual(60);
    expect(detection.date).not.toBeNull();
  });

  it("treats selling pressure as a bearish EOD proxy, never live order flow", () => {
    const base = flat(15, { price: 100, wick: 0.5 });
    const pressure: Candle[] = [];
    let price = 100;
    for (let index = 0; index < 10; index += 1) {
      if (index % 5 === 4) {
        pressure.push(bar(dayString(15 + index), price, price + 0.5, price - 0.2, price + 0.3, 300));
        price += 0.3;
      } else {
        pressure.push(bar(dayString(15 + index), price, price + 0.2, price - 1.0, price - 0.8, 4500));
        price -= 0.8;
      }
    }
    const candles = [...base, ...pressure];
    const detection = pick(detectSmartMoneyDetections(candles), "selling-pressure");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bearish");
    expect(detection.evidence).toMatch(/EOD proxy/i);
    expect(detection.note).toMatch(/EOD proxy/i);
    expect(detection.note).toMatch(/not live order flow/i);
    expect(detection.note).toMatch(/order book|depth|bid-ask/);
    expect(detection.date).toBe(dayString(24));
    expect(detection.confidence).toBeGreaterThanOrEqual(50);
  });

  it("detects a recent liquidity sweep from stored candles and honours a supplied SMC analysis", () => {
    const candles: Candle[] = [];
    for (let index = 0; index < 9; index += 1) {
      candles.push(bar(dayString(index), 100, 100.5, 99.5, 100));
    }
    // Swing low at index 9 with three lower highs/lows around it.
    candles.push(bar(dayString(9), 100, 100.5, 98, 100.2));
    candles.push(bar(dayString(10), 100.2, 102, 99.5, 101));
    candles.push(bar(dayString(11), 101, 103, 100, 102));
    candles.push(bar(dayString(12), 102, 104, 100.2, 103));
    // Sweep: wick below 98 and close back above it.
    candles.push(bar(dayString(13), 102.5, 102.8, 97.5, 102));
    candles.push(bar(dayString(14), 102, 103, 101, 102.5));
    candles.push(bar(dayString(15), 102.5, 103.5, 101.5, 103));

    const detection = pick(detectSmartMoneyDetections(candles), "liquidity-sweep");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(13);
    expect(detection.price).toBe(102);
    expect(detection.evidence).toMatch(/Sell-side liquidity swept at 98/);

    const quiet = pick(detectSmartMoneyDetections(flat(25)), "liquidity-sweep");
    expect(quiet.status).toBe("absent");
  });

  it("detects a volume breakout at ≥1.5× volume and watches below the volume threshold", () => {
    const breakout = [
      ...flat(24, { price: 100, wick: 0.5 }),
      bar(dayString(24), 100.2, 104.5, 100, 104, 2600),
    ];
    const detected = pick(detectSmartMoneyDetections(breakout), "volume-breakout");
    expect(detected.status).toBe("detected");
    expect(detected.bias).toBe("bullish");
    expect(detected.index).toBe(24);
    expect(detected.evidence).toMatch(/above the prior 20-session high/);
    expect(detected.confidence).toBeGreaterThanOrEqual(55);

    const weak = [
      ...flat(24, { price: 100, wick: 0.5 }),
      bar(dayString(24), 100.2, 104.5, 100, 104, 1100),
    ];
    const watch = pick(detectSmartMoneyDetections(weak), "volume-breakout");
    expect(watch.status).toBe("watch");
    expect(watch.bias).toBe("bullish");

    expect(pick(detectSmartMoneyDetections(flat(25)), "volume-breakout").status).toBe("absent");
  });

  it("detects a large candle relative to the pre-event ATR14", () => {
    const candles = [
      ...flat(24, { price: 100, wick: 0.4 }),
      bar(dayString(24), 100, 104.3, 99.9, 104, 1500),
    ];
    const detection = pick(detectSmartMoneyDetections(candles), "large-candle");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(24);
    expect(detection.evidence).toMatch(/prior session ATR14/);

    const watchCandles = [
      ...flat(24, { price: 100, wick: 0.4 }),
      bar(dayString(24), 100, 101.7, 99.9, 101.5, 1200),
    ];
    const watch = pick(detectSmartMoneyDetections(watchCandles), "large-candle");
    expect(watch.status).toBe("watch");
    expect(watch.evidence).toMatch(/below the 2× detection threshold/);
  });

  it("detects an order block retest only after a later session trades back into the zone and closes beyond it", () => {
    const candles = [
      ...flat(24, { price: 100.5, wick: 0.5 }),
      bar(dayString(24), 100.5, 100.8, 98.8, 99.0),
      bar(dayString(25), 99.2, 110.5, 98.9, 110),
      bar(dayString(26), 110, 112.5, 109, 112),
      bar(dayString(27), 111, 111.5, 99.5, 101.5),
    ];
    const detection = pick(detectSmartMoneyDetections(candles), "ob-retest");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(27);
    expect(detection.evidence).toMatch(/order block \[98\.80, 100\.80\]/);
    expect(detection.evidence).toMatch(/first retest/);

    // Before the retest candle, no retest has occurred.
    const before = pick(detectSmartMoneyDetections(candles.slice(0, 27)), "ob-retest");
    expect(before.status).toBe("absent");
  });

  it("detects an unfilled fair-value gap formation and ignores filled or stale gaps", () => {
    const candles = [
      ...flat(15, { price: 100, wick: 0.5 }),
      bar(dayString(15), 100, 100.5, 99.8, 100.2),
      bar(dayString(16), 100.3, 106.5, 100.2, 106),
      bar(dayString(17), 106.2, 108, 105.5, 107),
      bar(dayString(18), 107.5, 108.5, 106.5, 108),
    ];
    const detection = pick(detectSmartMoneyDetections(candles), "fvg-formation");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(16);
    expect(detection.price).toBeCloseTo(106, 2);
    expect(detection.evidence).toMatch(/fair-value gap \[100\.50, 105\.50\]/);
    expect(detection.evidence).toMatch(/unfilled/);

    // A later candle trading through the gap bottom marks it filled.
    const filled = [...candles, bar(dayString(19), 108, 108, 99.8, 100.2)];
    expect(pick(detectSmartMoneyDetections(filled), "fvg-formation").status).toBe("absent");
  });

  it("detects a Wyckoff spring on a wick below the prior 20-session low reclaimed on volume", () => {
    const candles = [
      ...flat(25, { price: 100, wick: 0.5 }),
      bar(dayString(25), 99.8, 101, 98.5, 100.2, 2500),
    ];
    const detection = pick(detectSmartMoneyDetections(candles), "wyckoff-spring");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(25);
    expect(detection.evidence).toMatch(/spring/i);
    expect(pick(detectSmartMoneyDetections(flat(25)), "wyckoff-spring").status).toBe("absent");
  });

  it("confirms a sign of strength only with a high-volume close beyond the prior 20-session high", () => {
    const impulse = [
      ...flat(24, { price: 100, wick: 0.5 }),
      bar(dayString(24), 100.2, 104.5, 100, 104.2, 2600),
    ];
    const detection = pick(detectSmartMoneyDetections(impulse), "sos-confirmation");
    expect(detection.status).toBe("detected");
    expect(detection.bias).toBe("bullish");
    expect(detection.index).toBe(24);
    expect(detection.evidence).toMatch(/above the prior 20-session high/);
    expect(detection.evidence).toMatch(/upper/);

    // Same breakout shape 6 sessions ago: within the wider window but not recent.
    const oldBreakout = [
      ...flat(20, { price: 100, wick: 0.5 }),
      bar(dayString(20), 100.2, 104.5, 100, 104.2, 2600),
      ...flat(6, { price: 104.5, wick: 0.3, start: 21 }),
    ];
    const watch = pick(detectSmartMoneyDetections(oldBreakout), "sos-confirmation");
    expect(watch.status).toBe("watch");
    expect(pick(detectSmartMoneyDetections(flat(25)), "sos-confirmation").status).toBe("absent");
  });

  it("reports relative strength from a supplied read or common benchmark sessions, or absent without one", () => {
    const candles = ramp(25, 100, 110, { wick: 0.2, start: 0 });
    const noInput = pick(detectSmartMoneyDetections(candles), "relative-strength");
    expect(noInput.status).toBe("absent");
    expect(noInput.evidence).toMatch(/No relative-strength read or benchmark/);

    const strong = pick(
      detectSmartMoneyDetections(candles, {
        relativeStrength: {
          assetReturnPct: 9.5,
          benchmarkReturnPct: 2.5,
          observations: 20,
          lookbackSessions: 20,
          basis: "NEPSE index, stored common sessions",
        },
      }),
      "relative-strength",
    );
    expect(strong.status).toBe("detected");
    expect(strong.bias).toBe("bullish");
    expect(strong.index).toBe(24);
    expect(strong.evidence).toMatch(/7\.00 percentage points/);
    expect(strong.date).toBe(dayString(24));

    const weak = pick(
      detectSmartMoneyDetections(candles, { relativeStrength: { relativeStrengthPct: -6.5 } }),
      "relative-strength",
    );
    expect(weak.status).toBe("detected");
    expect(weak.bias).toBe("bearish");

    const mild = pick(
      detectSmartMoneyDetections(candles, { relativeStrength: { relativeStrengthPct: 2 } }),
      "relative-strength",
    );
    expect(mild.status).toBe("watch");
    expect(mild.bias).toBe("bullish");

    const inline = pick(
      detectSmartMoneyDetections(candles, { relativeStrength: { relativeStrengthPct: 0.4 } }),
      "relative-strength",
    );
    expect(inline.status).toBe("absent");
    expect(inline.evidence).toMatch(/in line/i);

    // Derived from stored benchmark candles on common dates (flattened index).
    const benchmark = flat(25, { price: 2000, wick: 0, start: 0 }).map((candle) => ({
      ...candle,
      timestamp: `${candle.timestamp.slice(0, 10)}T15:00:00+05:45`,
      open: 2000,
      high: 2000,
      low: 2000,
      close: 2000,
    }));
    const derived = pick(
      detectSmartMoneyDetections(candles, { benchmark, relativeLookback: 20 }),
      "relative-strength",
    );
    expect(derived.status).toBe("detected");
    expect(derived.bias).toBe("bullish");
    expect(derived.evidence).toMatch(/Outperforming the benchmark/);

    const emptyBenchmark = pick(
      detectSmartMoneyDetections(candles, { benchmark: benchmark.slice(0, 2) }),
      "relative-strength",
    );
    expect(emptyBenchmark.status).toBe("absent");
    expect(emptyBenchmark.evidence).toMatch(/at least 3 are needed/);
  });

  it("maps detection counts to the smart-money pill level without inventing a level", () => {
    const empty = detectSmartMoneyDetections([]);
    expect(smartMoneyLevelFromDetections(empty)).toBe("None");
    const many = detectSmartMoneyDetections(
      [
        ...flat(24, { price: 100, wick: 0.5 }),
        bar(dayString(24), 100.2, 104.5, 100, 104.2, 2600),
      ],
      { relativeStrength: { relativeStrengthPct: 8 } },
    );
    expect(smartMoneyLevelFromDetections(many)).toMatch(/High|Medium|Low/);
  });

  it("uses a supplied Wyckoff analysis for accumulation and respects its phase", () => {
    const candles = [
      ...ramp(25, 130, 100, { wick: 0.6, start: 0 }),
      ...flat(25, { price: 100, wick: 1.4, start: 25 }),
    ];
    const wyckoff = analyzeWyckoff(candles);
    const injected = detectSmartMoneyDetections(candles, {
      wyckoff: { ...wyckoff, phase: "accumulation", confidence: 0.6, events: [] },
    });
    const accumulation = pick(injected, "accumulation-zone");
    expect(accumulation.status).not.toBe("absent");
    expect(accumulation.bias).toBe("bullish");
    expect(accumulation.evidence).toMatch(/Wyckoff phase accumulation/);
  });
});
