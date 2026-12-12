import type { SignalDeskRow } from "./signalDesk";
import type { ScreenerRow } from "@stock/analytics";

/**
 * The Stocks Pro board: one card per liquid active equity, grouped into
 * positive/mixed/risk, with the detected setup or a transparent ATR
 * reference band. Sector statistics are computed from the same rows so the
 * board, the sector strip and the intelligence banner cannot disagree.
 *
 * Everything here is a description of stored prices and rules. It is not a
 * prediction, an AI probability or investment advice.
 */

export type StocksProGroup = "positive" | "mixed" | "risk";

export interface StocksProScenario {
  label: string;
  price: number;
  diffPercent: number | null;
  tone: "up" | "down" | "flat";
}

export interface StocksProSetup {
  system: string;
  label: string;
  side: "buy" | "sell";
  status: string;
  entry: number;
  stop: number;
  target1: number;
  target2: number;
  riskReward: number | null;
  riskPerShare: number;
  rewardPerShare: number;
  confidence: "High" | "Medium" | "Low" | "—";
  horizon: string;
  indicativeLow: number | null;
  indicativeHigh: number | null;
  reasons: string[];
}

export type StocksProPhase =
  | "ACCUMULATION"
  | "EARLY_MARKUP"
  | "LATE_MARKUP"
  | "DISTRIBUTION";

/**
 * A transparent, rule-based read of the stored session. Every value is
 * derived from the same screener/signal rows shown on the card, so the pills
 * cannot contradict the numbers beside them. None of it is a prediction.
 */
export interface StocksProAi {
  signal: "Positive" | "Neutral" | "Negative";
  accumulation: "Strong" | "Moderate" | "Weak";
  distribution: "High" | "Medium" | "Low" | "None";
  smartMoney: "High" | "Medium" | "Low" | "None";
  breakout: "High" | "Medium" | "Low";
  rsi: number | null;
  pump: boolean;
  dump: boolean;
  nearSupport: boolean;
  consolidating: boolean;
  phase: StocksProPhase | null;
}

export interface StocksProCard {
  symbol: string;
  name: string;
  sector: string;
  instrumentType: string;
  price: number | null;
  changePercent: number | null;
  high: number | null;
  low: number | null;
  previousClose: number | null;
  volume: number | null;
  volumeRatio: number | null;
  score: number;
  group: StocksProGroup;
  bias: SignalDeskRow["bias"];
  grade: SignalDeskRow["grade"];
  trend: ScreenerRow["trend"];
  rsi14: number | null;
  atrPercent: number | null;
  high52w: number | null;
  low52w: number | null;
  position52w: number | null;
  distanceFromHigh52w: number | null;
  setup: StocksProSetup | null;
  ai: StocksProAi;
  scenarios: StocksProScenario[];
  tags: string[];
}

export interface StocksProSector {
  name: string;
  count: number;
  avgChange: number | null;
  avgScore: number | null;
  avgVolumeRatio: number | null;
  /** 0–100 roll-up of average move and signal score, for the strength pill. */
  strength: number;
  leaders: Array<{
    symbol: string;
    score: number;
    changePercent: number | null;
  }>;
}

export interface StocksProIntelligence {
  leading: { sector: string; avgChange: number; count: number } | null;
  weakening: { sector: string; avgChange: number; count: number } | null;
}

export interface StocksProResult {
  generatedAt: string;
  latestSession: string | null;
  scanned: number;
  total: number;
  counts: Record<StocksProGroup | "all", number>;
  intelligence: StocksProIntelligence;
  sectors: StocksProSector[];
  cards: StocksProCard[];
}

interface CompanyInfo {
  name?: string | null;
  sector?: string | null;
  instrumentType?: string | null;
  status?: string | null;
}

const GROUP_LABEL: Record<StocksProGroup, string> = {
  positive: "Signal: Positive",
  mixed: "Signal: Mixed",
  risk: "Signal: Risk",
};

