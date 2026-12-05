import { useMemo } from "react";
import {
  TECHNICAL_SCREENS,
  keyLevelBreakouts,
  summarizeScreens,
} from "@stock/analytics";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import { Icon } from "../components/icons";
import { Badge, Notice, Spinner } from "../components/ui";
import type {
  CompaniesResponse,
  IndicesResponse,
  ScreenerResponse,
} from "../types";

interface Tile {
  title: string;
  description: string;
  path: string;
  icon: keyof typeof Icon;
  count?: number;
  tone?: "up" | "down";
}

interface TileGroup {
  title: string;
  tiles: Tile[];
}

export function MobileHomePage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const screener = useApi<ScreenerResponse>("/api/screener");
  const indices = useApi<IndicesResponse>("/api/indices");
  const companies = useApi<CompaniesResponse>("/api/companies");

  const rows = screener.data?.rows ?? [];
  const index =
    indices.data?.indices.find(
      (item) => !item.isSector && item.symbol === "NEPSE",
    ) ??
    indices.data?.indices.find((item) => !item.isSector) ??
    null;

  const activeEquity = useMemo(() => {
    const symbols = new Set<string>();
    for (const company of companies.data?.companies ?? []) {
      if (company.status === "active" && company.instrumentType === "Equity") {
        symbols.add(company.symbol.toUpperCase());
      }
    }
    return symbols;
  }, [companies.data]);

  const stats = useMemo(() => {
    const levels = keyLevelBreakouts(rows);
    const screens = summarizeScreens(rows);
    const byId = new Map(screens.map((screen) => [screen.id, screen.count]));
    // Each badge uses the same predicate as the list its tile opens.
    const nearHigh = rows.filter(
      (row) =>
        activeEquity.has(row.symbol.toUpperCase()) &&
        (row.position52w ?? -1) >= 90,
    ).length;
    return {
      levels: levels.resistance.length + levels.support.length,
      screens: TECHNICAL_SCREENS.length,
      nearHigh,
      rsiOversold: byId.get("rsi-oversold") ?? 0,
      bullishCandle: byId.get("bullish-candle-pattern") ?? 0,
      aboveAll: byId.get("above-all-mas") ?? 0,
      breakouts: byId.get("momentum-breakout") ?? 0,
    };
  }, [rows, activeEquity]);

  if (screener.error) {
    return (
      <div className="mobile-home">
        <Notice tone="error">{screener.error}</Notice>
      </div>
    );
  }
  if (!screener.data) {
    return <Spinner label="Opening the dashboard" />;
  }

  const groups: TileGroup[] = [
    {
      title: "Signals & setups",
      tiles: [
        {
          title: "Stocks Pro",
          description: "Full signal board and market leaders",
          path: "/stocks-pro",
          icon: "Alert",
        },
        {
          title: "Technical screens",
          description: "Fifteen daily rule-based screens",
          path: "/screens",
          icon: "Screener",
          count: stats.screens,
        },
        {
          title: "Key levels",
          description: "Resistance breakouts and support breakdowns",
          path: "/key-levels",
          icon: "ArrowUp",
          count: stats.levels,
        },
        {
          title: "Breakout stocks",
          description: "20-session high on heavy volume",
          path: "/screens/momentum-breakout",
          icon: "Candles",
          count: stats.breakouts,
          tone: "up",
        },
      ],
    },
    {
      title: "Market",
      tiles: [
        {
          title: "Market overview",
          description: "Breadth, sectors and movers",
          path: "/market",
          icon: "Market",
        },
        {
          title: "Sectors",
          description: "Volume and strength by sector",
          path: "/sectors",
          icon: "Companies",
        },
        {
          title: "Floorsheet & brokers",
          description: "Bulk trades and broker flow",
          path: "/floorsheet",
          icon: "Data",
        },
        {
          title: "IPO, events & news",
          description: "Issues, payouts and dates",
          path: "/events",
          icon: "Clock",
        },
      ],
    },
    {
      title: "Screens",
      tiles: [
        {
          title: "52-week high",
          description: "Top 10% of the 52-week range",
          path: "/screener/near-high",
          icon: "ArrowUp",
          count: stats.nearHigh,
          tone: "up",
        },
        {
          title: "RSI oversold",
          description: "RSI 14 below 30",
          path: "/screens/rsi-oversold",
          icon: "Sigma",
          count: stats.rsiOversold,
        },
        {
          title: "Above all averages",
          description: "Above SMA 20, 50 and 200",
          path: "/screens/above-all-mas",
          icon: "Screener",
          count: stats.aboveAll,
          tone: "up",
        },
        {
          title: "Bullish candle",
          description: "A bullish pattern on the last session",
          path: "/screens/bullish-candle-pattern",
          icon: "Candles",
          count: stats.bullishCandle,
          tone: "up",
        },
        {
          title: "RRG Studio",
          description: "Sector and stock rotation map",
          path: "/rrg",
          icon: "Sigma",
        },
        {
          title: "Sector rotation",
          description: "Ranked sector strength and momentum",
          path: "/sector-rotation",
          icon: "Companies",
        },
      ],
    },
    {
      title: "Your tools",
      tiles: [
        {
          title: "Watchlist",
          description: "Saved stocks and returns",
          path: "/watchlist",
          icon: "Watchlist",
        },
        {
          title: "Portfolio",
          description: "Holdings, cost and P&L",
          path: "/portfolio",
          icon: "Portfolio",
        },
        {
          title: "Data pack",
          description: "Snapshot version and session",
          path: "/data",
          icon: "Data",
        },
        {
          title: "Explore",
          description: "Every feature in one index",
          path: "/explore",
          icon: "Search",
        },
      ],
    },
  ];

  return (
    <div className="mobile-home">
      <section className="mobile-index-card" aria-label="NEPSE index">
        <div className="mobile-index-main">
          <span className="mobile-index-name">{index?.name ?? "NEPSE"}</span>
          <strong className="mobile-index-value">
            {index?.value == null ? "—" : formatNumber(index.value)}
          </strong>
        </div>
        <div className="mobile-index-side">
          <span
            className={`mobile-index-change ${
              (index?.changePercent ?? 0) >= 0 ? "tone-up" : "tone-down"
            }`}
          >
            {index?.changePercent == null
              ? "—"
              : `${index.changePercent > 0 ? "+" : ""}${index.changePercent.toFixed(2)}%`}
          </span>
          <span className="mobile-index-points muted">
            {index?.change == null
              ? ""
              : `${index.change > 0 ? "+" : ""}${index.change.toFixed(2)} pts`}
          </span>
        </div>
        <Badge tone="neutral">EOD</Badge>
      </section>

      <p className="mobile-home-caption muted">
        {rows.length.toLocaleString()} companies · end-of-day research
      </p>

      {groups.map((group) => (
        <section className="mobile-tile-group" key={group.title}>
          <h2 className="mobile-tile-group-title">
            <span className="mobile-tile-dot" />
            {group.title}
            <span className="mobile-tile-group-count">{group.tiles.length}</span>
          </h2>
          <div className="mobile-tile-grid">
            {group.tiles.map((tile) => {
              const TileIcon = Icon[tile.icon];
              return (
                <button
                  key={`${group.title}-${tile.title}`}
                  type="button"
                  className="mobile-tile"
                  onClick={() => onNavigate(tile.path)}
                >
                  <span className="mobile-tile-icon">
                    <TileIcon />
                  </span>
                  {tile.count !== undefined && (
                    <span
                      className={`mobile-tile-count ${
                        tile.tone === "up"
                          ? "tone-up"
                          : tile.tone === "down"
                            ? "tone-down"
                            : ""
                      }`}
                    >
                      {tile.count}
                    </span>
                  )}
                  <strong className="mobile-tile-title">{tile.title}</strong>
                  <span className="mobile-tile-desc">{tile.description}</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}

      <Notice tone="info">
        Everything here reads the offline data pack. Prices are the last
        completed session, never a live tape; the Live market page is the only
        unofficial live view.
      </Notice>
    </div>
  );
}
