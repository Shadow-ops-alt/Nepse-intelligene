import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type ISeriesApi,
  type LogicalRange,
  type MouseEventParams,
  type SeriesMarker,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  CHART_STRATEGY_IDS,
  adx,
  analyzeSmc,
  analyzeWyckoff,
  autoTrendlines,
  awesomeOscillator,
  bollinger,
  cci,
  cmf,
  detectBasePatterns,
  detectChartPatterns,
  detectChartStrategies,
  detectTradeLevels,
  divergences,
  donchian,
  ema,
  fibonacciRetracement,
  ichimoku,
  keltner,
  macd,
  marketStructure,
  mfi,
  momentum,
  obv,
  parabolicSar,
  relativeVolume,
  roc,
  rollingVwap,
  rsi,
  rvi,
  sma,
  stochRsi,
  stochastic,
  supertrend,
  supplyDemandZones,
  supportResistanceZones,
  swingPoints,
  volumeProfile,
  williamsR,
  OSCILLATORS,
  type BasePatternHit,
  type ChartStrategyConfluence,
  type ChartStrategyId,
  type IndicatorSeries,
  type OscillatorId,
  type TradeLevelPlan,
} from "@stock/analytics";
import type { Candle } from "../types";
import { useTheme, type ResolvedTheme } from "../theme";
import { Segmented } from "./ui";
import {
  ChartDrawings,
  DRAWING_COLORS,
  TOOL_HINT,
  TOOL_LABEL,
  type AutoShape,
  type DrawingTool,
} from "./ChartDrawings";
import {
  tradeLevelShapes,
  tradeLevelTrendLabel,
} from "./tradeLevels";
import {
  basePatternKey,
  basePatternZoneShapes,
  matchBasePattern,
  strategyDisplayLabel,
  strategyEvidenceKinds,
  strategyLevelShapes,
  strategyPatternType,
} from "./strategyLevels";

interface ChartPalette {
  text: string;
  grid: string;
  border: string;
  crosshair: string;
  crosshairLabel: string;
  up: string;
  down: string;
  volumeUp: string;
  volumeDown: string;
  area: string;
  areaTop: string;
  sma20: string;
  sma50: string;
  sma200: string;
  ema20: string;
  ema9: string;
  ema21: string;
  band: string;
  rsi: string;
  macd: string;
  signal: string;
  guide: string;
  cloudA: string;
  cloudB: string;
  support: string;
  resistance: string;
  demand: string;
  supply: string;
  vwap: string;
  channel: string;
  orderBlockBull: string;
  orderBlockBear: string;
  fvg: string;
  liquidity: string;
  pattern: string;
  poc: string;
  neutral: string;
}

const PALETTES: Record<ResolvedTheme, ChartPalette> = {
  light: {
    text: "#566070",
    grid: "rgba(15, 20, 25, 0.05)",
    border: "rgba(15, 20, 25, 0.12)",
    crosshair: "rgba(51, 85, 224, 0.45)",
    crosshairLabel: "#3355e0",
    up: "#0a8a57",
    down: "#d23347",
    volumeUp: "rgba(10, 138, 87, 0.25)",
    volumeDown: "rgba(210, 51, 71, 0.25)",
    area: "#3355e0",
    areaTop: "rgba(51, 85, 224, 0.18)",
    sma20: "#e8890c",
    sma50: "#3355e0",
    sma200: "#8b3fd9",
    ema20: "#0b9bb5",
    ema9: "#db2777",
    ema21: "#16a34a",
    band: "rgba(102, 112, 133, 0.55)",
    rsi: "#8b3fd9",
    macd: "#3355e0",
    signal: "#e8890c",
    guide: "rgba(102, 112, 133, 0.5)",
    cloudA: "rgba(10, 138, 87, 0.7)",
    cloudB: "rgba(210, 51, 71, 0.7)",
    support: "#0a8a57",
    resistance: "#d23347",
    demand: "#0b9bb5",
    supply: "#e8890c",
    vwap: "#0f766e",
    channel: "rgba(102, 112, 133, 0.55)",
    orderBlockBull: "#0a8a57",
    orderBlockBear: "#d23347",
    fvg: "#8b3fd9",
    liquidity: "#e8890c",
    pattern: "#3355e0",
    poc: "#b45309",
    neutral: "#566070",
  },
  dark: {
    text: "#9ba6b6",
    grid: "rgba(255, 255, 255, 0.04)",
    border: "rgba(255, 255, 255, 0.1)",
    crosshair: "rgba(112, 145, 255, 0.5)",
    crosshairLabel: "#2a3a6a",
    up: "#2bc98f",
    down: "#ff6676",
    volumeUp: "rgba(43, 201, 143, 0.25)",
    volumeDown: "rgba(255, 102, 118, 0.25)",
    area: "#7091ff",
    areaTop: "rgba(112, 145, 255, 0.22)",
    sma20: "#f5a524",
    sma50: "#7091ff",
    sma200: "#b98cff",
    ema20: "#3fd0e6",
    ema9: "#f472b6",
    ema21: "#4ade80",
    band: "rgba(155, 166, 182, 0.5)",
    rsi: "#b98cff",
    macd: "#7091ff",
    signal: "#f5a524",
    guide: "rgba(155, 166, 182, 0.45)",
    cloudA: "rgba(43, 201, 143, 0.7)",
    cloudB: "rgba(255, 102, 118, 0.7)",
    support: "#2bc98f",
    resistance: "#ff6676",
    demand: "#3fd0e6",
    supply: "#f5a524",
    vwap: "#5eead4",
    channel: "rgba(155, 166, 182, 0.5)",
    orderBlockBull: "#2bc98f",
    orderBlockBear: "#ff6676",
    fvg: "#b98cff",
    liquidity: "#f5a524",
    pattern: "#7091ff",
    poc: "#fbbf24",
    neutral: "#9ba6b6",
  },
};

export type Overlay =
  | "sma20"
  | "sma50"
  | "sma200"
  | "ema20"
  | "ema9"
  | "ema21"
  | "bb"
  | "supertrend"
  | "ichimoku"
  | "psar"
  | "vwap"
  | "keltner"
  | "donchian"
  | "fib"
  | "vp";
export type Study =
  | "volume"
  | "rsi"
  | "macd"
  | "obv"
  | "adx"
  | "stochastic"
  | "stoch-rsi"
  | "cci"
  | "mfi"
  | "williams-r"
  | "awesome"
  | "roc"
  | "cmf"
  | "rvi"
  | "momentum"
  | "relvol";
export type Analysis =
  | "sr"
  | "sd"
  | "trendlines"
  | "structure"
  | "swings"
  | "divergence"
  | "patterns"
  | "smc";
export type ChartRange = "1M" | "3M" | "6M" | "1Y" | "3Y" | "5Y" | "ALL";
export type ChartStyle =
  | "candles"
  | "hollow"
  | "heikin"
  | "bars"
  | "line"
  | "area";

const CHART_STYLE_LABEL: Record<ChartStyle, string> = {
  candles: "Candles",
  hollow: "Hollow candles",
  heikin: "Heikin Ashi",
  bars: "Bars",
  line: "Line",
  area: "Area",
};

export interface ChartMarker {
  time: string;
  bias: "bullish" | "bearish" | "neutral";
  label: string;
  /** Sessions the pattern spans (1–3). Omitted or 1 for a single candle. */
  span?: number;
}

const EMPTY_MARKERS: ChartMarker[] = [];
const DEFAULT_OVERLAYS: Overlay[] = ["sma50", "sma200"];
const DEFAULT_STUDIES: Study[] = ["volume"];
const NO_ANALYSIS: Analysis[] = [];

const RANGE_DAYS: Record<Exclude<ChartRange, "ALL">, number> = {
  "1M": 31,
  "3M": 92,
  "6M": 183,
  "1Y": 366,
  "3Y": 366 * 3,
  "5Y": 366 * 5,
};

const OVERLAY_LABEL: Record<Overlay, string> = {
  sma20: "SMA 20",
  sma50: "SMA 50",
  sma200: "SMA 200",
  ema20: "EMA 20",
  ema9: "EMA 9",
  ema21: "EMA 21",
  bb: "Bollinger",
  supertrend: "Supertrend",
  ichimoku: "Ichimoku",
  psar: "Parabolic SAR",
  vwap: "VWAP 20",
  keltner: "Keltner",
  donchian: "Donchian",
  fib: "Fib levels",
  vp: "Volume profile",
};

const STUDY_LABEL: Record<Study, string> = {
  volume: "Volume",
  rsi: "RSI 14",
  macd: "MACD",
  obv: "OBV",
  adx: "ADX / DMI",
  stochastic: "Stochastic",
  "stoch-rsi": "Stoch RSI",
  cci: "CCI 20",
  mfi: "MFI 14",
  "williams-r": "Williams %R",
  awesome: "Awesome",
  roc: "Rate of change",
  cmf: "Chaikin MF",
  rvi: "RVI",
  momentum: "Momentum",
  relvol: "Relative volume",
};

const ANALYSIS_LABEL: Record<Analysis, string> = {
  sr: "S/R zones",
  sd: "Supply/demand",
  trendlines: "Auto trendlines",
  structure: "BOS / CHoCH",
  swings: "Swing high/low",
  divergence: "Divergence",
  patterns: "Chart patterns",
  smc: "SMC / ICT",
};

const DRAW_TOOLS: Array<{ tool: DrawingTool; glyph: string }> = [
  { tool: "cursor", glyph: "↖" },
  { tool: "trend", glyph: "╱" },
  { tool: "ray", glyph: "↗" },
  { tool: "extended", glyph: "⟋" },
  { tool: "hline", glyph: "―" },
  { tool: "hray", glyph: "⟶" },
  { tool: "vline", glyph: "│" },
  { tool: "cross", glyph: "✛" },
  { tool: "rect", glyph: "▭" },
  { tool: "ellipse", glyph: "◯" },
  { tool: "triangle", glyph: "△" },
  { tool: "channel", glyph: "⫽" },
  { tool: "fib", glyph: "Fib" },
  { tool: "fibext", glyph: "F↗" },
  { tool: "fibchannel", glyph: "F⫽" },
  { tool: "pitchfork", glyph: "⑂" },
  { tool: "arrow", glyph: "↦" },
  { tool: "polyline", glyph: "⌁" },
  { tool: "brush", glyph: "✍" },
  { tool: "measure", glyph: "⇕%" },
  { tool: "text", glyph: "T" },
];

function day(candle: Candle): string {
  return candle.timestamp.slice(0, 10);
}

/** Sorted, one bar per calendar day (the chart rejects duplicate times). */
function normalise(candles: Candle[]): Candle[] {
  const byDay = new Map<string, Candle>();
  for (const candle of [...candles].sort((a, b) =>
    a.timestamp.localeCompare(b.timestamp),
  )) {
    byDay.set(day(candle), candle);
  }
  return [...byDay.values()];
}

