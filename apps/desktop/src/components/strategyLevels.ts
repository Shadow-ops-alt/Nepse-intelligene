import type {
  BasePatternHit,
  ChartStrategyConfluence,
  ChartStrategyEvidence,
  ChartStrategyId,
} from "@stock/analytics";
import type { AutoShape } from "./ChartDrawings";

/**
 * Canvas shapes for the rule-based chart strategy confluences (Triple Bottom +
 * FVG, FVG Institutional Pullback, OB + Demand (RBR), Cup & Handle) and the
 * RBR/DBR/DBD/RBD supply/demand base zones.
 *
 * Everything is derived from the already-detected `ChartStrategyConfluence`
 * geometry and stored EOD candles. Targets are whatever the analytics module
 * derived (measured moves / unswept liquidity); missing levels are skipped,
 * never replaced with invented numbers. Nothing here is a forecast, win rate
 * or order instruction.
 */

export interface StrategyLevelPalette {
  up: string;
  down: string;
  demand: string;
  supply: string;
  fvg: string;
  liquidity: string;
  pattern: string;
  neutral: string;
  orderBlockBull: string;
  orderBlockBear: string;
}

export interface StrategyLevelOptions {
  /** Detected base patterns, used to show the real RBR/DBR/DBD/RBD entry zone. */
  bases?: readonly BasePatternHit[];
  /**
   * Set false when the `sd` analysis already draws the base zones, so the same
   * zone is not labelled twice.
   */
  includeBaseZone?: boolean;
}

export interface BasePatternZoneOptions {
  /** Base pattern key drawn as the active strategy's entry zone. */
  entryKey?: string | null;
}

const MIN_BAND_BARS = 20;
const MAX_TARGETS = 3;

const COMPACT_STRATEGY_LABELS: Partial<Record<ChartStrategyId, string>> = {
  "fvg-institutional-pullback": "FVG Pullback",
};

/** Full analytics label, or the shorter client label used on compact charts. */
export function strategyDisplayLabel(
  plan: Pick<ChartStrategyConfluence, "id" | "label">,
  compact = false,
): string {
  if (!compact) return plan.label;
  return COMPACT_STRATEGY_LABELS[plan.id] ?? plan.label;
}

/** Chart-pattern type that the active strategy outlines, when it has one. */
export function strategyPatternType(
  plan: ChartStrategyConfluence | null,
): string | null {
  if (!plan) return null;
  if (plan.id === "triple-bottom-fvg") {
    return plan.side === "buy" ? "triple-bottom" : "triple-top";
  }
  if (plan.id === "cup-handle") {
    return plan.side === "buy" ? "cup-and-handle" : "inverted-cup-and-handle";
  }
  return null;
}

/** Short evidence-kind list for the Auto analysis panel. */
export function strategyEvidenceKinds(
  plan: ChartStrategyConfluence,
): string[] {
  const labels: Record<ChartStrategyEvidence["kind"], string> = {
    fvg: "FVG",
    ob: "OB",
    bos: "BOS",
    choch: "CHoCH",
    liquidity: "Liquidity",
    pattern: "Pattern",
    demand: "Demand",
    supply: "Supply",
  };
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of plan.evidence) {
    const label = labels[item.kind];
    if (!seen.has(label)) {
      seen.add(label);
      out.push(label);
    }
  }
  return out;
}

function finite(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isFinite(value);
}

function signedPercent(level: number, entry: number): string {
  if (!(entry > 0)) return "0.0%";
  const percent = ((level - entry) / entry) * 100;
  return `${percent >= 0 ? "+" : ""}${percent.toFixed(1)}%`;
}

/** Stable key for deduplicating base pattern zones between callers. */
export function basePatternKey(hit: BasePatternHit): string {
  return `${hit.pattern}:${hit.baseStart}:${hit.baseEnd}:${hit.impulseIndex}`;
}

/**
 * Matches the base-pattern evidence carried by an OB + Demand (RBR) plan to a
 * detected `BasePatternHit` so the real base zone can be shaded and labelled.
 */
