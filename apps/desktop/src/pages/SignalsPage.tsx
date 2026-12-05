import { useEffect, useMemo, useState } from "react";
import {
  detectTradeSetups,
  type TradeSetup,
} from "@stock/analytics";
import { api, formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  EmptyState,
  Notice,
  Spinner,
} from "../components/ui";
import type {
  CandlesResponse,
  CompaniesResponse,
  Company,
  ScreenerResponse,
} from "../types";

type SignalFilter = "all" | "buy" | "sell" | "high";

interface SignalCard {
  symbol: string;
  name: string;
  sector: string;
  price: number | null;
  changePercent: number | null;
  score: number | null;
  rating: string | null;
  trend: string | null;
  rsiZone: string | null;
  macdState: string | null;
  pattern: string | null;
  setup: TradeSetup;
}

/** How many positive and risk names to consider, so both tabs have cards. */
const PER_SIDE = 8;

/** Best setup per side for one symbol, so the board can show both directions. */
function bestSetups(setups: TradeSetup[]): TradeSetup[] {
  const pick = (side: "buy" | "sell") =>
    setups
      .filter((setup) => setup.side === side)
      .sort(
        (a, b) =>
          b.confidence - a.confidence || b.riskReward - a.riskReward,
      )[0];
  return [pick("buy"), pick("sell")].filter(
    (setup): setup is TradeSetup => Boolean(setup),
  );
}

