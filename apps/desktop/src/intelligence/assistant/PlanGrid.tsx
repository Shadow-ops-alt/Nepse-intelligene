import type { AnswerPlanLevels } from "./answers";

function LevelValue({ value }: { value: string }) {
  if (!value || value === "Unknown") {
    return (
      <span
        className="asst-unknown"
        title="Not stored or not derivable from the stored data — left Unknown on purpose."
      >
        Unknown
      </span>
    );
  }
  return <>{value}</>;
}

/** Entry / stop / targets / R:R grid shared by answer rows and the report. */
export function PlanGrid({
  levels,
  compact = false,
}: {
  levels: AnswerPlanLevels;
  compact?: boolean;
}) {
  const targets =
    levels.targets.length > 0 ? levels.targets : ["Unknown"];
  return (
    <dl className={`asst-plan-grid ${compact ? "asst-plan-grid-compact" : ""}`}>
      <div>
        <dt>Entry zone</dt>
        <dd>
          <LevelValue value={levels.entry} />
        </dd>
      </div>
      <div>
        <dt>Stop loss</dt>
        <dd>
          <LevelValue value={levels.stop} />
        </dd>
      </div>
      <div>
        <dt>Targets</dt>
        <dd>
          {targets.map((target, index) => (
            <span key={`${target}-${index}`} className="asst-target-item">
              {index > 0 && <span className="asst-target-sep"> / </span>}
              <LevelValue value={target} />
            </span>
          ))}
        </dd>
      </div>
      <div>
        <dt>Risk / reward</dt>
        <dd>
          <LevelValue value={levels.riskReward} />
        </dd>
      </div>
      <div>
        <dt>Strategy</dt>
        <dd>
          <LevelValue value={levels.strategy ?? "Unknown"} />
        </dd>
      </div>
      <div>
        <dt>Signal status</dt>
        <dd>
          <LevelValue value={levels.stateLabel ?? "Unknown"} />
        </dd>
      </div>
    </dl>
  );
}
