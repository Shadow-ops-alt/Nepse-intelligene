import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import {
  NEWS_CATEGORY_IDS,
  type NewsCategoryId,
} from "@stock/analytics";
import {
  createMeta,
  type Company,
  type DataEnvelope,
  type ProviderDescriptor,
} from "@stock/core";
import { PersonalStore } from "@stock/store";
import { createApiServer } from "./app";
import type {
  NewsCategoryInfo,
  NewsIntelligenceResponse,
  NewsIntelligenceItem,
} from "./newsIntelligence";

const directories: string[] = [];
const BANNED = /predicts|guaranteed|sure shot/i;

const descriptor: ProviderDescriptor = {
  id: "free-source",
  name: "Personal free-source provider",
  sourceType: "unofficial",
  environment: "production",
  termsStatus: "unverified",
  productionReady: false,
  reliability: "low",
  priority: 900,
  capabilities: ["companyList", "corporateActions", "news", "ipos"],
  configRequired: [],
};

function envelope<T>(data: T): DataEnvelope<T> {
  return { data, meta: createMeta({ descriptor }) };
}

function makeCompany(
  id: string,
  symbol: string,
  name: string,
  sector: string,
): Company {
  return {
    id,
    symbol,
    name,
    sector,
    instrumentType: "Equity",
    status: "active",
    marketCap: 1_000_000,
    sharesOutstanding: 1000,
    paidUpValue: 100,
  };
}

const EVENTS_HEADER =
  "symbol,type,date,fiscalYear,title,detail,url,source,classification,notes,fetchedAt";

const FIXTURE_EVENTS = [
  EVENTS_HEADER,
  'NABIL,dividend,2026-10-01,082/83,"Cash dividend 10%, bonus 5%",,https://example.com/events/1,sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z',
  'NABIL,agm,,082/83,"25th AGM","Book closure: 2026-11-20 · Venue: Kathmandu",https://example.com/events/2,sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z',
  'NABIL,rightShare,2026-09-01,082/83,"Right share 1:1",,https://example.com/events/3,sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z',
  'AHL,announcement,0001-11-30,,"SEBON directive on margin lending",,https://example.com/events/4,sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z',
  'NABIL,companyNews,2026-08-01,,"Board meeting notice",,https://example.com/events/5,sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z',
  "NABIL,dividend,,,Proposed dividend,,,sharesansar,UNVERIFIED,,",
].join("\r\n");

function cleanDirectories(): void {
  while (directories.length > 0) {
    try {
      rmSync(directories.pop()!, {
        recursive: true,
        force: true,
        maxRetries: 10,
        retryDelay: 200,
      });
    } catch {
      // Windows can keep SQLite files briefly open; do not mask test results.
    }
  }
}

afterEach(cleanDirectories, 30_000);

