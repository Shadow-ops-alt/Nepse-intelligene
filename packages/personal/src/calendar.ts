/**
 * NEPSE trading week.
 *
 * The exchange moved from Sunday–Thursday to Monday–Friday on 2026-04-10.
 * Both the importer's gap detector and the automatic refresh scheduler must use
 * the same rule, so it lives here once.
 */

export const TRADING_WEEKDAY_SWITCH = "2026-04-10";

/** True when the date (UTC midnight) is an expected NEPSE trading weekday. */
export function isExpectedTradingWeekday(date: Date): boolean {
  const day = date.getUTCDay();
  const iso = date.toISOString().slice(0, 10);
  return iso >= TRADING_WEEKDAY_SWITCH
    ? day >= 1 && day <= 5
    : day >= 0 && day <= 4;
}

/** Same check from a YYYY-MM-DD date string. */
export function isExpectedTradingDay(date: string): boolean {
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) && isExpectedTradingWeekday(parsed)
  );
}
