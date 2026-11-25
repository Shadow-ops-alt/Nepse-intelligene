/**
 * A provisional daily bar for the session that is still trading.
 *
 * The end-of-day store only gains a candle after the exchange closes, so the
 * 1D chart would otherwise lag by a full session. The live feed already
 * publishes today's open, high, low, last price and volume, which is enough to
 * draw an honest provisional candle. It is never written to the store and is
 * always labelled unverified.
 */

const NPT_OFFSET_MS = (5 * 60 + 45) * 60_000;

/** The subset of a stored candle this helper needs. */
export interface DailyBarLike {
  symbol: string;
  timeframe: string;
  /** ISO timestamp of the session close (09:15Z = 15:00 NPT). */
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  adjusted: boolean;
  turnover?: number;
  trades?: number;
}

/** The live numbers for the current session, from `/api/live/market`. */
export interface LiveSessionBar {
  /** Nepal-Time session date, `YYYY-MM-DD`. */
  session: string;
  open: number | null;
  high: number | null;
  low: number | null;
  /** Last traded price. */
  ltp: number;
  volume: number | null;
  turnover?: number | null;
}

export interface MergedDaily<T extends DailyBarLike> {
  /** Stored candles plus the provisional bar when it is newer. */
  candles: T[];
  /** The appended provisional bar, or null when nothing was added. */
  provisional: T | null;
}

/** Nepal-Time calendar date for an ISO timestamp. */
export function nptSessionDate(
  timestamp: string | null | undefined,
): string | null {
  if (!timestamp) return null;
  const ms = Date.parse(timestamp);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + NPT_OFFSET_MS).toISOString().slice(0, 10);
}

/**
 * Appends a provisional candle for `live.session` when it is newer than the
 * last stored session. Stored candles always win; an equal session is left
 * untouched because the official close may have superseded the live snapshot.
 */
export function mergeLiveDaily<T extends DailyBarLike>(
  candles: T[],
  live: LiveSessionBar | null,
): MergedDaily<T> {
  const last = candles.at(-1);
  if (!live || !last) return { candles, provisional: null };
  if (!Number.isFinite(live.ltp) || live.ltp <= 0) {
    return { candles, provisional: null };
  }

  const lastSession = nptSessionDate(last.timestamp);
  if (!lastSession || live.session <= lastSession) {
    return { candles, provisional: null };
  }

  const open = live.open && live.open > 0 ? live.open : live.ltp;
  const high = Math.max(live.high ?? live.ltp, open, live.ltp);
  const low = Math.min(live.low ?? live.ltp, open, live.ltp);
  // Daily candles are stamped at the session close (15:00 NPT = 09:15Z).
  const timestamp = `${live.session}T09:15:00.000Z`;

  const provisional = {
    symbol: last.symbol,
    timeframe: last.timeframe,
    timestamp,
    open,
    high,
    low,
    close: live.ltp,
    volume: live.volume ?? 0,
    adjusted: last.adjusted,
    // Trade count is deliberately not carried over: inheriting the previous
    // session's count would invent a figure the live feed has not published.
    ...(live.turnover != null ? { turnover: live.turnover } : {}),
  } as T;

  return { candles: [...candles, provisional], provisional };
}
