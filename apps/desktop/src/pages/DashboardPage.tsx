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
import { nptDate } from "../lib";
import type {
  CompaniesResponse,
  IndicesResponse,
  IposResponse,
  Meta,
  ScreenerResponse,
} from "../types";

const MOBILE_SHELL =
  typeof window !== "undefined" &&
  Boolean((window as { __nepseMobileShell?: boolean }).__nepseMobileShell);

interface Tile {
  title: string;
  description: string;
  path: string;
  icon: keyof typeof Icon;
  count?: number;
  tone?: "up" | "down" | "flat";
  /** The one action the dashboard wants a new client to take. */
  primary?: boolean;
}

interface TileGroup {
  title: string;
  subtitle: string;
  tiles: Tile[];
}

function signed(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function changeClass(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "tone-flat";
  }
  return value > 0 ? "tone-up" : value < 0 ? "tone-down" : "tone-flat";
}

function TileButton({
  tile,
  onNavigate,
}: {
  tile: Tile;
  onNavigate: (path: string) => void;
}) {
  const TileIcon = Icon[tile.icon];
  return (
    <button
      type="button"
      className={`dash-tile ${tile.primary ? "dash-tile-primary" : ""}`}
      onClick={() => onNavigate(tile.path)}
    >
      <span className="dash-tile-icon">
        <TileIcon />
      </span>
      {tile.count !== undefined && (
        <span
          className={`dash-tile-count ${
            tile.tone ? `tone-${tile.tone}` : ""
          }`}
        >
          {tile.count.toLocaleString("en-US")}
        </span>
      )}
      <strong className="dash-tile-title">{tile.title}</strong>
      <span className="dash-tile-desc">{tile.description}</span>
      {tile.primary && (
        <span className="dash-tile-cta">
          Open <span aria-hidden="true">→</span>
        </span>
      )}
    </button>
  );
}

