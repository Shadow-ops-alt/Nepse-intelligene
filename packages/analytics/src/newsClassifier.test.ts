import { describe, expect, it } from "vitest";
import {
  ECONOMIC_CALENDAR_UNAVAILABLE_REASON,
  KEYWORD_ONLY_CAVEAT,
  NEWS_BASIS,
  NEWS_CATEGORY_DEFINITIONS,
  NEWS_CATEGORY_IDS,
  NEWS_MATCH_PRIORITY,
  NEWS_UNAVAILABLE_ITEMS,
  NO_OFFICIAL_NOTICES_AVAILABLE,
  NO_OFFICIAL_NOTICES_NOTE,
  NO_OFFICIAL_NOTICES_REASON,
  OFFICIAL_NOTICE_CATEGORIES,
  classifyCompanyEvent,
  classifyIpoRow,
  classifyNewsHeadline,
  deriveBookClosureDate,
  getNewsCategoryDefinition,
  isKeywordOnlyCategory,
  isOfficialNoticeCategory,
  isUnavailableCategory,
  matchKeywords,
  matchNewsCategories,
  matchSectorKeywords,
  newsCategoriesForEventType,
  newsCategoryCaveat,
  noOfficialNoticeDisclaimer,
  normalizeNewsDate,
  parseNewsCategoryIds,
  resolveNewsSymbols,
} from "./newsClassifier";

const NOT_CLAIMING = /predict|guarant|sure shot/i;

