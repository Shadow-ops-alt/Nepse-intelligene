import { useMemo, useState } from "react";
import {
  Badge,
  Card,
  DataStateBadge,
  EmptyState,
  MiniStats,
  Notice,
  Segmented,
  Spinner,
  type BadgeTone,
} from "../components/ui";
import { SourceLine } from "../market/SourceLine";
import type { ApiState } from "../hooks";
import type {
  Company,
  Ipo,
  IposResponse,
  Provenance,
} from "../types";
import {
  CORPORATE_FILTER_OPTIONS,
  DATE_WINDOW_OPTIONS,
  buildCorporateRows,
  classifyIpoRow,
  fixed,
  ipoMatchesKindFilter,
  ipoTypeLabel,
  isNotFoundError,
  matchesDateWindow,
  todayNpt,
  type CorporateFilterKind,
  type CorporateKind,
  type DateWindow,
  type IpoScanRow,
} from "../orderflow-intelligence";
import type {
  CompanyEventsResponse,
  CorporateActionsAllResponse,
} from "./types";
import { ExtLink, safeHttpUrl } from "./parts";

const CROP_ROW_CAP = 200;

function sourceClassification(
  provenance: Provenance | null | undefined,
): "UNVERIFIED" | "DERIVED" | "VERIFIED" {
  const value = provenance?.classification;
  return value === "DERIVED" || value === "VERIFIED" ? value : "UNVERIFIED";
}

function kindTone(kind: CorporateKind): BadgeTone {
  switch (kind) {
    case "bonus":
      return "good";
    case "cash-dividend":
      return "info";
    case "right":
      return "warn";
    case "book-closure":
      return "warn";
    case "agm":
      return "neutral";
    default:
      return "neutral";
  }
}

