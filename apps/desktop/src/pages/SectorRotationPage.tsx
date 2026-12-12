import { useMemo, useState } from "react";
import {
  aggregateSectors,
  computeRrg,
  marketBenchmark,
  rankRrg,
  sectorLeaderGroups,
  summarizeRotation,
  type RrgQuadrant,
  type RrgRankedResult,
  type RrgSectorMember,
} from "@stock/analytics";
import { formatNumber, formatPercent } from "../api";
import {
  Badge,
  Card,
  ClickableRow,
  EmptyState,
  MiniStats,
  Notice,
  Spinner,
} from "../components/ui";
import {
  angleArrow,
  QUADRANT_COLOR,
  QUADRANT_TONE,
  RrgScatter,
  useRrgScreener,
  useRrgUniverse,
} from "./RrgPage";
import "../rrg.css";

const WINDOW_OPTIONS = [7, 10, 14, 20, 26];
const TRAIL_OPTIONS = [0, 4, 6, 8, 10, 12];

function deltaTone(value: number | null | undefined): "up" | "down" | "flat" {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "flat";
  }
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

function signed(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;
}

function movementLabel(result: RrgRankedResult): string {
  if (!result.migration) return "—";
  return `${result.migration.from} → ${result.migration.to}`;
}

function quadrantTone(quadrant: RrgQuadrant) {
  return QUADRANT_TONE[quadrant];
}