const HORIZON: Record<string, string> = {
  "chart-pattern": "3–10 days",
  "smc-order-block": "3–10 days",
  divergence: "3–10 days",
  "liquidity-sweep": "3–10 days",
  trend: "3–10 days",
};

const TYPE_LABEL: Record<string, string> = {
  "chart-pattern": "Chart pattern",
  "smc-order-block": "SMC order block",
  divergence: "Divergence",
  "liquidity-sweep": "Liquidity sweep",
  trend: "Trend",
};

function round(value: number | null | undefined, digits = 2): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function groupFor(row: SignalDeskRow): StocksProGroup {
  if (row.bias === "bullish") return "positive";
  if (row.bias === "bearish") return "risk";
  return "mixed";
}

function confidenceFor(grade: SignalDeskRow["grade"]): StocksProSetup["confidence"] {
  if (grade === "A") return "High";
  if (grade === "B") return "Medium";
  if (grade === "C") return "Low";
  return "—";
}

function tagsFor(
  row: SignalDeskRow,
  screen: ScreenerRow | undefined,
  group: StocksProGroup,
): string[] {
  const tags = [GROUP_LABEL[group]];
  const wyckoff = row.wyckoff.toLowerCase();
  if (wyckoff.includes("accumul")) tags.push("Accumulation");
  if (wyckoff.includes("distribut")) tags.push("Distribution");
  if (wyckoff.includes("markup")) tags.push("Markup");
  if (wyckoff.includes("markdown")) tags.push("Markdown");

  if (
    row.signals.some((signal) =>
      /(order block|sweep|bos|choch|liquidity|fair.value|imbalance)/i.test(
        signal,
      ),
    )
  ) {
    tags.push("Smart money");
  }
  if (screen?.volumeBreakout) tags.push("Breakout");
  if (screen?.rsi14 !== null && screen?.rsi14 !== undefined) {
    tags.push(`RSI ${screen.rsi14.toFixed(1)}`);
  }
  if (screen?.aboveSma20 === true) tags.push("Above SMA 20");
  else if (screen?.aboveSma20 === false) tags.push("Below SMA 20");
  if (wyckoff.includes("accumul")) tags.push("Base forming");
  return [...new Set(tags)].slice(0, 8);
}

