import type { BadgeTone } from "../../components/ui";
import { ACCUMULATION_HINT } from "../labels";
import type {
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
  IntelligenceStockSummary,
} from "../types";
import {
  coverageText,
  hasPlanLevels,
  isNotFoundError,
  normalizeSymbol,
  numText,
  planFromBoardRow,
  planFromDecision,
  planFromOverviewStock,
  priceText,
  ratioText,
  ratingTone,
  riskTone,
  statePriority,
  stateTone,
  verdictTone,
  type PlanView,
} from "./format";
import type {
  BoardRow,
  DecisionBoardResponse,
  DecisionDetailResponse,
  FundamentalCompany,
  FundamentalOverviewResponse,
  ResourceView,
  RiskLevel,
} from "./types";

export const ANSWER_CAVEAT =
  "Rule-based screen from stored data — not a prediction or advice.";
export const ASSISTANT_CAVEAT =
  "Rule-based derived data; not advice; no order is placed.";

export type QuestionId =
  | "strongest"
  | "near-support"
  | "breakout"
  | "accumulation"
  | "fundamentals"
  | "high-risk"
  | "swing"
  | "entry-plan";

export interface QuestionDef {
  id: QuestionId;
  label: string;
  hint: string;
}

/** Client question chips, in display order. */
export const ASSISTANT_QUESTIONS: readonly QuestionDef[] = [
  {
    id: "strongest",
    label: "Today's strongest stocks",
    hint: "Top buy-side rows from the Decision Board (Strong Buy Setup / Swing Suitable)",
  },
  {
    id: "near-support",
    label: "Near support",
    hint: "Derived proxy: price within ±3% of the rule-based entry zone",
  },
  {
    id: "breakout",
    label: "Breakout candidates",
    hint: "Board breakout lists and Breakout: High rows",
  },
  {
    id: "accumulation",
    label: "Accumulation",
    hint: "Strong accumulation evidence on the ranked top list",
  },
  {
    id: "fundamentals",
    label: "Best fundamentals",
    hint: "Best-fundamental ranking from stored ratios and statements",
  },
  {
    id: "high-risk",
    label: "High risk",
    hint: "Board HIGH_RISK rows and riskScore ≥ 70",
  },
  {
    id: "swing",
    label: "Swing 3–10 day candidates",
    hint: "Swing-suitable rows and the 3–10 day candidate list",
  },
  {
    id: "entry-plan",
    label: "Entry / SL / targets",
    hint: "Rule-based plan levels for the selected company or top buy-side rows",
  },
];

export type AnswerStatus = "ready" | "loading" | "unavailable";
export type AnswerRetryKey = "overview" | "board" | "fundamentals" | "decision" | null;

export interface AnswerStat {
  label: string;
  value: string;
}

export interface AnswerPlanLevels {
  entry: string;
  stop: string;
  targets: string[];
  riskReward: string;
  strategy: string | null;
  stateLabel: string | null;
}

export interface AnswerRow {
  symbol: string;
  name: string | null;
  sector: string | null;
  price: number | null;
  changePercent: number | null;
  score: number | null;
  badge: string | null;
  badgeTone: BadgeTone;
  riskLabel: string | null;
  riskTone: BadgeTone;
  detail: string | null;
  metric: string | null;
  plan: AnswerPlanLevels | null;
  reasons: string[];
}

export interface AnswerListBlock {
  title: string;
  description: string | null;
  note: string | null;
  symbols: string[];
  countText: string | null;
}

export interface AnswerSection {
  title: string;
  note: string | null;
  rows: AnswerRow[];
}

export interface AnswerPlanBlock {
  symbol: string;
  name: string | null;
  source: string;
  levels: AnswerPlanLevels;
}

export interface QuestionAnswer {
  question: QuestionId;
  title: string;
  status: AnswerStatus;
  caveat: string;
  method: string;
  source: string;
  retryKey: AnswerRetryKey;
  stats: AnswerStat[];
  notes: string[];
  lists: AnswerListBlock[];
  sections: AnswerSection[];
  plan: AnswerPlanBlock | null;
  considered: number | null;
  unavailableReason: string | null;
}

export interface AnswerContext {
  overview: ResourceView<IntelligenceOverviewResponse>;
  board: ResourceView<DecisionBoardResponse>;
  fundamentals: ResourceView<FundamentalOverviewResponse>;
  decision: ResourceView<DecisionDetailResponse>;
  selectedSymbol: string | null;
  selectedStock: IntelligenceStockDetail | null;
  selectedBoardRow: BoardRow | null;
  selectedOverviewStock: IntelligenceStockSummary | null;
}

function safeArray<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : [];
}

function baseAnswer(
  question: QuestionId,
  title: string,
  method: string,
  source: string,
): QuestionAnswer {
  return {
    question,
    title,
    status: "ready",
    caveat: ANSWER_CAVEAT,
    method,
    source,
    retryKey: null,
    stats: [],
    notes: [],
    lists: [],
    sections: [],
    plan: null,
    considered: null,
    unavailableReason: null,
  };
}

function loadingAnswer(base: QuestionAnswer, note?: string): QuestionAnswer {
  return {
    ...base,
    status: "loading",
    notes: note ? [...base.notes, note] : base.notes,
  };
}

function unavailableAnswer(
  base: QuestionAnswer,
  reason: string,
  retryKey: AnswerRetryKey,
): QuestionAnswer {
  return {
    ...base,
    status: "unavailable",
    unavailableReason: reason,
    retryKey,
  };
}

function endpointUnavailableReason(
  endpoint: string,
  error: string | null,
): string {
  if (isNotFoundError(error)) {
    return `${endpoint} returned 404 — the endpoint is not available in this build or has no stored snapshot. No values are invented.`;
  }
  if (error) {
    return `${endpoint} failed (${error}). Nothing is substituted for the missing response.`;
  }
  return `${endpoint} has not returned data.`;
}

function compareNullableDesc(
  a: number | null | undefined,
  b: number | null | undefined,
): number {
  const aNull = a === null || a === undefined || !Number.isFinite(a);
  const bNull = b === null || b === undefined || !Number.isFinite(b);
  if (aNull && bNull) return 0;
  if (aNull) return 1;
  if (bNull) return -1;
  return (b as number) - (a as number);
}

function riskLevelForScore(score: number | null | undefined): RiskLevel {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return "Unknown";
  }
  if (score >= 70) return "High";
  if (score >= 40) return "Medium";
  return "Low";
}

function planLevelsFromView(view: PlanView | null): AnswerPlanLevels | null {
  if (!view || !hasPlanLevels(view)) return null;
  return {
    entry: view.entry ?? "Unknown",
    stop: view.stop ?? "Unknown",
    targets: view.targets,
    riskReward: view.riskReward ?? "Unknown",
    strategy: view.strategy,
    stateLabel: view.stateLabel,
  };
}

interface RowOptions {
  metric?: string;
  includePlan?: boolean;
}

function boardRowAnswerRow(
  row: BoardRow,
  options: RowOptions = {},
): AnswerRow {
  const reasons = safeArray(row.reasons).slice(0, 3);
  const strategy = row.strategy?.trim() ? row.strategy.trim() : null;
  const firstReason = reasons[0];
  const detailBits: string[] = [];
  if (strategy) detailBits.push(`Strategy: ${strategy}`);
  if (firstReason) detailBits.push(firstReason);
  return {
    symbol: row.symbol,
    name: row.name?.trim() || null,
    sector: row.sector?.trim() || null,
    price: row.price,
    changePercent: row.changePercent,
    score: row.score,
    badge: row.stateLabel?.trim() || row.state,
    badgeTone: stateTone(row.state),
    riskLabel: row.riskLevel ?? "Unknown",
    riskTone: riskTone(row.riskLevel ?? "Unknown"),
    detail: detailBits.length > 0 ? detailBits.join(" · ") : null,
    metric: options.metric ?? `Score ${row.score}/100`,
    plan: options.includePlan
      ? planLevelsFromView(planFromBoardRow(row))
      : null,
    reasons,
  };
}

