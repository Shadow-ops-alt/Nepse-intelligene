import { useMemo, useState } from "react";
import {
  aggregateCandles,
  analyzeSmc,
  analyzeWyckoff,
  detectChartPatterns,
  detectTradeSetups,
  heikinAshi,
  logReturns,
  mergeLiveDaily,
  monthlyReturns,
  quantProfile,
  relativeRisk,
  setupHistory,
  smartMoneyRead,
  summarizeTimeframe,
  timeframeAlignment,
  type ChartPatternHit,
  type PatternHit,
  type SetupBias,
  type SetupHistory,
  type SetupSystem,
  type SmartMoneyLevel,
  type SmcAnalysis,
  type WyckoffAnalysis,
} from "@stock/analytics";
import { api, formatCompact, formatNumber } from "../api";
import { useApi } from "../hooks";
import type {
  AiOutlookResponse,
  AnalysisResponse,
  Candle,
  CandlesResponse,
  CompaniesResponse,
  CorporateActionsResponse,
  FundamentalsResponse,
  NewsResponse,
  TradeSetup,
} from "../types";
import {
  AsOf,
  Avatar,
  Badge,
  Card,
  DataStateBadge,
  Delta,
  EmptyState,
  MiniStats,
  Notice,
  RangeBar,
  RatingGauge,
  Segmented,
  Spinner,
  Stat,
  Tabs,
  heatStyle,
} from "../components/ui";
import {
  PriceChart,
  type Analysis,
  type ChartMarker,
  type Overlay,
  type Study,
} from "../components/PriceChart";
import { LiveIntradayChart } from "../components/LiveIntradayChart";
import { PatternGuide } from "../components/PatternGuide";
import { TIMEFRAME_OPTIONS, type ChartTimeframe } from "../live/types";
import { useLiveDailyCandle } from "../live/useLiveDailyCandle";
import { Icon } from "../components/icons";
import { CompanyDetail } from "../fundamentals/CompanyDetail";
import { nptDate } from "../lib";
import {
  MCT_PHASE_LABELS,
  loadSignalSettings,
} from "../signalSettings";

const COMPANY_OVERLAYS: Overlay[] = ["sma20", "sma50", "sma200"];
const COMPANY_STUDIES: Study[] = ["volume", "rsi"];
const COMPANY_ANALYSIS: Analysis[] = ["patterns"];

interface WatchlistResponse {
  symbols: string[];
}

type DetailTab =
  | "performance"
  | "seasonality"
  | "patterns"
  | "chart-patterns"
  | "smart-money"
  | "signal-history"
  | "setups"
  | "ai"
  | "distribution";

type ChartStyle = "candles" | "heikin" | "line";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pct(value: number | null | undefined, digits = 2): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : `${value.toFixed(digits)}%`;
}

