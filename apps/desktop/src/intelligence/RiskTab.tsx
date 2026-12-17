import { useMemo } from "react";
import { useIntelligenceStockDetail } from "./hooks";
import { Badge, Card, Notice } from "../components/ui";
import type {
  IntelligenceRiskCategory,
  IntelligenceStockSummary,
} from "./types";
import {
  Meter,
  RiskLevelBadge,
  StatusBadge,
  UnknownBadge,
  UnavailableDisclosure,
} from "./shared";
import { riskScoreLevel } from "./format";
import {
  RISK_CATEGORY_EXPLANATIONS,
  RISK_CATEGORY_LABELS,
  RISK_CATEGORY_ORDER,
  UNAVAILABLE_FALLBACK,
} from "./labels";
import { DetailLoadError, DetailLoading, DetailPrompt } from "./StateViews";

export function RiskTab({
  stocks,
  selectedSymbol,
  onSelectRiskSymbol,
  onOpenDetail,
  onOpenSymbol,
}: {
  stocks: IntelligenceStockSummary[];
  selectedSymbol: string;
  onSelectRiskSymbol: (symbol: string) => void;
  onOpenDetail: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const ranked = useMemo(
    () =>
      [...stocks].sort((a, b) => {
        const left = a.riskScore ?? -1;
        const right = b.riskScore ?? -1;
        if (right !== left) return right - left;
        return b.score - a.score;
      }),
    [stocks],
  );

  return (
    <div className="intel-tab">
      <Notice tone="info">
        Risk scores are rule-based estimates from stored EOD and fundamentals
        data — not a guarantee and not advice. A category with no stored input
        stays <strong>Unknown</strong> and is never treated as Low risk.
      </Notice>

      <div className="intel-risk-layout">
        <Card
          title="Risk ranking"
          subtitle="Top stocks sorted by rule-based risk score (higher = riskier)"
        >
          <div className="intel-risk-legend">
            <span>
              Risk score 0–100 · display buckets: High ≥ 70, Medium 40–69, Low
              &lt; 40
            </span>
            <span>Null risk score stays Unknown and sorts last.</span>
          </div>

          {ranked.length === 0 ? (
            <p className="intel-muted small">
              No top stocks were returned, so there is no risk ranking yet.
            </p>
          ) : (
            <div className="intel-risk-list">
              {ranked.map((stock, index) => (
                <RiskRow
                  key={stock.symbol}
                  stock={stock}
                  index={index}
                  selected={stock.symbol === selectedSymbol}
                  onSelect={() => onSelectRiskSymbol(stock.symbol)}
                />
              ))}
            </div>
          )}
        </Card>

        <div className="intel-tab">
          <RiskDetailPanel
            symbol={selectedSymbol}
            onOpenDetail={onOpenDetail}
            onOpenSymbol={onOpenSymbol}
          />

          <Card
            title="The 10 risk categories"
            subtitle="What each category covers — and why Unknown is deliberate"
          >
            <ul className="intel-cat-guide">
              {RISK_CATEGORY_ORDER.map((key) => (
                <li key={key}>
                  <strong>{RISK_CATEGORY_LABELS[key] ?? key}</strong>
                  <span>{RISK_CATEGORY_EXPLANATIONS[key]}</span>
                </li>
              ))}
            </ul>
            <p className="intel-card-note">
              When the free feed has no stored input for a category, it is
              returned with level <strong>Unknown</strong> and no score. It is
              shown dashed and explained in its note — never silently promoted
              to “Low”.
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
}

function RiskRow({
  stock,
  index,
  selected,
  onSelect,
}: {
  stock: IntelligenceStockSummary;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const level = riskScoreLevel(stock.riskScore);
  const meterTone =
    level === "High" ? "bad" : level === "Medium" ? "warn" : "good";
  return (
    <button
      type="button"
      className={`intel-risk-row ${selected ? "intel-risk-row-active" : ""}`}
      aria-pressed={selected}
      onClick={onSelect}
      title={`View risk categories for ${stock.symbol}`}
    >
      <span className="intel-rank">{index + 1}</span>
      <span className="intel-risk-row-id">
        <strong>{stock.symbol}</strong>
        <span className="intel-muted small">
          {stock.name}
          {stock.sector ? ` · ${stock.sector}` : ""}
        </span>
      </span>
      <span className="intel-risk-row-metrics">
        <span className="intel-risk-row-score">
          {stock.riskScore === null ? (
            <UnknownBadge why="Risk score not computed for this symbol." />
          ) : (
            <>
              <strong>{stock.riskScore}</strong>
              <small>/100</small>
            </>
          )}
        </span>
        {stock.riskScore !== null && (
          <span className="intel-risk-row-meter">
            <Meter
              value={stock.riskScore}
              tone={meterTone}
              label={`${stock.symbol} risk score`}
            />
          </span>
        )}
      </span>
      <span className="intel-risk-row-meta">
        <StatusBadge status={stock.status} />
        <span className="intel-muted tiny">
          {level === "Unknown" ? "Unknown risk" : `${level} risk`}
          {" · "}score {stock.score}
          {" · "}
          fund {stock.fundamentalScore === null ? "—" : stock.fundamentalScore}
        </span>
      </span>
    </button>
  );
}

function RiskDetailPanel({
  symbol,
  onOpenDetail,
  onOpenSymbol,
}: {
  symbol: string;
  onOpenDetail: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const { state, detail } = useIntelligenceStockDetail(symbol);

  return (
    <Card
      title={symbol ? `Risk breakdown · ${symbol}` : "Risk breakdown"}
      subtitle="Selected-symbol detail across all 10 risk categories"
      action={
        symbol ? (
          <div className="intel-risk-actions">
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => onOpenDetail(symbol)}
            >
              Full detail
            </button>
            <button
              type="button"
              className="button button-ghost button-small"
              onClick={() => onOpenSymbol(symbol)}
            >
              Open chart
            </button>
          </div>
        ) : undefined
      }
    >
      {!symbol && (
        <DetailPrompt>
          Select a stock from the ranking to inspect its risk categories.
        </DetailPrompt>
      )}

      {symbol && state.loading && !detail && (
        <DetailLoading label={`Loading risk detail for ${symbol}`} />
      )}

      {symbol && !detail && state.error && (
        <DetailLoadError
          symbol={symbol}
          error={state.error}
          onRetry={state.reload}
        />
      )}

      {detail && (
        <div className="intel-tab">
          <div className="intel-risk-summary">
            <span className="intel-eyebrow">Overall risk</span>
            {detail.risk.score === null ? (
              <UnknownBadge why="Overall risk score was not computed because stored inputs are missing — not treated as low risk." />
            ) : (
              <strong className="intel-risk-summary-score">
                {detail.risk.score}/100
              </strong>
            )}
            {detail.risk.level !== "Unknown" && (
              <RiskLevelBadge
                level={detail.risk.level}
                why="Unknown means stored inputs are missing — not assumed low risk."
              />
            )}
            <span className="intel-muted small">
              {detail.name}
              {detail.sector ? ` · ${detail.sector}` : ""}
            </span>
          </div>

          {detail.risk.categories.length === 0 ? (
            <p className="intel-muted small">
              No risk categories were returned for this symbol.
            </p>
          ) : (
            <div className="intel-risk-cat-list">
              {detail.risk.categories.map((category) => (
                <RiskCategoryRow category={category} key={category.key} />
              ))}
            </div>
          )}

          <p className="intel-card-note">
            The overall risk and every category come from stored rules. A
            dashed <strong>Unknown</strong> category has no stored input and
            carries no score.
          </p>

          <UnavailableDisclosure unavailable={detail.unavailable} />
        </div>
      )}
    </Card>
  );
}

function RiskCategoryRow({
  category,
}: {
  category: IntelligenceRiskCategory;
}) {
  const unknown = category.level === "Unknown";
  return (
    <article
      className={`intel-risk-cat ${unknown ? "intel-risk-cat-unknown" : ""}`}
      title={RISK_CATEGORY_EXPLANATIONS[category.key]}
    >
      <div className="intel-risk-cat-head">
        <strong>{category.label}</strong>
        {unknown ? (
          <UnknownBadge
            why={
              category.note ||
              RISK_CATEGORY_EXPLANATIONS[category.key] ||
              UNAVAILABLE_FALLBACK
            }
          />
        ) : (
          <Badge
            tone={
              category.level === "Low"
                ? "good"
                : category.level === "Medium"
                  ? "warn"
                  : "bad"
            }
          >
            {category.level}
          </Badge>
        )}
        {category.score !== null && (
          <span className="intel-risk-score">{category.score}/100</span>
        )}
      </div>
      <p>
        {category.note ||
          (unknown
            ? "No stored input for this category — left Unknown, not assumed Low."
            : "No note was stored for this category.")}
      </p>
    </article>
  );
}
