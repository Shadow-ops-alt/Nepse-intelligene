import { useMemo, useState } from "react";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  EmptyState,
  Notice,
  Spinner,
} from "../components/ui";
import type {
  StocksProAi,
  StocksProCard,
  StocksProGroup,
  StocksProPhase,
  StocksProResponse,
} from "../types";

type GroupFilter = StocksProGroup | "all";
type SortMode = "default" | "az" | "za";

const PHASE_LABEL: Record<
  StocksProPhase,
  { label: string; icon: string; tone: "good" | "warn" | "bad" | "info" }
> = {
  ACCUMULATION: { label: "Accumulating", icon: "●", tone: "good" },
  EARLY_MARKUP: { label: "Breaking out", icon: "↑", tone: "info" },
  LATE_MARKUP: { label: "Late stage", icon: "⚠", tone: "warn" },
  DISTRIBUTION: { label: "Distributing", icon: "↓", tone: "bad" },
};

const AI_HINT = {
  signal:
    "The rule engine's overall read: Positive means the technical rules lean strong, Neutral means mixed, Negative means weak. It describes stored prices — not advice.",
  accumulation:
    "Whether price and volume look like quiet institutional buying: Strong = base plus rising participation, Moderate = some, Weak = little detected.",
  distribution:
    "Whether price and volume look like selling into strength: High = heavy distribution evidence, Medium = some, Low/None = little detected.",
  smartMoney:
    "Counts detected smart-money events (order blocks, liquidity sweeps, BOS/CHoCH, fair-value gaps) plus unusual volume. High means several independent rules agree.",
  breakout:
    "How close price is to a confirmed breakout: High = volume breakout or pressing the 52-week high on rising volume, Medium = above trend and approaching resistance, Low = no setup.",
  rsi: "RSI 14 on the last stored session. Above 70 is conventionally overbought, below 30 oversold.",
  pump: "Abnormal up-move or volume spike detected. Prices can reverse sharply — treat with caution.",
  dump: "Abnormal down-move or volume spike detected. Review the chart and fundamentals before acting.",
  support:
    "Price sits in the lower fifth of its 52-week range with weak momentum — a potential demand area, not a guarantee of support.",
  base: "Tight range with compressed ATR and small average moves. Bases can precede a breakout, but direction is not implied.",
} as const;

