import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import {
  BASE_PATTERN_IDS,
  BASE_PATTERN_LABELS,
  basePatternBias,
  detectBasePatterns,
  summarizeBasePatterns,
  type BasePatternId,
} from "./basePatterns";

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

function flat(count: number, price = 100, wick = 0.5, start = 0): Candle[] {
  return Array.from({ length: count }, (_, index) =>
    bar(dayString(start + index), price, price + wick, price - wick, price),
  );
}

function ramp(
  count: number,
  from: number,
  to: number,
  start: number,
  wick = 0.4,
): Candle[] {
  const out: Candle[] = [];
  for (let index = 0; index < count; index += 1) {
    const open = from + ((to - from) * index) / count;
    const close = from + ((to - from) * (index + 1)) / count;
    out.push(
      bar(
        dayString(start + index),
        open,
        Math.max(open, close) + wick,
        Math.min(open, close) - wick,
        close,
      ),
    );
  }
  return out;
}

interface FixtureOptions {
  prior: "rally" | "drop";
  impulse: "up" | "down";
}

function buildFixture({ prior, impulse }: FixtureOptions): Candle[] {
  // 8 flat baseline sessions (close 100 at index 5), 8-session prior leg, a
  // 4-session tight base (width 1.0) and an impulse body of 5.0. The last leg
  // candle has an oversized wick so it can never be folded into the tight base.
  const baseline = flat(8, 100, 0.5, 0);
  const priorLeg = ramp(8, prior === "rally" ? 94 : 106, prior === "rally" ? 106 : 94, 8);
  const legEnd = priorLeg[priorLeg.length - 1]!;
  priorLeg[priorLeg.length - 1] =
    prior === "rally"
      ? bar(legEnd.timestamp.slice(0, 10), legEnd.open, 108.5, legEnd.low, 106)
      : bar(legEnd.timestamp.slice(0, 10), legEnd.open, 96, 91.5, 94);
  const basePrice = prior === "rally" ? 106 : 94;
  const base = Array.from({ length: 4 }, (_, index) =>
    bar(
      dayString(16 + index),
      basePrice,
      basePrice + 0.5,
      basePrice - 0.5,
      basePrice + (index % 2 === 0 ? 0.2 : -0.2),
    ),
  );
  const body = 5;
  const impulseBar =
    impulse === "up"
      ? bar(dayString(20), basePrice, basePrice + body + 0.2, basePrice - 0.2, basePrice + body)
      : bar(dayString(20), basePrice, basePrice + 0.2, basePrice - body - 0.2, basePrice - body);
  return [...baseline, ...priorLeg, ...base, impulseBar];
}

function expectedId(prior: "rally" | "drop", impulse: "up" | "down"): BasePatternId {
  if (prior === "rally") return impulse === "up" ? "rbr" : "rbd";
  return impulse === "up" ? "dbr" : "dbd";
}