function overviewStockAnswerRow(
  stock: IntelligenceStockSummary,
  options: RowOptions = {},
): AnswerRow {
  const reasons = safeArray(stock.reasons).slice(0, 3);
  const level = riskLevelForScore(stock.riskScore);
  const strategy = stock.strategy?.trim() ? stock.strategy.trim() : null;
  const firstReason = reasons[0];
  const detailBits: string[] = [];
  if (strategy) detailBits.push(`Strategy: ${strategy}`);
  detailBits.push(stock.status);
  if (firstReason) detailBits.push(firstReason);
  return {
    symbol: stock.symbol,
    name: stock.name?.trim() || null,
    sector: stock.sector?.trim() || null,
    price: stock.price,
    changePercent: stock.changePercent,
    score: stock.score,
    badge: stock.verdict?.trim() || "Unknown",
    badgeTone: verdictTone(stock.verdict),
    riskLabel: level,
    riskTone: riskTone(level),
    detail: detailBits.join(" · "),
    metric: options.metric ?? `Score ${stock.score}/100`,
    plan: options.includePlan
      ? planLevelsFromView(planFromOverviewStock(stock))
      : null,
    reasons,
  };
}

/* ------------------------------------------------------------------ 1. strongest */

function buildStrongest(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "strongest",
    "Today's strongest stocks",
    "Top 10 buy-side rows ranked by the stored Trade Quality Score (0–100) from the Decision Board (GET /api/intelligence/board): STRONG_BUY_SETUP and SWING_SUITABLE states, highest score first, symbol as tie-break. Sell/distribution rows are excluded so a bearish setup cannot top a 'strongest stocks' list. The score is a rule-based composite of available EOD evidence; inputs that are not stored are excluded, not estimated.",
    "GET /api/intelligence/board · rows (buy-side states)",
  );
  base.retryKey = "board";
  const board = ctx.board;
  if (board.data) {
    const rows = safeArray(board.data.rows);
    const eligibleStates = new Set(["STRONG_BUY_SETUP", "SWING_SUITABLE"]);
    const eligible = rows.filter(
      (row) => row.side === "buy" && eligibleStates.has(row.state),
    );
    const strongest = eligible
      .slice()
      .sort(
        (a, b) =>
          (a.state === "STRONG_BUY_SETUP" ? 0 : 1) -
            (b.state === "STRONG_BUY_SETUP" ? 0 : 1) ||
          (b.score ?? 0) - (a.score ?? 0) ||
          a.symbol.localeCompare(b.symbol),
      )
      .slice(0, 10);
    const counts = board.data.stateCounts;
    const answerRows = strongest.map((row, index) => ({
      ...boardRowAnswerRow(row, {
        metric: `Score ${row.score}/100 · ${row.stateLabel}`,
      }),
      detail: `#${index + 1} · ${row.stateLabel} · ${row.strategy ?? "No setup detected"} · ${row.verdict}`,
    }));
    return {
      ...base,
      status: "ready",
      retryKey: null,
      stats: [
        {
          label: "Scanned",
          value:
            board.data.scope?.rows != null
              ? numText(board.data.scope.rows, 0)
              : "Unknown",
        },
        {
          label: "Strong buy setups",
          value: counts?.STRONG_BUY_SETUP != null ? numText(counts.STRONG_BUY_SETUP, 0) : "Unknown",
        },
        {
          label: "Swing suitable",
          value: counts?.SWING_SUITABLE != null ? numText(counts.SWING_SUITABLE, 0) : "Unknown",
        },
        { label: "Buy-side rows considered", value: numText(eligible.length, 0) },
      ],
      sections: [
        {
          title: "Top 10 buy-side stocks (Strong Buy Setup / Swing Suitable)",
          note: "Rule-based ranking from stored data; not a forecast. Sell/distribution rows are excluded.",
          rows: answerRows,
        },
      ],
      considered: eligible.length,
      notes: [
        `Latest stored session: ${board.data.latestSession ?? "Unknown"}.`,
        ...(eligible.length === 0
          ? ["No row currently qualifies as STRONG_BUY_SETUP or SWING_SUITABLE under the documented board rules; nothing is relabelled to fill the list."]
          : []),
        "State rules: STRONG_BUY_SETUP = BUY WATCH, buy side, score ≥ 65, risk not High; SWING_SUITABLE = BUY/ACCUMULATION WATCH, buy side, score ≥ 45, risk not High (not already strong). Not advice.",
      ],
    };
  }

  // The board endpoint is absent or failed; fall back to the overview's
  // buy-side rows only, never presenting a sell setup as a strong stock.
  const res = ctx.overview;
  if (!res.data) {
    if (board.loading || res.loading) return loadingAnswer(base);
    return unavailableAnswer(
      base,
      board.error
        ? endpointUnavailableReason("/api/intelligence/board", board.error)
        : endpointUnavailableReason("/api/intelligence", res.error),
      "board",
    );
  }
  const data = res.data;
  const stocks = safeArray(data.topStocks).filter(
    (stock) => stock.side === "buy",
  );
  const strongest = stocks
    .slice()
    .sort(
      (a, b) =>
        (b.score ?? 0) - (a.score ?? 0) || a.symbol.localeCompare(b.symbol),
    )
    .slice(0, 10);
  const counts = data.counts;
  const rows = strongest.map((stock, index) => ({
    ...overviewStockAnswerRow(stock, {
      metric: `Score ${stock.score}/100 · rank #${index + 1}`,
    }),
    detail: `#${index + 1} · ${stock.verdict} · ${stock.strategy ?? "No setup detected"} · ${stock.horizon}`,
  }));
  return {
    ...base,
    source: "GET /api/intelligence · topStocks (buy-side only fallback; board unavailable)",
    status: "ready",
    retryKey: null,
    stats: [
      { label: "Scanned", value: counts?.scanned != null ? numText(counts.scanned, 0) : "Unknown" },
      { label: "Buy-side top rows", value: numText(stocks.length, 0) },
      { label: "Ranked", value: numText(strongest.length, 0) },
    ],
    sections: [
      {
        title: "Top 10 buy-side stocks from the stored top list (board unavailable)",
        note: "Fallback: the full Decision Board was unavailable, so only buy-side rows from the 25-row top list are ranked.",
        rows,
      },
    ],
    considered: stocks.length,
    notes: [
      `Latest stored session: ${data.latestSession ?? "Unknown"}.`,
      "Sell/distribution rows are excluded. Open the Decision Board when available for full-universe states and counts.",
    ],
  };
}

/* ------------------------------------------------------------------ 2. near support */

const NEAR_SUPPORT_TOLERANCE_PCT = 3;

const NEAR_SUPPORT_METHOD =
  "Derived proxy — not a stored support indicator. Board rows expose no nearSupport field, so this rule treats the stored rule-based entry zone as the nearest support-like reference: a row qualifies when it is not sell-side, not HIGH_RISK/AVOID, has stored price, entry and stop, last price is above stop, and last price sits within ±3% of entry. Sorted by absolute distance to entry, then score desc, then symbol.";

interface NearSupportMatch {
  row: BoardRow;
  distance: number;
}

function nearSupportMatches(rows: BoardRow[]): {
  matches: NearSupportMatch[];
  buySide: number;
  evaluated: number;
} {
  let buySide = 0;
  const evaluated: NearSupportMatch[] = [];
  for (const row of rows) {
    if (row.side === "sell" || row.state === "HIGH_RISK" || row.state === "AVOID") {
      continue;
    }
    buySide += 1;
    const price = row.price;
    const entry = row.entry;
    const stop = row.stop;
    if (
      price === null ||
      entry === null ||
      stop === null ||
      !Number.isFinite(price) ||
      !Number.isFinite(entry) ||
      !Number.isFinite(stop) ||
      entry <= 0 ||
      !(price > stop)
    ) {
      continue;
    }
    const distance = ((price - entry) / entry) * 100;
    evaluated.push({ row, distance });
  }
  const matches = evaluated
    .filter(
      (item) =>
        item.distance >= -NEAR_SUPPORT_TOLERANCE_PCT &&
        item.distance <= NEAR_SUPPORT_TOLERANCE_PCT,
    )
    .sort(
      (a, b) =>
        Math.abs(a.distance) - Math.abs(b.distance) ||
        b.row.score - a.row.score ||
        a.row.symbol.localeCompare(b.row.symbol),
    );
  return { matches, buySide, evaluated: evaluated.length };
}

