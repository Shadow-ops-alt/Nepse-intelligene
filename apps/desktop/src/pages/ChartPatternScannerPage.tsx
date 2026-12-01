import { useMemo, useState } from "react";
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
import type { SetupScanResponse } from "../types";

interface PatternType {
  id: string;
  label: string;
  bias: "bullish" | "bearish" | "neutral";
  category: "reversal" | "continuation" | "neutral";
  note: string;
}

const PATTERN_TYPES: PatternType[] = [
  { id: "double-top", label: "Double top (M)", bias: "bearish", category: "reversal", note: "Two equal highs; neckline at the trough." },
  { id: "double-bottom", label: "Double bottom (W)", bias: "bullish", category: "reversal", note: "Two equal lows; neckline at the peak." },
  { id: "triple-top", label: "Triple top", bias: "bearish", category: "reversal", note: "Three rejections of the same high." },
  { id: "triple-bottom", label: "Triple bottom", bias: "bullish", category: "reversal", note: "Three defences of the same low." },
  { id: "head-and-shoulders", label: "Head & shoulders", bias: "bearish", category: "reversal", note: "Left shoulder, higher head, right shoulder." },
  { id: "inverse-head-and-shoulders", label: "Inverse H&S", bias: "bullish", category: "reversal", note: "Mirror of head and shoulders." },
  { id: "ascending-triangle", label: "Ascending triangle", bias: "bullish", category: "continuation", note: "Flat resistance, rising support." },
  { id: "descending-triangle", label: "Descending triangle", bias: "bearish", category: "continuation", note: "Flat support, falling resistance." },
  { id: "symmetrical-triangle", label: "Symmetrical triangle", bias: "neutral", category: "neutral", note: "Falling highs and rising lows converge." },
  { id: "rising-wedge", label: "Rising wedge", bias: "bearish", category: "reversal", note: "Both lines rise, support faster." },
  { id: "falling-wedge", label: "Falling wedge", bias: "bullish", category: "reversal", note: "Both lines fall, resistance faster." },
  { id: "broadening-triangle", label: "Broadening triangle", bias: "neutral", category: "neutral", note: "Highs rise while lows fall." },
  { id: "bull-flag", label: "Bull flag", bias: "bullish", category: "continuation", note: "Rally then a tight channel." },
  { id: "bear-flag", label: "Bear flag", bias: "bearish", category: "continuation", note: "Drop then a tight channel." },
  { id: "bull-pennant", label: "Bull pennant", bias: "bullish", category: "continuation", note: "Short converging flag after a rally." },
  { id: "bear-pennant", label: "Bear pennant", bias: "bearish", category: "continuation", note: "Short converging flag after a drop." },
  { id: "cup-and-handle", label: "Cup & handle", bias: "bullish", category: "continuation", note: "Rounded base plus a shallow handle." },
  { id: "inverted-cup-and-handle", label: "Inverted cup & handle", bias: "bearish", category: "reversal", note: "Rounded top plus a small bounce." },
  { id: "rounding-top", label: "Rounding top", bias: "bearish", category: "reversal", note: "A slow dome high." },
  { id: "rounding-bottom", label: "Rounding bottom", bias: "bullish", category: "reversal", note: "A slow saucer low." },
];

const BY_ID = new Map(PATTERN_TYPES.map((pattern) => [pattern.id, pattern]));

