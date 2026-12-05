import { useEffect, useMemo, useRef, useState } from "react";
import {
  aggregateSectors,
  buildSyntheticWeeklySeries,
  computeRrg,
  computeRrgVsOwnSector,
  marketBenchmark,
  rankRrg,
  summarizeRotation,
  type RrgInstrument,
  type RrgProjection,
  type RrgQuadrant,
  type RrgRankedResult,
  type RrgResult,
  type RrgTrailPoint,
} from "@stock/analytics";
import { formatNumber, formatPercent } from "../api";
import { useApi, type ApiState } from "../hooks";
import {
  Badge,
  Card,
  ClickableRow,
  EmptyState,
  MiniStats,
  Notice,
  Segmented,
  Spinner,
} from "../components/ui";
import type {
  CompaniesResponse,
  Company,
  ScreenerResponse,
} from "../types";
import "../rrg.css";

export type RrgUniverseMode = "sectors" | "stocks-nepse" | "stocks-sector";

export interface RrgUniverseItem extends RrgInstrument {
  return1W: number | null;
  return2W: number | null;
}

export const QUADRANT_TONE: Record<
  RrgQuadrant,
  "good" | "warn" | "bad" | "info"
> = {
  Leading: "good",
  Weakening: "warn",
  Lagging: "bad",
  Improving: "info",
};

export const QUADRANT_COLOR: Record<RrgQuadrant, string> = {
  Leading: "var(--rrg-leading)",
  Weakening: "var(--rrg-weakening)",
  Lagging: "var(--rrg-lagging)",
  Improving: "var(--rrg-improving)",
};

const WINDOW_OPTIONS = [7, 10, 14, 20, 26];
const TRAIL_OPTIONS = [0, 4, 6, 8, 10, 12];
const QUADRANTS: RrgQuadrant[] = [
  "Leading",
  "Improving",
  "Weakening",
  "Lagging",
];

/**
 * The free pack's screener snapshot carries period returns, not candles. The
 * weekly path is reconstructed from 1W/2W/1M/3M/1Y so the RRG still has a
 * tail and a normalisation window. It is a derived approximation.
 */
