import { useMemo, useState } from "react";
import {
  PATTERN_LIBRARY,
  type PatternLibraryEntry,
} from "@stock/analytics";
import { Badge, Card, EmptyState } from "../components/ui";
import { biasTone, categoryLabel } from "./format";
import type {
  CatalogueCategoryFilter,
  CatalogueStatusFilter,
  PatternAnalysis,
} from "./types";

function scanKey(entry: PatternLibraryEntry): string {
  return entry.type ?? entry.id;
}

export function CatalogueSection({ analysis }: { analysis: PatternAnalysis }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<CatalogueCategoryFilter>("all");
  const [status, setStatus] = useState<CatalogueStatusFilter>("all");

  const scanCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of analysis.patterns) {
      counts.set(row.hit.type, (counts.get(row.hit.type) ?? 0) + 1);
    }
    for (const row of analysis.gaps) {
      counts.set(row.gap.type, (counts.get(row.gap.type) ?? 0) + 1);
    }
    return counts;
  }, [analysis]);

  const detectedCount = useMemo(
    () => PATTERN_LIBRARY.filter((entry) => entry.detected).length,
    [],
  );
  const notDetectedCount = PATTERN_LIBRARY.length - detectedCount;

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return PATTERN_LIBRARY.filter((entry) => {
      if (category !== "all" && entry.category !== category) return false;
      if (status === "detected" && !entry.detected) return false;
      if (status === "not-detected" && entry.detected) return false;
      if (!needle) return true;
      const haystack = [
        entry.id,
        entry.name,
        entry.category,
        entry.bias,
        entry.description,
        entry.howDetected,
        entry.detected ? "detected" : "not detected yet",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [query, category, status]);

  const filtersActive = query.trim() !== "" || category !== "all" || status !== "all";

  return (
    <Card
      title="Pattern catalogue"
      subtitle={`Client reference list — ${PATTERN_LIBRARY.length} patterns: ${detectedCount} detected by the engine, ${notDetectedCount} not detected yet.`}
      action={
        filtersActive ? (
          <button
            type="button"
            className="button button-ghost"
            onClick={() => {
              setQuery("");
              setCategory("all");
              setStatus("all");
            }}
          >
            Clear filters
          </button>
        ) : undefined
      }
    >
      <div className="pl-filter-grid">
        <label>
          <span>Search</span>
          <input
            type="search"
            value={query}
            placeholder="Name, category, description or how detected"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label>
          <span>Category</span>
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.target.value as CatalogueCategoryFilter)
            }
          >
            <option value="all">All categories</option>
            <option value="reversal">Reversal</option>
            <option value="bilateral">Bilateral</option>
            <option value="continuation">Continuation</option>
            <option value="gap">Gap</option>
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as CatalogueStatusFilter)
            }
          >
            <option value="all">Detected and not detected</option>
            <option value="detected">Detected by engine</option>
            <option value="not-detected">Not detected yet</option>
          </select>
        </label>
      </div>

      <div className="pl-catalogue-summary muted small" aria-live="polite">
        Showing {filtered.length} of {PATTERN_LIBRARY.length} patterns
        {analysis.loaded
          ? ` · ${analysis.patterns.length} pattern hits and ${analysis.gaps.length} gaps on the selected symbol`
          : ""}
      </div>

      {filtered.length === 0 ? (
        <EmptyState title="No catalogue patterns match these filters">
          Clear the search or widen the category / status filter.
        </EmptyState>
      ) : (
        <div className="pl-grid">
          {filtered.map((entry) => {
            const seen = scanCounts.get(scanKey(entry)) ?? 0;
            const present = entry.detected && seen > 0;
            return (
              <article
                key={entry.id}
                className={`pl-card${entry.detected ? "" : " pl-card-muted"}${
                  present ? " pl-card-present" : ""
                }`}
              >
                <div className="pl-card-head">
                  <div>
                    <div className="pl-card-title">{entry.name}</div>
                    <div className="pl-meta">
                      <code className="pl-code">{entry.id}</code> ·{" "}
                      {categoryLabel(entry.category)} · {entry.bias}
                    </div>
                  </div>
                  <div className="pl-badges">
                    <Badge tone={biasTone(entry.bias)}>{entry.bias}</Badge>
                    <Badge tone={entry.detected ? "good" : "warn"}>
                      {entry.detected ? "Detected" : "Not detected yet"}
                    </Badge>
                    {present ? (
                      <Badge tone="info">
                        {seen} in scan
                      </Badge>
                    ) : null}
                  </div>
                </div>
                <p className="pl-desc">{entry.description}</p>
                <p className="pl-how">
                  <strong>How detected:</strong> {entry.howDetected}
                </p>
              </article>
            );
          })}
        </div>
      )}
    </Card>
  );
}