interface OverviewNearMatch {
  stock: IntelligenceStockSummary;
  distance: number;
}

function nearSupportOverviewMatches(stocks: IntelligenceStockSummary[]): {
  matches: OverviewNearMatch[];
  buySide: number;
  evaluated: number;
} {
  let buySide = 0;
  const evaluated: OverviewNearMatch[] = [];
  for (const stock of stocks) {
    if (
      stock.side === "sell" ||
      stock.verdict === "SELL WATCH" ||
      stock.verdict === "AVOID" ||
      stock.status === "Risk"
    ) {
      continue;
    }
    buySide += 1;
    const price = stock.price;
    const entry = stock.entry;
    const stop = stock.stop;
    if (
      price === null ||
      entry === null ||
      stop === null ||
      !Number.isFinite(price) ||
      !Number.isFinite(entry) ||
      !Number.isFinite(stop) ||
      entry <= 0 ||
      !(price > stop)
    ) {
      continue;
    }
    const distance = ((price - entry) / entry) * 100;
    evaluated.push({ stock, distance });
  }
  const matches = evaluated
    .filter(
      (item) =>
        item.distance >= -NEAR_SUPPORT_TOLERANCE_PCT &&
        item.distance <= NEAR_SUPPORT_TOLERANCE_PCT,
    )
    .sort(
      (a, b) =>
        Math.abs(a.distance) - Math.abs(b.distance) ||
        b.stock.score - a.stock.score ||
        a.stock.symbol.localeCompare(b.stock.symbol),
    );
  return { matches, buySide, evaluated: evaluated.length };
}

function signedPct(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function buildNearSupport(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "near-support",
    "Near support",
    NEAR_SUPPORT_METHOD,
    "GET /api/intelligence/board · rows (price, entry, stop)",
  );
  base.retryKey = "board";
  const board = ctx.board;

  if (board.data) {
    const rows = safeArray(board.data.rows);
    const { matches, buySide, evaluated } = nearSupportMatches(rows);
    const shown = matches.slice(0, 10);
    const answerRows = shown.map((item) => {
      const baseRow = boardRowAnswerRow(item.row, {
        metric: `Dist to entry ${signedPct(item.distance)} · Score ${item.row.score}/100`,
      });
      return {
        ...baseRow,
        detail: `${item.row.strategy ?? "No strategy"} · Entry ${priceText(item.row.entry)} · Stop ${priceText(item.row.stop)} · Price ${priceText(item.row.price)}`,
      };
    });
    return {
      ...base,
      status: "ready",
      retryKey: null,
      method: NEAR_SUPPORT_METHOD,
      stats: [
        { label: "Rows scanned", value: numText(board.data.scope?.rows ?? rows.length, 0) },
        { label: "Buy-side rows", value: numText(buySide, 0) },
        { label: "Evaluated with entry+stop", value: numText(evaluated, 0) },
        { label: "Within ±3% of entry", value: numText(matches.length, 0) },
        { label: "Shown", value: numText(shown.length, 0) },
      ],
      sections: [
        {
          title: "Near-support proxy — price within ±3% of the rule-based entry",
          note: "Sorted by distance to entry, then score. This is a clearly defined proxy over stored plan levels, not a detected swing-low support.",
          rows: answerRows,
        },
      ],
      considered: rows.length,
      notes: [
        "Per-symbol support evidence (supply/demand bases, support-rejection reversals, order blocks) is only exposed by GET /api/intelligence/decision — open a Company Report for a symbol to see it.",
        "No nearSupport field exists in stored board rows; no candle-swing support is inferred here.",
        ...(evaluated === 0
          ? [
              "No rows carried all of price, entry and stop, so the proxy could not be evaluated; nothing is estimated.",
            ]
          : []),
        ...(matches.length === 0
          ? ["No buy-side rows currently sit within ±3% of their stored entry level while above stop."]
          : []),
      ],
    };
  }

  if (board.loading) {
    return loadingAnswer(base, "Waiting for board rows before applying the near-support proxy.");
  }

  // Board not available: fall back to the overview's ranked topStocks rows,
  // which also carry price, entry and stop levels. Clearly labelled fallback.
  const overview = ctx.overview;
  if (overview.data) {
    const stocks = safeArray(overview.data.topStocks);
    const { matches, buySide, evaluated } = nearSupportOverviewMatches(stocks);
    const shown = matches.slice(0, 10);
    const answerRows = shown.map((item) => {
      const baseRow = overviewStockAnswerRow(item.stock, {
        metric: `Dist to entry ${signedPct(item.distance)} · Score ${item.stock.score}/100`,
      });
      return {
        ...baseRow,
        detail: `${item.stock.strategy ?? "No strategy"} · Entry ${priceText(item.stock.entry)} · Stop ${priceText(item.stock.stop)} · Price ${priceText(item.stock.price)}`,
      };
    });
    return {
      ...base,
      status: "ready",
      retryKey: "board",
      source: "Fallback: GET /api/intelligence · topStocks (board unavailable)",
      method: `${NEAR_SUPPORT_METHOD} Fallback universe: the overview topStocks list only — not all board rows.`,
      stats: [
        { label: "Top stocks evaluated", value: numText(stocks.length, 0) },
        { label: "Buy-side rows", value: numText(buySide, 0) },
        { label: "Evaluated with entry+stop", value: numText(evaluated, 0) },
        { label: "Within ±3% of entry", value: numText(matches.length, 0) },
        { label: "Shown", value: numText(shown.length, 0) },
      ],
      sections: [
        {
          title: "Near-support proxy over overview topStocks (fallback)",
          note: "Board rows were unavailable, so only the ranked top list is screened with the same ±3% rule.",
          rows: answerRows,
        },
      ],
      considered: stocks.length,
      notes: [
        `GET /api/intelligence/board unavailable (${board.error ?? "no response"}); fell back to GET /api/intelligence topStocks (${stocks.length} ranked rows).`,
        "This fallback covers the ranked top list only, not the full scanned universe.",
        "Per-symbol support evidence lives in GET /api/intelligence/decision (Company Report).",
        ...(evaluated === 0
          ? [
              "No topStocks rows carried all of price, entry and stop, so the proxy could not be evaluated; nothing is estimated.",
            ]
          : []),
        ...(matches.length === 0
          ? ["No buy-side topStocks rows sit within ±3% of their stored entry level while above stop."]
          : []),
      ],
    };
  }

  if (overview.loading) {
    return loadingAnswer(base, "Waiting for overview topStocks fallback.");
  }

  return unavailableAnswer(
    base,
    `Near support needs stored price/entry/stop levels. GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)} GET /api/intelligence fallback: ${endpointUnavailableReason("/api/intelligence", overview.error)}`,
    "board",
  );
}

/* ------------------------------------------------------------------ 3. breakout */

function predictionBlock(
  prediction: { title: string; description: string; note: string | null; symbols: string[]; count: number } | null,
  fallbackTitle: string,
): AnswerListBlock | null {
  if (!prediction) return null;
  const symbols = safeArray(prediction.symbols);
  return {
    title: prediction.title?.trim() || fallbackTitle,
    description: prediction.description?.trim() || null,
    note: prediction.note ?? null,
    symbols,
    countText: `${symbols.length} symbols${prediction.count != null && prediction.count !== symbols.length ? ` (reported ${prediction.count})` : ""} · rule-based list`,
  };
}

