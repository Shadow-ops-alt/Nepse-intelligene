import { useEffect, useMemo, useState } from "react";
import { Badge, Card, Notice } from "../components/ui";
import {
  useCompanyDirectory,
  usePatternAnalysis,
  useSymbolCandles,
} from "../pattern-library/hooks";
import { SymbolSelector } from "../pattern-library/SymbolSelector";
import {
  DetectedPatterns,
  GapEvents,
} from "../pattern-library/DetectedPatterns";
import { CatalogueSection } from "../pattern-library/CatalogueSection";
import { biasTone } from "../pattern-library/format";
import "../pattern-library.css";

/** Future route: `#/pattern-library` (wired in App.tsx by the route owner). */
export const PATTERN_LIBRARY_ROUTE = "#/pattern-library";

export function PatternLibraryPage({
  onOpenSymbol,
}: {
  onOpenSymbol?: (symbol: string) => void;
} = {}) {
  const directory = useCompanyDirectory();
  const [symbol, setSymbol] = useState("");

  useEffect(() => {
    if (symbol || directory.companies.length === 0) return;
    const preferred =
      directory.companies.find(
        (company) => company.symbol.toUpperCase() === "NABIL",
      ) ?? directory.companies[0]!;
    setSymbol(preferred.symbol);
  }, [directory.companies, symbol]);

  const candlesState = useSymbolCandles(symbol);
  const analysis = usePatternAnalysis(candlesState.candles);
  const selectedCompany = useMemo(
    () =>
      directory.companies.find(
        (company) => company.symbol.toUpperCase() === symbol.toUpperCase(),
      ) ?? null,
    [directory.companies, symbol],
  );

  return (
    <div className="pl-page">
      <Card
        title="Pattern library"
        subtitle="Client pattern reference and detector over stored end-of-day candles"
      >
        <Notice tone="info">
          <strong>How to read this page:</strong> patterns are fitted from
          confirmed fractal pivots on stored EOD candles. Forming patterns can
          still fail or repaint as new sessions are stored. Entry, stop and
          target levels are geometric measurements — neckline, invalidation
          pivot and measured move — not investment advice or a forecast. No AI
          prediction is used; the catalogue marks client patterns the engine
          does not detect yet instead of faking them.
        </Notice>
        <div className="pl-legend">
          <span>Bias:</span>
          <Badge tone={biasTone("bullish")}>bullish</Badge>
          <Badge tone={biasTone("bearish")}>bearish</Badge>
          <Badge tone={biasTone("neutral")}>neutral</Badge>
          <span className="pl-legend-sep">
            Status: confirmed / forming / failed; neutral bilateral patterns
            take their side from the break geometry.
          </span>
        </div>
      </Card>

      <SymbolSelector
        companies={directory.companies}
        companiesLoading={directory.loading}
        companiesError={directory.error}
        reloadCompanies={directory.reload}
        symbol={symbol}
        onSymbolChange={setSymbol}
        company={selectedCompany}
        candlesLoading={candlesState.loading}
        candlesError={candlesState.error}
        reloadCandles={candlesState.reload}
        analysis={analysis}
        {...(onOpenSymbol ? { onOpenSymbol } : {})}
      />

      {analysis.loaded ? (
        <>
          <DetectedPatterns analysis={analysis} symbol={symbol} />
          <GapEvents analysis={analysis} symbol={symbol} />
        </>
      ) : null}

      <CatalogueSection analysis={analysis} />
    </div>
  );
}