describe("news category definitions and honesty rules", () => {
  it("exports exactly the 12 client category ids in order with definitions", () => {
    expect([...NEWS_CATEGORY_IDS]).toEqual([
      "nepse-latest",
      "company-announcements",
      "dividend-news",
      "agm-book-closure",
      "right-share",
      "bonus-share",
      "ipo-fpo",
      "merger-acquisition",
      "nrb-notices",
      "sebon-notices",
      "sector-news",
      "economic-calendar",
    ]);
    expect(NEWS_CATEGORY_DEFINITIONS.map((item) => item.id)).toEqual([
      ...NEWS_CATEGORY_IDS,
    ]);
    for (const definition of NEWS_CATEGORY_DEFINITIONS) {
      expect(getNewsCategoryDefinition(definition.id)).toBe(definition);
      expect(definition.label.length).toBeGreaterThan(2);
      expect(definition.basis.length).toBeGreaterThan(10);
      expect(["structured", "keyword", "partial", "unavailable"]).toContain(
        definition.coverage,
      );
    }
  });

  it("marks economic-calendar unavailable and keyword-only categories with explicit caveats", () => {
    const calendar = getNewsCategoryDefinition("economic-calendar");
    expect(calendar.available).toBe(false);
    expect(calendar.coverage).toBe("unavailable");
    expect(calendar.unavailableReason).toBe(
      "No economic calendar is stored in the free feed",
    );
    expect(calendar.unavailableReason).toBe(ECONOMIC_CALENDAR_UNAVAILABLE_REASON);
    expect(calendar.sources).toEqual([]);
    expect(isUnavailableCategory("economic-calendar")).toBe(true);
    expect(isUnavailableCategory("nepse-latest")).toBe(false);

    for (const id of ["merger-acquisition", "nrb-notices", "sebon-notices"] as const) {
      const definition = getNewsCategoryDefinition(id);
      expect(definition.available).toBe(true);
      expect(definition.coverage).toBe("keyword");
      expect(definition.caveat).toBe(KEYWORD_ONLY_CAVEAT);
      expect(definition.caveat).toMatch(/not official notices\/data/);
      expect(isKeywordOnlyCategory(id)).toBe(true);
      expect(newsCategoryCaveat(id)).toBe(KEYWORD_ONLY_CAVEAT);
    }
    expect(KEYWORD_ONLY_CAVEAT).toBe(
      "headline/announcement keyword matches only — not official notices/data",
    );
    expect(OFFICIAL_NOTICE_CATEGORIES).toEqual(["nrb-notices", "sebon-notices"]);
    expect(isOfficialNoticeCategory("nrb-notices")).toBe(true);
    expect(isOfficialNoticeCategory("sebon-notices")).toBe(true);
    expect(isOfficialNoticeCategory("merger-acquisition")).toBe(false);
    expect(isOfficialNoticeCategory("company-announcements")).toBe(false);

    const bonus = getNewsCategoryDefinition("bonus-share");
    expect(bonus.coverage).toBe("keyword");
    expect(bonus.caveat).toMatch(/no canonical bonus/);
    expect(isKeywordOnlyCategory("bonus-share")).toBe(true);

    for (const id of [
      "company-announcements",
      "dividend-news",
      "agm-book-closure",
      "right-share",
      "ipo-fpo",
    ] as const) {
      const definition = getNewsCategoryDefinition(id);
      expect(definition.coverage).toBe("structured");
      expect(definition.available).toBe(true);
      expect(definition.sources.length).toBeGreaterThan(0);
      expect(definition.caveat).not.toBeNull();
    }
    const sector = getNewsCategoryDefinition("sector-news");
    expect(sector.coverage).toBe("partial");
    expect(sector.caveat).toMatch(/Derived sector grouping/);
    const nepse = getNewsCategoryDefinition("nepse-latest");
    expect(nepse.available).toBe(true);
    expect(nepse.caveat).toMatch(/no symbol tags are inferred/);
    expect(nepse.caveat).toMatch(/no trained sentiment/);
  });

  it("exports explicit no-official-notice and unavailable-item rules without banned wording", () => {
    expect(NO_OFFICIAL_NOTICES_AVAILABLE).toBe(false);
    expect(NO_OFFICIAL_NOTICES_REASON).toMatch(/No official NRB\/SEBON notice feed/);
    expect(NO_OFFICIAL_NOTICES_NOTE).toMatch(/not official/i);
    expect(noOfficialNoticeDisclaimer()).toContain(KEYWORD_ONLY_CAVEAT);
    expect(noOfficialNoticeDisclaimer()).toContain(NO_OFFICIAL_NOTICES_REASON);
    expect(NEWS_UNAVAILABLE_ITEMS.map((item) => item.feature)).toEqual([
      "economic-calendar",
      "official-notices",
      "trained-news-sentiment",
    ]);
    expect(
      NEWS_UNAVAILABLE_ITEMS.find((item) => item.feature === "trained-news-sentiment")!
        .reason,
    ).toMatch(/no trained news sentiment model/i);
    expect(NEWS_MATCH_PRIORITY).not.toContain("economic-calendar");
    expect(NEWS_BASIS.note).toMatch(/not official notices\/data/);
    expect(JSON.stringify({ NEWS_CATEGORY_DEFINITIONS, NEWS_UNAVAILABLE_ITEMS, NEWS_BASIS })).not.toMatch(
      NOT_CLAIMING,
    );
  });
});

