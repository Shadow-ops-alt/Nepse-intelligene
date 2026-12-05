import { describe, expect, it } from "vitest";
import {
  aggregateSectors,
  buildSyntheticWeeklySeries,
  computeRrg,
  computeRrgVsOwnSector,
  marketBenchmark,
  quadrantOf,
  rankRrg,
  sectorCode,
  sectorLeaderGroups,
  summarizeRotation,
  type RrgInstrument,
  type RrgResult,
  type RrgSeriesPoint,
} from "./rrg";

const WEEK_MS = 7 * 86_400_000;
const START = Date.UTC(2025, 0, 1);

function series(closes: number[]): RrgSeriesPoint[] {
  return closes.map((close, index) => ({
    date: new Date(START + index * WEEK_MS).toISOString().slice(0, 10),
    close,
  }));
}

function instrument(
  symbol: string,
  closes: number[],
  sector = "Commercial Bank",
): RrgInstrument {
  return { symbol, sector, series: series(closes) };
}

/** A benchmark that stays at 100, so the instrument's RS is its own close. */
const flatBenchmark = series(new Array(53).fill(100));

function linear(start: number, end: number, count = 53): number[] {
  return Array.from({ length: count }, (_, index) =>
    start + ((end - start) * index) / (count - 1),
  );
}

/** A convex path: flat early, fast late, so the percentage growth accelerates. */
function accelerating(start: number, end: number, count = 53): number[] {
  return Array.from({ length: count }, (_, index) =>
    start + (end - start) * Math.pow(index / (count - 1), 2),
  );
}