export function CompanyPage({
  symbol,
  onOpenSymbol,
}: {
  symbol: string;
  onOpenSymbol: (symbol: string) => void;
}) {
  const candlesState = useApi<CandlesResponse>(
    `/api/candles?symbol=${encodeURIComponent(symbol)}`,
  );
  const analysisState = useApi<AnalysisResponse>(
    `/api/analysis?symbol=${encodeURIComponent(symbol)}`,
  );
  const [adjusted, setAdjusted] = useState(false);
  const adjustedState = useApi<CandlesResponse>(
    adjusted
      ? `/api/candles?symbol=${encodeURIComponent(symbol)}&adjusted=1`
      : null,
  );
  const indexState = useApi<CandlesResponse>("/api/candles?kind=index&symbol=NEPSE");
  const companiesState = useApi<CompaniesResponse>("/api/companies");
  const watchState = useApi<WatchlistResponse>("/api/watchlist");
  const fundamentalsState = useApi<FundamentalsResponse>(
    `/api/fundamentals?symbol=${encodeURIComponent(symbol)}`,
  );
  const actionsState = useApi<CorporateActionsResponse>(
    `/api/corporate-actions?symbol=${encodeURIComponent(symbol)}`,
  );
  const newsState = useApi<NewsResponse>("/api/news");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<DetailTab>("performance");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("1D");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");

  const candles = candlesState.data?.candles ?? [];
  const analysis = analysisState.data?.analysis ?? null;
  const companies = companiesState.data?.companies ?? [];
  const company = companies.find((item) => item.symbol === symbol);
  const inWatchlist = (watchState.data?.symbols ?? []).includes(symbol);
  const provenance = candlesState.data?.provenance ?? null;

  // The end-of-day store closes only after the session, so append today's
  // live numbers as a provisional candle. It is display-only and unverified.
  const liveDaily = useLiveDailyCandle(symbol);
  const daily = useMemo(
    () => mergeLiveDaily(candles, liveDaily.bar),
    [candles, liveDaily.bar],
  );
  const chartCandles = adjusted
    ? (adjustedState.data?.candles ?? daily.candles)
    : daily.candles;
  const heikinCandles = useMemo(
    () => (chartStyle === "heikin" ? heikinAshi(chartCandles) : chartCandles),
    [chartCandles, chartStyle],
  );
  const adjustment = adjustedState.data?.adjustment ?? null;

  const profile = useMemo(
    () => (candles.length >= 2 ? quantProfile(candles) : null),
    [candles],
  );
  const risk = useMemo(
    () =>
      candles.length > 30 && (indexState.data?.candles.length ?? 0) > 30
        ? relativeRisk(candles, indexState.data!.candles)
        : null,
    [candles, indexState.data],
  );
  const markers = useMemo<ChartMarker[]>(
    () =>
      (profile?.patterns ?? [])
        .filter((hit) => hit.bias !== "neutral")
        .map((hit) => ({
          time: hit.timestamp.slice(0, 10),
          bias: hit.bias,
          label: hit.name,
          span: hit.span,
        })),
    [profile],
  );
  const chartPatterns = useMemo(
    () => (candles.length >= 30 ? detectChartPatterns(candles, { lookback: 240 }) : []),
    [candles],
  );
  const smc = useMemo(
    () => (candles.length >= 15 ? analyzeSmc(candles) : null),
    [candles],
  );
  const wyckoff = useMemo(
    () => (candles.length >= 30 ? analyzeWyckoff(candles) : null),
    [candles],
  );
  const dailyTrend = useMemo(() => {
    if (!analysis) return null;
    const { lastClose, sma20, sma50, sma200 } = analysis;
    if (lastClose === null || sma20 === null || sma50 === null) return null;
    if (lastClose > sma20 && sma20 > sma50 && (sma200 === null || sma50 > sma200)) {
      return "up" as const;
    }
    if (lastClose < sma20 && sma20 < sma50 && (sma200 === null || sma50 < sma200)) {
      return "down" as const;
    }
    return "sideways" as const;
  }, [analysis]);
  const weeklyRead = useMemo(
    () => (candles.length >= 60 ? summarizeTimeframe(candles, "1week") : null),
    [candles],
  );
  const monthlyRead = useMemo(
    () => (candles.length >= 120 ? summarizeTimeframe(candles, "1month") : null),
    [candles],
  );
  const weeklyPatterns = useMemo(() => {
    if (candles.length < 60) return [];
    return detectChartPatterns(aggregateCandles(candles, "1week"), {
      lookback: 120,
    }).slice(-3);
  }, [candles]);
  const htfAlignment = useMemo(
    () =>
      timeframeAlignment(
        dailyTrend,
        weeklyRead?.trend ?? null,
        monthlyRead?.trend ?? null,
      ),
    [dailyTrend, weeklyRead, monthlyRead],
  );

  const last = candles.at(-1) ?? null;
  const previous = candles.at(-2) ?? null;
  const dayChange =
    last && previous && previous.close > 0
      ? ((last.close - previous.close) / previous.close) * 100
      : null;
  const avgVolume20 =
    candles.length > 0
      ? candles.slice(-20).reduce((sum, c) => sum + c.volume, 0) /
        Math.min(20, candles.length)
      : null;

  async function toggleWatchlist() {
    setBusy(true);
    try {
      await api<WatchlistResponse>("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({
          symbol,
          action: inWatchlist ? "remove" : "add",
        }),
      });
      watchState.reload();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Hand the chart image to the journal through sessionStorage. Nothing is
   * uploaded; the journal page reads and clears this key on mount.
   */
  function snapToJournal(image: string) {
    try {
      window.sessionStorage.setItem(
        "nepse.journal.pendingSnapshot",
        JSON.stringify({ symbol, image, capturedAt: new Date().toISOString() }),
      );
    } catch {
      // Storage can be unavailable; still take the user to the journal.
    }
    window.location.hash = "#/journal";
  }

  if (candlesState.loading) return <Spinner label={`Loading ${symbol}`} />;

  if (candlesState.error) {
    return (
      <EmptyState title={`Could not load ${symbol}`}>
        {candlesState.error}
      </EmptyState>
    );
  }

  const unadjusted = !candles.some((candle) => candle.adjusted);

  // Profile, fundamentals, dividends, events and floorsheet for this symbol.
  const companyDetail = (
    <CompanyDetail
      symbol={symbol}
      company={company}
      companies={companies}
      lastClose={last?.close ?? null}
      lastCloseDate={last ? last.timestamp.slice(0, 10) : null}
      fundamentals={fundamentalsState}
      actions={actionsState}
      news={newsState}
      companyProvenance={companiesState.data?.provenance[symbol] ?? null}
    />
  );

  return (
    <div className="stack">
      <div className="page-heading">
        <div className="company-head">
          <Avatar symbol={symbol} large />
          <div>
            <div className="symbol-title">
              {symbol}
              {company && <span className="muted"> · {company.name}</span>}
            </div>
            <div className="company-meta-row">
              <span className="muted small">
                {company?.sector ?? "Unknown sector"} ·{" "}
                {company?.instrumentType ?? "Unknown type"} ·{" "}
                {company?.status ?? "unknown status"}
              </span>
              {provenance && (
                <DataStateBadge
                  state={provenance.state}
                  classification={provenance.classification}
                />
              )}
              {candles.length > 0 && (
                <Badge tone={unadjusted ? "warn" : "good"}>
                  {unadjusted ? "unadjusted" : "adjusted"}
                </Badge>
              )}
            </div>
          </div>
        </div>
        <div className="row">
          {last && (
            <div style={{ textAlign: "right" }}>
              <div className="price-block" style={{ justifyContent: "flex-end" }}>
                <span className="price-big">{formatNumber(last.close)}</span>
                <Delta value={dayChange} pill />
              </div>
              <div className="muted small">
                close {last.timestamp.slice(0, 10)}
                {previous ? ` vs ${previous.timestamp.slice(0, 10)}` : ""} · end-of-day
              </div>
            </div>
          )}
          <button
            type="button"
            className={`icon-button ${inWatchlist ? "active" : ""}`}
            disabled={busy}
            onClick={() => void toggleWatchlist()}
            aria-pressed={inWatchlist}
            aria-label={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
            title={inWatchlist ? "Remove from watchlist" : "Add to watchlist"}
          >
            {inWatchlist ? <Icon.StarFilled /> : <Icon.Watchlist />}
          </button>
        </div>
      </div>

      {candles.length === 0 ? (
        <>
          <EmptyState title={`No price history stored for ${symbol}`}>
            Add <code>ohlc/{symbol}.csv</code> inside the app’s data folder, then
            use <strong>Data → Import</strong> to load it.
          </EmptyState>
          {companyDetail}
        </>
      ) : (
        <>
          {provenance?.stale && (
            <Notice tone="warn">
              This series is older than its freshness window (last session{" "}
              {last?.timestamp.slice(0, 10)}). Treat the close as historical,
              not current — the scrip may be suspended, merged or illiquid.
              {daily.provisional &&
                " The live feed is shown as a provisional bar in the 1D chart."}
            </Notice>
          )}

          <div className="stats-row company-stats">
            <Stat
              label="52-week range"
              value={<span className="num">{pct(profile?.position52w, 0)}</span>}
              hint="position of the close in the 52-week range"
            >
              <RangeBar
                low={analysis?.low52w}
                high={analysis?.high52w}
                value={last?.close}
              />
            </Stat>
            <Stat
              label="Volume"
              value={formatCompact(last?.volume)}
              hint={
                avgVolume20
                  ? `${((last?.volume ?? 0) / avgVolume20).toFixed(2)}× 20-session avg (${formatCompact(avgVolume20)})`
                  : undefined
              }
            />
            <Stat
              label="RSI 14"
              value={formatNumber(analysis?.rsi14)}
              tone={
                analysis?.rsi14 == null
                  ? undefined
                  : analysis.rsi14 > 70
                    ? "down"
                    : analysis.rsi14 < 30
                      ? "up"
                      : undefined
              }
              hint={
                analysis?.rsi14 == null
                  ? "needs 15 sessions"
                  : analysis.rsi14 > 70
                    ? "overbought zone (> 70)"
                    : analysis.rsi14 < 30
                      ? "oversold zone (< 30)"
                      : "neutral zone"
              }
            />
          </div>

          <details className="company-risk-detail">
            <summary>Risk detail</summary>
            <div className="stats-row">
              <Stat
                label="Volatility 3M"
                value={pct(profile?.volatility3M)}
                hint={`annualised · ${profile?.sessionsPerYear ?? "—"} sessions/yr measured`}
              />
              <Stat
                label="Beta vs NEPSE"
                value={risk ? risk.beta.toFixed(2) : "—"}
                hint={
                  risk
                    ? `correlation ${risk.correlation.toFixed(2)} · ${risk.observations} common sessions`
                    : "needs 30 common sessions"
                }
              />
            </div>
          </details>

          <div className="grid main-side">
            <Card
              title="Price"
              subtitle={
                timeframe === "1D"
                  ? daily.provisional
                    ? `${candles[0]?.timestamp.slice(0, 10)} → ${daily.provisional.timestamp.slice(0, 10)} · ${daily.candles.length.toLocaleString()} sessions · last bar live`
                    : `${candles[0]?.timestamp.slice(0, 10)} → ${last?.timestamp.slice(0, 10)} · ${candles.length.toLocaleString()} sessions`
                  : `Live session ${nptDate(new Date().toISOString()) ?? ""} · NEPSE latest-session graph + live samples`
              }
              action={
                <div className="row">
                  <Segmented
                    label="Chart timeframe"
                    value={timeframe}
                    onChange={setTimeframe}
                    items={TIMEFRAME_OPTIONS}
                  />
                  <details className="chart-options">
                    <summary>Options</summary>
                    <div className="chart-options-body">
                      <Segmented<ChartStyle>
                        label="Chart style"
                        value={chartStyle}
                        onChange={setChartStyle}
                        items={[
                          { value: "candles", label: "Candles" },
                          { value: "heikin", label: "Heikin" },
                          { value: "line", label: "Line" },
                        ]}
                      />
                      <button
                        type="button"
                        className="toggle-chip"
                        aria-pressed={adjusted}
                        disabled={timeframe !== "1D"}
                        title="Adjust past prices for bonus, right and split actions that have an ex-date"
                        onClick={() => setAdjusted((value) => !value)}
                      >
                        Adjusted
                      </button>
                    </div>
                  </details>
                </div>
              }
              footer={
                timeframe === "1D" ? (
                  <div className="row" style={{ gap: 14 }}>
                    <AsOf value={provenance?.asOf} ageSeconds={provenance?.ageSeconds} />
                    {provenance && (
                      <span>
                        fetched {provenance.fetchedAt.slice(0, 16).replace("T", " ")}
                      </span>
                    )}
                    {daily.provisional && (
                      <span>
                        {nptDate(daily.provisional.timestamp)} is a provisional
                        bar from the unofficial live feed: unverified and not
                        stored. End-of-day history ends{" "}
                        {last?.timestamp.slice(0, 10)}.
                      </span>
                    )}
                    {adjusted ? (
                      <span>
                        {adjustment
                          ? `Adjusted for ${adjustment.applied} action${adjustment.applied === 1 ? "" : "s"}${
                              adjustment.unresolved > 0
                                ? `; ${adjustment.unresolved} action${adjustment.unresolved === 1 ? "" : "s"} lack an ex-date and were not applied`
                                : ""
                            }. Derived series.`
                          : adjustedState.loading
                            ? "Building the adjusted series…"
                            : "No corporate-action data; showing raw prices."}
                      </span>
                    ) : (
                      unadjusted && (
                        <span>
                          Prices are unadjusted for bonus/rights; long-window
                          indicators can show artificial drops. Turn on
                          “Adjusted” to apply actions that have an ex-date.
                        </span>
                      )
                    )}
                  </div>
                ) : (
                  <div className="row" style={{ gap: 14 }}>
                    <span>
                      Latest-session points come from NEPSE's own graph endpoint
                      (unofficial, unverified). They are sparse contract-rate
                      observations, not a full trade tape: many bars share one
                      price and volume is not published. Newer samples are added
                      while the chart is open; end-of-day history is under 1D.
                    </span>
                  </div>
                )
              }
            >
              {timeframe === "1D" ? (
                <PriceChart
                  candles={heikinCandles}
                  variant={chartStyle === "line" ? "area" : "candles"}
                  size="tall"
                  defaultRange="1Y"
                  defaultOverlays={COMPANY_OVERLAYS}
                  defaultStudies={COMPANY_STUDIES}
                  defaultAnalysis={COMPANY_ANALYSIS}
                  markers={markers}
                  drawingKey={`equity:${symbol}`}
                  tradeLevels="on"
                  onSnapshot={snapToJournal}
                />
              ) : (
                <LiveIntradayChart symbol={symbol} timeframe={timeframe} height="tall" />
              )}
            </Card>

            <div className="stack">
              <Card
                title="Signal tally"
                subtitle="Standard technical conditions, counted"
                action={<Badge tone="info">derived</Badge>}
                footer="A transparent count of rules on past prices — not a forecast or recommendation."
              >
                {profile?.signals ? (
                  <div className="stack-sm">
                    <RatingGauge
                      rating={profile.signals.rating}
                      score={profile.signals.score}
                    />
                    <div className="signal-list">
                      {profile.signals.checks.map((check) => (
                        <div className="signal-row" key={check.id}>
                          <div>
                            <span>{check.label}</span>
                            <span className="signal-detail">{check.detail}</span>
                          </div>
                          <Badge
                            tone={
                              check.vote === "bullish"
                                ? "good"
                                : check.vote === "bearish"
                                  ? "bad"
                                  : "neutral"
                            }
                          >
                            {check.vote}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <EmptyState title="Needs at least 30 sessions" />
                )}
              </Card>

              <Card
                title="Higher timeframe"
                subtitle="Weekly and monthly structure for the SMC workflow"
                action={
                  <Badge
                    tone={
                      htfAlignment === "aligned-up"
                        ? "good"
                        : htfAlignment === "aligned-down"
                          ? "bad"
                          : "neutral"
                    }
                  >
                    {htfAlignment.replaceAll("-", " ")}
                  </Badge>
                }
                footer="NEPSE has no 4H session; weekly is the higher timeframe. Derived from stored daily candles."
              >
                {weeklyRead || monthlyRead ? (
                  <div className="stack-sm">
                    {[weeklyRead, monthlyRead].map((read) =>
                      read ? (
                        <div key={read.timeframe}>
                          <div
                            className="row"
                            style={{ justifyContent: "space-between" }}
                          >
                            <strong>
                              {read.timeframe === "1week" ? "Weekly" : "Monthly"}
                            </strong>
                            <Badge
                              tone={
                                read.trend === "up"
                                  ? "good"
                                  : read.trend === "down"
                                    ? "bad"
                                    : "neutral"
                              }
                            >
                              {read.trend}
                            </Badge>
                          </div>
                          <div className="muted tiny">
                            {read.bars} bars · RSI{" "}
                            {formatNumber(read.rsi14, 1)} · ATR{" "}
                            {formatNumber(read.atrPercent, 1)}%
                            {read.structure
                              ? ` · ${read.structure.type} ${read.structure.direction}`
                              : ""}
                          </div>
                        </div>
                      ) : null,
                    )}
                    {weeklyPatterns.length > 0 && (
                      <div className="muted tiny">
                        Weekly patterns:{" "}
                        {weeklyPatterns
                          .map(
                            (pattern) =>
                              `${pattern.name} (${pattern.status})`,
                          )
                          .join(", ")}
                      </div>
                    )}
                  </div>
                ) : (
                  <EmptyState title="Needs more history" />
                )}
              </Card>

              <Card
                title="Pivot levels"
                subtitle={`Classic pivots from ${last?.timestamp.slice(0, 10)} H/L/C`}
                action={<Badge tone="info">derived</Badge>}
              >
                {profile?.pivots && last ? (
                  <PivotLadder close={last.close} pivots={profile.pivots} />
                ) : (
                  <EmptyState title="Unavailable" />
                )}
              </Card>
            </div>
          </div>

          {companyDetail}

          <Card>
            <Tabs<DetailTab>
              label="Company analytics"
              value={tab}
              onChange={setTab}
              items={[
                { value: "performance", label: "Performance & risk" },
                { value: "seasonality", label: "Seasonality" },
                {
                  value: "patterns",
                  label: "Candlestick patterns",
                  count: profile?.patterns.length ?? 0,
                },
                {
                  value: "chart-patterns",
                  label: "Chart patterns",
                  count: chartPatterns.length,
                },
                {
                  value: "smart-money",
                  label: "Smart money",
                  count: smc
                    ? smc.orderBlocks.length + smc.fairValueGaps.length
                    : 0,
                },
                { value: "signal-history", label: "Signal history" },
                { value: "setups", label: "Trade setups" },
                { value: "ai", label: "AI outlook" },
                { value: "distribution", label: "Return distribution" },
              ]}
            />
            {profile && tab === "performance" && (
              <PerformancePanel profile={profile} analysis={analysis} risk={risk} />
            )}
            {tab === "seasonality" && <SeasonalityPanel candles={candles} />}
            {profile && tab === "patterns" && (
              <PatternPanel candles={candles} hits={profile.patterns} />
            )}
            {tab === "chart-patterns" && (
              <ChartPatternPanel candles={candles} patterns={chartPatterns} />
            )}
            {tab === "smart-money" && (
              <SmartMoneyPanel candles={candles} smc={smc} wyckoff={wyckoff} />
            )}
            {tab === "signal-history" && (
              <SignalHistoryPanel candles={candles} />
            )}
            {tab === "setups" && (
              <TradeSetupsPanel
                symbol={symbol}
                candles={candles}
                wyckoff={wyckoff}
              />
            )}
            {tab === "ai" && <AiOutlookPanel symbol={symbol} />}
            {tab === "distribution" && (
              <DistributionPanel candles={candles} sessionsPerYear={profile?.sessionsPerYear ?? 240} />
            )}
          </Card>

          {companies.length > 0 && company && (
            <PeerStrip
              sector={company.sector}
              symbol={symbol}
              peers={companies
                .filter(
                  (peer) =>
                    peer.sector === company.sector &&
                    peer.symbol !== symbol &&
                    peer.status === "active" &&
                    peer.instrumentType === company.instrumentType,
                )
                .slice(0, 24)
                .map((peer) => peer.symbol)}
              onOpenSymbol={onOpenSymbol}
            />
          )}
        </>
      )}
    </div>
  );
}

function PivotLadder({
  close,
  pivots,
}: {
  close: number;
  pivots: NonNullable<ReturnType<typeof quantProfile>["pivots"]>;
}) {
  const rows: Array<{ name: string; value: number; kind: "r" | "p" | "s" }> = [
    { name: "R3", value: pivots.r3, kind: "r" },
    { name: "R2", value: pivots.r2, kind: "r" },
    { name: "R1", value: pivots.r1, kind: "r" },
    { name: "P", value: pivots.pivot, kind: "p" },
    { name: "S1", value: pivots.s1, kind: "s" },
    { name: "S2", value: pivots.s2, kind: "s" },
    { name: "S3", value: pivots.s3, kind: "s" },
  ];
  return (
    <div className="levels">
      {rows.map((row) => {
        const distance = ((row.value - close) / close) * 100;
        return [
          <span className="lvl-name" key={`${row.name}-n`}>
            {row.name}
          </span>,
          <span key={`${row.name}-b`} className={`lvl-bar ${row.kind}`} />,
          <span key={`${row.name}-v`} className="right">
            {formatNumber(row.value)}{" "}
            <span className="subtle tiny">
              ({distance >= 0 ? "+" : ""}
              {distance.toFixed(1)}%)
            </span>
          </span>,
        ];
      })}
    </div>
  );
}

function PerformancePanel({
  profile,
  analysis,
  risk,
}: {
  profile: ReturnType<typeof quantProfile>;
  analysis: AnalysisResponse["analysis"];
  risk: ReturnType<typeof relativeRisk>;
}) {
  return (
    <div className="stack">
      <div>
        <h4 className="muted small" style={{ marginBottom: 8 }}>
          Point-to-point returns (calendar windows; blank when history is too short)
        </h4>
        <MiniStats
          items={(["1W", "1M", "3M", "6M", "YTD", "1Y", "3Y", "5Y"] as const).map(
            (key) => ({ label: key, value: <Delta value={profile.returns[key]} /> }),
          )}
        />
      </div>
      <div>
        <h4 className="muted small" style={{ marginBottom: 8 }}>
          Risk
        </h4>
        <MiniStats
          items={[
            { label: "Vol 1M", value: pct(profile.volatility1M), hint: "annualised" },
            { label: "Vol 3M", value: pct(profile.volatility3M), hint: "annualised" },
            { label: "Vol 1Y", value: pct(profile.volatility1Y), hint: "annualised" },
            { label: "Max DD 1Y", value: pct(profile.maxDrawdown1Y), tone: "down" },
            {
              label: "Max DD all",
              value: pct(profile.maxDrawdownAll),
              tone: "down",
              hint: "unadjusted prices",
            },
            {
              label: "From peak",
              value: pct(profile.currentDrawdown),
              hint: "all-time, unadjusted",
            },
            { label: "ATR 14", value: formatNumber(profile.atr14), hint: pct(profile.atrPercent) + " of close" },
            {
              label: "Beta / corr",
              value: risk ? `${risk.beta.toFixed(2)} / ${risk.correlation.toFixed(2)}` : "—",
              hint: "vs NEPSE, daily",
            },
          ]}
        />
      </div>
      <div>
        <h4 className="muted small" style={{ marginBottom: 8 }}>
          Trend and oscillators
        </h4>
        <MiniStats
          items={[
            { label: "SMA 20", value: formatNumber(analysis?.sma20) },
            { label: "SMA 50", value: formatNumber(analysis?.sma50) },
            { label: "SMA 200", value: formatNumber(analysis?.sma200) },
            { label: "EMA 20", value: formatNumber(analysis?.ema20) },
            {
              label: "MACD",
              value: formatNumber(profile.macd, 3),
              hint: `signal ${formatNumber(profile.macdSignal, 3)}`,
              tone: (profile.macdHistogram ?? 0) >= 0 ? "up" : "down",
            },
            {
              label: "Stoch %K/%D",
              value: `${formatNumber(profile.stochasticK, 0)} / ${formatNumber(profile.stochasticD, 0)}`,
            },
            {
              label: "Bollinger %B",
              value: pct(profile.bollingerPercentB, 0),
              hint: `${formatNumber(profile.bollingerLower)} – ${formatNumber(profile.bollingerUpper)}`,
            },
            {
              label: "50/200 cross",
              value: profile.cross
                ? profile.cross.type === "golden"
                  ? "Golden"
                  : "Death"
                : "None",
              hint: profile.cross
                ? `${profile.cross.sessionsAgo} sessions ago`
                : "in the last 20 sessions",
              tone: profile.cross
                ? profile.cross.type === "golden"
                  ? "up"
                  : "down"
                : undefined,
            },
          ]}
        />
      </div>
      <p className="muted small">
        Volatility is the sample standard deviation of daily log returns ×
        √(sessions per year), with sessions per year measured from this series
        rather than assumed. Drawdown is the decline from the running peak close.
        Beta and correlation use only dates present in both this series and the
        NEPSE index; nothing is interpolated.
      </p>
    </div>
  );
}

function SeasonalityPanel({ candles }: { candles: Candle[] }) {
  const months = useMemo(() => monthlyReturns(candles), [candles]);
  const years = useMemo(() => {
    const byYear = new Map<number, Map<number, number | null>>();
    for (const entry of months) {
      const map = byYear.get(entry.year) ?? new Map<number, number | null>();
      map.set(entry.month, entry.returnPercent);
      byYear.set(entry.year, map);
    }
    return [...byYear.entries()].sort((a, b) => b[0] - a[0]).slice(0, 12);
  }, [months]);

  const monthStats = useMemo(
    () =>
      MONTHS.map((_, index) => {
        const values = months
          .filter((entry) => entry.month === index + 1 && entry.returnPercent !== null)
          .map((entry) => entry.returnPercent!);
        if (values.length === 0) return { mean: null, hit: null, n: 0 };
        return {
          mean: values.reduce((s, v) => s + v, 0) / values.length,
          hit: (values.filter((v) => v > 0).length / values.length) * 100,
          n: values.length,
        };
      }),
    [months],
  );

  if (years.length === 0) return <EmptyState title="Not enough monthly history" />;

  return (
    <div className="stack">
      <div className="scroll-x">
        <div className="month-grid">
          <span className="mg-head" />
          {MONTHS.map((month) => (
            <span className="mg-head" key={month}>
              {month}
            </span>
          ))}
          <span className="mg-head">Year</span>
          {years.map(([year, map]) => {
            const values = [...map.values()].filter((v): v is number => v !== null);
            const compounded =
              values.length > 0
                ? (values.reduce((acc, v) => acc * (1 + v / 100), 1) - 1) * 100
                : null;
            return [
              <span className="mg-year" key={`${year}-y`}>
                {year}
              </span>,
              ...MONTHS.map((_, index) => {
                const value = map.get(index + 1);
                const style = heatStyle(value ?? null, 10);
                return (
                  <span
                    key={`${year}-${index}`}
                    className={`mg-cell ${value === undefined || value === null ? "mg-empty" : ""}`}
                    style={style}
                    title={
                      value === undefined
                        ? "no session stored"
                        : value === null
                          ? "previous month missing; not bridged"
                          : `${value.toFixed(2)}%`
                    }
                  >
                    {value === undefined || value === null ? "·" : value.toFixed(1)}
                  </span>
                );
              }),
              <span
                key={`${year}-t`}
                className="mg-cell mg-total"
                style={heatStyle(compounded, 30)}
              >
                {compounded === null ? "·" : compounded.toFixed(1)}
              </span>,
            ];
          })}
          <span className="mg-year">Avg</span>
          {monthStats.map((stat, index) => (
            <span
              key={`avg-${index}`}
              className="mg-cell mg-total"
              style={heatStyle(stat.mean, 5)}
              title={`${stat.n} months`}
            >
              {stat.mean === null ? "·" : stat.mean.toFixed(1)}
            </span>
          ))}
          <span className="mg-cell mg-empty" />
          <span className="mg-year">Up %</span>
          {monthStats.map((stat, index) => (
            <span key={`hit-${index}`} className="mg-cell">
              {stat.hit === null ? "·" : stat.hit.toFixed(0)}
            </span>
          ))}
          <span className="mg-cell mg-empty" />
        </div>
      </div>
      <p className="muted small">
        Month-end close vs previous month-end close (percent). A month whose
        previous month has no stored session is left blank instead of bridged.
        “Avg” and “Up %” use every stored year, not just the rows shown.
        Prices are unadjusted, so bonus/rights months can show artificial drops.
      </p>
    </div>
  );
}

function PatternPanel({ candles, hits }: { candles: Candle[]; hits: PatternHit[] }) {
  const sorted = useMemo(
    () => [...candles].sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [candles],
  );
  const rows = useMemo(
    () =>
      [...hits].reverse().map((hit) => {
        const base = sorted[hit.index]?.close ?? null;
        const ahead = sorted[hit.index + 5]?.close ?? null;
        return {
          hit,
          close: base,
          forward5:
            base !== null && ahead !== null && base > 0
              ? ((ahead - base) / base) * 100
              : null,
        };
      }),
    [hits, sorted],
  );
  const summary = useMemo(() => {
    const byBias = (bias: string) => rows.filter((row) => row.hit.bias === bias);
    const avg = (list: typeof rows) => {
      const values = list.map((r) => r.forward5).filter((v): v is number => v !== null);
      return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
    };
    return {
      bullish: byBias("bullish").length,
      bearish: byBias("bearish").length,
      neutral: byBias("neutral").length,
      bullishAvg: avg(byBias("bullish")),
      bearishAvg: avg(byBias("bearish")),
    };
  }, [rows]);

  return (
    <div className="stack">
      <PatternGuide hits={hits} />
      {rows.length === 0 ? (
        <EmptyState title="No patterns detected in the last 120 sessions" />
      ) : (
        <>
          <MiniStats
            items={[
              { label: "Bullish", value: summary.bullish, tone: "up" },
              { label: "Bearish", value: summary.bearish, tone: "down" },
              { label: "Neutral", value: summary.neutral },
              {
                label: "Avg +5 after bull",
                value: <Delta value={summary.bullishAvg} />,
                hint: "this series only",
              },
              {
                label: "Avg +5 after bear",
                value: <Delta value={summary.bearishAvg} />,
                hint: "this series only",
              },
            ]}
          />
          <div className="table-scroll short">
            <table className="table">
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Pattern</th>
                  <th>Bias</th>
                  <th className="right">Span</th>
                  <th className="right">Close</th>
                  <th className="right">Next 5 sessions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ hit, close, forward5 }) => (
                  <tr key={`${hit.index}-${hit.id}`}>
                    <td className="muted">{hit.timestamp.slice(0, 10)}</td>
                    <td>
                      <strong>{hit.name}</strong>
                    </td>
                    <td>
                      <Badge
                        tone={
                          hit.bias === "bullish"
                            ? "good"
                            : hit.bias === "bearish"
                              ? "bad"
                              : "neutral"
                        }
                      >
                        {hit.bias}
                      </Badge>
                    </td>
                    <td className="right muted">{hit.span}</td>
                    <td className="right">{formatNumber(close)}</td>
                    <td className="right">
                      {forward5 === null ? (
                        <span className="subtle">pending</span>
                      ) : (
                        <Delta value={forward5} />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">
            “Next 5 sessions” is what actually happened after each pattern in this
            series — a small, descriptive sample, not evidence that the pattern
            predicts anything.
          </p>
        </>
      )}
    </div>
  );
}

function downloadSetupPython(setup: TradeSetup): void {
  const script = `# NEPSE Terminal — research export, not an execution bot.
# Source: stored end-of-day candles. Verify every level before using it.
# This script places no orders and connects to no broker.

SETUP = {
    "symbol": "${setup.symbol}",
    "system": "${setup.system}",
    "label": "${setup.label.replaceAll('"', '\\"')}",
    "side": "${setup.side}",
    "entry": ${setup.entry},
    "stop": ${setup.stop},
    "targets": [${setup.targets.join(", ")}],
    "risk_per_share": ${setup.riskPerShare},
    "reward_per_share": ${setup.rewardPerShare},
    "risk_reward": ${setup.riskReward},
    "confidence": ${setup.confidence},
    "as_of": "${setup.timestamp.slice(0, 10)}",
}


def main() -> None:
    print(f"{SETUP['symbol']} {SETUP['label']} ({SETUP['side']})")
    print(f"Entry {SETUP['entry']}  stop {SETUP['stop']}  targets {SETUP['targets']}")
    print(f"Risk/share {SETUP['risk_per_share']}  reward/share {SETUP['reward_per_share']}")
    print("Research export only. No order is placed.")


if __name__ == "__main__":
    main()
`;
  const blob = new Blob([script], { type: "text/x-python;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${setup.symbol}-${setup.system}-setup.py`;
  anchor.click();
  URL.revokeObjectURL(url);
}

function TradeSetupsPanel({
  symbol,
  candles,
  wyckoff,
}: {
  symbol: string;
  candles: Candle[];
  wyckoff: WyckoffAnalysis | null;
}) {
  const settings = useMemo(() => loadSignalSettings(), []);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [capital, setCapital] = useState(100_000);
  const [riskPercent, setRiskPercent] = useState(1);
  const setups = useMemo(
    () =>
      candles.length >= 20
        ? detectTradeSetups(candles.slice(-600), { symbol, limit: 40 })
        : [],
    [candles, symbol],
  );
  const selected =
    setups.find((setup) => setup.id === selectedId) ?? setups[0] ?? null;
  const mctPhase =
    settings.mctMode === "manual"
      ? settings.mctPhase
      : (wyckoff?.phase ?? "unknown");
  const quantity = selected
    ? Math.floor((capital * riskPercent) / 100 / selected.riskPerShare)
    : 0;
  const riskAmount = selected ? quantity * selected.riskPerShare : 0;
  const rewardAmount = selected ? quantity * selected.rewardPerShare : 0;
  const positionValue = selected ? quantity * selected.entry : 0;

  return (
    <div className="stack">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div className="row">
          <Badge tone={settings.mctMode === "auto" ? "info" : "neutral"}>
            MCT {settings.mctMode}
          </Badge>
          <span className="muted small">
            Market Cycle Tracker: {MCT_PHASE_LABELS[mctPhase]}
          </span>
        </div>
        <button
          type="button"
          className="linklike"
          onClick={() => {
            window.location.hash = "#/setup-scanner";
          }}
        >
          Open the setup scanner →
        </button>
      </div>

      {setups.length === 0 ? (
        <EmptyState title="No recent setups in the stored candles" />
      ) : (
        <div className="table-scroll tall">
          <table className="table">
            <thead>
              <tr>
                <th>System</th>
                <th>Setup</th>
                <th>Side</th>
                <th>Status</th>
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
              {setups.map((setup) => (
                <tr
                  key={setup.id}
                  className={setup.id === selected?.id ? "row-active" : ""}
                  onClick={() => setSelectedId(setup.id)}
                >
                  <td>
                    <Badge
                      tone={
                        settings.systems[setup.system] === "auto"
                          ? "good"
                          : settings.systems[setup.system] === "manual"
                            ? "warn"
                            : "neutral"
                      }
                    >
                      {setup.system}
                    </Badge>
                  </td>
                  <td>
                    <strong>{setup.label}</strong>
                    <div className="cell-sub muted tiny">
                      {setup.reasons.slice(0, 2).join(" · ")}
                    </div>
                  </td>
                  <td>
                    <Badge tone={setup.side === "buy" ? "good" : "bad"}>
                      {setup.side}
                    </Badge>
                  </td>
                  <td className="muted">{setup.status}</td>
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

      {selected && (
        <div className="grid two">
          <div>
            <span className="chart-panel-title">Trade calculator</span>
            <p className="muted small">
              {selected.symbol} · {selected.label} · {selected.side} ·{" "}
              {selected.riskReward.toFixed(2)}× reward:risk
            </p>
            <div className="form-grid">
              <label>
                <span>Capital (NPR)</span>
                <input
                  type="number"
                  min={0}
                  value={capital}
                  onChange={(event) => setCapital(Number(event.target.value))}
                />
              </label>
              <label>
                <span>Risk per trade (%)</span>
                <input
                  type="number"
                  min={0.1}
                  max={100}
                  step={0.1}
                  value={riskPercent}
                  onChange={(event) => setRiskPercent(Number(event.target.value))}
                />
              </label>
            </div>
            <MiniStats
              items={[
                { label: "Position size", value: quantity.toLocaleString("en-US"), hint: "shares" },
                { label: "Position value", value: formatNumber(positionValue, 0), hint: "at entry" },
                { label: "Risk", value: formatNumber(riskAmount, 0), hint: "at stop" },
                { label: "Reward", value: formatNumber(rewardAmount, 0), hint: "at target 1" },
                { label: "Risk/share", value: formatNumber(selected.riskPerShare) },
                { label: "Reward/share", value: formatNumber(selected.rewardPerShare) },
              ]}
            />
            <div className="form-actions">
              <button
                type="button"
                className="button button-ghost"
                onClick={() => downloadSetupPython(selected)}
              >
                Python research export
              </button>
            </div>
            <p className="muted tiny">
              The Python file only prints the geometry; it places no orders and
              connects to no broker. NEPSE delivery has no general short leg, so
              sell setups are research for exits or short-side study.
            </p>
          </div>
          <div>
            <span className="chart-panel-title">Why this setup</span>
            <ul className="stack-sm">
              {selected.reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="muted small">
              Status <strong>{selected.status}</strong>. A waiting setup becomes
              actionable when price reaches the entry; a triggered setup is at
              the level now. Stops and targets are geometry, not advice.
            </p>
            <p className="muted small">
              MCT is the Market Cycle Tracker. In auto mode it follows the
              Wyckoff phase; in manual mode it uses the phase pinned in
              Settings → Signals &amp; automation.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function AiOutlookPanel({ symbol }: { symbol: string }) {
  const state = useApi<AiOutlookResponse>(
    `/api/ai/outlook?symbol=${encodeURIComponent(symbol)}`,
  );
  if (state.error) return <Notice tone="error">{state.error}</Notice>;
  const outlook = state.data?.outlook;
  if (!outlook) return <Spinner label="Fitting the local model" />;
  if (!outlook.available) {
    return (
      <div className="stack">
        <EmptyState title="Not enough history for an out-of-sample model" />
        <p className="muted small">{outlook.reason}</p>
      </div>
    );
  }
  const probability = (outlook.probability ?? 0) * 100;
  const base = outlook.baseRate ?? 0;
  const edge = outlook.edge ?? 0;
  const metrics = outlook.metrics;
  const maxContribution = Math.max(
    0.001,
    ...outlook.contributions.map((item) => Math.abs(item.contribution)),
  );
  return (
    <div className="stack">
      <Notice tone={outlook.reliability === "good" ? "info" : "warn"}>
        <strong>Next-session direction: {probability.toFixed(1)}%.</strong>{" "}
        The symbol's historical up-rate is {base.toFixed(1)}%, so the model
        adds {edge >= 0 ? "+" : ""}
        {edge.toFixed(1)} points. Out-of-sample sample:{" "}
        {metrics?.sample ?? 0}; reliability: {outlook.reliability}. This is
        statistics from stored candles, not advice or a guarantee.
        {metrics &&
          metrics.accuracy !== null &&
          metrics.majorityRate !== null &&
          metrics.accuracy <= metrics.majorityRate && (
            <>
              {" "}
              <strong>
                Accuracy does not beat the {metrics.majorityRate.toFixed(1)}%
                always-one-class baseline, so the model has no demonstrated
                skill here.
              </strong>
            </>
          )}
      </Notice>

      <div className="ai-prob">
        <div className="ai-prob-bar">
          <span
            style={{
              width: `${Math.min(100, Math.max(0, probability))}%`,
            }}
          />
        </div>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <span className="muted tiny">0% bearish</span>
          <Badge
            tone={
              outlook.direction === "bullish"
                ? "good"
                : outlook.direction === "bearish"
                  ? "bad"
                  : "neutral"
            }
          >
            {outlook.direction}
          </Badge>
          <span className="muted tiny">100% bullish</span>
        </div>
      </div>

      <MiniStats
        items={[
          { label: "Probability", value: `${probability.toFixed(1)}%` },
          { label: "Base rate", value: `${base.toFixed(1)}%` },
          {
            label: "Edge",
            value: `${edge >= 0 ? "+" : ""}${edge.toFixed(1)} pp`,
            tone: edge >= 0 ? "up" : "down",
          },
          {
            label: "Walk-forward accuracy",
            value:
              metrics?.accuracy === null || metrics?.accuracy === undefined
                ? "—"
                : `${metrics.accuracy.toFixed(1)}%`,
            hint:
              metrics?.majorityRate === null || metrics?.majorityRate === undefined
                ? `n=${metrics?.sample ?? 0}`
                : `vs ${metrics.majorityRate.toFixed(1)}% baseline`,
          },
          {
            label: "Majority baseline",
            value:
              metrics?.majorityRate === null ||
              metrics?.majorityRate === undefined
                ? "—"
                : `${metrics.majorityRate.toFixed(1)}%`,
            hint: "always one class",
          },
          {
            label: "AUC",
            value:
              metrics?.auc === null || metrics?.auc === undefined
                ? "—"
                : metrics.auc.toFixed(1),
            hint: "50 = no skill",
          },
          {
            label: "Brier",
            value:
              metrics?.brier === null || metrics?.brier === undefined
                ? "—"
                : metrics.brier.toFixed(3),
            hint: "lower is better",
          },
        ]}
      />

      <div className="grid two">
        <div>
          <span className="chart-panel-title">Expected range</span>
          {outlook.expectedRange ? (
            <p>
              <strong>
                {formatNumber(outlook.expectedRange.low)} –{" "}
                {formatNumber(outlook.expectedRange.high)}
              </strong>
              <br />
              <span className="muted small">{outlook.expectedRange.basis}</span>
            </p>
          ) : (
            <p className="muted">Unavailable</p>
          )}
          <span className="chart-panel-title">Reference geometry</span>
          {outlook.referenceLevels ? (
            <p>
              <strong>
                Stop {formatNumber(outlook.referenceLevels.stop)} · Target{" "}
                {formatNumber(outlook.referenceLevels.target)}
              </strong>
              <br />
              <span className="muted small">
                {outlook.referenceLevels.basis}
              </span>
            </p>
          ) : (
            <p className="muted">No directional setup</p>
          )}
        </div>
        <div>
          <span className="chart-panel-title">What moved the probability</span>
          <div className="ai-contrib">
            {outlook.contributions.slice(0, 8).map((item) => (
              <div className="ai-contrib-row" key={item.name}>
                <span>{item.name}</span>
                <div
                  className={`ai-bar ${item.contribution < 0 ? "negative" : ""}`}
                >
                  <span
                    style={{
                      width: `${(Math.abs(item.contribution) / maxContribution) * 100}%`,
                    }}
                  />
                </div>
                <span className="right muted">
                  {item.contribution >= 0 ? "+" : ""}
                  {item.contribution.toFixed(2)}
                </span>
              </div>
            ))}
          </div>
          <p className="muted tiny">
            Log-odds contribution of the standardised feature at the latest
            close. It explains the model, not the market.
          </p>
        </div>
      </div>

      {metrics && metrics.calibration.length > 0 && (
        <div>
          <span className="chart-panel-title">Calibration</span>
          <div className="table-scroll short">
            <table className="table">
              <thead>
                <tr>
                  <th>Predicted bin</th>
                  <th className="right">Count</th>
                  <th className="right">Mean predicted</th>
                  <th className="right">Actual up-rate</th>
                </tr>
              </thead>
              <tbody>
                {metrics.calibration.map((bin) => (
                  <tr key={`${bin.low}-${bin.high}`}>
                    <td>
                      {Math.round(bin.low * 100)}–{Math.round(bin.high * 100)}%
                    </td>
                    <td className="right">{bin.count}</td>
                    <td className="right">{bin.predicted.toFixed(1)}%</td>
                    <td
                      className={
                        bin.actual >= bin.predicted
                          ? "right tone-up"
                          : "right tone-down"
                      }
                    >
                      {bin.actual.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="muted small">{outlook.note}</p>
    </div>
  );
}

const HISTORY_SYSTEMS: Array<{ value: SetupSystem; label: string }> = [
  { value: "chart-pattern", label: "Chart patterns" },
  { value: "smc", label: "SMC / ICT" },
  { value: "vsa", label: "VSA" },
  { value: "wyckoff", label: "Wyckoff" },
  { value: "divergence", label: "Divergence" },
  { value: "mean-reversion", label: "Mean reversion" },
  { value: "turtle", label: "Turtle / Donchian" },
  { value: "price-action", label: "Price action" },
  { value: "momentum", label: "Momentum" },
];

function signalStat(
  history: SetupHistory,
  horizon: number,
): {
  winRate: string;
  sample: number;
  ci: string;
  avgReturn: number | null;
  avgMfe: number | null;
  avgMae: number | null;
} | null {
  const stats = history.stats.find((item) => item.horizon === horizon);
  if (!stats || stats.sample === 0) return null;
  return {
    winRate:
      stats.winRate === null ? "—" : `${stats.winRate.toFixed(1)}%`,
    sample: stats.sample,
    ci:
      stats.winRateLow === null || stats.winRateHigh === null
        ? "—"
        : `${stats.winRateLow.toFixed(1)}–${stats.winRateHigh.toFixed(1)}%`,
    avgReturn: stats.avgReturn,
    avgMfe: stats.avgMfe,
    avgMae: stats.avgMae,
  };
}

function SignalHistoryPanel({ candles }: { candles: Candle[] }) {
  const [system, setSystem] = useState<SetupSystem>("chart-pattern");
  const [bias, setBias] = useState<"all" | SetupBias>("all");
  const history = useMemo<SetupHistory | null>(
    () =>
      candles.length >= 60
        ? setupHistory(candles, system, {
            ...(bias === "all" ? {} : { bias }),
          })
        : null,
    [candles, system, bias],
  );
  if (!history) return <EmptyState title="Needs at least 60 sessions" />;
  const five = signalStat(history, 5);
  const ten = signalStat(history, 10);
  const twenty = signalStat(history, 20);
  const rows = [...history.signals].reverse().slice(0, 60);

  return (
    <div className="stack">
      <div className="filters">
        <label>
          <span>Setup system</span>
          <select
            value={system}
            onChange={(event) => setSystem(event.target.value as SetupSystem)}
          >
            {HISTORY_SYSTEMS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Direction</span>
          <select
            value={bias}
            onChange={(event) =>
              setBias(event.target.value as "all" | SetupBias)
            }
          >
            <option value="all">All signals</option>
            <option value="bullish">Bullish only</option>
            <option value="bearish">Bearish only</option>
          </select>
        </label>
      </div>

      <MiniStats
        items={[
          { label: "Signals", value: history.signals.length },
          {
            label: "5-session win",
            value: five?.winRate ?? "—",
            hint: five
              ? `n=${five.sample} · 95% CI ${five.ci}`
              : "no completed sample",
          },
          {
            label: "5-session avg",
            value: <Delta value={five?.avgReturn ?? null} />,
            hint: "directional, gross",
          },
          {
            label: "10-session win",
            value: ten?.winRate ?? "—",
            hint: ten ? `n=${ten.sample} · CI ${ten.ci}` : "no sample",
          },
          {
            label: "20-session win",
            value: twenty?.winRate ?? "—",
            hint: twenty ? `n=${twenty.sample}` : "no sample",
          },
          {
            label: "Avg MFE / MAE 5",
            value: `${formatNumber(five?.avgMfe, 1)} / ${formatNumber(five?.avgMae, 1)}`,
            hint: "percent",
          },
        ]}
      />

      {rows.length === 0 ? (
        <EmptyState title="No signals for this system in the stored history" />
      ) : (
        <div className="table-scroll tall">
          <table className="table">
            <thead>
              <tr>
                <th>Session</th>
                <th>Signal</th>
                <th>Bias</th>
                <th className="right">Close</th>
                <th className="right">+5</th>
                <th className="right">+10</th>
                <th className="right">MFE / MAE 5</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((signal) => {
                const outcome5 = signal.outcomes.find(
                  (outcome) => outcome.horizon === 5,
                );
                const outcome10 = signal.outcomes.find(
                  (outcome) => outcome.horizon === 10,
                );
                return (
                  <tr key={`${signal.label}-${signal.index}`}>
                    <td className="muted">
                      {signal.timestamp.slice(0, 10)}
                    </td>
                    <td>{signal.label}</td>
                    <td>
                      <Badge
                        tone={signal.bias === "bullish" ? "good" : "bad"}
                      >
                        {signal.bias}
                      </Badge>
                    </td>
                    <td className="right">{formatNumber(signal.close)}</td>
                    <td className="right">
                      <Delta value={outcome5?.directionalReturn ?? null} />
                    </td>
                    <td className="right">
                      <Delta value={outcome10?.directionalReturn ?? null} />
                    </td>
                    <td className="right muted">
                      {outcome5
                        ? `${outcome5.mfe.toFixed(1)} / ${outcome5.mae.toFixed(1)}`
                        : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="muted small">
        {history.note} A signal is dated on the close that made it visible;
        later data is what actually happened, not a prediction. The 95%
        interval is a Wilson band, so a short sample stays visibly wide.
      </p>
    </div>
  );
}

function ChartPatternPanel({
  candles,
  patterns,
}: {
  candles: Candle[];
  patterns: ChartPatternHit[];
}) {
  const sorted = useMemo(
    () => [...candles].sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [candles],
  );
  const rows = useMemo(() => [...patterns].reverse(), [patterns]);
  if (rows.length === 0) {
    return (
      <EmptyState title="No chart patterns detected" />
    );
  }
  const count = (status: string) =>
    rows.filter((pattern) => pattern.status === status).length;
  return (
    <div className="stack">
      <MiniStats
        items={[
          { label: "Confirmed", value: count("confirmed"), tone: "up" },
          { label: "Forming", value: count("forming") },
          { label: "Failed", value: count("failed"), tone: "down" },
          {
            label: "Reversal",
            value: rows.filter((pattern) => pattern.category === "reversal").length,
          },
          {
            label: "Continuation",
            value: rows.filter((pattern) => pattern.category === "continuation").length,
          },
        ]}
      />
      <div className="table-scroll tall">
        <table className="table">
          <thead>
            <tr>
              <th>Last pivot</th>
              <th>Pattern</th>
              <th>Type</th>
              <th>Bias</th>
              <th>Status</th>
              <th className="right">Neckline</th>
              <th className="right">Measured move</th>
              <th className="right">Confidence</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((pattern) => (
              <tr key={`${pattern.type}-${pattern.endIndex}`}>
                <td className="muted">
                  {sorted[pattern.endIndex]?.timestamp.slice(0, 10) ?? "—"}
                </td>
                <td>
                  <strong>{pattern.name}</strong>
                  <div className="cell-sub muted tiny">{pattern.description}</div>
                </td>
                <td className="muted">{pattern.category}</td>
                <td>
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
                </td>
                <td>
                  <Badge
                    tone={
                      pattern.status === "confirmed"
                        ? "good"
                        : pattern.status === "failed"
                          ? "bad"
                          : "warn"
                    }
                  >
                    {pattern.status}
                  </Badge>
                </td>
                <td className="right">{formatNumber(pattern.neckline)}</td>
                <td className="right">{formatNumber(pattern.target)}</td>
                <td className="right">
                  {Math.round(pattern.confidence * 100)}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small">
        Patterns are fitted to confirmed fractal pivots. The measured move is
        the textbook height projection, not a forecast; a forming pattern can
        still fail.
      </p>
    </div>
  );
}

const SMART_MONEY_TONE: Record<
  SmartMoneyLevel,
  "good" | "warn" | "bad" | "neutral" | "info"
> = {
  High: "good",
  Medium: "info",
  Low: "neutral",
  None: "neutral",
};

function SmartMoneyPanel({
  candles,
  smc,
  wyckoff,
}: {
  candles: Candle[];
  smc: SmcAnalysis | null;
  wyckoff: WyckoffAnalysis | null;
}) {
  const sorted = useMemo(
    () => [...candles].sort((a, b) => a.timestamp.localeCompare(b.timestamp)),
    [candles],
  );
  const read = useMemo(
    () => smartMoneyRead(sorted, smc, wyckoff?.phase ?? null),
    [sorted, smc, wyckoff],
  );
  if (!smc) return <EmptyState title="Needs at least 15 sessions" />;
  const range = smc.dealingRange;
  const openBlocks = smc.orderBlocks.filter((block) => !block.invalidated);
  const openGaps = smc.fairValueGaps.filter((gap) => !gap.filled);
  const openPools = smc.liquidityPools.filter((pool) => !pool.swept);

  return (
    <div className="stack">
      {read && (
        <>
          <MiniStats
            items={[
              {
                label: "Smart money",
                value: (
                  <Badge tone={SMART_MONEY_TONE[read.level]}>{read.level}</Badge>
                ),
                hint: `evidence score ${read.score}/9`,
              },
              {
                label: "Bias",
                value:
                  read.bias === "buy"
                    ? "Buy"
                    : read.bias === "sell"
                      ? "Sell"
                      : "Neutral",
                tone:
                  read.bias === "buy"
                    ? "up"
                    : read.bias === "sell"
                      ? "down"
                      : "flat",
                hint: "structure, sweeps, range zone and trend",
              },
              {
                label: "Buy target",
                value: formatNumber(read.buyTarget),
                tone: "up",
                hint: `${formatNumber(read.buyZone.low)} – ${formatNumber(read.buyZone.high)} · ${read.buyBasis}`,
              },
              {
                label: "Sell target",
                value: formatNumber(read.sellTarget),
                tone: "down",
                hint: `${formatNumber(read.sellZone.low)} – ${formatNumber(read.sellZone.high)} · ${read.sellBasis}`,
              },
            ]}
          />
          {read.reasons.length > 0 && (
            <p className="muted small">
              Evidence: {read.reasons.join(" · ")}.
            </p>
          )}
          <p className="muted small">
            Buy target is the nearest demand level at or below the last close;
            sell target is the nearest supply level at or above it. These are
            structural levels from stored candles, not advice.
          </p>
        </>
      )}

      <MiniStats
        items={[
          {
            label: "Wyckoff phase",
            value:
              wyckoff && wyckoff.phase !== "unknown" ? wyckoff.phase : "—",
            hint: wyckoff ? `${Math.round(wyckoff.confidence * 100)}% fit` : "needs history",
          },
          {
            label: "Order blocks",
            value: openBlocks.length,
            hint: `${smc.orderBlocks.filter((block) => !block.mitigated).length} fresh`,
          },
          {
            label: "Fair-value gaps",
            value: openGaps.length,
            hint: `${smc.fairValueGaps.length} total`,
          },
          {
            label: "Liquidity pools",
            value: openPools.length,
            hint: `${smc.liquidityPools.length} total`,
          },
          { label: "Sweeps", value: smc.sweeps.length },
        ]}
      />

      {range ? (
        <div className="table-scroll short">
          <table className="table">
            <thead>
              <tr>
                <th>Dealing range</th>
                <th className="right">Price</th>
                <th>Read</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Range high</td>
                <td className="right">{formatNumber(range.high)}</td>
                <td className="muted">Premium above equilibrium</td>
              </tr>
              <tr>
                <td>Equilibrium 50%</td>
                <td className="right">{formatNumber(range.equilibrium)}</td>
                <td className="muted">Midpoint</td>
              </tr>
              <tr>
                <td>Range low</td>
                <td className="right">{formatNumber(range.low)}</td>
                <td className="muted">Discount below equilibrium</td>
              </tr>
              <tr>
                <td>OTE buy 62–79%</td>
                <td className="right">
                  {formatNumber(range.oteBuyLow)} – {formatNumber(range.oteBuyHigh)}
                </td>
                <td className="muted">Discount entry band</td>
              </tr>
              <tr>
                <td>OTE sell 62–79%</td>
                <td className="right">
                  {formatNumber(range.oteSellLow)} – {formatNumber(range.oteSellHigh)}
                </td>
                <td className="muted">Premium entry band</td>
              </tr>
              <tr>
                <td>Last close position</td>
                <td className="right">{Math.round(range.position * 100)}%</td>
                <td>
                  <Badge
                    tone={
                      range.zone === "premium"
                        ? "bad"
                        : range.zone === "discount"
                          ? "good"
                          : "neutral"
                    }
                  >
                    {range.zone}
                  </Badge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <EmptyState title="Dealing range unavailable" />
      )}

      <div className="table-scroll short">
        <table className="table">
          <thead>
            <tr>
              <th>Kind</th>
              <th>Formed</th>
              <th>Origin</th>
              <th className="right">Zone</th>
              <th className="right">Strength</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {openBlocks.length === 0 ? (
              <tr>
                <td colSpan={6} className="muted">
                  No un-invalidated order blocks in the scan.
                </td>
              </tr>
            ) : (
              openBlocks
                .slice(-12)
                .reverse()
                .map((block) => (
                  <tr key={`${block.candleIndex}-${block.kind}`}>
                    <td>
                      <Badge tone={block.kind === "bullish" ? "good" : "bad"}>
                        {block.kind}
                      </Badge>
                    </td>
                    <td className="muted">
                      {sorted[block.candleIndex]?.timestamp.slice(0, 10) ?? "—"}
                    </td>
                    <td className="muted">displacement</td>
                    <td className="right">
                      {formatNumber(block.low)} – {formatNumber(block.high)}
                    </td>
                    <td className="right">{block.strength.toFixed(1)}× ATR</td>
                    <td>
                      {block.mitigated ? (
                        <Badge tone="warn">mitigated</Badge>
                      ) : (
                        <Badge tone="good">fresh</Badge>
                      )}
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-scroll short">
        <table className="table">
          <thead>
            <tr>
              <th>Kind</th>
              <th>Session</th>
              <th>Origin</th>
              <th className="right">Gap</th>
              <th className="right">Size</th>
            </tr>
          </thead>
          <tbody>
            {openGaps.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  No unfilled three-candle imbalances.
                </td>
              </tr>
            ) : (
              openGaps
                .slice(-12)
                .reverse()
                .map((gap) => (
                  <tr key={`${gap.index}-${gap.kind}`}>
                    <td>
                      <Badge tone={gap.kind === "bullish" ? "good" : "bad"}>
                        {gap.kind}
                      </Badge>
                    </td>
                    <td className="muted">
                      {sorted[gap.index]?.timestamp.slice(0, 10) ?? "—"}
                    </td>
                    <td className="muted">3-candle imbalance</td>
                    <td className="right">
                      {formatNumber(gap.low)} – {formatNumber(gap.high)}
                    </td>
                    <td className="right">{gap.sizePct.toFixed(2)}%</td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-scroll short">
        <table className="table">
          <thead>
            <tr>
              <th>Side</th>
              <th>Type</th>
              <th className="right">Price</th>
              <th className="right">Touches</th>
              <th>State</th>
            </tr>
          </thead>
          <tbody>
            {openPools.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  No unswept equal highs/lows in the scan.
                </td>
              </tr>
            ) : (
              openPools
                .slice(-12)
                .reverse()
                .map((pool) => (
                  <tr key={`${pool.kind}-${pool.price}`}>
                    <td>
                      <Badge tone={pool.kind === "buy-side" ? "bad" : "good"}>
                        {pool.kind}
                      </Badge>
                    </td>
                    <td className="muted">equal {pool.kind === "buy-side" ? "highs" : "lows"}</td>
                    <td className="right">{formatNumber(pool.price)}</td>
                    <td className="right">{pool.indexes.length}</td>
                    <td>
                      <Badge tone="good">unswept</Badge>
                    </td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      <div className="table-scroll short">
        <table className="table">
          <thead>
            <tr>
              <th>Type</th>
              <th>Session</th>
              <th>Read</th>
              <th>Direction</th>
              <th className="right">Level</th>
            </tr>
          </thead>
          <tbody>
            {smc.structure.length === 0 ? (
              <tr>
                <td colSpan={5} className="muted">
                  No BOS/CHoCH in the scan.
                </td>
              </tr>
            ) : (
              smc.structure
                .slice(-12)
                .reverse()
                .map((event, index) => (
                  <tr key={`${event.index}-${event.type}-${index}`}>
                    <td>
                      <Badge tone={event.direction === "bullish" ? "good" : "bad"}>
                        {event.type}
                      </Badge>
                    </td>
                    <td className="muted">
                      {sorted[event.index]?.timestamp.slice(0, 10) ?? "—"}
                    </td>
                    <td className="muted">
                      {event.type === "BOS" ? "break of structure" : "change of character"}
                    </td>
                    <td className="muted">{event.direction}</td>
                    <td className="right">{formatNumber(event.level)}</td>
                  </tr>
                ))
            )}
          </tbody>
        </table>
      </div>

      <p className="muted small">
        Smart-money zones are geometric readings of past candles: the last
        opposing candle before a displacement, a three-candle imbalance, equal
        highs/lows and the current dealing range. They describe structure, not
        a forecast or a recommendation.
      </p>
    </div>
  );
}

function DistributionPanel({
  candles,
  sessionsPerYear,
}: {
  candles: Candle[];
  sessionsPerYear: number;
}) {
  const stats = useMemo(() => {
    const closes = [...candles]
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map((c) => c.close)
      .slice(-(sessionsPerYear + 1));
    const returns = logReturns(closes).map((r) => r * 100);
    if (returns.length < 20) return null;
    const n = returns.length;
    const mean = returns.reduce((s, v) => s + v, 0) / n;
    const variance = returns.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1);
    const sd = Math.sqrt(variance);
    const skew =
      sd > 0 ? returns.reduce((s, v) => s + ((v - mean) / sd) ** 3, 0) / n : 0;
    const kurt =
      sd > 0 ? returns.reduce((s, v) => s + ((v - mean) / sd) ** 4, 0) / n - 3 : 0;
    const sortedReturns = [...returns].sort((a, b) => a - b);
    const var95 = sortedReturns[Math.floor(0.05 * n)] ?? null;
    const bins = 31;
    const bound = Math.max(Math.abs(sortedReturns[0]!), Math.abs(sortedReturns.at(-1)!), 0.5);
    const width = (2 * bound) / bins;
    const counts = new Array<number>(bins).fill(0);
    for (const value of returns) {
      const index = Math.min(bins - 1, Math.max(0, Math.floor((value + bound) / width)));
      counts[index] = (counts[index] ?? 0) + 1;
    }
    return {
      n,
      mean,
      sd,
      skew,
      kurt,
      var95,
      best: sortedReturns.at(-1)!,
      worst: sortedReturns[0]!,
      upDays: (returns.filter((r) => r > 0).length / n) * 100,
      flatDays: (returns.filter((r) => r === 0).length / n) * 100,
      counts,
      bound,
      width,
    };
  }, [candles, sessionsPerYear]);

  if (!stats) return <EmptyState title="Needs at least 20 daily returns" />;
  const max = Math.max(...stats.counts, 1);

  return (
    <div className="stack">
      <div className="histogram" role="img" aria-label="Histogram of daily returns over the last year">
        {stats.counts.map((count, index) => {
          const centre = -stats.bound + (index + 0.5) * stats.width;
          return (
            <span
              key={index}
              className={centre < -stats.width / 2 ? "neg" : centre > stats.width / 2 ? "pos" : ""}
              style={{ height: `${(count / max) * 100}%` }}
              title={`${centre.toFixed(2)}%: ${count} days`}
            />
          );
        })}
      </div>
      <div className="range-labels">
        <span>−{stats.bound.toFixed(1)}%</span>
        <span>0</span>
        <span>+{stats.bound.toFixed(1)}%</span>
      </div>
      <MiniStats
        items={[
          { label: "Sessions", value: stats.n, hint: "last ~1 year" },
          { label: "Mean / day", value: pct(stats.mean, 3) },
          { label: "Std dev / day", value: pct(stats.sd, 2) },
          { label: "Skew", value: stats.skew.toFixed(2) },
          { label: "Excess kurtosis", value: stats.kurt.toFixed(2) },
          { label: "Hist. VaR 95%", value: pct(stats.var95), tone: "down", hint: "5th percentile day" },
          { label: "Best day", value: pct(stats.best), tone: "up" },
          { label: "Worst day", value: pct(stats.worst), tone: "down" },
          { label: "Up days", value: pct(stats.upDays, 0), hint: `${stats.flatDays.toFixed(0)}% flat` },
        ]}
      />
      <p className="muted small">
        Daily log returns over the trailing year. NEPSE’s daily price band
        truncates extreme moves, and illiquid scrips show many flat days, so
        tails and kurtosis should be read with that in mind.
      </p>
    </div>
  );
}

function PeerStrip({
  sector,
  symbol,
  peers,
  onOpenSymbol,
}: {
  sector: string;
  symbol: string;
  peers: string[];
  onOpenSymbol: (symbol: string) => void;
}) {
  if (peers.length === 0 || sector === "Unclassified") return null;
  return (
    <Card title={`${sector} peers`} subtitle={`Other active instruments in the same sector as ${symbol}`}>
      <div className="chips">
        {peers.map((peer) => (
          <button
            key={peer}
            type="button"
            className="toggle-chip"
            onClick={() => onOpenSymbol(peer)}
          >
            {peer}
          </button>
        ))}
      </div>
    </Card>
  );
}
