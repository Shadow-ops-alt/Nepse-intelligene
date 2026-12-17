import { useMemo, useState } from "react";
import { Card, EmptyState, Notice, Spinner } from "../components/ui";
import type { ApiState } from "../hooks";
import type { MutualFundsResponse } from "../types";
import {
  buildMutualFundRows,
  fixed,
  formatSigned,
  isNotFoundError,
  nprCompact,
} from "../orderflow-intelligence";
import type { IntelligenceOverviewResponse } from "./types";
import { UnavailableDisclosure } from "./parts";

export function InstitutionalPanel({
  funds,
  overview,
}: {
  funds: ApiState<MutualFundsResponse>;
  overview: ApiState<IntelligenceOverviewResponse>;
}) {
  const [query, setQuery] = useState("");
  const rows = useMemo(() => buildMutualFundRows(funds.data?.funds ?? []), [funds.data]);
  const filtered = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return needle === ""
      ? rows
      : rows.filter((row) => row.searchText.includes(needle) || row.symbol.includes(needle));
  }, [rows, query]);

  const contractUnavailable = useMemo(() => {
    const items = overview.data?.unavailable ?? [];
    return items.filter((item) =>
      /holding|promoter|insider|institution|mutual|delivery|ownership|fund/i.test(
        `${item.feature} ${item.reason}`,
      ),
    );
  }, [overview.data]);

  return (
    <div className="stack">
      <Card
        title="Mutual fund NAV scanner"
        subtitle="Stored NAV, close, fund size and premium/discount metrics — NAVs only, no portfolio holdings"
        footer={
          <>
            Stored NAV metrics from <code>/api/mutual-funds</code> (ShareSansar
            mutual-fund NAV table via the bulk import; unofficial, unverified).
            The endpoint exposes only nav, navDaily, navWeekly, navMonthly,
            close, fundSize and premiumDiscountPercent — it has no holdings
            field. Values are shown as stored; “—” means the metric is absent.
          </>
        }
      >
        <div className="filters of-fund-filters">
          <label className="grow">
            <span>Search fund symbol</span>
            <input
              type="search"
              value={query}
              placeholder="e.g. KEF, NIBL"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </div>

        {funds.error ? (
          isNotFoundError(funds.error) ? (
            <Notice tone="info">
              <code>GET /api/mutual-funds</code> returned 404 on this API build;
              mutual-fund NAV rows cannot load. No NAV or holdings values are
              shown or mocked.{" "}
              <button type="button" className="linklike" onClick={funds.reload}>
                Retry
              </button>
            </Notice>
          ) : (
            <Notice tone="error">
              Could not load mutual-fund NAVs: {funds.error}.{" "}
              <button type="button" className="linklike" onClick={funds.reload}>
                Try again
              </button>
            </Notice>
          )
        ) : funds.loading && !funds.data ? (
          <Spinner label="Loading stored mutual-fund NAVs" />
        ) : rows.length === 0 ? (
          <EmptyState title="No mutual-fund NAV rows stored">
            The bulk import writes fund NAV rows into fundamentals snapshots
            and <code>/api/mutual-funds</code> returns those NAV metrics. None
            are stored yet, so nothing is shown or simulated.
          </EmptyState>
        ) : filtered.length === 0 ? (
          <EmptyState title="No funds match this search" />
        ) : (
          <>
            <div className="table-scroll tall">
              <table className="table">
                <thead>
                  <tr>
                    <th>Fund</th>
                    <th className="right">NAV</th>
                    <th className="right of-hide-sm">Daily NAV</th>
                    <th className="right of-hide-sm">Weekly NAV</th>
                    <th className="right of-hide-sm">Monthly NAV</th>
                    <th className="right of-hide-sm">Close</th>
                    <th className="right of-hide-sm">Fund size</th>
                    <th className="right">Prem. / disc.</th>
                    <th>As of</th>
                    <th className="of-hide-sm">Period</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((row) => (
                    <tr key={row.symbol}>
                      <td>
                        <strong className="mono">{row.symbol}</strong>
                      </td>
                      <td className="right">{fixed(row.nav, 2)}</td>
                      <td className="right of-hide-sm">{fixed(row.navDaily, 2)}</td>
                      <td className="right of-hide-sm">{fixed(row.navWeekly, 2)}</td>
                      <td className="right of-hide-sm">{fixed(row.navMonthly, 2)}</td>
                      <td className="right of-hide-sm">{fixed(row.close, 2)}</td>
                      <td className="right of-hide-sm" title={row.fundSize === null ? undefined : `Rs ${row.fundSize.toLocaleString("en-US")}`}>
                        {nprCompact(row.fundSize)}
                      </td>
                      <td
                        className={`right ${
                          row.premiumDiscountPercent === null
                            ? ""
                            : row.premiumDiscountPercent >= 0
                              ? "tone-up"
                              : "tone-down"
                        }`}
                      >
                        {formatSigned(row.premiumDiscountPercent, 2, "%")}
                      </td>
                      <td className="mono small">{row.asOf ? row.asOf.slice(0, 10) : "—"}</td>
                      <td className="of-hide-sm muted small">{row.period ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length > 0 && rows.length !== filtered.length && (
              <p className="muted small" style={{ marginTop: 8 }}>
                Showing {filtered.length} of {rows.length} stored NAV rows.
              </p>
            )}
          </>
        )}
      </Card>

      <Card
        title="Holdings & ownership — not available in the free feed"
        subtitle="What the free sources do not publish is stated plainly, never fabricated"
      >
        <Notice tone="info">
          The free feed publishes mutual-fund <strong>NAVs</strong> but not fund
          portfolio holdings; promoter/insider holdings, institutional ownership
          and delivery percentage are not stored either. Stock risk categories
          that depend on these inputs stay <strong>Unknown</strong> (never
          Low). Nothing on this page estimates or simulates holdings.
        </Notice>

        <ul className="of-unavailable-cards">
          <li>
            <strong>Mutual-fund portfolio holdings</strong>
            <p className="muted small">
              Not in <code>/api/mutual-funds</code> — only NAV, close, fund size
              and premium/discount metrics are stored. Fund holdings are
              published elsewhere only as PDFs and are not parsed here.
            </p>
          </li>
          <li>
            <strong>Promoter & insider holdings</strong>
            <p className="muted small">
              Not stored in the free feed. The{" "}
              <code>promoter-insider</code> risk category in a stock’s
              intelligence detail stays Unknown where no stored input exists.
            </p>
          </li>
          <li>
            <strong>Institutional / FII / mutual-fund ownership by stock</strong>
            <p className="muted small">
              Not stored. The mutual-fund endpoint has no per-stock ownership
              or holdings field, so no “funds holding this stock” list is shown.
            </p>
          </li>
          <li>
            <strong>Delivery % and trade-side client type</strong>
            <p className="muted small">
              Not published in the free feed. Stored EOD candles and floorsheet
              rows have no delivery or aggressor flag, so delivery % and
              cumulative volume delta cannot be derived honestly.
            </p>
          </li>
        </ul>

        {contractUnavailable.length > 0 ? (
          <UnavailableDisclosure
            items={contractUnavailable}
            summary={`Also listed in the intelligence contract unavailable list (${contractUnavailable.length})`}
          />
        ) : overview.error && isNotFoundError(overview.error) ? (
          <p className="muted small" style={{ marginTop: 10 }}>
            <code>/api/intelligence</code> is unavailable on this API build
            (404), so its contract <code>unavailable</code> list cannot be read
            here. The limits above come from the stored free-feed sources.
          </p>
        ) : null}
      </Card>
    </div>
  );
}
