/**
 * Relative Rotation Graph (RRG) analytics.
 *
 * The calculation follows the JdK-style presentation used by StockCharts and
 * NEPSE Insights:
 *
 *   RS          = 100 × instrument / benchmark
 *   RS-Ratio    = 100 × RS / SMA(RS, window)
 *   RS-Momentum = 100 × RS-Ratio / SMA(RS-Ratio, window)
 *
 * A value above 100 means the instrument is stronger than (or improving
 * against) its own recent average. The four quadrants are read clockwise:
 * Improving → Leading → Weakening → Lagging.
 *
 * Everything here is pure. The API's screener snapshot does not carry a daily
 * candle history, so `buildSyntheticWeeklySeries` reconstructs a weekly path
 * from the 1W/2W/1M/3M/1Y return fields. That helper is explicitly marked as a
 * derived approximation; the core `computeRrg` works on any real close series.
 */

export type RrgQuadrant = "Leading" | "Weakening" | "Lagging" | "Improving";

export interface RrgSeriesPoint {
  date: string;
  close: number;
}

export interface RrgInstrument {
  symbol: string;
  name?: string;
  sector?: string;
  series: RrgSeriesPoint[];
}

export interface RrgOptions {
  /** Normalisation lookback in samples (weeks for the weekly views). */
  window?: number;
  /** How many historical samples to return as the tail. 0 means no tail. */
  trailLength?: number;
  /** Samples to extrapolate beyond the current point. 0 disables heading. */
  projectionSessions?: number;
  /** Samples used for the 1-period relative-strength change. */
  changeLookback?: number;
}

export interface RrgTrailPoint {
  date: string;
  x: number;
  y: number;
  quadrant: RrgQuadrant;
}

export interface RrgProjection {
  x: number;
  y: number;
  quadrant: RrgQuadrant;
}

export interface RrgResult {
  symbol: string;
  name?: string;
  sector?: string;
  date: string;
  x: number;
  y: number;
  quadrant: RrgQuadrant;
  /** Raw relative-strength ratio (instrument ÷ benchmark × 100). */
  rs: number;
  /** Change in raw RS over `changeLookback` samples, percent. */
  rsChangePercent: number | null;
  trail: RrgTrailPoint[];
  previous: RrgTrailPoint | null;
  projection: RrgProjection | null;
  observations: number;
}

export interface RrgRankedResult extends RrgResult {
  rank: number;
  previousRank: number | null;
  /** Positive means the instrument moved up the RS-Ratio ranking. */
  rankChange: number | null;
  migration: { from: RrgQuadrant; to: RrgQuadrant } | null;
  /** Direction of the last tail segment in degrees (0 = east, 90 = north). */
  angle: number | null;
  /** Distance from the 100/100 centre. */
  distance: number;
}

export interface RrgSummary {
  total: number;
  counts: Record<RrgQuadrant, number>;
  /** Share of instruments in Leading or Improving, percent. */
  breadth: number;
  averageX: number;
  averageY: number;
  leaders: RrgRankedResult[];
  improvers: RrgRankedResult[];
  weakening: RrgRankedResult[];
  laggards: RrgRankedResult[];
  strongest: RrgRankedResult | null;
  fastestImprover: RrgRankedResult | null;
  weakest: RrgRankedResult | null;
  regime: string;
  clockwise: number;
  counterClockwise: number;
  rotationBias: "clockwise" | "counter-clockwise" | "flat";
}

export interface RrgSectorSeries extends RrgInstrument {
  members: number;
}

export interface RrgReturnRow {
  symbol: string;
  name?: string;
  sector?: string;
  to?: string | null;
  return1W?: number | null;
  return2W?: number | null;
  return1M?: number | null;
  return3M?: number | null;
  return1Y?: number | null;
}

export interface RrgSectorMember {
  symbol: string;
  name?: string;
  sector: string;
  return1W: number | null;
  return2W?: number | null;
}

export interface RrgSectorLeaderGroup {
  sector: string;
  members: RrgSectorMember[];
}

const finite = (value: number | null | undefined): value is number =>
  typeof value === "number" && Number.isFinite(value);

const round2 = (value: number) => Math.round(value * 100) / 100;

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle] ?? 0;
  return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