function buildBreakout(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "breakout",
    "Breakout candidates",
    "Reads the Decision Board's stored breakout lists (prediction breakout-candidates and menu breakout-stocks) plus rows whose stored breakout flag is High. Rule-based screens from stored EOD data — not a forecast.",
    "GET /api/intelligence/board · predictions, menus, rows",
  );
  base.retryKey = "board";
  const board = ctx.board;

  if (board.data) {
    const data = board.data;
    const rows = safeArray(data.rows);
    const prediction =
      safeArray(data.predictions).find((item) => item.id === "breakout-candidates") ??
      null;
    const menu =
      safeArray(data.menus).find((item) => item.id === "breakout-stocks") ?? null;
    const highRows = rows
      .filter((row) => row.breakout === "High")
      .sort(
        (a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol),
      );
    const mediumCount = rows.filter((row) => row.breakout === "Medium").length;
    const shown = highRows.slice(0, 10);
    const lists: AnswerListBlock[] = [];
    const predictionList = predictionBlock(prediction, "Breakout candidates");
    if (predictionList) lists.push(predictionList);
    const menuList = predictionBlock(menu, "Breakout stocks");
    if (menuList) lists.push(menuList);
    const notes: string[] = [
      "Prediction and menu lists are rule-based rankings from stored data — not forecasts.",
    ];
    if (prediction?.note) notes.push(prediction.note);
    if (menu?.note && menu.note !== prediction?.note) notes.push(menu.note);
    if (!prediction) {
      notes.push("The board response did not include a breakout-candidates list.");
    }
    if (shown.length === 0 && lists.length === 0) {
      notes.push("No breakout flags or breakout lists were returned for this snapshot.");
    }
    return {
      ...base,
      status: "ready",
      retryKey: null,
      stats: [
        { label: "Rows scanned", value: numText(data.scope?.rows ?? rows.length, 0) },
        { label: "Breakout High rows", value: numText(highRows.length, 0) },
        { label: "Breakout Medium rows", value: numText(mediumCount, 0) },
        {
          label: "Candidate list",
          value: prediction
            ? numText(prediction.count ?? safeArray(prediction.symbols).length, 0)
            : "Unavailable",
        },
      ],
      lists,
      sections: [
        {
          title: "Rows flagged Breakout: High",
          note: "Sorted by score desc, then symbol. Breakout flags are stored rule outputs, not predictions.",
          rows: shown.map((row) =>
            boardRowAnswerRow(row, {
              metric: `Breakout ${row.breakout} · Score ${row.score}/100`,
            }),
          ),
        },
      ],
      considered: rows.length,
      notes,
    };
  }

  if (board.loading) {
    return loadingAnswer(base, "Waiting for Decision Board data.");
  }

  const overview = ctx.overview;
  if (overview.data) {
    const stocks = safeArray(overview.data.topStocks);
    const high = stocks
      .filter((stock) => stock.breakout === "High")
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const mediumCount = stocks.filter(
      (stock) => stock.breakout === "Medium",
    ).length;
    const shown = high.slice(0, 10);
    return {
      ...base,
      status: "ready",
      retryKey: "board",
      source: "Fallback: GET /api/intelligence · topStocks (board unavailable)",
      method:
        "Board endpoints are unavailable, so this fallback screens the overview topStocks rows by their stored breakout flag (High / Medium / Low). No prediction or menu lists are available in this fallback. Rule-based screen from stored data — not a forecast.",
      stats: [
        { label: "Top stocks evaluated", value: numText(stocks.length, 0) },
        { label: "Breakout High rows", value: numText(high.length, 0) },
        { label: "Breakout Medium rows", value: numText(mediumCount, 0) },
        { label: "Shown", value: numText(shown.length, 0) },
      ],
      sections: [
        {
          title: "Breakout: High rows in overview topStocks (fallback)",
          note: "Fallback universe is the ranked top list only.",
          rows: shown.map((stock) =>
            overviewStockAnswerRow(stock, {
              metric: `Breakout ${stock.breakout} · Score ${stock.score}/100`,
            }),
          ),
        },
      ],
      considered: stocks.length,
      notes: [
        `GET /api/intelligence/board unavailable (${board.error ?? "no response"}); fell back to GET /api/intelligence topStocks (${stocks.length} ranked rows).`,
        "Breakout lists (prediction/menu) require the board endpoint; they are not reconstructed.",
        ...(shown.length === 0
          ? ["No topStocks rows are flagged Breakout: High in this snapshot."]
          : []),
      ],
    };
  }

  if (overview.loading) {
    return loadingAnswer(base, "Waiting for overview topStocks fallback.");
  }

  return unavailableAnswer(
    base,
    `Breakout screens need the Decision Board or overview rows. GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)} GET /api/intelligence: ${endpointUnavailableReason("/api/intelligence", overview.error)}`,
    "board",
  );
}

/* ------------------------------------------------------------------ 4. accumulation */

function buildAccumulation(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "accumulation",
    "Accumulation",
    "Screens the stored rule-based accumulation flag (Strong / Moderate / Weak) on GET /api/intelligence topStocks. Strong = stored price/volume rules saw quiet accumulation evidence — not live buying, broker identity or a forecast. " +
      ACCUMULATION_HINT,
    "GET /api/intelligence · topStocks accumulation",
  );
  base.retryKey = "overview";
  const overview = ctx.overview;

  if (overview.data) {
    const top = safeArray(overview.data.topStocks);
    const strong = top
      .filter((stock) => stock.accumulation === "Strong")
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const moderate = top
      .filter((stock) => stock.accumulation === "Moderate")
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const weakCount = top.filter(
      (stock) => stock.accumulation === "Weak",
    ).length;
    const primary = strong.length > 0 ? strong : moderate;
    const shown = primary.slice(0, 10);
    const lists: AnswerListBlock[] = [];
    if (strong.length > 0 && moderate.length > 0) {
      lists.push({
        title: "Moderate accumulation evidence",
        description:
          "Rows with some accumulation evidence — not as strong as the list above.",
        note: "Same stored accumulation flag; not live buying.",
        symbols: moderate.map((stock) => stock.symbol),
        countText: `${moderate.length} symbols`,
      });
    }
    const notes: string[] = [
      "Accumulation is derived from stored EOD candles and volume; there is no live order flow, depth or broker identity.",
      `Latest stored session: ${overview.data.latestSession ?? "Unknown"}.`,
    ];
    if (strong.length === 0 && moderate.length > 0) {
      notes.push(
        "No Strong accumulation flags were returned; Moderate evidence is shown instead and labelled as such.",
      );
    }
    if (top.length === 0) {
      notes.push("The overview returned no ranked top stocks for this snapshot.");
    }
    return {
      ...base,
      status: "ready",
      retryKey: null,
      stats: [
        { label: "Ranked top list", value: numText(top.length, 0) },
        { label: "Strong", value: numText(strong.length, 0) },
        { label: "Moderate", value: numText(moderate.length, 0) },
        { label: "Weak", value: numText(weakCount, 0) },
      ],
      lists,
      sections: [
        {
          title:
            strong.length > 0
              ? "Strong accumulation evidence"
              : "No Strong flags — Moderate accumulation shown",
          note: "Sorted by score desc, then symbol.",
          rows: shown.map((stock) =>
            overviewStockAnswerRow(stock, {
              metric: `Accumulation ${stock.accumulation} · Score ${stock.score}/100`,
            }),
          ),
        },
      ],
      considered: top.length,
      notes,
    };
  }

  if (overview.loading) {
    return loadingAnswer(base, "Waiting for /api/intelligence overview.");
  }

  // Fallback when overview is unavailable: board smart-money evidence. Clearly
  // labelled as smart-money evidence, not the accumulation field.
  const board = ctx.board;
  if (board.data) {
    const rows = safeArray(board.data.rows);
    const high = rows
      .filter((row) => row.smartMoney === "High")
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const menu =
      safeArray(board.data.menus).find((item) => item.id === "smart-money-stocks") ??
      null;
    const lists = menu ? [predictionBlock(menu, "Smart-money stocks")].filter((item): item is AnswerListBlock => item !== null) : [];
    return {
      ...base,
      status: "ready",
      retryKey: "overview",
      source: "Fallback: GET /api/intelligence/board · smartMoney (overview unavailable)",
      method:
        "The overview accumulation field is unavailable. This fallback lists board rows whose stored smart-money flag is High plus the smart-money-stocks menu when present. That is smart-money evidence, not the accumulation flag, and it is still rule-based — not live buying or a forecast.",
      stats: [
        { label: "Board rows", value: numText(rows.length, 0) },
        { label: "Smart money High", value: numText(high.length, 0) },
        { label: "Smart-money menu", value: menu ? numText(menu.count ?? safeArray(menu.symbols).length, 0) : "Unavailable" },
      ],
      lists,
      sections: [
        {
          title: "Smart-money High rows (fallback evidence)",
          note: "Not the accumulation flag; labelled separately so it is not mistaken for it.",
          rows: high.slice(0, 10).map((row) =>
            boardRowAnswerRow(row, {
              metric: `Smart money ${row.smartMoney} · Score ${row.score}/100`,
            }),
          ),
        },
      ],
      considered: rows.length,
      notes: [
        `GET /api/intelligence unavailable (${overview.error ?? "no response"}); used the Decision Board's smartMoney field as fallback evidence only.`,
        ...(high.length === 0
          ? ["No board rows are flagged smart-money High in this snapshot."]
          : []),
      ],
    };
  }

  if (board.loading) {
    return loadingAnswer(base, "Waiting for the Decision Board fallback.");
  }

  return unavailableAnswer(
    base,
    `Accumulation needs GET /api/intelligence topStocks: ${endpointUnavailableReason("/api/intelligence", overview.error)} Fallback GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)}`,
    "overview",
  );
}