export function useRrgUniverse(
  screener: ScreenerResponse | null,
  companies: CompaniesResponse | null,
): {
  universe: RrgUniverseItem[];
  latestSession: string;
  companyBySymbol: Map<string, Company>;
} {
  const companyBySymbol = useMemo(() => {
    const map = new Map<string, Company>();
    for (const company of companies?.companies ?? []) {
      map.set(company.symbol.toUpperCase(), company);
    }
    return map;
  }, [companies]);

  const latestSession = useMemo(
    () =>
      (screener?.rows ?? []).reduce(
        (latest, row) => (row.to && row.to > latest ? row.to : latest),
        "",
      ),
    [screener],
  );

  const universe = useMemo<RrgUniverseItem[]>(() => {
    const items: RrgUniverseItem[] = [];
    for (const row of screener?.rows ?? []) {
      const company = companyBySymbol.get(row.symbol.toUpperCase());
      if (company) {
        if (company.status !== "active" || company.instrumentType !== "Equity") {
          continue;
        }
      } else if ((row.observations ?? 0) < 100) {
        // Without a company profile, require a long history so debentures and
        // other non-equity instruments do not leak into the rotation map.
        continue;
      }
      if (row.lastClose == null || row.return1Y == null) continue;
      const series = buildSyntheticWeeklySeries(
        {
          ...row,
          name: company?.name,
          sector: company?.sector,
          to: row.to,
        },
        latestSession || row.to,
        52,
      );
      if (series.length < 30) continue;
      items.push({
        symbol: row.symbol,
        name: company?.name ?? row.symbol,
        sector: company?.sector?.trim() || "Other",
        series,
        return1W: row.return1W ?? null,
        return2W: row.return2W ?? null,
      });
    }
    return items.sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [screener, companyBySymbol, latestSession]);

  return { universe, latestSession, companyBySymbol };
}

export function useRrgScreener(): {
  screener: ApiState<ScreenerResponse>;
  companies: ApiState<CompaniesResponse>;
} {
  const screener = useApi<ScreenerResponse>("/api/screener");
  const companies = useApi<CompaniesResponse>("/api/companies");
  return { screener, companies };
}

function toneForDelta(value: number | null | undefined): "up" | "down" | "flat" {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "flat";
  }
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

function formatSigned(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

export function angleArrow(angle: number | null): string {
  if (angle === null || !Number.isFinite(angle)) return "·";
  const normalised = ((angle % 360) + 360) % 360;
  if (normalised >= 22.5 && normalised < 67.5) return "↗";
  if (normalised >= 67.5 && normalised < 112.5) return "↑";
  if (normalised >= 112.5 && normalised < 157.5) return "↖";
  if (normalised >= 157.5 && normalised < 202.5) return "←";
  if (normalised >= 202.5 && normalised < 247.5) return "↙";
  if (normalised >= 247.5 && normalised < 292.5) return "↓";
  if (normalised >= 292.5 && normalised < 337.5) return "↘";
  return "→";
}

function movementLabel(result: RrgRankedResult): string {
  if (!result.migration) return "—";
  return `${result.migration.from} → ${result.migration.to}`;
}

// ---------------------------------------------------------------------------
// Scatter
// ---------------------------------------------------------------------------

function centredTicks(maxAbs: number, target = 5): number[] {
  const radiusAtLeast = Math.max(0.8, maxAbs);
  const candidates = [0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100];
  let step = candidates[candidates.length - 1] ?? 100;
  for (const candidate of candidates) {
    const radius = Math.ceil(radiusAtLeast / candidate);
    const tickCount = radius * 2 + 1;
    if (tickCount >= 4 && tickCount <= target + 2) {
      step = candidate;
      break;
    }
  }
  const radius = Math.max(1, Math.ceil(radiusAtLeast / step));
  const ticks: number[] = [];
  for (let index = -radius; index <= radius; index += 1) {
    ticks.push(Number((100 + index * step).toFixed(6)));
  }
  return ticks;
}

interface ChartPoint {
  x: number;
  y: number;
}

function domainOf(results: RrgResult[]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  ticksX: number[];
  ticksY: number[];
} {
  let maxAbsX = 0.8;
  let maxAbsY = 0.8;
  const consider = (point: ChartPoint) => {
    if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    maxAbsX = Math.max(maxAbsX, Math.abs(point.x - 100));
    maxAbsY = Math.max(maxAbsY, Math.abs(point.y - 100));
  };
  for (const result of results) {
    consider(result);
    for (const point of result.trail) consider(point);
    // Headings are deliberately excluded from the domain: a three-sample
    // extrapolation can be much longer than the observed tail and would
    // compress every real point into the centre.
  }
  maxAbsX *= 1.1;
  maxAbsY *= 1.1;
  const ticksX = centredTicks(maxAbsX);
  const ticksY = centredTicks(maxAbsY);
  return {
    minX: ticksX[0] ?? 99,
    maxX: ticksX[ticksX.length - 1] ?? 101,
    minY: ticksY[0] ?? 99,
    maxY: ticksY[ticksY.length - 1] ?? 101,
    ticksX,
    ticksY,
  };
}

function placeLabels(
  results: RrgResult[],
  selectedSymbol: string | null | undefined,
  labelLimit: number,
  fontSize: number,
  toX: (value: number) => number,
  toY: (value: number) => number,
  bounds: { left: number; right: number; top: number; bottom: number },
): Array<{ symbol: string; x: number; y: number; anchor: "start" | "end" }> {
  const ranked = [...results].sort(
    (a, b) =>
      Math.hypot(b.x - 100, b.y - 100) -
        Math.hypot(a.x - 100, a.y - 100) ||
      a.symbol.localeCompare(b.symbol),
  );
  const chosen = ranked.slice(0, Math.max(1, labelLimit));
  if (
    selectedSymbol &&
    !chosen.some((result) => result.symbol === selectedSymbol)
  ) {
    const selected = results.find(
      (result) => result.symbol === selectedSymbol,
    );
    if (selected) chosen.push(selected);
  }

  const occupied: Array<{
    left: number;
    right: number;
    top: number;
    bottom: number;
  }> = [];
  const labels: Array<{
    symbol: string;
    x: number;
    y: number;
    anchor: "start" | "end";
  }> = [];

  for (const result of chosen) {
    const px = toX(result.x);
    const py = toY(result.y);
    const width = Math.max(fontSize * 1.6, result.symbol.length * fontSize * 0.62 + 2);
    const height = fontSize * 1.15;
    const gap = fontSize * 0.85;
    const candidates: Array<{
      x: number;
      y: number;
      anchor: "start" | "end";
    }> = [
      { x: px + gap, y: py - gap * 0.7, anchor: "start" },
      { x: px + gap, y: py + gap * 1.3, anchor: "start" },
      { x: px - gap, y: py - gap * 0.7, anchor: "end" },
      { x: px - gap, y: py + gap * 1.3, anchor: "end" },
      { x: px, y: py - gap * 1.4, anchor: "start" },
      { x: px, y: py + gap * 2, anchor: "start" },
    ];

    let placed: (typeof candidates)[number] | null = null;
    for (const candidate of candidates) {
      const left =
        candidate.anchor === "start" ? candidate.x : candidate.x - width;
      const right = left + width;
      const top = candidate.y - height;
      const bottom = candidate.y + 2;
      if (
        left < bounds.left ||
        right > bounds.right ||
        top < bounds.top ||
        bottom > bounds.bottom
      ) {
        continue;
      }
      const collision = occupied.some(
        (box) =>
          left < box.right &&
          right > box.left &&
          top < box.bottom &&
          bottom > box.top,
      );
      if (!collision) {
        placed = candidate;
        occupied.push({ left, right, top, bottom });
        break;
      }
    }

    const fallback = candidates[0];
    if (!fallback) continue;
    if (!placed && result.symbol !== selectedSymbol) {
      // Do not draw a label that cannot be placed cleanly; the point remains
      // tappable and its title still exposes the numbers.
      continue;
    }
    const final = placed ?? fallback;
    if (!placed) {
      occupied.push({
        left: final.anchor === "start" ? final.x : final.x - width,
        right: final.anchor === "start" ? final.x + width : final.x,
        top: final.y - height,
        bottom: final.y + 2,
      });
    }
    labels.push({
      symbol: result.symbol,
      x: final.x,
      y: final.y,
      anchor: final.anchor,
    });
  }
  return labels;
}

export function RrgScatter({
  results,
  selectedSymbol,
  onSelect,
  showHeading = true,
  showLabels = true,
  labelLimit = 18,
  className = "",
}: {
  results: RrgResult[];
  selectedSymbol?: string | null;
  onSelect?: (symbol: string) => void;
  showHeading?: boolean;
  showLabels?: boolean;
  labelLimit?: number;
  className?: string;
}) {
  const width = 640;
  const height = 520;
  const margin = { top: 22, right: 18, bottom: 46, left: 56 };
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [chartWidth, setChartWidth] = useState(width);

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;
    const update = () => {
      const next = element.clientWidth;
      if (next > 0) setChartWidth(next);
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [results.length]);

  const scale = chartWidth > 0 ? chartWidth / width : 1;
  /** Convert a desired CSS pixel size into SVG user units. */
  const u = (pixels: number) => pixels / Math.max(0.2, scale);
  const labelFont = u(10);

  const domain = useMemo(() => domainOf(results), [results]);

  if (results.length === 0) return null;

  const toX = (value: number) =>
    margin.left +
    ((value - domain.minX) / (domain.maxX - domain.minX)) * plotWidth;
  const toY = (value: number) =>
    margin.top +
    plotHeight -
    ((value - domain.minY) / (domain.maxY - domain.minY)) * plotHeight;

  const centreX = toX(100);
  const centreY = toY(100);
  const labels = showLabels
    ? placeLabels(
        results,
        selectedSymbol,
        labelLimit,
        labelFont,
        toX,
        toY,
        {
          left: margin.left + 2,
          right: width - margin.right - 2,
          top: margin.top + 2,
          bottom: height - margin.bottom - 2,
        },
      )
    : [];

  return (
    <div ref={wrapperRef} className={`rrg-chart-wrap ${className}`.trim()}>
      <svg
        className="rrg-chart"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Relative Rotation Graph scatter with quadrant crosshair and trails"
      >
        <rect
          className="rrg-quad-improving"
          x={margin.left}
          y={margin.top}
          width={Math.max(0, centreX - margin.left)}
          height={Math.max(0, centreY - margin.top)}
        />
        <rect
          className="rrg-quad-leading"
          x={centreX}
          y={margin.top}
          width={Math.max(0, width - margin.right - centreX)}
          height={Math.max(0, centreY - margin.top)}
        />
        <rect
          className="rrg-quad-lagging"
          x={margin.left}
          y={centreY}
          width={Math.max(0, centreX - margin.left)}
          height={Math.max(0, height - margin.bottom - centreY)}
        />
        <rect
          className="rrg-quad-weakening"
          x={centreX}
          y={centreY}
          width={Math.max(0, width - margin.right - centreX)}
          height={Math.max(0, height - margin.bottom - centreY)}
        />

        {domain.ticksX.map((tick) => (
          <line
            key={`gx-${tick}`}
            className="rrg-gridline"
            x1={toX(tick)}
            x2={toX(tick)}
            y1={margin.top}
            y2={height - margin.bottom}
          />
        ))}
        {domain.ticksY.map((tick) => (
          <line
            key={`gy-${tick}`}
            className="rrg-gridline"
            x1={margin.left}
            x2={width - margin.right}
            y1={toY(tick)}
            y2={toY(tick)}
          />
        ))}

        <line
          className="rrg-crosshair"
          x1={centreX}
          x2={centreX}
          y1={margin.top}
          y2={height - margin.bottom}
        />
        <line
          className="rrg-crosshair"
          x1={margin.left}
          x2={width - margin.right}
          y1={centreY}
          y2={centreY}
        />

        <text
          className="rrg-quad-label rrg-quad-label-improving"
          x={margin.left + 8}
          y={margin.top + 16}
          style={{ fontSize: u(11) }}
        >
          IMPROVING
        </text>
        <text
          className="rrg-quad-label rrg-quad-label-leading"
          x={width - margin.right - 8}
          y={margin.top + 16}
          textAnchor="end"
          style={{ fontSize: u(11) }}
        >
          LEADING
        </text>
        <text
          className="rrg-quad-label rrg-quad-label-lagging"
          x={margin.left + 8}
          y={height - margin.bottom - 8}
          style={{ fontSize: u(11) }}
        >
          LAGGING
        </text>
        <text
          className="rrg-quad-label rrg-quad-label-weakening"
          x={width - margin.right - 8}
          y={height - margin.bottom - 8}
          textAnchor="end"
          style={{ fontSize: u(11) }}
        >
          WEAKENING
        </text>

        {domain.ticksX.map((tick) => (
          <text
            key={`tx-${tick}`}
            className="rrg-axis-tick"
            x={toX(tick)}
            y={height - margin.bottom + 15}
            textAnchor="middle"
            style={{ fontSize: u(10) }}
          >
            {tick.toFixed(1)}
          </text>
        ))}
        {domain.ticksY.map((tick) => (
          <text
            key={`ty-${tick}`}
            className="rrg-axis-tick"
            x={margin.left - 8}
            y={toY(tick) + 3}
            textAnchor="end"
            style={{ fontSize: u(10) }}
          >
            {tick.toFixed(1)}
          </text>
        ))}

        <text
          className="rrg-axis-title"
          x={margin.left + plotWidth / 2}
          y={height - 8}
          textAnchor="middle"
          style={{ fontSize: u(11) }}
        >
          RS-Ratio →
        </text>
        <text
          className="rrg-axis-title"
          x={14}
          y={margin.top + plotHeight / 2}
          textAnchor="middle"
          transform={`rotate(-90 14 ${margin.top + plotHeight / 2})`}
          style={{ fontSize: u(11) }}
        >
          RS-Momentum →
        </text>

        {results.map((result) => {
          const colour = QUADRANT_COLOR[result.quadrant];
          const selected = result.symbol === selectedSymbol;
          const trail: Array<RrgTrailPoint | ChartPoint> =
            result.trail.length > 0
              ? result.trail
              : [{ x: result.x, y: result.y }];
          const points = trail
            .map((point) => `${toX(point.x).toFixed(2)},${toY(point.y).toFixed(2)}`)
            .join(" ");
          const endX = toX(result.x);
          const endY = toY(result.y);
          const projection: RrgProjection | null = result.projection;
          const projectionX = projection
            ? toX(
                Math.max(domain.minX, Math.min(domain.maxX, projection.x)),
              )
            : null;
          const projectionY = projection
            ? toY(
                Math.max(domain.minY, Math.min(domain.maxY, projection.y)),
              )
            : null;
          const angle =
            projectionX !== null && projectionY !== null
              ? (Math.atan2(projectionY - endY, projectionX - endX) * 180) /
                Math.PI
              : 0;

          return (
            <g
              key={result.symbol}
              className={`rrg-point-group ${selected ? "is-selected" : ""}`}
              tabIndex={0}
              role="button"
              aria-label={`${result.symbol}, ${result.quadrant}, RS-Ratio ${result.x.toFixed(2)}, RS-Momentum ${result.y.toFixed(2)}`}
              onClick={() => onSelect?.(result.symbol)}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect?.(result.symbol);
                }
              }}
            >
              <title>{`${result.symbol} · ${result.quadrant} · RS-Ratio ${result.x.toFixed(2)} · RS-Mom ${result.y.toFixed(2)}`}</title>
              {result.trail.length > 1 && (
                <polyline
                  className="rrg-trail"
                  points={points}
                  stroke={colour}
                  strokeWidth={u(selected ? 2.8 : 2)}
                  opacity={selected ? 0.95 : 0.55}
                />
              )}
              {result.trail.map((point, index) => (
                <circle
                  key={`${result.symbol}-trail-${point.date}-${index}`}
                  className="rrg-trail-dot"
                  cx={toX(point.x)}
                  cy={toY(point.y)}
                  r={u(selected ? 2.2 : 1.7)}
                  fill={colour}
                  opacity={0.55 + (index / Math.max(1, result.trail.length)) * 0.35}
                />
              ))}
              {showHeading && projection && projectionX !== null && projectionY !== null && (
                <>
                  <line
                    className="rrg-heading"
                    x1={endX}
                    y1={endY}
                    x2={projectionX}
                    y2={projectionY}
                    stroke={colour}
                    strokeDasharray="3 3"
                    opacity={0.75}
                  />
                  <polygon
                    points={`0,${-u(4.5)} ${u(9)},0 0,${u(4.5)}`}
                    fill={colour}
                    transform={`translate(${projectionX} ${projectionY}) rotate(${angle})`}
                  />
                </>
              )}
              <circle
                className="rrg-point-hit"
                cx={endX}
                cy={endY}
                r={u(13)}
              />
              <circle
                className="rrg-point"
                cx={endX}
                cy={endY}
                r={u(selected ? 8 : 5.5)}
                fill={colour}
                stroke="var(--surface)"
                strokeWidth={u(selected ? 3 : 2)}
              />
              {selected && (
                <circle
                  className="rrg-point-ring"
                  cx={endX}
                  cy={endY}
                  r={u(13)}
                  fill="none"
                  stroke={colour}
                  strokeWidth={u(1.6)}
                />
              )}
            </g>
          );
        })}

        {labels.map((label) => (
          <text
            key={`label-${label.symbol}`}
            className={`rrg-point-label ${
              label.symbol === selectedSymbol ? "is-selected" : ""
            }`}
            x={label.x}
            y={label.y}
            textAnchor={label.anchor}
            style={{ fontSize: labelFont, strokeWidth: u(3) }}
          >
            {label.symbol}
          </text>
        ))}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

function SelectionDetail({
  result,
  onClear,
  onOpenSymbol,
}: {
  result: RrgRankedResult;
  onClear: () => void;
  onOpenSymbol?: (symbol: string) => void;
}) {
  return (
    <Card
      title={`${result.symbol}${result.name && result.name !== result.symbol ? ` · ${result.name}` : ""}`}
      subtitle={result.sector ? `${result.sector} · weekly trail` : "Weekly trail"}
      action={
        <div className="row">
          {onOpenSymbol && (
            <button
              type="button"
              className="button"
              onClick={() => onOpenSymbol(result.symbol)}
            >
              Open symbol
            </button>
          )}
          <button type="button" className="button" onClick={onClear}>
            Clear selection
          </button>
        </div>
      }
    >
      <div className="rrg-detail-grid">
        <div>
          <span className="rrg-detail-label">Quadrant</span>
          <Badge tone={QUADRANT_TONE[result.quadrant]}>{result.quadrant}</Badge>
        </div>
        <div>
          <span className="rrg-detail-label">RS-Ratio</span>
          <strong>{formatNumber(result.x, 2)}</strong>
        </div>
        <div>
          <span className="rrg-detail-label">RS-Momentum</span>
          <strong>{formatNumber(result.y, 2)}</strong>
        </div>
        <div>
          <span className="rrg-detail-label">1W relative</span>
          <strong className={`tone-${toneForDelta(result.rsChangePercent)}`}>
            {formatPercent(result.rsChangePercent)}
          </strong>
        </div>
        <div>
          <span className="rrg-detail-label">Rank</span>
          <strong>
            #{result.rank}
            {result.rankChange !== null && result.rankChange !== 0
              ? ` (${formatSigned(result.rankChange, 0)})`
              : ""}
          </strong>
        </div>
        <div>
          <span className="rrg-detail-label">Heading</span>
          <strong>
            {angleArrow(result.angle)}{" "}
            {result.angle === null ? "—" : `${result.angle.toFixed(0)}°`}
          </strong>
        </div>
      </div>
      <div className="rrg-detail-trail">
        <span className="rrg-detail-label">Last samples</span>
        <div className="rrg-trail-list">
          {result.trail.slice(-6).map((point) => (
            <span key={`${result.symbol}-${point.date}`} className="rrg-trail-chip">
              {point.date.slice(5)} · {point.x.toFixed(2)} / {point.y.toFixed(2)}
            </span>
          ))}
          {result.trail.length === 0 && <span className="muted">No tail</span>}
        </div>
      </div>
      {result.migration && (
        <Notice tone="info">
          Moved {result.migration.from} → {result.migration.to} over the last
          sample. Clockwise rotation is the normal order: Improving → Leading →
          Weakening → Lagging.
        </Notice>
      )}
    </Card>
  );
}

export function RrgPage({
  onOpenSymbol,
}: {
  onOpenSymbol?: (symbol: string) => void;
}) {
  const { screener, companies } = useRrgScreener();
  const { universe, latestSession } = useRrgUniverse(
    screener.data,
    companies.data,
  );

  const [mode, setMode] = useState<RrgUniverseMode>("sectors");
  const [windowWeeks, setWindowWeeks] = useState(14);
  const [trailWeeks, setTrailWeeks] = useState(8);
  const [sectorFilter, setSectorFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [quadrantFilter, setQuadrantFilter] = useState<"all" | RrgQuadrant>(
    "all",
  );
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>(null);
  const [showHeading, setShowHeading] = useState(true);
  const [showLabels, setShowLabels] = useState(true);

  const sectors = useMemo(() => aggregateSectors(universe), [universe]);
  const market = useMemo(() => marketBenchmark(universe), [universe]);
  const sectorOptions = useMemo(
    () =>
      [...new Set(universe.map((item) => item.sector ?? "Other"))].sort(
        (a, b) => a.localeCompare(b),
      ),
    [universe],
  );

  const stockUniverse = useMemo(
    () =>
      sectorFilter === "all"
        ? universe
        : universe.filter((item) => item.sector === sectorFilter),
    [universe, sectorFilter],
  );

  const results = useMemo(() => {
    const options = {
      window: windowWeeks,
      trailLength: trailWeeks,
      projectionSessions: showHeading ? 1 : 0,
    };
    if (mode === "sectors") {
      const filteredSectors =
        sectorFilter === "all"
          ? sectors
          : sectors.filter(
              (sector) =>
                sector.sector === sectorFilter || sector.name === sectorFilter,
            );
      return computeRrg(filteredSectors, market, options);
    }
    if (mode === "stocks-sector") {
      return computeRrgVsOwnSector(stockUniverse, options);
    }
    return computeRrg(stockUniverse, market, options);
  }, [
    mode,
    sectors,
    market,
    stockUniverse,
    sectorFilter,
    windowWeeks,
    trailWeeks,
    showHeading,
  ]);

  const ranked = useMemo(() => rankRrg(results), [results]);
  const summary = useMemo(() => summarizeRotation(ranked), [ranked]);
  const searched = useMemo(() => {
    const needle = query.trim().toUpperCase();
    if (needle === "") return ranked;
    return ranked.filter(
      (result) =>
        result.symbol.includes(needle) ||
        (result.name ?? "").toUpperCase().includes(needle),
    );
  }, [ranked, query]);
  const visible = useMemo(
    () =>
      quadrantFilter === "all"
        ? searched
        : searched.filter((result) => result.quadrant === quadrantFilter),
    [searched, quadrantFilter],
  );
  const selected = useMemo(
    () => ranked.find((result) => result.symbol === selectedSymbol) ?? null,
    [ranked, selectedSymbol],
  );

  if (screener.error) {
    return (
      <Card
        title="RRG Studio"
        subtitle="Relative Rotation Graph for NEPSE sectors and stocks"
      >
        <Notice tone="error">
          {screener.error}
          <button type="button" className="linklike" onClick={screener.reload}>
            Try again
          </button>
        </Notice>
      </Card>
    );
  }
  if (!screener.data && screener.loading) {
    return <Spinner label="Building the rotation map" />;
  }

  const isStockView = mode !== "sectors";
  const resultLabel =
    mode === "sectors"
      ? `${visible.length} sector${visible.length === 1 ? "" : "s"}`
      : `${visible.length} script${visible.length === 1 ? "" : "s"}`;

  return (
    <div className="stack rrg-page">
      <Card
        title="RRG Studio"
        subtitle={`Weekly · as of ${latestSession || "—"} · ${windowWeeks}-week window · ${trailWeeks === 0 ? "no tail" : `${trailWeeks}-week tail`}`}
        action={<Badge tone="neutral">JdK normalised</Badge>}
      >
        <Segmented<RrgUniverseMode>
          label="RRG universe"
          value={mode}
          onChange={(value) => {
            setMode(value);
            setSelectedSymbol(null);
            setQuadrantFilter("all");
            setSectorFilter("all");
            setQuery("");
          }}
          items={[
            { value: "sectors", label: "Sectors vs NEPSE" },
            { value: "stocks-nepse", label: "Stocks vs NEPSE" },
            { value: "stocks-sector", label: "Stocks vs Sector" },
          ]}
        />

        <div className="rrg-controls">
          <label>
            <span>Window</span>
            <select
              value={windowWeeks}
              onChange={(event) => setWindowWeeks(Number(event.target.value))}
            >
              {WINDOW_OPTIONS.map((weeks) => (
                <option key={weeks} value={weeks}>
                  {weeks} weeks
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Tail</span>
            <select
              value={trailWeeks}
              onChange={(event) => setTrailWeeks(Number(event.target.value))}
            >
              {TRAIL_OPTIONS.map((weeks) => (
                <option key={weeks} value={weeks}>
                  {weeks === 0 ? "No tail" : `${weeks} weeks`}
                </option>
              ))}
            </select>
          </label>
          {isStockView && (
            <label>
              <span>Sector</span>
              <select
                value={sectorFilter}
                onChange={(event) => {
                  setSectorFilter(event.target.value);
                  setSelectedSymbol(null);
                }}
              >
                <option value="all">All sectors</option>
                {sectorOptions.map((sector) => (
                  <option key={sector} value={sector}>
                    {sector}
                  </option>
                ))}
              </select>
            </label>
          )}
          {isStockView && (
            <label>
              <span>Symbol</span>
              <input
                type="search"
                value={query}
                placeholder="Filter symbol"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          )}
          <label className="rrg-check">
            <input
              type="checkbox"
              checked={showHeading}
              onChange={(event) => setShowHeading(event.target.checked)}
            />
            <span>Heading</span>
          </label>
          <label className="rrg-check">
            <input
              type="checkbox"
              checked={showLabels}
              onChange={(event) => setShowLabels(event.target.checked)}
            />
            <span>Labels</span>
          </label>
        </div>

        <div className="rrg-pills" role="group" aria-label="Filter by quadrant">
          {QUADRANTS.map((quadrant) => (
            <button
              key={quadrant}
              type="button"
              className={`rrg-pill rrg-pill-${quadrant.toLowerCase()} ${
                quadrantFilter === quadrant ? "is-active" : ""
              }`}
              aria-pressed={quadrantFilter === quadrant}
              onClick={() =>
                setQuadrantFilter((current) =>
                  current === quadrant ? "all" : quadrant,
                )
              }
            >
              {quadrant}
              <span className="rrg-pill-count">{summary.counts[quadrant]}</span>
            </button>
          ))}
          {quadrantFilter !== "all" && (
            <button
              type="button"
              className="rrg-clear-pill"
              onClick={() => setQuadrantFilter("all")}
            >
              Clear
            </button>
          )}
        </div>

        <MiniStats
          items={[
            {
              label: "Breadth",
              value: `${summary.breadth.toFixed(0)}%`,
              hint: "Leading + improving",
            },
            {
              label: "Rotation",
              value: summary.rotationBias,
              hint: `${summary.clockwise} clockwise / ${summary.counterClockwise} counter`,
            },
            {
              label: "Average",
              value: `${summary.averageX.toFixed(2)} / ${summary.averageY.toFixed(2)}`,
              hint: "RS-Ratio / RS-Momentum",
            },
            {
              label: "Regime",
              value: summary.regime,
            },
          ]}
        />

        <div className="rrg-legend" aria-label="Chart legend">
          {QUADRANTS.map((quadrant) => (
            <span key={quadrant} className="rrg-legend-item">
              <span
                className="rrg-swatch"
                style={{ background: QUADRANT_COLOR[quadrant] }}
              />
              {quadrant}
            </span>
          ))}
          <span className="rrg-legend-item">
            <span className="rrg-legend-line" />
            Trail
          </span>
          <span className="rrg-legend-item">
            <span className="rrg-legend-arrow">→</span>
            Heading (next week)
          </span>
        </div>

        {windowWeeks >= 26 && (
          <Notice tone="warn">
            A 26-week normalisation uses almost all of the 52-week synthetic
            history. The usable tail can be shorter than the selected{" "}
            {trailWeeks === 0 ? "tail" : `${trailWeeks}-week tail`}.
          </Notice>
        )}

        {visible.length === 0 ? (
          <EmptyState
            title={
              universe.length === 0
                ? "No usable stock history in this pack"
                : "No instruments match these filters"
            }
          >
            {universe.length === 0
              ? "The free pack needs at least a year of returns for the weekly rotation map. Refresh the data pack and try again."
              : "Clear the symbol or quadrant filter to bring the rotation map back."}
          </EmptyState>
        ) : (
          <RrgScatter
            results={visible}
            selectedSymbol={selectedSymbol}
            onSelect={(symbol) =>
              setSelectedSymbol((current) =>
                current === symbol ? null : symbol,
              )
            }
            showHeading={showHeading}
            showLabels={showLabels}
            labelLimit={mode === "sectors" ? 20 : 14}
          />
        )}

        <p className="rrg-footnote">
          Quadrants read clockwise: Improving → Leading → Weakening → Lagging.
          A point above 100 on RS-Ratio is stronger than its own recent average;
          above 100 on RS-Momentum means that relative strength is still
          improving. The dashed heading projects one weekly sample at the
          current pace.
        </p>
        <Notice tone="info">
          The free pack stores period returns, not candles. This weekly map is
          derived from each script’s 1W / 2W / 1M / 3M / 1Y returns, so use it
          as a rotation overview rather than a tick-level backtest.
        </Notice>
      </Card>

      {selected && (
        <SelectionDetail
          result={selected}
          onClear={() => setSelectedSymbol(null)}
          onOpenSymbol={onOpenSymbol}
        />
      )}

      <Card
        title={resultLabel}
        subtitle="Sorted by RS-Ratio. Click a row to show its trail and heading."
        action={
          <Badge tone="neutral">
            {windowWeeks}w window · {trailWeeks === 0 ? "no tail" : `${trailWeeks}w tail`}
          </Badge>
        }
      >
        {visible.length === 0 ? (
          <EmptyState title="No rows match the current filters" />
        ) : (
          <div className="table-scroll rrg-table-scroll">
            <table className="table rrg-table">
              <thead>
                <tr>
                  <th className="right">#</th>
                  <th>Symbol</th>
                  <th>Quadrant</th>
                  <th className="right">RS-Ratio</th>
                  <th className="right">RS-Mom</th>
                  <th className="right">1W Δ</th>
                  <th>Move</th>
                  <th className="right">Rank Δ</th>
                  <th>Trend</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((result) => (
                  <ClickableRow
                    key={result.symbol}
                    onClick={() =>
                      setSelectedSymbol((current) =>
                        current === result.symbol ? null : result.symbol,
                      )
                    }
                    className={
                      result.symbol === selectedSymbol ? "rrg-row-selected" : ""
                    }
                  >
                    <td className="right muted">{result.rank}</td>
                    <td>
                      <strong>{result.symbol}</strong>
                      {result.name && result.name !== result.symbol && (
                        <span className="rrg-row-name">{result.name}</span>
                      )}
                    </td>
                    <td>
                      <Badge tone={QUADRANT_TONE[result.quadrant]}>
                        {result.quadrant}
                      </Badge>
                    </td>
                    <td className="right">{formatNumber(result.x, 2)}</td>
                    <td className="right">{formatNumber(result.y, 2)}</td>
                    <td
                      className={`right tone-${toneForDelta(result.rsChangePercent)}`}
                    >
                      {formatPercent(result.rsChangePercent)}
                    </td>
                    <td className="rrg-move">{movementLabel(result)}</td>
                    <td className="right">
                      {result.rankChange === null
                        ? "—"
                        : formatSigned(result.rankChange, 0)}
                    </td>
                    <td className="rrg-trend">
                      <span title={result.angle === null ? "No prior sample" : `${result.angle.toFixed(0)}°`}>
                        {angleArrow(result.angle)}
                      </span>
                    </td>
                  </ClickableRow>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="How to read the rotation"
        subtitle="A compact guide for the four quadrants"
      >
        <div className="rrg-guide">
          <div>
            <Badge tone="info">Improving</Badge>
            <p>Relative strength is below its average but turning up. Early rotation candidates.</p>
          </div>
          <div>
            <Badge tone="good">Leading</Badge>
            <p>Strong relative strength and still improving. The current leadership.</p>
          </div>
          <div>
            <Badge tone="warn">Weakening</Badge>
            <p>Still above average, but momentum has rolled over. Watch for a move to Lagging.</p>
          </div>
          <div>
            <Badge tone="bad">Lagging</Badge>
            <p>Weak relative strength and weakening momentum. Avoid until the tail turns.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

