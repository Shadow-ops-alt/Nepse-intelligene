/**
 * Pure helpers for the Order Flow & Corporate Scanner page.
 *
 * Everything here is deterministic and derives only from stored EOD data,
 * floorsheet rows, the stored corporate-action ledger, company events and the
 * `/api/intelligence` contract. No live order-book, depth, bid/ask, holdings or
 * delivery data is invented.
 */
import type {
  BrokerFlow,
  BrokerFlowsResponse,
  FloorsheetResponse,
  FloorsheetTrade,
  Ipo,
  MutualFundNav,
} from "./types";
import type {
  CompanyEventRow,
  CorporateActionRecord,
  IntelligenceAlertItem,
  IntelligenceOverviewResponse,
  IntelligenceStockDetail,
} from "./orderflow/types";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

/** Same single-contract threshold as Floorsheet -> Bulk transactions. */
export const LARGE_TRADE_AMOUNT = 10_000_000; // Rs 1 crore
export const LARGE_TRADE_QUANTITY = 10_000;

/** Visible basis line required wherever the EOD order-flow proxy is shown. */
export const PRESSURE_BASIS_NOTE =
  "Derived from stored EOD candles/volume — not live order book or depth.";

/**
 * Contract wording for the EOD pressure proxy (INTELLIGENCE_CONTRACT.md,
 * required honesty rule 1). Kept as one constant so every surface states the
 * same derivation.
 */
export const PRESSURE_FORMULA =
  "Buy/sell pressure (0–100) and order imbalance (−100..+100 = buy − sell) are EOD proxies built from the last candle's close location in its high–low range, volume vs its 20-session average and turnover/price direction. They are not live order flow.";

export const SMART_MONEY_NOTE =
  "Rule-based footprint from stored-candle smart-money events and volume; no broker identity, live flow or order-book claims.";

export const BROKER_ACTIVITY_NOTE =
  "Aggregated from stored floorsheet trades for the symbol. Broker IDs are as published (names are not in the source). Not a live broker order feed.";

/* ------------------------------------------------------------------ */
/* Small formatting + error helpers                                    */
/* ------------------------------------------------------------------ */

export function isNotFoundError(error: string | null | undefined): boolean {
  return typeof error === "string" && error.trimStart().startsWith("404");
}