/* ------------------------------------------------------------------ 5. best fundamentals */

function fundamentalRow(
  company: FundamentalCompany | null,
  symbol: string,
): AnswerRow {
  if (!company) {
    return {
      symbol,
      name: null,
      sector: null,
      price: null,
      changePercent: null,
      score: null,
      badge: "Not in overview",
      badgeTone: "neutral",
      riskLabel: null,
      riskTone: "neutral",
      detail:
        "Listed in the ranking but not present in the fundamentals companies array — no metrics are filled in.",
      metric: "Score Unknown",
      plan: null,
      reasons: [],
    };
  }
  const valuation = company.valuation;
  const bonus = company.bonus;
  const roe =
    valuation?.roe !== null &&
    valuation?.roe !== undefined &&
    Number.isFinite(valuation.roe)
      ? `${numText(valuation.roe, 1)}%`
      : "Unknown";
  const flags = safeArray(company.flags);
  return {
    symbol: company.symbol,
    name: company.name,
    sector: company.sector,
    price: company.price,
    changePercent: null,
    score: company.fundamentalScore,
    badge: company.rating,
    badgeTone: ratingTone(company.rating),
    riskLabel: null,
    riskTone: "neutral",
    detail: `Valuation: ${valuation?.label ?? "Unknown"} · P/E ${ratioText(valuation?.pe)} · P/B ${ratioText(valuation?.pb)} · ROE ${roe} · Bonus capacity: ${bonus?.capacity ?? "Unknown"}`,
    metric:
      company.fundamentalScore !== null &&
      Number.isFinite(company.fundamentalScore)
        ? `Score ${Math.round(company.fundamentalScore)}/100`
        : "Score Unknown",
    plan: null,
    reasons: flags.slice(0, 2).map((flag) => flag.label),
  };
}

function buildFundamentals(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "fundamentals",
    "Best fundamentals",
    "Best-fundamental ranking from GET /api/intelligence/fundamentals over stored Merolagani ratios and latest-quarter statements. Scores are rule-based composites; coverage shows how much input was stored. Missing inputs lower coverage or stay Unknown — they are never filled in.",
    "GET /api/intelligence/fundamentals · rankings, companies",
  );
  base.retryKey = "fundamentals";
  const res = ctx.fundamentals;
  if (!res.data) {
    if (res.loading) return loadingAnswer(base);
    return unavailableAnswer(
      base,
      endpointUnavailableReason("/api/intelligence/fundamentals", res.error),
      "fundamentals",
    );
  }
  const data = res.data;
  const companies = safeArray(data.companies);
  const rankings = safeArray(data.rankings);
  const finders = safeArray(data.finderLists);
  const bySymbol = new Map<string, FundamentalCompany>();
  for (const company of companies) {
    bySymbol.set(normalizeSymbol(company.symbol), company);
  }
  const ranking =
    rankings.find((item) => item.id === "best-fundamental") ?? null;
  const finder =
    finders.find((item) => item.id === "fundamentally-strong") ?? null;
  const scoredCompanies = companies
    .filter((company) => company.fundamentalScore !== null)
    .sort(
      (a, b) =>
        compareNullableDesc(a.fundamentalScore, b.fundamentalScore) ||
        a.symbol.localeCompare(b.symbol),
    );

  const notes: string[] = [];
  const lists: AnswerListBlock[] = [];
  let chosenSymbols: string[] = [];
  let sourceNote = "";

  const rankingSymbols = ranking ? safeArray(ranking.symbols) : [];
  const finderSymbols = finder ? safeArray(finder.symbols) : [];

  if (ranking) {
    if (ranking.status === "unavailable") {
      notes.push(
        `Best-fundamental ranking is unavailable${ranking.reason ? `: ${ranking.reason}` : "."}`,
      );
    } else {
      lists.push({
        title: ranking.title?.trim() || "Best fundamental",
        description: ranking.description?.trim() || null,
        note:
          ranking.status === "partial"
            ? ranking.reason ??
              "Partial coverage — some inputs were not stored."
            : ranking.reason ?? null,
        symbols: rankingSymbols,
        countText: `${rankingSymbols.length} symbols · ${ranking.status}${ranking.reason ? ` · ${ranking.reason}` : ""}`,
      });
    }
  }
  if (
    finder &&
    finder.status !== "unavailable" &&
    safeArray(finder.symbols).length > 0
  ) {
    lists.push({
      title: finder.title?.trim() || "Fundamentally strong",
      description: finder.description?.trim() || null,
      note:
        finder.status === "partial"
          ? finder.reason ?? "Partial coverage."
          : finder.reason ?? null,
      symbols: finderSymbols,
      countText: `${finderSymbols.length} symbols · ${finder.status}`,
    });
  }

  if (ranking && ranking.status !== "unavailable" && rankingSymbols.length > 0) {
    chosenSymbols = rankingSymbols;
    sourceNote = "Best-fundamental ranking list.";
  } else if (
    finder &&
    finder.status !== "unavailable" &&
    finderSymbols.length > 0
  ) {
    chosenSymbols = finderSymbols;
    sourceNote = "Fundamentally-strong finder list (ranking list unavailable).";
    notes.push(
      "The best-fundamental ranking list was unavailable or empty; the fundamentally-strong finder list is shown instead.",
    );
  } else if (scoredCompanies.length > 0) {
    chosenSymbols = scoredCompanies.map((company) => company.symbol);
    sourceNote = "Companies sorted by computed fundamentalScore (no ranking list available).";
    notes.push(
      "No populated ranking or finder list was returned; showing companies with a computed fundamentalScore sorted highest first.",
    );
  } else {
    sourceNote = "No ranked symbols were returned.";
    notes.push(
      "No ranking, finder list or scored company was returned, so nothing is shown.",
    );
  }

  const shownSymbols = chosenSymbols.slice(0, 12);
  const rows = shownSymbols.map((symbol) =>
    fundamentalRow(bySymbol.get(normalizeSymbol(symbol)) ?? null, symbol),
  );
  const universe = data.universe;
  const unavailableCount = safeArray(data.unavailable).length;
  if (unavailableCount > 0) {
    notes.push(
      `${unavailableCount} fundamental inputs are flagged unavailable in the API response (listed in the Fundamentals panel).`,
    );
  }
  if (shownSymbols.length < chosenSymbols.length) {
    notes.push(
      `Showing the top ${shownSymbols.length} of ${chosenSymbols.length} symbols; all symbols are listed above.`,
    );
  }
  if (ranking?.reason) {
    notes.push(`Ranking note: ${ranking.reason}`);
  }

  return {
    ...base,
    status: "ready",
    retryKey: null,
    source: `GET /api/intelligence/fundamentals · ${sourceNote}`,
    stats: [
      {
        label: "Active equities",
        value: universe?.activeEquities != null ? numText(universe.activeEquities, 0) : "Unknown",
      },
      { label: "Ratio coverage", value: coverageText(universe?.ratioCoverage) },
      { label: "Statement coverage", value: coverageText(universe?.statementCoverage) },
      { label: "FY-pair coverage", value: coverageText(universe?.fyPairCoverage) },
      { label: "Ranked symbols", value: numText(chosenSymbols.length, 0) },
    ],
    lists,
    sections: [
      {
        title: "Top fundamentals by stored score",
        note: "Rating, valuation, ROE and bonus capacity are derived from stored ratios/statements; bonus capacity is evidence, not a forecast.",
        rows,
      },
    ],
    considered: companies.length,
    notes,
  };
}