function signed(value: number | null, digits = 2): string {
  if (value === null) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(digits)}%`;
}

function groupLabel(group: StocksProGroup): string {
  if (group === "positive") return "Positive";
  if (group === "risk") return "Risk";
  return "Mixed";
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
      <Notice tone="error">
        {state.error}
        <button type="button" className="linklike" onClick={state.reload}>
          Try again
        </button>
      </Notice>
    );
  }
  if (!data) {
    return <Spinner label="Building the market board" />;
  }

  const leading = data.intelligence.leading;
  const weakening = data.intelligence.weakening;
  const activeSector = data.sectors.find((item) => item.name === sector);

  return (
    <div className="stack stocks-pro">
      <section className="pro-summary" aria-label="Signal board summary">
        <div className="pro-summary-copy">
          <span className="pro-eyebrow">
            Signal board · EOD {data.latestSession ?? "—"}
          </span>
          <p className="pro-summary-line">
            {leading ? (
              <>
                <strong>{leading.sector}</strong> leads at{" "}
                <strong className="tone-up">{signed(leading.avgChange)}</strong>
              </>
            ) : (
              "No sector has a usable average move in this snapshot"
            )}
            {weakening ? (
              <>
                {" · "}
                <strong>{weakening.sector}</strong> is weakest at{" "}
                <strong className="tone-down">{signed(weakening.avgChange)}</strong>
              </>
            ) : null}
          </p>
          <p className="pro-summary-meta">
            {data.total} liquid stocks · {counts.positive} positive ·{" "}
            {counts.mixed} mixed · {counts.risk} risk. Rule-based, not advice.
          </p>
        </div>
        <div className="pro-summary-badges">
          <Badge tone="neutral">EOD {data.latestSession ?? "—"}</Badge>
          <Badge tone="info">{data.total} stocks</Badge>
        </div>
      </section>

      <section className="pro-controls" aria-label="Signal board filters">
        <div className="chip-row" role="group" aria-label="Signal group">
          {(
            [
              { value: "all", label: "All", count: counts.all },
              { value: "positive", label: "Positive", count: counts.positive },
              { value: "mixed", label: "Mixed", count: counts.mixed },
              { value: "risk", label: "Risk", count: counts.risk },
            ] as Array<{ value: GroupFilter; label: string; count: number }>
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              className={`chip ${group === item.value ? "chip-on" : ""}`}
              aria-pressed={group === item.value}
              onClick={() => setGroup(item.value)}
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
              placeholder="Search symbol, company or sector…"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <details className="pro-sort-details">
            <summary>Sort</summary>
            <div className="pro-sort-body">
              <select
                value={sort}
                aria-label="Sort stocks"
                onChange={(event) => setSort(event.target.value as SortMode)}
              >
                <option value="default">Signal order</option>
                <option value="az">Symbol A–Z</option>
                <option value="za">Symbol Z–A</option>
              </select>
            </div>
          </details>
        </div>

        <div className="chip-row pro-sector-chips" role="group" aria-label="Sector">
          <button
            type="button"
            className={`chip ${sector === "all" ? "chip-on" : ""}`}
            aria-pressed={sector === "all"}
            onClick={() => setSector("all")}
          >
            All sectors
            <span className="chip-count">{data.total}</span>
          </button>
          {data.sectors.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`chip ${sector === item.name ? "chip-on" : ""}`}
              aria-pressed={sector === item.name}
              onClick={() => setSector(item.name)}
            >
              {item.name}
              <span
                className={
                  (item.avgChange ?? 0) >= 0
                    ? "chip-count tone-up"
                    : "chip-count tone-down"
                }
              >
                {signed(item.avgChange)}
              </span>
            </button>
          ))}
        </div>
      </section>

      <div className="pro-legend" aria-label="Signal legend">
        <span>
          <i className="pro-legend-dot pro-legend-dot-up" />
          <strong>Positive</strong> = signals lean strong
        </span>
        <span>
          <i className="pro-legend-dot pro-legend-dot-warn" />
          <strong>Mixed</strong> = no clear direction
        </span>
        <span>
          <i className="pro-legend-dot pro-legend-dot-down" />
          <strong>Risk</strong> = signals lean weak
        </span>
        <span className="pro-legend-note">
          Rule-based read of stored EOD data — not advice.
        </span>
      </div>

      {leaders.length > 0 && (
        <div className="pro-leader-row">
          <span className="pro-leaders-title">
            {activeSector ? `${activeSector.name} leaders` : "Leading today"}
          </span>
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
                  (card.changePercent ?? 0) >= 0 ? "tone-up" : "tone-down"
                }
              >
                {signed(card.changePercent)}
              </span>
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
              sectorStrength={
                data.sectors.find((item) => item.name === card.sector)?.strength
              }
              onOpen={() => onOpenSymbol(card.symbol)}
            />
          ))}
        </div>
      )}

      <details className="pro-about">
        <summary>How to read this board · rule-based, not advice</summary>
        <p>
          Signals are a transparent tally of technical rules and detected
          setups on stored end-of-day prices — not an AI prediction, not
          personalised advice, and not an instruction to trade. “Target band”
          is the distance from entry to the setup targets; reference levels
          without a setup are an ATR volatility band. Confidence ranks the
          rule, not the probability of profit.
        </p>
      </details>
    </div>
  );
}

function sectorStrengthLabel(strength: number | undefined): {
  label: string;
  tone: "good" | "warn" | "bad" | "info";
} | null {
  if (strength === undefined) return null;
  if (strength >= 70) return { label: "Strong", tone: "good" };
  if (strength >= 50) return { label: "Rising", tone: "info" };
  if (strength >= 35) return { label: "Neutral", tone: "warn" };
  if (strength >= 20) return { label: "Weak", tone: "warn" };
  return { label: "Bearish", tone: "bad" };
}

function AiPill({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone: "good" | "warn" | "bad" | "neutral" | "info";
  hint: string;
}) {
  return (
    <span className={`ai-pill ai-pill-${tone}`} title={hint}>
      <span>{label}</span>
      <strong>{value}</strong>
    </span>
  );
}

function aiPills(ai: StocksProAi) {
  const pills: Array<{
    key: string;
    label: string;
    value: string;
    tone: "good" | "warn" | "bad" | "neutral" | "info";
    hint: string;
  }> = [
    {
      key: "signal",
      label: "Rule signal",
      value: ai.signal,
      tone:
        ai.signal === "Positive"
          ? "good"
          : ai.signal === "Negative"
            ? "bad"
            : "warn",
      hint: AI_HINT.signal,
    },
    {
      key: "accumulation",
      label: "Accumulation",
      value: ai.accumulation,
      tone:
        ai.accumulation === "Strong"
          ? "good"
          : ai.accumulation === "Moderate"
            ? "warn"
            : "neutral",
      hint: AI_HINT.accumulation,
    },
    {
      key: "distribution",
      label: "Distribution",
      value: ai.distribution,
      tone:
        ai.distribution === "High"
          ? "bad"
          : ai.distribution === "Medium"
            ? "warn"
            : ai.distribution === "Low"
              ? "good"
              : "neutral",
      hint: AI_HINT.distribution,
    },
    {
      key: "smart",
      label: "Smart money",
      value: ai.smartMoney,
      tone:
        ai.smartMoney === "High"
          ? "warn"
          : ai.smartMoney === "Medium"
            ? "warn"
            : ai.smartMoney === "Low"
              ? "good"
              : "neutral",
      hint: AI_HINT.smartMoney,
    },
    {
      key: "breakout",
      label: "Breakout",
      value: ai.breakout,
      tone:
        ai.breakout === "High"
          ? "good"
          : ai.breakout === "Medium"
            ? "warn"
            : "neutral",
      hint: AI_HINT.breakout,
    },
    {
      key: "rsi",
      label: "RSI",
      value: ai.rsi === null ? "—" : ai.rsi.toFixed(1),
      tone:
        ai.rsi !== null && ai.rsi > 70
          ? "bad"
          : ai.rsi !== null && ai.rsi < 30
            ? "good"
            : "info",
      hint: AI_HINT.rsi,
    },
  ];
  if (ai.pump) {
    pills.push({
      key: "pump",
      label: "⚠ PUMP",
      value: "Detected",
      tone: "bad",
      hint: AI_HINT.pump,
    });
  }
  if (ai.dump) {
    pills.push({
      key: "dump",
      label: "⚠ DUMP",
      value: "Detected",
      tone: "bad",
      hint: AI_HINT.dump,
    });
  }
  if (ai.nearSupport) {
    pills.push({
      key: "support",
      label: "📍 Support",
      value: "Near range low",
      tone: "good",
      hint: AI_HINT.support,
    });
  }
  if (ai.consolidating) {
    pills.push({
      key: "base",
      label: "⬛ Base",
      value: "Forming",
      tone: "info",
      hint: AI_HINT.base,
    });
  }
  return pills;
}

function StocksProCardView({
  card,
  sectorStrength,
  onOpen,
}: {
  card: StocksProCard;
  sectorStrength?: number;
  onOpen: () => void;
}) {
  const setup = card.setup;
  const ai = card.ai;
  const groupTone: "good" | "bad" | "warn" =
    card.group === "positive" ? "good" : card.group === "risk" ? "bad" : "warn";
  const confidenceTone =
    setup?.confidence === "High"
      ? "good"
      : setup?.confidence === "Medium"
        ? "warn"
        : "neutral";
  const phase = ai.phase ? PHASE_LABEL[ai.phase] : null;
  const strength = sectorStrengthLabel(sectorStrength);
  const scoreTone =
    card.group === "positive"
      ? "var(--up)"
      : card.group === "risk"
        ? "var(--down)"
        : "var(--warn)";
  const tags = card.tags.filter((tag) => !tag.startsWith("Signal:"));
  return (
    <article className={`pro-card pro-card-${card.group}`}>
      <header className="pro-card-head">
        <div className="pro-card-title">
          <button type="button" className="linklike pro-symbol" onClick={onOpen}>
            {card.symbol}
          </button>
          <span className="pro-name">{card.name}</span>
          <span className="pro-subline">
            {card.sector}
            {strength && (
              <span className={`pro-mini-pill pro-mini-${strength.tone}`}>
                {strength.label}
              </span>
            )}
            {phase && (
              <span
                className={`pro-mini-pill pro-mini-${phase.tone}`}
                title={`Wyckoff-style phase from stored price and volume: ${phase.label}`}
              >
                {phase.icon} {phase.label}
              </span>
            )}
          </span>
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

      <div
        className="pro-strength"
        aria-label={`Signal strength ${card.score} out of 100`}
      >
        <span>Signal</span>
        <div className="pro-strength-track">
          <div
            className="pro-strength-fill"
            style={{
              width: `${Math.max(0, Math.min(100, card.score))}%`,
              background: scoreTone,
            }}
          />
        </div>
        <strong style={{ color: scoreTone }}>{card.score}</strong>
      </div>

      <div className="pro-card-badges">
        <Badge tone={groupTone}>{groupLabel(card.group)}</Badge>
        {setup && <Badge tone={confidenceTone}>{setup.confidence} confidence</Badge>}
        <Badge tone="neutral">{setup?.horizon ?? "No setup"}</Badge>
      </div>

      <div className="pro-setup-line">
        <strong>{setup?.label ?? "No directional setup"}</strong>
        <span className="muted small">
          {setup
            ? `${setup.status} · ${setup.system.replaceAll("-", " ")}`
            : `ATR ${card.atrPercent === null ? "—" : `${card.atrPercent.toFixed(1)}%`} · rule-based read`}
        </span>
      </div>

      <div className="pro-ai-row" aria-label="Rule-based metrics">
        {aiPills(ai).map((pill) => (
          <AiPill
            key={pill.key}
            label={pill.label}
            value={pill.value}
            tone={pill.tone}
            hint={pill.hint}
          />
        ))}
      </div>

      {card.scenarios.length > 0 && (
        <div className="pro-ladder">
          {card.scenarios.map((scenario) => (
            <div
              className={`pro-ladder-row pro-ladder-${scenario.tone}`}
              key={scenario.label}
            >
              <span>{scenario.label}</span>
              <strong>{formatNumber(scenario.price)}</strong>
              <em>{signed(scenario.diffPercent)}</em>
            </div>
          ))}
        </div>
      )}

      <div className="pro-ohlc pro-ohlc-main">
        <span>
          H <strong>{card.high === null ? "—" : formatNumber(card.high)}</strong>
        </span>
        <span>
          L <strong>{card.low === null ? "—" : formatNumber(card.low)}</strong>
        </span>
        <span>
          Prev{" "}
          <strong>
            {card.previousClose === null ? "—" : formatNumber(card.previousClose)}
          </strong>
        </span>
        <span>
          Vol{" "}
          <strong>
            {card.volume === null ? "—" : card.volume.toLocaleString("en-US")}
          </strong>
        </span>
        {card.high52w !== null && card.low52w !== null && (
          <span>
            52W{" "}
            <strong>
              {formatNumber(card.low52w)} – {formatNumber(card.high52w)}
            </strong>
          </span>
        )}
      </div>

      {tags.length > 0 && (
        <div className="pro-tags">
          {tags.map((tag) => (
            <span className="pro-tag" key={tag}>
              {tag}
            </span>
          ))}
        </div>
      )}

      <footer className="pro-foot">
        <span>
          {setup
            ? `R:R ${setup.riskReward?.toFixed(1) ?? "—"}× · risk/unit ${formatNumber(setup.riskPerShare)}`
            : `Signal ${card.score} · ATR reference`}
        </span>
        <button type="button" className="button button-small pro-open" onClick={onOpen}>
          Open chart
        </button>
      </footer>

      <details className="pro-card-details">
        <summary>Setup reasoning</summary>
        {setup && setup.reasons.length > 0 ? (
          <ul className="pro-reasons">
            {setup.reasons.slice(0, 3).map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        ) : (
          <p className="pro-reasons pro-reasons-empty">
            No setup fired on the last stored session. The pills above still
            describe the stored trend, volume and smart-money evidence; they are
            not an entry instruction.
          </p>
        )}
      </details>
    </article>
  );
}
