import type { TradeSetupSystem } from "./types";

/**
 * Per-viewer signal preferences. "auto" includes the system in scans and
 * setup alerts; "manual" keeps it visible in the scanner but out of automatic
 * alerts; "off" hides it. Settings live in localStorage and never leave the
 * machine.
 */

export type SystemMode = "auto" | "manual" | "off";
export type MctPhase =
  | "accumulation"
  | "markup"
  | "distribution"
  | "markdown"
  | "unknown";

export interface SignalSettings {
  /** Run the scanner automatically when the page opens. */
  autoScan: boolean;
  /** Include matching setups in desktop notifications. */
  autoAlert: boolean;
  systems: Record<TradeSetupSystem, SystemMode>;
  minConfidence: number;
  minRiskReward: number;
  /**
   * MCT = Market Cycle Tracker. "auto" follows the Wyckoff phase read;
   * "manual" pins the phase chosen below.
   */
  mctMode: "auto" | "manual";
  mctPhase: MctPhase;
}

const KEY = "nepse-terminal.signal-settings";

export const SYSTEM_LABELS: Record<TradeSetupSystem, string> = {
  smc: "SMC / order block / FVG / sweep",
  ict: "ICT premium / discount / OTE",
  wyckoff: "Wyckoff",
  vsa: "VSA",
  trendline: "Trendline",
  "support-resistance": "Support / resistance / supply-demand",
  "breakout-retest": "Breakout / retest",
  "candlestick-volume": "Candlestick + volume",
  divergence: "RSI / MACD divergence",
  "chart-pattern": "Chart patterns (W / M / H&S)",
  momentum: "Momentum",
  confluence: "Confluence",
};

export const MCT_PHASE_LABELS: Record<MctPhase, string> = {
  accumulation: "Accumulation",
  markup: "Markup",
  distribution: "Distribution",
  markdown: "Markdown",
  unknown: "Unknown",
};

const DEFAULT_SYSTEMS: Record<TradeSetupSystem, SystemMode> = {
  smc: "auto",
  ict: "auto",
  wyckoff: "auto",
  vsa: "manual",
  trendline: "auto",
  "support-resistance": "auto",
  "breakout-retest": "auto",
  "candlestick-volume": "manual",
  divergence: "auto",
  "chart-pattern": "auto",
  momentum: "manual",
  confluence: "auto",
};

export const DEFAULT_SIGNAL_SETTINGS: SignalSettings = {
  autoScan: true,
  autoAlert: true,
  systems: { ...DEFAULT_SYSTEMS },
  minConfidence: 45,
  minRiskReward: 1.2,
  mctMode: "auto",
  mctPhase: "unknown",
};

export function loadSignalSettings(): SignalSettings {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SIGNAL_SETTINGS, systems: { ...DEFAULT_SYSTEMS } };
    const stored = JSON.parse(raw) as Partial<SignalSettings>;
    return {
      ...DEFAULT_SIGNAL_SETTINGS,
      ...stored,
      systems: { ...DEFAULT_SYSTEMS, ...(stored.systems ?? {}) },
    };
  } catch {
    return { ...DEFAULT_SIGNAL_SETTINGS, systems: { ...DEFAULT_SYSTEMS } };
  }
}

export function saveSignalSettings(settings: SignalSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(settings));
    window.dispatchEvent(new Event("nepse:signal-settings"));
  } catch {
    // Best-effort persistence.
  }
}

/** Systems that should run in automatic scans/alerts. */
export function autoSystems(settings: SignalSettings): Set<TradeSetupSystem> {
  return new Set(
    (Object.keys(settings.systems) as TradeSetupSystem[]).filter(
      (system) => settings.systems[system] === "auto",
    ),
  );
}

/** Systems visible in the manual scanner. */
export function visibleSystems(settings: SignalSettings): Set<TradeSetupSystem> {
  return new Set(
    (Object.keys(settings.systems) as TradeSetupSystem[]).filter(
      (system) => settings.systems[system] !== "off",
    ),
  );
}