/** Classify a normalised point. The boundary belongs to the stronger side. */
export function quadrantOf(x: number, y: number): RrgQuadrant {
  if (x >= 100 && y >= 100) return "Leading";
  if (x < 100 && y >= 100) return "Improving";
  if (x < 100 && y < 100) return "Lagging";
  return "Weakening";
}

function normaliseSector(value: string | undefined | null): string {
  const trimmed = (value ?? "").trim();
  if (trimmed === "") return "Other";
  if (trimmed.toLowerCase() === "unclassified") return "Others";
  return trimmed;
}

/** Short chart label for a NEPSE sector. */
export function sectorCode(sector: string | undefined | null): string {
  const key = normaliseSector(sector).toLowerCase();
  if (key.includes("commercial bank")) return "BANKING";
  if (key.includes("development bank")) return "DEVBANK";
  if (key.includes("non-life") || key.includes("non life")) return "NONLIFE";
  if (key.includes("life insurance") || key === "life") return "LIFEINS";
  if (key.includes("microfinance") || key.includes("micro finance")) {
    return "MICROFIN";
  }
  if (key.includes("manufactur")) return "MANUFACT";
  if (key.includes("hotel") || key.includes("tourism")) return "HOTEL";
  if (key.includes("hydro")) return "HYDRO";
  if (key.includes("mutual")) return "MUTUAL";
  if (key.includes("investment")) return "INVEST";
  if (key.includes("finance")) return "FINANCE";
  if (key.includes("trading")) return "TRADING";
  if (key.includes("other")) return "OTHERS";
  const compact = key.replace(/[^a-z0-9]/g, "").toUpperCase();
  return compact.slice(0, 10) || "OTHER";
}

/**
 * Pure JdK-style RRG calculation over aligned close series.
 *
 * Instruments without at least two normalisation windows of overlapping data
 * are skipped rather than plotted at a fabricated 100/100.
 */
export function computeRrg(
  instruments: RrgInstrument[],
  benchmark: RrgSeriesPoint[],
  options: RrgOptions = {},
): RrgResult[] {
  const window = Math.max(2, Math.round(options.window ?? 14));
  const trailLength = Math.max(0, Math.round(options.trailLength ?? 8));
  const projectionSessions = Math.max(
    0,
    Math.round(options.projectionSessions ?? 3),
  );
  const changeLookback = Math.max(
    1,
    Math.round(options.changeLookback ?? 1),
  );

  const benchmarkByDate = new Map<string, number>();
  for (const point of benchmark) {
    if (finite(point.close) && point.close > 0) {
      benchmarkByDate.set(point.date, point.close);
    }
  }
  if (benchmarkByDate.size === 0) return [];

  const results: RrgResult[] = [];

  for (const instrument of instruments) {
    const aligned = instrument.series
      .filter(
        (point) =>
          finite(point.close) &&
          point.close > 0 &&
          benchmarkByDate.has(point.date),
      )
      .sort((a, b) => a.date.localeCompare(b.date));
    if (aligned.length < window * 2) continue;

    const rs: number[] = [];
    for (const point of aligned) {
      const base = benchmarkByDate.get(point.date);
      if (!base || base <= 0) continue;
      rs.push((point.close / base) * 100);
    }
    if (rs.length < window * 2) continue;

    const rsRatio: Array<number | null> = new Array(rs.length).fill(null);
    for (let index = window - 1; index < rs.length; index += 1) {
      const slice = rs.slice(index - window + 1, index + 1);
      const mean = average(slice);
      const current = rs[index];
      if (mean > 0 && current !== undefined) {
        rsRatio[index] = (current / mean) * 100;
      }
    }

    const momentum: Array<number | null> = new Array(rs.length).fill(null);
    for (let index = window - 1; index < rsRatio.length; index += 1) {
      const slice = rsRatio.slice(index - window + 1, index + 1);
      if (slice.some((value) => value === null)) continue;
      const values = slice as number[];
      const mean = average(values);
      const current = rsRatio[index];
      if (mean > 0 && current !== null && current !== undefined) {
        momentum[index] = (current / mean) * 100;
      }
    }

    const valid: Array<{
      date: string;
      x: number;
      y: number;
      rs: number;
      quadrant: RrgQuadrant;
    }> = [];
    for (let index = 0; index < rs.length; index += 1) {
      const x = rsRatio[index];
      const y = momentum[index];
      const raw = rs[index];
      if (x === null || x === undefined || y === null || y === undefined) {
        continue;
      }
      if (raw === undefined) continue;
      valid.push({
        date: aligned[index]?.date ?? "",
        x,
        y,
        rs: raw,
        quadrant: quadrantOf(x, y),
      });
    }
    if (valid.length === 0) continue;

    const current = valid[valid.length - 1];
    if (!current) continue;
    const previous = valid.length > 1 ? valid[valid.length - 2] ?? null : null;
    const trailStart = Math.max(0, valid.length - trailLength);
    const trail: RrgTrailPoint[] =
      trailLength === 0
        ? []
        : valid.slice(trailStart).map((point) => ({
            date: point.date,
            x: point.x,
            y: point.y,
            quadrant: point.quadrant,
          }));

    const lookbackIndex = Math.max(0, valid.length - 1 - changeLookback);
    const lookback = valid[lookbackIndex];
    const rsChangePercent =
      lookback && lookback.rs > 0
        ? round2(((current.rs - lookback.rs) / lookback.rs) * 100)
        : null;

    let projection: RrgProjection | null = null;
    if (previous && projectionSessions > 0) {
      const dx = current.x - previous.x;
      const dy = current.y - previous.y;
      if (Math.abs(dx) + Math.abs(dy) > 1e-9) {
        const x = current.x + dx * projectionSessions;
        const y = current.y + dy * projectionSessions;
        projection = { x, y, quadrant: quadrantOf(x, y) };
      }
    }

    results.push({
      symbol: instrument.symbol,
      name: instrument.name,
      sector: instrument.sector,
      date: current.date,
      x: current.x,
      y: current.y,
      quadrant: current.quadrant,
      rs: current.rs,
      rsChangePercent,
      trail,
      previous: previous
        ? {
            date: previous.date,
            x: previous.x,
            y: previous.y,
            quadrant: previous.quadrant,
          }
        : null,
      projection,
      observations: valid.length,
    });
  }

  return results;
}

