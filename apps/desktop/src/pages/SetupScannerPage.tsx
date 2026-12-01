import { useEffect, useMemo, useState } from "react";
import { formatNumber } from "../api";
import { useApi } from "../hooks";
import {
  Badge,
  Card,
  EmptyState,
  MiniStats,
  Notice,
  Spinner,
} from "../components/ui";
import {
  SYSTEM_LABELS,
  loadSignalSettings,
  visibleSystems,
} from "../signalSettings";
import type {
  SetupScanResponse,
  TradeSetupSystem,
} from "../types";

const SYSTEM_ORDER: TradeSetupSystem[] = [
  "smc",
  "ict",
  "wyckoff",
  "vsa",
  "trendline",
  "support-resistance",
  "breakout-retest",
  "candlestick-volume",
  "divergence",
  "chart-pattern",
  "momentum",
  "confluence",
];

export function SetupScannerPage({
  onOpenSymbol,
  onOpenSettings,
}: {
  onOpenSymbol: (symbol: string) => void;
  onOpenSettings: () => void;
}) {
  const [settings, setSettings] = useState(() => loadSignalSettings());
  useEffect(() => {
    const handler = () => setSettings(loadSignalSettings());
    window.addEventListener("nepse:signal-settings", handler);
    return () => window.removeEventListener("nepse:signal-settings", handler);
  }, []);
  const visible = useMemo(() => visibleSystems(settings), [settings]);
  const [system, setSystem] = useState<"all" | TradeSetupSystem>("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [status, setStatus] = useState<"all" | "triggered" | "waiting">("all");
  const [scope, setScope] = useState<"all" | "watchlist">("all");
  const [minConfidence, setMinConfidence] = useState(settings.minConfidence);
  const [minRiskReward, setMinRiskReward] = useState(settings.minRiskReward);
  const [scanDepth, setScanDepth] = useState(120);
  const watchState = useApi<{ symbols: string[] }>("/api/watchlist");
  const watchlist = watchState.data?.symbols ?? [];
  const useWatchlist = scope === "watchlist";
  const path = useWatchlist
    ? watchlist.length > 0
      ? `/api/setups/scan?symbols=${encodeURIComponent(watchlist.join(","))}&minConfidence=${minConfidence}&minRiskReward=${minRiskReward}&maxSetups=300`
      : null
    : `/api/setups/scan?limit=${scanDepth}&minConfidence=${minConfidence}&minRiskReward=${minRiskReward}&maxSetups=300`;
  const state = useApi<SetupScanResponse>(path);

  const rows = useMemo(() => {
    const all = state.data?.setups ?? [];
    return all.filter(
      (setup) =>
        visible.has(setup.system) &&
        (system === "all" || setup.system === system) &&
        (side === "all" || setup.side === side) &&
        (status === "all" || setup.status === status),
    );
  }, [state.data, visible, system, side, status]);

  const summary = useMemo(
    () => ({
      buy: rows.filter((row) => row.side === "buy").length,
      sell: rows.filter((row) => row.side === "sell").length,
      waiting: rows.filter((row) => row.status === "waiting").length,
      auto: Object.values(settings.systems).filter((value) => value === "auto")
        .length,
    }),
    [rows, settings.systems],
  );

  if (state.error) {
    return (
      <Card title="Setup scanner" subtitle="Broken down by system">
        <Notice tone="error">
          {state.error}
          <button type="button" className="linklike" onClick={state.reload}>
            Try again
          </button>
        </Notice>
      </Card>
    );
  }

  if (!state.data && state.loading) {
    return <Spinner label="Scanning setups across the liquid universe" />;
  }

  return (
    <div className="stack">
      <Card
        title="Setup scanner"
        subtitle="Every system, one feed: SMC/ICT, order blocks, FVG, sweeps, Wyckoff, VSA, trendlines, S/R, breakouts, candle+volume, divergence and confluence."
        action={
          <div className="row">
            <button type="button" className="button button-ghost" onClick={onOpenSettings}>
              Signal settings
            </button>
            <button
              type="button"
              className="button"
              onClick={state.reload}
              disabled={state.loading || (useWatchlist && watchlist.length === 0)}
            >
              {state.loading ? "Scanning…" : "Rescan"}
            </button>
          </div>
        }
      >
        <div className="filters">
          <label>
            <span>System</span>
            <select
              value={system}
              onChange={(event) =>
                setSystem(event.target.value as "all" | TradeSetupSystem)
              }
            >
              <option value="all">All visible systems</option>
              {SYSTEM_ORDER.filter((item) => visible.has(item)).map((item) => (
                <option key={item} value={item}>
                  {SYSTEM_LABELS[item]} ({settings.systems[item]})
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Side</span>
            <select
              value={side}
              onChange={(event) =>
                setSide(event.target.value as "all" | "buy" | "sell")
              }
            >
              <option value="all">Buy and sell</option>
              <option value="buy">Buy setups</option>
              <option value="sell">Sell / exit setups</option>
            </select>
          </label>
          <label>
            <span>Status</span>
            <select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as "all" | "triggered" | "waiting")
              }
            >
              <option value="all">All setups</option>
              <option value="triggered">At the level (triggered)</option>
              <option value="waiting">Waiting for entry</option>
            </select>
          </label>
          <label>
            <span>Universe</span>
            <select
              value={scope}
              onChange={(event) =>
                setScope(event.target.value as "all" | "watchlist")
              }
            >
              <option value="all">All liquid stocks</option>
              <option value="watchlist">
                Watchlist only ({watchlist.length})
              </option>
            </select>
          </label>
          <label>
            <span>Min confidence</span>
            <input
              type="number"
              min={0}
              max={100}
              value={minConfidence}
              onChange={(event) => setMinConfidence(Number(event.target.value))}
            />
          </label>
          <label>
            <span>Min reward:risk</span>
            <input
              type="number"
              min={0}
              max={20}
              step={0.1}
              value={minRiskReward}
              onChange={(event) => setMinRiskReward(Number(event.target.value))}
            />
          </label>
          <label>
            <span>Scan depth</span>
            <select
              value={scanDepth}
              onChange={(event) => setScanDepth(Number(event.target.value))}
              disabled={useWatchlist}
            >
              <option value={80}>Top 80 by signal tally</option>
              <option value={120}>Top 120 by signal tally</option>
              <option value={200}>Top 200 by signal tally</option>
            </select>
          </label>
        </div>

        <MiniStats
          items={[
            { label: "Setups", value: rows.length, hint: `${state.data?.scanned ?? 0} symbols scanned` },
            { label: "Buy", value: summary.buy, tone: "up" },
            { label: "Sell / exit", value: summary.sell, tone: "down" },
            { label: "Waiting for entry", value: summary.waiting },
            { label: "Auto systems", value: summary.auto, hint: "see settings" },
            {
              label: "Scan time",
              value: `${((state.data?.durationMs ?? 0) / 1000).toFixed(1)}s`,
              hint: `latest ${state.data?.latestSession ?? "—"}`,
            },
          ]}
        />

        <Notice tone="info">
          <strong>Auto vs manual:</strong> each system is set in{" "}
          <button type="button" className="linklike" onClick={onOpenSettings}>
            Settings → Signals & automation
          </button>
          . Auto systems are included in scans and desktop alerts; manual systems
          stay visible here but do not notify; off systems are hidden. Sell
          setups are research for exits or short-side study — NEPSE delivery has
          no general short leg. Entry, stop and targets are geometry, not advice.
        </Notice>

        {useWatchlist && watchlist.length === 0 ? (
          <EmptyState title="Add symbols to the watchlist first" />
        ) : rows.length === 0 ? (
          <EmptyState
            title={
              state.loading
                ? "Scanning…"
                : "No setups pass these filters"
            }
          />
        ) : (
          <div className="table-scroll tall">
            <table className="table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>System</th>
                  <th>Setup</th>
                  <th>Side</th>
                  <th className="right">Entry</th>
                  <th className="right">Stop</th>
                  <th className="right">Target 1</th>
                  <th className="right">Target 2</th>
                  <th className="right">Risk/share</th>
                  <th className="right">Reward/share</th>
                  <th className="right">R:R</th>
                  <th className="right">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((setup) => (
                  <tr key={setup.id}>
                    <td>
                      <button
                        type="button"
                        className="linklike"
                        onClick={() => onOpenSymbol(setup.symbol)}
                      >
                        <strong>{setup.symbol}</strong>
                      </button>
                      <div className="cell-sub muted tiny">
                        {setup.asOf.slice(0, 10)}
                      </div>
                    </td>
                    <td>
                      <Badge
                        tone={
                          settings.systems[setup.system] === "auto"
                            ? "good"
                            : settings.systems[setup.system] === "manual"
                              ? "warn"
                              : "neutral"
                        }
                        title={`${SYSTEM_LABELS[setup.system]} is ${settings.systems[setup.system]}`}
                      >
                        {setup.system}
                      </Badge>
                    </td>
                    <td>
                      <strong>{setup.label}</strong>
                      <div className="cell-sub muted tiny">
                        {setup.status} · {setup.reasons.slice(0, 2).join(" · ")}
                      </div>
                    </td>
                    <td>
                      <Badge tone={setup.side === "buy" ? "good" : "bad"}>
                        {setup.side}
                      </Badge>
                    </td>
                    <td className="right">{formatNumber(setup.entry)}</td>
                    <td className="right">{formatNumber(setup.stop)}</td>
                    <td className="right">{formatNumber(setup.targets[0])}</td>
                    <td className="right">{formatNumber(setup.targets[1])}</td>
                    <td className="right">{formatNumber(setup.riskPerShare)}</td>
                    <td className="right">{formatNumber(setup.rewardPerShare)}</td>
                    <td className="right">{setup.riskReward.toFixed(2)}×</td>
                    <td className="right">
                      <strong>{setup.confidence}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="How this scanner differs from the Signal Desk"
        subtitle="Two views of the same analysis, with different jobs."
      >
        <div className="grid two">
          <div>
            <strong>Signal Desk</strong>
            <p className="muted small">
              One ranked row per symbol, combining trend, pattern, SMC,
              divergence and volume into a confluence score with a single best
              setup.
            </p>
          </div>
          <div>
            <strong>Setup Scanner</strong>
            <p className="muted small">
              Every individual setup from every enabled system, with its own
              entry, stop, two targets, risk per share, reward per share and
              reward:risk. Use it when you want the raw feed rather than one
              ranked pick.
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
