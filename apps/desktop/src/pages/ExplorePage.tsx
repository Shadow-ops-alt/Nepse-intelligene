import { useMemo, useState } from "react";
import { Badge, Card, Notice } from "../components/ui";
import {
  FEATURES,
  featureGroups,
  isHiddenOnMobile,
  searchFeatures,
} from "../searchIndex";

const EXAMPLES = ["SMC", "FVG", "RSI divergence", "W pattern", "VWAP", "alerts", "backup", "MCT"];

const MOBILE_SHELL =
  typeof window !== "undefined" &&
  Boolean((window as { __nepseMobileShell?: boolean }).__nepseMobileShell);

export function ExplorePage() {
  const [query, setQuery] = useState("");
  const entries = useMemo(() => {
    const found = query.trim() === "" ? FEATURES : searchFeatures(query, 80);
    // Do not offer links the phone shell hides and redirects to Market.
    return MOBILE_SHELL
      ? found.filter((feature) => !isHiddenOnMobile(feature.path))
      : found;
  }, [query]);
  const groups = useMemo(() => featureGroups(entries), [entries]);

  return (
    <div className="stack">
      <Card
        title="Explore every feature"
        subtitle="The app has grown; use this index when you know the name of an indicator, pattern, system or setting but not where it lives."
      >
        <div className="feature-search">
          <input
            type="search"
            value={query}
            placeholder="Search SMC, order block, FVG, RSI divergence, W pattern, VWAP, alerts, backup…"
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search features"
            autoFocus
          />
          <Badge tone="info">{entries.length} matches</Badge>
        </div>
        <div className="row">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              className="toggle-chip"
              onClick={() => setQuery(example)}
            >
              {example}
            </button>
          ))}
        </div>
        <Notice tone="info">
          Search understands common synonyms: <strong>smc</strong> finds order
          blocks/FVG/liquidity, <strong>w</strong> finds double bottom,{" "}
          <strong>m</strong> finds double top, <strong>h&amp;s</strong> finds head
          and shoulders, and <strong>mct</strong> finds the Market Cycle Tracker.
          Every result links to the page or setting that owns it.
        </Notice>
      </Card>

      {groups.length === 0 ? (
        <Card>
          <p className="muted">
            Nothing matches “{query}”. Try an indicator (RSI, MACD, VWAP), a
            pattern (double top, head and shoulders), a system (SMC, ICT,
            Wyckoff, VSA) or a task (alerts, backup, adjusted prices).
          </p>
        </Card>
      ) : (
        groups.map((group) => (
          <Card key={group.group} title={group.group}>
            <div className="grid three">
              {group.entries.map((feature) => (
                <a
                  key={feature.id}
                  className="card feature-card"
                  href={`#${feature.path}`}
                >
                  <strong>{feature.title}</strong>
                  <span className="muted small">{feature.description}</span>
                  <span className="subtle tiny">
                    {feature.path.replace("/", "")} ·{" "}
                    {feature.keywords.slice(0, 3).join(" · ")}
                  </span>
                </a>
              ))}
            </div>
          </Card>
        ))
      )}
    </div>
  );
}
