import { detectTradeSetups, type TradeSetup } from "@stock/analytics";
import type { PersonalStore } from "@stock/store";

/**
 * Setup scan for the Signal Scanner and the setup-alert poller.
 *
 * The caller supplies the symbol list: the scanner uses the liquid screener
 * universe, while the alert engine passes the watchlist and portfolio. The
 * engine runs on the last 600 sessions per symbol, which is enough for the
 * 200-session momentum filter and the 240-session pattern window.
 */

export interface SetupScanOptions {
  minConfidence: number;
  minRiskReward: number;
  /** Per-symbol cap before the global cap. Default 8. */
  perSymbol?: number;
  /** Global cap. Default 200. */
  maxSetups?: number;
}

export interface SetupScanRow extends TradeSetup {
  asOf: string;
  /** Sessions between the setup's trigger and the last stored bar. */
  sessionsAgo: number;
}

export interface SetupScanResult {
  generatedAt: string;
  durationMs: number;
  scanned: number;
  setups: SetupScanRow[];
}

const WINDOW = 600;

function yieldToEventLoop(): Promise<void> {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

export async function computeSetupScan(
  store: PersonalStore,
  providerId: string,
  symbols: readonly string[],
  options: SetupScanOptions,
): Promise<SetupScanResult> {
  const started = performance.now();
  const perSymbol = options.perSymbol ?? 8;
  const maxSetups = options.maxSetups ?? 200;
  const rows: SetupScanRow[] = [];
  let scanned = 0;
  for (let index = 0; index < symbols.length; index += 1) {
    if (index > 0 && index % 8 === 0) await yieldToEventLoop();
    const symbol = symbols[index]!;
    const { candles } = store.getCandleSeries(providerId, symbol);
    if (candles.length < 30) continue;
    scanned += 1;
    const recent = candles.slice(-WINDOW);
    const asOf = candles.at(-1)!.timestamp;
    const setups = detectTradeSetups(recent, {
      symbol,
      minConfidence: options.minConfidence,
      minRiskReward: options.minRiskReward,
      limit: perSymbol,
    });
    // One setup per system per symbol keeps the feed readable; the company
    // tab still uses the unfiltered list.
    const best = new Map<string, TradeSetup>();
    for (const setup of setups) {
      const current = best.get(setup.system);
      if (!current || setup.confidence > current.confidence) {
        best.set(setup.system, setup);
      }
    }
    for (const setup of [...best.values()].sort(
      (a, b) => b.confidence - a.confidence,
    )) {
      rows.push({
        ...setup,
        asOf,
        sessionsAgo: Math.max(0, recent.length - 1 - setup.index),
      });
    }
  }
  const setups = rows
    .sort(
      (a, b) =>
        b.confidence - a.confidence ||
        b.timestamp.localeCompare(a.timestamp) ||
        a.symbol.localeCompare(b.symbol),
    )
    .slice(0, maxSetups);
  return {
    generatedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
    scanned,
    setups,
  };
}
