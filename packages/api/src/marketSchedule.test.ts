import { describe, expect, it } from "vitest";
import {
  expectedSession,
  isStale,
  marketCheckDelay,
  nextSlot,
  nextTradingClose,
  nptClock,
  nptDateAt,
} from "./marketSchedule";

// 2026-11-20 is a Friday; 2026-11-21 Saturday; 2026-11-22 Sunday;
// 2026-11-23 Monday. NEPSE is Monday–Friday since 2026-04-10.
describe("NEPSE market schedule", () => {
  it("converts a UTC instant to Nepal time", () => {
    const clock = nptClock(new Date("2026-11-20T09:25:00.000Z"));
    expect(clock).toEqual({ date: "2026-11-20", weekday: 5, minutes: 15 * 60 + 10 });
  });

  it("expects the previous session before the close", () => {
    expect(expectedSession(new Date("2026-11-20T09:00:00.000Z"))).toBe("2026-11-19");
    expect(expectedSession(new Date("2026-11-22T09:00:00.000Z"))).toBe("2026-11-20");
  });

  it("expects today's session after the first post-close slot", () => {
    expect(expectedSession(new Date("2026-11-20T09:25:00.000Z"))).toBe("2026-11-20");
    expect(expectedSession(new Date("2026-11-20T10:00:00.000Z"))).toBe("2026-11-20");
  });

  it("retries at the next post-close slot and then the next trading day", () => {
    expect(nextSlot(new Date("2026-11-20T09:00:00.000Z")).toISOString()).toBe(
      "2026-11-20T09:25:00.000Z",
    );
    expect(nextSlot(new Date("2026-11-20T10:00:00.000Z")).toISOString()).toBe(
      "2026-11-20T10:45:00.000Z",
    );
    expect(nextSlot(new Date("2026-11-20T13:30:00.000Z")).toISOString()).toBe(
      "2026-11-23T09:25:00.000Z",
    );
  });

  it("schedules the next close for current data", () => {
    expect(
      nextTradingClose(new Date("2026-11-22T09:00:00.000Z")).toISOString(),
    ).toBe("2026-11-23T09:25:00.000Z");
    expect(
      nextTradingClose(new Date("2026-11-23T08:00:00.000Z")).toISOString(),
    ).toBe("2026-11-23T09:25:00.000Z");
  });

  it("marks data stale against the expected session", () => {
    const sunday = new Date("2026-11-22T09:00:00.000Z");
    expect(isStale(sunday, null)).toBe(true);
    expect(isStale(sunday, "2026-11-19")).toBe(true);
    expect(isStale(sunday, "2026-11-20")).toBe(false);
  });

  it("returns a positive delay for both stale and current data", () => {
    const sunday = new Date("2026-11-22T09:00:00.000Z");
    expect(marketCheckDelay(sunday, "2026-11-19")).toBe(
      nptDateAt("2026-11-23", 15 * 60 + 10).getTime() - sunday.getTime(),
    );
    expect(marketCheckDelay(sunday, "2026-11-20")).toBe(
      nptDateAt("2026-11-23", 15 * 60 + 10).getTime() - sunday.getTime(),
    );
  });
});