describe("RRG quadrants", () => {
  it("classifies the four quadrants at the 100 boundaries", () => {
    expect(quadrantOf(101, 101)).toBe("Leading");
    expect(quadrantOf(99, 101)).toBe("Improving");
    expect(quadrantOf(99, 99)).toBe("Lagging");
    expect(quadrantOf(101, 99)).toBe("Weakening");
    expect(quadrantOf(100, 100)).toBe("Leading");
  });

  it("puts a steadily rising relative-strength series in Leading", () => {
    const result = computeRrg(
      [instrument("RISE", accelerating(80, 120))],
      flatBenchmark,
      { window: 14, trailLength: 8 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.quadrant).toBe("Leading");
    expect(result?.x).toBeGreaterThan(100);
    expect(result?.y).toBeGreaterThan(100);
    expect(result?.rsChangePercent).toBeGreaterThan(0);
  });

  it("puts a steadily falling relative-strength series in Lagging", () => {
    const result = computeRrg(
      [instrument("FALL", linear(120, 80))],
      flatBenchmark,
      { window: 14, trailLength: 8 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.quadrant).toBe("Lagging");
    expect(result?.x).toBeLessThan(100);
    expect(result?.y).toBeLessThan(100);
    expect(result?.rsChangePercent).toBeLessThan(0);
  });

  it("puts a long decline with a small bounce in Improving", () => {
    const closes = [
      ...new Array(30).fill(100),
      ...linear(100, 70, 20),
      ...linear(70, 74, 3),
    ];
    const result = computeRrg(
      [instrument("TURN", closes)],
      flatBenchmark,
      { window: 14, trailLength: 8 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.quadrant).toBe("Improving");
    expect(result?.x).toBeLessThan(100);
    expect(result?.y).toBeGreaterThan(100);
  });

  it("puts a long rise with a small pullback in Weakening", () => {
    const closes = [
      ...new Array(30).fill(70),
      ...linear(70, 110, 20),
      ...linear(110, 108, 3),
    ];
    const result = computeRrg(
      [instrument("FADE", closes)],
      flatBenchmark,
      { window: 14, trailLength: 8 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.quadrant).toBe("Weakening");
    expect(result?.x).toBeGreaterThan(100);
    expect(result?.y).toBeLessThan(100);
  });
});

describe("RRG tails and headings", () => {
  it("returns the requested tail length with the current point last", () => {
    const result = computeRrg(
      [instrument("TAIL", linear(90, 115))],
      flatBenchmark,
      { window: 14, trailLength: 5, projectionSessions: 3 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.trail).toHaveLength(5);
    expect(result?.trail.at(-1)?.date).toBe(result?.date);
    expect(result?.trail.at(-1)?.x).toBeCloseTo(result?.x ?? 0, 10);
    expect(result?.trail.at(-1)?.quadrant).toBe(result?.quadrant);
  });

  it("can suppress the tail without losing the current point", () => {
    const result = computeRrg(
      [instrument("NOTAIL", linear(90, 115))],
      flatBenchmark,
      { window: 14, trailLength: 0 },
    )[0];

    expect(result).toBeDefined();
    expect(result?.trail).toHaveLength(0);
    expect(result?.x).toBeGreaterThan(100);
  });

  it("projects the last tail segment forward", () => {
    const result = computeRrg(
      [instrument("HEAD", linear(90, 115))],
      flatBenchmark,
      { window: 14, trailLength: 8, projectionSessions: 2 },
    )[0];

    expect(result?.projection).not.toBeNull();
    const previous = result?.previous;
    const projection = result?.projection;
    expect(previous).not.toBeNull();
    expect(projection?.x).toBeCloseTo(
      (result?.x ?? 0) + ((result?.x ?? 0) - (previous?.x ?? 0)) * 2,
      8,
    );
    expect(projection?.y).toBeCloseTo(
      (result?.y ?? 0) + ((result?.y ?? 0) - (previous?.y ?? 0)) * 2,
      8,
    );
  });

  it("skips instruments with less than two normalisation windows", () => {
    const result = computeRrg(
      [instrument("SHORT", linear(90, 110, 20))],
      flatBenchmark.slice(-20),
      { window: 14 },
    );
    expect(result).toHaveLength(0);
  });
});

describe("synthetic weekly reconstruction", () => {
  it("hits every period-return anchor exactly", () => {
    const points = buildSyntheticWeeklySeries(
      {
        symbol: "ANCHOR",
        return1W: 2,
        return2W: 5,
        return1M: 10,
        return3M: 20,
        return1Y: 50,
      },
      "2026-12-04",
    );

    expect(points.length).toBe(53);
    const closeAt = (weeksAgo: number) => points[52 - weeksAgo]?.close;
    expect(closeAt(0)).toBeCloseTo(100, 6);
    expect(closeAt(1)).toBeCloseTo(100 / 1.02, 6);
    expect(closeAt(2)).toBeCloseTo(100 / 1.05, 6);
    expect(closeAt(4)).toBeCloseTo(100 / 1.1, 6);
    expect(closeAt(13)).toBeCloseTo(100 / 1.2, 6);
    expect(closeAt(52)).toBeCloseTo(100 / 1.5, 6);
    expect(points[0]?.date).toBe("2025-12-05");
    expect(points.at(-1)?.date).toBe("2026-12-04");
  });

  it("returns an empty series when no returns are present", () => {
    expect(buildSyntheticWeeklySeries({ symbol: "EMPTY" })).toEqual([]);
  });
});

describe("benchmark and sector aggregation", () => {
  it("uses the cross-sectional median as the market proxy", () => {
    const benchmark = marketBenchmark([
      instrument("A", new Array(3).fill(100)),
      instrument("B", new Array(3).fill(200)),
      instrument("C", new Array(3).fill(300)),
    ]);
    expect(benchmark).toHaveLength(3);
    expect(benchmark.every((point) => point.close === 200)).toBe(true);
  });

  it("equal-weights members into one sector series", () => {
    const aggregates = aggregateSectors([
      instrument("AAA", new Array(30).fill(100), "Commercial Bank"),
      instrument("BBB", new Array(30).fill(200), "Commercial Bank"),
      instrument("CCC", new Array(30).fill(50), "Hydropower"),
      instrument("DDD", new Array(30).fill(70), "Hydropower"),
    ]);

    expect(aggregates).toHaveLength(2);
    const banking = aggregates.find((item) => item.symbol === "BANKING");
    expect(banking?.members).toBe(2);
    expect(banking?.series.every((point) => point.close === 150)).toBe(true);
    const hydro = aggregates.find((item) => item.symbol === "HYDRO");
    expect(hydro?.series.every((point) => point.close === 60)).toBe(true);
  });

  it("maps NEPSE sector names to compact chart labels", () => {
    expect(sectorCode("Commercial Bank")).toBe("BANKING");
    expect(sectorCode("Development Bank")).toBe("DEVBANK");
    expect(sectorCode("Non-Life Insurance")).toBe("NONLIFE");
    expect(sectorCode("Manufacturing and Processing")).toBe("MANUFACT");
    expect(sectorCode("Hotel & Tourism")).toBe("HOTEL");
    expect(sectorCode("Unclassified")).toBe("OTHERS");
  });

  it("benchmarks each stock against its own sector aggregate", () => {
    const banking = [
      instrument("AAA", accelerating(90, 120), "Commercial Bank"),
      instrument("BBB", linear(100, 100), "Commercial Bank"),
    ];
    const hydro = [
      instrument("CCC", linear(100, 80), "Hydropower"),
      instrument("DDD", linear(100, 100), "Hydropower"),
    ];
    const results = computeRrgVsOwnSector([...banking, ...hydro], {
      window: 14,
      trailLength: 4,
    });

    expect(results).toHaveLength(4);
    const aaa = results.find((result) => result.symbol === "AAA");
    expect(aaa?.sector).toBe("Commercial Bank");
    expect(aaa?.quadrant).toBe("Leading");

    const sectorBenchmark = marketBenchmark(banking);
    const direct = computeRrg([banking[0]!], sectorBenchmark, {
      window: 14,
      trailLength: 4,
    })[0];
    expect(aaa?.x).toBeCloseTo(direct?.x ?? 0, 8);
    expect(aaa?.y).toBeCloseTo(direct?.y ?? 0, 8);
  });
});

describe("rotation ranking and summary", () => {
  const make = (
    symbol: string,
    x: number,
    y: number,
    previous?: { x: number; y: number; quadrant: RrgResult["quadrant"] },
  ): RrgResult => {
    const quadrant = quadrantOf(x, y);
    return {
      symbol,
      date: "2026-12-04",
      x,
      y,
      quadrant,
      rs: 100,
      rsChangePercent: 1,
      trail: previous
        ? [
            {
              date: "2026-11-27",
              x: previous.x,
              y: previous.y,
              quadrant: previous.quadrant,
            },
            { date: "2026-12-04", x, y, quadrant },
          ]
        : [],
      previous: previous
        ? {
            date: "2026-11-27",
            x: previous.x,
            y: previous.y,
            quadrant: previous.quadrant,
          }
        : null,
      projection: null,
      observations: 30,
    };
  };

  it("ranks by RS-Ratio and reports migration", () => {
    const ranked = rankRrg([
      make("AAA", 103, 101, { x: 99, y: 100, quadrant: "Improving" }),
      make("BBB", 101, 99, { x: 102, y: 99, quadrant: "Weakening" }),
      make("CCC", 99, 101, { x: 98, y: 99, quadrant: "Lagging" }),
    ]);

    expect(ranked.map((result) => result.symbol)).toEqual([
      "AAA",
      "BBB",
      "CCC",
    ]);
    expect(ranked[0]?.rank).toBe(1);
    expect(ranked[0]?.previousRank).toBe(2);
    expect(ranked[0]?.rankChange).toBe(1);
    expect(ranked[0]?.migration).toEqual({
      from: "Improving",
      to: "Leading",
    });
    expect(ranked[0]?.angle).toBeGreaterThan(0);
  });

  it("summarises counts, breadth and the prevailing regime", () => {
    const ranked = rankRrg([
      make("AAA", 103, 101),
      make("BBB", 102, 100.5),
      make("CCC", 99, 101),
      make("DDD", 99, 99),
      make("EEE", 101, 99),
    ]);
    const summary = summarizeRotation(ranked);

    expect(summary.total).toBe(5);
    expect(summary.counts).toEqual({
      Leading: 2,
      Weakening: 1,
      Lagging: 1,
      Improving: 1,
    });
    expect(summary.breadth).toBeCloseTo(60, 10);
    expect(summary.strongest?.symbol).toBe("AAA");
    expect(summary.fastestImprover?.symbol).toBe("CCC");
    expect(summary.regime).toContain("leadership");
  });

  it("sorts the top members of each requested sector by 1W return", () => {
    const groups = sectorLeaderGroups(
      [
        { symbol: "AAA", sector: "Commercial Bank", return1W: 1.2 },
        { symbol: "BBB", sector: "Commercial Bank", return1W: 3.4 },
        { symbol: "CCC", sector: "Commercial Bank", return1W: -0.5 },
        { symbol: "DDD", sector: "Hydropower", return1W: 2.2 },
      ],
      ["Commercial Bank", "Hydropower"],
      2,
    );

    expect(groups).toHaveLength(2);
    expect(groups[0]?.members.map((member) => member.symbol)).toEqual([
      "BBB",
      "AAA",
    ]);
    expect(groups[1]?.members.map((member) => member.symbol)).toEqual(["DDD"]);
  });
});
