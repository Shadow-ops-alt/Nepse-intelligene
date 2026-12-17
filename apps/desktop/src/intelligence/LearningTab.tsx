import { Badge, Card, EmptyState } from "../components/ui";
import { Meter } from "./shared";
import { fmtPercent } from "./format";
import type { IntelligenceOverviewResponse } from "./types";

const MIN_SAMPLE = 8;

export function LearningTab({
  learning,
}: {
  learning: IntelligenceOverviewResponse["learning"];
}) {
  return (
    <div className="intel-tab">
      <Card
        title="How the system learns"
        subtitle="Stored setup outcomes only — no signal is guaranteed"
      >
        <div className="intel-learn-copy">
          <p>
            This view reads stored setup outcomes only: a rule-based setup is
            recorded, then its result is measured from later stored candles.
            It does not use a live feed, does not predict prices, and no signal
            is guaranteed.
          </p>
          <p>
            Strategies with fewer than {MIN_SAMPLE} stored outcomes are shown as{" "}
            <strong>insufficient sample</strong> with no win rate and no
            average return. Nothing is estimated to fill the gap.
          </p>
        </div>
        {learning.notes.length > 0 && (
          <ul className="intel-learn-notes">
            {learning.notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        )}
        <p className="intel-card-note">
          Past stored outcomes do not guarantee future results. This is not
          investment advice.
        </p>
      </Card>

      {learning.strategies.length === 0 ? (
        <Card title="Strategy learning" subtitle="Real stored sample only">
          <EmptyState title="No learning statistics yet">
            <p>
              Strategy performance appears only after real stored setup
              outcomes are recorded. Nothing is estimated or filled in.
            </p>
          </EmptyState>
        </Card>
      ) : (
        <div className="intel-learn-grid">
          {learning.strategies.map((strategy) => {
            const sample = Math.max(0, strategy.sample);
            const insufficient = sample < MIN_SAMPLE;
            const winRate =
              !insufficient && strategy.winRate !== null
                ? strategy.winRate
                : null;
            const avgReturn =
              !insufficient && strategy.avgReturn !== null
                ? strategy.avgReturn
                : null;
            return (
              <article className="intel-learn-card" key={strategy.id}>
                <div className="intel-learn-head">
                  <strong>{strategy.label}</strong>
                  {insufficient ? (
                    <Badge
                      tone="warn"
                      title={`Fewer than ${MIN_SAMPLE} stored outcomes — no win rate or return is shown.`}
                    >
                      Insufficient sample
                    </Badge>
                  ) : strategy.winRate === null ? (
                    <Badge tone="neutral">No win rate yet</Badge>
                  ) : (
                    <Badge tone="info">{sample} samples</Badge>
                  )}
                </div>

                <div className="intel-learn-stats">
                  <div
                    className={`intel-learn-stat ${
                      insufficient ? "intel-learn-stat-muted" : ""
                    }`}
                  >
                    <span>Sample</span>
                    <strong>{sample}</strong>
                    <small>stored outcomes</small>
                  </div>
                  <div
                    className={`intel-learn-stat ${
                      winRate === null ? "intel-learn-stat-muted" : ""
                    }`}
                  >
                    <span>Win rate</span>
                    {winRate !== null ? (
                      <>
                        <strong>{winRate.toFixed(2)}%</strong>
                        <span className="intel-win-meter">
                          <Meter
                            value={winRate}
                            tone="accent"
                            label={`${strategy.label} win rate`}
                          />
                        </span>
                      </>
                    ) : (
                      <>
                        <strong>—</strong>
                        <small>
                          {insufficient ? "insufficient sample" : "not reported"}
                        </small>
                      </>
                    )}
                  </div>
                  <div
                    className={`intel-learn-stat ${
                      avgReturn === null ? "intel-learn-stat-muted" : ""
                    }`}
                  >
                    <span>Avg return</span>
                    {avgReturn !== null ? (
                      <>
                        <strong
                          className={
                            avgReturn > 0
                              ? "tone-up"
                              : avgReturn < 0
                                ? "tone-down"
                                : undefined
                          }
                        >
                          {fmtPercent(avgReturn)}
                        </strong>
                        <small>per stored outcome</small>
                      </>
                    ) : (
                      <>
                        <strong>—</strong>
                        <small>
                          {insufficient ? "insufficient sample" : "not reported"}
                        </small>
                      </>
                    )}
                  </div>
                </div>

                {insufficient && (
                  <div className="intel-insufficient">
                    <span className="intel-insufficient-mark" aria-hidden="true">
                      !
                    </span>
                    <p>
                      <strong>Insufficient sample</strong> — only {sample}{" "}
                      stored outcome{sample === 1 ? "" : "s"}. Win rate and
                      average return stay hidden until at least {MIN_SAMPLE}{" "}
                      outcomes exist.
                    </p>
                  </div>
                )}

                {strategy.note && (
                  <p className="intel-learn-note">{strategy.note}</p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
