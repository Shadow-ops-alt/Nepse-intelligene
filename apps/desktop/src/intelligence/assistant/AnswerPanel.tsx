import { Badge, Delta, Notice, Spinner } from "../../components/ui";
import type {
  AnswerPlanBlock,
  AnswerRetryKey,
  AnswerRow,
  QuestionAnswer,
} from "./answers";
import { numText } from "./format";
import { PlanGrid } from "./PlanGrid";

function UnknownValue({ reason }: { reason: string }) {
  return (
    <span className="asst-unknown" title={reason}>
      Unknown
    </span>
  );
}

function AnswerRowCard({
  row,
  onSelectStock,
  onOpenSymbol,
  onPickSymbol,
}: {
  row: AnswerRow;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onPickSymbol: (symbol: string) => void;
}) {
  const extraReasons = row.reasons.slice(1);
  return (
    <li className="asst-row">
      <div className="asst-row-top">
        <div className="asst-row-id">
          <button
            type="button"
            className="asst-symbol-btn"
            title={`Open stock detail for ${row.symbol}`}
            onClick={() => onSelectStock(row.symbol)}
          >
            {row.symbol}
          </button>
          <span className="asst-row-name">
            {row.name ?? "Unknown name"}
            {row.sector ? ` · ${row.sector}` : ""}
          </span>
        </div>
        <div className="asst-row-badges">
          {row.badge && <Badge tone={row.badgeTone}>{row.badge}</Badge>}
          {row.riskLabel && row.riskLabel !== "Unknown" ? (
            <Badge tone={row.riskTone}>Risk {row.riskLabel}</Badge>
          ) : null}
        </div>
      </div>

      <div className="asst-row-metrics">
        <span>
          Price{" "}
          {row.price !== null ? (
            <strong>{numText(row.price, 2)}</strong>
          ) : (
            <UnknownValue reason="No stored last price for this row." />
          )}
        </span>
        <span>
          Change{" "}
          {row.changePercent !== null ? (
            <Delta value={row.changePercent} />
          ) : (
            <UnknownValue reason="No stored session change for this row." />
          )}
        </span>
        {row.metric && <span className="asst-row-metric">{row.metric}</span>}
      </div>

      {row.detail && <p className="asst-row-detail">{row.detail}</p>}
      {extraReasons.length > 0 && (
        <p className="asst-row-detail asst-row-extra">
          Also: {extraReasons.join(" · ")}
        </p>
      )}

      {row.plan && <PlanGrid levels={row.plan} compact />}

      <div className="asst-row-actions">
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={() => onOpenSymbol(row.symbol)}
        >
          Open chart
        </button>
        <button
          type="button"
          className="button button-ghost button-small"
          onClick={() => onPickSymbol(row.symbol)}
        >
          Company report
        </button>
      </div>
    </li>
  );
}

function PlanBlock({ plan }: { plan: AnswerPlanBlock }) {
  return (
    <div className="asst-plan-card">
      <div className="asst-plan-head">
        <div className="asst-plan-id">
          <strong>{plan.symbol}</strong>
          {plan.name && <span>{plan.name}</span>}
        </div>
        <span className="asst-plan-source">Source: {plan.source}</span>
      </div>
      <PlanGrid levels={plan.levels} />
    </div>
  );
}

/**
 * Renders one deterministic answer panel. Every screen states its rule,
 * source, caveat and counts; unavailable sources show the error and a retry
 * rather than placeholder data.
 */