/* ------------------------------------------------------------------ 6. high risk */

function buildHighRisk(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "high-risk",
    "High risk",
    "Board state HIGH_RISK is assigned when the stored risk level is High (riskScore ≥ 70 of 100; null risk stays Unknown and is never treated as Low). Rows whose state is HIGH_RISK are also included; sorted by risk score desc, then score asc, then symbol. A high risk read is not a sell call or a prediction.",
    "GET /api/intelligence/board · rows, stateCounts, riskCounts",
  );
  base.retryKey = "board";
  const board = ctx.board;

  if (board.data) {
    const data = board.data;
    const rows = safeArray(data.rows);
    const flagged = rows
      .filter((row) => row.riskLevel === "High" || row.state === "HIGH_RISK")
      .sort(
        (a, b) =>
          compareNullableDesc(a.riskScore, b.riskScore) ||
          a.score - b.score ||
          a.symbol.localeCompare(b.symbol),
      );
    const shown = flagged.slice(0, 10);
    const stateCounts = data.stateCounts;
    const riskCounts = data.riskCounts;
    return {
      ...base,
      status: "ready",
      retryKey: null,
      stats: [
        { label: "Rows", value: numText(rows.length, 0) },
        {
          label: "HIGH_RISK state",
          value:
            stateCounts?.HIGH_RISK != null
              ? numText(stateCounts.HIGH_RISK, 0)
              : "Unknown",
        },
        {
          label: "Risk High",
          value:
            riskCounts?.High != null ? numText(riskCounts.High, 0) : "Unknown",
        },
        {
          label: "No-trade states",
          value:
            data.noTradeCount != null
              ? numText(data.noTradeCount, 0)
              : "Unknown",
        },
      ],
      sections: [
        {
          title: "High-risk rows (riskLevel High or state HIGH_RISK)",
          note: "Sorted by riskScore desc, then score asc. Unknown riskScore is never treated as Low or High.",
          rows: shown.map((row) =>
            boardRowAnswerRow(row, {
              metric:
                row.riskScore !== null && Number.isFinite(row.riskScore)
                  ? `Risk ${Math.round(row.riskScore)}/100 · ${row.riskLevel}`
                  : `Risk Unknown · ${row.riskLevel}`,
            }),
          ),
        },
      ],
      considered: rows.length,
      notes: [
        `No-trade count = HIGH_RISK + AVOID + NO_SETUP = ${data.noTradeCount ?? "Unknown"} (as documented by the board).`,
        "High risk is a stored rule-based risk read, not a sell recommendation or a prediction of loss.",
        ...(flagged.length === 0
          ? ["No rows are flagged High risk or HIGH_RISK in this snapshot."]
          : []),
      ],
    };
  }

  if (board.loading) {
    return loadingAnswer(base, "Waiting for Decision Board data.");
  }

  const overview = ctx.overview;
  if (overview.data) {
    const stocks = safeArray(overview.data.topStocks);
    const flagged = stocks
      .filter(
        (stock) =>
          stock.status === "Risk" ||
          (stock.riskScore !== null && stock.riskScore >= 70),
      )
      .sort(
        (a, b) =>
          compareNullableDesc(a.riskScore, b.riskScore) ||
          a.score - b.score ||
          a.symbol.localeCompare(b.symbol),
      );
    const shown = flagged.slice(0, 10);
    return {
      ...base,
      status: "ready",
      retryKey: "board",
      source: "Fallback: GET /api/intelligence · topStocks (board unavailable)",
      method:
        "Board rows are unavailable, so this fallback uses overview topStocks rows whose stored status is Risk or whose riskScore is ≥ 70 (same High threshold: <40 Low, 40–69 Medium, ≥70 High; null stays Unknown). Sorted by riskScore desc, then score asc, then symbol. Not a sell call or a prediction.",
      stats: [
        { label: "Top stocks evaluated", value: numText(stocks.length, 0) },
        { label: "Flagged high risk", value: numText(flagged.length, 0) },
        { label: "Shown", value: numText(shown.length, 0) },
      ],
      sections: [
        {
          title: "High-risk topStocks rows (fallback)",
          note: "Fallback universe is the ranked top list only; full board state counts are unavailable.",
          rows: shown.map((stock) =>
            overviewStockAnswerRow(stock, {
              metric:
                stock.riskScore !== null && Number.isFinite(stock.riskScore)
                  ? `Risk ${Math.round(stock.riskScore)}/100`
                  : "Risk Unknown",
            }),
          ),
        },
      ],
      considered: stocks.length,
      notes: [
        `GET /api/intelligence/board unavailable (${board.error ?? "no response"}); fell back to GET /api/intelligence topStocks (${stocks.length} ranked rows).`,
        ...(flagged.length === 0
          ? ["No topStocks rows are flagged Risk or have riskScore ≥ 70."]
          : []),
      ],
    };
  }

  if (overview.loading) {
    return loadingAnswer(base, "Waiting for overview topStocks fallback.");
  }

  return unavailableAnswer(
    base,
    `High-risk screen needs the Decision Board or overview rows. GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)} GET /api/intelligence: ${endpointUnavailableReason("/api/intelligence", overview.error)}`,
    "board",
  );
}

/* ------------------------------------------------------------------ 7. swing 3–10 days */