async function createFixture() {
  const directory = mkdtempSync(join(tmpdir(), "stock-api-news-"));
  directories.push(directory);
  const dbPath = join(directory, "personal.db");
  const dataDir = join(directory, "data");
  mkdirSync(dataDir, { recursive: true });
  const store = new PersonalStore(dbPath);

  store.upsertCompanies(
    envelope([
      makeCompany("1", "NABIL", "Nabil Bank Limited", "Commercial Bank"),
      makeCompany("2", "AHL", "Asian Hydropower Limited", "Hydropower"),
      makeCompany("3", "NGF", "Nabil Growth Fund", "Mutual Fund"),
    ]),
  );

  store.upsertSnapshot(
    "news",
    "latest",
    envelope([
      {
        id: "n1",
        title: "Nabil Bank Limited reports quarterly profit growth",
        url: "https://example.com/news/1",
        publishedAt: "2026-06-08T10:00:00.000Z",
        source: "merolagani",
        symbols: ["NABIL"],
        summary: "Quarterly profit grew on higher net interest income.",
      },
      {
        id: "n2",
        title: "Nabil Bank Limited announces cash dividend",
        url: "https://example.com/news/2",
        publishedAt: "2026-06-07T00:00:00.000Z",
        source: "merolagani",
        symbols: [],
        summary: "Cash dividend 10% proposed.",
      },
      {
        id: "n3",
        title: "NEPSE turnover rises; SEBON warns brokers",
        url: "https://example.com/news/3",
        publishedAt: "0001-11-30T00:00:00.000Z",
        source: "merolagani",
        symbols: [],
        summary: "Regulator statement reported.",
      },
      {
        id: "n4",
        title: "NRB monetary policy keeps bank rate unchanged",
        url: "https://example.com/news/4",
        publishedAt: "2026-05-01T00:00:00.000Z",
        source: "merolagani",
        symbols: [],
      },
      {
        id: "n5",
        title: "Himalayan Finance and Sunrise Bank announce merger",
        url: "https://example.com/news/5",
        publishedAt: "2026-04-20T00:00:00.000Z",
        source: "merolagani",
        symbols: [],
      },
      {
        id: "n6",
        title: "Nabil Bank Limited bonus share proposal",
        url: "https://example.com/news/6",
        publishedAt: "2026-06-06T00:00:00.000Z",
        source: "merolagani",
        symbols: ["NABIL"],
      },
      {
        id: "n7",
        title: "NEPSE index closes higher on broad gains",
        url: "https://example.com/news/7",
        publishedAt: "2026-06-09T00:00:00.000Z",
        source: "merolagani",
        symbols: [],
      },
      {
        id: "n8",
        title: "Asian Hydropower Limited announces right share",
        url: "https://example.com/news/8",
        publishedAt: "2026-06-05T00:00:00.000Z",
        source: "merolagani",
        symbols: ["AHL"],
      },
    ]),
  );

  store.upsertSnapshot(
    "ipos",
    "all",
    envelope([
      {
        id: "ipo-1",
        companyName: "Example Hydropower Limited",
        symbol: "EXHPL",
        type: "ipo",
        openDate: "2026-11-10",
        closeDate: "2026-11-14",
        price: 100,
        units: 1_000_000,
        status: "upcoming",
        sourceUrl: "https://example.com/ipo/1",
      },
      {
        id: "ipo-2",
        companyName: "Bad Date Power",
        symbol: "BDP",
        type: "fpo",
        openDate: "0001-11-30",
        closeDate: "0001-11-30",
        status: "closed",
      },
      {
        id: "ipo-3",
        companyName: "Mutual Fund Scheme",
        type: "mutualFund",
        openDate: "2026-10-01",
        status: "open",
      },
      {
        id: "ipo-4",
        companyName: "Right Issue Co",
        symbol: "RIC",
        type: "right",
        openDate: "2026-07-01",
        status: "open",
      },
    ]),
  );

  store.upsertSnapshot(
    "corporateActions",
    "NABIL",
    envelope([
      {
        symbol: "NABIL",
        type: "cashDividend",
        ratio: "10%",
        value: 10,
        notes: "FY 082-083; percentage of paid-up value (unofficial)",
      },
      {
        symbol: "NABIL",
        type: "right",
        ratio: "1:1",
        value: 100,
      },
      {
        symbol: "NABIL",
        type: "bonus",
        ratio: "5%",
        value: 5,
      },
    ]),
  );

  store.upsertSnapshot(
    "fundamentals",
    "AHL",
    envelope({
      symbol: "AHL",
      period: "FY083-084",
      asOf: "2026-06-01T00:00:00.000Z",
      metrics: {
        bonusPercent: { value: 12, unit: "percent" },
        eps: { value: 20, unit: "currency" },
      },
    }),
  );

  writeFileSync(join(dataDir, "company-events.csv"), FIXTURE_EVENTS);
  store.close();

  const handle = createApiServer({
    dbPath,
    dataDir,
    env: {
      NODE_ENV: "production",
      DATA_EDITION: "free",
      PERSONAL_DATA_DIR: dataDir,
    },
  });
  await new Promise<void>((resolve) =>
    handle.server.listen(0, "127.0.0.1", resolve),
  );
  const { port } = handle.server.address() as AddressInfo;
  return { handle, base: `http://127.0.0.1:${port}`, dataDir };
}