function aiFor(
  row: SignalDeskRow,
  screen: ScreenerRow | undefined,
): StocksProAi {
  const volumeRatio = screen?.volumeRatio ?? null;
  const rsi = screen?.rsi14 ?? null;
  const change = row.changePercent ?? screen?.changePercent ?? null;
  const wyckoff = row.wyckoff.toLowerCase();
  const signals = row.signals.join(" ").toLowerCase();

  let smartScore = 0;
  if (/order block/.test(signals)) smartScore += 2;
  if (/liquidity|sweep/.test(signals)) smartScore += 2;
  if (/\bbos\b|choch|market structure/.test(signals)) smartScore += 1;
  if (/fair value|imbalance|fvg/.test(signals)) smartScore += 1;
  if (volumeRatio !== null && volumeRatio >= 2) smartScore += 2;
  else if (volumeRatio !== null && volumeRatio >= 1.5) smartScore += 1;
  if (/accumul|markup/.test(wyckoff)) smartScore += 1;
  if (row.grade === "A") smartScore += 1;
  const smartMoney =
    smartScore >= 5
      ? "High"
      : smartScore >= 3
        ? "Medium"
        : smartScore >= 1
          ? "Low"
          : "None";

  let accumulation = 0;
  if (/accumul/.test(wyckoff)) accumulation += 2;
  if (screen?.aboveSma20 === true) accumulation += 1;
  if ((screen?.upDays3 ?? 0) >= 2) accumulation += 1;
  if (volumeRatio !== null && volumeRatio >= 1.3) accumulation += 1;
  if (rsi !== null && rsi >= 45 && rsi <= 65) accumulation += 1;
  if (screen?.macdState === "bullish") accumulation += 1;
  const accumulationLabel =
    accumulation >= 5 ? "Strong" : accumulation >= 3 ? "Moderate" : "Weak";

  let distribution = 0;
  if (/distribut|markdown/.test(wyckoff)) distribution += 3;
  if (screen?.aboveSma20 === false) distribution += 1;
  if ((screen?.upDays3 ?? 3) <= 1) distribution += 1;
  if (volumeRatio !== null && volumeRatio >= 1.3 && (change ?? 0) < 0) {
    distribution += 1;
  }
  if (rsi !== null && rsi > 70) distribution += 1;
  if (screen?.macdState === "bearish") distribution += 1;
  const distributionLabel =
    distribution >= 5
      ? "High"
      : distribution >= 3
        ? "Medium"
        : distribution >= 1
          ? "Low"
          : "None";

  const distanceHigh = screen?.distanceFromHigh52w ?? null;
  const position = screen?.position52w ?? null;
  const rawBreakout =
    screen?.volumeBreakout === true ||
    (distanceHigh !== null &&
      distanceHigh <= 3 &&
      (volumeRatio ?? 0) >= 1.2)
      ? "High"
      : (screen?.aboveSma20 === true && (position ?? 0) >= 70) ||
          (screen?.aboveSma20 === true && (rsi ?? 0) >= 55)
        ? "Medium"
        : "Low";
  // A 20-session volume breakout inside a longer downtrend is an early
  // reversal clue, not a confirmed breakout; keep it at Medium.
  const breakout =
    rawBreakout === "High" && screen?.aboveSma20 !== true
      ? "Medium"
      : rawBreakout;

  const pump =
    (change ?? 0) >= 9.5 || ((volumeRatio ?? 0) >= 5 && (change ?? 0) >= 5);
  const dump =
    (change ?? 0) <= -9.5 || ((volumeRatio ?? 0) >= 5 && (change ?? 0) <= -5);
  const nearSupport =
    position !== null && position <= 20 && (rsi ?? 100) <= 45;
  const consolidating =
    screen?.atrPercent != null &&
    screen.atrPercent <= 2.5 &&
    (screen.avgAbsMove20 ?? 99) <= 2.5 &&
    screen.volumeBreakout !== true;

  let phase: StocksProAi["phase"] = null;
  if (/accumul/.test(wyckoff)) phase = "ACCUMULATION";
  else if (/distribut/.test(wyckoff)) phase = "DISTRIBUTION";
  else if (distributionLabel === "High") phase = "DISTRIBUTION";
  else if (breakout === "High" && screen?.aboveSma20 === true) {
    phase = "EARLY_MARKUP";
  } else if (accumulationLabel === "Strong") {
    phase = "ACCUMULATION";
  } else if ((position ?? 0) >= 85 && (rsi ?? 0) >= 65) {
    phase = "LATE_MARKUP";
  } else if (
    screen?.volumeBreakout === true ||
    (screen?.aboveSma20 === true &&
      (position ?? 100) < 80 &&
      (volumeRatio ?? 0) >= 1.5)
  ) {
    phase = "EARLY_MARKUP";
  }

  return {
    signal:
      row.bias === "bullish"
        ? "Positive"
        : row.bias === "bearish"
          ? "Negative"
          : "Neutral",
    accumulation: accumulationLabel,
    distribution: distributionLabel,
    smartMoney,
    breakout,
    rsi,
    pump,
    dump,
    nearSupport,
    consolidating,
    phase,
  };
}