describe("supply/demand base patterns", () => {
  it("exports the four pattern ids, labels and biases", () => {
    expect([...BASE_PATTERN_IDS]).toEqual(["rbr", "dbr", "dbd", "rbd"]);
    expect(BASE_PATTERN_LABELS.rbr).toMatch(/Rally–Base–Rally/);
    expect(basePatternBias("rbr")).toBe("bullish");
    expect(basePatternBias("dbr")).toBe("bullish");
    expect(basePatternBias("dbd")).toBe("bearish");
    expect(basePatternBias("rbd")).toBe("bearish");
  });

  const cases: Array<{ prior: "rally" | "drop"; impulse: "up" | "down"; id: BasePatternId; bias: "bullish" | "bearish" }> = [
    { prior: "rally", impulse: "up", id: "rbr", bias: "bullish" },
    { prior: "drop", impulse: "up", id: "dbr", bias: "bullish" },
    { prior: "drop", impulse: "down", id: "dbd", bias: "bearish" },
    { prior: "rally", impulse: "down", id: "rbd", bias: "bearish" },
  ];

  for (const testCase of cases) {
    it(`detects ${testCase.id.toUpperCase()} with base geometry, prior leg, impulse and freshness`, () => {
      const candles = buildFixture(testCase);
      const hits = detectBasePatterns(candles);
      expect(hits.length).toBeGreaterThanOrEqual(1);
      const hit = hits[0]!;
      expect(hit.id).toBe(expectedId(testCase.prior, testCase.impulse));
      expect(hit.pattern).toBe(testCase.id);
      expect(hit.label).toBe(BASE_PATTERN_LABELS[testCase.id]);
      expect(hit.priorLeg).toBe(testCase.prior);
      expect(hit.bias).toBe(testCase.bias);
      expect(hit.baseStart).toBe(16);
      expect(hit.baseEnd).toBe(19);
      expect(hit.impulseIndex).toBe(20);
      expect(hit.date).toBe(dayString(20));
      const basePrice = testCase.prior === "rally" ? 106 : 94;
      expect(hit.low).toBeCloseTo(basePrice - 0.5, 2);
      expect(hit.high).toBeCloseTo(basePrice + 0.5, 2);
      expect(hit.fresh).toBe(true);
      expect(hit.confidence).toBeGreaterThanOrEqual(35);
      expect(hit.confidence).toBeLessThanOrEqual(92);
      expect(hit.description).toMatch(/tight base/);
      expect(hit.description).toMatch(/impulse/);
      expect(hit.description).toMatch(/fresh/);
      expect(hit.note).toMatch(/not a forecast/);
      const summary = summarizeBasePatterns(hits);
      expect(summary.total).toBe(hits.length);
      expect(summary.byPattern[testCase.id]).toBeGreaterThanOrEqual(1);
    });
  }

  it("marks a base as no longer fresh once a later session trades back into the zone", () => {
    const candles = buildFixture({ prior: "rally", impulse: "up" });
    const before = detectBasePatterns(candles)[0]!;
    expect(before.fresh).toBe(true);
    const revisited = [
      ...candles,
      bar(dayString(21), 111, 111.2, 105.6, 105.8),
    ];
    const after = detectBasePatterns(revisited).find((hit) => hit.impulseIndex === 20)!;
    expect(after).toBeDefined();
    expect(after.fresh).toBe(false);
    expect(after.baseStart).toBe(before.baseStart);
    expect(after.baseEnd).toBe(before.baseEnd);
    expect(after.low).toBeCloseTo(before.low, 2);
    expect(after.high).toBeCloseTo(before.high, 2);
    expect(after.pattern).toBe(before.pattern);
    expect(after.confidence).toBeLessThan(before.confidence);
  });

  it("has no look-ahead: the pattern appears only when the impulse candle exists", () => {
    const candles = buildFixture({ prior: "drop", impulse: "up" });
    expect(candles).toHaveLength(21);
    // Through the base end (indices 0..19) the impulse has not happened yet.
    expect(detectBasePatterns(candles.slice(0, 20))).toEqual([]);
    const full = detectBasePatterns(candles);
    expect(full).toHaveLength(1);
    const prefix = detectBasePatterns(candles.slice(0, 21));
    expect(prefix).toHaveLength(1);
    expect(prefix[0]).toMatchObject({
      pattern: full[0]!.pattern,
      baseStart: 16,
      baseEnd: 19,
      impulseIndex: 20,
      priorLeg: "drop",
    });
  });

  it("returns no hits for noisy wide candles, a tiny impulse, or an impulse without a prior leg", () => {
    const noise: Candle[] = [];
    let price = 100;
    for (let index = 0; index < 40; index += 1) {
      const up = index % 2 === 0;
      const open = price;
      const close = up ? price + 4 : price - 4;
      noise.push(
        bar(
          dayString(index),
          open,
          Math.max(open, close) + 3,
          Math.min(open, close) - 3,
          close,
        ),
      );
      price = close;
    }
    expect(detectBasePatterns(noise)).toEqual([]);

    const tinyImpulse = [
      ...flat(20, 100, 0.5, 0),
      ...Array.from({ length: 4 }, (_, index) =>
        bar(dayString(20 + index), 100, 100.5, 99.5, 100.2),
      ),
      bar(dayString(24), 100, 101.4, 99.9, 101.2),
    ];
    expect(detectBasePatterns(tinyImpulse)).toEqual([]);

    const noPriorLeg = [
      ...flat(20, 100, 0.5, 0),
      ...Array.from({ length: 4 }, (_, index) =>
        bar(dayString(20 + index), 100, 100.5, 99.5, 100.2),
      ),
      bar(dayString(24), 100, 105.3, 99.9, 105),
    ];
    expect(detectBasePatterns(noPriorLeg)).toEqual([]);
    expect(detectBasePatterns(flat(10))).toEqual([]);
  });

  it("respects the limit and returns newest impulse first", () => {
    const fixture = buildFixture({ prior: "rally", impulse: "up" });
    const earlier = buildFixture({ prior: "rally", impulse: "up" }).map((candle) => ({
      ...candle,
      timestamp: candle.timestamp.replace("2025-01", "2024-12"),
    }));
    const combined = [...earlier, ...fixture];
    const hits = detectBasePatterns(combined, { limit: 2 });
    expect(hits.length).toBeLessThanOrEqual(2);
    for (let index = 1; index < hits.length; index += 1) {
      expect(hits[index - 1]!.impulseIndex).toBeGreaterThan(hits[index]!.impulseIndex);
    }
  });
});