export function fixed(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatSigned(
  value: number | null | undefined,
  digits = 2,
  suffix = "",
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}${suffix}`;
}

export function compactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

export function nprCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `Rs ${compactNumber(value)}`;
}

export function clampPercent(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, value));
}

const NPT_OFFSET_MS = (5 * 60 + 45) * 60_000;

/** Today's calendar date in Nepal Time (YYYY-MM-DD). */
export function todayNpt(now: Date = new Date()): string {
  return new Date(now.getTime() + NPT_OFFSET_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). */
export function daysBetweenIso(from: string, to: string): number | null {
  const a = Date.parse(`${from.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${to.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

/** Extract an ISO calendar date (YYYY-MM-DD) from a stored date string. */
export function normalizeDatePart(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = String(value).match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

/** Humanise a camelCase / snake_case / kebab-case source token. */
export function humanizeToken(value: string): string {
  const spaced = value
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .trim();
  if (!spaced) return "Other";
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/* ------------------------------------------------------------------ */
/* Alert helpers                                                       */
/* ------------------------------------------------------------------ */

export interface AlertCategoryOption {
  id: IntelligenceAlertItem["category"];
  label: string;
}

export const ALERT_CATEGORIES: AlertCategoryOption[] = [
  { id: "order-flow", label: "Order flow" },
  { id: "signal", label: "Signal" },
  { id: "trade", label: "Trade" },
  { id: "risk", label: "Risk" },
  { id: "psychology", label: "Psychology" },
  { id: "corporate", label: "Corporate" },
  { id: "fundamental", label: "Fundamental" },
];

export function alertCategoryLabel(category: string): string {
  const found = ALERT_CATEGORIES.find((item) => item.id === category);
  return found ? found.label : humanizeToken(category);
}

export function alertTone(
  tone: IntelligenceAlertItem["tone"] | string | null | undefined,
): "good" | "warn" | "bad" | "info" | "neutral" {
  if (tone === "good" || tone === "warn" || tone === "bad" || tone === "info") {
    return tone;
  }
  return "neutral";
}

/** Group alerts by contract category, in the fixed display order. */
export function groupAlertsByCategory(
  alerts: readonly IntelligenceAlertItem[],
  filter: IntelligenceAlertItem["category"] | "all",
): Array<{ category: IntelligenceAlertItem["category"]; label: string; items: IntelligenceAlertItem[] }> {
  const filtered = filter === "all" ? alerts : alerts.filter((alert) => alert.category === filter);
  const groups: Array<{
    category: IntelligenceAlertItem["category"];
    label: string;
    items: IntelligenceAlertItem[];
  }> = [];
  for (const option of ALERT_CATEGORIES) {
    const items = filtered.filter((alert) => alert.category === option.id);
    if (items.length > 0) groups.push({ category: option.id, label: option.label, items });
  }
  // Unknown categories from a future backend still render, labelled as stored.
  const known = new Set(ALERT_CATEGORIES.map((item) => item.id as string));
  const extras = filtered.filter((alert) => !known.has(alert.category));
  if (extras.length > 0) {
    groups.push({
      category: extras[0]!.category,
      label: alertCategoryLabel(extras[0]!.category),
      items: extras,
    });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Floorsheet + broker activity (stored data)                          */
/* ------------------------------------------------------------------ */

export interface SymbolBrokerActivity {
  broker: string;
  buyQty: number;
  buyAmt: number;
  sellQty: number;
  sellAmt: number;
  netQty: number;
  netAmt: number;
  grossAmt: number;
}

export interface SymbolFloorsheetSummary {
  date: string | null;
  symbol: string;
  tradeCount: number;
  quantity: number;
  amount: number;
  vwap: number | null;
  maxTradeAmount: number;
  /** Contracts meeting the large-contract rule, sorted by amount desc. */
  largeTrades: FloorsheetTrade[];
  /** Every stored contract for the symbol on that day, sorted by amount desc. */
  trades: FloorsheetTrade[];
  brokerActivity: SymbolBrokerActivity[];
  topBuyer: SymbolBrokerActivity | null;
  topSeller: SymbolBrokerActivity | null;
}

export function isLargeContract(
  trade: Pick<FloorsheetTrade, "amount" | "quantity">,
): boolean {
  const amount = Number(trade.amount);
  const quantity = Number(trade.quantity);
  return (
    (Number.isFinite(amount) && amount >= LARGE_TRADE_AMOUNT) ||
    (Number.isFinite(quantity) && quantity >= LARGE_TRADE_QUANTITY)
  );
}

/**
 * Reduce one stored floorsheet day to the selected symbol's contracts and
 * broker activity. Returns null until the endpoint has loaded; returns a
 * zero-trade summary when the day loaded but has no rows for the symbol.
 */
export function computeSymbolFloorsheet(
  response: FloorsheetResponse | null | undefined,
  symbol: string,
): SymbolFloorsheetSummary | null {
  if (!response) return null;
  const wanted = symbol.trim().toUpperCase();
  if (!wanted) return null;

  const matching = (response.trades ?? []).filter(
    (trade) => String(trade.symbol ?? "").toUpperCase() === wanted,
  );
  const trades = [...matching].sort(
    (a, b) =>
      Number(b.amount) - Number(a.amount) || Number(b.quantity) - Number(a.quantity),
  );

  let quantity = 0;
  let amount = 0;
  const brokers = new Map<string, SymbolBrokerActivity>();
  const broker = (id: string): SymbolBrokerActivity => {
    let entry = brokers.get(id);
    if (!entry) {
      entry = {
        broker: id,
        buyQty: 0,
        buyAmt: 0,
        sellQty: 0,
        sellAmt: 0,
        netQty: 0,
        netAmt: 0,
        grossAmt: 0,
      };
      brokers.set(id, entry);
    }
    return entry;
  };

  for (const trade of trades) {
    const qty = Number(trade.quantity);
    const amt = Number(trade.amount);
    const safeQty = Number.isFinite(qty) ? qty : 0;
    const safeAmt = Number.isFinite(amt) ? amt : 0;
    quantity += safeQty;
    amount += safeAmt;

    const buyer = broker(String(trade.buyerBroker ?? "").trim() || "—");
    buyer.buyQty += safeQty;
    buyer.buyAmt += safeAmt;
    const seller = broker(String(trade.sellerBroker ?? "").trim() || "—");
    seller.sellQty += safeQty;
    seller.sellAmt += safeAmt;
  }

  const brokerActivity = [...brokers.values()].map((entry) => ({
    ...entry,
    netQty: entry.buyQty - entry.sellQty,
    netAmt: entry.buyAmt - entry.sellAmt,
    grossAmt: entry.buyAmt + entry.sellAmt,
  }));
  brokerActivity.sort((a, b) => b.grossAmt - a.grossAmt);

  const topBuyer =
    [...brokerActivity]
      .filter((entry) => entry.buyAmt > 0)
      .sort((a, b) => b.buyAmt - a.buyAmt)[0] ?? null;
  const topSeller =
    [...brokerActivity]
      .filter((entry) => entry.sellAmt > 0)
      .sort((a, b) => b.sellAmt - a.sellAmt)[0] ?? null;

  return {
    date: response.date ?? null,
    symbol: wanted,
    tradeCount: trades.length,
    quantity,
    amount,
    vwap: quantity > 0 ? amount / quantity : null,
    maxTradeAmount: trades[0] ? Number(trades[0].amount) || 0 : 0,
    largeTrades: trades.filter(isLargeContract),
    trades,
    brokerActivity,
    topBuyer,
    topSeller,
  };
}

export interface BrokerFlowsSummary {
  date: string | null;
  brokerCount: number;
  totalBuyAmt: number;
  totalSellAmt: number;
  totalNetAmt: number;
  topNetBuyer: BrokerFlow | null;
  topNetSeller: BrokerFlow | null;
}

/** Market-wide stored broker-flow totals for one date. */
export function summarizeBrokerFlows(
  response: BrokerFlowsResponse | null | undefined,
): BrokerFlowsSummary | null {
  if (!response) return null;
  const flows = response.flows ?? [];
  let totalBuyAmt = 0;
  let totalSellAmt = 0;
  for (const flow of flows) {
    if (Number.isFinite(flow.buyAmount)) totalBuyAmt += flow.buyAmount;
    if (Number.isFinite(flow.sellAmount)) totalSellAmt += flow.sellAmount;
  }
  const topNetBuyer =
    [...flows]
      .filter((flow) => Number(flow.netAmount) > 0)
      .sort((a, b) => Number(b.netAmount) - Number(a.netAmount))[0] ?? null;
  const topNetSeller =
    [...flows]
      .filter((flow) => Number(flow.netAmount) < 0)
      .sort((a, b) => Number(a.netAmount) - Number(b.netAmount))[0] ?? null;
  return {
    date: response.date ?? null,
    brokerCount: flows.length,
    totalBuyAmt,
    totalSellAmt,
    totalNetAmt: totalBuyAmt - totalSellAmt,
    topNetBuyer,
    topNetSeller,
  };
}

/* ------------------------------------------------------------------ */
/* Client systems matrix                                               */
/* ------------------------------------------------------------------ */

export type SystemStatus = "proxy" | "stored" | "unavailable";

export interface SystemMatrixRow {
  id: string;
  system: string;
  status: SystemStatus;
  /** Current read for the selected stock, falling back to market aggregate. */
  value: string;
  note: string;
}

export const SYSTEM_STATUS_LABEL: Record<SystemStatus, string> = {
  proxy: "Computed proxy",
  stored: "Stored data",
  unavailable: "Not in free feed",
};

export const SYSTEM_STATUS_TONE: Record<SystemStatus, "info" | "good" | "neutral"> = {
  proxy: "info",
  stored: "good",
  unavailable: "neutral",
};

/**
 * Transparent exhaustion heuristic: RSI(14) at an extreme, flagged stronger
 * with elevated volume. This is explicitly a rule-of-thumb, not an API field.
 */
export function exhaustionHeuristic(
  rsi: number | null | undefined,
  volumeRatio: number | null | undefined,
): string {
  if (rsi === null || rsi === undefined || !Number.isFinite(rsi)) return "—";
  const hot =
    volumeRatio !== null &&
    volumeRatio !== undefined &&
    Number.isFinite(volumeRatio) &&
    volumeRatio >= 1.5;
  const volumeText = hot ? `, volume ${volumeRatio.toFixed(2)}×` : "";
  if (rsi >= 70) return `Overbought watch — RSI ${rsi.toFixed(1)}${volumeText}`;
  if (rsi <= 30) return `Oversold watch — RSI ${rsi.toFixed(1)}${volumeText}`;
  return `No extreme — RSI ${rsi.toFixed(1)}`;
}

export interface SystemMatrixInput {
  overview: IntelligenceOverviewResponse | null;
  stock: IntelligenceStockDetail | null;
  floorsheet: SymbolFloorsheetSummary | null;
  /** Number of active alerts for the selected stock; null without a stock. */
  stockAlerts: number | null;
}

export function buildSystemsMatrix({
  overview,
  stock,
  floorsheet,
  stockAlerts,
}: SystemMatrixInput): SystemMatrixRow[] {
  const market = overview?.market ?? null;

  const buy = stock?.buyPressure ?? market?.buyPressure ?? null;
  const sell = stock?.sellPressure ?? market?.sellPressure ?? null;
  const pressureValue =
    buy === null && sell === null
      ? "—"
      : `Buy ${buy === null ? "—" : buy.toFixed(1)} · Sell ${sell === null ? "—" : sell.toFixed(1)}`;

  const imbalance = stock?.orderImbalance ?? market?.orderImbalance ?? null;
  const volumeSignal = market?.signals.find((signal) => /volume/i.test(signal.label));
  const volumeSpikeValue =
    stock && stock.volumeRatio !== null && stock.volumeRatio !== undefined
      ? `${stock.volumeRatio.toFixed(2)}× 20-session avg`
      : volumeSignal
        ? `${volumeSignal.value} (market signal)`
        : "—";

  const smartMoney = stock?.smartMoney ?? market?.smartMoney ?? null;

  const liquidityParts: string[] = [];
  if (stock && stock.volumeVsAverage !== null && stock.volumeVsAverage !== undefined) {
    liquidityParts.push(`Volume ${stock.volumeVsAverage.toFixed(2)}× avg`);
  }
  if (floorsheet) {
    if (floorsheet.tradeCount > 0) {
      liquidityParts.push(`${nprCompact(floorsheet.amount)} turnover`);
    } else if (floorsheet.date) {
      liquidityParts.push(`No floorsheet rows on ${floorsheet.date}`);
    }
  }
  const liquidityRisk = stock?.risk?.categories.find(
    (category) => category.key === "liquidity-supply",
  );
  if (liquidityRisk) {
    liquidityParts.push(
      liquidityRisk.level === "Unknown"
        ? "Liquidity risk unknown"
        : `Liquidity risk ${liquidityRisk.level}`,
    );
  }
  const liquidityValue =
    liquidityParts.length > 0
      ? liquidityParts.join(" · ")
      : stock
        ? "No stored volume/turnover input"
        : "Select a stock";

  let largeOrderValue = "Select a stock";
  if (stock || floorsheet) {
    const parts: string[] = [];
    if (stock) parts.push(`Intelligence flag: ${stock.largeTrade}`);
    if (floorsheet) {
      parts.push(
        floorsheet.tradeCount > 0
          ? `${floorsheet.largeTrades.length} large contract${floorsheet.largeTrades.length === 1 ? "" : "s"} of ${floorsheet.tradeCount}`
          : `No floorsheet trades on ${floorsheet.date ?? "latest stored session"}`,
      );
    }
    largeOrderValue = parts.join(" · ") || "—";
  }

  let bigTradeValue = "Select a stock";
  if (floorsheet) {
    if (floorsheet.tradeCount === 0) {
      bigTradeValue = `None — no stored trades on ${floorsheet.date ?? "latest session"}`;
    } else if (floorsheet.largeTrades.length > 0) {
      bigTradeValue = `${floorsheet.largeTrades.length} contract${floorsheet.largeTrades.length === 1 ? "" : "s"} · largest ${nprCompact(floorsheet.maxTradeAmount)}`;
    } else {
      bigTradeValue = `None ≥ threshold · largest ${nprCompact(floorsheet.maxTradeAmount)}`;
    }
  } else if (stock) {
    bigTradeValue = `Intelligence flag: ${stock.largeTrade} (floorsheet detail not loaded)`;
  }

  let brokerValue = "Select a stock";
  if (floorsheet) {
    if (floorsheet.tradeCount === 0) {
      brokerValue = "No stored floorsheet rows for this symbol";
    } else {
      const parts: string[] = [];
      if (floorsheet.topBuyer) {
        parts.push(
          `Top buyer #${floorsheet.topBuyer.broker} (${nprCompact(floorsheet.topBuyer.buyAmt)})`,
        );
      }
      if (floorsheet.topSeller) {
        parts.push(
          `Top seller #${floorsheet.topSeller.broker} (${nprCompact(floorsheet.topSeller.sellAmt)})`,
        );
      }
      brokerValue = parts.join(" · ") || "—";
    }
  }

  const alertCount = stock ? stockAlerts ?? 0 : overview ? overview.alerts.length : null;
  const alertValue = stock
    ? `${alertCount ?? 0} active alert${alertCount === 1 ? "" : "s"} for ${stock.symbol}`
    : alertCount !== null
      ? `${alertCount} active market alert${alertCount === 1 ? "" : "s"}`
      : "—";

  return [
    {
      id: "buy-sell-pressure",
      system: "Buy/Sell Pressure",
      status: "proxy",
      value: pressureValue,
      note: PRESSURE_FORMULA,
    },
    {
      id: "order-book-depth",
      system: "Order Book Depth",
      status: "unavailable",
      value: "Not available",
      note: "The free feed has no live order book or market depth; no depth figures are shown.",
    },
    {
      id: "order-imbalance",
      system: "Order Imbalance",
      status: "proxy",
      value:
        imbalance === null
          ? "—"
          : `${formatSigned(imbalance, 1)} (−100..+100)`,
      note: "Buy pressure minus sell pressure proxy on a −100..+100 scale; negative leans sell. Not live order flow.",
    },
    {
      id: "bid-ask-spread",
      system: "Bid-Ask Spread",
      status: "unavailable",
      value: "Not available",
      note: "No live best bid/ask is published in the free feed, so no spread is computed.",
    },
    {
      id: "volume-delta",
      system: "Volume Delta / Cumulative Delta",
      status: "unavailable",
      value:
        stock && stock.volumeVsAverage !== null && stock.volumeVsAverage !== undefined
          ? `Volume ${stock.volumeVsAverage.toFixed(2)}× avg (context only)`
          : "Not derivable",
      note: "EOD candles carry no trade-side aggressor and stored floorsheet rows have no buy/sell initiation flag. Cumulative delta cannot be derived honestly from the free feed.",
    },
    {
      id: "large-order-detection",
      system: "Large Order Detection",
      status: "stored",
      value: largeOrderValue,
      note: "Stored floorsheet single contracts ≥ Rs 1 crore or ≥ 10,000 units (same rule as Floorsheet → Bulk transactions). The intelligence flag is derived by the API from the symbol's stored trades.",
    },
    {
      id: "absorption-detection",
      system: "Absorption Detection",
      status: "unavailable",
      value: "Not available",
      note: "The intelligence contract exposes no absorption field. Coarse accumulation/distribution is listed separately and is not an order-book absorption measure.",
    },
    {
      id: "liquidity-zone",
      system: "Liquidity Zone",
      status: "stored",
      value: liquidityValue,
      note: "Computed from stored floorsheet turnover and EOD volume vs its average. Not live depth, an order-book zone or a liquidity pool.",
    },
    {
      id: "order-wall-detection",
      system: "Order Wall Detection",
      status: "unavailable",
      value: "Not available",
      note: "Requires live order-book levels; unavailable in the free feed.",
    },
    {
      id: "order-cancellation",
      system: "Order Cancellation",
      status: "unavailable",
      value: "Not available",
      note: "Requires live order messages and cancellation events; not published in the free feed.",
    },
    {
      id: "volume-spike",
      system: "Volume Spike",
      status: "proxy",
      value: volumeSpikeValue,
      note: "Last stored session's volume ÷ its 20-session average from EOD candles. A ratio above 1 is above average; it is not a forecast.",
    },
    {
      id: "smart-money-footprint",
      system: "Smart Money Footprint",
      status: "proxy",
      value: smartMoney ?? "—",
      note: SMART_MONEY_NOTE,
    },
    {
      id: "breakout-pressure",
      system: "Breakout Pressure",
      status: "proxy",
      value: stock?.breakout ?? "—",
      note: "Proximity to a confirmed breakout from stored EOD candles and volume (rule-based).",
    },
    {
      id: "exhaustion-detection",
      system: "Exhaustion Detection",
      status: "proxy",
      value: stock
        ? exhaustionHeuristic(stock.rsi, stock.volumeRatio)
        : "—",
      note: "Transparent heuristic only: RSI(14) ≥ 70 or ≤ 30 in the stored close series, flagged stronger when volume ≥ 1.5× its average. Not a dedicated exhaustion model.",
    },
    {
      id: "big-trade-detector",
      system: "Big Trade Detector",
      status: "stored",
      value: bigTradeValue,
      note: "Largest single contracts on the latest stored floorsheet session for the symbol. Single printed contracts only; an order filled in pieces will not appear as one.",
    },
    {
      id: "broker-activity",
      system: "Broker Activity",
      status: "stored",
      value: brokerValue,
      note: BROKER_ACTIVITY_NOTE,
    },
    {
      id: "accumulation-distribution",
      system: "Accumulation/Distribution Detector",
      status: "proxy",
      value: stock
        ? `Accumulation ${stock.accumulation} · Distribution ${stock.distribution}`
        : market
          ? `Market smart money: ${market.smartMoney}`
          : "—",
      note: "Rule-based EOD proxy from stored candle and volume evidence; not institutional holdings or fund flows.",
    },
    {
      id: "breakout-reversal-alert",
      system: "Breakout/Reversal Alert",
      status: "proxy",
      value: alertValue,
      note: "Conditions true in stored EOD data (signals, trade levels, order-flow proxies, risk, psychology). Not push notifications, live triggers or predictions.",
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Corporate actions, company events and IPO pipeline                  */
/* ------------------------------------------------------------------ */

export type CorporateKind =
  | "bonus"
  | "cash-dividend"
  | "right"
  | "agm"
  | "book-closure"
  | "other";

export type CorporateOrigin = "action" | "event";

export interface CorporateScanRow {
  id: string;
  origin: CorporateOrigin;
  symbol: string;
  company: string | null;
  kind: CorporateKind;
  typeLabel: string;
  /** Primary ISO date used for sorting and window filters. */
  date: string | null;
  dateLabel: string;
  exDate: string | null;
  recordDate: string | null;
  bookClosureDate: string | null;
  announcedAt: string | null;
  value: string | null;
  title: string;
  detail: string | null;
  notes: string | null;
  sourceUrl: string | null;
  basis: string;
  searchText: string;
}

export type CorporateFilterKind = "all" | CorporateKind | "ipo" | "fpo";

export const CORPORATE_KIND_LABEL: Record<CorporateKind, string> = {
  bonus: "Bonus share",
  "cash-dividend": "Cash dividend",
  right: "Right share",
  agm: "AGM / SGM",
  "book-closure": "Book closure",
  other: "Other action",
};

export const CORPORATE_FILTER_OPTIONS: Array<{
  value: CorporateFilterKind;
  label: string;
}> = [
  { value: "all", label: "All types" },
  { value: "bonus", label: "Bonus share" },
  { value: "cash-dividend", label: "Cash dividend" },
  { value: "right", label: "Right share" },
  { value: "agm", label: "AGM / SGM" },
  { value: "book-closure", label: "Book closure" },
  { value: "ipo", label: "IPO" },
  { value: "fpo", label: "FPO" },
  { value: "other", label: "Other" },
];

export type DateWindow = "all" | "upcoming" | "next30";

export const DATE_WINDOW_OPTIONS: Array<{ value: DateWindow; label: string }> = [
  { value: "all", label: "All dates" },
  { value: "upcoming", label: "Upcoming" },
  { value: "next30", label: "Next 30 days" },
];

export function matchesDateWindow(
  date: string | null,
  today: string,
  window: DateWindow,
): boolean {
  if (window === "all") return true;
  if (!date) return false;
  if (date < today) return false;
  if (window === "upcoming") return true;
  const days = daysBetweenIso(today, date);
  return days !== null && days >= 0 && days <= 30;
}

export function corporateKindForAction(type: string): CorporateKind {
  const key = type.toLowerCase().replace(/[^a-z]/g, "");
  if (key.includes("bonus")) return "bonus";
  if (key.includes("dividend")) return "cash-dividend";
  if (key.includes("right")) return "right";
  if (key.includes("agm") || key.includes("sgm")) return "agm";
  if (key.includes("bookclosure")) return "book-closure";
  return "other";
}

function actionValueText(
  action: CorporateActionRecord,
  kind: CorporateKind,
): string | null {
  const ratio = (action.ratio ?? "").trim();
  const numeric = action.value;
  const hasNumeric = typeof numeric === "number" && Number.isFinite(numeric);
  if (ratio) return ratio;
  if (!hasNumeric) return null;
  if (kind === "bonus" || kind === "cash-dividend" || kind === "right") {
    return `${numeric}%`;
  }
  return action.currency ? `${numeric} ${action.currency}` : String(numeric);
}

/** Parse a "Book closure: YYYY-MM-DD" fragment from stored event detail. */
export function bookClosureFromDetail(detail: string | null | undefined): string | null {
  if (!detail) return null;
  const match = detail.match(/book\s*clos(?:e|ure)(?:\s*date)?\s*[:\-]?\s*([^·;\n]*)/i);
  if (!match) return null;
  const date = match[1]?.match(/\d{4}-\d{2}-\d{2}/);
  return date ? date[0] : null;
}

export interface CorporateRowsInput {
  actions: readonly CorporateActionRecord[];
  events: readonly CompanyEventRow[];
  companiesBySymbol?: ReadonlyMap<string, string>;
}

export interface CorporateRowsResult {
  rows: CorporateScanRow[];
  /** Company events that are announcements/news, not corporate actions. */
  excludedEvents: number;
}

export function buildCorporateRows({
  actions,
  events,
  companiesBySymbol,
}: CorporateRowsInput): CorporateRowsResult {
  const rows: CorporateScanRow[] = [];
  const seen = new Set<string>();

  for (const action of actions) {
    const symbol = String(action.symbol ?? "").trim().toUpperCase();
    if (!symbol) continue;
    const kind = corporateKindForAction(action.type ?? "");
    const typeLabel =
      kind === "other" ? humanizeToken(action.type || "Other") : CORPORATE_KIND_LABEL[kind];
    const value = actionValueText(action, kind);
    const exDate = normalizeDatePart(action.exDate);
    const recordDate = normalizeDatePart(action.recordDate);
    const directBookClosure = normalizeDatePart(action.bookClosureDate);
    const notesBookClosure = directBookClosure
      ? null
      : bookClosureFromDetail(action.notes);
    const bookClosureDate = directBookClosure ?? notesBookClosure;
    const announcedAt = normalizeDatePart(action.announcedAt);
    const date = exDate ?? bookClosureDate ?? recordDate ?? announcedAt;
    const dateLabel = exDate
      ? "Ex-date"
      : bookClosureDate
        ? directBookClosure
          ? "Book closure"
          : "Book closure (from notes)"
        : recordDate
          ? "Record date"
          : announcedAt
            ? "Announced"
            : "Date not stored";
    const detail = action.notes?.trim() || null;
    const company = companiesBySymbol?.get(symbol) ?? null;
    const id = `action|${symbol}|${action.type ?? ""}|${date ?? ""}|${value ?? ""}`;
    if (seen.has(id)) continue;
    seen.add(id);
    rows.push({
      id,
      origin: "action",
      symbol,
      company,
      kind,
      typeLabel,
      date,
      dateLabel,
      exDate,
      recordDate,
      bookClosureDate,
      announcedAt,
      value,
      title: `${typeLabel}${value ? ` — ${value}` : ""}`,
      detail,
      notes: action.fiscalYear ? `FY ${action.fiscalYear}` : null,
      sourceUrl: action.sourceUrl ?? null,
      basis: "Stored corporate-actions ledger (unofficial public company pages)",
      searchText: `${symbol} ${company ?? ""} ${typeLabel} ${value ?? ""} ${detail ?? ""} ${action.fiscalYear ?? ""}`.toUpperCase(),
    });
  }

  let excludedEvents = 0;
  let eventIndex = 0;
  for (const event of events) {
    const type = String(event.type ?? "").toLowerCase();
    if (type !== "dividend" && type !== "agm" && type !== "rightshare") {
      excludedEvents += 1;
      continue;
    }
    const symbol = String(event.symbol ?? "").trim().toUpperCase();
    if (!symbol) continue;
    eventIndex += 1;
    const company = companiesBySymbol?.get(symbol) ?? null;
    const date = normalizeDatePart(event.date);
    const titleText = event.title?.trim() || humanizeToken(type);
    const detail = event.detail?.trim() || null;
    const bookClosureDate = bookClosureFromDetail(detail);
    const url = event.url ?? null;
    const notes = event.fiscalYear ? `FY ${event.fiscalYear}` : null;
    const classificationNote =
      event.classification && event.classification !== "VERIFIED"
        ? `${event.classification} source row`
        : null;

    let kind: CorporateKind;
    let typeLabel: string;
    let dateLabel: string;
    if (type === "rightshare") {
      kind = "right";
      typeLabel = CORPORATE_KIND_LABEL.right;
      dateLabel = "Event date";
    } else if (type === "agm") {
      kind = "agm";
      typeLabel = CORPORATE_KIND_LABEL.agm;
      dateLabel = "Meeting date";
    } else {
      const bonus = /bonus/i.test(titleText);
      const cash = /cash|dividend/i.test(titleText);
      if (bonus && !cash) {
        kind = "bonus";
        typeLabel = CORPORATE_KIND_LABEL.bonus;
      } else {
        kind = "cash-dividend";
        typeLabel = CORPORATE_KIND_LABEL["cash-dividend"];
      }
      dateLabel = "Announced";
    }

    const id = `event|${symbol}|${type}|${date ?? ""}|${titleText.toLowerCase()}|${eventIndex}`;
    const searchText =
      `${symbol} ${company ?? ""} ${typeLabel} ${titleText} ${detail ?? ""} ${event.fiscalYear ?? ""}`.toUpperCase();
    rows.push({
      id,
      origin: "event",
      symbol,
      company,
      kind,
      typeLabel,
      date,
      dateLabel,
      exDate: null,
      recordDate: null,
      bookClosureDate,
      announcedAt: null,
      value: null,
      title: titleText,
      detail,
      notes: [notes, classificationNote].filter(Boolean).join(" · ") || null,
      sourceUrl: url,
      basis: "Stored company event (ShareSansar company pages, company-events.csv)",
      searchText,
    });

    if (bookClosureDate) {
      rows.push({
        id: `${id}|bookclosure`,
        origin: "event",
        symbol,
        company,
        kind: "book-closure",
        typeLabel: CORPORATE_KIND_LABEL["book-closure"],
        date: bookClosureDate,
        dateLabel: "Book closure",
        exDate: null,
        recordDate: null,
        bookClosureDate,
        announcedAt: null,
        value: null,
        title: `Book closure for ${typeLabel.toLowerCase()} — ${titleText}`,
        detail,
        notes: [notes, classificationNote].filter(Boolean).join(" · ") || null,
        sourceUrl: url,
        basis:
          "Book-closure date parsed from stored company-event detail; shown only when the detail contains an ISO date",
        searchText: `${searchText} BOOK CLOSURE`.toUpperCase(),
      });
    }
  }

  rows.sort((a, b) => {
    if (a.date && b.date && a.date !== b.date) return b.date.localeCompare(a.date);
    if (a.date && !b.date) return -1;
    if (!a.date && b.date) return 1;
    return a.symbol.localeCompare(b.symbol) || a.typeLabel.localeCompare(b.typeLabel);
  });

  return { rows, excludedEvents };
}

/* ------------------------------------------------------------------ */
/* IPO pipeline                                                        */
/* ------------------------------------------------------------------ */

export type IpoStage = "open" | "upcoming" | "recent" | "closed" | "unknown";

export interface IpoScanRow {
  ipo: Ipo;
  stage: IpoStage;
  stageLabel: string;
  tone: "good" | "info" | "warn" | "neutral";
  open: string | null;
  close: string | null;
  days: number | null;
  searchText: string;
}

export const IPO_TYPE_LABEL: Record<string, string> = {
  ipo: "IPO",
  fpo: "FPO",
  right: "Right issue",
  mutualFund: "Mutual fund",
  debenture: "Debenture",
  auction: "Auction",
};

export function ipoTypeLabel(type: string): string {
  return IPO_TYPE_LABEL[type] ?? humanizeToken(type);
}

export function classifyIpoRow(ipo: Ipo, today: string): IpoScanRow {
  const open = normalizeDatePart(ipo.openDate);
  const close = normalizeDatePart(ipo.closeDate);
  const storedStatus = String(ipo.status ?? "").toLowerCase();
  let stage: IpoStage = "unknown";
  let stageLabel = "Date not stored";
  let days: number | null = null;

  if (open && open > today) {
    stage = "upcoming";
    days = daysBetweenIso(today, open);
    stageLabel = days === null ? "Upcoming" : `Upcoming · opens in ${days}d`;
  } else if (close) {
    if (close < today) {
      stage = "closed";
      stageLabel = "Closed";
    } else if (!open || open <= today) {
      stage = "open";
      days = daysBetweenIso(today, close);
      stageLabel = days === null ? "Open now" : `Open · closes in ${days}d`;
    }
  } else if (open) {
    if (open === today) {
      stage = "open";
      stageLabel = "Open now";
    } else {
      const since = daysBetweenIso(open, today);
      if (since !== null && since <= 14) {
        stage = "recent";
        stageLabel = "Opened ≤14 days ago · closing date not stored";
      } else {
        stage = "closed";
        stageLabel = "Closed (open date passed)";
      }
    }
  } else if (storedStatus === "closed") {
    stage = "closed";
    stageLabel = "Closed (as stored)";
  } else if (storedStatus === "open") {
    stage = "open";
    stageLabel = "Open (as stored)";
  } else if (storedStatus === "allotment") {
    stage = "recent";
    stageLabel = "Allotment stage (as stored)";
  } else if (storedStatus === "listed") {
    stage = "closed";
    stageLabel = "Listed (as stored)";
  } else if (storedStatus === "upcoming") {
    stageLabel = "Upcoming · date not stored";
  }

  const tone: IpoScanRow["tone"] =
    stage === "open"
      ? "good"
      : stage === "upcoming"
        ? "info"
        : stage === "recent"
          ? "warn"
          : "neutral";

  const searchText = [
    ipo.symbol,
    ipo.companyName,
    ipo.type,
    ipoTypeLabel(ipo.type),
    ipo.status,
    ipo.notes,
    stageLabel,
  ]
    .filter(Boolean)
    .join(" ")
    .toUpperCase();

  return { ipo, stage, stageLabel, tone, open, close, days, searchText };
}

export function ipoMatchesKindFilter(ipo: Ipo, filter: CorporateFilterKind): boolean {
  if (filter === "all") return true;
  if (filter === "ipo") return ipo.type === "ipo";
  if (filter === "fpo") return ipo.type === "fpo";
  if (filter === "right") return ipo.type === "right";
  if (filter === "other") {
    return ipo.type !== "ipo" && ipo.type !== "fpo" && ipo.type !== "right";
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Mutual fund NAV rows (no holdings exist in the free feed)           */
/* ------------------------------------------------------------------ */

export interface MutualFundRow {
  symbol: string;
  asOf: string | null;
  period: string | null;
  nav: number | null;
  navDaily: number | null;
  navWeekly: number | null;
  navMonthly: number | null;
  close: number | null;
  fundSize: number | null;
  premiumDiscountPercent: number | null;
  searchText: string;
}

export function buildMutualFundRows(funds: readonly MutualFundNav[]): MutualFundRow[] {
  return funds
    .map((fund) => {
      const metrics = fund.metrics ?? {};
      const metric = (key: string): number | null => {
        const entry = metrics[key];
        return entry && typeof entry.value === "number" && Number.isFinite(entry.value)
          ? entry.value
          : null;
      };
      const symbol = String(fund.symbol ?? "").trim().toUpperCase();
      return {
        symbol,
        asOf: normalizeDatePart(fund.asOf) ?? fund.asOf ?? null,
        period: fund.period ?? null,
        nav: metric("nav"),
        navDaily: metric("navDaily"),
        navWeekly: metric("navWeekly"),
        navMonthly: metric("navMonthly"),
        close: metric("close"),
        fundSize: metric("fundSize"),
        premiumDiscountPercent: metric("premiumDiscountPercent"),
        searchText: `${symbol} ${fund.asOf ?? ""} ${fund.period ?? ""}`.toUpperCase(),
      };
    })
    .filter((row) => row.symbol !== "")
    .sort((a, b) => a.symbol.localeCompare(b.symbol));
}
