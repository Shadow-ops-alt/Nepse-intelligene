import { useMemo, useState } from "react";
import { Badge, Tabs } from "../components/ui";
import { AlertsPanel } from "../orderflow/AlertsPanel";
import { CorporateScanner } from "../orderflow/CorporateScanner";
import { InstitutionalPanel } from "../orderflow/InstitutionalPanel";
import { MarketPanel } from "../orderflow/MarketPanel";
import { StockDetailPanel } from "../orderflow/StockDetailPanel";
import { isNotFoundError } from "../orderflow-intelligence";
import {
  useCorporateData,
  useMutualFunds,
  useOrderFlowData,
} from "../orderflow/useOrderFlowData";
import "../orderflow.css";

export type OrderFlowTab = "market" | "stock" | "alerts" | "corporate" | "funds";

const TAB_IDS: readonly OrderFlowTab[] = [
  "market",
  "stock",
  "alerts",
  "corporate",
  "funds",
];

function isOrderFlowTab(value: string): value is OrderFlowTab {
  return (TAB_IDS as readonly string[]).includes(value);
}

/**
 * Optional deep-link fallback for a future `#/order-flow` route:
 * `#/order-flow/stock/NABIL`, `#/order-flow/NABIL` or `#/order-flow/corporate`.
 */
function parseOrderFlowRoute(): { tab: OrderFlowTab | null; symbol: string } {
  if (typeof window === "undefined") return { tab: null, symbol: "" };
  const hash = window.location.hash.replace(/^#\/?/, "");
  const segments = hash
    .split("/")
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  if (segments[0] !== "order-flow") return { tab: null, symbol: "" };
  const second = segments[1] ?? "";
  if (isOrderFlowTab(second.toLowerCase())) {
    return {
      tab: second.toLowerCase() as OrderFlowTab,
      symbol: (segments[2] ?? "").trim().toUpperCase(),
    };
  }
  if (second) return { tab: "stock", symbol: second.trim().toUpperCase() };
  return { tab: null, symbol: "" };
}

export interface OrderFlowPageProps {
  /** Open a company profile (App passes its `openSymbol`); falls back to `#/company/<symbol>`. */
  onOpenSymbol?: (symbol: string) => void;
  initialSymbol?: string;
  initialTab?: OrderFlowTab;
}

/**
 * Order Flow & Corporate Scanner.
 *
 * Combines the rule-based `/api/intelligence` contract (EOD order-flow
 * proxies, risk, checklist, alerts) with stored floorsheet, broker-flows,
 * corporate-actions, IPO, company-event and mutual-fund NAV endpoints.
 * Missing inputs and unavailable endpoints are surfaced honestly; nothing is
 * mocked and no live order-book, depth, bid/ask or holdings data is claimed.
 */
export function OrderFlowPage({
  onOpenSymbol,
  initialSymbol,
  initialTab,
}: OrderFlowPageProps = {}) {
  const route = useMemo(() => parseOrderFlowRoute(), []);
  const startTab: OrderFlowTab = initialTab ?? route.tab ?? "market";
  const startSymbol = (initialSymbol ?? route.symbol ?? "").trim().toUpperCase();

  const [tab, setTab] = useState<OrderFlowTab>(startTab);
  const [visited, setVisited] = useState<Set<OrderFlowTab>>(
    () => new Set<OrderFlowTab>([startTab]),
  );
  const [symbol, setSymbol] = useState(startSymbol);

  const data = useOrderFlowData(symbol);
  const corporate = useCorporateData(visited.has("corporate"));
  const funds = useMutualFunds(visited.has("funds"));

  const go = (next: OrderFlowTab) => {
    setTab(next);
    setVisited((current) => {
      if (current.has(next)) return current;
      const updated = new Set(current);
      updated.add(next);
      return updated;
    });
  };

  const selectStock = (next: string) => {
    const code = next.trim().toUpperCase();
    if (!code) return;
    setSymbol(code);
    go("stock");
  };

  const openCompany = (next: string) => {
    if (onOpenSymbol) onOpenSymbol(next);
    else window.location.hash = `#/company/${encodeURIComponent(next)}`;
  };

  const stockAlerts = useMemo(() => {
    if (!symbol) return null;
    if (data.stockData) return data.stockData.alerts?.length ?? 0;
    if (data.overview.data) {
      return data.overview.data.alerts.filter(
        (alert) => alert.symbol?.toUpperCase() === symbol,
      ).length;
    }
    return null;
  }, [symbol, data.stockData, data.overview.data]);

  return (
    <div className="stack of-page">
      <section className="of-hero" aria-label="Order Flow and Corporate Scanner">
        <div className="of-hero-copy">
          <span className="of-eyebrow">
            Order flow & corporate scanner · AI Intelligence (rule-based)
          </span>
          <h2>Order-flow proxies, broker alerts, corporate actions and funds</h2>
          <p className="of-basis-line">
            Derived from stored EOD candles/volume — not live order book or
            depth.
          </p>
          <p className="muted small">
            Every value is a deterministic rule or a stored dataset (floorsheet,
            corporate-action ledger, issue pipeline, company events, fund NAVs).
            Missing inputs stay Unknown and are listed as unavailable — nothing
            is mocked. Rule-based, not advice.
          </p>
        </div>
        <div className="of-hero-badges">
          <Badge tone="info">Rule-based</Badge>
          <Badge tone="neutral">EOD only</Badge>
          {data.overview.data?.latestSession && (
            <Badge tone="neutral">Session {data.overview.data.latestSession}</Badge>
          )}
          {data.overview.error && isNotFoundError(data.overview.error) && (
            <Badge tone="warn">Intelligence API 404</Badge>
          )}
        </div>
      </section>

      <Tabs<OrderFlowTab>
        label="Order Flow sections"
        value={tab}
        onChange={go}
        items={[
          { value: "market", label: "Market & systems" },
          { value: "stock", label: "Stock detail" },
          {
            value: "alerts",
            label: "Alerts",
            count: data.overview.data?.alerts.length,
          },
          { value: "corporate", label: "Corporates & IPO" },
          { value: "funds", label: "Funds & ownership" },
        ]}
      />

      {tab === "market" && (
        <MarketPanel
          overview={data.overview}
          stock={data.stockData}
          floorsheet={data.symbolFloorsheet}
          stockAlerts={stockAlerts}
          onSelectStock={selectStock}
          onOpenAlerts={() => go("alerts")}
          onOpenStock={() => go("stock")}
        />
      )}

      {tab === "stock" && (
        <StockDetailPanel
          symbol={symbol}
          data={data}
          onSelectSymbol={selectStock}
          onOpenCompany={openCompany}
        />
      )}

      {tab === "alerts" && (
        <AlertsPanel overview={data.overview} onSelectStock={selectStock} />
      )}

      {tab === "corporate" && (
        <CorporateScanner
          actions={corporate.actions}
          ipos={corporate.ipos}
          events={corporate.events}
          companies={data.companies.data?.companies ?? []}
          onSelectStock={selectStock}
        />
      )}

      {tab === "funds" && (
        <InstitutionalPanel funds={funds} overview={data.overview} />
      )}
    </div>
  );
}