function setupFor(row: SignalDeskRow): StocksProSetup | null {
  const setup = row.setup;
  if (!setup || setup.entry === null || setup.stop === null || setup.target === null) {
    return null;
  }
  const side: "buy" | "sell" = row.bias === "bearish" ? "sell" : "buy";
  const direction = side === "buy" ? 1 : -1;
  const entry = setup.entry;
  const stop = setup.stop;
  const target1 = setup.target;
  const target2 = entry + direction * 2 * Math.abs(target1 - entry);
  const riskPerShare = Math.abs(entry - stop);
  const rewardPerShare = Math.abs(target1 - entry);
  const percent = (value: number) => (Math.abs(value - entry) / entry) * 100;
  const low = round(Math.min(percent(target1), percent(target2)), 2);
  const high = round(Math.max(percent(target1), percent(target2)), 2);
  return {
    system: TYPE_LABEL[setup.kind] ?? setup.kind.replaceAll("-", " "),
    label: setup.label,
    side,
    status: setup.status,
    entry: round(entry) ?? entry,
    stop: round(stop) ?? stop,
    target1: round(target1) ?? target1,
    target2: round(target2) ?? target2,
    riskReward: setup.riskReward,
    riskPerShare: round(riskPerShare) ?? riskPerShare,
    rewardPerShare: round(rewardPerShare) ?? rewardPerShare,
    confidence: confidenceFor(row.grade),
    horizon: HORIZON[setup.kind] ?? "3–10 days",
    indicativeLow: low,
    indicativeHigh: high,
    reasons: setup.reasons.slice(0, 3),
  };
}

function scenariosFor(
  row: SignalDeskRow,
  screen: ScreenerRow | undefined,
  setup: StocksProSetup | null,
): StocksProScenario[] {
  const price = row.price ?? screen?.lastClose ?? null;
  const diff = (level: number) =>
    price !== null && price !== 0
      ? round(((level - price) / price) * 100, 2)
      : null;
  if (setup) {
    if (setup.side === "buy") {
      return [
        { label: "Entry", price: setup.entry, diffPercent: diff(setup.entry), tone: "flat" },
        { label: "Upside 2", price: setup.target2, diffPercent: diff(setup.target2), tone: "up" },
        { label: "Upside 1", price: setup.target1, diffPercent: diff(setup.target1), tone: "up" },
        { label: "Downside", price: setup.stop, diffPercent: diff(setup.stop), tone: "down" },
      ];
    }
    return [
      { label: "Entry", price: setup.entry, diffPercent: diff(setup.entry), tone: "flat" },
      { label: "Lower 2", price: setup.target2, diffPercent: diff(setup.target2), tone: "down" },
      { label: "Lower 1", price: setup.target1, diffPercent: diff(setup.target1), tone: "down" },
      { label: "Upper (stop)", price: setup.stop, diffPercent: diff(setup.stop), tone: "up" },
    ];
  }
  if (price === null || !screen?.atrPercent) return [];
  const atr = (price * screen.atrPercent) / 100;
  const levels = [
    { label: "Upper reference", price: price + atr, tone: "up" as const },
    { label: "Lower reference 1", price: price - atr, tone: "down" as const },
    { label: "Lower reference 2", price: price - 2 * atr, tone: "down" as const },
  ];
  return levels.map((level) => ({
    ...level,
    price: round(level.price) ?? level.price,
    diffPercent: diff(level.price),
  }));
}