export function AnswerPanel({
  answer,
  onSelectStock,
  onOpenSymbol,
  onPickSymbol,
  onRetry,
}: {
  answer: QuestionAnswer;
  onSelectStock: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
  onPickSymbol: (symbol: string) => void;
  onRetry: (key: AnswerRetryKey) => void;
}) {
  const hasContent =
    answer.sections.length > 0 ||
    answer.plan !== null ||
    answer.lists.length > 0;
  const retry = answer.retryKey ? () => onRetry(answer.retryKey) : null;
  const missing = (answer.unavailableReason ?? "").includes("404");

  return (
    <section
      className="asst-answer"
      aria-live="polite"
      aria-busy={answer.status === "loading"}
      aria-label={`${answer.title} answer`}
    >
      <header className="asst-answer-head">
        <div>
          <h3>{answer.title}</h3>
          <p className="asst-source">Source: {answer.source}</p>
        </div>
        <Badge tone={answer.status === "ready" ? "info" : "neutral"}>
          {answer.status === "ready"
            ? "Rule-based screen"
            : answer.status === "loading"
              ? "Loading"
              : "Unavailable"}
        </Badge>
      </header>

      <p className="asst-caveat" role="note">
        <strong>Caveat:</strong> {answer.caveat}
      </p>

      <p className="asst-method">
        <strong>How this answer is built:</strong> {answer.method}
      </p>

      {answer.status === "loading" && (
        <Spinner label={`Computing ${answer.title} from stored data`} />
      )}

      {answer.status === "unavailable" && (
        <Notice tone={missing ? "info" : "error"}>
          <strong>Source data unavailable — nothing is filled in.</strong>{" "}
          {answer.unavailableReason}
          {retry && (
            <>
              {" "}
              <button type="button" className="linklike" onClick={retry}>
                Try again
              </button>
            </>
          )}
        </Notice>
      )}

      {answer.status === "ready" && (
        <>
          {answer.stats.length > 0 && (
            <dl className="asst-stats" aria-label="Screen counts">
              {answer.stats.map((stat) => (
                <div key={stat.label}>
                  <dt>{stat.label}</dt>
                  <dd>{stat.value}</dd>
                </div>
              ))}
            </dl>
          )}

          {answer.plan && <PlanBlock plan={answer.plan} />}

          {answer.lists.map((list, index) => (
            <div className="asst-list-block" key={`${list.title}-${index}`}>
              <div className="asst-list-head">
                <strong>{list.title}</strong>
                {list.countText && (
                  <span className="asst-list-count">{list.countText}</span>
                )}
              </div>
              {list.description && (
                <p className="asst-list-desc">{list.description}</p>
              )}
              {list.note && (
                <p className="asst-note">
                  <strong>Note:</strong> {list.note}
                </p>
              )}
              <div className="asst-list-symbols">
                {list.symbols.length > 0 ? (
                  list.symbols.map((symbol, symbolIndex) => (
                    <button
                      key={`${symbol}-${symbolIndex}`}
                      type="button"
                      className="asst-symbol-chip"
                      title={`Open stock detail for ${symbol}`}
                      onClick={() => onSelectStock(symbol)}
                    >
                      {symbol}
                    </button>
                  ))
                ) : (
                  <span className="asst-muted small">
                    No symbols were returned in this list.
                  </span>
                )}
              </div>
            </div>
          ))}

          {answer.sections.map((section, index) => (
            <div className="asst-answer-section" key={`${section.title}-${index}`}>
              <div className="asst-section-head">
                <h4>{section.title}</h4>
                {section.note && (
                  <p className="asst-muted small">{section.note}</p>
                )}
              </div>
              {section.rows.length > 0 ? (
                <ul className="asst-rows">
                  {section.rows.map((row, rowIndex) => (
                    <AnswerRowCard
                      key={`${row.symbol}-${rowIndex}`}
                      row={row}
                      onSelectStock={onSelectStock}
                      onOpenSymbol={onOpenSymbol}
                      onPickSymbol={onPickSymbol}
                    />
                  ))}
                </ul>
              ) : (
                <p className="asst-empty-line">
                  No stored rows matched this rule for the current snapshot.
                </p>
              )}
            </div>
          ))}

          {!hasContent && (
            <p className="asst-empty-line">
              No symbols matched this rule in the stored data. Nothing is
              estimated to fill the list.
            </p>
          )}
        </>
      )}

      {answer.notes.length > 0 && (
        <ul className="asst-answer-notes">
          {answer.notes.map((note, index) => (
            <li key={index}>{note}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