function buildSwing(ctx: AnswerContext): QuestionAnswer {
  const base = baseAnswer(
    "swing",
    "Swing 3–10 day candidates",
    "Rule-based swing screen from stored daily candles: board rows with swingSuitable true or state SWING_SUITABLE (3–10 session horizon), plus the board's swing-3-10-candidates list when present. Sorted by state priority then score. Not a forecast; no order is placed.",
    "GET /api/intelligence/board · rows, predictions",
  );
  base.retryKey = "board";
  const board = ctx.board;

  if (board.data) {
    const data = board.data;
    const rows = safeArray(data.rows);
    const prediction =
      safeArray(data.predictions).find(
        (item) => item.id === "swing-3-10-candidates",
      ) ?? null;
    const flagged = rows
      .filter((row) => row.swingSuitable || row.state === "SWING_SUITABLE")
      .sort(
        (a, b) =>
          statePriority(a.state) - statePriority(b.state) ||
          b.score - a.score ||
          a.symbol.localeCompare(b.symbol),
      );
    const shown = flagged.slice(0, 10);
    const lists: AnswerListBlock[] = [];
    const predictionList = predictionBlock(
      prediction,
      "Swing 3–10 day candidates",
    );
    if (predictionList) lists.push(predictionList);
    const notes: string[] = [
      "Swing eligibility is derived from stored EOD prices/volume; horizons and expiry dates are shown in the Company Report.",
      "Rule-based ranking from stored data — not a forecast of future prices.",
    ];
    if (prediction?.note) notes.push(prediction.note);
    if (!prediction) {
      notes.push(
        "The board response did not include a swing-3-10-candidates list; rows are shown from the swingSuitable flag.",
      );
    }
    if (flagged.length === 0 && lists.length === 0) {
      notes.push(
        "No rows are flagged swing-suitable and no candidate list was returned.",
      );
    }
    return {
      ...base,
      status: "ready",
      retryKey: null,
      stats: [
        { label: "Rows scanned", value: numText(data.scope?.rows ?? rows.length, 0) },
        {
          label: "SWING_SUITABLE state",
          value:
            data.stateCounts?.SWING_SUITABLE != null
              ? numText(data.stateCounts.SWING_SUITABLE, 0)
              : "Unknown",
        },
        { label: "swingSuitable rows", value: numText(flagged.length, 0) },
        {
          label: "Candidate list",
          value: prediction
            ? numText(prediction.count ?? safeArray(prediction.symbols).length, 0)
            : "Unavailable",
        },
      ],
      lists,
      sections: [
        {
          title: "Swing-suitable rows with rule-based plans",
          note: "Plan levels are plan geometry from stored EOD candles; not advice and no order is placed.",
          rows: shown.map((row) =>
            boardRowAnswerRow(row, {
              includePlan: true,
              metric: `Swing suitable · Score ${row.score}/100`,
            }),
          ),
        },
      ],
      considered: rows.length,
      notes,
    };
  }

  if (board.loading) {
    return loadingAnswer(base, "Waiting for Decision Board data.");
  }

  const overview = ctx.overview;
  if (overview.data) {
    const stocks = safeArray(overview.data.topStocks);
    const flagged = stocks
      .filter(
        (stock) =>
          stock.side === "buy" &&
          (stock.verdict === "BUY WATCH" ||
            stock.verdict === "ACCUMULATION WATCH") &&
          stock.score >= 45,
      )
      .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol));
    const shown = flagged.slice(0, 10);
    return {
      ...base,
      status: "ready",
      retryKey: "board",
      source: "Fallback: GET /api/intelligence · topStocks (board unavailable)",
      method:
        "Board rows and candidate list are unavailable, so this fallback applies the documented SWING_SUITABLE rule to overview topStocks: side buy, verdict BUY WATCH or ACCUMULATION WATCH, and score ≥ 45. Sorted by score desc. Not a forecast; no order is placed.",
      stats: [
        { label: "Top stocks evaluated", value: numText(stocks.length, 0) },
        { label: "Swing-mapped matches", value: numText(flagged.length, 0) },
        { label: "Shown", value: numText(shown.length, 0) },
      ],
      sections: [
        {
          title: "Swing-mapped topStocks rows (fallback)",
          note: "Fallback universe is the ranked top list only; swingSuitable flags are not available here.",
          rows: shown.map((stock) =>
            overviewStockAnswerRow(stock, {
              includePlan: true,
              metric: `Buy-side top match · Score ${stock.score}/100`,
            }),
          ),
        },
      ],
      considered: stocks.length,
      notes: [
        `GET /api/intelligence/board unavailable (${board.error ?? "no response"}); fell back to GET /api/intelligence topStocks (${stocks.length} ranked rows).`,
        "The swing-3-10-candidates prediction list requires the board endpoint; it is not reconstructed.",
        ...(flagged.length === 0
          ? ["No topStocks rows match the fallback swing rule in this snapshot."]
          : []),
      ],
    };
  }

  if (overview.loading) {
    return loadingAnswer(base, "Waiting for overview topStocks fallback.");
  }

  return unavailableAnswer(
    base,
    `Swing candidates need the Decision Board or overview rows. GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)} GET /api/intelligence: ${endpointUnavailableReason("/api/intelligence", overview.error)}`,
    "board",
  );
}

/* ------------------------------------------------------------------ 8. entry / SL / targets */

function boardPlanCandidates(
  rows: BoardRow[],
  excludeSymbol: string | null,
): AnswerRow[] {
  const exclude = normalizeSymbol(excludeSymbol);
  return rows
    .filter(
      (row) =>
        row.side !== "sell" &&
        row.state !== "HIGH_RISK" &&
        row.state !== "AVOID" &&
        row.state !== "NO_SETUP",
    )
    .filter((row) => normalizeSymbol(row.symbol) !== exclude)
    .filter(
      (row) =>
        row.entry !== null &&
        row.stop !== null &&
        safeArray(row.targets).length > 0,
    )
    .sort(
      (a, b) =>
        statePriority(a.state) - statePriority(b.state) ||
        b.score - a.score ||
        a.symbol.localeCompare(b.symbol),
    )
    .map((row) =>
      boardRowAnswerRow(row, {
        includePlan: true,
        metric: `Score ${row.score}/100`,
      }),
    );
}

function overviewPlanCandidates(
  stocks: IntelligenceStockSummary[],
  excludeSymbol: string | null,
): AnswerRow[] {
  const exclude = normalizeSymbol(excludeSymbol);
  return stocks
    .filter(
      (stock) =>
        stock.side !== "sell" &&
        stock.verdict !== "SELL WATCH" &&
        stock.verdict !== "AVOID" &&
        stock.status !== "Risk",
    )
    .filter((stock) => normalizeSymbol(stock.symbol) !== exclude)
    .filter(
      (stock) =>
        stock.entry !== null &&
        stock.stop !== null &&
        safeArray(stock.targets).length > 0,
    )
    .sort((a, b) => b.score - a.score || a.symbol.localeCompare(b.symbol))
    .map((stock) =>
      overviewStockAnswerRow(stock, {
        includePlan: true,
        metric: `Score ${stock.score}/100`,
      }),
    );
}

interface ResolvedPlan {
  plan: AnswerPlanBlock;
  score: number | null;
  riskLabel: string | null;
  riskTone: BadgeTone;
  stateLabel: string | null;
}