/**
 * RRG of each stock against its own sector's equal-weight index. Stocks in a
 * sector with only one member fall back to the whole-universe benchmark.
 */
export function computeRrgVsOwnSector(
  instruments: RrgInstrument[],
  options: RrgOptions = {},
): RrgResult[] {
  const groups = new Map<string, RrgInstrument[]>();
  for (const instrument of instruments) {
    const key = normaliseSector(instrument.sector);
    const list = groups.get(key);
    if (list) list.push(instrument);
    else groups.set(key, [instrument]);
  }

  const overall = marketBenchmark(instruments);
  const results: RrgResult[] = [];
  for (const group of groups.values()) {
    const benchmark = group.length >= 2 ? marketBenchmark(group) : overall;
    results.push(...computeRrg(group, benchmark, options));
  }
  return results;
}

/** Equal-weight sector aggregates from member close series. */
export function aggregateSectors(
  instruments: RrgInstrument[],
): RrgSectorSeries[] {
  const groups = new Map<string, RrgInstrument[]>();
  for (const instrument of instruments) {
    const key = normaliseSector(instrument.sector);
    const list = groups.get(key);
    if (list) list.push(instrument);
    else groups.set(key, [instrument]);
  }

  const aggregates: RrgSectorSeries[] = [];
  for (const [sector, group] of groups) {
    if (group.length < 2) continue;
    const reference = [...group].sort(
      (a, b) => b.series.length - a.series.length,
    )[0];
    if (!reference) continue;

    const sums = new Map<string, { total: number; count: number }>();
    for (const member of group) {
      for (const point of member.series) {
        if (!finite(point.close) || point.close <= 0) continue;
        const bucket = sums.get(point.date) ?? { total: 0, count: 0 };
        bucket.total += point.close;
        bucket.count += 1;
        sums.set(point.date, bucket);
      }
    }

    const series: RrgSeriesPoint[] = [];
    for (const point of reference.series) {
      const bucket = sums.get(point.date);
      if (!bucket || bucket.count === 0) continue;
      series.push({ date: point.date, close: bucket.total / bucket.count });
    }
    series.sort((a, b) => a.date.localeCompare(b.date));
    if (series.length < 20) continue;

    aggregates.push({
      symbol: sectorCode(sector),
      name: sector,
      sector,
      series,
      members: group.length,
    });
  }

  return aggregates.sort((a, b) => a.symbol.localeCompare(b.symbol));
}