export function buildStocksPro(
  deskRows: readonly SignalDeskRow[],
  screenerBySymbol: ReadonlyMap<string, ScreenerRow>,
  companies: ReadonlyMap<string, CompanyInfo>,
  latestSession: string | null,
  scanned: number,
): StocksProResult {
  const cards: StocksProCard[] = [];
  for (const row of deskRows) {
    const company = companies.get(row.symbol);
    if (
      !company ||
      company.instrumentType !== "Equity" ||
      company.status !== "active"
    ) {
      continue;
    }
    const screen = screenerBySymbol.get(row.symbol);
    const group = groupFor(row);
    const setup = setupFor(row);
    const price = row.price ?? screen?.lastClose ?? null;
    if (price === null) continue;
    cards.push({
      symbol: row.symbol,
      name: company.name ?? row.symbol,
      sector: company.sector ?? "Other",
      instrumentType: company.instrumentType,
      price,
      changePercent: row.changePercent ?? screen?.changePercent ?? null,
      high: screen?.lastHigh ?? null,
      low: screen?.lastLow ?? null,
      previousClose: screen?.previousClose ?? null,
      volume: screen?.lastVolume ?? null,
      volumeRatio: screen?.volumeRatio ?? null,
      score: row.score,
      group,
      bias: row.bias,
      grade: row.grade,
      trend: row.trend ?? screen?.trend ?? null,
      rsi14: screen?.rsi14 ?? null,
      atrPercent: screen?.atrPercent ?? null,
      high52w: screen?.high52w ?? null,
      low52w: screen?.low52w ?? null,
      position52w: screen?.position52w ?? null,
      distanceFromHigh52w: screen?.distanceFromHigh52w ?? null,
      setup,
      ai: aiFor(row, screen),
      scenarios: scenariosFor(row, screen, setup),
      tags: tagsFor(row, screen, group),
    });
  }
  const groupOrder: Record<StocksProGroup, number> = {
    positive: 0,
    mixed: 1,
    risk: 2,
  };
  cards.sort(
    (a, b) =>
      groupOrder[a.group] - groupOrder[b.group] ||
      b.score - a.score ||
      a.symbol.localeCompare(b.symbol),
  );

  const bySector = new Map<string, StocksProCard[]>();
  for (const card of cards) {
    const list = bySector.get(card.sector) ?? [];
    list.push(card);
    bySector.set(card.sector, list);
  }
  const sectors: StocksProSector[] = [...bySector.entries()]
    .map(([name, list]) => {
      const changes = list
        .map((card) => card.changePercent)
        .filter((value): value is number => value !== null);
      const scores = list.map((card) => card.score);
      const volumes = list
        .map((card) => card.volumeRatio)
        .filter((value): value is number => value !== null);
      const avgChange =
        changes.length > 0
          ? round(changes.reduce((sum, value) => sum + value, 0) / changes.length, 2)
          : null;
      const avgScore =
        scores.length > 0
          ? round(scores.reduce((sum, value) => sum + value, 0) / scores.length, 1)
          : null;
      return {
        name,
        count: list.length,
        avgChange,
        avgScore,
        avgVolumeRatio:
          volumes.length > 0
            ? round(volumes.reduce((sum, value) => sum + value, 0) / volumes.length, 2)
            : null,
        strength: Math.max(
          0,
          Math.min(
            100,
            Math.round(
              50 +
                (avgChange ?? 0) * 8 +
                ((avgScore ?? 50) - 50) * 0.4,
            ),
          ),
        ),
        leaders: [...list]
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((card) => ({
            symbol: card.symbol,
            score: card.score,
            changePercent: card.changePercent,
          })),
      };
    })
    .sort(
      (a, b) =>
        (b.avgChange ?? -Infinity) - (a.avgChange ?? -Infinity) ||
        a.name.localeCompare(b.name),
    );

  const ranked = sectors.filter(
    (sector): sector is StocksProSector & { avgChange: number } =>
      sector.avgChange !== null,
  );
  const strongest = ranked[0];
  const weakest = ranked.at(-1);
  const counts = {
    all: cards.length,
    positive: cards.filter((card) => card.group === "positive").length,
    mixed: cards.filter((card) => card.group === "mixed").length,
    risk: cards.filter((card) => card.group === "risk").length,
  };

  return {
    generatedAt: new Date().toISOString(),
    latestSession,
    scanned,
    total: cards.length,
    counts,
    intelligence: {
      leading: strongest
        ? {
            sector: strongest.name,
            avgChange: strongest.avgChange,
            count: strongest.count,
          }
        : null,
      weakening:
        weakest && weakest !== strongest
          ? {
              sector: weakest.name,
              avgChange: weakest.avgChange,
              count: weakest.count,
            }
          : null,
    },
    sectors,
    cards,
  };
}
