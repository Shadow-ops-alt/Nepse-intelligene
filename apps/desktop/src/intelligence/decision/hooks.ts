import { useMemo } from "react";
import { useApi, type ApiState } from "../../hooks";
import { BOARD_PATH, DECISION_PATH, normalizeSymbol } from "./format";
import type {
  DecisionBoardResponse,
  DecisionDetailResponse,
} from "./types";

export interface SymbolOption {
  symbol: string;
  name: string;
  sector: string;
}

/** GET /api/intelligence/board — the whole decision board snapshot. */
export function useDecisionBoard(): ApiState<DecisionBoardResponse> {
  return useApi<DecisionBoardResponse>(BOARD_PATH);
}

export function decisionDetailPath(
  symbol: string | null | undefined,
): string | null {
  const clean = normalizeSymbol(symbol);
  if (!clean) return null;
  return `${DECISION_PATH}?symbol=${encodeURIComponent(clean)}`;
}

/**
 * GET /api/intelligence/decision?symbol=…. `useApi` keeps the previous
 * payload until the next request settles, so a payload is exposed only when
 * its `symbol` matches the requested one. That prevents showing NTC data
 * under a NABIL heading while NABIL is still loading.
 */
export function useDecisionDetail(symbol: string | null | undefined): {
  cleanSymbol: string;
  state: ApiState<DecisionDetailResponse>;
  detail: DecisionDetailResponse | null;
} {
  const cleanSymbol = normalizeSymbol(symbol);
  const path = decisionDetailPath(cleanSymbol);
  const state = useApi<DecisionDetailResponse>(path);
  const returnedSymbol = normalizeSymbol(state.data?.symbol);
  const detail =
    cleanSymbol !== "" &&
    state.data !== null &&
    returnedSymbol === cleanSymbol
      ? state.data
      : null;
  return { cleanSymbol, state, detail };
}

/**
 * Symbol suggestions for the Reversals and Swing pickers, taken from the
 * current board rows. If the board endpoint is unavailable the panels still
 * accept a typed symbol — no suggestion list is invented.
 */
export function useSymbolOptions(): {
  options: SymbolOption[];
  loading: boolean;
  note: string;
} {
  const board = useDecisionBoard();
  const options = useMemo<SymbolOption[]>(() => {
    const seen = new Map<string, SymbolOption>();
    for (const row of board.data?.rows ?? []) {
      const symbol = normalizeSymbol(row.symbol);
      if (!symbol || seen.has(symbol)) continue;
      seen.set(symbol, {
        symbol,
        name: (row.name ?? "").trim(),
        sector: (row.sector ?? "").trim(),
      });
    }
    return [...seen.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [board.data]);

  let note: string;
  if (options.length > 0) {
    note = `${options.length.toLocaleString("en-US")} symbols from the current board scan; type to filter, or enter any active symbol and press Load.`;
  } else if (board.loading) {
    note = "Loading the symbol list from the decision board…";
  } else if (board.error) {
    note =
      "Symbol list unavailable from /api/intelligence/board — type a symbol and press Load.";
  } else {
    note = "No scanned symbols were returned — type a symbol and press Load.";
  }

  return { options, loading: board.loading, note };
}