function TileGroupSection({
  group,
  onNavigate,
}: {
  group: TileGroup;
  onNavigate: (path: string) => void;
}) {
  return (
    <section className="dash-group" aria-labelledby={`dash-${group.title}`}>
      <header className="dash-group-head">
        <h2 className="dash-group-title" id={`dash-${group.title}`}>
          <span className="dash-group-dot" aria-hidden="true" />
          {group.title}
        </h2>
        <span className="dash-group-count">{group.tiles.length}</span>
        <p className="dash-group-sub">{group.subtitle}</p>
      </header>
      <div className="dash-tile-grid">
        {group.tiles.map((tile) => (
          <TileButton
            key={`${group.title}-${tile.title}`}
            tile={tile}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </section>
  );
}

export function DashboardPage({
  meta,
  alertsUnread = 0,
  onNavigate,
}: {
  meta: Meta | null;
  alertsUnread?: number;
  onNavigate: (path: string) => void;
}) {
  const screener = useApi<ScreenerResponse>("/api/screener");
  const indices = useApi<IndicesResponse>("/api/indices");
  const companies = useApi<CompaniesResponse>("/api/companies");
  const ipos = useApi<IposResponse>("/api/ipos");
  const watchlist = useApi<{ symbols: string[] }>("/api/watchlist");

  const rows = screener.data?.rows ?? [];
  const companyList = companies.data?.companies ?? [];
  const companyBySymbol = useMemo(
    () =>
      new Map(
        companyList.map((company) => [company.symbol.toUpperCase(), company]),
      ),
    [companyList],
  );

  const marketIndices = useMemo(() => {
    const all = indices.data?.indices ?? [];
    const national = all.filter((item) => !item.isSector);
    const sectors = all.filter((item) => item.isSector);
    return [...national, ...sectors].slice(0, 6);
  }, [indices.data]);

  const index =
    marketIndices.find((item) => item.symbol === "NEPSE") ??
    marketIndices[0] ??
    null;

  const activeEquity = useMemo(() => {
    const symbols = new Set<string>();
    for (const company of companyList) {
      if (company.status === "active" && company.instrumentType === "Equity") {
        symbols.add(company.symbol.toUpperCase());
      }
    }
    return symbols;
  }, [companyList]);

  const latestSession = useMemo(() => {
    const fromMeta = nptDate(meta?.dataState.lastAsOf);
    if (fromMeta) return fromMeta;
    const fromRows = rows.reduce(
      (latest, row) => (row.to && row.to > latest ? row.to : latest),
      "",
    );
    return fromRows || null;
  }, [meta?.dataState.lastAsOf, rows]);

  const stats = useMemo(() => {
    const activeRows = rows.filter((row) =>
      activeEquity.has(row.symbol.toUpperCase()),
    );
    const traded = activeRows.filter(
      (row) =>
        row.changePercent !== null &&
        (latestSession === null || row.to === latestSession),
    );
    const up = traded.filter((row) => (row.changePercent ?? 0) > 0).length;
    const down = traded.filter((row) => (row.changePercent ?? 0) < 0).length;
    const flat = traded.length - up - down;

    const bySector = new Map<
      string,
      { sum: number; count: number }
    >();
    for (const row of traded) {
      const sector = companyBySymbol.get(row.symbol.toUpperCase())?.sector;
      if (!sector) continue;
      const bucket = bySector.get(sector) ?? { sum: 0, count: 0 };
      bucket.sum += row.changePercent ?? 0;
      bucket.count += 1;
      bySector.set(sector, bucket);
    }
    const sectorMoves = [...bySector.entries()]
      .filter(([, bucket]) => bucket.count >= 3)
      .map(([sector, bucket]) => ({
        sector,
        avg: bucket.sum / bucket.count,
        count: bucket.count,
      }))
      .sort((a, b) => b.avg - a.avg);
    const leading = sectorMoves[0] ?? null;

    const above200Rows = traded.filter((row) => row.aboveSma200 !== null);
    const above200 = above200Rows.filter((row) => row.aboveSma200).length;
    const above200Percent =
      above200Rows.length > 0
        ? (above200 / above200Rows.length) * 100
        : null;

    const levels = keyLevelBreakouts(rows);
    const screens = summarizeScreens(rows);
    const byId = new Map(screens.map((screen) => [screen.id, screen.count]));
    const nearHigh = activeRows.filter(
      (row) => (row.position52w ?? -1) >= 90,
    ).length;
    const rsiOversold = byId.get("rsi-oversold") ?? 0;
    const bullishCandle = byId.get("bullish-candle-pattern") ?? 0;
    const aboveAll = byId.get("above-all-mas") ?? 0;
    const breakouts = byId.get("momentum-breakout") ?? 0;
    const positive = activeRows.filter((row) =>
      row.signalRating?.includes("bullish"),
    ).length;
    const risk = activeRows.filter((row) =>
      row.signalRating?.includes("bearish"),
    ).length;
    const patterns = activeRows.reduce(
      (total, row) =>
        total +
        (row.to === latestSession
          ? row.patterns.filter((pattern) => pattern.bias !== "neutral").length
          : 0),
      0,
    );
    const sectorCount = new Set(
      companyList
        .filter(
          (company) =>
            company.status === "active" && company.instrumentType === "Equity",
        )
        .map((company) => company.sector)
        .filter(Boolean),
    ).size;

    return {
      activeRows,
      traded,
      up,
      down,
      flat,
      leading,
      above200,
      above200Percent,
      levels: levels.resistance.length + levels.support.length,
      screens: TECHNICAL_SCREENS.length,
      nearHigh,
      rsiOversold,
      bullishCandle,
      aboveAll,
      breakouts,
      positive,
      risk,
      patterns,
      sectorCount,
    };
  }, [rows, activeEquity, companyBySymbol, companyList, latestSession]);

  const eventCount = ipos.data?.ipos.length ?? 0;
  const watchCount = watchlist.data?.symbols.length;

  if (screener.error && rows.length === 0) {
    return (
      <div className="dash">
        <Notice tone="error">{screener.error}</Notice>
      </div>
    );
  }
  if (!screener.data && screener.loading) {
    return <Spinner label="Opening the dashboard" />;
  }

  const groups: TileGroup[] = [
    {
      title: "Signals & screens",
      subtitle: "Rule-based setups, screens and levels from the last stored session.",
      tiles: [
        {
          title: "AI Intelligence",
          description: "Rule-based AI PRO read, top stocks, risk and learning",
          path: "/intelligence",
          icon: "Intelligence",
          primary: true,
        },
        {
          title: "Fundamental Engine",
          description: "15-module fundamentals, valuation, finder lists and rankings",
          path: "/intelligence/fundamental",
          icon: "Sigma",
        },
        {
          title: "Decision Board",
          description: "Six rule-based states, 12 scanner menus and swing setups",
          path: "/intelligence/decision",
          icon: "Alert",
        },
        {
          title: "Stocks Pro",
          description: "Full signal board and market leaders",
          path: "/stocks-pro",
          icon: "Alert",
          count: stats.activeRows.length,
        },
        {
          title: "Order flow",
          description: "EOD pressure proxy, large trades and corporate scanner",
          path: "/order-flow",
          icon: "Data",
        },
        {
          title: "Auto watchlists",
          description: "Best BUY/SELL, breakout, swing and sector lists",
          path: "/auto-watchlists",
          icon: "Watchlist",
        },
        {
          title: "Signals",
          description: "Entry, stop and targets on liquid names",
          path: "/signals",
          icon: "ArrowUp",
          count: stats.positive + stats.risk,
          tone: "up",
        },
        {
          title: "Technical screens",
          description: "Fifteen plain rules over the daily closes",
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
        ...(MOBILE_SHELL
          ? []
          : [
              {
                title: "Chart patterns",
                description: "W, M, head and shoulders, triangles and flags",
                path: "/chart-patterns",
                icon: "Candles" as const,
                count: stats.patterns,
              },
              {
                title: "Pattern library",
                description: "45 patterns with entry, stop and target",
                path: "/pattern-library",
                icon: "Candles" as const,
                count: stats.patterns,
              },
            ]),
        {
          title: "Quant screener",
          description: "Filter the stored universe by technical and risk rules",
          path: "/screener",
          icon: "Sigma",
        },
      ],
    },
    {
      title: "Market & sectors",
      subtitle: "Breadth, broker flow and where money is rotating.",
      tiles: [
        {
          title: "Market overview",
          description: "Breadth, movers, floorsheet and market news",
          path: "/market",
          icon: "Market",
        },
        {
          title: "Sectors",
          description: "Members, volume and trending names",
          path: "/sectors",
          icon: "Companies",
          count: stats.sectorCount,
        },
        {
          title: "Sector rotation",
          description: "Ranked strength, relative strength and momentum",
          path: "/sector-rotation",
          icon: "Companies",
        },
        {
          title: "RRG Studio",
          description: "Relative rotation map with trails and quadrants",
          path: "/rrg",
          icon: "Sigma",
        },
        {
          title: "Floorsheet & brokers",
          description: "Bulk trades, broker flow and accumulation",
          path: "/floorsheet",
          icon: "Data",
        },
        ...(MOBILE_SHELL
          ? []
          : [
              {
                title: "Live market",
                description: "Unofficial live LTP, clearly labelled",
                path: "/live",
                icon: "Clock" as const,
              },
            ]),
      ],
    },
    {
      title: "Events & research",
      subtitle: "Issues, fundamentals and the learning desk.",
      tiles: [
        {
          title: "IPO, events & news",
          description: "Issues, payouts, meetings and headlines",
          path: "/events",
          icon: "Clock",
          count: eventCount > 0 ? eventCount : undefined,
        },
        {
          title: "Fundamentals",
          description: "EPS, P/E, P/B, ROE, NPL and dividends",
          path: "/fundamentals",
          icon: "Sigma",
        },
        {
          title: "Companies",
          description: "Security master with charts and analytics",
          path: "/companies",
          icon: "Companies",
          count: companyList.length,
        },
        {
          title: "Learn",
          description: "Trading systems, patterns and indicator guides",
          path: "/learn",
          icon: "Candles",
        },
      ],
    },
  ];

  const moreTiles: Tile[] = [
    {
      title: "Watchlist",
      description: "Saved stocks with returns and risk",
      path: "/watchlist",
      icon: "Watchlist",
      count: watchCount,
    },
    {
      title: "Portfolio",
      description: "Local holdings, cost basis and P&L",
      path: "/portfolio",
      icon: "Portfolio",
    },
    {
      title: "Alerts",
      description: "Signal inbox and alert rules",
      path: "/alerts",
      icon: "Alert",
      count: alertsUnread > 0 ? alertsUnread : undefined,
      tone: alertsUnread > 0 ? "down" : undefined,
    },
    {
      title: "Journal",
      description: "Paper and real trades with R multiples",
      path: "/journal",
      icon: "Watchlist",
    },
    {
      title: "Data pack",
      description: latestSession
        ? `Snapshot through ${latestSession}`
        : "Coverage, source and updates",
      path: "/data",
      icon: "Data",
    },
    {
      title: "Settings",
      description: "Appearance, signal modes and editions",
      path: "/settings",
      icon: "Settings",
    },
  ];

  const breadthHint =
    stats.traded.length > 0
      ? `${stats.up} up · ${stats.down} down${
          stats.flat > 0 ? ` · ${stats.flat} flat` : ""
        }`
      : "no traded closes in this snapshot";

  return (
    <div className="dash">
      <section className="dash-index" aria-label="NEPSE indices">
        <div className="dash-index-lead">
          <span className="dash-index-name">{index?.name ?? "NEPSE"}</span>
          <strong className="dash-index-value">
            {index?.value == null ? "—" : formatNumber(index.value)}
          </strong>
          <span className={`dash-index-change ${changeClass(index?.changePercent)}`}>
            {index?.changePercent == null
              ? "—"
              : `${signed(index.changePercent)}${
                  index.change == null
                    ? ""
                    : ` · ${index.change > 0 ? "+" : ""}${index.change.toFixed(2)} pts`
                }`}
          </span>
        </div>
        {marketIndices.length > 1 && (
          <div className="dash-index-rail" role="list">
            {marketIndices.slice(1).map((item) => (
              <div className="dash-index-item" role="listitem" key={item.symbol}>
                <span>{item.name}</span>
                <strong>{item.value == null ? "—" : formatNumber(item.value)}</strong>
                <em className={changeClass(item.changePercent)}>
                  {signed(item.changePercent)}
                </em>
              </div>
            ))}
          </div>
        )}
        <Badge tone="info">EOD {latestSession ?? "—"}</Badge>
      </section>

      <section className="dash-hero" aria-labelledby="dash-hero-title">
        <div className="dash-hero-copy">
          <span className="dash-eyebrow">Market today · end-of-day</span>
          <h2 className="dash-hero-title" id="dash-hero-title">
            {stats.traded.length > 0
              ? `${stats.up} of ${stats.traded.length} active equities closed higher`
              : "Market breadth is unavailable in this snapshot"}
          </h2>
          <p className="dash-hero-sub">
            {stats.leading
              ? `${stats.leading.sector} led at ${signed(stats.leading.avg)}. `
              : ""}
            {stats.above200Percent !== null
              ? `${stats.above200Percent.toFixed(0)}% closed above their 200-day average. `
              : ""}
            Prices are the last completed session, never a live tape.
          </p>
          <div className="dash-hero-actions">
            <button
              type="button"
              className="button dash-primary"
              onClick={() => onNavigate("/stocks-pro")}
            >
              Open Stocks Pro
            </button>
            <button
              type="button"
              className="button button-ghost"
              onClick={() => onNavigate("/screens")}
            >
              Browse screens
            </button>
          </div>
        </div>
        <div className="dash-hero-stats">
          <div className="dash-stat">
            <span>Breadth</span>
            <strong className={changeClass(stats.up - stats.down)}>
              {stats.up} / {stats.down}
            </strong>
            <small>{breadthHint}</small>
          </div>
          <div className="dash-stat">
            <span>Above SMA 200</span>
            <strong>
              {stats.above200Percent === null
                ? "—"
                : `${stats.above200Percent.toFixed(0)}%`}
            </strong>
            <small>
              {stats.above200} of {stats.traded.length} traded names
            </small>
          </div>
          <div className="dash-stat">
            <span>Coverage</span>
            <strong>{stats.activeRows.length.toLocaleString("en-US")}</strong>
            <small>active equities · {stats.sectorCount} sectors</small>
          </div>
        </div>
      </section>

      {screener.error && (
        <Notice tone="warn">
          Dashboard counts could not be refreshed: {screener.error}
        </Notice>
      )}

      {groups.map((group) => (
        <TileGroupSection
          key={group.title}
          group={group}
          onNavigate={onNavigate}
        />
      ))}

      <details className="dash-more">
        <summary>
          <span className="dash-more-title">More tools</span>
          <span className="dash-more-sub">
            Watchlist, portfolio, alerts, journal and the data pack
          </span>
          <Icon.ChevronDown />
        </summary>
        <div className="dash-tile-grid">
          {moreTiles.map((tile) => (
            <TileButton key={tile.title} tile={tile} onNavigate={onNavigate} />
          ))}
        </div>
      </details>

      <Notice tone="info">
        Everything here reads stored end-of-day data. Analytics are derived
        mathematics, not advice or a forecast. The Live market page is the only
        unofficial live view and is labelled as such.
      </Notice>
    </div>
  );
}