/** Heikin Ashi transform of the normalised bars (same time axis). */
function heikinAshi(candles: Candle[]): Array<{
  open: number;
  high: number;
  low: number;
  close: number;
}> {
  let previousOpen = 0;
  let previousClose = 0;
  return candles.map((candle, index) => {
    const close = (candle.open + candle.high + candle.low + candle.close) / 4;
    const open =
      index === 0 ? (candle.open + candle.close) / 2 : (previousOpen + previousClose) / 2;
    const high = Math.max(candle.high, open, close);
    const low = Math.min(candle.low, open, close);
    previousOpen = open;
    previousClose = close;
    return { open, high, low, close };
  });
}

/** Least-squares price line through pivots, used to outline a pattern. */
function fitPivotLine(
  points: Array<{ index: number; price: number }>,
): { slope: number; intercept: number } | null {
  if (points.length < 2) return null;
  const meanX =
    points.reduce((sum, point) => sum + point.index, 0) / points.length;
  const meanY =
    points.reduce((sum, point) => sum + point.price, 0) / points.length;
  let numerator = 0;
  let denominator = 0;
  for (const point of points) {
    const dx = point.index - meanX;
    numerator += dx * (point.price - meanY);
    denominator += dx * dx;
  }
  if (denominator === 0) return null;
  const slope = numerator / denominator;
  return { slope, intercept: meanY - slope * meanX };
}

/** Quadratic through three pivots, sampled so a rounding base looks curved. */
function sampleParabola(
  points: Array<{ index: number; price: number }>,
  steps = 28,
): Array<{ index: number; price: number }> {
  if (points.length < 3) return points;
  const [first, middle, last] = points as [
    { index: number; price: number },
    { index: number; price: number },
    { index: number; price: number },
  ];
  const x0 = first.index;
  const x1 = middle.index;
  const x2 = last.index;
  if (x0 === x1 || x1 === x2 || x0 === x2) return points;
  const at = (x: number) =>
    (first.price * (x - x1) * (x - x2)) / ((x0 - x1) * (x0 - x2)) +
    (middle.price * (x - x0) * (x - x2)) / ((x1 - x0) * (x1 - x2)) +
    (last.price * (x - x0) * (x - x1)) / ((x2 - x0) * (x2 - x1));
  const count = Math.max(10, Math.min(60, steps));
  return Array.from({ length: count + 1 }, (_, index) => {
    const x = x0 + ((x2 - x0) * index) / count;
    return { index: x, price: at(x) };
  });
}

/** Two/three-letter code drawn on the chart; the full name shows in the legend. */
function markerCode(label: string): string {
  return label
    .split(/\s+/)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("")
    .slice(0, 3);
}

function lineData(
  candles: Candle[],
  values: ReadonlyArray<number | null>,
  shift = 0,
): Array<{ time: Time; value: number }> {
  const out: Array<{ time: Time; value: number }> = [];
  values.forEach((value, index) => {
    const target = candles[index + shift];
    if (target && value !== null && value !== undefined && Number.isFinite(value)) {
      out.push({ time: day(target) as Time, value });
    }
  });
  return out;
}

interface LegendState {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  change: number | null;
  values: Partial<Record<string, number>>;
}

