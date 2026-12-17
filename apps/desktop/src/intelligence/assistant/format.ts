import { formatNumber } from "../../api";
import type { BadgeTone } from "../../components/ui";
import type { CompaniesResponse } from "../../types";
import type { IntelligenceStockSummary } from "../types";
import type {
  BoardRow,
  DecisionBoardResponse,
  DecisionDetailResponse,
  DecisionState,
  DecisionSummaryChainItem,
  FundamentalRating,
  RiskLevel,
  SwingPlan,
  ValuationLabel,
} from "./types";

export function normalizeSymbol(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

export function isNotFoundError(error: string | null): boolean {
  if (!error) return false;
  return /^\s*(404|501)\b/.test(error);
}

export function numText(
  value: number | null | undefined,
  digits = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  return formatNumber(value, digits);
}

export function priceText(value: number | null | undefined): string {
  return numText(value, 2);
}

export function pctText(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

export function ratioText(
  value: number | null | undefined,
  digits = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  return `${value.toFixed(digits)}×`;
}

export function coverageText(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "Unknown";
  }
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

export function stateTone(state: DecisionState): BadgeTone {
  switch (state) {
    case "STRONG_BUY_SETUP":
    case "SWING_SUITABLE":
      return "good";
    case "WAIT":
      return "info";
    case "HIGH_RISK":
    case "AVOID":
      return "bad";
    case "NO_SETUP":
      return "neutral";
  }
}

export function statePriority(state: DecisionState): number {
  switch (state) {
    case "STRONG_BUY_SETUP":
      return 0;
    case "SWING_SUITABLE":
      return 1;
    case "WAIT":
      return 2;
    case "NO_SETUP":
      return 3;
    case "HIGH_RISK":
      return 4;
    case "AVOID":
      return 5;
  }
}

export function riskTone(level: RiskLevel): BadgeTone {
  if (level === "Low") return "good";
  if (level === "Medium") return "warn";
  if (level === "High") return "bad";
  return "neutral";
}

export function verdictTone(verdict: string | null | undefined): BadgeTone {
  const value = (verdict ?? "").toUpperCase();
  if (value === "BUY WATCH" || value === "ACCUMULATION WATCH") return "good";
  if (value === "DISTRIBUTION WATCH") return "warn";
  if (value === "SELL WATCH" || value === "AVOID") return "bad";
  return "neutral";
}

export function statusTone(status: string | null | undefined): BadgeTone {
  if (status === "Strong") return "good";
  if (status === "Watch") return "info";
  if (status === "Risk") return "warn";
  if (status === "Avoid") return "bad";
  return "neutral";
}

export function ratingTone(rating: FundamentalRating): BadgeTone {
  if (
    rating === "Excellent" ||
    rating === "Very Strong" ||
    rating === "Strong"
  ) {
    return "good";
  }
  if (rating === "Average") return "info";
  if (rating === "Weak" || rating === "Very Weak") return "bad";
  return "neutral";
}

export function valuationTone(label: ValuationLabel): BadgeTone {
  if (label === "Undervalued") return "good";
  if (label === "Overvalued") return "warn";
  if (label === "Fair") return "info";
  return "neutral";
}

export function bonusTone(
  capacity: "High" | "Medium" | "Low" | "None" | "Unknown",
): BadgeTone {
  if (capacity === "High") return "good";
  if (capacity === "Medium") return "info";
  if (capacity === "Low") return "warn";
  return "neutral";
}

export function biasTone(bias: "bullish" | "bearish" | "neutral"): BadgeTone {
  if (bias === "bullish") return "good";
  if (bias === "bearish") return "bad";
  return "neutral";
}

export function detectionStatusTone(
  status: "detected" | "watch" | "absent",
): BadgeTone {
  if (status === "detected") return "good";
  if (status === "watch") return "warn";
  return "neutral";
}

export function reversalStatusTone(
  status: "confirmed" | "watch" | "none",
): BadgeTone {
  if (status === "confirmed") return "good";
  if (status === "watch") return "warn";
  return "neutral";
}

/* ------------------------------------------------------------------ chain / plan */

export function chainValue(
  chain: DecisionSummaryChainItem[],
  patterns: RegExp[],
): string | null {
  if (!Array.isArray(chain)) return null;
  for (const pattern of patterns) {
    for (const item of chain) {
      const text = `${item.key ?? ""} ${item.label ?? ""}`.toLowerCase();
      if (pattern.test(text)) {
        const value = (item.value ?? "").trim();
        if (value) return value;
      }
    }
  }
  return null;
}

export function chainTargets(chain: DecisionSummaryChainItem[]): string[] {
  if (!Array.isArray(chain)) return [];
  return chain
    .filter((item) =>
      /target/.test(`${item.key ?? ""} ${item.label ?? ""}`.toLowerCase()),
    )
    .map((item) => (item.value ?? "").trim())
    .filter((value) => value !== "");
}

function swingZone(plan: SwingPlan | null | undefined): string | null {
  if (!plan) return null;
  const low = plan.entryZoneLow;
  const high = plan.entryZoneHigh;
  if (low !== null && high !== null && Number.isFinite(low) && Number.isFinite(high)) {
    return `${priceText(low)} – ${priceText(high)}`;
  }
  if (plan.entry !== null && Number.isFinite(plan.entry)) {
    return priceText(plan.entry);
  }
  if (low !== null && Number.isFinite(low)) return priceText(low);
  if (high !== null && Number.isFinite(high)) return priceText(high);
  return null;
}

export interface PlanView {
  strategy: string | null;
  stateLabel: string | null;
  entry: string | null;
  stop: string | null;
  targets: string[];
  riskReward: string | null;
  score: string | null;
  signalStatus: string | null;
  basis: string | null;
}

export function planFromDecision(
  decision: DecisionDetailResponse | null,
): PlanView | null {
  if (!decision) return null;
  const chain = Array.isArray(decision.summaryChain)
    ? decision.summaryChain
    : [];
  const swingPlan = decision.swing?.plan ?? null;
  const targets = chainTargets(chain);
  const fallbackTargets = Array.isArray(swingPlan?.targets)
    ? swingPlan.targets
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
        .map((value) => priceText(value))
    : [];
  const entry =
    chainValue(chain, [/entry/]) ?? swingZone(swingPlan) ?? null;
  const stop =
    chainValue(chain, [/stop/]) ??
    (swingPlan?.stop !== null &&
    swingPlan?.stop !== undefined &&
    Number.isFinite(swingPlan.stop)
      ? priceText(swingPlan.stop)
      : null);
  const riskReward =
    chainValue(chain, [/risk.*reward/, /reward/, /\brr\b/, /\br:r\b/]) ??
    (swingPlan?.riskReward !== null &&
    swingPlan?.riskReward !== undefined &&
    Number.isFinite(swingPlan.riskReward)
      ? ratioText(swingPlan.riskReward)
      : null);
  return {
    strategy:
      chainValue(chain, [/strategy/]) ?? decision.strategy ?? null,
    stateLabel: decision.stateLabel ?? decision.state ?? null,
    entry,
    stop,
    targets: targets.length > 0 ? targets : fallbackTargets,
    riskReward,
    score: chainValue(chain, [/\bscore\b/]) ?? numText(decision.score, 0),
    signalStatus:
      chainValue(chain, [/signal/, /status/, /state/]) ??
      decision.stateLabel ??
      null,
    basis: swingPlan?.basis ?? null,
  };
}

export function planFromBoardRow(row: BoardRow | null): PlanView | null {
  if (!row) return null;
  const targets = Array.isArray(row.targets)
    ? row.targets
        .filter((value) => typeof value === "number" && Number.isFinite(value))
        .map((value) => priceText(value))
    : [];
  return {
    strategy: row.strategy,
    stateLabel: row.stateLabel ?? row.state,
    entry: row.entry !== null && Number.isFinite(row.entry) ? priceText(row.entry) : null,
    stop: row.stop !== null && Number.isFinite(row.stop) ? priceText(row.stop) : null,
    targets,
    riskReward:
      row.riskReward !== null && Number.isFinite(row.riskReward)
        ? ratioText(row.riskReward)
        : null,
    score: numText(row.score, 0),
    signalStatus: row.stateLabel ?? row.state,
    basis: null,
  };
}

export function planFromOverviewStock(
  stock: IntelligenceStockSummary | null,
): PlanView | null {
  if (!stock) return null;
  const targets = Array.isArray(stock.targets)
    ? stock.targets
        .filter((value) => typeof value === "number" && Number.isFinite(value))
        .map((value) => priceText(value))
    : [];
  return {
    strategy: stock.strategy,
    stateLabel: stock.verdict,
    entry:
      stock.entry !== null && Number.isFinite(stock.entry)
        ? priceText(stock.entry)
        : null,
    stop:
      stock.stop !== null && Number.isFinite(stock.stop)
        ? priceText(stock.stop)
        : null,
    targets,
    riskReward:
      stock.riskReward !== null && Number.isFinite(stock.riskReward)
        ? ratioText(stock.riskReward)
        : null,
    score: numText(stock.score, 0),
    signalStatus: stock.verdict,
    basis: null,
  };
}

export function hasPlanLevels(plan: PlanView | null): boolean {
  if (!plan) return false;
  return Boolean(
    plan.entry || plan.stop || plan.targets.length > 0 || plan.riskReward,
  );
}

/* ------------------------------------------------------------------ universe */

export type UniverseSource = "companies" | "board" | "both";

export interface UniverseEntry {
  symbol: string;
  name: string;
  sector: string;
  source: UniverseSource;
}

/**
 * Searchable universe for company lookup. Active equities from `/api/companies`
 * (falling back to all companies if none are marked active) are merged with
 * `/api/intelligence/board` rows. No symbols are invented.
 */
export function buildUniverse(
  companies: CompaniesResponse | null,
  board: DecisionBoardResponse | null,
): UniverseEntry[] {
  const map = new Map<string, UniverseEntry>();
  const add = (
    rawSymbol: string,
    rawName: string | null | undefined,
    rawSector: string | null | undefined,
    source: "companies" | "board",
  ): void => {
    const symbol = normalizeSymbol(rawSymbol);
    if (!symbol) return;
    const name = (rawName ?? "").trim() || "Unknown name";
    const sector = (rawSector ?? "").trim() || "Unknown sector";
    const existing = map.get(symbol);
    if (!existing) {
      map.set(symbol, { symbol, name, sector, source });
      return;
    }
    map.set(symbol, {
      symbol,
      name: existing.name === "Unknown name" ? name : existing.name,
      sector: existing.sector === "Unknown sector" ? sector : existing.sector,
      source: existing.source === source ? source : "both",
    });
  };

  const companyList = Array.isArray(companies?.companies)
    ? companies.companies
    : [];
  const activeEquities = companyList.filter(
    (company) =>
      company.instrumentType === "Equity" && company.status === "active",
  );
  const chosen = activeEquities.length > 0 ? activeEquities : companyList;
  for (const company of chosen) {
    add(company.symbol, company.name, company.sector, "companies");
  }
  const boardRows = Array.isArray(board?.rows) ? board.rows : [];
  for (const row of boardRows) {
    add(row.symbol, row.name, row.sector, "board");
  }
  return [...map.values()].sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function searchUniverse(
  entries: UniverseEntry[],
  query: string,
  limit = 12,
): UniverseEntry[] {
  const needle = query.trim().toUpperCase();
  if (!needle) return [];
  const ranked: Array<{ entry: UniverseEntry; rank: number }> = [];
  for (const entry of entries) {
    const symbol = entry.symbol.toUpperCase();
    const name = entry.name.toUpperCase();
    let rank = -1;
    if (symbol === needle) rank = 0;
    else if (symbol.startsWith(needle)) rank = 1;
    else if (name.startsWith(needle)) rank = 2;
    else if (symbol.includes(needle)) rank = 3;
    else if (name.includes(needle)) rank = 4;
    else if (entry.sector.toUpperCase().includes(needle)) rank = 5;
    if (rank >= 0) ranked.push({ entry, rank });
  }
  ranked.sort(
    (a, b) =>
      a.rank - b.rank || a.entry.symbol.localeCompare(b.entry.symbol),
  );
  return ranked.slice(0, limit).map((item) => item.entry);
}

/* ------------------------------------------------------------------ navigation */

export function navigatePath(
  path: string,
  onNavigate?: (path: string) => void,
): void {
  const clean = path.trim().replace(/^#/, "");
  if (!clean) return;
  if (onNavigate) {
    onNavigate(clean);
    return;
  }
  if (typeof window !== "undefined") {
    window.location.hash = `#${clean}`;
  }
}

export function journalPath(
  symbol: string,
  journalLink?: string | null,
): string {
  const raw = (journalLink ?? "").trim();
  if (raw) return raw.replace(/^#/, "");
  return `/journal?symbol=${encodeURIComponent(symbol)}`;
}