async function closeFixture(handle: Awaited<ReturnType<typeof createFixture>>["handle"]) {
  handle.server.closeAllConnections?.();
  await new Promise<void>((resolve) => handle.server.close(() => resolve()));
}

function findCategory(
  categories: readonly NewsCategoryInfo[],
  id: NewsCategoryId,
): NewsCategoryInfo {
  const category = categories.find((entry) => entry.id === id);
  expect(category).toBeDefined();
  return category!;
}

function findItems(
  items: readonly NewsIntelligenceItem[],
  predicate: (item: NewsIntelligenceItem) => boolean,
): NewsIntelligenceItem[] {
  return items.filter(predicate);
}

function itemText(item: NewsIntelligenceItem): string {
  return [item.title, item.detail ?? "", item.source, item.symbols.join(" ")]
    .join(" ")
    .toLowerCase();
}

describe("news intelligence API", () => {
  it("serves all 12 categories with honest coverage, caveats and date handling", async () => {
    const fixture = await createFixture();
    try {
      const response = await fetch(
        `${fixture.base}/api/intelligence/news?limit=200`,
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as NewsIntelligenceResponse;

      expect(body.providerId).toBe("free-source");
      expect(body.generatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
      expect(Object.keys(body.basis).sort()).toEqual([
        "corporateActions",
        "events",
        "ipos",
        "news",
        "note",
      ]);
      expect(body.basis.note).toMatch(/ignore the category filter/i);
      expect(body.basis.note).toMatch(/limit\/offset/i);

      expect(body.categories.map((category) => category.id)).toEqual([
        ...NEWS_CATEGORY_IDS,
      ]);
      expect(body.categories).toHaveLength(12);
      const expectedCoverage: Record<NewsCategoryId, string> = {
        "nepse-latest": "keyword",
        "company-announcements": "structured",
        "dividend-news": "structured",
        "agm-book-closure": "structured",
        "right-share": "structured",
        "bonus-share": "keyword",
        "ipo-fpo": "structured",
        "merger-acquisition": "keyword",
        "nrb-notices": "keyword",
        "sebon-notices": "keyword",
        "sector-news": "partial",
        "economic-calendar": "unavailable",
      };
      for (const category of body.categories) {
        expect(category.coverage).toBe(expectedCoverage[category.id]);
        expect(category.label.length).toBeGreaterThan(0);
        expect(category.basis.length).toBeGreaterThan(0);
        expect(Array.isArray(category.sources)).toBe(true);
        expect(category.count).toBeGreaterThanOrEqual(0);
        expect(
          category.dateRange === null ||
            /^\d{4}-\d{2}-\d{2}$/.test(category.dateRange.from ?? "") ||
            /^\d{4}-\d{2}-\d{2}$/.test(category.dateRange.to ?? ""),
        ).toBe(true);
      }
      const calendar = findCategory(body.categories, "economic-calendar");
      expect(calendar.available).toBe(false);
      expect(calendar.count).toBe(0);
      expect(calendar.dateRange).toBeNull();
      expect(calendar.sources).toEqual([]);
      expect(calendar.unavailableReason).toBe(
        "No economic calendar is stored in the free feed",
      );
      for (const category of body.categories) {
        if (category.id !== "economic-calendar") expect(category.available).toBe(true);
        if (category.id !== "economic-calendar") expect(category.unavailableReason).toBeNull();
      }
      expect(body.categories.find((category) => category.id === "nepse-latest")?.basis)
        .toMatch(/no stored symbol tags/i);

      // All items are single-category, so the pre-category-filter counts sum
      // to the unfiltered total.
      expect(
        body.categories.reduce((sum, category) => sum + category.count, 0),
      ).toBe(body.total);
      expect(body.items).toHaveLength(Math.min(body.total, 200));
      expect(body.limit).toBe(200);
      expect(body.offset).toBe(0);

      // Sorting: valid dates descending, undated last, then id ascending.
      for (let index = 1; index < body.items.length; index += 1) {
        const a = body.items[index - 1]!;
        const b = body.items[index]!;
        if (a.date !== b.date) {
          if (a.date === null) {
            expect(b.date).toBeNull();
          } else if (b.date !== null) {
            expect(a.date > b.date).toBe(true);
          }
        } else {
          expect(a.id.localeCompare(b.id)).toBeLessThanOrEqual(0);
        }
      }
      for (const item of body.items) {
        expect(item.date === null || /^\d{4}-\d{2}-\d{2}$/.test(item.date)).toBe(true);
        expect(item.date).not.toBe("0001-11-30");
        expect(item.dateBasis.length).toBeGreaterThan(0);
        expect(["structured", "keyword"]).toContain(item.basis);
        expect(item.title.length).toBeGreaterThan(0);
        expect(item.source.length).toBeGreaterThan(0);
        expect(body.categories.map((category) => category.id)).toContain(item.category);
      }
      expect(JSON.stringify(body)).not.toMatch(BANNED);

      // Invalid stored dates become null with a reason.
      const invalidHeadline = findItems(
        body.items,
        (item) => item.title === "NEPSE turnover rises; SEBON warns brokers",
      );
      expect(invalidHeadline.length).toBeGreaterThanOrEqual(2);
      for (const item of invalidHeadline) {
        expect(item.date).toBeNull();
        expect(item.dateBasis).toBe("invalid stored date ignored");
      }
      const invalidEvent = findItems(
        body.items,
        (item) => item.title === "SEBON directive on margin lending",
      );
      expect(invalidEvent.length).toBeGreaterThanOrEqual(2);
      for (const item of invalidEvent) {
        expect(item.date).toBeNull();
        expect(item.dateBasis).toBe("invalid stored date ignored");
      }

      // AGM book-closure date parsed from stored detail text is derived.
      const agm = findItems(
        body.items,
        (item) => item.category === "agm-book-closure" && item.title === "25th AGM",
      );
      expect(agm).toHaveLength(1);
      expect(agm[0]!.basis).toBe("structured");
      expect(agm[0]!.date).toBe("2026-11-20");
      expect(agm[0]!.dateBasis).toMatch(/derived/i);
      expect(agm[0]!.sector).toBe("Commercial Bank");

      // Structured dividend events and cashDividend corporate actions.
      const dividendEvent = findItems(
        body.items,
        (item) =>
          item.category === "dividend-news" &&
          item.title === "Cash dividend 10%, bonus 5%",
      );
      expect(dividendEvent).toHaveLength(1);
      expect(dividendEvent[0]!.basis).toBe("structured");
      expect(dividendEvent[0]!.date).toBe("2026-10-01");
      expect(dividendEvent[0]!.source).toBe("sharesansar");

      const dividendAction = findItems(
        body.items,
        (item) =>
          item.category === "dividend-news" &&
          item.source === "corporate-actions",
      );
      expect(dividendAction.length).toBeGreaterThanOrEqual(1);
      for (const item of dividendAction) {
        expect(item.basis).toBe("structured");
        expect(item.date).toBeNull();
        expect(item.dateBasis).toMatch(/no date stored/i);
        expect(item.symbols).toEqual(["NABIL"]);
        expect(item.sector).toBe("Commercial Bank");
      }

      const rightAction = findItems(
        body.items,
        (item) =>
          item.category === "right-share" && item.source === "corporate-actions",
      );
      expect(rightAction.length).toBeGreaterThanOrEqual(1);
      expect(rightAction[0]!.basis).toBe("structured");
      expect(rightAction[0]!.date).toBeNull();

      // Structured IPO/FPO rows use stored dates only and valid calendar days.
      const ipo = findItems(
        body.items,
        (item) =>
          item.category === "ipo-fpo" &&
          item.title.includes("Example Hydropower Limited"),
      );
      expect(ipo).toHaveLength(1);
      expect(ipo[0]!.basis).toBe("structured");
      expect(ipo[0]!.source).toBe("ipos");
      expect(ipo[0]!.date).toBe("2026-11-10");
      expect(ipo[0]!.dateBasis).toBe("stored IPO opening date");
      expect(ipo[0]!.symbols).toEqual(["EXHPL"]);
      const badIpo = findItems(
        body.items,
        (item) => item.category === "ipo-fpo" && item.title.includes("Bad Date Power"),
      );
      expect(badIpo).toHaveLength(1);
      expect(badIpo[0]!.date).toBeNull();
      expect(badIpo[0]!.dateBasis).toBe("invalid stored date ignored");
      expect(body.items.some((item) => item.title.includes("Mutual Fund Scheme"))).toBe(false);
      const rightIpo = findItems(
        body.items,
        (item) => item.category === "right-share" && item.source === "ipos",
      );
      expect(rightIpo).toHaveLength(1);
      expect(rightIpo[0]!.basis).toBe("structured");

      // Keyword-only regulatory / M&A categories carry the explicit caveat.
      for (const id of [
        "merger-acquisition",
        "nrb-notices",
        "sebon-notices",
      ] as const) {
        const items = body.items.filter((item) => item.category === id);
        expect(items.length).toBeGreaterThan(0);
        for (const item of items) {
          expect(item.basis).toBe("keyword");
          expect(item.caveat).toMatch(
            /headline\/announcement keyword matches only — not official notices\/data/,
          );
        }
      }
      expect(
        body.items.some(
          (item) =>
            item.category === "merger-acquisition" &&
            item.title.includes("announce merger"),
        ),
      ).toBe(true);
      expect(
        body.items.some(
          (item) =>
            item.category === "nrb-notices" &&
            item.title.includes("NRB monetary policy"),
        ),
      ).toBe(true);
      expect(
        body.items.some(
          (item) =>
            item.category === "sebon-notices" &&
            item.title.includes("SEBON warns brokers"),
        ),
      ).toBe(true);
      expect(
        body.items.some(
          (item) =>
            item.category === "sebon-notices" &&
            item.title === "SEBON directive on margin lending",
        ),
      ).toBe(true);

      // Bonus-share is always keyword basis with the caveat (no canonical rows).
      const bonusItems = body.items.filter((item) => item.category === "bonus-share");
      expect(bonusItems.length).toBeGreaterThanOrEqual(3);
      for (const item of bonusItems) {
        expect(item.basis).toBe("keyword");
        expect(item.caveat).toMatch(/no canonical bonus/i);
      }
      expect(
        bonusItems.some(
          (item) =>
            item.source === "stored fundamentals (bonusPercent)" &&
            item.title.includes("12%") &&
            item.symbols.includes("AHL"),
        ),
      ).toBe(true);
      expect(
        bonusItems.some(
          (item) =>
            item.source === "sharesansar" &&
            item.title === "Cash dividend 10%, bonus 5%" &&
            item.date === "2026-10-01",
        ),
      ).toBe(true);
      expect(
        bonusItems.some((item) => item.title.includes("bonus share proposal")),
      ).toBe(true);

      // Sector news is derived and labelled; sector is joined from companies.
      const sectorItems = body.items.filter((item) => item.category === "sector-news");
      expect(sectorItems.length).toBeGreaterThan(0);
      for (const item of sectorItems) {
        expect(item.basis).toBe("keyword");
        expect(item.sector).not.toBeNull();
        expect(item.caveat).toMatch(/derived/i);
      }
      expect(
        sectorItems.some(
          (item) =>
            item.sector === "Commercial Bank" &&
            item.title === "Board meeting notice" &&
            item.source === "sharesansar",
        ),
      ).toBe(true);

      // nepse-latest: general stored headlines; stored tags only, never inferred.
      const nepseItems = body.items.filter((item) => item.category === "nepse-latest");
      expect(nepseItems.length).toBeGreaterThanOrEqual(7);
      for (const item of nepseItems) {
        expect(item.source).toBe("merolagani");
        expect(item.basis).toBe("keyword");
        expect(item.sector).toBeNull();
      }
      expect(
        nepseItems.find((item) => item.title.includes("reports quarterly profit"))?.symbols,
      ).toEqual(["NABIL"]);
      expect(
        nepseItems.find((item) => item.title.includes("announces cash dividend"))?.symbols,
      ).toEqual([]);
      expect(
        nepseItems.find((item) => item.title.includes("NEPSE index closes higher"))?.symbols,
      ).toEqual([]);

      // Specific keyword categories do resolve exact company-name matches.
      const dividendHeadline = body.items.find(
        (item) =>
          item.category === "dividend-news" &&
          item.title === "Nabil Bank Limited announces cash dividend",
      );
      expect(dividendHeadline?.basis).toBe("keyword");
      expect(dividendHeadline?.symbols).toEqual(["NABIL"]);
      const rightHeadline = body.items.find(
        (item) =>
          item.category === "right-share" &&
          item.title === "Asian Hydropower Limited announces right share",
      );
      expect(rightHeadline?.symbols).toEqual(["AHL"]);

      // Structured announcements from companyNews/announcement rows.
      const announcementItems = body.items.filter(
        (item) => item.category === "company-announcements",
      );
      expect(
        announcementItems.some(
          (item) =>
            item.title === "Board meeting notice" && item.basis === "structured",
        ),
      ).toBe(true);
      expect(
        announcementItems.some(
          (item) =>
            item.title === "SEBON directive on margin lending" &&
            item.basis === "structured",
        ),
      ).toBe(true);

      // Unavailable notices are explicit and honest.
      expect(
        body.unavailable.some(
          (item) => /official/i.test(item.feature) && /not official/i.test(item.reason),
        ),
      ).toBe(true);
      expect(
        body.unavailable.some((item) => /trained[- ]news[- ]sentiment/i.test(item.feature)),
      ).toBe(true);
      expect(body.unavailable.some((item) => /economic/i.test(item.feature))).toBe(true);
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("filters, searches and paginates deterministically with a full count", async () => {
    const fixture = await createFixture();
    try {
      const fullResponse = await fetch(
        `${fixture.base}/api/intelligence/news?limit=200`,
      );
      const full = (await fullResponse.json()) as NewsIntelligenceResponse;

      const dividend = (await (
        await fetch(
          `${fixture.base}/api/intelligence/news?category=dividend-news&limit=200`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(dividend.total).toBeGreaterThanOrEqual(3);
      expect(dividend.items.every((item) => item.category === "dividend-news")).toBe(true);
      expect(dividend.total).toBe(
        findCategory(dividend.categories, "dividend-news").count,
      );
      // Category counts ignore the category filter.
      expect(
        dividend.categories.reduce((sum, category) => sum + category.count, 0),
      ).toBe(full.total);

      const multi = (await (
        await fetch(
          `${fixture.base}/api/intelligence/news?category=dividend-news,right-share&limit=200`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(
        multi.items.every(
          (item) =>
            item.category === "dividend-news" || item.category === "right-share",
        ),
      ).toBe(true);
      expect(multi.total).toBe(
        findCategory(multi.categories, "dividend-news").count +
          findCategory(multi.categories, "right-share").count,
      );

      const bySymbol = (await (
        await fetch(`${fixture.base}/api/intelligence/news?symbol=nabil&limit=200`)
      ).json()) as NewsIntelligenceResponse;
      expect(bySymbol.total).toBeGreaterThan(0);
      expect(bySymbol.total).toBeLessThan(full.total);
      expect(
        bySymbol.items.every((item) => item.symbols.includes("NABIL")),
      ).toBe(true);

      const bySector = (await (
        await fetch(
          `${fixture.base}/api/intelligence/news?sector=commercial%20bank&limit=200`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(bySector.total).toBeGreaterThan(0);
      expect(
        bySector.items.every(
          (item) => (item.sector ?? "").toLowerCase() === "commercial bank",
        ),
      ).toBe(true);

      const byDate = (await (
        await fetch(
          `${fixture.base}/api/intelligence/news?from=2026-06-01&to=2026-06-08&limit=200`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(byDate.total).toBeGreaterThan(0);
      for (const item of byDate.items) {
        expect(item.date).not.toBeNull();
        expect(item.date! >= "2026-06-01").toBe(true);
        expect(item.date! <= "2026-06-08").toBe(true);
      }
      expect(
        byDate.items.some((item) => item.date === "2026-06-09"),
      ).toBe(false);

      const searched = (await (
        await fetch(`${fixture.base}/api/intelligence/news?q=SEBON&limit=200`)
      ).json()) as NewsIntelligenceResponse;
      expect(searched.total).toBeGreaterThan(0);
      expect(searched.items.every((item) => itemText(item).includes("sebon"))).toBe(true);

      // Pagination slices the same sorted result and exposes the full total.
      const page = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=2&offset=1`)
      ).json()) as NewsIntelligenceResponse;
      expect(page.limit).toBe(2);
      expect(page.offset).toBe(1);
      expect(page.total).toBe(full.total);
      expect(page.items).toEqual(full.items.slice(1, 3));

      const beyond = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=2&offset=100000`)
      ).json()) as NewsIntelligenceResponse;
      expect(beyond.total).toBe(full.total);
      expect(beyond.items).toEqual([]);

      const clamped = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=999`)
      ).json()) as NewsIntelligenceResponse;
      expect(clamped.limit).toBe(200);
      const defaults = (await (
        await fetch(`${fixture.base}/api/intelligence/news`)
      ).json()) as NewsIntelligenceResponse;
      expect(defaults.limit).toBe(50);
      expect(defaults.offset).toBe(0);
      expect(defaults.items.length).toBe(Math.min(defaults.total, 50));

      const calendarFilter = (await (
        await fetch(`${fixture.base}/api/intelligence/news?category=economic-calendar`)
      ).json()) as NewsIntelligenceResponse;
      expect(calendarFilter.total).toBe(0);
      expect(calendarFilter.items).toEqual([]);
      expect(findCategory(calendarFilter.categories, "economic-calendar").available).toBe(false);
      const unknownCategory = (await (
        await fetch(`${fixture.base}/api/intelligence/news?category=not-real`)
      ).json()) as NewsIntelligenceResponse;
      expect(unknownCategory.total).toBe(0);

      for (const query of [
        "limit=lots",
        "limit=1.5",
        "offset=lots",
        "from=2026-13-40",
        "to=not-a-date",
        "from=2026-06-09&to=2026-06-01",
      ]) {
        const bad = await fetch(
          `${fixture.base}/api/intelligence/news?${query}`,
        );
        expect(bad.status).toBe(400);
        const badBody = (await bad.json()) as Record<string, unknown>;
        expect(typeof badBody.error).toBe("string");
      }
    } finally {
      await closeFixture(fixture.handle);
    }
  }, 30_000);

  it("does not silently truncate company announcements at 5000 rows", async () => {
    const directory = mkdtempSync(join(tmpdir(), "stock-api-news-big-"));
    directories.push(directory);
    const dbPath = join(directory, "personal.db");
    const dataDir = join(directory, "data");
    mkdirSync(dataDir, { recursive: true });
    const store = new PersonalStore(dbPath);
    store.upsertCompanies(
      envelope([makeCompany("1", "NABIL", "Nabil Bank Limited", "Commercial Bank")]),
    );
    store.close();

    const rows = [EVENTS_HEADER];
    for (let index = 0; index < 5001; index += 1) {
      const day = String((index % 28) + 1).padStart(2, "0");
      rows.push(
        `NABIL,announcement,2026-01-${day},,"Announcement ${index}",,https://example.com/events/${index},sharesansar,UNVERIFIED,,2026-11-14T10:00:00.000Z`,
      );
    }
    writeFileSync(join(dataDir, "company-events.csv"), rows.join("\r\n"));

    const handle = createApiServer({
      dbPath,
      dataDir,
      env: {
        NODE_ENV: "production",
        DATA_EDITION: "free",
        PERSONAL_DATA_DIR: dataDir,
      },
    });
    await new Promise<void>((resolve) =>
      handle.server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = handle.server.address() as AddressInfo;
    const base = `http://127.0.0.1:${port}`;
    try {
      const first = (await (
        await fetch(
          `${base}/api/intelligence/news?category=company-announcements&limit=200&offset=0`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(first.total).toBe(5001);
      expect(first.items).toHaveLength(200);
      expect(findCategory(first.categories, "company-announcements").count).toBe(5001);
      expect(findCategory(first.categories, "sector-news").count).toBe(5001);
      expect(
        first.items.every((item) => item.category === "company-announcements"),
      ).toBe(true);
      expect(first.items.every((item) => item.basis === "structured")).toBe(true);

      const tail = (await (
        await fetch(
          `${base}/api/intelligence/news?category=company-announcements&limit=200&offset=5000`,
        )
      ).json()) as NewsIntelligenceResponse;
      expect(tail.total).toBe(5001);
      expect(tail.items).toHaveLength(1);
      expect(tail.offset).toBe(5000);
      expect(tail.items[0]!.category).toBe("company-announcements");
    } finally {
      await closeFixture(handle);
    }
  }, 30_000);

  it("caches by data version + events file identity and reports missing sources honestly", async () => {
    const fixture = await createFixture();
    try {
      const first = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=200`)
      ).json()) as NewsIntelligenceResponse;
      const second = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=200`)
      ).json()) as NewsIntelligenceResponse;
      expect(second.generatedAt).toBe(first.generatedAt);
      expect(second).toEqual(first);

      // Rewriting the events CSV invalidates the corpus cache (size + mtime).
      appendFileSync(
        join(fixture.dataDir, "company-events.csv"),
        '\r\nNABIL,announcement,2026-12-01,,"Fresh announcement row",,https://example.com/events/new,sharesansar,UNVERIFIED,,2026-12-01T10:00:00.000Z',
      );
      const after = (await (
        await fetch(`${fixture.base}/api/intelligence/news?limit=200`)
      ).json()) as NewsIntelligenceResponse;
      expect(after.total).toBe(first.total + 2);
      expect(
        after.items.some((item) => item.title === "Fresh announcement row"),
      ).toBe(true);
    } finally {
      await closeFixture(fixture.handle);
    }

    // Empty data directory: all categories still listed with honest reasons.
    const emptyDir = mkdtempSync(join(tmpdir(), "stock-api-news-empty-"));
    directories.push(emptyDir);
    const dbPath = join(emptyDir, "personal.db");
    const dataDir = join(emptyDir, "data");
    mkdirSync(dataDir, { recursive: true });
    new PersonalStore(dbPath).close();
    const handle = createApiServer({
      dbPath,
      dataDir,
      env: {
        NODE_ENV: "production",
        DATA_EDITION: "free",
        PERSONAL_DATA_DIR: dataDir,
      },
    });
    await new Promise<void>((resolve) =>
      handle.server.listen(0, "127.0.0.1", resolve),
    );
    const { port } = handle.server.address() as AddressInfo;
    try {
      const response = await fetch(
        `http://127.0.0.1:${port}/api/intelligence/news`,
      );
      expect(response.status).toBe(200);
      const body = (await response.json()) as NewsIntelligenceResponse;
      expect(body.categories.map((category) => category.id)).toEqual([
        ...NEWS_CATEGORY_IDS,
      ]);
      expect(body.categories.every((category) => category.count === 0)).toBe(true);
      expect(body.items).toEqual([]);
      expect(body.total).toBe(0);
      expect(body.unavailable.some((item) => item.feature === "stored-news")).toBe(true);
      expect(body.unavailable.some((item) => item.feature === "company-events")).toBe(true);
      expect(body.unavailable.some((item) => item.feature === "corporate-actions")).toBe(true);
      expect(body.unavailable.some((item) => item.feature === "stored-ipos")).toBe(true);
      expect(JSON.stringify(body)).not.toMatch(BANNED);
    } finally {
      await closeFixture(handle);
    }
  }, 30_000);
});
