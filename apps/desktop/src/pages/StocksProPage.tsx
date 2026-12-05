import { useMemo, useState } from "react";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  Card,
  EmptyState,
  Notice,
  Spinner,
  Tabs,
} from "../components/ui";
import type {
  StocksProCard,
  StocksProGroup,
  StocksProResponse,
} from "../types";

type GroupFilter = StocksProGroup | "all";
type SortMode = "default" | "az" | "za";

function signed(value: number | null, digits = 2): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

function trendLabel(trend: StocksProCard["trend"]): string {
  if (trend === "up") return "Rising";
  if (trend === "down") return "Falling";
  if (trend === "sideways") return "Sideways";
  return "—";
}


export function StocksProPage({
  onOpenSymbol,
}: {
  onOpenSymbol: (symbol: string) => void;
}) {
  const state = useApi<StocksProResponse>("/api/stocks-pro");
  const [sector, setSector] = useState("all");
  const [group, setGroup] = useState<GroupFilter>("all");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("default");

  const data = state.data;
  const cards = data?.cards ?? [];

  const sectorCards = useMemo(
    () =>
      sector === "all"
        ? cards
        : cards.filter((card) => card.sector === sector),
    [cards, sector],
  );
  const counts = useMemo(
    () => ({
      all: sectorCards.length,
      positive: sectorCards.filter((card) => card.group === "positive").length,
      mixed: sectorCards.filter((card) => card.group === "mixed").length,
      risk: sectorCards.filter((card) => card.group === "risk").length,
    }),
    [sectorCards],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    const rows = sectorCards.filter(
      (card) =>
        (group === "all" || card.group === group) &&
        (needle === "" ||
          card.symbol.includes(needle) ||
          card.name.toUpperCase().includes(needle) ||
          card.sector.toUpperCase().includes(needle)),
    );
    if (sort === "az") return [...rows].sort((a, b) => a.symbol.localeCompare(b.symbol));
    if (sort === "za") return [...rows].sort((a, b) => b.symbol.localeCompare(a.symbol));
    return rows;
  }, [sectorCards, group, query, sort]);
  const leaders = useMemo(
    () =>
      [...sectorCards]
        .sort(
          (a, b) =>
            (b.changePercent ?? -Infinity) -
              (a.changePercent ?? -Infinity) || b.score - a.score,
        )
        .slice(0, 5),
    [sectorCards],
  );

  if (state.error) {
    return (
      <Card title="Stocks Pro" subtitle="The full signal board across the market">
        <Notice tone="error">
          {state.error}
          <button type="button" className="linklike" onClick={state.reload}>
            Try again
          </button>
        </Notice>
      </Card>
    );
  }
  if (!data) {
    return <Spinner label="Building the market board" />;
  }

  const leading = data.intelligence.leading;
  const weakening = data.intelligence.weakening;

  return (
    <div className="stack stocks-pro">
      <Card
        title="Stocks Pro"
        subtitle="One transparent card per liquid active equity: the detected setup, its levels, and where the rest of the market is moving."
        action={
          <div className="row">
            <Badge tone="neutral">EOD {data.latestSession ?? "—"}</Badge>
            <Badge tone="info">{data.total} stocks</Badge>
          </div>
        }
      >
        <div className="pro-intel">
          <div className="pro-intel-copy">
            <span className="pro-intel-kicker">Market intelligence</span>
            <p>
              {leading ? (
                <>
                  <strong>{leading.sector}</strong> is leading with an average
                  move of <strong>{signed(leading.avgChange)}</strong> across{" "}
                  {leading.count} stocks.
                </>
              ) : (
                "No sector has a usable average move in this snapshot."
              )}{" "}
              {weakening ? (
                <>
                  <strong>{weakening.sector}</strong> is weakest at{" "}
                  <strong>{signed(weakening.avgChange)}</strong>.
                </>
              ) : null}
            </p>
          </div>
          <div className="pro-intel-badges">
            {leading && (
              <Badge tone="good">
                {leading.sector} ({leading.count})
              </Badge>
            )}
            {weakening && (
              <Badge tone="bad">
                {weakening.sector} ({weakening.count})
              </Badge>
            )}
          </div>
        </div>

        <div className="pro-sector-strip" role="group" aria-label="Sector">
          <button
            type="button"
            className={`pro-sector ${sector === "all" ? "pro-sector-active" : ""}`}
            onClick={() => setSector("all")}
          >
            <strong>All sectors</strong>
            <span className="muted tiny">{data.total} stocks</span>
          </button>
          {data.sectors.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`pro-sector ${
                sector === item.name ? "pro-sector-active" : ""
              }`}
              onClick={() => setSector(item.name)}
            >
              <strong>{item.name}</strong>
              <span
                className={
                  (item.avgChange ?? 0) >= 0 ? "tone-up tiny" : "tone-down tiny"
                }
              >
                {signed(item.avgChange)}
                {item.avgVolumeRatio !== null
                  ? ` · ${item.avgVolumeRatio.toFixed(1)}× vol`
                  : ""}
              </span>
            </button>
          ))}
        </div>

        {data.sectors.length > 0 && (
          <div className="pro-sector-leaders">
            <span className="pro-leaders-title">Sector leaders</span>
            {data.sectors.slice(0, 6).map((item) => (
              <div className="pro-sector-leader" key={item.name}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <strong>{item.name}</strong>
                  <span
                    className={
                      (item.avgChange ?? 0) >= 0
                        ? "tone-up tiny"
                        : "tone-down tiny"
                    }
                  >
                    {signed(item.avgChange)}
                  </span>
                </div>
                <em>
                  {item.leaders.map((leader) => leader.symbol).join(" · ")}
                </em>
              </div>
            ))}
          </div>
        )}

        <div className="pro-toolbar">
          <label className="pro-search">
            <span className="visually-hidden">Search</span>
            <input
              type="search"
              value={query}
              placeholder="Search symbol, company or sector…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <select
            className="pro-sort"
            value={sort}
            aria-label="Sort stocks"
            onChange={(event) => setSort(event.target.value as SortMode)}
          >
            <option value="default">Sort: Default</option>
            <option value="az">Sort: A–Z</option>
            <option value="za">Sort: Z–A</option>
          </select>
        </div>

        <Tabs<GroupFilter>
          label="Signal group"
          value={group}
          onChange={setGroup}
          items={[
            { value: "all", label: "All", count: counts.all },
            { value: "positive", label: "Positive", count: counts.positive },
            { value: "mixed", label: "Mixed", count: counts.mixed },
            { value: "risk", label: "Risk", count: counts.risk },
          ]}
        />

        <div className="pro-legend">
          <span><i className="pro-dot pro-dot-up" /> Positive — setup leans bullish</span>
          <span><i className="pro-dot pro-dot-flat" /> Mixed — no clear direction</span>
          <span><i className="pro-dot pro-dot-down" /> Risk — setup leans bearish</span>
        </div>

        {leaders.length > 0 && (
          <div className="pro-leaders">
            <span className="pro-leaders-title">Leading companies</span>
            {leaders.map((card) => (
              <button
                key={card.symbol}
                type="button"
                className="pro-leader"
                onClick={() => onOpenSymbol(card.symbol)}
              >
                <strong>{card.symbol}</strong>
                <span
                  className={
                    (card.changePercent ?? 0) >= 0
                      ? "tone-up"
                      : "tone-down"
                  }
                >
                  {signed(card.changePercent)}
                </span>
                <em>{card.score}</em>
              </button>
            ))}
          </div>
        )}

        {filtered.length === 0 ? (
          <EmptyState title="No stocks match these filters" />
        ) : (
          <div className="pro-grid">
            {filtered.map((card) => (
              <StocksProCardView
                key={card.symbol}
                card={card}
                onOpen={() => onOpenSymbol(card.symbol)}
              />
            ))}
          </div>
        )}

        <Notice tone="info">
          Signals are a transparent tally of technical rules and detected
          setups on stored end-of-day prices — not an AI prediction, not
          personalised advice, and not an instruction to trade. “Indicative
          range” is the distance from entry to the setup targets; reference
          levels without a setup are an ATR volatility band.
        </Notice>
      </Card>
    </div>
  );
}