export function SignalsPage({
  onOpenSymbol,
}: {
  onOpenSymbol: (symbol: string) => void;
}) {
  const screener = useApi<ScreenerResponse>("/api/screener");
  const companies = useApi<CompaniesResponse>("/api/companies");
  const [cards, setCards] = useState<SignalCard[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<SignalFilter>("all");
  const [query, setQuery] = useState("");

  const latestSession = useMemo(
    () =>
      (screener.data?.rows ?? []).reduce(
        (latest, row) => (row.to && row.to > latest ? row.to : latest),
        "",
      ),
    [screener.data],
  );

  const companyBySymbol = useMemo(() => {
    const map = new Map<string, Company>();
    for (const company of companies.data?.companies ?? []) {
      map.set(company.symbol.toUpperCase(), company);
    }
    return map;
  }, [companies.data]);

  const candidates = useMemo(() => {
    const cutoff = latestSession
      ? Date.parse(latestSession) - 7 * 86_400_000
      : null;
    const eligible = (screener.data?.rows ?? []).filter((row) => {
      if (
        row.signalScore === null ||
        row.observations < 60 ||
        row.lastClose === null
      ) {
        return false;
      }
      // A card must represent a name that traded recently, with enough
      // turnover to matter, and an active equity — not a suspended or
      // debenture row.
      if (
        !row.to ||
        cutoff === null ||
        Date.parse(row.to) < cutoff
      ) {
        return false;
      }
      if ((row.turnover5d ?? 0) / 5 < 200_000) return false;
      const company = companyBySymbol.get(row.symbol.toUpperCase());
      return (
        company?.status === "active" &&
        company.instrumentType === "Equity"
      );
    });
    const positive = [...eligible]
      .sort(
        (a, b) =>
          (b.signalScore ?? 0) - (a.signalScore ?? 0) ||
          (b.turnover5d ?? 0) - (a.turnover5d ?? 0),
      )
      .filter((row) => (row.signalScore ?? 0) > 0.1)
      .slice(0, PER_SIDE);
    const risk = [...eligible]
      .sort(
        (a, b) =>
          (a.signalScore ?? 0) - (b.signalScore ?? 0) ||
          (b.turnover5d ?? 0) - (a.turnover5d ?? 0),
      )
      .filter((row) => (row.signalScore ?? 0) < -0.1)
      .slice(0, PER_SIDE);
    const seen = new Set<string>();
    return [...positive, ...risk].filter((row) => {
      if (seen.has(row.symbol)) return false;
      seen.add(row.symbol);
      return true;
    });
  }, [screener.data, companyBySymbol, latestSession]);

  useEffect(() => {
    if (candidates.length === 0) {
      setCards([]);
      return;
    }
    let cancelled = false;
    let failures = 0;
    const from = latestSession
      ? new Date(Date.parse(latestSession) - 3 * 365 * 86_400_000)
          .toISOString()
          .slice(0, 10)
      : null;
    setLoading(true);
    setError(null);

    Promise.all(
      candidates.map(async (row): Promise<SignalCard[]> => {
        try {
          const candles = await api<CandlesResponse>(
            `/api/candles?symbol=${encodeURIComponent(row.symbol)}${
              from ? `&from=${from}` : ""
            }`,
          );
          const company = companyBySymbol.get(row.symbol.toUpperCase());
          const wantedSide = row.signalRating?.includes("bullish")
            ? "buy"
            : row.signalRating?.includes("bearish")
              ? "sell"
              : null;
          const setupList = bestSetups(
            detectTradeSetups(candles.candles.slice(-600), {
              symbol: row.symbol,
              limit: 40,
            }),
          ).filter((setup) => !wantedSide || setup.side === wantedSide);
          return setupList.map((setup) => ({
            symbol: row.symbol,
            name: company?.name ?? row.symbol,
            sector: company?.sector ?? "",
            price: row.lastClose,
            changePercent: row.changePercent ?? null,
            score: row.signalScore,
            rating: row.signalRating,
            trend: row.trend,
            rsiZone: row.rsiZone,
            macdState: row.macdState,
            pattern: row.patterns[0]?.name ?? null,
            setup,
          }));
        } catch {
          failures += 1;
          return [];
        }
      }),
    )
      .then((groups) => {
        if (cancelled) return;
        setCards(
          groups.flat().sort(
            (a, b) =>
              b.setup.confidence - a.setup.confidence ||
              (b.score ?? 0) - (a.score ?? 0),
          ),
        );
        if (failures === candidates.length) {
          setError(
            "Could not load the daily candles for any candidate symbol.",
          );
        }
      })
      .catch((cause: unknown) => {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : String(cause));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [candidates, companyBySymbol, latestSession]);

  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return cards.filter((card) => {
      const sideOk =
        filter === "all" ||
        (filter === "buy" && card.setup.side === "buy") ||
        (filter === "sell" && card.setup.side === "sell") ||
        (filter === "high" && card.setup.confidence >= 70);
      return (
        sideOk &&
        (needle === "" ||
          card.symbol.includes(needle) ||
          card.name.toUpperCase().includes(needle))
      );
    });
  }, [cards, filter, query]);

  if (screener.error) {
    return <Notice tone="error">{screener.error}</Notice>;
  }
  if (companies.error) {
    return <Notice tone="error">{companies.error}</Notice>;
  }
  if (!screener.data || !companies.data || (loading && cards.length === 0)) {
    return <Spinner label="Building signal cards from the daily candles" />;
  }

  const counts = {
    all: cards.length,
    buy: cards.filter((card) => card.setup.side === "buy").length,
    sell: cards.filter((card) => card.setup.side === "sell").length,
    high: cards.filter((card) => card.setup.confidence >= 70).length,
  };

  return (
    <div className="stack signals-page">
      <section className="pro-summary" aria-label="Signal card summary">
        <div className="pro-summary-copy">
          <span className="pro-eyebrow">
            Signal cards · EOD {latestSession || "—"}
          </span>
          <p className="pro-summary-line">
            {counts.all} rule-based setups on liquid names ·{" "}
            <strong className="tone-up">{counts.buy} positive</strong> ·{" "}
            <strong className="tone-down">{counts.sell} risk</strong> ·{" "}
            {counts.high} high confidence
          </p>
          <p className="pro-summary-meta">
            The strongest setup per side, with entry, stop and two targets.
            Geometric levels from stored end-of-day candles, not advice.
          </p>
        </div>
        <div className="pro-summary-badges">
          <Badge tone="neutral">EOD {latestSession || "—"}</Badge>
          <button
            type="button"
            className="button button-small"
            onClick={screener.reload}
            disabled={loading}
          >
            {loading ? "Building…" : "Refresh"}
          </button>
        </div>
      </section>

      <section className="pro-controls" aria-label="Signal card filters">
        <div className="chip-row" role="group" aria-label="Signal filter">
          {(
            [
              { value: "all", label: "All", count: counts.all },
              { value: "buy", label: "Positive", count: counts.buy },
              { value: "sell", label: "Risk", count: counts.sell },
              { value: "high", label: "High confidence", count: counts.high },
            ] as Array<{ value: SignalFilter; label: string; count: number }>
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              className={`chip ${filter === item.value ? "chip-on" : ""}`}
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
            >
              {item.label}
              <span className="chip-count">{item.count}</span>
            </button>
          ))}
        </div>
        <div className="pro-control-row">
          <label className="pro-search">
            <span className="visually-hidden">Search</span>
            <input
              type="search"
              value={query}
              placeholder="Search symbol or company…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>
      </section>

      {error && <Notice tone="warn">{error}</Notice>}

      {filtered.length === 0 ? (
        <EmptyState
          title={
            loading ? "Building cards…" : "No cards pass this filter right now"
          }
        />
      ) : (
        <div className="signal-card-grid">
          {filtered.map((card) => (
            <SignalCardView
              key={`${card.symbol}-${card.setup.side}`}
              card={card}
              onOpen={() => onOpenSymbol(card.symbol)}
            />
          ))}
        </div>
      )}

      <details className="pro-about">
        <summary>How to read these cards · rule-based, not advice</summary>
        <p>
          These are geometric setups computed from stored end-of-day candles.
          Risk cards are exit or study material — NEPSE delivery has no general
          short leg. Confidence ranks the rule, not the probability of profit.
          Entry, stop and targets are reference levels, not recommendations.
        </p>
      </details>
    </div>
  );
}

