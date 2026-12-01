/**
 * Polls the live market for a single symbol so the 1D chart can show a
 * provisional candle for the session that is still trading. The bar is never
 * written to the end-of-day store; it is display-only and labelled unverified.
 */
import { useEffect, useRef, useState } from "react";
import { nptSessionDate, type LiveSessionBar } from "@stock/analytics";
import { api } from "../api";
import type { LiveMarket, LiveQuote } from "./types";

const OPEN_POLL_MS = 10_000;
const CLOSED_POLL_MS = 60_000;

export interface LiveDailyCandleState {
  /** Null until a live row for the symbol is available. */
  bar: LiveSessionBar | null;
  quote: LiveQuote | null;
  asOf: string | null;
  marketOpen: boolean | null;
  enabled: boolean;
  error: string | null;
}

const IDLE: LiveDailyCandleState = {
  bar: null,
  quote: null,
  asOf: null,
  marketOpen: null,
  enabled: false,
  error: null,
};

/** True when a poll returned the same session numbers as before. */
function sameSessionBar(a: LiveSessionBar, b: LiveSessionBar): boolean {
  return (
    a.session === b.session &&
    a.open === b.open &&
    a.high === b.high &&
    a.low === b.low &&
    a.ltp === b.ltp &&
    a.volume === b.volume &&
    (a.turnover ?? null) === (b.turnover ?? null)
  );
}

export function useLiveDailyCandle(symbol: string | null): LiveDailyCandleState {
  const key = symbol?.trim().toUpperCase() ?? null;
  const [state, setState] = useState<LiveDailyCandleState>(IDLE);
  const openRef = useRef<boolean | null>(null);

  useEffect(() => {
    if (!key) {
      setState(IDLE);
      return;
    }
    let cancelled = false;
    let timer: number | undefined;

    const load = async () => {
      if (document.visibilityState === "visible") {
        try {
          const data = await api<LiveMarket>("/api/live/market");
          const row = data.rows.find((item) => item.symbol === key);
          openRef.current = data.marketOpen;
          if (!cancelled) {
            const session = nptSessionDate(row?.lastTradedAt ?? data.asOf);
            const nextBar: LiveSessionBar | null =
              row && session
                ? {
                    session,
                    open: row.open,
                    high: row.high,
                    low: row.low,
                    ltp: row.ltp,
                    volume: row.volume,
                    turnover: row.turnover,
                  }
                : null;
            setState((prev) => ({
              quote: row ?? null,
              // Keep the same bar object when nothing traded, so the chart is
              // not rebuilt on every idle poll.
              bar:
                prev.bar && nextBar && sameSessionBar(prev.bar, nextBar)
                  ? prev.bar
                  : nextBar,
              asOf: data.asOf,
              marketOpen: data.marketOpen,
              enabled: data.enabled,
              error: data.lastError,
            }));
          }
        } catch (cause) {
          if (!cancelled) {
            setState((prev) => ({
              ...prev,
              error: cause instanceof Error ? cause.message : String(cause),
            }));
          }
        }
      }
      if (!cancelled) {
        timer = window.setTimeout(
          load,
          openRef.current === false ? CLOSED_POLL_MS : OPEN_POLL_MS,
        );
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [key]);

  return state;
}
