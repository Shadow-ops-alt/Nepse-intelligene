import { isExpectedTradingWeekday } from "@stock/personal";

/**
 * NEPSE post-close schedule in Nepal time (UTC+5:45, no daylight saving).
 *
 * The archive is published after the 11:00–15:00 session, so a fixed six-hour
 * timer can miss the update and then wait until the next morning. These helpers
 * target the close and retry a few times until the new session appears.
 */

export const NPT_OFFSET_MINUTES = 5 * 60 + 45;
export const MARKET_CLOSE_NPT_MINUTES = 15 * 60;
/** Post-close checks, in NPT minutes from midnight. */
export const POST_CLOSE_SLOTS_NPT = [
  15 * 60 + 10,
  15 * 60 + 40,
  16 * 60 + 30,
  17 * 60 + 30,
  19 * 60,
];

export interface NptClock {
  /** YYYY-MM-DD in Nepal time. */
  date: string;
  /** 0 = Sunday … 6 = Saturday, in Nepal time. */
  weekday: number;
  /** Minutes since midnight in Nepal time. */
  minutes: number;
}

export function nptClock(now: Date): NptClock {
  const shifted = new Date(now.getTime() + NPT_OFFSET_MINUTES * 60_000);
  return {
    date: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** UTC instant for a Nepal-time date and minute-of-day. */
export function nptDateAt(date: string, minutes: number): Date {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(
    Date.UTC(year!, month! - 1, day!, 0, minutes) -
      NPT_OFFSET_MINUTES * 60_000,
  );
}

export function addDays(date: string, days: number): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function isTradingDate(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && isExpectedTradingWeekday(parsed)
  );
}

export function previousTradingDay(date: string): string {
  let cursor = addDays(date, -1);
  for (let guard = 0; guard < 14; guard += 1) {
    if (isTradingDate(cursor)) return cursor;
    cursor = addDays(cursor, -1);
  }
  return cursor;
}

export function nextTradingDay(date: string): string {
  let cursor = addDays(date, 1);
  for (let guard = 0; guard < 14; guard += 1) {
    if (isTradingDate(cursor)) return cursor;
    cursor = addDays(cursor, 1);
  }
  return cursor;
}

/**
 * The session a fully up-to-date archive should contain: today's after the
 * first post-close slot on a trading day, otherwise the previous trading day.
 * Public holidays are not known here; a holiday simply makes the retry window
 * find nothing and the next day's close take over.
 */
export function expectedSession(now: Date): string {
  const clock = nptClock(now);
  if (
    isTradingDate(clock.date) &&
    clock.minutes >= POST_CLOSE_SLOTS_NPT[0]!
  ) {
    return clock.date;
  }
  return previousTradingDay(clock.date);
}

/** The next post-close retry, or the next trading day's first slot. */
export function nextSlot(now: Date): Date {
  const clock = nptClock(now);
  if (isTradingDate(clock.date)) {
    for (const slot of POST_CLOSE_SLOTS_NPT) {
      if (slot > clock.minutes) return nptDateAt(clock.date, slot);
    }
  }
  return nptDateAt(nextTradingDay(clock.date), POST_CLOSE_SLOTS_NPT[0]!);
}

/** The next 15:10 close check (today when still before it). */
export function nextTradingClose(now: Date): Date {
  const clock = nptClock(now);
  if (
    isTradingDate(clock.date) &&
    clock.minutes < POST_CLOSE_SLOTS_NPT[0]!
  ) {
    return nptDateAt(clock.date, POST_CLOSE_SLOTS_NPT[0]!);
  }
  return nptDateAt(nextTradingDay(clock.date), POST_CLOSE_SLOTS_NPT[0]!);
}

export function isStale(now: Date, latestSession: string | null): boolean {
  return !latestSession || latestSession < expectedSession(now);
}

/**
 * Delay to the next useful check. Stale data waits for the next retry slot;
 * current data waits for the next close.
 */
export function marketCheckDelay(
  now: Date,
  latestSession: string | null,
): number {
  const target = isStale(now, latestSession)
    ? nextSlot(now)
    : nextTradingClose(now);
  return Math.max(0, target.getTime() - now.getTime());
}