function SectorBars({ ranked }: { ranked: RrgRankedResult[] }) {
  const maxAbs = Math.max(
    0.5,
    ...ranked.map((result) => Math.abs(result.x - 100)),
  );
  return (
    <div className="sector-rot-bars" role="img" aria-label="Sector RS-Ratio bars">
      {ranked.map((result) => {
        const value = result.x - 100;
        const width = (Math.abs(value) / maxAbs) * 50;
        return (
          <div
            key={result.symbol}
            className={`sector-rot-bar-row ${value < 0 ? "is-negative" : ""}`}
          >
            <span className="sector-rot-bar-name" title={result.name ?? result.symbol}>
              {result.name ?? result.symbol}
            </span>
            <div className="sector-rot-bar-track">
              <span
                className="sector-rot-bar-fill"
                style={{
                  width: `${Math.max(1, width)}%`,
                  background: QUADRANT_COLOR[result.quadrant],
                }}
              />
            </div>
            <span className="sector-rot-bar-value">
              {result.x.toFixed(2)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function SectorRotationPage() {
  const { screener, companies } = useRrgScreener();
  const { universe, latestSession } = useRrgUniverse(
    screener.data,
    companies.data,
  );

  const [windowWeeks, setWindowWeeks] = useState(14);
  const [trailWeeks, setTrailWeeks] = useState(8);
  const [selectedSector, setSelectedSector] = useState<string | null>(null);

  const sectorSeries = useMemo(() => aggregateSectors(universe), [universe]);
  const market = useMemo(() => marketBenchmark(universe), [universe]);
  const results = useMemo(
    () =>
      computeRrg(sectorSeries, market, {
        window: windowWeeks,
        trailLength: trailWeeks,
        projectionSessions: 1,
      }),
    [sectorSeries, market, windowWeeks, trailWeeks],
  );
  const ranked = useMemo(() => rankRrg(results), [results]);
  const summary = useMemo(() => summarizeRotation(ranked), [ranked]);

  const members = useMemo<RrgSectorMember[]>(
    () =>
      universe.map((item) => ({
        symbol: item.symbol,
        name: item.name,
        sector: item.sector ?? "Other",
        return1W: item.return1W,
        return2W: item.return2W,
      })),
    [universe],
  );

  const leaderGroups = useMemo(
    () =>
      sectorLeaderGroups(
        members,
        ranked.map((result) => result.name ?? result.symbol),
        3,
      ),
    [members, ranked],
  );

  const sectorMeta = useMemo(() => {
    const meta = new Map<
      string,
      { members: number; leader: RrgSectorMember | null }
    >();
    for (const sector of sectorSeries) {
      const key = sector.name ?? sector.symbol;
      const group = leaderGroups.find((item) => item.sector === key);
      meta.set(key, {
        members: sector.members,
        leader: group?.members[0] ?? null,
      });
    }
    return meta;
  }, [sectorSeries, leaderGroups]);

  const sectorOptions = useMemo(
    () =>
      ranked
        .map((result) => ({
          symbol: result.symbol,
          name: result.name ?? result.symbol,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [ranked],
  );

  const selected = useMemo(
    () =>
      ranked.find((result) => result.symbol === selectedSector) ?? null,
    [ranked, selectedSector],
  );
  const activeSector = selected?.symbol ?? null;

  const selectedKey = selected ? selected.name ?? selected.symbol : null;
  const selectedMeta = selectedKey ? sectorMeta.get(selectedKey) : undefined;
  const selectedGroup = useMemo(
    () =>
      selectedKey
        ? leaderGroups.find((group) => group.sector === selectedKey) ?? null
        : null,
    [leaderGroups, selectedKey],
  );

  if (screener.error) {
    return (
      <Card
        title="Sector rotation"
        subtitle="Where NEPSE sector capital is rotating"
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
    return <Spinner label="Ranking sector rotation" />;
  }

  const strongest = summary.strongest;
  const weakest = summary.weakest;
  const topImprover = summary.fastestImprover;
  const migration = ranked.filter((result) => result.migration !== null);

  const narrative =
    strongest && weakest
      ? `${strongest.name ?? strongest.symbol} has the highest RS-Ratio at ${strongest.x.toFixed(2)}. ${
          topImprover
            ? `${topImprover.name ?? topImprover.symbol} is the strongest improver at ${topImprover.y.toFixed(2)} momentum. `
            : ""
        }${weakest.name ?? weakest.symbol} is the weakest at ${weakest.x.toFixed(2)}. Breadth is ${summary.breadth.toFixed(0)}% (Leading + Improving).`
      : "Not enough sector history to describe a rotation yet.";

  return (
    <div className="stack sector-rot-page">
      <Card
        title="Sector rotation"
        subtitle={`Weekly · as of ${latestSession || "—"} · ${windowWeeks}-week window · equal-weight sector indices vs NEPSE proxy`}
        action={<Badge tone="neutral">RRG ranked</Badge>}
      >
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
          <label>
            <span>Sector</span>
            <select
              value={activeSector ?? "all"}
              onChange={(event) =>
                setSelectedSector(
                  event.target.value === "all" ? null : event.target.value,
                )
              }
            >
              <option value="all">All sectors</option>
              {sectorOptions.map((sector) => (
                <option key={sector.symbol} value={sector.symbol}>
                  {sector.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <MiniStats
          items={[
            {
              label: "Leading sectors",
              value: summary.counts.Leading,
              tone: "up",
              hint: "RS-Ratio and momentum > 100",
            },
            {
              label: "Improving",
              value: summary.counts.Improving,
              tone: "flat",
              hint: "Below average, turning up",
            },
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
          ]}
        />

        {windowWeeks >= 26 && (
          <Notice tone="warn">
            A 26-week normalisation uses almost all of the 52-week synthetic
            history, so the usable tail is shorter than the selected window.
          </Notice>
        )}

        <Notice tone="info">
          <strong>{summary.regime}.</strong> {narrative}
        </Notice>

        <div className="sector-rot-grid">
          <div>
            <h3 className="rrg-detail-label">Rotation map</h3>
            {results.length === 0 ? (
              <EmptyState title="No sector aggregates yet">
                The pack needs at least two active equities per sector with a
                year of returns.
              </EmptyState>
            ) : (
              <RrgScatter
                results={results}
                selectedSymbol={activeSector}
                onSelect={(symbol) =>
                  setSelectedSector((current) =>
                    current === symbol ? null : symbol,
                  )
                }
                showHeading
                showLabels
                labelLimit={20}
              />
            )}
          </div>
          <div>
            <h3 className="rrg-detail-label">RS-Ratio vs 100</h3>
            <SectorBars ranked={ranked} />
            <p className="rrg-footnote">
              Bars to the right of centre are stronger than their own recent
              average; bars to the left are weaker. Colour is the current RRG
              quadrant, not a recommendation.
            </p>
          </div>
        </div>
      </Card>

      {selected && (
        <Card
          title={`${selectedKey} · sector focus`}
          subtitle={`${selected.symbol} · ${selectedMeta?.members ?? 0} active member${
            (selectedMeta?.members ?? 0) === 1 ? "" : "s"
          } · weekly trail`}
          action={
            <button
              type="button"
              className="button"
              onClick={() => setSelectedSector(null)}
            >
              Clear selection
            </button>
          }
        >
          <div className="rrg-detail-grid">
            <div>
              <span className="rrg-detail-label">Quadrant</span>
              <Badge tone={quadrantTone(selected.quadrant)}>
                {selected.quadrant}
              </Badge>
            </div>
            <div>
              <span className="rrg-detail-label">RS-Ratio</span>
              <strong>{formatNumber(selected.x, 2)}</strong>
            </div>
            <div>
              <span className="rrg-detail-label">RS-Momentum</span>
              <strong>{formatNumber(selected.y, 2)}</strong>
            </div>
            <div>
              <span className="rrg-detail-label">1W relative</span>
              <strong className={`tone-${deltaTone(selected.rsChangePercent)}`}>
                {formatPercent(selected.rsChangePercent)}
              </strong>
            </div>
            <div>
              <span className="rrg-detail-label">Rank</span>
              <strong>
                #{selected.rank}
                {selected.rankChange !== null && selected.rankChange !== 0
                  ? ` (${signed(selected.rankChange, 0)})`
                  : ""}
              </strong>
            </div>
            <div>
              <span className="rrg-detail-label">Heading</span>
              <strong>
                {angleArrow(selected.angle)}{" "}
                {selected.angle === null ? "—" : `${selected.angle.toFixed(0)}°`}
              </strong>
            </div>
          </div>

          {selectedGroup && selectedGroup.members.length > 0 && (
            <div className="rrg-detail-trail">
              <span className="rrg-detail-label">Top members by 1W return</span>
              <div className="rrg-trail-list">
                {selectedGroup.members.map((member) => (
                  <span key={member.symbol} className="rrg-trail-chip">
                    {member.symbol}{" "}
                    <span className={`tone-${deltaTone(member.return1W)}`}>
                      {formatPercent(member.return1W)}
                    </span>
                  </span>
                ))}
              </div>
            </div>
          )}

          <div className="rrg-detail-trail">
            <span className="rrg-detail-label">Last samples</span>
            <div className="rrg-trail-list">
              {selected.trail.slice(-6).map((point) => (
                <span
                  key={`${selected.symbol}-${point.date}`}
                  className="rrg-trail-chip"
                >
                  {point.date.slice(5)} · {point.x.toFixed(2)} /{" "}
                  {point.y.toFixed(2)}
                </span>
              ))}
              {selected.trail.length === 0 && (
                <span className="muted">No tail</span>
              )}
            </div>
          </div>

          {selected.migration && (
            <Notice tone="info">
              Moved {selected.migration.from} → {selected.migration.to} over the
              last sample. Clockwise rotation runs Improving → Leading →
              Weakening → Lagging.
            </Notice>
          )}
        </Card>
      )}

      <Card
        title="Rotation table"
        subtitle="Sectors ranked by RS-Ratio. Move is the quadrant change over the last sample."
        action={
          <Badge tone="neutral">
            {ranked.length} sector{ranked.length === 1 ? "" : "s"}
          </Badge>
        }
      >
        {ranked.length === 0 ? (
          <EmptyState title="No ranked sectors" />
        ) : (
          <div className="table-scroll">
            <table className="table sector-rot-table">
              <thead>
                <tr>
                  <th className="right">#</th>
                  <th>Sector</th>
                  <th>Quadrant</th>
                  <th className="right">RS-Ratio</th>
                  <th className="right">RS-Mom</th>
                  <th className="right">1W Δ</th>
                  <th className="right">Rank Δ</th>
                  <th>Move</th>
                  <th>Trend</th>
                  <th className="right">Members</th>
                  <th>Leader</th>
                </tr>
              </thead>
              <tbody>
                {ranked.map((result) => {
                  const key = result.name ?? result.symbol;
                  const meta = sectorMeta.get(key);
                  return (
                    <ClickableRow
                      key={result.symbol}
                      onClick={() =>
                        setSelectedSector((current) =>
                          current === result.symbol ? null : result.symbol,
                        )
                      }
                      className={
                        result.symbol === activeSector
                          ? "rrg-row-selected"
                          : ""
                      }
                    >
                      <td className="right muted">{result.rank}</td>
                      <td>
                        <strong>{key}</strong>
                        <span className="rrg-row-name">{result.symbol}</span>
                      </td>
                      <td>
                        <Badge tone={quadrantTone(result.quadrant)}>
                          {result.quadrant}
                        </Badge>
                      </td>
                      <td className="right">{formatNumber(result.x, 2)}</td>
                      <td className="right">{formatNumber(result.y, 2)}</td>
                      <td
                        className={`right tone-${deltaTone(result.rsChangePercent)}`}
                      >
                        {formatPercent(result.rsChangePercent)}
                      </td>
                      <td className="right">
                        {result.rankChange === null
                          ? "—"
                          : signed(result.rankChange, 0)}
                      </td>
                      <td className="rrg-move">{movementLabel(result)}</td>
                      <td className="rrg-trend">
                        <span
                          title={
                            result.angle === null
                              ? "No prior sample"
                              : `${result.angle.toFixed(0)}°`
                          }
                        >
                          {angleArrow(result.angle)}
                        </span>
                      </td>
                      <td className="right">{meta?.members ?? "—"}</td>
                      <td>
                        {meta?.leader ? (
                          <span>
                            <strong>{meta.leader.symbol}</strong>{" "}
                            <span
                              className={`tone-${deltaTone(meta.leader.return1W)}`}
                            >
                              {formatPercent(meta.leader.return1W)}
                            </span>
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                    </ClickableRow>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="sector-rot-grid">
        <Card
          title="Quadrant migration"
          subtitle="Sectors that changed quadrant in the latest weekly sample"
        >
          {migration.length === 0 ? (
            <EmptyState title="No quadrant changes this week">
              Every sector stayed in its previous quadrant. The table still
              shows the current rotation and rank.
            </EmptyState>
          ) : (
            <div className="stack">
              {migration.map((result) => (
                <div
                  key={result.symbol}
                  className="sector-rot-summary-line"
                  style={{ justifyContent: "space-between" }}
                >
                  <strong>{result.name ?? result.symbol}</strong>
                  <span>
                    <Badge tone={quadrantTone(result.migration!.from)}>
                      {result.migration!.from}
                    </Badge>{" "}
                    →{" "}
                    <Badge tone={quadrantTone(result.migration!.to)}>
                      {result.migration!.to}
                    </Badge>
                  </span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card
          title="Rotation leaders"
          subtitle="Top three member stocks by 1-week return in each ranked sector"
        >
          <div className="sector-rot-leaders">
            {leaderGroups.slice(0, 6).map((group) => {
              const result = ranked.find(
                (item) => (item.name ?? item.symbol) === group.sector,
              );
              return (
                <div key={group.sector} className="sector-rot-leader-card">
                  <header>
                    <h3>{group.sector}</h3>
                    {result && (
                      <Badge tone={quadrantTone(result.quadrant)}>
                        {result.quadrant}
                      </Badge>
                    )}
                  </header>
                  {group.members.length === 0 ? (
                    <span className="muted">No members</span>
                  ) : (
                    <ul>
                      {group.members.map((member) => (
                        <li key={member.symbol}>
                          <span>
                            <strong>{member.symbol}</strong>
                          </span>
                          <span
                            className={`tone-${deltaTone(member.return1W)}`}
                          >
                            {formatPercent(member.return1W)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card
        title="How this rotation is built"
        subtitle="Method and the free-pack caveat"
      >
        <div className="rrg-guide">
          <div>
            <Badge tone="good">Leading</Badge>
            <p>
              Sector RS-Ratio and momentum are both above 100. Capital is
              already here and still improving.
            </p>
          </div>
          <div>
            <Badge tone="info">Improving</Badge>
            <p>
              RS-Ratio is below 100 but momentum is above 100. These are the
              early rotation candidates.
            </p>
          </div>
          <div>
            <Badge tone="warn">Weakening</Badge>
            <p>
              RS-Ratio is still above 100 but momentum has rolled over. Watch
              for a move into Lagging.
            </p>
          </div>
          <div>
            <Badge tone="bad">Lagging</Badge>
            <p>
              Both measures are below 100. Avoid chasing until the tail turns
              up into Improving.
            </p>
          </div>
        </div>
        <p className="rrg-footnote">
          Each sector index is the equal-weight average of its active member
          stocks. The benchmark is an equal-weight NEPSE proxy built from the
          same universe, because the free pack exposes only the latest NEPSE
          level. RS-Ratio and RS-Momentum use the standard JdK normalisation to
          100 over the selected window. Member paths are reconstructed from the
          screener’s 1W / 2W / 1M / 3M / 1Y returns; this is a derived rotation
          view, not a stored candle history.
        </p>
      </Card>
    </div>
  );
}