/** Target distance from entry — geometry, not a forecast. */
function bandLabel(setup: TradeSetup): string {
  const targetPct = (target: number) =>
    ((target - setup.entry) / setup.entry) * 100;
  const format = (value: number) =>
    `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
  const first = setup.targets[0];
  const second = setup.targets[1];
  if (first === undefined) return "—";
  return second === undefined
    ? format(targetPct(first))
    : `${format(targetPct(first))} → ${format(targetPct(second))}`;
}

function SignalCardView({
  card,
  onOpen,
}: {
  card: SignalCard;
  onOpen: () => void;
}) {
  const { setup } = card;
  const confidenceTone =
    setup.confidence >= 70 ? "good" : setup.confidence >= 50 ? "warn" : "neutral";
  const change = card.changePercent;
  return (
    <article
      className={`signal-card ${
        setup.side === "buy" ? "signal-card-buy" : "signal-card-risk"
      }`}
    >
      <header className="signal-card-head">
        <span className="signal-avatar">
          {card.symbol.slice(0, 2).toUpperCase()}
        </span>
        <div className="signal-identity">
          <button type="button" className="linklike" onClick={onOpen}>
            <strong>{card.symbol}</strong>
          </button>
          <span className="muted tiny">
            {card.name}
            {card.sector ? ` · ${card.sector}` : ""}
          </span>
        </div>
        <div className="signal-price-block">
          <strong className="signal-price">
            {card.price === null ? "—" : formatNumber(card.price)}
          </strong>
          <span
            className={`small ${
              (change ?? 0) >= 0 ? "tone-up" : "tone-down"
            }`}
          >
            {change === null
              ? ""
              : `${change > 0 ? "+" : ""}${change.toFixed(2)}%`}
          </span>
        </div>
      </header>

      <div className="signal-card-badges">
        <Badge tone={setup.side === "buy" ? "good" : "bad"}>
          {setup.side === "buy" ? "Positive" : "Risk"}
        </Badge>
        <Badge tone={confidenceTone}>{setup.confidence} conf</Badge>
        {card.score !== null && (
          <Badge
            tone="neutral"
            title="Signal tally (−100 to 100); not a probability"
          >
            Score {Math.round(card.score * 100)}
          </Badge>
        )}
      </div>

      <div className="signal-setup">
        <strong>{setup.label}</strong>
        <span className="muted tiny">
          {setup.status} · {setup.system.replaceAll("-", " ")} · band{" "}
          {bandLabel(setup)}%
        </span>
      </div>

      <div className="signal-levels">
        <div>
          <span>Entry</span>
          <strong>{formatNumber(setup.entry)}</strong>
        </div>
        <div>
          <span>Stop</span>
          <strong>{formatNumber(setup.stop)}</strong>
        </div>
        <div>
          <span>T1</span>
          <strong>{formatNumber(setup.targets[0] ?? setup.entry)}</strong>
        </div>
        <div>
          <span>T2</span>
          <strong>
            {setup.targets[1] === undefined
              ? "—"
              : formatNumber(setup.targets[1])}
          </strong>
        </div>
      </div>

      {(card.trend ||
        (card.rsiZone && card.rsiZone !== "neutral") ||
        card.macdState ||
        card.pattern) && (
        <div className="signal-tags">
          {card.trend && (
            <span className="signal-tag">{card.trend} trend</span>
          )}
          {card.rsiZone && card.rsiZone !== "neutral" && (
            <span className="signal-tag">RSI {card.rsiZone}</span>
          )}
          {card.macdState && (
            <span className="signal-tag">MACD {card.macdState}</span>
          )}
          {card.pattern && <span className="signal-tag">{card.pattern}</span>}
        </div>
      )}

      <footer className="signal-card-foot">
        <span>
          R:R <strong>{setup.riskReward.toFixed(1)}×</strong> · risk/share{" "}
          <strong>{formatNumber(setup.riskPerShare)}</strong>
        </span>
        <button type="button" className="button button-small" onClick={onOpen}>
          Open chart
        </button>
      </footer>

      {setup.reasons.length > 0 && (
        <details className="signal-notes">
          <summary>Setup notes</summary>
          <ul>
            {setup.reasons.slice(0, 4).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}