/**
 * Equal-weight market proxy: at each date take the median close of the
 * instruments that have a sample there. It is labelled "NEPSE proxy" in the
 * UI because the pack exposes the NEPSE level only for the latest session.
 */
export function marketBenchmark(
  instruments: RrgInstrument[],
): RrgSeriesPoint[] {
  const byDate = new Map<string, number[]>();
  for (const instrument of instruments) {
    for (const point of instrument.series) {
      if (!finite(point.close) || point.close <= 0) continue;
      const list = byDate.get(point.date);
      if (list) list.push(point.close);
      else byDate.set(point.date, [point.close]);
    }
  }
  return [...byDate.entries()]
    .map(([date, closes]) => ({ date, close: median(closes) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Reconstruct a weekly close path from the screener's period-return fields.
 *
 * Anchors are 0, 1, 2, 4, 13 and 52 weeks. Returns are interpolated in log
 * space between the anchors, so the 1W/1M/3M/1Y points are exact. The path is
 * scaled to 100 on the latest session. This is a derived approximation, not a
 * substitute for a stored candle history.
 */
export function buildSyntheticWeeklySeries(
  row: RrgReturnRow,
  endDate?: string | null,
  weeks = 52,
): RrgSeriesPoint[] {
  const anchors = new Map<number, number>([[0, 0]]);
  const add = (weeksAgo: number, value: number | null | undefined) => {
    if (!finite(value) || value <= -100) return;
    anchors.set(weeksAgo, value);
  };
  add(1, row.return1W);
  add(2, row.return2W);
  add(4, row.return1M);
  add(13, row.return3M);
  add(52, row.return1Y);

  if (anchors.size < 2) return [];

  const ordered = [...anchors.entries()]
    .map(([weeksAgo, ret]) => ({ weeksAgo, ret }))
    .sort((a, b) => a.weeksAgo - b.weeksAgo);
  const last = ordered[ordered.length - 1];
  if (!last) return [];
  const maxWeek = Math.min(weeks, last.weeksAgo);
  if (maxWeek < 2) return [];

  const end = (() => {
    const parsed = new Date(
      endDate && endDate.length > 0
        ? endDate.length <= 10
          ? `${endDate}T00:00:00Z`
          : endDate
        : Date.now(),
    );
    return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  })();

  const cumulativeAt = (week: number): number | null => {
    if (week <= 0) return 0;
    let lower = ordered[0];
    let upper: { weeksAgo: number; ret: number } | undefined;
    for (const anchor of ordered) {
      if (anchor.weeksAgo === week) return anchor.ret;
      if (anchor.weeksAgo < week) lower = anchor;
      else {
        upper = anchor;
        break;
      }
    }
    if (!lower || !upper) return null;
    const span = upper.weeksAgo - lower.weeksAgo;
    if (span <= 0) return upper.ret;
    const t = (week - lower.weeksAgo) / span;
    const low = Math.log1p(lower.ret / 100);
    const high = Math.log1p(upper.ret / 100);
    return Math.expm1(low + (high - low) * t) * 100;
  };

  const series: RrgSeriesPoint[] = [];
  for (let week = maxWeek; week >= 0; week -= 1) {
    const cumulative = cumulativeAt(week);
    if (cumulative === null) continue;
    const close = 100 / (1 + cumulative / 100);
    if (!Number.isFinite(close) || close <= 0) continue;
    const date = new Date(end.getTime() - week * 7 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    series.push({ date, close });
  }
  return series;
}

/** Rank by current RS-Ratio and compare with the previous trail sample. */
export function rankRrg(results: RrgResult[]): RrgRankedResult[] {
  const ordered = [...results].sort(
    (a, b) =>
      b.x - a.x ||
      b.y - a.y ||
      a.symbol.localeCompare(b.symbol),
  );

  const previousOrdered = [...results]
    .filter((result) => result.previous !== null)
    .sort(
      (a, b) =>
        (b.previous?.x ?? -Infinity) - (a.previous?.x ?? -Infinity) ||
        a.symbol.localeCompare(b.symbol),
    );
  const previousRank = new Map<string, number>();
  previousOrdered.forEach((result, index) => {
    previousRank.set(result.symbol, index + 1);
  });

  return ordered.map((result, index) => {
    const rank = index + 1;
    const before = previousRank.get(result.symbol) ?? null;
    const previous = result.previous;
    const migration =
      previous && previous.quadrant !== result.quadrant
        ? { from: previous.quadrant, to: result.quadrant }
        : null;
    const angle =
      previous !== null
        ? (Math.atan2(result.y - previous.y, result.x - previous.x) * 180) /
          Math.PI
        : null;
    return {
      ...result,
      rank,
      previousRank: before,
      rankChange: before === null ? null : before - rank,
      migration,
      angle,
      distance: Math.hypot(result.x - 100, result.y - 100),
    };
  });
}

/** Quadrant counts, breadth, leaders and the prevailing rotation direction. */
export function summarizeRotation(results: RrgRankedResult[]): RrgSummary {
  const counts: Record<RrgQuadrant, number> = {
    Leading: 0,
    Weakening: 0,
    Lagging: 0,
    Improving: 0,
  };
  let xTotal = 0;
  let yTotal = 0;
  let clockwise = 0;
  let counterClockwise = 0;

  for (const result of results) {
    counts[result.quadrant] += 1;
    xTotal += result.x;
    yTotal += result.y;

    if (result.previous) {
      const previousX = result.previous.x - 100;
      const previousY = result.previous.y - 100;
      const currentX = result.x - 100;
      const currentY = result.y - 100;
      const cross = previousX * currentY - previousY * currentX;
      if (cross < -1e-9) clockwise += 1;
      else if (cross > 1e-9) counterClockwise += 1;
    }
  }

  const total = results.length;
  const averageX = total > 0 ? xTotal / total : 100;
  const averageY = total > 0 ? yTotal / total : 100;
  const breadth =
    total > 0 ? ((counts.Leading + counts.Improving) / total) * 100 : 0;

  const leaders = results.filter((result) => result.quadrant === "Leading");
  const improvers = results.filter((result) => result.quadrant === "Improving");
  const weakening = results.filter((result) => result.quadrant === "Weakening");
  const laggards = results.filter((result) => result.quadrant === "Lagging");

  const strongest = [...results].sort((a, b) => b.x - a.x)[0] ?? null;
  const weakest = [...results].sort((a, b) => a.x - b.x)[0] ?? null;
  const fastestImprover =
    [...improvers].sort((a, b) => b.y - a.y)[0] ?? null;

  let regime = "No clear rotation";
  if (total > 0) {
    if (averageX >= 100 && averageY >= 100) {
      regime = "Broad leadership — risk-on";
    } else if (averageX >= 100 && averageY < 100) {
      regime = "Leadership fading — rotate defensively";
    } else if (averageX < 100 && averageY >= 100) {
      regime = "Improvement phase — early rotation";
    } else {
      regime = "Broad weakness — risk-off";
    }
  }

  return {
    total,
    counts,
    breadth,
    averageX,
    averageY,
    leaders,
    improvers,
    weakening,
    laggards,
    strongest,
    fastestImprover,
    weakest,
    regime,
    clockwise,
    counterClockwise,
    rotationBias:
      clockwise > counterClockwise
        ? "clockwise"
        : counterClockwise > clockwise
          ? "counter-clockwise"
          : "flat",
  };
}

/** Top members of each sector by 1-week return, for the rotation playbook. */
export function sectorLeaderGroups(
  members: RrgSectorMember[],
  sectors: string[],
  limit = 3,
): RrgSectorLeaderGroup[] {
  return sectors.map((sector) => {
    const key = normaliseSector(sector);
    return {
      sector,
      members: members
        .filter((member) => normaliseSector(member.sector) === key)
        .sort(
          (a, b) =>
            (b.return1W ?? -Infinity) - (a.return1W ?? -Infinity) ||
            a.symbol.localeCompare(b.symbol),
        )
        .slice(0, Math.max(1, limit)),
    };
  });
}