function buildEntryPlan(ctx: AnswerContext): QuestionAnswer {
  const selected = normalizeSymbol(ctx.selectedSymbol);
  const base = baseAnswer(
    "entry-plan",
    "Entry / SL / targets",
    "Entry, stop, target and risk/reward levels come from stored rule-based plan fields: GET /api/intelligence/decision summaryChain / swing.plan first, then the Decision Board row, overview topStocks row or stock detail when the decision endpoint is unavailable. Levels are plan geometry from stored EOD candles — not advice or a forecast; no order is placed.",
    "GET /api/intelligence/decision · summaryChain / swing.plan",
  );

  const board = ctx.board;
  const overview = ctx.overview;
  const decision = ctx.decision;

  // Try to resolve the selected symbol's plan from the best available source.
  let resolved: ResolvedPlan | null = null;
  let planMissingReason: string | null = null;

  if (selected) {
    if (decision.data) {
      const view = planFromDecision(decision.data);
      const levels = planLevelsFromView(view);
      if (levels) {
        resolved = {
          plan: {
            symbol: decision.data.symbol || selected,
            name: decision.data.name ?? null,
            source: "GET /api/intelligence/decision · summaryChain / swing.plan",
            levels,
          },
          score: decision.data.score,
          riskLabel: decision.data.riskLevel,
          riskTone: riskTone(decision.data.riskLevel),
          stateLabel: decision.data.stateLabel ?? decision.data.state,
        };
      } else {
        planMissingReason =
          "The decision detail returned no entry/stop/target plan levels.";
      }
    } else if (decision.error) {
      planMissingReason = endpointUnavailableReason(
        "/api/intelligence/decision",
        decision.error,
      );
    } else if (decision.loading) {
      planMissingReason = "Decision detail is still loading.";
    }

    if (!resolved) {
      const boardRow = ctx.selectedBoardRow;
      const boardView = planFromBoardRow(boardRow);
      const boardLevels = planLevelsFromView(boardView);
      if (boardRow && boardLevels) {
        resolved = {
          plan: {
            symbol: boardRow.symbol,
            name: boardRow.name ?? null,
            source: "Fallback: Decision Board row (decision detail unavailable)",
            levels: boardLevels,
          },
          score: boardRow.score,
          riskLabel: boardRow.riskLevel,
          riskTone: riskTone(boardRow.riskLevel),
          stateLabel: boardRow.stateLabel ?? boardRow.state,
        };
      }
    }

    if (!resolved) {
      const ov = ctx.selectedOverviewStock;
      const ovView = planFromOverviewStock(ov);
      const ovLevels = planLevelsFromView(ovView);
      if (ov && ovLevels) {
        resolved = {
          plan: {
            symbol: ov.symbol,
            name: ov.name ?? null,
            source: "Fallback: overview topStocks row",
            levels: ovLevels,
          },
          score: ov.score,
          riskLabel: riskLevelForScore(ov.riskScore),
          riskTone: riskTone(riskLevelForScore(ov.riskScore)),
          stateLabel: ov.verdict,
        };
      }
    }

    if (!resolved) {
      const stock = ctx.selectedStock;
      const stockView = planFromOverviewStock(stock);
      const stockLevels = planLevelsFromView(stockView);
      if (stock && stockLevels) {
        const level = stock.risk?.level ?? "Unknown";
        resolved = {
          plan: {
            symbol: stock.symbol,
            name: stock.name ?? null,
            source: "Fallback: stock detail row (GET /api/intelligence/stock)",
            levels: stockLevels,
          },
          score: stock.score,
          riskLabel: level,
          riskTone: riskTone(level),
          stateLabel: stock.verdict,
        };
      }
    }
  }

  // Other buy-side plans for context (or the whole answer when no symbol is
  // selected).
  let candidateRows: AnswerRow[] = [];
  let candidateSource: string | null = null;
  const notes: string[] = [];

  if (board.data) {
    const rows = safeArray(board.data.rows);
    candidateRows = boardPlanCandidates(rows, selected || null);
    candidateSource = "GET /api/intelligence/board · rows";
  } else if (overview.data) {
    const stocks = safeArray(overview.data.topStocks);
    candidateRows = overviewPlanCandidates(stocks, selected || null);
    candidateSource = "Fallback: GET /api/intelligence · topStocks";
    if (board.error || !board.loading) {
      notes.push(
        `GET /api/intelligence/board unavailable (${board.error ?? "no response"}); plans fall back to the overview topStocks list only.`,
      );
    }
  }

  if (selected) {
    if (resolved) {
      const shown = candidateRows.slice(0, 8);
      const decisionLoading = decision.loading && !decision.data;
      return {
        ...base,
        status: "ready",
        retryKey: null,
        plan: resolved.plan,
        stats: [
          {
            label: "Decision state",
            value: resolved.stateLabel ?? "Unknown",
          },
          {
            label: "Score",
            value:
              resolved.score !== null && Number.isFinite(resolved.score)
                ? `${Math.round(resolved.score)}/100`
                : "Unknown",
          },
          { label: "Risk", value: resolved.riskLabel ?? "Unknown" },
          { label: "Other plan rows", value: numText(candidateRows.length, 0) },
        ],
        sections:
          shown.length > 0
            ? [
                {
                  title: "Other buy-side plans (entry / stop / targets)",
                  note: "Sorted by state priority then score; the selected symbol is excluded.",
                  rows: shown,
                },
              ]
            : [],
        considered: candidateRows.length,
        notes: [
          ...notes,
          `Plan source for ${selected}: ${resolved.plan.source}.`,
          "Any trade requires manual action outside this app; no order is placed from this screen.",
          ...(decisionLoading
            ? ["Decision detail is still loading; board/overview levels are shown meanwhile and will update when it arrives."]
            : []),
        ],
      };
    }

    // No plan for the selected symbol yet.
    const stillLoading =
      (!decision.error && decision.loading) ||
      (candidateRows.length === 0 &&
        !board.error &&
        board.loading &&
        !overview.data);
    if (stillLoading && candidateRows.length === 0) {
      return loadingAnswer(
        base,
        `Waiting for plan levels for ${selected} from /api/intelligence/decision.`,
      );
    }

    const shown = candidateRows.slice(0, 8);
    if (candidateRows.length > 0) {
      return {
        ...base,
        status: "ready",
        retryKey: planMissingReason ? "decision" : null,
        stats: [
          { label: "Selected symbol", value: selected },
          { label: "Other plan rows", value: numText(candidateRows.length, 0) },
          { label: "Shown", value: numText(shown.length, 0) },
        ],
        sections: [
          {
            title: "Other buy-side plans (entry / stop / targets)",
            note: "The selected symbol has no complete stored plan; these are other buy-side plans from the same snapshot.",
            rows: shown,
          },
        ],
        considered: candidateRows.length,
        notes: [
          `No entry/stop/target plan was found for ${selected}. ${planMissingReason ?? "No stored plan levels for this symbol."}`,
          "Any trade requires manual action outside this app; no order is placed from this screen.",
          ...notes,
        ],
      };
    }

    return unavailableAnswer(
      base,
      `No entry/stop/target plan was found for ${selected}. ${planMissingReason ?? ""} ${
        board.error
          ? endpointUnavailableReason("/api/intelligence/board", board.error)
          : ""
      } ${
        overview.error
          ? endpointUnavailableReason("/api/intelligence", overview.error)
          : ""
      }`.trim(),
      decision.error ? "decision" : board.error ? "board" : "overview",
    );
  }

  // No selected symbol: list buy-side plans with complete entry/stop/targets.
  if (!board.data && board.loading) {
    if (!overview.data) return loadingAnswer(base, "Waiting for plan rows.");
  }
  if (!board.data && board.error && !overview.data && overview.loading) {
    return loadingAnswer(base, "Waiting for overview topStocks fallback.");
  }
  if (candidateSource === null) {
    return unavailableAnswer(
      base,
      `Entry/stop/target plans need board rows or overview topStocks. GET /api/intelligence/board: ${endpointUnavailableReason("/api/intelligence/board", board.error)} GET /api/intelligence: ${endpointUnavailableReason("/api/intelligence", overview.error)}`,
      "board",
    );
  }

  const shown = candidateRows.slice(0, 8);
  const totalConsidered = board.data
    ? safeArray(board.data.rows).length
    : safeArray(overview.data?.topStocks).length;
  return {
    ...base,
    status: "ready",
    retryKey: board.error ? "board" : null,
    source: `${candidateSource ?? "stored rows"} · buy-side rows with entry, stop and targets`,
    method:
      "Lists buy-side rows with complete stored entry, stop and target levels (not sell-side, not HIGH_RISK/AVOID/NO_SETUP), sorted by state priority then score. Pick a company above or from a row to see its single-symbol plan and decision detail. Levels are rule-based plan geometry from stored EOD candles — not advice or a forecast; no order is placed.",
    stats: [
      { label: "Rows considered", value: numText(totalConsidered, 0) },
      { label: "Rows with complete plans", value: numText(candidateRows.length, 0) },
      { label: "Shown", value: numText(shown.length, 0) },
    ],
    sections: [
      {
        title: "Buy-side plan candidates (entry / stop / targets)",
        note: "Only rows that already carry stored entry, stop and target levels are included. Select a company for full detail.",
        rows: shown,
      },
    ],
    considered: totalConsidered,
    notes: [
      ...notes,
      "No company is selected yet; choose a symbol in the Company lookup for a single-symbol plan from /api/intelligence/decision.",
      "Any trade requires manual action outside this app; no order is placed from this screen.",
      ...(candidateRows.length === 0
        ? ["No buy-side rows currently carry complete entry, stop and target levels."]
        : []),
    ],
  };
}

/* ------------------------------------------------------------------ dispatch */

export function buildAnswer(
  question: QuestionId,
  ctx: AnswerContext,
): QuestionAnswer {
  switch (question) {
    case "strongest":
      return buildStrongest(ctx);
    case "near-support":
      return buildNearSupport(ctx);
    case "breakout":
      return buildBreakout(ctx);
    case "accumulation":
      return buildAccumulation(ctx);
    case "fundamentals":
      return buildFundamentals(ctx);
    case "high-risk":
      return buildHighRisk(ctx);
    case "swing":
      return buildSwing(ctx);
    case "entry-plan":
      return buildEntryPlan(ctx);
  }
}