export function matchBasePattern(
  plan: ChartStrategyConfluence,
  bases: readonly BasePatternHit[] | undefined,
): BasePatternHit | null {
  if (!bases || bases.length === 0) return null;
  for (const item of plan.evidence) {
    if (item.kind !== "demand" && item.kind !== "supply") continue;
    const expectedBias = item.kind === "demand" ? "bullish" : "bearish";
    const match = bases.find(
      (base) =>
        base.label === item.label &&
        base.bias === expectedBias &&
        (item.index === null || base.impulseIndex === item.index),
    );
    if (match) return match;
  }
  // Fallback when a demand/supply note was renamed but the impulse index still
  // points at the same stored base.
  return (
    bases.find(
      (base) =>
        base.bias === (plan.side === "buy" ? "bullish" : "bearish") &&
        plan.evidence.some(
          (item) =>
            (item.kind === "demand" || item.kind === "supply") &&
            item.index !== null &&
            base.impulseIndex === item.index,
        ),
    ) ?? null
  );
}

interface EntryZoneGeometry {
  low: number;
  high: number;
  fromIndex: number;
  color: string;
  alpha: number;
  label: string;
  compactLabel: string;
}

function parseFvgBounds(
  item: ChartStrategyEvidence,
): { low: number; high: number } | null {
  const match = /imbalance \[([\d,.]+), ([\d,.]+)\]/.exec(item.note);
  if (!match) return null;
  const low = Number(match[1]!.replaceAll(",", ""));
  const high = Number(match[2]!.replaceAll(",", ""));
  if (!Number.isFinite(low) || !Number.isFinite(high) || !(low > 0) || !(high >= low)) {
    return null;
  }
  return { low, high };
}

function entryZoneFor(
  plan: ChartStrategyConfluence,
  palette: StrategyLevelPalette,
  base: BasePatternHit | null,
  zoneStart: number,
  entry: number,
  stop: number,
): EntryZoneGeometry | null {
  if (base && base.low > 0 && base.high > base.low) {
    const code = base.pattern.toUpperCase();
    const biasLabel = base.bias === "bullish" ? "Demand" : "Supply";
    const state = base.fresh ? "fresh" : "tested";
    return {
      low: base.low,
      high: base.high,
      fromIndex: Math.max(0, base.baseStart),
      color: base.bias === "bullish" ? palette.demand : palette.supply,
      alpha: 0.16,
      label: `${code} ${biasLabel} base · ${state} · entry zone`,
      compactLabel: `${code} ${biasLabel.toLowerCase()} entry`,
    };
  }
  if (plan.id === "fvg-institutional-pullback") {
    for (const item of plan.evidence) {
      if (item.kind !== "fvg") continue;
      const bounds = parseFvgBounds(item);
      if (!bounds) continue;
      return {
        low: bounds.low,
        high: bounds.high,
        fromIndex: Math.max(0, item.index ?? zoneStart),
        color: palette.fvg,
        alpha: 0.16,
        label: "FVG entry zone",
        compactLabel: "FVG zone",
      };
    }
  }
  // No base/FVG bounds: a narrow band derived from the plan's own risk distance.
  const risk = Math.abs(entry - stop);
  const half = Math.min(risk * 0.25, entry * 0.01);
  if (!(half > 0)) return null;
  const low = Math.round(Math.max(0, entry - half) * 100) / 100;
  const high = Math.round((entry + half) * 100) / 100;
  if (!(low < high)) return null;
  return {
    low,
    high,
    fromIndex: zoneStart,
    color: plan.side === "buy" ? palette.demand : palette.supply,
    alpha: 0.14,
    label: "Entry zone (derived)",
    compactLabel: "Entry zone",
  };
}

function evidenceLabel(item: ChartStrategyEvidence): string {
  switch (item.kind) {
    case "ob":
      return /^OB\b/i.test(item.label) ? item.label : `OB · ${item.label}`;
    case "pattern":
      return /^pattern\b/i.test(item.label) ? item.label : `Pattern · ${item.label}`;
    case "demand":
      return /demand/i.test(item.label) ? item.label : `Demand · ${item.label}`;
    case "supply":
      return /supply/i.test(item.label) ? item.label : `Supply · ${item.label}`;
    default:
      return item.label;
  }
}