export function PriceChart({
  candles,
  variant = "candles",
  size = "normal",
  defaultRange = "1Y",
  defaultOverlays = DEFAULT_OVERLAYS,
  defaultStudies = DEFAULT_STUDIES,
  defaultAnalysis = NO_ANALYSIS,
  allowStudies = true,
  showVolume = true,
  markers = EMPTY_MARKERS,
  drawingKey = null,
  tradeLevels = "off",
  onSnapshot,
}: {
  candles: Candle[];
  variant?: "candles" | "area";
  size?: "compact" | "normal" | "tall";
  defaultRange?: ChartRange;
  defaultOverlays?: Overlay[];
  defaultStudies?: Study[];
  defaultAnalysis?: Analysis[];
  allowStudies?: boolean;
  /** Index series publish no share volume; hide the toggle for them. */
  showVolume?: boolean;
  /** Pattern markers. Pass a memoised array. */
  markers?: ChartMarker[];
  /** Enables the drawing toolbar; drawings are stored per key (e.g. symbol). */
  drawingKey?: string | null;
  /**
   * Automatic entry/stop/target overlay. "on" starts visible (company charts),
   * "auto" starts visible only when a setup is detected (NEPSE index), and
   * "off" leaves the chart untouched.
   */
  tradeLevels?: "on" | "auto" | "off";
  /** Enables the "Snap" toolbar button and receives a JPEG data URL. */
  onSnapshot?: (dataUrl: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [handles, setHandles] = useState<{
    chart: IChartApi;
    price: ISeriesApi<SeriesType>;
    version: number;
  } | null>(null);
  const { resolved } = useTheme();
  const [range, setRange] = useState<ChartRange>(defaultRange);
  const [chartStyle, setChartStyle] = useState<ChartStyle>(
    variant === "area" ? "area" : "candles",
  );
  const [fullscreen, setFullscreen] = useState(false);
  const [logScale, setLogScale] = useState(false);
  const [showLegend, setShowLegend] = useState(true);
  const [indicatorQuery, setIndicatorQuery] = useState("");
  const [overlays, setOverlays] = useState<Overlay[]>(defaultOverlays);
  const [studies, setStudies] = useState<Study[]>(
    showVolume ? defaultStudies : defaultStudies.filter((s) => s !== "volume"),
  );
  const [analysis, setAnalysis] = useState<Analysis[]>(defaultAnalysis);
  const [divergenceOscillator, setDivergenceOscillator] = useState<OscillatorId>("rsi");
  const [showMarkers, setShowMarkers] = useState(false);
  const [showPatternZones, setShowPatternZones] = useState(false);
  const [showTradeLevels, setShowTradeLevels] = useState(tradeLevels === "on");
  const [tradeLevelIndex, setTradeLevelIndex] = useState(0);
  const tradeLevelsAutoEnabled = useRef(tradeLevels === "on");
  // Keyed by drawingKey so a preference for one instrument never carries over
  // to another (a different symbol starts from the default rule again).
  const [strategyUi, setStrategyUi] = useState<{
    key: string | null;
    choice: "auto" | "on" | "off";
    selectedId: string | null;
  }>(() => ({ key: drawingKey, choice: "auto", selectedId: null }));
  const [legend, setLegend] = useState<LegendState | null>(null);
  const [panel, setPanel] = useState<"none" | "indicators" | "analysis">("none");
  const [tool, setTool] = useState<DrawingTool>("cursor");
  const [drawColor, setDrawColor] = useState(DRAWING_COLORS[0]!);
  const [magnet, setMagnet] = useState(true);
  const [drawingsVisible, setDrawingsVisible] = useState(true);
  const [drawCount, setDrawCount] = useState(0);
  const [drawOpen, setDrawOpen] = useState(false);
  const drawCommands = useRef<{
    undo: () => void;
    deleteSelected: () => void;
    clear: () => void;
  } | null>(null);

  // Zoom/scroll state survives re-renders and indicator toggles; it resets only
  // when a different series is loaded or the range buttons are used.
  const savedRange = useRef<LogicalRange | null>(null);
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const series = useMemo(() => normalise(candles), [candles]);
  const dates = useMemo(() => series.map(day), [series]);
  const candleStyle = chartStyle !== "line" && chartStyle !== "area";
  // A provisional live bar updates the candles every few seconds during market
  // hours. That is the same chart receiving new data, not a different series,
  // so the saved zoom must survive it. Reset only when the chart identity
  // actually changes: another symbol, a different first session, or a shorter
  // history (a different window was loaded).
  const seriesIdentity = useRef<{
    key: string | null;
    first: string | null;
    length: number;
  } | null>(null);
  const firstDay = series[0] ? day(series[0]!) : null;
  const previousIdentity = seriesIdentity.current;
  if (
    previousIdentity === null ||
    previousIdentity.key !== drawingKey ||
    previousIdentity.first !== firstDay ||
    series.length < previousIdentity.length
  ) {
    savedRange.current = null;
  }
  seriesIdentity.current = {
    key: drawingKey,
    first: firstDay,
    length: series.length,
  };

  const closes = useMemo(() => series.map((c) => c.close), [series]);

  const indicators = useMemo(() => {
    const bands = bollinger(closes, 20, 2);
    const m = macd(closes);
    const st = supertrend(series);
    const ich = ichimoku(series);
    const dmi = adx(series);
    return {
      sma20: sma(closes, 20),
      sma50: sma(closes, 50),
      sma200: sma(closes, 200),
      ema20: ema(closes, 20),
      ema9: ema(closes, 9),
      ema21: ema(closes, 21),
      bbUpper: bands.map((b) => b?.upper ?? null),
      bbMiddle: bands.map((b) => b?.middle ?? null),
      bbLower: bands.map((b) => b?.lower ?? null),
      rsi: rsi(closes, 14),
      macd: m.macd,
      signal: m.signal,
      histogram: m.histogram,
      supertrend: st.value,
      supertrendDir: st.direction,
      ich,
      psar: parabolicSar(series),
      obv: obv(series),
      adx: dmi.adx,
      plusDi: dmi.plusDi,
      minusDi: dmi.minusDi,
      vwap: rollingVwap(series, 20),
      keltner: keltner(series, 20, 10, 2),
      donchian: donchian(series, 20),
      fib: fibonacciRetracement(series, 120),
      profile: volumeProfile(series, 24, 120, 0.7),
    };
  }, [closes, series]);

  // One aligned series per registered oscillator, used by the pane selectors
  // and by the divergence scan so every indicator shares the same warm-up.
  const oscillatorMap = useMemo(() => {
    const map = {} as Record<OscillatorId, IndicatorSeries>;
    for (const spec of OSCILLATORS) map[spec.id] = spec.compute(series);
    return map;
  }, [series]);
  const stochasticStudy = useMemo(() => stochastic(series, 14, 3), [series]);
  const stochRsiStudy = useMemo(() => stochRsi(series), [series]);

  const chartPatterns = useMemo(
    () =>
      analysis.includes("patterns")
        ? detectChartPatterns(series, { lookback: 240 })
        : [],
    [series, analysis],
  );
  const smc = useMemo(
    () => (analysis.includes("smc") ? analyzeSmc(series) : null),
    [series, analysis],
  );
  const wyckoff = useMemo(
    () => (analysis.includes("smc") ? analyzeWyckoff(series) : null),
    [series, analysis],
  );

  const palette = PALETTES[resolved];

  const patternsOn = analysis.includes("patterns");
  const smcOn = analysis.includes("smc");
  const sdOn = analysis.includes("sd");

  // Supply/demand base patterns (RBR/DBR/DBD/RBD) from stored EOD candles.
  // The strategy detector reuses this scan instead of running it twice.
  const basePatterns = useMemo<BasePatternHit[]>(
    () => (series.length >= 20 ? detectBasePatterns(series) : []),
    [series],
  );

  // Rule-based chart strategy confluences (Triple Bottom + FVG, FVG
  // Institutional Pullback, OB + Demand (RBR), Cup & Handle) on stored candles.
  const strategyPlans = useMemo<ChartStrategyConfluence[]>(() => {
    if (series.length < 20) return [];
    return detectChartStrategies(series, {
      bases: basePatterns,
      ...(patternsOn ? { patterns: chartPatterns } : {}),
      ...(smcOn && smc ? { smc } : {}),
    });
  }, [series, basePatterns, patternsOn, chartPatterns, smcOn, smc]);

  const availableStrategies = useMemo<ChartStrategyConfluence[]>(() => {
    const order = new Map<ChartStrategyId, number>(
      CHART_STRATEGY_IDS.map((id, index) => [id, index]),
    );
    const rank = (strategy: ChartStrategyConfluence) =>
      strategy.status === "detected" ? 2 : 1;
    return strategyPlans
      .filter((strategy) => strategy.status !== "none")
      .sort(
        (a, b) =>
          rank(b) - rank(a) ||
          (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0),
      );
  }, [strategyPlans]);

  const detectedStrategyCount = availableStrategies.filter(
    (strategy) => strategy.status === "detected",
  ).length;
  const strategyChoice =
    strategyUi.key === drawingKey ? strategyUi.choice : "auto";
  const strategySelectedId =
    strategyUi.key === drawingKey ? strategyUi.selectedId : null;
  const activeStrategy =
    (strategySelectedId !== null
      ? availableStrategies.find((strategy) => strategy.id === strategySelectedId)
      : undefined) ??
    availableStrategies[0] ??
    null;
  const activeStrategyIndex = activeStrategy
    ? availableStrategies.findIndex(
        (strategy) => strategy.id === activeStrategy.id,
      )
    : -1;
  // Company charts (CompanyPage passes tradeLevels="on") default the strategy
  // overlay on only when a detected plan exists. Charts with no strategy stay
  // off and quiet; other chart types stay off until the user opts in.
  const strategyAutoOn = tradeLevels === "on" && detectedStrategyCount > 0;
  const strategyOverlayActive =
    activeStrategy !== null &&
    (strategyChoice === "on" || (strategyChoice === "auto" && strategyAutoOn));

  // Automatic trade levels. "auto" (NEPSE index) waits until a real setup is
  // detected; "on" (company charts) starts visible; "off" never computes.
  const tradeLevelPlans = useMemo<TradeLevelPlan[]>(() => {
    if (tradeLevels === "off" || series.length < 20) return [];
    return detectTradeLevels(series, {
      symbol: series[0]?.symbol,
      limit: 5,
    });
  }, [tradeLevels, series]);

  useEffect(() => {
    if (tradeLevels !== "auto" || tradeLevelsAutoEnabled.current) return;
    if (tradeLevelPlans.length === 0) return;
    tradeLevelsAutoEnabled.current = true;
    setShowTradeLevels(true);
  }, [tradeLevels, tradeLevelPlans.length]);

  useEffect(() => {
    setTradeLevelIndex((index) =>
      tradeLevelPlans.length === 0 ? 0 : index % tradeLevelPlans.length,
    );
  }, [tradeLevelPlans.length]);

  const activeTradeLevel =
    tradeLevelPlans.length > 0
      ? (tradeLevelPlans[tradeLevelIndex % tradeLevelPlans.length] ?? null)
      : null;
  const tradeOverlayActive = showTradeLevels && activeTradeLevel !== null;

  // Prefer the strategy plan when both overlays are available. The Setup
  // levels state is kept intact: its toggle and 1/N cycle still update, and
  // the selected setup draws again as soon as Strategy setups is turned off.
  const tradePlanShown = tradeOverlayActive && !strategyOverlayActive;
  const planOverlayActive = tradePlanShown || strategyOverlayActive;
  const scalePlan = strategyOverlayActive ? activeStrategy : activeTradeLevel;

  const activeBaseForStrategy = useMemo(
    () =>
      strategyOverlayActive && activeStrategy
        ? matchBasePattern(activeStrategy, basePatterns)
        : null,
    [strategyOverlayActive, activeStrategy, basePatterns],
  );

  const tradeLevelAutoShapes = useMemo<AutoShape[]>(
    () =>
      tradePlanShown && activeTradeLevel
        ? tradeLevelShapes(activeTradeLevel, palette, series.length)
        : [],
    [tradePlanShown, activeTradeLevel, palette, series.length],
  );

  const analysisShapes = useMemo<AutoShape[]>(() => {
    const shapes: AutoShape[] = [];
    if (series.length < 30) return shapes;
    const n = series.length;
    if (analysis.includes("sr")) {
      for (const zone of supportResistanceZones(series)) {
        shapes.push({
          kind: "zone",
          low: zone.low,
          high: zone.high,
          fromIndex: Math.max(0, n - 250),
          color: zone.kind === "support" ? palette.support : palette.resistance,
          label: `${zone.kind === "support" ? "Support" : "Resistance"} · ${zone.touches} touches`,
        });
      }
    }
    if (sdOn) {
      // RBR/DBR/DBD/RBD base zones repaint their matching supply/demand zone
      // with the pattern code. The active strategy's base is always included
      // so its entry zone is labelled even when it is older than the newest
      // six; the other zones keep the existing generic label.
      const activeBaseKey =
        strategyOverlayActive && activeBaseForStrategy
          ? basePatternKey(activeBaseForStrategy)
          : null;
      const sdBases: BasePatternHit[] = [];
      const seenBases = new Set<string>();
      for (const candidate of [activeBaseForStrategy, ...basePatterns.slice(0, 6)]) {
        if (!candidate) continue;
        const key = basePatternKey(candidate);
        if (seenBases.has(key)) continue;
        seenBases.add(key);
        sdBases.push(candidate);
      }
      for (const zone of supplyDemandZones(series)) {
        const matched = sdBases.find((hit) => {
          if ((hit.bias === "bullish" ? "demand" : "supply") !== zone.kind) {
            return false;
          }
          const overlap = hit.low <= zone.high && hit.high >= zone.low;
          const near =
            Math.abs(hit.baseStart - zone.baseStart) <= 2 ||
            Math.abs(hit.impulseIndex - zone.impulseIndex) <= 1;
          return overlap && near;
        });
        if (matched) continue;
        shapes.push({
          kind: "zone",
          low: zone.low,
          high: zone.high,
          fromIndex: zone.baseStart,
          color: zone.kind === "demand" ? palette.demand : palette.supply,
          label: `${zone.kind === "demand" ? "Demand" : "Supply"}${zone.fresh ? " · fresh" : " · tested"}`,
          compactLabel: `${zone.kind === "demand" ? "Demand" : "Supply"}${zone.fresh ? " fresh" : ""}`,
          labelStyle: "pill",
          labelSide: "start",
        });
      }
      shapes.push(
        ...basePatternZoneShapes(sdBases, palette, { entryKey: activeBaseKey }),
      );
    }
    if (analysis.includes("trendlines")) {
      for (const line of autoTrendlines(series)) {
        shapes.push({
          kind: "line",
          fromIndex: line.from.index,
          fromPrice: line.from.price,
          toIndex: line.to.index,
          toPrice: line.to.price,
          extend: true,
          dashed: line.broken,
          color: line.kind === "support" ? palette.support : palette.resistance,
          label: `${line.kind === "support" ? "Rising support" : "Falling resistance"}${line.broken ? " (broken)" : ""}`,
        });
      }
    }
    if (overlays.includes("fib") && indicators.fib) {
      const fromIndex = Math.max(0, n - 250);
      for (const level of indicators.fib.levels) {
        shapes.push({
          kind: "line",
          fromIndex,
          fromPrice: level.price,
          toIndex: n - 1,
          toPrice: level.price,
          extend: true,
          dashed: level.ratio !== 0 && level.ratio !== 1,
          color: palette.channel,
          label: `Fib ${level.label}%`,
        });
      }
    }
    if (overlays.includes("vp") && indicators.profile) {
      const fromIndex = Math.max(0, n - 250);
      shapes.push({
        kind: "zone",
        low: indicators.profile.val,
        high: indicators.profile.vah,
        fromIndex,
        color: palette.poc,
        label: "Value area 70%",
      });
      const profileLines: Array<[number, string, boolean]> = [
        [indicators.profile.poc, "POC", false],
        [indicators.profile.vah, "VAH", true],
        [indicators.profile.val, "VAL", true],
      ];
      for (const [price, label, dashed] of profileLines) {
        shapes.push({
          kind: "line",
          fromIndex,
          fromPrice: price,
          toIndex: n - 1,
          toPrice: price,
          extend: true,
          dashed,
          color: palette.poc,
          label,
        });
      }
    }
    if (analysis.includes("patterns")) {
      // Triangles, wedges and broadening formations are defined by two fitted
      // boundaries; the other patterns are outlined through their pivots.
      const boundaryTypes = new Set([
        "ascending-triangle",
        "descending-triangle",
        "symmetrical-triangle",
        "rising-wedge",
        "falling-wedge",
        "broadening-triangle",
      ]);
      const flagTypes = new Set([
        "bull-flag",
        "bear-flag",
        "bull-pennant",
        "bear-pennant",
      ]);
      // When a plan overlay is active it owns the setup description: outline
      // only the pattern behind that plan (when it has one), never a different
      // formation, so strategy and setup labels do not duplicate.
      const overlayPatternType = tradePlanShown
        ? (activeTradeLevel?.patternType ?? null)
        : strategyOverlayActive
          ? strategyPatternType(activeStrategy)
          : null;
      const outlinePatterns = planOverlayActive
        ? overlayPatternType
          ? chartPatterns
              .filter((pattern) => pattern.type === overlayPatternType)
              .slice(-1)
          : []
        : chartPatterns.slice(-1);
      for (const pattern of outlinePatterns) {
        const color =
          pattern.bias === "bullish"
            ? palette.up
            : pattern.bias === "bearish"
              ? palette.down
              : palette.pattern;
        const points = [...pattern.points].sort(
          (a, b) => a.index - b.index,
        );
        if (flagTypes.has(pattern.type) && points.length >= 4) {
          // Pole, then the two channel edges — not a zigzag across the handle.
          shapes.push({
            kind: "line",
            fromIndex: points[0]!.index,
            fromPrice: points[0]!.price,
            toIndex: points[1]!.index,
            toPrice: points[1]!.price,
            extend: false,
            dashed: false,
            width: 2,
            color,
          });
          for (const edge of [points[2]!, points[3]!]) {
            shapes.push({
              kind: "line",
              fromIndex: edge.index,
              fromPrice: edge.price,
              toIndex: n - 1,
              toPrice: edge.price,
              extend: false,
              dashed: false,
              width: 2,
              color,
            });
          }
        } else if (boundaryTypes.has(pattern.type)) {
          const highs = points.filter((point) => point.kind === "high");
          const lows = points.filter((point) => point.kind === "low");
          for (const fit of [fitPivotLine(highs), fitPivotLine(lows)]) {
            if (!fit) continue;
            const from = Math.max(0, pattern.startIndex);
            const to = n - 1;
            shapes.push({
              kind: "line",
              fromIndex: from,
              fromPrice: fit.intercept + fit.slope * from,
              toIndex: to,
              toPrice: fit.intercept + fit.slope * to,
              extend: false,
              dashed: false,
              width: 2,
              color,
            });
          }
        } else {
          // Rounded formations read as a curve, not a V through two rims.
          const curved =
            pattern.type === "rounding-top" ||
            pattern.type === "rounding-bottom" ||
            pattern.type === "cup-and-handle" ||
            pattern.type === "inverted-cup-and-handle";
          const outline =
            curved && points.length >= 3
              ? [...sampleParabola(points.slice(0, 3)), ...points.slice(3)]
              : points;
          for (let index = 0; index < outline.length - 1; index += 1) {
            const from = outline[index]!;
            const to = outline[index + 1]!;
            shapes.push({
              kind: "line",
              fromIndex: from.index,
              fromPrice: from.price,
              toIndex: to.index,
              toPrice: to.price,
              extend: false,
              dashed: false,
              width: 2,
              color,
            });
          }
        }
        if (pattern.neckline !== undefined) {
          shapes.push({
            kind: "line",
            fromIndex: pattern.startIndex,
            fromPrice: pattern.neckline,
            toIndex: pattern.endIndex,
            toPrice: pattern.neckline,
            extend: false,
            dashed: true,
            color,
            // The plan overlay carries the name and levels; keep this outline
            // but drop its duplicate text.
            label: planOverlayActive
              ? undefined
              : `${pattern.name}${pattern.status === "confirmed" ? "" : " (forming)"}`,
          });
        }
        if (pattern.target !== undefined) {
          shapes.push({
            kind: "line",
            fromIndex: pattern.endIndex,
            fromPrice: pattern.target,
            toIndex: n - 1,
            toPrice: pattern.target,
            extend: true,
            dashed: true,
            color,
            label: planOverlayActive ? undefined : "Measured move",
          });
        }
      }
    }
    if (analysis.includes("smc") && smc) {
      for (const block of smc.orderBlocks.filter((item) => !item.invalidated).slice(-12)) {
        shapes.push({
          kind: "zone",
          low: block.low,
          high: block.high,
          fromIndex: block.candleIndex,
          color:
            block.kind === "bullish"
              ? palette.orderBlockBull
              : palette.orderBlockBear,
          label: `${block.kind === "bullish" ? "Bullish" : "Bearish"} OB${block.mitigated ? " · mitigated" : " · fresh"}`,
        });
      }
      for (const gap of smc.fairValueGaps.filter((item) => !item.filled).slice(-12)) {
        shapes.push({
          kind: "zone",
          low: gap.low,
          high: gap.high,
          fromIndex: Math.max(0, gap.index - 1),
          toIndex: Math.min(n - 1, gap.index + 1),
          color: palette.fvg,
          label: `${gap.kind === "bullish" ? "Bullish" : "Bearish"} FVG`,
        });
      }
      for (const pool of smc.liquidityPools.filter((item) => !item.swept).slice(-8)) {
        shapes.push({
          kind: "line",
          fromIndex: pool.indexes[0] ?? 0,
          fromPrice: pool.price,
          toIndex: n - 1,
          toPrice: pool.price,
          extend: true,
          dashed: true,
          color: palette.liquidity,
          label: `${pool.kind === "buy-side" ? "Buy-side" : "Sell-side"} liquidity`,
        });
      }
      if (smc.dealingRange) {
        const range = smc.dealingRange;
        const fromIndex = Math.max(0, n - 120);
        const rangeLines: Array<[number, string, boolean]> = [
          [range.high, "Range high", false],
          [range.equilibrium, "Equilibrium 50%", true],
          [range.low, "Range low", false],
        ];
        for (const [price, label, dashed] of rangeLines) {
          shapes.push({
            kind: "line",
            fromIndex,
            fromPrice: price,
            toIndex: n - 1,
            toPrice: price,
            extend: true,
            dashed,
            color: palette.neutral,
            label,
          });
        }
        shapes.push({
          kind: "zone",
          low: range.oteBuyLow,
          high: range.oteBuyHigh,
          fromIndex,
          color: palette.up,
          label: "OTE buy 62–79%",
        });
        shapes.push({
          kind: "zone",
          low: range.oteSellLow,
          high: range.oteSellHigh,
          fromIndex,
          color: palette.down,
          label: "OTE sell 62–79%",
        });
      }
    }
    return shapes;
  }, [
    series,
    analysis,
    sdOn,
    overlays,
    palette,
    indicators.fib,
    indicators.profile,
    chartPatterns,
    smc,
    basePatterns,
    strategyOverlayActive,
    activeBaseForStrategy,
    planOverlayActive,
    tradePlanShown,
    activeTradeLevel,
    activeStrategy,
  ]);

  // Multi-candle patterns: shade the two or three candles that together form
  // each detected pattern. Only the most recent hits are drawn so a long
  // history cannot bury the price action.
  const patternShapes = useMemo<AutoShape[]>(() => {
    if (!showPatternZones || !candleStyle) return [];
    const indexByTime = new Map(dates.map((date, index) => [date, index]));
    const recent = markers.filter((marker) => (marker.span ?? 1) > 1).slice(-12);
    const shapes: AutoShape[] = [];
    for (const marker of recent) {
      const end = indexByTime.get(marker.time);
      if (end === undefined) continue;
      const fromIndex = Math.max(0, end - ((marker.span ?? 1) - 1));
      let low = Infinity;
      let high = -Infinity;
      for (let index = fromIndex; index <= end; index += 1) {
        const candle = series[index];
        if (!candle) continue;
        low = Math.min(low, candle.low);
        high = Math.max(high, candle.high);
      }
      if (!Number.isFinite(low) || !Number.isFinite(high) || low >= high) continue;
      shapes.push({
        kind: "zone",
        low,
        high,
        fromIndex,
        toIndex: end,
        color:
          marker.bias === "bullish"
            ? palette.up
            : marker.bias === "bearish"
              ? palette.down
              : palette.text,
      });
    }
    return shapes;
  }, [showPatternZones, candleStyle, markers, dates, series, palette]);

  const strategyAutoShapes = useMemo<AutoShape[]>(() => {
    if (!strategyOverlayActive || !activeStrategy) return [];
    return strategyLevelShapes(activeStrategy, palette, series.length, {
      bases: basePatterns,
      includeBaseZone: !sdOn,
    });
  }, [
    strategyOverlayActive,
    activeStrategy,
    palette,
    series.length,
    basePatterns,
    sdOn,
  ]);

  const autoShapes = useMemo(
    () => [
      ...analysisShapes,
      ...patternShapes,
      ...strategyAutoShapes,
      ...tradeLevelAutoShapes,
    ],
    [analysisShapes, patternShapes, strategyAutoShapes, tradeLevelAutoShapes],
  );

  const analysisMarkers = useMemo<SeriesMarker<Time>[]>(() => {
    const list: SeriesMarker<Time>[] = [];
    if (series.length < 30) return list;
    if (analysis.includes("swings")) {
      for (const swing of swingPoints(series, 5, 5)) {
        list.push({
          time: dates[swing.index] as Time,
          position: swing.type === "high" ? "aboveBar" : "belowBar",
          shape: "circle",
          color: swing.type === "high" ? palette.resistance : palette.support,
          text: swing.type === "high" ? "SH" : "SL",
          size: 0.6,
        });
      }
    }
    if (analysis.includes("structure")) {
      for (const event of marketStructure(series, 5, 5)) {
        list.push({
          time: dates[event.index] as Time,
          position: event.direction === "bullish" ? "belowBar" : "aboveBar",
          shape: event.direction === "bullish" ? "arrowUp" : "arrowDown",
          color: event.direction === "bullish" ? palette.up : palette.down,
          text: event.type,
          size: 1,
        });
      }
    }
    if (analysis.includes("divergence")) {
      for (const div of divergences(series, oscillatorMap[divergenceOscillator])
        .filter((item) => item.toIndex >= series.length - 250)
        .slice(-40)) {
        const bullish = div.type.endsWith("bullish");
        const prefix = div.type.startsWith("hidden")
          ? "hDiv"
          : div.type.startsWith("exaggerated")
            ? "xDiv"
            : "Div";
        list.push({
          time: dates[div.toIndex] as Time,
          position: bullish ? "belowBar" : "aboveBar",
          shape: "square",
          color: bullish ? palette.up : palette.down,
          text: prefix,
          size: 0.8,
        });
      }
    }
    if (!planOverlayActive && analysis.includes("patterns")) {
      for (const pattern of chartPatterns.slice(-1)) {
        list.push({
          time: dates[pattern.endIndex] as Time,
          position: pattern.bias === "bearish" ? "aboveBar" : "belowBar",
          shape:
            pattern.bias === "bullish"
              ? "arrowUp"
              : pattern.bias === "bearish"
                ? "arrowDown"
                : "circle",
          color:
            pattern.bias === "bullish"
              ? palette.up
              : pattern.bias === "bearish"
                ? palette.down
                : palette.pattern,
          text: markerCode(pattern.name),
          size: 0.9,
        });
      }
    }
    if (analysis.includes("smc") && smc) {
      for (const sweep of smc.sweeps.slice(-12)) {
        list.push({
          time: dates[sweep.index] as Time,
          position: sweep.kind === "bullish" ? "belowBar" : "aboveBar",
          shape: "circle",
          color: sweep.kind === "bullish" ? palette.up : palette.down,
          text: sweep.kind === "bullish" ? "Sweep▲" : "Sweep▼",
          size: 0.7,
        });
      }
    }
    return list;
  }, [
    series,
    dates,
    analysis,
    divergenceOscillator,
    oscillatorMap,
    chartPatterns,
    smc,
    palette,
    planOverlayActive,
  ]);

  const markersByDay = useMemo(() => {
    const map = new Map<string, ChartMarker[]>();
    for (const marker of markers) {
      const list = map.get(marker.time) ?? [];
      list.push(marker);
      map.set(marker.time, list);
    }
    return map;
  }, [markers]);

  const legendAt = useCallback(
    (index: number): LegendState | null => {
      const c = series[index];
      if (!c) return null;
      const previous = series[index - 1];
      return {
        date: day(c),
        open: c.open,
        high: c.high,
        low: c.low,
        close: c.close,
        volume: showVolume ? c.volume : null,
        change:
          previous && previous.close > 0
            ? ((c.close - previous.close) / previous.close) * 100
            : null,
        values: {
          sma20: indicators.sma20[index] ?? undefined,
          sma50: indicators.sma50[index] ?? undefined,
          sma200: indicators.sma200[index] ?? undefined,
          ema20: indicators.ema20[index] ?? undefined,
          ema9: indicators.ema9[index] ?? undefined,
          ema21: indicators.ema21[index] ?? undefined,
          supertrend: indicators.supertrend[index] ?? undefined,
          psar: indicators.psar[index]?.value ?? undefined,
          rsi: indicators.rsi[index] ?? undefined,
          macd: indicators.macd[index] ?? undefined,
          adx: indicators.adx[index] ?? undefined,
          vwap: indicators.vwap[index] ?? undefined,
          keltner: indicators.keltner.middle[index] ?? undefined,
          donchian: indicators.donchian.middle[index] ?? undefined,
          stochastic: stochasticStudy.k[index] ?? undefined,
          "stoch-rsi": stochRsiStudy.k[index] ?? undefined,
          cci: oscillatorMap.cci[index] ?? undefined,
          mfi: oscillatorMap.mfi[index] ?? undefined,
          "williams-r": oscillatorMap["williams-r"][index] ?? undefined,
          awesome: oscillatorMap["awesome-oscillator"][index] ?? undefined,
          roc: oscillatorMap.roc[index] ?? undefined,
          cmf: oscillatorMap.cmf[index] ?? undefined,
          rvi: oscillatorMap.rvi[index] ?? undefined,
          momentum: oscillatorMap.momentum[index] ?? undefined,
          relvol: oscillatorMap["relative-volume"][index] ?? undefined,
        },
      };
    },
    [series, indicators, oscillatorMap, stochasticStudy, stochRsiStudy, showVolume],
  );

  const applyRange = useCallback(
    (chart: IChartApi, which: ChartRange) => {
      const last = series.at(-1);
      if (!last) return;
      if (which === "ALL") {
        chart.timeScale().fitContent();
        return;
      }
      const toMs = Date.parse(`${day(last)}T00:00:00Z`);
      const fromDay = new Date(toMs - RANGE_DAYS[which] * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const firstIndex = Math.max(0, dates.findIndex((date) => date >= fromDay));
      chart.timeScale().setVisibleLogicalRange({
        from: firstIndex - 0.5,
        to: series.length - 1 + 3,
      });
    },
    [series, dates],
  );

  useEffect(() => {
    if (!container.current || series.length === 0) return;

    const instance = createChart(container.current, {
      autoSize: true,
      layout: {
        background: { color: "transparent" },
        textColor: palette.text,
        fontSize: 12,
        fontFamily:
          'Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
        attributionLogo: false,
        panes: { separatorColor: palette.border, enableResize: true },
      },
      grid: {
        vertLines: { color: palette.grid },
        horzLines: { color: palette.grid },
      },
      rightPriceScale: { borderColor: palette.border },
      timeScale: {
        borderColor: palette.border,
        timeVisible: false,
        rightOffset: 3,
        minBarSpacing: 0.5,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: {
        mouseWheel: true,
        pinch: true,
        axisPressedMouseMove: { time: true, price: true },
        axisDoubleClickReset: { time: true, price: true },
      },
      kineticScroll: { mouse: false, touch: true },
      crosshair: {
        vertLine: {
          color: palette.crosshair,
          labelBackgroundColor: palette.crosshairLabel,
        },
        horzLine: {
          color: palette.crosshair,
          labelBackgroundColor: palette.crosshairLabel,
        },
      },
    });

    const indexByDay = new Map(series.map((c, i) => [day(c), i]));

    let price: ISeriesApi<SeriesType>;
    if (chartStyle === "area") {
      const area = instance.addSeries(AreaSeries, {
        lineColor: palette.area,
        topColor: palette.areaTop,
        bottomColor: "rgba(0,0,0,0)",
        lineWidth: 2,
        priceLineVisible: false,
      });
      area.setData(series.map((c) => ({ time: day(c) as Time, value: c.close })));
      price = area;
    } else if (chartStyle === "line") {
      const line = instance.addSeries(LineSeries, {
        color: palette.area,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      });
      line.setData(series.map((c) => ({ time: day(c) as Time, value: c.close })));
      price = line;
    } else if (chartStyle === "bars") {
      const bars = instance.addSeries(BarSeries, {
        upColor: palette.up,
        downColor: palette.down,
        thinBars: false,
        priceLineVisible: false,
      });
      bars.setData(
        series.map((c) => ({
          time: day(c) as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      price = bars;
    } else if (chartStyle === "hollow") {
      const candle = instance.addSeries(CandlestickSeries, {
        upColor: "rgba(0,0,0,0)",
        downColor: palette.down,
        borderVisible: true,
        borderUpColor: palette.up,
        borderDownColor: palette.down,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
        priceLineVisible: false,
      });
      candle.setData(
        series.map((c) => ({
          time: day(c) as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      price = candle;
    } else if (chartStyle === "heikin") {
      const candle = instance.addSeries(CandlestickSeries, {
        upColor: palette.up,
        downColor: palette.down,
        borderVisible: false,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
        priceLineVisible: false,
      });
      candle.setData(
        heikinAshi(series).map((c, index) => ({
          time: day(series[index]!) as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      price = candle;
    } else {
      const candle = instance.addSeries(CandlestickSeries, {
        upColor: palette.up,
        downColor: palette.down,
        borderVisible: false,
        wickUpColor: palette.up,
        wickDownColor: palette.down,
        priceLineVisible: false,
      });
      candle.setData(
        series.map((c) => ({
          time: day(c) as Time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })),
      );
      price = candle;
    }

    // Include the active plan's levels in the price-scale autoscale (strategy
    // plan preferred over Setup levels when both exist). The series is
    // invisible; it only stops a target or stop that sits outside the candle
    // range from being drawn off-pane. Both extremes sit on the last two bars
    // so they stay in the visible range at the default zoom.
    if (scalePlan && series.length > 1) {
      const levels = [
        scalePlan.entry,
        scalePlan.stop,
        ...scalePlan.targets,
      ].filter(
        (value): value is number =>
          value !== null && Number.isFinite(value) && value > 0,
      );
      if (levels.length > 1) {
        const low = Math.min(...levels);
        const high = Math.max(...levels);
        if (high > low) {
          const scaleLine = instance.addSeries(LineSeries, {
            lineVisible: false,
            priceLineVisible: false,
            lastValueVisible: false,
            crosshairMarkerVisible: false,
          });
          scaleLine.setData([
            { time: dates[Math.max(0, dates.length - 2)] as Time, value: low },
            { time: dates[dates.length - 1] as Time, value: high },
          ]);
        }
      }
    }

    const addLine = (
      values: ReadonlyArray<number | null>,
      color: string,
      paneIndex = 0,
      style: LineStyle = LineStyle.Solid,
      width: 1 | 2 = 1,
      shift = 0,
    ) => {
      const line = instance.addSeries(
        LineSeries,
        {
          color,
          lineWidth: width,
          lineStyle: style,
          priceLineVisible: false,
          lastValueVisible: false,
          crosshairMarkerVisible: false,
        },
        paneIndex,
      );
      line.setData(lineData(series, values, shift));
      return line;
    };

    if (overlays.includes("bb")) {
      addLine(indicators.bbUpper, palette.band, 0, LineStyle.Dashed);
      addLine(indicators.bbMiddle, palette.band, 0, LineStyle.Dotted);
      addLine(indicators.bbLower, palette.band, 0, LineStyle.Dashed);
    }
    if (overlays.includes("ichimoku")) {
      const d = indicators.ich.displacement;
      addLine(indicators.ich.conversion, palette.ema9);
      addLine(indicators.ich.base, palette.sma50);
      // Leading spans are plotted `d` sessions ahead (inside the stored range);
      // the lagging span is the close plotted `d` sessions back.
      addLine(indicators.ich.spanA, palette.cloudA, 0, LineStyle.Solid, 1, d);
      addLine(indicators.ich.spanB, palette.cloudB, 0, LineStyle.Solid, 1, d);
      addLine(indicators.ich.lagging, palette.guide, 0, LineStyle.Dotted, 1, -d);
    }
    if (overlays.includes("sma20")) addLine(indicators.sma20, palette.sma20);
    if (overlays.includes("sma50")) addLine(indicators.sma50, palette.sma50);
    if (overlays.includes("sma200")) {
      addLine(indicators.sma200, palette.sma200, 0, LineStyle.Solid, 2);
    }
    if (overlays.includes("ema20")) {
      addLine(indicators.ema20, palette.ema20, 0, LineStyle.Dashed);
    }
    if (overlays.includes("ema9")) addLine(indicators.ema9, palette.ema9);
    if (overlays.includes("ema21")) addLine(indicators.ema21, palette.ema21);
    if (overlays.includes("supertrend")) {
      const st = instance.addSeries(LineSeries, {
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const points: Array<{ time: Time; value: number; color: string }> = [];
      indicators.supertrend.forEach((value, index) => {
        const direction = indicators.supertrendDir[index];
        if (value === null || direction === null || direction === undefined) return;
        points.push({
          time: dates[index] as Time,
          value,
          color: direction === 1 ? palette.up : palette.down,
        });
      });
      st.setData(points);
    }
    if (overlays.includes("psar")) {
      const sar = instance.addSeries(LineSeries, {
        lineVisible: false,
        pointMarkersVisible: true,
        pointMarkersRadius: 1.6,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      const points: Array<{ time: Time; value: number; color: string }> = [];
      indicators.psar.forEach((point, index) => {
        if (!point) return;
        points.push({
          time: dates[index] as Time,
          value: point.value,
          color: point.trend === 1 ? palette.up : palette.down,
        });
      });
      sar.setData(points);
    }

    if (overlays.includes("vwap")) {
      addLine(indicators.vwap, palette.vwap, 0, LineStyle.Solid, 2);
    }
    if (overlays.includes("keltner")) {
      addLine(indicators.keltner.upper, palette.channel, 0, LineStyle.Dashed);
      addLine(indicators.keltner.middle, palette.channel, 0, LineStyle.Solid);
      addLine(indicators.keltner.lower, palette.channel, 0, LineStyle.Dashed);
    }
    if (overlays.includes("donchian")) {
      addLine(indicators.donchian.upper, palette.channel, 0, LineStyle.Dashed);
      addLine(indicators.donchian.middle, palette.channel, 0, LineStyle.Dotted);
      addLine(indicators.donchian.lower, palette.channel, 0, LineStyle.Dashed);
    }

    if (studies.includes("volume") && showVolume) {
      const volume = instance.addSeries(HistogramSeries, {
        priceFormat: { type: "volume" },
        priceScaleId: "",
        priceLineVisible: false,
        lastValueVisible: false,
      });
      instance.priceScale("").applyOptions({
        scaleMargins: { top: 0.82, bottom: 0 },
      });
      volume.setData(
        series.map((c) => ({
          time: day(c) as Time,
          value: c.volume,
          color: c.close >= c.open ? palette.volumeUp : palette.volumeDown,
        })),
      );
    }

    let pane = 1;
    const studyPanes: number[] = [];
    const guides = (line: ISeriesApi<"Line">, levels: number[]) => {
      for (const level of levels) {
        line.createPriceLine({
          price: level,
          color: palette.guide,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: "",
        });
      }
    };
    const addStudyPane = (
      values: IndicatorSeries,
      color: string,
      levels: number[],
      secondary?: IndicatorSeries,
    ) => {
      const line = addLine(values, color, pane, LineStyle.Solid, 2);
      if (secondary) addLine(secondary, palette.signal, pane);
      if (levels.length > 0) guides(line, levels);
      studyPanes.push(pane);
      pane += 1;
    };
    if (studies.includes("rsi")) {
      const rsiLine = addLine(indicators.rsi, palette.rsi, pane, LineStyle.Solid, 2);
      guides(rsiLine, [30, 50, 70]);
      studyPanes.push(pane);
      pane += 1;
    }
    if (studies.includes("macd")) {
      const histogram = instance.addSeries(
        HistogramSeries,
        { priceLineVisible: false, lastValueVisible: false },
        pane,
      );
      const bars: Array<{ time: Time; value: number; color: string }> = [];
      indicators.histogram.forEach((value, index) => {
        if (value === null) return;
        bars.push({
          time: dates[index] as Time,
          value,
          color: value >= 0 ? palette.volumeUp : palette.volumeDown,
        });
      });
      histogram.setData(bars);
      addLine(indicators.macd, palette.macd, pane, LineStyle.Solid, 2);
      addLine(indicators.signal, palette.signal, pane);
      studyPanes.push(pane);
      pane += 1;
    }
    if (studies.includes("obv")) {
      addLine(indicators.obv, palette.macd, pane, LineStyle.Solid, 2);
      studyPanes.push(pane);
      pane += 1;
    }
    if (studies.includes("adx")) {
      const adxLine = addLine(indicators.adx, palette.rsi, pane, LineStyle.Solid, 2);
      addLine(indicators.plusDi, palette.up, pane);
      addLine(indicators.minusDi, palette.down, pane);
      guides(adxLine, [25]);
      studyPanes.push(pane);
      pane += 1;
    }
    if (studies.includes("stochastic")) {
      addStudyPane(stochasticStudy.k, palette.macd, [20, 80], stochasticStudy.d);
    }
    if (studies.includes("stoch-rsi")) {
      addStudyPane(stochRsiStudy.k, palette.rsi, [20, 80], stochRsiStudy.d);
    }
    if (studies.includes("cci")) {
      addStudyPane(oscillatorMap.cci, palette.rsi, [-100, 100]);
    }
    if (studies.includes("mfi")) {
      addStudyPane(oscillatorMap.mfi, palette.macd, [20, 80]);
    }
    if (studies.includes("williams-r")) {
      addStudyPane(oscillatorMap["williams-r"], palette.rsi, [-80, -20]);
    }
    if (studies.includes("awesome")) {
      addStudyPane(oscillatorMap["awesome-oscillator"], palette.macd, [0]);
    }
    if (studies.includes("roc")) {
      addStudyPane(oscillatorMap.roc, palette.macd, [0]);
    }
    if (studies.includes("cmf")) {
      addStudyPane(oscillatorMap.cmf, palette.macd, [0]);
    }
    if (studies.includes("rvi")) {
      addStudyPane(oscillatorMap.rvi, palette.rsi, [30, 70]);
    }
    if (studies.includes("momentum")) {
      addStudyPane(oscillatorMap.momentum, palette.macd, [0]);
    }
    if (studies.includes("relvol")) {
      addStudyPane(oscillatorMap["relative-volume"], palette.signal, [1]);
    }

    const panes = instance.panes();
    for (const index of studyPanes) {
      panes[index]?.setHeight(105);
    }

    const markerList: SeriesMarker<Time>[] = [...analysisMarkers];
    if (showMarkers && markers.length > 0 && candleStyle) {
      for (const marker of markers) {
        if (!indexByDay.has(marker.time)) continue;
        markerList.push({
          time: marker.time as Time,
          position: marker.bias === "bearish" ? "aboveBar" : "belowBar",
          shape:
            marker.bias === "bullish"
              ? "arrowUp"
              : marker.bias === "bearish"
                ? "arrowDown"
                : "circle",
          color:
            marker.bias === "bullish"
              ? palette.up
              : marker.bias === "bearish"
                ? palette.down
                : palette.text,
          text: markerCode(marker.label),
          size: 1,
        });
      }
    }
    if (markerList.length > 0) {
      markerList.sort((a, b) => String(a.time).localeCompare(String(b.time)));
      createSeriesMarkers(price, markerList);
    }

    const onMove = (param: MouseEventParams<Time>) => {
      if (!param.time) {
        setLegend(null);
        return;
      }
      const index = indexByDay.get(String(param.time));
      if (index === undefined) return;
      setLegend(legendAt(index));
    };
    instance.subscribeCrosshairMove(onMove);

    if (savedRange.current) {
      instance.timeScale().setVisibleLogicalRange(savedRange.current);
    } else {
      applyRange(instance, rangeRef.current);
    }
    const remember = (next: LogicalRange | null) => {
      if (next) savedRange.current = next;
    };
    instance.timeScale().subscribeVisibleLogicalRangeChange(remember);

    setHandles((current) => ({
      chart: instance,
      price,
      version: (current?.version ?? 0) + 1,
    }));

    return () => {
      instance.timeScale().unsubscribeVisibleLogicalRangeChange(remember);
      instance.unsubscribeCrosshairMove(onMove);
      setHandles(null);
      instance.remove();
    };
  }, [
    series,
    dates,
    indicators,
    oscillatorMap,
    stochasticStudy,
    stochRsiStudy,
    palette,
    overlays,
    studies,
    candleStyle,
    chartStyle,
    showVolume,
    markers,
    showMarkers,
    analysisMarkers,
    legendAt,
    applyRange,
    scalePlan,
  ]);

  const chooseRange = (next: ChartRange) => {
    setRange(next);
    if (handles) applyRange(handles.chart, next);
  };

  const toggle = <T,>(setter: (fn: (current: T[]) => T[]) => void, value: T) =>
    setter((current) =>
      current.includes(value)
        ? current.filter((item) => item !== value)
        : [...current, value],
    );

  const toggleStrategyOverlay = () => {
    if (!activeStrategy) return;
    setStrategyUi({
      key: drawingKey,
      choice: strategyOverlayActive ? "off" : "on",
      selectedId: strategySelectedId,
    });
  };

  const cycleStrategy = () => {
    if (availableStrategies.length < 2) return;
    const current = activeStrategyIndex >= 0 ? activeStrategyIndex : 0;
    const next = availableStrategies[(current + 1) % availableStrategies.length];
    if (!next) return;
    setStrategyUi({ key: drawingKey, choice: "on", selectedId: next.id });
  };

  const shown = legend ?? legendAt(series.length - 1);
  const overlayColour: Record<Overlay, string> = {
    sma20: palette.sma20,
    sma50: palette.sma50,
    sma200: palette.sma200,
    ema20: palette.ema20,
    ema9: palette.ema9,
    ema21: palette.ema21,
    bb: palette.band,
    supertrend: palette.up,
    ichimoku: palette.cloudA,
    psar: palette.text,
    vwap: palette.vwap,
    keltner: palette.channel,
    donchian: palette.channel,
    fib: palette.channel,
    vp: palette.poc,
  };
  const fmt = (value: number | undefined | null, digits = 2) =>
    value === null || value === undefined || !Number.isFinite(value)
      ? "—"
      : value.toLocaleString("en-US", {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        });

  const strategyControlText =
    availableStrategies.length === 0
      ? "Strategy setups · none"
      : detectedStrategyCount > 0
        ? `Strategy setups · ${detectedStrategyCount} detected`
        : `Strategy setups · ${availableStrategies.length} watch`;
  const strategyControlTitle = activeStrategy
    ? strategyOverlayActive
      ? "Hide rule-based strategy levels drawn from stored EOD candles"
      : "Show rule-based strategy levels (entry, stop, TP1–3, evidence) from stored EOD candles"
    : "No chart strategy confluence detected in stored candles";
  const activeStrategyNumber = Math.max(0, activeStrategyIndex) + 1;
  const strategyStatusLine =
    strategyPlans.length === 0
      ? "Stored candles are below the 20-session minimum; chart strategies cannot be evaluated."
      : `Rule-based status: ${strategyPlans
          .map(
            (strategy) =>
              `${strategyDisplayLabel(strategy, true)} ${strategy.status}`,
          )
          .join(" · ")}. Geometric rules on stored EOD candles; not a forecast.`;
  const activeStrategyDetails =
    strategyOverlayActive && activeStrategy
      ? `Drawn: ${strategyDisplayLabel(activeStrategy)} (${activeStrategy.status}; ${
          activeStrategy.side === "buy" ? "buy" : "sell analog"
        }) · evidence: ${
          strategyEvidenceKinds(activeStrategy).join(", ") || "none"
        } · entry ${fmt(activeStrategy.entry)} · stop ${fmt(activeStrategy.stop)} · targets ${
          activeStrategy.targets.length > 0
            ? activeStrategy.targets
                .slice(0, 3)
                .map((target, index) => `TP${index + 1} ${fmt(target)}`)
                .join(" / ")
            : "—"
        } · R:R ${
          activeStrategy.riskReward !== null
            ? `${activeStrategy.riskReward.toFixed(2)}×`
            : "—"
        } · rule score ${
          activeStrategy.confidence !== null
            ? `${fmt(activeStrategy.confidence, 0)}/100`
            : "—"
        }. ${activeStrategy.note}`
      : null;

  const indicatorNeedle = indicatorQuery.trim().toLowerCase();
  const visibleOverlays = (Object.keys(OVERLAY_LABEL) as Overlay[]).filter(
    (overlay) =>
      indicatorNeedle === "" ||
      OVERLAY_LABEL[overlay].toLowerCase().includes(indicatorNeedle),
  );
  const visibleStudies = (Object.keys(STUDY_LABEL) as Study[]).filter(
    (study) =>
      (showVolume || study !== "volume") &&
      (indicatorNeedle === "" ||
        STUDY_LABEL[study].toLowerCase().includes(indicatorNeedle)),
  );

  const drawingEnabled = drawingKey !== null;
  const tradeResult = activeTradeLevel?.result ?? null;
  const tradeResultTone = !activeTradeLevel
    ? ""
    : activeTradeLevel.result.state === "target-hit"
      ? "trade-result-hit"
      : activeTradeLevel.result.state === "stopped"
        ? "trade-result-stopped"
        : activeTradeLevel.result.state === "open"
          ? "trade-result-open"
          : "trade-result-waiting";
  const tradeResultExit =
    tradeResult &&
    (tradeResult.state === "target-hit" || tradeResult.state === "stopped")
      ? tradeResult.exitPrice
      : tradeResult?.currentPrice ?? null;

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  useEffect(() => {
    if (!handles) return;
    // A chart can be removed between the render that produced `handles` and
    // this passive effect (the Market page remounts its chart when history
    // changes). Asking a removed chart for its right scale throws in
    // lightweight-charts, so guard the no-pane case.
    if (handles.chart.panes().length === 0) return;
    try {
      handles.chart.priceScale("right").applyOptions({
        mode: logScale ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal,
      });
    } catch {
      // The chart was disposed by a newer instance; the next handles value
      // will apply the mode to the live chart.
    }
  }, [handles, logScale]);

  /**
   * Capture the rendered chart plus the drawing overlay as a JPEG. The chart
   * itself is transparent, so the theme surface is painted first; without it a
   * dark theme would export as black. The overlay canvas is a sibling of the
   * chart inside `.chart-stage` and uses the same CSS box.
   */
  const chartImage = useCallback((): string | null => {
    if (!handles || !stage.current) return null;
    const stageElement = stage.current;
    const source = handles.chart.takeScreenshot();
    if (source.width === 0 || source.height === 0) return null;
    const scale = Math.min(1, 1280 / source.width);
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const output = document.createElement("canvas");
    output.width = width;
    output.height = height;
    const context = output.getContext("2d");
    if (!context) return null;
    const surface = getComputedStyle(stageElement)
      .getPropertyValue("--surface")
      .trim();
    context.fillStyle = surface || "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    const overlay = stageElement.querySelector<HTMLCanvasElement>(
      "canvas.drawing-layer",
    );
    if (overlay && overlay.width > 0 && overlay.height > 0) {
      context.drawImage(overlay, 0, 0, width, height);
    }
    return output.toDataURL("image/jpeg", 0.82);
  }, [handles]);

  const captureSnapshot = useCallback(() => {
    if (!onSnapshot) return;
    const image = chartImage();
    if (image) onSnapshot(image);
  }, [chartImage, onSnapshot]);

  const downloadSnapshot = useCallback(() => {
    const image = chartImage();
    if (!image) return;
    const link = document.createElement("a");
    const name = (drawingKey ?? "chart").replace(/[^a-z0-9_-]+/gi, "-");
    link.href = image;
    link.download = `${name}-${range.toLowerCase()}.jpg`;
    link.click();
  }, [chartImage, drawingKey, range]);

  return (
    <div className={`chart-shell ${fullscreen ? "chart-fullscreen" : ""}`}>
      <div className="chart-toolbar">
        <Segmented<ChartRange>
          label="Chart range"
          value={range}
          onChange={chooseRange}
          items={(["1M", "3M", "6M", "1Y", "3Y", "5Y", "ALL"] as ChartRange[]).map(
            (value) => ({ value, label: value === "ALL" ? "All" : value }),
          )}
        />
        <div className="row chart-toolbar-actions">
          <label className="chart-style-picker" title="Chart style">
            <span className="sr-only">Chart style</span>
            <select
              value={chartStyle}
              onChange={(event) =>
                setChartStyle(event.target.value as ChartStyle)
              }
            >
              {(Object.keys(CHART_STYLE_LABEL) as ChartStyle[]).map((style) => (
                <option key={style} value={style}>
                  {CHART_STYLE_LABEL[style]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="toggle-chip"
            aria-pressed={panel === "indicators"}
            aria-expanded={panel === "indicators"}
            onClick={() => setPanel(panel === "indicators" ? "none" : "indicators")}
          >
            Indicators · {overlays.length + studies.length}
          </button>
          {tradeLevels !== "off" &&
            (tradeLevels !== "auto" ||
              showTradeLevels ||
              tradeLevelPlans.length > 0) && (
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={showTradeLevels}
              title={
                strategyOverlayActive
                  ? "Automatic entry, stop and target levels from the latest detected setup (the strategy plan is preferred on the chart while Strategy setups is on)"
                  : "Automatic entry, stop and target levels from the latest detected setup"
              }
              onClick={() => setShowTradeLevels((value) => !value)}
            >
              Setup levels
              {showTradeLevels && tradeLevelPlans.length === 0 ? " · none" : ""}
            </button>
          )}
          {showTradeLevels && tradeLevelPlans.length > 1 && (
            <button
              type="button"
              className="toggle-chip"
              title={
                strategyOverlayActive
                  ? "Cycle the detected setups (the selected setup draws when Strategy setups is off)"
                  : "Cycle the detected setups"
              }
              onClick={() =>
                setTradeLevelIndex(
                  (index) => (index + 1) % tradeLevelPlans.length,
                )
              }
            >
              {(tradeLevelIndex % tradeLevelPlans.length) + 1}/
              {tradeLevelPlans.length}
            </button>
          )}
          {drawingEnabled && (
            <button
              type="button"
              className="toggle-chip"
              aria-pressed={drawOpen}
              aria-expanded={drawOpen}
              title="Drawing tools: lines, zones, Fib, measure, notes"
              onClick={() => {
                setDrawOpen((open) => !open);
                setTool("cursor");
              }}
            >
              ✎ Draw{drawCount > 0 ? ` · ${drawCount}` : ""}
            </button>
          )}
          <button
            type="button"
            className="chart-icon-button"
            aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen chart"}
            title={fullscreen ? "Exit fullscreen (Esc)" : "Fullscreen chart"}
            aria-pressed={fullscreen}
            onClick={() => setFullscreen((value) => !value)}
          >
            {fullscreen ? "⤡" : "⛶"}
          </button>
          <details className="chart-toolbar-more">
            <summary>Options</summary>
            <div className="chart-toolbar-more-body">
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={panel === "analysis"}
                aria-expanded={panel === "analysis"}
                onClick={() =>
                  setPanel(panel === "analysis" ? "none" : "analysis")
                }
              >
                Auto analysis · {analysis.length}
              </button>
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={strategyOverlayActive}
                disabled={activeStrategy === null}
                title={strategyControlTitle}
                style={
                  activeStrategy === null
                    ? { opacity: 0.6, cursor: "not-allowed" }
                    : undefined
                }
                onClick={toggleStrategyOverlay}
              >
                {strategyControlText}
              </button>
              {strategyOverlayActive && availableStrategies.length > 1 && (
                <button
                  type="button"
                  className="toggle-chip"
                  title="Cycle the detected strategy confluences (separate from the Setup levels 1/N cycle)"
                  onClick={cycleStrategy}
                >
                  Strategy {activeStrategyNumber}/{availableStrategies.length}
                </button>
              )}
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={analysis.includes("patterns")}
                title="Draw the latest detected chart pattern on the price axis"
                onClick={() => toggle(setAnalysis, "patterns")}
              >
                Pattern outlines
              </button>
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={analysis.includes("smc")}
                title="Order blocks, fair-value gaps, liquidity pools and premium/discount"
                onClick={() => toggle(setAnalysis, "smc")}
              >
                Smart money
              </button>
              {markers.length > 0 && (
                <button
                  type="button"
                  className="toggle-chip"
                  aria-pressed={showMarkers}
                  onClick={() => setShowMarkers((value) => !value)}
                >
                  Candle patterns
                </button>
              )}
              {markers.some((marker) => (marker.span ?? 1) > 1) && (
                <button
                  type="button"
                  className="toggle-chip"
                  aria-pressed={showPatternZones}
                  title="Shade the two or three candles that form each multi-candle pattern"
                  onClick={() => setShowPatternZones((value) => !value)}
                >
                  Pattern zones
                </button>
              )}
              {onSnapshot && (
                <button
                  type="button"
                  className="toggle-chip"
                  title="Save this chart to the trade journal"
                  disabled={!handles}
                  onClick={captureSnapshot}
                >
                  Snap
                </button>
              )}
              <button
                type="button"
                className="toggle-chip"
                title="Download this chart as a JPEG"
                disabled={!handles}
                onClick={downloadSnapshot}
              >
                Save image
              </button>
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={logScale}
                title="Logarithmic price scale"
                onClick={() => setLogScale((value) => !value)}
              >
                Log scale
              </button>
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={showLegend}
                onClick={() => setShowLegend((value) => !value)}
              >
                Legend
              </button>
              <button
                type="button"
                className="toggle-chip"
                title="Reset zoom to the selected range (or double-click an axis)"
                onClick={() => {
                  savedRange.current = null;
                  if (handles) applyRange(handles.chart, range);
                }}
              >
                Reset zoom
              </button>
            </div>
          </details>
        </div>
      </div>

      {panel === "indicators" && (
        <div className="chart-panel">
          <label className="chart-panel-search">
            <span className="sr-only">Search indicators</span>
            <input
              type="search"
              value={indicatorQuery}
              placeholder="Search overlays and panes…"
              onChange={(event) => setIndicatorQuery(event.target.value)}
            />
          </label>
          <div>
            <span className="chart-panel-title">Overlays</span>
            <div className="row">
              {visibleOverlays.map((overlay) => (
                <button
                  key={overlay}
                  type="button"
                  className="toggle-chip"
                  aria-pressed={overlays.includes(overlay)}
                  onClick={() => toggle(setOverlays, overlay)}
                >
                  <span className="swatch" style={{ background: overlayColour[overlay] }} />
                  {OVERLAY_LABEL[overlay]}
                </button>
              ))}
              {visibleOverlays.length === 0 && (
                <span className="muted tiny">No overlays match.</span>
              )}
            </div>
          </div>
          {allowStudies && (
            <div>
              <span className="chart-panel-title">Panes</span>
              <div className="row">
                {visibleStudies.map((study) => (
                  <button
                    key={study}
                    type="button"
                    className="toggle-chip"
                    aria-pressed={studies.includes(study)}
                    onClick={() => toggle(setStudies, study)}
                  >
                    {STUDY_LABEL[study]}
                  </button>
                ))}
                {visibleStudies.length === 0 && (
                  <span className="muted tiny">No panes match.</span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {panel === "analysis" && (
        <div className="chart-panel">
          <div>
            <span className="chart-panel-title">Detected from stored candles (derived)</span>
            <div className="row">
              {(Object.keys(ANALYSIS_LABEL) as Analysis[]).map((item) => (
                <button
                  key={item}
                  type="button"
                  className="toggle-chip"
                  aria-pressed={analysis.includes(item)}
                  onClick={() => toggle(setAnalysis, item)}
                >
                  {ANALYSIS_LABEL[item]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className="chart-panel-title">
              Chart strategies · rule-based geometric confluence
            </span>
            <div className="row">
              <button
                type="button"
                className="toggle-chip"
                aria-pressed={strategyOverlayActive}
                disabled={activeStrategy === null}
                title={strategyControlTitle}
                style={
                  activeStrategy === null
                    ? { opacity: 0.6, cursor: "not-allowed" }
                    : undefined
                }
                onClick={toggleStrategyOverlay}
              >
                {strategyControlText}
              </button>
              {strategyOverlayActive && availableStrategies.length > 1 && (
                <button
                  type="button"
                  className="toggle-chip"
                  title="Cycle the detected strategy confluences (separate from the Setup levels 1/N cycle)"
                  onClick={cycleStrategy}
                >
                  Strategy {activeStrategyNumber}/{availableStrategies.length}
                </button>
              )}
            </div>
            <p className="muted tiny">{strategyStatusLine}</p>
            {activeStrategyDetails && (
              <p className="muted tiny">{activeStrategyDetails}</p>
            )}
            {strategyOverlayActive && tradeLevelPlans.length > 0 && (
              <p className="muted tiny">
                The strategy plan is drawn instead of Setup levels (selected{" "}
                {(tradeLevelIndex % tradeLevelPlans.length) + 1}/
                {tradeLevelPlans.length}); turn Strategy setups off to show
                that setup.
              </p>
            )}
          </div>
          {analysis.includes("divergence") && (
            <div className="row">
              <span className="chart-panel-title">Divergence oscillator</span>
              <select
                value={divergenceOscillator}
                onChange={(event) =>
                  setDivergenceOscillator(event.target.value as OscillatorId)
                }
              >
                {OSCILLATORS.map((spec) => (
                  <option key={spec.id} value={spec.id}>
                    {spec.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <p className="muted tiny">
            Zones cluster swing highs/lows within 1.5%; supply/demand = tight
            base then a ≥1.5×ATR impulse (RBR/DBR/DBD/RBD code labels come from
            the base-pattern scan); trendlines join the last two swing pivots;
            BOS/CHoCH = close through the last confirmed swing. Chart patterns
            use fractal pivots; SMC draws order blocks, fair-value gaps,
            equal-high/low liquidity and the dealing range (premium, discount,
            OTE). Chart strategies combine these with measured-move or
            next-liquidity targets only. These describe past prices, not
            forecasts.
          </p>
        </div>
      )}

      {drawingEnabled && drawOpen && (
        <div className="draw-toolbar" role="toolbar" aria-label="Drawing tools">
          {DRAW_TOOLS.map(({ tool: item, glyph }) => (
            <button
              key={item}
              type="button"
              className={`draw-tool ${tool === item ? "draw-tool-active" : ""}`}
              title={TOOL_LABEL[item]}
              aria-label={TOOL_LABEL[item]}
              aria-pressed={tool === item}
              onClick={() => setTool(item)}
            >
              {glyph}
            </button>
          ))}
          <span className="draw-sep" />
          {DRAWING_COLORS.map((colour) => (
            <button
              key={colour}
              type="button"
              className={`draw-colour ${drawColor === colour ? "draw-colour-active" : ""}`}
              style={{ background: colour }}
              aria-label={`Colour ${colour}`}
              onClick={() => setDrawColor(colour)}
            />
          ))}
          <span className="draw-sep" />
          <button
            type="button"
            className={`draw-tool ${magnet ? "draw-tool-active" : ""}`}
            title="Magnet: snap to open/high/low/close"
            aria-pressed={magnet}
            onClick={() => setMagnet((value) => !value)}
          >
            🧲
          </button>
          <button
            type="button"
            className="draw-tool"
            title="Undo (Ctrl Z)"
            onClick={() => drawCommands.current?.undo()}
          >
            ↶
          </button>
          <button
            type="button"
            className="draw-tool"
            title="Delete selected (Del)"
            onClick={() => drawCommands.current?.deleteSelected()}
          >
            ⌫
          </button>
          <button
            type="button"
            className={`draw-tool ${drawingsVisible ? "" : "draw-tool-active"}`}
            title={drawingsVisible ? "Hide drawings" : "Show drawings"}
            onClick={() => setDrawingsVisible((value) => !value)}
          >
            {drawingsVisible ? "👁" : "◌"}
          </button>
          <button
            type="button"
            className="draw-tool"
            title="Remove all drawings on this chart"
            disabled={drawCount === 0}
            onClick={() => drawCommands.current?.clear()}
          >
            Clear
          </button>
          <span className="muted tiny">
            {tool === "cursor"
              ? `${drawCount} drawing${drawCount === 1 ? "" : "s"} · drag to move · Del to remove`
              : `${TOOL_LABEL[tool]}: ${TOOL_HINT[tool]} · Esc to cancel`}
          </span>
        </div>
      )}

      {showLegend && shown && (
        <div className="chart-legend">
          <span className="legend-item">
            <strong>{shown.date}</strong>
          </span>
          {candleStyle ? (
            <>
              <span className="legend-item">
                O <strong>{fmt(shown.open)}</strong>
              </span>
              <span className="legend-item">
                H <strong>{fmt(shown.high)}</strong>
              </span>
              <span className="legend-item">
                L <strong>{fmt(shown.low)}</strong>
              </span>
              <span className="legend-item">
                C <strong>{fmt(shown.close)}</strong>
              </span>
            </>
          ) : (
            <span className="legend-item">
              Close <strong>{fmt(shown.close)}</strong>
            </span>
          )}
          {shown.change !== null && (
            <span
              className={`legend-item ${shown.change >= 0 ? "tone-up" : "tone-down"}`}
            >
              {shown.change >= 0 ? "+" : ""}
              {fmt(shown.change)}%
            </span>
          )}
          {shown.volume !== null && studies.includes("volume") && (
            <span className="legend-item">
              Vol <strong>{fmt(shown.volume, 0)}</strong>
            </span>
          )}
          {overlays
              .filter(
                (overlay) =>
                  overlay !== "bb" &&
                  overlay !== "ichimoku" &&
                  overlay !== "keltner" &&
                  overlay !== "donchian" &&
                  overlay !== "fib" &&
                  overlay !== "vp",
              )
              .map((overlay) => (
                <span className="legend-item" key={overlay}>
                  <span
                    className="swatch"
                    style={{ background: overlayColour[overlay] }}
                  />
                  {OVERLAY_LABEL[overlay]}{" "}
                  <strong>{fmt(shown.values[overlay])}</strong>
                </span>
              ))}
          {studies.includes("rsi") && (
            <span className="legend-item">
              RSI <strong>{fmt(shown.values.rsi)}</strong>
            </span>
          )}
          {studies.includes("macd") && (
            <span className="legend-item">
              MACD <strong>{fmt(shown.values.macd, 3)}</strong>
            </span>
          )}
          {studies.includes("adx") && (
            <span className="legend-item">
              ADX <strong>{fmt(shown.values.adx)}</strong>
            </span>
          )}
          {(
            [
              "stochastic",
              "stoch-rsi",
              "cci",
              "mfi",
              "williams-r",
              "awesome",
              "roc",
              "cmf",
              "rvi",
              "momentum",
              "relvol",
            ] as Study[]
          )
            .filter((study) => studies.includes(study))
            .map((study) => (
              <span className="legend-item" key={study}>
                {STUDY_LABEL[study]} <strong>{fmt(shown.values[study])}</strong>
              </span>
            ))}
          {analysis.includes("smc") && smc && (
            <span className="legend-item">
              SMC{" "}
              <strong>
                {smc.orderBlocks.filter((block) => !block.invalidated).length} OB ·{" "}
                {smc.fairValueGaps.filter((gap) => !gap.filled).length} FVG
              </strong>
            </span>
          )}
          {analysis.includes("smc") && wyckoff && wyckoff.phase !== "unknown" && (
            <span className="legend-item">
              Wyckoff <strong>{wyckoff.phase}</strong>
            </span>
          )}
          {!planOverlayActive &&
            analysis.includes("patterns") &&
            chartPatterns.length > 0 && (
              <span className="legend-item">
                {chartPatterns.at(-1)!.name}{" "}
                <strong>{chartPatterns.at(-1)!.status}</strong>
              </span>
            )}
          {tradePlanShown && activeTradeLevel && (
            <>
              <span
                className={`legend-item setup-legend ${activeTradeLevel.side === "buy" ? "tone-up" : "tone-down"}`}
                title={`${activeTradeLevel.reasons[0] ?? activeTradeLevel.name}. ${activeTradeLevel.horizon}. Geometric levels from stored candles — not a forecast or advice.`}
              >
                <span
                  className="swatch"
                  style={{
                    background:
                      activeTradeLevel.side === "buy" ? palette.up : palette.down,
                  }}
                />
                {activeTradeLevel.name} · {activeTradeLevel.side} · R:R{" "}
                {activeTradeLevel.riskReward.toFixed(1)}×
              </span>
              <span
                className={`legend-item setup-trend ${
                  activeTradeLevel.trend === "confirm"
                    ? "tone-up"
                    : activeTradeLevel.trend === "counter"
                      ? "tone-down"
                      : ""
                }`}
                title="EMA(20/50) and RSI(14) checked against the setup side"
              >
                {tradeLevelTrendLabel(activeTradeLevel.trend)}
              </span>
            </>
          )}
          {strategyOverlayActive && activeStrategy && (
            <>
              <span
                className={`legend-item setup-legend ${activeStrategy.side === "buy" ? "tone-up" : "tone-down"}`}
                title={`${activeStrategy.basis} ${activeStrategy.note}${
                  activeStrategy.confidence !== null
                    ? ` Rule score ${activeStrategy.confidence}/100 (rule-based, not a probability or win rate).`
                    : ""
                }`}
              >
                <span
                  className="swatch"
                  style={{
                    background:
                      activeStrategy.side === "buy" ? palette.up : palette.down,
                  }}
                />
                {strategyDisplayLabel(activeStrategy)} · {activeStrategy.status}
                {activeStrategy.side === "sell" ? " · sell analog" : ""} · R:R{" "}
                {activeStrategy.riskReward !== null
                  ? `${activeStrategy.riskReward.toFixed(1)}×`
                  : "—"}
              </span>
              {availableStrategies.length > 1 && (
                <span
                  className="legend-item setup-trend"
                  title="Separate strategy cycle; use Options → Strategy setups or Auto analysis to cycle."
                >
                  Strategy {activeStrategyNumber}/{availableStrategies.length}
                </span>
              )}
            </>
          )}
          {showMarkers &&
            (markersByDay.get(shown.date) ?? []).map((marker) => (
              <span
                key={marker.label}
                className={`legend-item ${
                  marker.bias === "bullish"
                    ? "tone-up"
                    : marker.bias === "bearish"
                      ? "tone-down"
                      : ""
                }`}
              >
                {marker.bias === "bullish" ? "▲" : marker.bias === "bearish" ? "▼" : "●"}{" "}
                {marker.label} ({markerCode(marker.label)}
                {marker.span && marker.span > 1 ? ` · ${marker.span} candles` : ""})
              </span>
            ))}
        </div>
      )}

      <div
        ref={stage}
        className={`chart-stage ${
          size === "compact" ? "compact" : size === "tall" ? "tall" : ""
        }`}
      >
        <div className="price-chart" ref={container} />
        {tradePlanShown && activeTradeLevel && tradeResult && (
          <div
            className={`trade-result-card ${tradeResultTone}`}
            aria-label="Trade result computed from stored end-of-day candles; not advice"
          >
            <div className="trade-result-head">
              <span className="trade-result-title">Trade result</span>
              <span className="trade-result-horizon">
                {activeTradeLevel.horizon}
              </span>
            </div>
            <div className="trade-result-line">
              <span>
                Entry <strong>{fmt(activeTradeLevel.entry)}</strong>
              </span>
              <span>
                {tradeResult.state === "target-hit" ||
                tradeResult.state === "stopped"
                  ? "Exit"
                  : tradeResult.state === "open"
                    ? "Open"
                    : "Waiting"}{" "}
                <strong>{fmt(tradeResultExit)}</strong>
              </span>
              {tradeResult.state !== "waiting" && (
                <span
                  className={
                    tradeResult.state === "open"
                      ? "trade-result-neutral"
                      : tradeResult.profitPoints >= 0
                        ? "trade-result-profit"
                        : "trade-result-loss"
                  }
                >
                  {tradeResult.profitPoints >= 0 ? "+" : ""}
                  {fmt(tradeResult.profitPoints)} pts (
                  {tradeResult.profitPoints >= 0 ? "+" : ""}
                  {fmt(tradeResult.profitPercent, 1)}%)
                </span>
              )}
              {tradeResult.state === "target-hit" && (
                <span className="trade-result-check" aria-label="Target hit">
                  ✓
                </span>
              )}
              {tradeResult.state === "stopped" && (
                <span className="trade-result-check" aria-label="Stopped">
                  ✕
                </span>
              )}
            </div>
            {tradeResult.state === "waiting" && (
              <div className="trade-result-meta">Entry not triggered</div>
            )}
            <div className="trade-result-meta">
              {tradeLevelTrendLabel(activeTradeLevel.trend)} ·{" "}
              {activeTradeLevel.name}
            </div>
          </div>
        )}
        {(drawingEnabled || autoShapes.length > 0) && (
          <ChartDrawings
            chart={handles?.chart ?? null}
            series={handles?.price ?? null}
            dates={dates}
            version={handles?.version ?? 0}
            storageKey={drawingEnabled ? drawingKey : null}
            auto={autoShapes}
            tool={drawingEnabled ? tool : "cursor"}
            onToolChange={setTool}
            color={drawColor}
            magnet={magnet}
            visible={drawingsVisible}
            onCountChange={setDrawCount}
            commandRef={drawCommands}
          />
        )}
      </div>
    </div>
  );
}