function issueNotes(ipo: Ipo): string | null {
  if (!ipo.notes) return null;
  const parts = ipo.notes
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part && !/upcoming\/past issue list/i.test(part));
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function CorporateScanner({
  actions,
  ipos,
  events,
  companies,
  onSelectStock,
}: {
  actions: ApiState<CorporateActionsAllResponse>;
  ipos: ApiState<IposResponse>;
  events: ApiState<CompanyEventsResponse>;
  companies: readonly Company[];
  onSelectStock: (symbol: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [kindFilter, setKindFilter] = useState<CorporateFilterKind>("all");
  const [windowFilter, setWindowFilter] = useState<DateWindow>("all");
  const today = useMemo(() => todayNpt(), []);

  const companyBySymbol = useMemo(() => {
    const map = new Map<string, string>();
    for (const company of companies) {
      map.set(company.symbol.toUpperCase(), company.name);
    }
    return map;
  }, [companies]);

  const corporate = useMemo(
    () =>
      buildCorporateRows({
        actions: actions.data?.actions ?? [],
        events: events.data?.events ?? [],
        companiesBySymbol: companyBySymbol,
      }),
    [actions.data, events.data, companyBySymbol],
  );

  const ipoRows = useMemo(
    () => (ipos.data?.ipos ?? []).map((ipo) => classifyIpoRow(ipo, today)),
    [ipos.data, today],
  );

  const needle = search.trim().toUpperCase();

  const corporateRows = useMemo(() => {
    const filtered = corporate.rows.filter((row) => {
      const kindOk =
        kindFilter === "all"
          ? true
          : kindFilter === "ipo" || kindFilter === "fpo"
            ? false
            : row.kind === kindFilter;
      return (
        kindOk &&
        matchesDateWindow(row.date, today, windowFilter) &&
        (needle === "" || row.searchText.includes(needle))
      );
    });
    if (windowFilter !== "all") {
      return [...filtered].sort((a, b) => {
        if (a.date && b.date && a.date !== b.date) return a.date.localeCompare(b.date);
        if (a.date && !b.date) return -1;
        if (!a.date && b.date) return 1;
        return 0;
      });
    }
    return filtered;
  }, [corporate.rows, kindFilter, windowFilter, needle, today]);

  const ipoRowsFiltered = useMemo(() => {
    const filtered = ipoRows.filter((row) => {
      if (!ipoMatchesKindFilter(row.ipo, kindFilter)) return false;
      const dateForWindow = row.open ?? row.close;
      if (!matchesDateWindow(dateForWindow, today, windowFilter)) return false;
      return needle === "" || row.searchText.includes(needle);
    });
    return [...filtered].sort((a, b) => {
      const aDate = a.open ?? a.close ?? "";
      const bDate = b.open ?? b.close ?? "";
      if (windowFilter !== "all") {
        if (aDate && bDate && aDate !== bDate) return aDate.localeCompare(bDate);
        if (aDate && !bDate) return -1;
        if (!aDate && bDate) return 1;
        return 0;
      }
      return bDate.localeCompare(aDate);
    });
  }, [ipoRows, kindFilter, windowFilter, needle, today]);

  const summary = useMemo(() => {
    const upcoming30 = corporate.rows.filter((row) =>
      matchesDateWindow(row.date, today, "next30"),
    ).length;
    const upcomingBookClosure = corporate.rows.filter(
      (row) => row.kind === "book-closure" && matchesDateWindow(row.date, today, "upcoming"),
    ).length;
    const upcomingAgm = corporate.rows.filter(
      (row) => row.kind === "agm" && matchesDateWindow(row.date, today, "upcoming"),
    ).length;
    const openIssues = ipoRows.filter((row) => row.stage === "open").length;
    const upcomingIssues = ipoRows.filter((row) => row.stage === "upcoming").length;
    return {
      rows: corporate.rows.length,
      upcoming30,
      upcomingBookClosure,
      upcomingAgm,
      openIssues,
      upcomingIssues,
    };
  }, [corporate.rows, ipoRows, today]);

  const eventsFetchedAt = useMemo(() => {
    const list = events.data?.events ?? [];
    let newest: string | null = null;
    for (const event of list) {
      if (event.fetchedAt && (!newest || event.fetchedAt > newest)) newest = event.fetchedAt;
    }
    return newest ?? events.data?.source?.modifiedAt ?? null;
  }, [events.data]);

  const visibleCorporate = corporateRows.slice(0, CROP_ROW_CAP);
  const actionsAvailable = Boolean(actions.data) && !actions.error;
  const eventsAvailable = Boolean(events.data) && !events.error;

  return (
    <div className="stack">
      <Card
        title="Corporate actions & IPO scanner"
        subtitle="Upcoming bonus, cash dividend, right share, AGM/SGM, book closure and issue pipeline from stored data — filters apply to both tables"
      >
        <MiniStats
          items={[
            { label: "Action/event rows", value: summary.rows.toLocaleString() },
            { label: "Upcoming ≤30d", value: summary.upcoming30 },
            { label: "Book closures", value: summary.upcomingBookClosure, hint: "upcoming" },
            { label: "AGM / SGM", value: summary.upcomingAgm, hint: "upcoming" },
            { label: "Issues open", value: summary.openIssues, hint: "per stored dates" },
            { label: "Issues upcoming", value: summary.upcomingIssues },
          ]}
        />

        <div className="filters of-corp-filters">
          <label className="grow">
            <span>Search symbol, company or title</span>
            <input
              type="search"
              value={search}
              placeholder="e.g. NABIL, bonus, AGM"
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label>
            <span>Type</span>
            <select
              value={kindFilter}
              onChange={(event) => setKindFilter(event.target.value as CorporateFilterKind)}
            >
              {CORPORATE_FILTER_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="of-filter-window">
            <span className="of-filter-label">Date window</span>
            <Segmented<DateWindow>
              label="Date window"
              value={windowFilter}
              onChange={setWindowFilter}
              items={DATE_WINDOW_OPTIONS}
            />
          </div>
        </div>

        <p className="muted small" style={{ marginTop: 8 }}>
          Today is <strong>{today}</strong> (Nepal Time). “Upcoming” keeps rows
          dated today or later; “Next 30 days” keeps today through +30 days.
          Undated rows appear only under “All dates”. Window filters use the
          action ex/record/closure date, event date or issue opening date.
        </p>
      </Card>

      <Card
        title="Corporate actions & company events"
        subtitle={`${corporateRows.length} of ${corporate.rows.length} rows match · ${corporate.excludedEvents} announcement/news event row${corporate.excludedEvents === 1 ? "" : "s"} excluded as not corporate actions`}
        footer={
          <>
            Corporate actions come from the stored ledger (unofficial public
            company pages); AGM/SGM, dividend and right-share events come from{" "}
            <code>company-events.csv</code> (ShareSansar company pages). A book
            closure row is added only when an ISO closure date is explicitly
            present in stored fields or event detail — dates are never guessed.
            “Date not stored” rows stay visible under “All dates”.
          </>
        }
      >
        {actions.loading && !actions.data && events.loading && !events.data ? (
          <Spinner label="Loading corporate actions and company events" />
        ) : (
          <div className="of-source-stack">
            {actions.error ? (
              isNotFoundError(actions.error) ? (
                <Notice tone="info">
                  <code>GET /api/corporate-actions/all</code> returned 404 on this
                  API build; corporate-action rows cannot load. Nothing is
                  mocked.{" "}
                  <button type="button" className="linklike" onClick={actions.reload}>
                    Retry
                  </button>
                </Notice>
              ) : (
                <Notice tone="error">
                  Could not load corporate actions: {actions.error}.{" "}
                  <button type="button" className="linklike" onClick={actions.reload}>
                    Try again
                  </button>
                </Notice>
              )
            ) : actions.data ? (
              <div className="of-source-line">
                <SourceLine
                  source="stored corporate-actions ledger (unofficial company pages)"
                  fetchedAt={actions.data.provenance?.fetchedAt ?? null}
                  classification={sourceClassification(actions.data.provenance)}
                >
                  {actions.data.actions.length.toLocaleString()} stored actions
                </SourceLine>
                <DataStateBadge
                  state={actions.data.dataState.state}
                  classification={actions.data.dataState.classification}
                />
              </div>
            ) : (
              <Spinner label="Loading corporate actions" />
            )}

            {events.error ? (
              isNotFoundError(events.error) ? (
                <Notice tone="info">
                  <code>GET /api/company-events</code> returned 404 on this API
                  build; AGM/SGM, dividend-event and book-closure rows from
                  company events cannot load.{" "}
                  <button type="button" className="linklike" onClick={events.reload}>
                    Retry
                  </button>
                </Notice>
              ) : (
                <Notice tone="error">
                  Could not load company events: {events.error}.{" "}
                  <button type="button" className="linklike" onClick={events.reload}>
                    Try again
                  </button>
                </Notice>
              )
            ) : events.data ? (
              events.data.source ? (
                <div className="of-source-line">
                  <SourceLine
                    source="ShareSansar company pages (details pass, company-events.csv)"
                    fetchedAt={eventsFetchedAt}
                    classification="UNVERIFIED"
                  >
                    {events.data.events.length.toLocaleString()} stored event rows
                    {events.data.total !== undefined &&
                    events.data.total > events.data.events.length
                      ? ` · newest ${events.data.events.length.toLocaleString()} of ${events.data.total.toLocaleString()}`
                      : ""}
                  </SourceLine>
                  <DataStateBadge
                    state={events.data.dataState.state}
                    classification={events.data.dataState.classification}
                  />
                </div>
              ) : (
                <Notice tone="info">
                  {events.data.unavailableReason ??
                    "company-events.csv has not been written to the data folder yet. Run the company-details pass to populate AGM/SGM, dividend-event and book-closure rows."}
                </Notice>
              )
            ) : (
              <Spinner label="Loading company events" />
            )}
          </div>
        )}

        {visibleCorporate.length === 0 ? (
          actions.loading || events.loading || (actions.error && events.error) ? null : (
            <EmptyState title="No corporate actions match these filters">
              {actionsAvailable || eventsAvailable
                ? "Widen the type, date window or search to see stored rows. Missing categories are not invented."
                : "Stored corporate-action and event endpoints did not return rows."}
            </EmptyState>
          )
        ) : (
          <>
            <div className="table-scroll tall">
              <table className="table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Symbol</th>
                    <th>Type</th>
                    <th>Details</th>
                    <th className="of-hide-sm">Basis / source</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleCorporate.map((row) => (
                    <tr key={row.id}>
                      <td className="of-nowrap">
                        <strong className="mono">{row.date ?? "—"}</strong>
                        <div className="cell-sub muted tiny">{row.dateLabel}</div>
                      </td>
                      <td>
                        <button
                          type="button"
                          className="linklike"
                          onClick={() => onSelectStock(row.symbol)}
                          title={`Open ${row.symbol} in Stock detail`}
                        >
                          <strong>{row.symbol}</strong>
                        </button>
                        {row.company && (
                          <div className="cell-sub muted tiny">{row.company}</div>
                        )}
                      </td>
                      <td>
                        <Badge tone={kindTone(row.kind)}>{row.typeLabel}</Badge>
                      </td>
                      <td>
                        <strong>{row.title}</strong>
                        {row.detail && (
                          <div className="cell-sub muted small of-wrap">{row.detail}</div>
                        )}
                        {row.notes && (
                          <div className="cell-sub muted tiny">{row.notes}</div>
                        )}
                        {(row.exDate || row.recordDate || row.bookClosureDate) && (
                          <div className="of-date-chips">
                            {row.exDate && (
                              <span className="of-date-chip">Ex {row.exDate}</span>
                            )}
                            {row.recordDate && (
                              <span className="of-date-chip">Record {row.recordDate}</span>
                            )}
                            {row.bookClosureDate && (
                              <span className="of-date-chip">
                                Closure {row.bookClosureDate}
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="of-hide-sm">
                        <span className="muted tiny">{row.basis}</span>
                        {safeHttpUrl(row.sourceUrl) && (
                          <>
                            {" · "}
                            <ExtLink url={row.sourceUrl}>source</ExtLink>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {corporateRows.length > visibleCorporate.length && (
              <p className="muted small" style={{ marginTop: 8 }}>
                Showing the first {visibleCorporate.length.toLocaleString()} of{" "}
                {corporateRows.length.toLocaleString()} matching rows. Narrow the
                filters or search to see the rest.
              </p>
            )}
          </>
        )}
      </Card>

      <Card
        title="IPO / FPO / right issue pipeline"
        subtitle={`${ipoRowsFiltered.length} of ${ipoRows.length} stored issues match · stages derived from stored dates and status`}
        footer={
          <>
            The stored issue list publishes the opening/application date, units
            and status. Closing date, price, allotment date and listing date are
            not published in this feed and are shown as “not stored” — never
            inferred. Stages use today ({today}) in Nepal Time; issues with only
            an opening date 14 days old or less are marked “opened ≤14 days ago”
            rather than assumed open.
          </>
        }
      >
        {ipos.error ? (
          isNotFoundError(ipos.error) ? (
            <Notice tone="info">
              <code>GET /api/ipos</code> returned 404 on this API build; the
              issue pipeline cannot load.{" "}
              <button type="button" className="linklike" onClick={ipos.reload}>
                Retry
              </button>
            </Notice>
          ) : (
            <Notice tone="error">
              Could not load the IPO pipeline: {ipos.error}.{" "}
              <button type="button" className="linklike" onClick={ipos.reload}>
                Try again
              </button>
            </Notice>
          )
        ) : ipos.loading && !ipos.data ? (
          <Spinner label="Loading the issue pipeline" />
        ) : (
          <>
            {ipos.data && (
              <div className="of-source-line">
                <SourceLine
                  source="ShareSansar upcoming/past issue list (unofficial)"
                  fetchedAt={ipos.data.provenance?.fetchedAt ?? null}
                  classification={sourceClassification(ipos.data.provenance)}
                  url={
                    safeHttpUrl(
                      ipos.data.ipos.find((issue) => safeHttpUrl(issue.sourceUrl))?.sourceUrl,
                    ) ?? null
                  }
                >
                  {ipos.data.ipos.length.toLocaleString()} stored issues
                </SourceLine>
                <DataStateBadge
                  state={ipos.data.dataState.state}
                  classification={ipos.data.dataState.classification}
                />
              </div>
            )}
            {ipoRowsFiltered.length === 0 ? (
              <EmptyState
                title={
                  (ipos.data?.ipos.length ?? 0) === 0
                    ? "No public issues stored"
                    : "No issues match these filters"
                }
              >
                {(ipos.data?.ipos.length ?? 0) === 0
                  ? "Run an update / bulk details pass to fetch the issue pipeline. Nothing is mocked."
                  : "Widen the type, date window or search to see stored issues."}
              </EmptyState>
            ) : (
              <div className="table-scroll tall">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Issue</th>
                      <th>Type</th>
                      <th>Open date</th>
                      <th>Close date</th>
                      <th className="of-hide-sm">Allotment / listing</th>
                      <th className="right">Price</th>
                      <th className="right">Units</th>
                      <th>Stored status</th>
                      <th className="of-hide-sm">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ipoRowsFiltered.map((row) => (
                      <IpoTableRow
                        key={row.ipo.id}
                        row={row}
                        onSelectStock={onSelectStock}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Card>

      <details className="of-disclosure">
        <summary>Stored data limits & provenance</summary>
        <div className="of-disclosure-body">
          <ul className="of-unavailable-list">
            <li>
              <strong>Corporate actions:</strong> stored ledger rows only (bonus,
              cash dividend, right share and other stored action types). No live
              exchange corporate-action feed exists here.
            </li>
            <li>
              <strong>AGM/SGM and book closure:</strong> taken from stored
              company events (when the details pass has written them) and from
              any stored closure/book-closure dates. Missing rows are not
              inferred from announcements.
            </li>
            <li>
              <strong>IPO / FPO / right issues:</strong> opening date, units,
              status and notes as stored; closing date, price, allotment date
              and listing date are not published in the source feed.
            </li>
            <li>
              <strong>Source classification:</strong> public pages scraped
              without a reuse licence are stored as UNVERIFIED (unofficial);
              confirm with the issue manager, NEPSE or CDSC before acting.
            </li>
          </ul>
        </div>
      </details>
    </div>
  );
}

function IpoTableRow({
  row,
  onSelectStock,
}: {
  row: IpoScanRow;
  onSelectStock: (symbol: string) => void;
}) {
  const { ipo } = row;
  const notes = issueNotes(ipo);
  const symbol = ipo.symbol ? ipo.symbol.toUpperCase() : null;
  return (
    <tr>
      <td>
        <Badge tone={row.tone}>{row.stageLabel}</Badge>
      </td>
      <td>
        {symbol ? (
          <button
            type="button"
            className="linklike"
            onClick={() => onSelectStock(symbol)}
            title={`Open ${symbol} in Stock detail`}
          >
            <strong>{symbol}</strong>
          </button>
        ) : (
          <strong>{ipo.companyName}</strong>
        )}
        {symbol && <div className="cell-sub muted tiny">{ipo.companyName}</div>}
      </td>
      <td>
        <Badge tone="neutral">{ipoTypeLabel(ipo.type)}</Badge>
      </td>
      <td className="mono of-nowrap">{row.open ?? "not stored"}</td>
      <td className="mono of-nowrap">{row.close ?? "not stored"}</td>
      <td className="of-hide-sm muted small of-nowrap">not stored</td>
      <td className="right of-nowrap">
        {ipo.price === undefined || ipo.price === null ? "not stored" : fixed(ipo.price, 2)}
      </td>
      <td className="right of-nowrap">
        {ipo.units === undefined || ipo.units === null ? "not stored" : fixed(ipo.units, 0)}
      </td>
      <td>
        <span className="muted small">{ipo.status || "unknown"}</span>
      </td>
      <td className="of-hide-sm">
        {notes ? <span className="muted small of-wrap">{notes}</span> : <span className="muted">—</span>}
        {safeHttpUrl(ipo.sourceUrl) && (
          <>
            {" · "}
            <ExtLink url={ipo.sourceUrl}>source</ExtLink>
          </>
        )}
      </td>
    </tr>
  );
}