function evidenceColour(
  item: ChartStrategyEvidence,
  side: ChartStrategyConfluence["side"],
  palette: StrategyLevelPalette,
): string {
  switch (item.kind) {
    case "fvg":
      return palette.fvg;
    case "ob":
      if (/bearish/i.test(item.label)) return palette.orderBlockBear;
      if (/bullish/i.test(item.label)) return palette.orderBlockBull;
      return side === "buy" ? palette.orderBlockBull : palette.orderBlockBear;
    case "bos":
    case "choch":
    case "pattern":
      return palette.pattern;
    case "liquidity":
      return palette.liquidity;
    case "demand":
      return palette.demand;
    case "supply":
      return palette.supply;
    default:
      return palette.neutral;
  }
}

function evidenceDirection(
  item: ChartStrategyEvidence,
  side: ChartStrategyConfluence["side"],
): "up" | "down" {
  const buy = side === "buy";
  switch (item.kind) {
    case "liquidity":
      // Targets sit beyond price: mark buy-side pools from above, sell-side
      // pools from below.
      return buy ? "up" : "down";
    case "bos":
    case "choch": {
      const bullish = /bullish/i.test(item.label) || (!/bearish/i.test(item.label) && buy);
      return bullish ? "up" : "down";
    }
    case "supply":
      return "up";
    default:
      return buy ? "down" : "up";
  }
}

function strategyZoneStart(plan: ChartStrategyConfluence, bars: number): number {
  const minStart = Math.max(0, bars - MIN_BAND_BARS);
  const recent = plan.evidence
    .filter((item) => item.kind !== "liquidity")
    .map((item) => item.index)
    .filter(
      (index): index is number =>
        index !== null && Number.isFinite(index) && index >= 0 && index < bars,
    );
  if (recent.length > 0) {
    return Math.max(0, Math.min(Math.min(...recent), minStart));
  }
  const all = plan.evidence
    .map((item) => item.index)
    .filter(
      (index): index is number =>
        index !== null && Number.isFinite(index) && index >= 0 && index < bars,
    );
  if (all.length === 0) return minStart;
  return Math.max(0, Math.min(Math.min(...all), minStart));
}

/**
 * RBR/DBR/DBD/RBD supply/demand base zones with pill collision leaders.
 * Used by the `sd` analysis and by the strategy overlay entry zone.
 */
export function basePatternZoneShapes(
  hits: readonly BasePatternHit[],
  palette: StrategyLevelPalette,
  options: BasePatternZoneOptions = {},
): AutoShape[] {
  const shapes: AutoShape[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    const key = basePatternKey(hit);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!(hit.low > 0) || !(hit.high > hit.low)) continue;
    const code = hit.pattern.toUpperCase();
    const biasLabel = hit.bias === "bullish" ? "Demand" : "Supply";
    const state = hit.fresh ? "fresh" : "tested";
    const isEntry = options.entryKey === key;
    shapes.push({
      kind: "zone",
      low: hit.low,
      high: hit.high,
      fromIndex: Math.max(0, hit.baseStart),
      color: hit.bias === "bullish" ? palette.demand : palette.supply,
      alpha: isEntry ? 0.2 : 0.16,
      label: `${code} ${biasLabel} base · ${state}${isEntry ? " · entry zone" : ""}`,
      compactLabel: isEntry
        ? `${code} ${biasLabel.toLowerCase()} entry`
        : `${code} ${biasLabel.toLowerCase()}${hit.fresh ? " fresh" : ""}`,
      labelStyle: "pill",
      labelSide: "start",
    });
  }
  return shapes;
}

/**
 * Shapes for one active strategy plan: risk/reward bands, entry zone, entry,
 * stop, TP1–TP3 (only the targets the detector actually derived) and evidence
 * annotations. Returns an empty list when the plan lacks valid entry/stop.
 */
