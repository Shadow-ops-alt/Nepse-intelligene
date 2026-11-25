import { describe, expect, it } from "vitest";
import type { Candle } from "@stock/core";
import { mergeLiveDaily, nptSessionDate } from "./provisional";

function bar(
  session: string,
  close: number,
  extra: Partial<Candle> = {},
): Candle {
  return {
    symbol: "TEST",
    timeframe: "1day",
    timestamp: `${session}T09:15:00.000Z`,
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000,
    adjusted: false,
    ...extra,
  };
}

const live = {
  session: "2026-11-25",
  open: 545,
  high: 559,
  low: 540,
  ltp: 547.3,
  volume: 110184,
};

describe("nptSessionDate", () => {
  it("reads the Nepal-Time calendar date", () => {
    expect(nptSessionDate("2026-11-25T09:15:00.000Z")).toBe("2026-11-25");
    // 18:30Z is already the next day in Nepal (00:15 NPT).
    expect(nptSessionDate("2026-11-24T18:30:00.000Z")).toBe("2026-11-25");
  });
});

describe("mergeLiveDaily", () => {
  it("appends a provisional bar for a newer session", () => {
    const stored = [bar("2026-11-23", 548.9), bar("2026-11-24", 550.8)];
    const merged = mergeLiveDaily(stored, live);

    expect(merged.candles).toHaveLength(3);
    const last = merged.candles.at(-1)!;
    expect(last.timestamp).toBe("2026-11-25T09:15:00.000Z");
    expect(last.open).toBe(545);
    expect(last.high).toBe(559);
    expect(last.low).toBe(540);
    expect(last.close).toBe(547.3);
    expect(last.volume).toBe(110184);
    expect(merged.provisional).toBe(last);
  });

  it("never carries the previous session's trade count", () => {
    const stored = [bar("2026-11-24", 550.8, { trades: 25 })];
    const merged = mergeLiveDaily(stored, live);
    expect(merged.candles.at(-1)!.trades).toBeUndefined();
  });

  it("leaves stored candles untouched for an equal or older session", () => {
    const stored = [bar("2026-11-25", 547.3)];
    expect(mergeLiveDaily(stored, live).provisional).toBeNull();
    expect(mergeLiveDaily(stored, { ...live, session: "2026-11-20" })).toEqual({
      candles: stored,
      provisional: null,
    });
  });

  it("falls back to the last price when open/high/low are missing", () => {
    const stored = [bar("2026-11-24", 550.8)];
    const merged = mergeLiveDaily(stored, {
      ...live,
      open: null,
      high: null,
      low: null,
      volume: null,
    });
    const last = merged.candles.at(-1)!;
    expect(last.open).toBe(547.3);
    expect(last.high).toBe(547.3);
    expect(last.low).toBe(547.3);
    expect(last.volume).toBe(0);
  });

  it("does nothing without stored candles or a valid price", () => {
    expect(mergeLiveDaily([], live)).toEqual({ candles: [], provisional: null });
    expect(
      mergeLiveDaily([bar("2026-11-24", 550.8)], { ...live, ltp: 0 }),
    ).toEqual({
      candles: [bar("2026-11-24", 550.8)],
      provisional: null,
    });
  });
});
