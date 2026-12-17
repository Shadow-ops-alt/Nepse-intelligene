import { formatNumber } from "../api";
import { Badge, Card, EmptyState } from "../components/ui";
import { biasTone, categoryLabel, formatSignedPercent, statusTone } from "./format";
import type { DetectedGapRow, DetectedPatternRow, PatternAnalysis } from "./types";

function Level({ label, value }: { label: string; value: string }) {
  return (
    <div className="pl-level">
      <span className="pl-level-label">{label}</span>
      <span className="pl-level-value">{value}</span>
    </div>
  );
}

function ConfidenceBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="pl-confidence" title={`Geometric fit confidence ${pct}%`}>
      <div
        className="pl-confidence-track"
        role="img"
        aria-label={`Confidence ${pct}%`}
      >
        <div className="pl-confidence-fill" style={{ width: `${pct}%` }} />
      </div>
      <span className="pl-confidence-value">{pct}% confidence</span>
    </div>
  );
}

function PatternCard({ row }: { row: DetectedPatternRow }) {
  const { hit } = row;
  const targetsLine =
    row.targets.length > 1
      ? row.targets
          .map(
            (price, index) =>
              `${formatNumber(price)}${
                row.targetBases[index] ? ` (${row.targetBases[index]})` : ""
              }`,
          )
          .join(" · ")
      : null;
  return (
    <article className="pl-card">
      <div className="pl-card-head">
        <div>
          <div className="pl-card-title">{hit.name}</div>
          <div className="pl-meta">
            <code className="pl-code">{hit.type}</code> · {categoryLabel(hit.category)} ·
            formed {row.formedDate ?? "—"}
            {row.side
              ? ` · ${row.side === "buy" ? "long side" : "short side"}`
              : ""}
            {row.riskReward !== null
              ? ` · R:R ${row.riskReward.toFixed(2)}×`
              : ""}
          </div>
        </div>
        <div className="pl-badges">
          <Badge tone={biasTone(hit.bias)}>{hit.bias}</Badge>
          <Badge tone={statusTone(hit.status)}>{hit.status}</Badge>
        </div>
      </div>
      <div className="pl-levels">
        <Level label="Entry / neckline" value={formatNumber(row.entry)} />
        <Level label="Stop" value={formatNumber(row.stop)} />
        <Level label="Target (measured move)" value={formatNumber(row.target)} />
        <Level label="Confidence" value={`${row.confidencePct}%`} />
      </div>
      <ConfidenceBar value={row.confidencePct} />
      <p className="pl-desc">{hit.description}</p>
      {targetsLine ? (
        <p className="pl-meta">
          <strong>Target ladder:</strong> {targetsLine}
        </p>
      ) : null}
    </article>
  );
}

export function DetectedPatterns({
  analysis,
  symbol,
}: {
  analysis: PatternAnalysis;
  symbol: string;
}) {
  return (
    <Card
      title={`Detected on ${symbol}`}
      subtitle="Newest first — fitted to confirmed fractal pivots on the stored EOD candles."
      action={<Badge tone="info">{analysis.patterns.length} hits</Badge>}
    >
      {analysis.patterns.length === 0 ? (
        <EmptyState title="No chart patterns detected in this history">
          A forming pattern needs its pivots confirmed first. More stored
          sessions or a different symbol may show formations; the catalogue
          also lists client patterns the engine does not detect yet.
        </EmptyState>
      ) : (
        <div className="pl-grid">
          {analysis.patterns.map((row) => (
            <PatternCard key={row.id} row={row} />
          ))}
        </div>
      )}
      <p className="pl-inline-note pl-section-foot">
        Entry, stop and targets are geometric levels from the pattern
        (neckline, pivot invalidation and measured move), not advice. A forming
        pattern can still fail as new sessions are stored.
      </p>
    </Card>
  );
}

function GapCard({ row }: { row: DetectedGapRow }) {
  const { gap } = row;
  const kindTone =
    gap.kind === "exhaustion"
      ? "warn"
      : gap.kind === "breakaway"
        ? "info"
        : "neutral";
  return (
    <article className="pl-card">
      <div className="pl-card-head">
        <div>
          <div className="pl-card-title">{gap.label}</div>
          <div className="pl-meta">
            <code className="pl-code">{gap.type}</code> · {gap.kind} gap ·{" "}
            {row.date ?? "—"} · session #{gap.index}
          </div>
        </div>
        <div className="pl-badges">
          <Badge tone={gap.direction === "up" ? "good" : "bad"}>
            {gap.direction}
          </Badge>
          <Badge tone={kindTone}>{gap.kind}</Badge>
          <Badge tone={gap.filled ? "neutral" : "info"}>
            {gap.filled ? "Filled" : "Unfilled"}
          </Badge>
        </div>
      </div>
      <div className="pl-levels">
        <Level
          label="Gap zone"
          value={`${formatNumber(gap.gapLow)} – ${formatNumber(gap.gapHigh)}`}
        />
        <Level label="Size" value={`${gap.sizePct.toFixed(2)}%`} />
        <Level label="Volume" value={`${gap.volumeRatio.toFixed(2)}× avg`} />
        <Level
          label="Prior 20-session trend"
          value={formatSignedPercent(gap.trendPct, 1)}
        />
      </div>
      <p className="pl-desc">{gap.description}</p>
    </article>
  );
}

export function GapEvents({
  analysis,
  symbol,
}: {
  analysis: PatternAnalysis;
  symbol: string;
}) {
  return (
    <Card
      title={`Gap events on ${symbol}`}
      subtitle="Standalone gaps classified by prior trend, location and volume; fill state is as of the last stored session."
      action={<Badge tone="warn">{analysis.gaps.length} gaps</Badge>}
    >
      {analysis.gaps.length === 0 ? (
        <EmptyState title="No price gaps in this history">
          A gap needs the session low above the prior high (gap up) or the
          session high below the prior low (gap down).
        </EmptyState>
      ) : (
        <div className="pl-grid">
          {analysis.gaps.map((row) => (
            <GapCard key={`${row.gap.index}|${row.gap.type}`} row={row} />
          ))}
        </div>
      )}
    </Card>
  );
}
