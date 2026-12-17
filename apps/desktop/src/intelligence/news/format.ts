import { useEffect, useState } from "react";
import type { BadgeTone } from "../../components/ui";
import {
  NEWS_CATEGORY_LABELS,
  NEWS_CATEGORY_ORDER,
  type NewsCategoryId,
  type NewsCategoryInfo,
  type NewsCoverage,
  type NewsIntelligenceItem,
  type NewsIntelligenceResponse,
} from "./types";

export function isNotFoundError(error: string | null): boolean {
  if (!error) return false;
  return /^\s*(404|501)\b/.test(error);
}

export const NEWS_NOT_FOUND_COPY =
  "This build does not serve GET /api/intelligence/news yet (404), or the news snapshot has not been computed from stored data. Nothing is shown in its place — no sample headlines, dates or categories.";

export function coverageLabel(coverage: NewsCoverage): string {
  switch (coverage) {
    case "structured":
      return "Structured records";
    case "keyword":
      return "Keyword mentions";
    case "partial":
      return "Partial coverage";
    case "unavailable":
      return "Unavailable";
  }
}

export function coverageTone(coverage: NewsCoverage): BadgeTone {
  switch (coverage) {
    case "structured":
      return "info";
    case "keyword":
      return "warn";
    case "partial":
      return "warn";
    case "unavailable":
      return "neutral";
  }
}

/**
 * The API returns all 12 categories. If a build returns a partial list, the
 * missing client categories are still shown — explicitly unavailable with a
 * reason, never with invented counts or dates.
 */
export function normalizeCategories(
  response: NewsIntelligenceResponse | null,
): NewsCategoryInfo[] {
  const byId = new Map<NewsCategoryId, NewsCategoryInfo>();
  const raw = Array.isArray(response?.categories) ? response.categories : [];
  for (const category of raw) {
    if (category && typeof category.id === "string") {
      byId.set(category.id, category);
    }
  }
  return NEWS_CATEGORY_ORDER.map((id) => {
    const hit = byId.get(id);
    if (hit) {
      const sources = Array.isArray(hit.sources)
        ? hit.sources.filter((source) => typeof source === "string" && source.trim() !== "")
        : [];
      const coverage: NewsCoverage =
        hit.coverage === "structured" ||
        hit.coverage === "keyword" ||
        hit.coverage === "partial" ||
        hit.coverage === "unavailable"
          ? hit.coverage
          : "unavailable";
      return {
        ...hit,
        label: hit.label || NEWS_CATEGORY_LABELS[id],
        available: Boolean(hit.available) && coverage !== "unavailable",
        coverage,
        count:
          typeof hit.count === "number" && Number.isFinite(hit.count)
            ? hit.count
            : 0,
        basis:
          typeof hit.basis === "string" && hit.basis.trim()
            ? hit.basis
            : "No basis note supplied by the API.",
        sources,
        dateRange: hit.dateRange ?? null,
        unavailableReason: hit.unavailableReason ?? null,
      };
    }
    return {
      id,
      label: NEWS_CATEGORY_LABELS[id],
      available: false,
      coverage: "unavailable" as const,
      count: 0,
      basis:
        "This category was not returned by /api/intelligence/news for this snapshot.",
      sources: [],
      dateRange: null,
      unavailableReason:
        "Not returned by the news API — coverage is unknown, so nothing is shown for it.",
    };
  });
}

/** Mandatory honesty lines for categories whose naming could be mistaken for
 * official records or a stored calendar. */
export function categoryCaveat(id: NewsCategoryId): string | null {
  switch (id) {
    case "nrb-notices":
    case "sebon-notices":
      return "Headline/announcement keyword matches only — not official NRB/SEBON notices or data.";
    case "economic-calendar":
      return "No economic calendar is stored in the free feed.";
    case "bonus-share":
      return "No canonical bonus-share rows are stored; keyword/ratio evidence only.";
    default:
      return null;
  }
}

function caveatCoveredBy(raw: string, id: NewsCategoryId): boolean {
  const lower = raw.toLowerCase();
  if (id === "nrb-notices" || id === "sebon-notices") {
    return lower.includes("official");
  }
  if (id === "economic-calendar") {
    return lower.includes("calendar");
  }
  if (id === "bonus-share") {
    return lower.includes("bonus");
  }
  return true;
}

/** All caveats that must accompany an item, de-duplicated conservatively. */
export function itemCaveats(item: NewsIntelligenceItem): string[] {
  const list: string[] = [];
  const raw = (item.caveat ?? "").trim();
  if (raw) list.push(raw);
  const forced = categoryCaveat(item.category);
  if (forced && (!raw || !caveatCoveredBy(raw, item.category))) {
    list.push(forced);
  }
  if (list.length === 0 && item.basis === "keyword") {
    list.push(
      "Keyword mention in stored headlines/announcements only — not a verified or official record.",
    );
  }
  return list;
}

/** Only explicit http(s) URLs are rendered as links. */
export function safeExternalUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function formatDateRange(
  range: { from: string | null; to: string | null } | null,
): string {
  if (!range) return "No stored dates";
  const from = range.from ?? "—";
  const to = range.to ?? "—";
  if (from === "—" && to === "—") return "No stored dates";
  return `${from} → ${to}`;
}

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
