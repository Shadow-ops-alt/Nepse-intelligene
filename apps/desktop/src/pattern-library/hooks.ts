import { useMemo } from "react";
import {
  analyzeSmc,
  detectChartPatterns,
  detectGaps,
  planFromChartPattern,
  type ChartPatternHit,
} from "@stock/analytics";
import { useApi } from "../hooks";
import type { Candle, CandlesResponse, CompaniesResponse, Company } from "../types";
import type {
  DetectedGapRow,
  DetectedPatternRow,
  PatternAnalysis,
  PatternSide,
} from "./types";

export function useCompanyDirectory() {
  const state = useApi<CompaniesResponse>("/api/companies");
  const companies = useMemo(() => {
    const seen = new Set<string>();
    const list: Company[] = [];
    for (const company of state.data?.companies ?? []) {
      if (!company.symbol) continue;
      const key = company.symbol.toUpperCase();
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(company);
    }
    return list.sort((a, b) => a.symbol.localeCompare(b.symbol));
  }, [state.data]);
  return {
    companies,
    loading: state.loading,
    error: state.error,
    reload: state.reload,
  };
}

export function useSymbolCandles(symbol: string) {
  const path = symbol ? `/api/candles?symbol=${encodeURIComponent(symbol)}` : null;
  const state = useApi<CandlesResponse>(path);
  const expected = symbol.trim().toUpperCase();
  // useApi keeps the previous payload while a new path is in flight; ignore it
  // until the response matches the selected symbol.
  const data =
    state.data && state.data.symbol.toUpperCase() === expected ? state.data : null;
  const loading = Boolean(path) && (state.loading || (data === null && state.error === null));
  return {
    data,
    candles: data ? data.candles : null,
    loading,
    error: state.error,
    reload: state.reload,
  };
}

function inferSide(hit: ChartPatternHit): PatternSide | null {
  if (hit.bias === "bullish") return "buy";
  if (hit.bias === "bearish") return "sell";
  if (hit.neckline === undefined || hit.target === undefined) return null;
  if (hit.target > hit.neckline) return "buy";
  if (hit.target < hit.neckline) return "sell";
  return null;
}

function buildPatternRow(
  hit: ChartPatternHit,
  candles: readonly Candle[],
  smc: ReturnType<typeof analyzeSmc> | null,
): DetectedPatternRow {
  const plan =
    hit.status === "failed"
      ? null
      : planFromChartPattern(hit, candles, undefined, smc ?? undefined);
  const side = plan?.side ?? inferSide(hit);
  const entry = plan?.entry ?? hit.neckline ?? null;
  let stop = plan?.stop ?? null;
  if (stop === null && side !== null && hit.points.length > 0) {
    const prices = hit.points.map((point) => point.price);
    stop = side === "buy" ? Math.min(...prices) : Math.max(...prices);
  }
  const fallbackTarget = hit.target ?? null;
  const targets = plan?.targets.length
    ? plan.targets
    : fallbackTarget !== null
      ? [fallbackTarget]
      : [];
  const targetBases = plan?.targetBases.length
    ? plan.targetBases
    : fallbackTarget !== null
      ? ["measured move"]
      : [];
  return {
    id: `${hit.type}|${hit.startIndex}|${hit.endIndex}`,
    hit,
    plan,
    side,
    entry,
    stop,
    target: targets[0] ?? fallbackTarget,
    targets,
    targetBases,
    riskReward: plan?.riskReward ?? null,
    confidencePct: Math.round(hit.confidence * 100),
    formedDate: candles[hit.endIndex]?.timestamp.slice(0, 10) ?? null,
  };
}

export function usePatternAnalysis(candles: readonly Candle[] | null): PatternAnalysis {
  return useMemo<PatternAnalysis>(() => {
    if (!candles) {
      return {
        loaded: false,
        patterns: [],
        gaps: [],
        candlesCount: 0,
        latestDate: null,
        latestClose: null,
      };
    }
    const rawHits =
      candles.length >= 20
        ? detectChartPatterns(candles, { lookback: 240 })
        : [];
    const smc = rawHits.length > 0 ? analyzeSmc(candles) : null;
    const patterns = rawHits
      .map((hit) => buildPatternRow(hit, candles, smc))
      .sort(
        (a, b) =>
          b.hit.endIndex - a.hit.endIndex ||
          b.hit.confidence - a.hit.confidence ||
          a.hit.type.localeCompare(b.hit.type),
      );
    const rawGaps =
      candles.length >= 3 ? detectGaps(candles, { lookback: 240 }) : [];
    const gaps: DetectedGapRow[] = rawGaps
      .map((gap) => ({
        gap,
        date: candles[gap.index]?.timestamp.slice(0, 10) ?? null,
      }))
      .sort(
        (a, b) =>
          b.gap.index - a.gap.index || a.gap.type.localeCompare(b.gap.type),
      );
    const last = candles.at(-1);
    return {
      loaded: true,
      patterns,
      gaps,
      candlesCount: candles.length,
      latestDate: last?.timestamp.slice(0, 10) ?? null,
      latestClose: last?.close ?? null,
    };
  }, [candles]);
}