export function strategyLevelShapes(
  plan: ChartStrategyConfluence,
  palette: StrategyLevelPalette,
  totalBars: number,
  options: StrategyLevelOptions = {},
): AutoShape[] {
  const bars = Math.max(1, Math.trunc(totalBars));
  const entry = plan.entry;
  const stop = plan.stop;
  if (
    !finite(entry) ||
    !finite(stop) ||
    !(entry > 0) ||
    !(stop > 0) ||
    entry === stop
  ) {
    return [];
  }
  const lastIndex = bars - 1;
  const buy = plan.side === "buy";
  const watch = plan.status === "watch";
  const zoneStart = strategyZoneStart(plan, bars);
  const shapes: AutoShape[] = [];

  // Risk and first-target reward bands (same R:R basis as the plan).
  const riskLow = Math.min(entry, stop);
  const riskHigh = Math.max(entry, stop);
  shapes.push({
    kind: "zone",
    low: riskLow,
    high: riskHigh,
    fromIndex: zoneStart,
    color: palette.down,
    alpha: 0.1,
  });
  const targets = plan.targets
    .filter((target) => finite(target) && target > 0)
    .slice(0, MAX_TARGETS);
  const firstTarget = targets[0];
  if (firstTarget !== undefined) {
    const rewardLow = Math.min(entry, firstTarget);
    const rewardHigh = Math.max(entry, firstTarget);
    if (rewardHigh > rewardLow) {
      shapes.push({
        kind: "zone",
        low: rewardLow,
        high: rewardHigh,
        fromIndex: zoneStart,
        color: palette.up,
        alpha: 0.1,
      });
    }
  }

  const base = matchBasePattern(plan, options.bases);
  const entryZone = entryZoneFor(plan, palette, base, zoneStart, entry, stop);
  if (entryZone && (options.includeBaseZone !== false || base === null)) {
    shapes.push({
      kind: "zone",
      low: entryZone.low,
      high: entryZone.high,
      fromIndex: entryZone.fromIndex,
      color: entryZone.color,
      alpha: entryZone.alpha,
      label: entryZone.label,
      compactLabel: entryZone.compactLabel,
      labelStyle: "pill",
      labelSide: "start",
    });
  }

  const title = plan.label;
  const compactTitle = strategyDisplayLabel(plan, true);
  const sideSuffix = buy ? "" : " (sell analog)";
  const statusSuffix = watch ? " (watch)" : "";
  const riskReward = plan.riskReward;
  const rrText =
    finite(riskReward) && riskReward > 0 ? ` · R:R ${riskReward.toFixed(2)}×` : "";
  shapes.push({
    kind: "line",
    fromIndex: zoneStart,
    fromPrice: entry,
    toIndex: lastIndex,
    toPrice: entry,
    extend: true,
    dashed: watch,
    width: 2,
    color: buy ? palette.up : palette.down,
    label: `${title}${statusSuffix}${sideSuffix} · Entry @ ${entry.toFixed(2)}${rrText}`,
    compactLabel: `${compactTitle}${watch ? " watch" : ""} @ ${entry.toFixed(2)}`,
    labelStyle: "pill",
    labelSide: "end",
  });

  shapes.push({
    kind: "line",
    fromIndex: zoneStart,
    fromPrice: stop,
    toIndex: lastIndex,
    toPrice: stop,
    extend: true,
    dashed: true,
    width: 1.5,
    color: palette.down,
    label: `Stop @ ${stop.toFixed(2)} (${signedPercent(stop, entry)})`,
    compactLabel: `Stop @ ${stop.toFixed(2)}`,
    labelStyle: "pill",
    labelSide: "end",
  });

  // Furthest target first so TP1's line and label sit on top.
  for (let index = targets.length - 1; index >= 0; index -= 1) {
    const target = targets[index]!;
    shapes.push({
      kind: "line",
      fromIndex: zoneStart,
      fromPrice: target,
      toIndex: lastIndex,
      toPrice: target,
      extend: true,
      dashed: true,
      width: index === 0 ? 1.5 : 1,
      color: palette.up,
      label: `TP${index + 1} @ ${target.toFixed(2)} (${signedPercent(target, entry)})`,
      compactLabel: `TP${index + 1} @ ${target.toFixed(2)}`,
      labelStyle: "pill",
      labelSide: "end",
    });
  }

  for (const item of plan.evidence) {
    if (item.index === null || item.price === null) continue;
    if (!Number.isFinite(item.index) || !Number.isFinite(item.price)) continue;
    const evidenceIndex = Math.trunc(item.index);
    if (evidenceIndex < 0 || evidenceIndex >= bars || !(item.price > 0)) continue;
    shapes.push({
      kind: "annotation",
      fromIndex: evidenceIndex,
      fromPrice: item.price,
      color: evidenceColour(item, plan.side, palette),
      label: evidenceLabel(item),
      direction: evidenceDirection(item, plan.side),
      labelStyle: "pill",
    });
  }

  return shapes;
}
