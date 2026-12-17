import { Badge } from "../../components/ui";
import { fmtCount } from "./format";
import { StatusPill, SymbolCloud } from "./parts";
import type {
  CoverageStatus,
  FundamentalFinderList,
  FundamentalRanking,
} from "./types";

type SystemEntry = FundamentalFinderList | FundamentalRanking;

function emptySymbolsMessage(status: CoverageStatus, count: number): string {
  if (status === "unavailable") {
    return "No symbols — this list is unavailable on the stored inputs.";
  }
  if (count > 0) {
    return `The API reported ${fmtCount(count)} matching symbols but did not include their symbols in this response.`;
  }
  if (status === "partial") {
    return "No symbols matched from the partially available stored inputs.";
  }
  return "No symbols matched this rule in the current stored snapshot.";
}

export function FundamentalListsTab({
  kind,
  systems,
  onSelectSymbol,
  onOpenSymbol,
}: {
  kind: "finder" | "ranking";
  systems: SystemEntry[];
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const isFinder = kind === "finder";
  const entries = systems ?? [];
  const expectedLabel = isFinder
    ? "15 client finder lists"
    : "10 client ranking systems";

  return (
    <div className="fund-tab">
      <div className="fund-intro">
        <p>
          {isFinder
            ? "The 15 client fundamental finder screens, in client order. Each list carries its own status and reason; a list needing inputs the free feed does not store is shown unavailable rather than filled with names."
            : "The 10 client fundamental ranking systems, in client order. Rankings are rule-based ordering over stored scores and inputs — descriptive, not forecasts or recommendations."}
        </p>
        <div className="fund-section-head">
          <Badge tone="neutral">{entries.length} returned</Badge>
          <Badge tone="neutral">{expectedLabel}</Badge>
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="fund-inline-empty">
          No {isFinder ? "finder lists" : "ranking systems"} were returned by
          the API.
        </p>
      ) : (
        <div className="fund-system-grid">
          {entries.map((system, index) => (
            <SystemCard
              key={`${system.id}-${index}`}
              system={system}
              kind={kind}
              index={index}
              onSelectSymbol={onSelectSymbol}
              onOpenSymbol={onOpenSymbol}
            />
          ))}
        </div>
      )}

      <p className="fund-card-note">
        Symbols are clickable: the ticker opens that company’s detail inside
        this panel and the small chart button opens the main chart. Long lists
        collapse after 12 symbols with a show-all toggle. List membership is a
        rule output over available stored inputs — missing inputs are never
        assumed to pass or fail a screen.
      </p>
    </div>
  );
}

function SystemCard({
  system,
  kind,
  index,
  onSelectSymbol,
  onOpenSymbol,
}: {
  system: SystemEntry;
  kind: "finder" | "ranking";
  index: number;
  onSelectSymbol: (symbol: string) => void;
  onOpenSymbol: (symbol: string) => void;
}) {
  const symbols = system.symbols ?? [];
  const count =
    typeof system.count === "number" && Number.isFinite(system.count)
      ? system.count
      : symbols.length;
  const status: CoverageStatus =
    system.status === "computed" ||
    system.status === "partial" ||
    system.status === "unavailable"
      ? system.status
      : "unavailable";
  const reason = system.reason?.trim() ?? "";
  const reasonLabel =
    status === "unavailable"
      ? "Unavailable reason"
      : status === "partial"
        ? "Partial reason"
        : "Note";
  const indexLabel =
    kind === "ranking"
      ? `#${index + 1}`
      : String(index + 1).padStart(2, "0");

  return (
    <article className="fund-system-card" data-status={status}>
      <header className="fund-system-head">
        <span className="fund-system-index" aria-hidden="true">
          {indexLabel}
        </span>
        <h3 className="fund-system-title">
          {system.title || system.id || "Untitled list"}
        </h3>
        <StatusPill status={status} title={reason || undefined} />
      </header>

      <p className="fund-system-desc">
        {system.description ||
          "No description was returned for this list by the API."}
      </p>

      {reason !== "" ? (
        <p className="fund-system-reason" data-status={status}>
          <strong>{reasonLabel}: </strong>
          {reason}
        </p>
      ) : status !== "computed" ? (
        <p className="fund-system-reason" data-status={status}>
          <strong>{reasonLabel}: </strong>
          No reason was supplied by the API.
        </p>
      ) : null}

      <div className="fund-system-meta">
        <span className="fund-system-count">
          <strong>{fmtCount(count)}</strong>{" "}
          {count === 1 ? "symbol" : "symbols"}
          {symbols.length !== count
            ? ` · ${symbols.length} listed in payload`
            : ""}
        </span>
        {symbols.length > 12 && (
          <span className="fund-system-collapse-hint">
            {symbols.length} symbols · shows first 12
          </span>
        )}
      </div>

      {symbols.length > 0 ? (
        <SymbolCloud
          symbols={symbols}
          limit={12}
          onSelectSymbol={onSelectSymbol}
          onOpenSymbol={onOpenSymbol}
        />
      ) : (
        <p className="fund-system-empty">
          {emptySymbolsMessage(status, count)}
        </p>
      )}
    </article>
  );
}