describe("deterministic keyword matching", () => {
  it("matches whole words/phrases case-insensitively with optional plurals and word boundaries", () => {
    expect(matchKeywords("Company plans IPO amid shipowners' rally", ["ipo"])).toEqual([
      "ipo",
    ]);
    expect(matchKeywords("Shipowners body meets", ["ipo"])).toEqual([]);
    expect(matchKeywords("Company plans IPOs this year", ["ipo"])).toEqual(["ipo"]);
    expect(matchKeywords("Book  Closure scheduled", ["book closure"])).toEqual([
      "book closure",
    ]);
    expect(matchKeywords("SEBON issues book-building norms", ["book building", "book-building"])).toEqual(
      ["book-building"],
    );
    expect(matchKeywords("NRB issues monetary policy", ["nepal rastra bank", "monetary policy", "nrb"])).toEqual(
      ["monetary policy", "nrb"],
    );
    expect(matchKeywords("", ["ipo"])).toEqual([]);
    expect(matchKeywords(null, ["ipo"])).toEqual([]);
    const first = matchKeywords("Nabil merger and acquisition", ["merger", "acquisition"]);
    const second = matchKeywords("Nabil merger and acquisition", ["merger", "acquisition"]);
    expect(first).toEqual(["merger", "acquisition"]);
    expect(second).toEqual(first);
  });

  it("matches sector keywords deterministically and classifies keyword category matches in priority order", () => {
    expect(matchSectorKeywords("Banking and hydropower sectors gain")).toEqual([
      "banking",
      "hydropower",
    ]);
    expect(matchSectorKeywords("Nabil Bank reports profit")).toEqual([]);
    const matches = matchNewsCategories(
      "NRB issues monetary policy after merger talks and IPO approval",
    );
    expect(matches.map((match) => match.category)).toEqual([
      "merger-acquisition",
      "nrb-notices",
      "ipo-fpo",
    ]);
    for (const match of matches) {
      expect(match.basis).toBe("keyword");
      expect(match.matchedKeywords.length).toBeGreaterThan(0);
      expect(match.caveat).not.toBeNull();
    }
    expect(matches[0]!.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(matches[1]!.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(matchNewsCategories("")).toEqual([]);
  });

  it("parses comma-separated category query parameters conservatively", () => {
    expect(
      parseNewsCategoryIds("nrb-notices, dividend-news,bogus,nrb-notices, sebon-notices"),
    ).toEqual(["nrb-notices", "dividend-news", "sebon-notices"]);
    expect(parseNewsCategoryIds(null)).toEqual([]);
    expect(parseNewsCategoryIds("")).toEqual([]);
  });
});

describe("invalid-date handling and book-closure derivation", () => {
  it("normalizes valid stored dates/ISO timestamps and rejects invalid dates with a reason", () => {
    expect(normalizeNewsDate("2026-11-25T15:00:00+05:45", "stored publication date")).toEqual({
      date: "2026-11-25",
      dateBasis: "stored publication date",
      valid: true,
    });
    expect(normalizeNewsDate("2026-1-5")).toEqual({
      date: "2026-01-05",
      dateBasis: "stored date",
      valid: true,
    });
    expect(normalizeNewsDate("2026/01/05")).toEqual({
      date: "2026-01-05",
      dateBasis: "stored date",
      valid: true,
    });
    for (const invalid of ["0001-11-30", "2026-02-30", "2026-13-01", "not-a-date", "2026"]) {
      const result = normalizeNewsDate(invalid);
      expect(result.date).toBeNull();
      expect(result.valid).toBe(false);
      expect(result.dateBasis).toBe("invalid stored date ignored");
    }
    expect(normalizeNewsDate(null)).toEqual({
      date: null,
      dateBasis: "no date stored",
      valid: false,
    });
    expect(normalizeNewsDate("  ")).toEqual({
      date: null,
      dateBasis: "no date stored",
      valid: false,
    });
  });

  it("parses derived book-closure dates only from closure mentions and valid dates", () => {
    expect(
      deriveBookClosureDate("Book closure: 2026-01-15 · Distribution: 2026-02-01"),
    ).toEqual({
      date: "2026-01-15",
      dateBasis: "derived from stored detail text",
      derived: true,
      rawTextMatch: "2026-01-15",
    });
    expect(
      deriveBookClosureDate("Meeting 2025-12-01 · Book closure: 2026/01/15"),
    ).toMatchObject({ date: "2026-01-15", derived: true });
    expect(
      deriveBookClosureDate("Book closure: 0001-11-30"),
    ).toMatchObject({
      date: null,
      derived: false,
      dateBasis: "invalid stored detail date ignored",
    });
    expect(
      deriveBookClosureDate("Venue: Kathmandu · Date: 2026-01-15"),
    ).toMatchObject({
      date: null,
      derived: false,
      dateBasis: "no book-closure mention in stored detail",
    });
    expect(deriveBookClosureDate("")).toMatchObject({
      date: null,
      derived: false,
      dateBasis: "no detail text stored",
    });
    expect(deriveBookClosureDate("Book closure: soon")).toMatchObject({
      date: null,
      derived: false,
      dateBasis: "no date found in stored detail",
    });
  });

  it("propagates invalid stored dates to null in headline and event classifications", () => {
    const headline = classifyNewsHeadline({
      title: "Board proposes bonus share",
      publishedAt: "0001-11-30",
    });
    expect(headline.date).toBeNull();
    expect(headline.dateBasis).toBe("invalid stored date ignored");

    const dividend = classifyCompanyEvent({
      symbol: "NABIL",
      type: "dividend",
      date: "0001-11-30",
      title: "Cash dividend 10%",
    });
    expect(dividend.date).toBeNull();
    expect(dividend.dateBasis).toBe("invalid stored date ignored");
    expect(dividend.derivedDate).toBe(false);
  });
});

describe("headline classification", () => {
  it("classifies each keyword category in match priority order with basis and caveat", () => {
    const cases: Array<{
      title: string;
      primary: string;
      keyword: string;
    }> = [
      { title: "Nabil Bank and XYZ announce merger", primary: "merger-acquisition", keyword: "merger" },
      { title: "NRB issues new monetary policy directive", primary: "nrb-notices", keyword: "monetary policy" },
      { title: "SEBON approves book building proposal", primary: "sebon-notices", keyword: "book building" },
      { title: "ABC Company opens IPO", primary: "ipo-fpo", keyword: "ipo" },
      { title: "XYZ announces right share in 1:2 ratio", primary: "right-share", keyword: "right share" },
      { title: "Board proposes bonus share and cash dividend", primary: "bonus-share", keyword: "bonus share" },
      { title: "Nabil Bank declares cash dividend", primary: "dividend-news", keyword: "cash dividend" },
      { title: "Company calls AGM with book closure", primary: "agm-book-closure", keyword: "agm" },
      { title: "Hydropower sector shares gain", primary: "sector-news", keyword: "hydropower" },
    ];
    for (const testCase of cases) {
      const result = classifyNewsHeadline({ title: testCase.title });
      expect(result.primaryCategory).toBe(testCase.primary);
      expect(result.basis).toBe("keyword");
      expect(result.caveat).not.toBeNull();
      const match = result.categories.find(
        (item) => item.category === testCase.primary,
      )!;
      expect(match.basis).toBe("keyword");
      expect(match.matchedKeywords).toContain(testCase.keyword);
      expect(result.categories[0]!.category).toBe(testCase.primary);
      expect(result.categories.some((item) => item.category === "economic-calendar")).toBe(
        false,
      );
    }
    const bonusAndDividend = classifyNewsHeadline({
      title: "Board proposes bonus share and cash dividend",
    });
    expect(bonusAndDividend.categories.map((item) => item.category)).toEqual([
      "bonus-share",
      "dividend-news",
    ]);
    expect(bonusAndDividend.caveat).toMatch(/Keyword\/bonusPercent evidence only/);
  });

  it("adds explicit keyword-only caveats for M&A, NRB and SEBON matches", () => {
    const merger = classifyNewsHeadline({
      title: "Nabil Bank and XYZ announce merger",
      publishedAt: "2026-11-20",
      sector: "Banking",
    });
    expect(merger.primaryCategory).toBe("merger-acquisition");
    expect(merger.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(merger.date).toBe("2026-11-20");
    expect(merger.dateBasis).toBe("stored publication date");
    expect(merger.sector).toBe("Banking");

    const nrb = classifyNewsHeadline({
      title: "NRB issues new monetary policy directive",
      publishedAt: "2026-11-21T10:00:00+05:45",
    });
    expect(nrb.primaryCategory).toBe("nrb-notices");
    expect(nrb.categories[0]!.matchedKeywords).toEqual(["monetary policy", "nrb"]);
    expect(nrb.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(nrb.date).toBe("2026-11-21");

    const sebon = classifyNewsHeadline({
      title: "SEBON approves book building proposal",
    });
    expect(sebon.primaryCategory).toBe("sebon-notices");
    expect(sebon.categories[0]!.matchedKeywords).toEqual(["book building", "sebon"]);
    expect(sebon.caveat).toBe(KEYWORD_ONLY_CAVEAT);
  });

  it("falls back to nepse-latest for general headlines and never invents symbols or calendar items", () => {
    const general = classifyNewsHeadline({
      title: "Nabil Bank hosts community event",
      storedSymbols: [],
      companies: [{ symbol: "NABIL", name: "Nabil Bank" }],
    });
    expect(general.primaryCategory).toBe("nepse-latest");
    expect(general.categories.map((item) => item.category)).toEqual(["nepse-latest"]);
    expect(general.categories[0]!.matchedKeywords).toEqual([]);
    expect(general.symbols).toEqual([]);
    expect(general.caveat).not.toBeNull();
    expect(general.date).toBeNull();
    expect(general.dateBasis).toBe("no date stored");

    const tagged = classifyNewsHeadline({
      title: "General market session closes higher",
      storedSymbols: [" nabil ", "NABIL", ""],
      companies: [{ symbol: "OTHER", name: "Other Limited" }],
    });
    expect(tagged.primaryCategory).toBe("nepse-latest");
    expect(tagged.symbols).toEqual(["NABIL"]);

    const calendar = classifyNewsHeadline({
      title: "Economic calendar release and data update",
    });
    expect(calendar.categories.some((item) => item.category === "economic-calendar")).toBe(
      false,
    );
    expect(calendar.primaryCategory).toBe("nepse-latest");
  });

  it("adds nepse-latest for Merolagani general feed rows while keeping the specific primary category", () => {
    const result = classifyNewsHeadline({
      title: "Nabil Bank Limited declares cash dividend",
      source: "Merolagani",
      storedSymbols: [],
      companies: [{ symbol: "NB", name: "Nabil Bank Limited" }],
      publishedAt: "2026-11-22",
    });
    expect(result.primaryCategory).toBe("dividend-news");
    expect(result.categories.map((item) => item.category)).toEqual([
      "dividend-news",
      "nepse-latest",
    ]);
    // Exact company-name match attaches the stored symbol; no inferred guess.
    expect(result.symbols).toEqual(["NB"]);
    expect(result.date).toBe("2026-11-22");
  });
});

describe("structured company events", () => {
  it("maps stored event types to structured categories", () => {
    expect(newsCategoriesForEventType("dividend")).toEqual(["dividend-news"]);
    expect(newsCategoriesForEventType("agm")).toEqual(["agm-book-closure"]);
    expect(newsCategoriesForEventType("rightShare")).toEqual(["right-share"]);
    expect(newsCategoriesForEventType("right_share")).toEqual(["right-share"]);
    expect(newsCategoriesForEventType("announcement")).toEqual(["company-announcements"]);
    expect(newsCategoriesForEventType("companyNews")).toEqual(["company-announcements"]);
    expect(newsCategoriesForEventType("ipo")).toEqual(["ipo-fpo"]);
    expect(newsCategoriesForEventType("merger")).toEqual([]);
  });

  it("classifies dividend events as structured and adds bonus only as a keyword in the title", () => {
    const result = classifyCompanyEvent({
      symbol: " nabil ",
      type: "dividend",
      date: "2026-11-20",
      title: "Cash 10% + Bonus 5%",
      detail: "Book closure: 2026-12-01",
      source: "sharesansar",
    });
    expect(result.primaryCategory).toBe("dividend-news");
    expect(result.basis).toBe("structured");
    expect(result.categories[0]).toMatchObject({
      category: "dividend-news",
      basis: "structured",
    });
    const bonus = result.categories.find((item) => item.category === "bonus-share")!;
    expect(bonus.basis).toBe("keyword");
    expect(bonus.matchedKeywords).toEqual(["bonus"]);
    expect(bonus.caveat).toMatch(/no canonical bonus/);
    expect(result.date).toBe("2026-11-20");
    expect(result.dateBasis).toBe("stored event date");
    expect(result.derivedDate).toBe(false);
    expect(result.bookClosureDate).toBeNull();
    expect(result.symbols).toEqual(["NABIL"]);
    expect(result.caveat).toMatch(/Structured rows only/);

    const noDate = classifyCompanyEvent({
      symbol: "NABIL",
      type: "dividend",
      date: null,
      title: "Cash dividend 10%",
      detail: "Book closure: 2026-12-01",
    });
    expect(noDate.date).toBeNull();
    expect(noDate.dateBasis).toBe("no date stored");
    expect(noDate.derivedDate).toBe(false);
    expect(noDate.bookClosureDate).toBeNull();
  });

  it("derives AGM book-closure dates from detail text only when needed and marks them derived", () => {
    const derived = classifyCompanyEvent({
      symbol: "NABIL",
      type: "agm",
      date: null,
      title: "AGM notice",
      detail: "Venue: Kathmandu · Book closure: 2026-01-15",
    });
    expect(derived.primaryCategory).toBe("agm-book-closure");
    expect(derived.basis).toBe("structured");
    expect(derived.date).toBe("2026-01-15");
    expect(derived.dateBasis).toBe("derived from stored detail text");
    expect(derived.derivedDate).toBe(true);
    expect(derived.bookClosureDate).toBe("2026-01-15");
    expect(derived.caveat).toMatch(/derived and approximate/);

    const meeting = classifyCompanyEvent({
      symbol: "NABIL",
      type: "agm",
      date: "2025-12-20",
      title: "AGM",
      detail: "Book closure: 2026-01-15",
    });
    expect(meeting.date).toBe("2025-12-20");
    expect(meeting.dateBasis).toBe("stored event date");
    expect(meeting.derivedDate).toBe(false);
    expect(meeting.bookClosureDate).toBe("2026-01-15");

    const invalidMeeting = classifyCompanyEvent({
      symbol: "NABIL",
      type: "agm",
      date: "0001-11-30",
      title: "AGM",
      detail: "Book closure: 2026-01-15",
    });
    expect(invalidMeeting.date).toBe("2026-01-15");
    expect(invalidMeeting.dateBasis).toBe("derived from stored detail text");
    expect(invalidMeeting.derivedDate).toBe(true);

    const invalidClosure = classifyCompanyEvent({
      symbol: "NABIL",
      type: "agm",
      date: null,
      title: "AGM",
      detail: "Book closure: 0001-11-30",
    });
    expect(invalidClosure.date).toBeNull();
    expect(invalidClosure.derivedDate).toBe(false);
    expect(invalidClosure.bookClosureDate).toBeNull();
    expect(invalidClosure.dateBasis).toMatch(/invalid|no date/);

    const bare = classifyCompanyEvent({
      symbol: "NABIL",
      type: "agm",
      date: null,
      title: "AGM",
      detail: "Venue: Kathmandu",
    });
    expect(bare.date).toBeNull();
    expect(bare.dateBasis).toBe("no date stored");
    expect(bare.derivedDate).toBe(false);
    expect(bare.bookClosureDate).toBeNull();
  });

  it("classifies right share events as structured with stored dates only", () => {
    const result = classifyCompanyEvent({
      symbol: "XYZ",
      type: "rightShare",
      date: "2026-09-10",
      title: "Ratio 1:2 · 10000 units",
      detail: "Opening: 2026-09-10 · Closing: 2026-09-25",
    });
    expect(result.primaryCategory).toBe("right-share");
    expect(result.basis).toBe("structured");
    expect(result.date).toBe("2026-09-10");
    expect(result.dateBasis).toBe("stored event date");
    expect(result.bookClosureDate).toBeNull();
    expect(result.symbols).toEqual(["XYZ"]);
    expect(result.caveat).toMatch(/dates are shown as stored/);

    const noDate = classifyCompanyEvent({
      symbol: "XYZ",
      type: "rightShare",
      date: null,
      title: "Ratio 1:2",
      detail: "Closing: 2026-09-25",
    });
    expect(noDate.date).toBeNull();
    expect(noDate.dateBasis).toBe("no date stored");
  });

  it("keeps company announcements structured and adds explicit keyword-only regulatory/M&A extras", () => {
    const result = classifyCompanyEvent({
      symbol: "XYZ",
      type: "announcement",
      date: "2026-10-01",
      title: "XYZ merger with ABC gets NRB approval",
    });
    expect(result.primaryCategory).toBe("company-announcements");
    expect(result.basis).toBe("structured");
    expect(result.categories[0]).toMatchObject({
      category: "company-announcements",
      basis: "structured",
    });
    const merger = result.categories.find(
      (item) => item.category === "merger-acquisition",
    )!;
    expect(merger.basis).toBe("keyword");
    expect(merger.matchedKeywords).toContain("merger");
    expect(merger.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    const nrb = result.categories.find((item) => item.category === "nrb-notices")!;
    expect(nrb.basis).toBe("keyword");
    expect(nrb.matchedKeywords).toContain("nrb");
    expect(nrb.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(result.date).toBe("2026-10-01");
    expect(result.dateBasis).toBe("stored event date");
    expect(result.symbols).toEqual(["XYZ"]);
    expect(result.caveat).toMatch(/Stored company-event rows are unofficial/);

    const companyNews = classifyCompanyEvent({
      symbol: "XYZ",
      type: "companyNews",
      date: null,
      title: "Board meeting scheduled",
    });
    expect(companyNews.primaryCategory).toBe("company-announcements");
    expect(companyNews.date).toBeNull();
    expect(companyNews.dateBasis).toBe("no date stored");
  });

  it("adds derived sector-news from a stored company-sector join or sector title keywords", () => {
    const joined = classifyCompanyEvent(
      {
        symbol: "NABIL",
        type: "announcement",
        date: "2026-10-01",
        title: "Board meeting notice",
      },
      { sector: "Banking" },
    );
    expect(joined.primaryCategory).toBe("company-announcements");
    expect(joined.sector).toBe("Banking");
    const sectorMatch = joined.categories.find((item) => item.category === "sector-news")!;
    expect(sectorMatch.basis).toBe("keyword");
    expect(sectorMatch.matchedKeywords).toEqual(["Banking"]);
    expect(sectorMatch.caveat).toMatch(/Derived sector grouping/);

    const noJoin = classifyCompanyEvent(
      {
        symbol: "NABIL",
        type: "announcement",
        date: "2026-10-01",
        title: "Board meeting notice",
      },
      { sector: "Banking", includeSector: false },
    );
    expect(noJoin.categories.some((item) => item.category === "sector-news")).toBe(false);
    expect(noJoin.sector).toBe("Banking");

    const fromTitle = classifyCompanyEvent({
      symbol: "NABIL",
      type: "announcement",
      date: "2026-10-01",
      title: "Banking sector update: board meeting notice",
    });
    expect(fromTitle.sector).toBe("banking");
    expect(fromTitle.categories.some((item) => item.category === "sector-news")).toBe(true);
  });

  it("falls back to deterministic headline classification for unknown stored event types", () => {
    const result = classifyCompanyEvent({
      symbol: "ABC",
      type: "merger",
      date: "2026-10-01",
      title: "ABC merger approved by shareholders",
    });
    expect(result.primaryCategory).toBe("merger-acquisition");
    expect(result.basis).toBe("keyword");
    expect(result.date).toBe("2026-10-01");
    expect(result.dateBasis).toBe("stored event date");
    expect(result.symbols).toEqual(["ABC"]);
    expect(result.caveat).toBe(KEYWORD_ONLY_CAVEAT);
    expect(result.derivedDate).toBe(false);
    expect(result.bookClosureDate).toBeNull();

    const fallback = classifyCompanyEvent({
      symbol: "",
      type: "other",
      date: null,
      title: "Routine notices for stakeholders",
    });
    expect(fallback.primaryCategory).toBe("nepse-latest");
    expect(fallback.basis).toBe("keyword");
    expect(fallback.symbols).toEqual([]);
    expect(fallback.date).toBeNull();
  });
});

describe("IPO helper and symbol resolution", () => {
  it("classifies stored IPO/FPO/right pipeline rows with stored dates only", () => {
    const ipo = classifyIpoRow({
      symbol: "abc",
      companyName: "ABC Limited",
      type: "ipo",
      openDate: "2026-08-01",
      closeDate: "2026-08-10",
    });
    expect(ipo.primaryCategory).toBe("ipo-fpo");
    expect(ipo.basis).toBe("structured");
    expect(ipo.date).toBe("2026-08-01");
    expect(ipo.dateBasis).toBe("stored IPO opening date");
    expect(ipo.symbols).toEqual(["ABC"]);
    expect(ipo.caveat).toMatch(/may be stale/);

    const fpoClose = classifyIpoRow({
      type: "fpo",
      openDate: null,
      closeDate: "2026-08-10",
    });
    expect(fpoClose.primaryCategory).toBe("ipo-fpo");
    expect(fpoClose.date).toBe("2026-08-10");
    expect(fpoClose.dateBasis).toBe("stored IPO closing date");
    expect(fpoClose.symbols).toEqual([]);

    const right = classifyIpoRow({ symbol: "XYZ", type: "right", openDate: "2026-07-01" });
    expect(right.primaryCategory).toBe("right-share");

    const invalid = classifyIpoRow({
      type: "ipo",
      openDate: "0001-11-30",
      closeDate: null,
    });
    expect(invalid.date).toBeNull();
    expect(invalid.dateBasis).toBe("invalid stored date ignored");

    const other = classifyIpoRow({ type: "mutualFund", openDate: "2026-07-01" });
    expect(other.primaryCategory).toBeNull();
    expect(other.caveat).toMatch(/neither IPO\/FPO nor right/);
  });

  it("resolves symbols only from stored tags or exact whole-word symbol/company-name matches", () => {
    expect(
      resolveNewsSymbols({
        title: "Nabil Bank Limited reports profit",
        storedSymbols: [" nabil ", "NABIL", ""],
        companies: [{ symbol: "NB", name: "Nabil Bank Limited" }],
      }),
    ).toEqual(["NABIL", "NB"]);

    expect(
      resolveNewsSymbols({
        title: "Nabil Bank reports profit",
        storedSymbols: [],
        companies: [{ symbol: "NB", name: "Nabil Bank Limited" }],
      }),
    ).toEqual([]);

    expect(
      resolveNewsSymbols({
        title: "Different Company reports profit",
        storedSymbols: [],
        companies: [{ symbol: "NA", name: "Unrelated Holdings" }],
        // Symbol "NA" is not present as a whole word (title has no "NA" token).
      }),
    ).toEqual([]);

    expect(
      resolveNewsSymbols({
        title: "Nabil Bank Limited reports profit",
        storedSymbols: [],
        companies: [{ symbol: "NA", name: "Unrelated Holdings" }],
      }),
    ).toEqual([]);

    expect(
      resolveNewsSymbols({
        title: "Nabil Bank Limited reports profit",
        storedSymbols: [],
        companies: [{ symbol: "NA", name: "Nabil Bank Limited" }],
      }),
    ).toEqual(["NA"]);

    expect(
      resolveNewsSymbols({
        title: "Nabil Bank reports profit",
        storedSymbols: ["NABIL"],
        companies: [{ symbol: "NB", name: "Nabil Bank Limited" }],
        storedTagsOnly: true,
      }),
    ).toEqual(["NABIL"]);
  });

  it("never emits claim wording in classification strings", () => {
    const results = [
      classifyNewsHeadline({ title: "Nabil Bank declares cash dividend", publishedAt: "2026-11-20" }),
      classifyNewsHeadline({ title: "NRB issues monetary policy" }),
      classifyCompanyEvent({
        symbol: "NABIL",
        type: "agm",
        date: null,
        title: "AGM with book closure",
        detail: "Book closure: 2026-01-15",
      }),
      classifyIpoRow({ type: "ipo", openDate: "2026-08-01" }),
    ];
    expect(JSON.stringify(results)).not.toMatch(NOT_CLAIMING);
  });
});