export function ChartPatternScannerPage({
  onOpenSymbol,
}: {
  onOpenSymbol: (symbol: string) => void;
}) {
  const [patternType, setPatternType] = useState("all");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [status, setStatus] = useState<"all" | "confirmed" | "forming">("all");
  const [minConfidence, setMinConfidence] = useState(0);
  const [scanDepth, setScanDepth] = useState(200);
  const state = useApi<SetupScanResponse>(
    `/api/setups/scan?limit=${scanDepth}&minConfidence=${minConfidence}&minRiskReward=0&maxSetups=500&perSymbol=4`,
  );
  const rows = useMemo(() => {
    const patterns = (state.data?.setups ?? []).filter(
      (setup) => setup.system === "chart-pattern",
    );
    return patterns.filter((setup) => {
      const statusOk =
        status === "all" ||
        (status === "confirmed" && setup.status === "triggered") ||
        (status === "forming" && setup.status === "waiting");
      return (
        statusOk &&
        (patternType === "all" || setup.patternType === patternType) &&
        (side === "all" || setup.side === side)
      );
    });
  }, [state.data, patternType, side, status]);

  const summary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const setup of rows) {
      if (setup.patternType) {
        counts.set(setup.patternType, (counts.get(setup.patternType) ?? 0) + 1);
      }
    }
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      buy: rows.filter((row) => row.side === "buy").length,
      sell: rows.filter((row) => row.side === "sell").length,
      confirmed: rows.filter((row) => row.status === "triggered").length,
      forming: rows.filter((row) => row.status === "waiting").length,
      top: top ? `${BY_ID.get(top[0])?.label ?? top[0]} (${top[1]})` : "—",
    };
  }, [rows]);

  if (state.error) {
    return (
      <Card title="Chart pattern scanner" subtitle="W, M, H&S, triangles, wedges, flags and cups">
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
    return <Spinner label="Scanning chart patterns across the liquid universe" />;
  }

  return (
    <div className="stack">
      <Card
        title="Chart pattern scanner"
        subtitle="One best chart pattern per symbol, with neckline, measured move and trade geometry. Patterns are fitted to confirmed pivots; a forming pattern can still fail."
        action={
          <div className="row">
            <button
              type="button"
              className="button button-ghost"
              onClick={() => {
                window.location.hash = "#/learn/patterns";
              }}
            >
              Pattern guide
            </button>
            <button type="button" className="button" onClick={state.reload} disabled={state.loading}>
              {state.loading ? "Scanning…" : "Rescan"}
            </button>
          </div>
        }
      >
        <div className="filters">
          <label>
            <span>Pattern</span>
            <select value={patternType} onChange={(event) => setPatternType(event.target.value)}>
              <option value="all">All pattern types</option>
              {PATTERN_TYPES.map((pattern) => (
                <option key={pattern.id} value={pattern.id}>
                  {pattern.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Side</span>
            <select value={side} onChange={(event) => setSide(event.target.value as "all" | "buy" | "sell")}>
              <option value="all">Buy and sell</option>
              <option value="buy">Bullish patterns</option>
              <option value="sell">Bearish patterns</option>
            </select>
          </label>
          <label>
            <span>Status</span>
            <select
              value={status}
              onChange={(event) =>
                setStatus(event.target.value as "all" | "confirmed" | "forming")
              }
            >
              <option value="all">Confirmed and forming</option>
              <option value="confirmed">Confirmed breakout</option>
              <option value="forming">Forming (waiting)</option>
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
            <span>Scan depth</span>
            <select value={scanDepth} onChange={(event) => setScanDepth(Number(event.target.value))}>
              <option value={120}>Top 120 symbols</option>
              <option value={200}>Top 200 symbols</option>
              <option value={300}>Top 300 symbols</option>
            </select>
          </label>
        </div>

        <MiniStats
          items={[
            { label: "Patterns", value: rows.length, hint: `${state.data?.scanned ?? 0} scanned` },
            { label: "Bullish", value: summary.buy, tone: "up" },
            { label: "Bearish", value: summary.sell, tone: "down" },
            { label: "Confirmed", value: summary.confirmed },
            { label: "Forming", value: summary.forming },
            { label: "Most common", value: summary.top },
          ]}
        />

        <Notice tone="info">
          A confirmed pattern has already broken its neckline; a forming pattern
          has not. Entry, stop and targets are geometric levels from the
          pattern, not advice. Use the Watchlist/Setup Scanner for alerts.
        </Notice>

        {rows.length === 0 ? (
          <EmptyState
            title={state.loading ? "Scanning…" : "No chart patterns pass these filters"}
          />
        ) : (
          <div className="table-scroll tall">
            <table className="table">
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Pattern</th>
                  <th>Type</th>
                  <th>Side</th>
                  <th>Status</th>
                  <th className="right">Entry</th>
                  <th className="right">Stop</th>
                  <th className="right">Target 1</th>
                  <th className="right">Target 2</th>
                  <th className="right">R:R</th>
                  <th className="right">Confidence</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((setup) => {
                  const info = setup.patternType ? BY_ID.get(setup.patternType) : undefined;
                  return (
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
                        <strong>{info?.label ?? setup.label}</strong>
                        <div className="cell-sub muted tiny">
                          {info?.note ?? setup.reasons[0]}
                        </div>
                      </td>
                      <td className="muted">{info?.category ?? "—"}</td>
                      <td>
                        <Badge tone={setup.side === "buy" ? "good" : "bad"}>
                          {setup.side}
                        </Badge>
                      </td>
                      <td>
                        <Badge tone={setup.status === "triggered" ? "good" : "warn"}>
                          {setup.status === "triggered" ? "confirmed" : "forming"}
                        </Badge>
                      </td>
                      <td className="right">{formatNumber(setup.entry)}</td>
                      <td className="right">{formatNumber(setup.stop)}</td>
                      <td className="right">{formatNumber(setup.targets[0])}</td>
                      <td className="right">{formatNumber(setup.targets[1])}</td>
                      <td className="right">{setup.riskReward.toFixed(2)}×</td>
                      <td className="right">
                        <strong>{setup.confidence}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Pattern reference"
        subtitle="Bias and category for every pattern the engine detects"
      >
        <div className="grid three">
          {PATTERN_TYPES.map((pattern) => (
            <div key={pattern.id}>
              <div className="row" style={{ justifyContent: "space-between" }}>
                <strong>{pattern.label}</strong>
                <Badge
                  tone={
                    pattern.bias === "bullish"
                      ? "good"
                      : pattern.bias === "bearish"
                        ? "bad"
                        : "neutral"
                  }
                >
                  {pattern.bias}
                </Badge>
              </div>
              <span className="muted tiny">
                {pattern.category} · {pattern.note}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
