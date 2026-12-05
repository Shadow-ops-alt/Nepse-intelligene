/**
 * Named technical screens over the daily screener rows.
 *
 * Every screen is a plain rule on stored end-of-day values — no ranking, no
 * forecast. The same definitions feed the desktop page, the API snapshot and
 * the mobile pack, so a count means the same thing everywhere.
 */
import type { ScreenerRow } from "./portfolio";

export type ScreenGroup = "Trend" | "Momentum" | "Combo" | "Pattern";

export interface TechnicalScreen {
  id: string;
  label: string;
  group: ScreenGroup;
  /** One sentence a non-technical reader can follow. */
  rule: string;
  test: (row: ScreenerRow) => boolean;
}

const within = (value: number | null | undefined, low: number, high: number) =>
  value !== null && value !== undefined && value >= low && value <= high;

export const TECHNICAL_SCREENS: TechnicalScreen[] = [
  {
    id: "golden-cross",
    label: "Golden cross",
    group: "Trend",
    rule: "SMA 50 crossed above SMA 200 within the last 20 sessions.",
    test: (row) =>
      row.cross?.type === "golden" && row.cross.sessionsAgo <= 20,
  },
  {
    id: "death-cross",
    label: "Death cross",
    group: "Trend",
    rule: "SMA 50 crossed below SMA 200 within the last 20 sessions.",
    test: (row) => row.cross?.type === "death" && row.cross.sessionsAgo <= 20,
  },
  {
    id: "above-all-mas",
    label: "Above all moving averages",
    group: "Trend",
    rule: "Close above SMA 20, SMA 50 and SMA 200.",
    test: (row) =>
      row.aboveSma20 === true &&
      row.aboveSma50 === true &&
      row.aboveSma200 === true,
  },
  {
    id: "strong-uptrend",
    label: "Strong uptrend (ADX)",
    group: "Trend",
    rule: "SMA stack is up and ADX 14 is at least 25.",
    test: (row) => row.trend === "up" && (row.adx14 ?? 0) >= 25,
  },
  {
    id: "ichimoku-bullish",
    label: "Ichimoku bullish",
    group: "Trend",
    rule: "Close above both spans, with conversion above base.",
    test: (row) => row.ichimokuBullish === true,
  },
  {
    id: "rsi-oversold",
    label: "RSI oversold",
    group: "Momentum",
    rule: "RSI 14 below 30.",
    test: (row) => (row.rsi14 ?? 100) < 30,
  },
  {
    id: "rsi-overbought",
    label: "RSI overbought",
    group: "Momentum",
    rule: "RSI 14 above 70.",
    test: (row) => (row.rsi14 ?? 0) > 70,
  },
  {
    id: "macd-bullish",
    label: "MACD bullish",
    group: "Momentum",
    rule: "MACD histogram is at or above zero.",
    test: (row) => row.macdState === "bullish",
  },
  {
    id: "stochastic-oversold-cross",
    label: "Stochastic oversold cross",
    group: "Momentum",
    rule: "%K crossed above %D with both lines below 30.",
    test: (row) => {
      if (row.stochK === null || row.stochD === null) return false;
      if (row.stochK >= 30 || row.stochD >= 30) return false;
      if (row.stochK <= row.stochD) return false;
      // Both previous values are needed to establish that a cross happened.
      if (row.stochKPrev === null || row.stochDPrev === null) return false;
      return row.stochKPrev <= row.stochDPrev;
    },
  },
  {
    id: "oversold-bounce",
    label: "Oversold bounce setup",
    group: "Combo",
    rule: "RSI was below 35, turned up, and the close rose on the session.",
    test: (row) =>
      row.rsiPrev !== null &&
      row.rsi14 !== null &&
      row.rsiPrev < 35 &&
      row.rsi14 > row.rsiPrev &&
      row.lastClose !== null &&
      row.previousClose !== null &&
      row.lastClose > row.previousClose,
  },
  {
    id: "momentum-breakout",
    label: "Momentum breakout",
    group: "Combo",
    rule: "20-session high on ≥1.5× average volume, or MACD bullish on 1.5× volume above SMA 20.",
    test: (row) =>
      row.volumeBreakout ||
      (row.macdState === "bullish" &&
        (row.volumeRatio ?? 0) >= 1.5 &&
        row.aboveSma20 === true),
  },
  {
    id: "pullback-uptrend",
    label: "Pullback in uptrend",
    group: "Combo",
    rule: "Uptrend, RSI 40–55 and price still above SMA 50.",
    test: (row) =>
      row.trend === "up" &&
      within(row.rsi14, 40, 55) &&
      row.aboveSma50 === true,
  },
  {
    id: "strong-buy-consensus",
    label: "Strong buy consensus",
    group: "Combo",
    rule: "The transparent indicator tally rates the stock strong bullish.",
    test: (row) => row.signalRating === "strong-bullish",
  },
  {
    id: "strong-sell-consensus",
    label: "Strong sell consensus",
    group: "Combo",
    rule: "The transparent indicator tally rates the stock strong bearish.",
    test: (row) => row.signalRating === "strong-bearish",
  },
  {
    id: "bullish-candle-pattern",
    label: "Bullish candle pattern",
    group: "Pattern",
    rule: "A bullish candlestick pattern completed on the last session.",
    test: (row) => row.patterns.some((pattern) => pattern.bias === "bullish"),
  },
];

export interface ScreenSummary {
  id: string;
  label: string;
  group: ScreenGroup;
  rule: string;
  count: number;
}

export interface ScreenMatchRow {
  symbol: string;
  lastClose: number | null;
  changePercent: number | null;
  rsi14: number | null;
  volumeRatio: number | null;
  trend: ScreenerRow["trend"];
  signalRating: ScreenerRow["signalRating"];
}

/** One pass over the rows, counting every screen. */
export function summarizeScreens(
  rows: readonly ScreenerRow[],
): ScreenSummary[] {
  return TECHNICAL_SCREENS.map((screen) => ({
    id: screen.id,
    label: screen.label,
    group: screen.group,
    rule: screen.rule,
    count: rows.reduce(
      (total, row) => (screen.test(row) ? total + 1 : total),
      0,
    ),
  }));
}

/** The rows that match one screen, in the screen's display shape. */
export function screenMatches(
  rows: readonly ScreenerRow[],
  screenId: string,
  limit = 300,
): ScreenMatchRow[] {
  const screen = TECHNICAL_SCREENS.find((item) => item.id === screenId);
  if (!screen) return [];
  return rows
    .filter((row) => screen.test(row))
    .slice(0, limit)
    .map((row) => ({
      symbol: row.symbol,
      lastClose: row.lastClose,
      changePercent: row.changePercent,
      rsi14: row.rsi14,
      volumeRatio: row.volumeRatio,
      trend: row.trend,
      signalRating: row.signalRating,
    }));
}