function StocksProCardView({
  card,
  onOpen,
}: {
  card: StocksProCard;
  onOpen: () => void;
}) {
  const setup = card.setup;
  const groupTone: "good" | "bad" | "warn" =
    card.group === "positive" ? "good" : card.group === "risk" ? "bad" : "warn";
  const confidenceTone =
    setup?.confidence === "High"
      ? "good"
      : setup?.confidence === "Medium"
        ? "warn"
        : "neutral";
  return (
    <article className="pro-card">
      <header className="pro-card-head">
        <div className="pro-card-title">
          <button type="button" className="linklike pro-symbol" onClick={onOpen}>
            {card.symbol}
          </button>
          <span className="pro-name">{card.name}</span>
        </div>
        <div className="pro-price-block">
          <strong>{card.price === null ? "—" : formatNumber(card.price)}</strong>
          <span
            className={
              (card.changePercent ?? 0) >= 0 ? "tone-up small" : "tone-down small"
            }
          >
            {signed(card.changePercent)}
          </span>
        </div>
      </header>

      <div className="pro-ohlc">
        <span>H <strong>{card.high === null ? "—" : formatNumber(card.high)}</strong></span>
        <span>L <strong>{card.low === null ? "—" : formatNumber(card.low)}</strong></span>
        <span>Prev <strong>{card.previousClose === null ? "—" : formatNumber(card.previousClose)}</strong></span>
        <span>Vol <strong>{card.volume === null ? "—" : card.volume.toLocaleString("en-US")}</strong></span>
      </div>

      <div className="pro-badges">
        <Badge tone="neutral">{card.sector}</Badge>
        <Badge tone={card.trend === "up" ? "good" : card.trend === "down" ? "bad" : "neutral"}>
          {trendLabel(card.trend)}
        </Badge>
        <Badge tone={groupTone}>
          {card.group === "positive" ? "Positive" : card.group === "risk" ? "Risk" : "Mixed"}
        </Badge>
      </div>

      <div className="pro-signal-row">
        <span className="pro-signal-label">Signal</span>
        <div className="pro-signal-track">
          <i
            style={{ width: `${Math.max(0, Math.min(100, card.score))}%` }}
            className={
              card.group === "positive"
                ? "pro-bar-positive"
                : card.group === "risk"
                  ? "pro-bar-risk"
                  : "pro-bar-mixed"
            }
          />
        </div>
        <strong>{card.score}</strong>
      </div>

      <div className="pro-meta">
        <div>
          <span>Signal type</span>
          <strong>{setup?.system ?? "Context"}</strong>
        </div>
        <div>
          <span>Horizon</span>
          <strong>{setup?.horizon ?? "—"}</strong>
        </div>
        <div>
          <span>Target range</span>
          <strong>
            {setup?.indicativeLow != null && setup?.indicativeHigh != null
              ? `${setup.indicativeLow.toFixed(1)}%–${setup.indicativeHigh.toFixed(1)}%`
              : card.atrPercent != null
                ? `${card.atrPercent.toFixed(1)}% ATR`
                : "—"}
          </strong>
        </div>
      </div>

      <div className="pro-scenarios">
        {card.scenarios.map((scenario) => (
          <div className="pro-scenario" key={scenario.label}>
            <i className={`pro-scenario-stripe pro-stripe-${scenario.tone}`} />
            <span>{scenario.label}</span>
            <strong>{formatNumber(scenario.price)}</strong>
            <em
              className={
                scenario.tone === "up"
                  ? "tone-up"
                  : scenario.tone === "down"
                    ? "tone-down"
                    : "muted"
              }
            >
              {signed(scenario.diffPercent)}
            </em>
          </div>
        ))}
      </div>

      <div className="pro-foot">
        <span>
          {setup
            ? `Risk/unit ${formatNumber(setup.riskPerShare)}`
            : `ATR ${card.atrPercent === null ? "—" : `${card.atrPercent.toFixed(1)}%`}`}
        </span>
        {setup && (
          <>
            <span>R:R <strong>{setup.riskReward?.toFixed(1) ?? "—"}×</strong></span>
            <Badge tone={confidenceTone}>{setup.confidence} confidence</Badge>
          </>
        )}
      </div>

      <div className="pro-tags">
        {card.tags.map((tag) => (
          <span className="pro-tag" key={tag}>{tag}</span>
        ))}
      </div>

      <button type="button" className="linklike pro-open" onClick={onOpen}>
        Open chart →
      </button>
    </article>
  );
}
