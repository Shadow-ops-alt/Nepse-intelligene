import { formatNumber } from "../api";
import { Badge, Card, Delta } from "../components/ui";
import {
  BasisStrip,
  ImbalanceMeter,
  MarketBreadth,
  Meter,
  PriceVolumePanel,
  PressureBar,
  UnknownBadge,
  UnavailableDisclosure,
} from "./shared";
import {
  PRESSURE_FORMULA,
  PSYCHOLOGY_HINT,
  SMART_MONEY_STATE_HINT,
} from "./labels";
import {
  fmtPlain,
  fmtSigned,
  psychologyTone,
  quadrantLabel,
  quadrantTone,
  smartMoneyStateTone,
  strengthTone,
  warningTone,
} from "./format";
import type { IntelligenceOverviewResponse } from "./types";

export function OverviewTab({
  data,
  onSelectStock,
}: {
  data: IntelligenceOverviewResponse;
  onSelectStock: (symbol: string) => void;
}) {
  const market = data.market;
  const counts: Array<{ label: string; value: number; tone: string }> = [
    { label: "Scanned", value: data.counts.scanned, tone: "neutral" },
    { label: "Strong", value: data.counts.strong, tone: "good" },
    { label: "Watch", value: data.counts.watch, tone: "info" },
    { label: "Risk", value: data.counts.risk, tone: "warn" },
    { label: "Avoid", value: data.counts.avoid, tone: "bad" },
  ];

  return (
    <div className="intel-tab">
      <section className="intel-hero" aria-label="NEPSE AI PRO market read">
        <div className="intel-hero-head">
          <div>
            <span className="intel-eyebrow">NEPSE AI PRO</span>
            <h2 className="intel-hero-title">
              Market read
              {data.latestSession ? ` · EOD ${data.latestSession}` : ""}
            </h2>
            <p className="intel-hero-sub">
              Rule-based read of stored end-of-day prices, volume and
              floorsheet — derived proxies, not a live feed and not advice.
            </p>
          </div>
          <div className="intel-hero-badges">
            <Badge tone="info">EOD</Badge>
            <Badge tone="neutral">Rule-based</Badge>
            <Badge tone="neutral">Not advice</Badge>
          </div>
        </div>

        <div className="intel-hero-grid">
          <div className="intel-hero-index">
            <span className="intel-eyebrow">NEPSE index</span>
            <div className="intel-hero-index-value">
              <strong>{formatNumber(market.index.value, 2)}</strong>
              <Delta value={market.index.changePercent} pill />
            </div>
            <MarketBreadth breadth={market.breadth} />
          </div>
          <div className="intel-hero-scope">
            <span className="intel-eyebrow">Scan coverage</span>
            <p className="intel-hero-scope-line">
              {data.counts.scanned.toLocaleString("en-US")} securities scanned
              from the stored archive.
            </p>
            <p className="intel-muted small">
              Strong ≥ 75 · Watch 55–74 · Risk = distribution/SELL verdict or
              risk ≥ 70 · Avoid otherwise. Thresholds describe rule output,
              not probability of profit.
            </p>
          </div>
        </div>

        <div className="intel-count-strip" aria-label="Scan counts by status">
          {counts.map((item) => (
            <div className={`intel-count intel-tone-${item.tone}`} key={item.label}>
              <span>{item.label}</span>
              <strong>{item.value.toLocaleString("en-US")}</strong>
            </div>
          ))}
        </div>
      </section>

      <BasisStrip basis={data.basis} />

      <div className="intel-overview-grid">
        <Card
          title="EOD pressure proxy"
          subtitle="Buy versus sell pressure from the latest stored session"
        >
          <div className="intel-pressure-card">
            <PressureBar label="Buy pressure" value={market.buyPressure} tone="good" />
            <PressureBar label="Sell pressure" value={market.sellPressure} tone="bad" />
            <div className="intel-pressure-row">
              <div className="intel-pressure-head">
                <span>Order imbalance</span>
                {market.orderImbalance === null ? (
                  <UnknownBadge why="Order imbalance was not computed for this snapshot." />
                ) : (
                  <strong>
                    {fmtSigned(market.orderImbalance, 0)}
                    <small> / ±100</small>
                  </strong>
                )}
              </div>
              <ImbalanceMeter value={market.orderImbalance} />
            </div>
          </div>
          <p className="intel-formula">{PRESSURE_FORMULA}</p>
        </Card>

        <div className="intel-overview-side">
          <Card title="Market mood" subtitle="Rule-based state, not a prediction">
            <div className="intel-mood-grid">
              <div className="intel-mood">
                <span className="intel-eyebrow">Smart money</span>
                <div className="intel-mood-value">
                  {market.smartMoney === "Unknown" ? (
                    <UnknownBadge why="Smart-money state not computed for this snapshot." />
                  ) : (
                    <Badge
                      tone={smartMoneyStateTone(market.smartMoney)}
                      title={SMART_MONEY_STATE_HINT}
                    >
                      {market.smartMoney}
                    </Badge>
                  )}
                </div>
                <p className="intel-muted small">{SMART_MONEY_STATE_HINT}</p>
              </div>
              <div className="intel-mood">
                <span className="intel-eyebrow">Market psychology</span>
                <div className="intel-mood-value">
                  {market.psychology.state === "Unknown" ? (
                    <UnknownBadge why="Psychology state not computed for this snapshot." />
                  ) : (
                    <Badge
                      tone={psychologyTone(market.psychology.state)}
                      title={PSYCHOLOGY_HINT}
                    >
                      {market.psychology.state}
                    </Badge>
                  )}
                  {market.psychology.score !== null && (
                    <span className="intel-muted small">
                      score {market.psychology.score.toFixed(0)}/100
                    </span>
                  )}
                </div>
                <p className="intel-muted small">
                  {market.psychology.label || PSYCHOLOGY_HINT}
                </p>
              </div>
            </div>
          </Card>

          <Card
            title="Price & volume relationship"
            subtitle="5-session price move against volume participation"
          >
            <PriceVolumePanel priceVolume={market.priceVolume} />
          </Card>
        </div>
      </div>

      <Card
        title="Market signals"
        subtitle="Rule-based conditions true in the latest stored snapshot"
      >
        {market.signals.length === 0 ? (
          <p className="intel-muted small">
            No market signal conditions were returned for this snapshot.
          </p>
        ) : (
          <>
            <div className="intel-signal-grid">
              {market.signals.map((signal, index) => (
                <div
                  className={`intel-signal intel-tone-${signal.tone}`}
                  key={`${signal.label}-${index}`}
                  title={signal.detail}
                >
                  <div className="intel-signal-head">
                    <span>{signal.label}</span>
                    <strong>{signal.value}</strong>
                  </div>
                  {signal.detail && <p>{signal.detail}</p>}
                </div>
              ))}
            </div>
            <p className="intel-card-note">
              Tone is a tally of stored rules — not a forecast and not advice.
            </p>
          </>
        )}
      </Card>

      <div className="intel-overview-grid">
        <Card
          title="Early warnings"
          subtitle="Info, warn and risk flags to check before acting"
        >
          {market.earlyWarning.length === 0 ? (
            <p className="intel-muted small">
              No early-warning conditions were flagged for this snapshot.
            </p>
          ) : (
            <ul className="intel-warning-list">
              {market.earlyWarning.map((warning, index) => {
                const tone = warningTone(warning.level);
                return (
                  <li
                    className={`intel-warning intel-tone-${tone}`}
                    key={`${warning.title}-${index}`}
                  >
                    <div className="intel-warning-level">
                      <Badge tone={tone}>
                        {warning.level === "risk"
                          ? "Risk"
                          : warning.level === "warn"
                            ? "Warn"
                            : "Info"}
                      </Badge>
                    </div>
                    <div className="intel-warning-body">
                      <strong>{warning.title}</strong>
                      <p>{warning.detail}</p>
                      {warning.symbols.length > 0 && (
                        <div className="intel-warning-symbols">
                          {warning.symbols.map((symbol) => (
                            <button
                              key={symbol}
                              type="button"
                              className="intel-symbol-chip"
                              onClick={() => onSelectStock(symbol)}
                              title={`Open stock detail for ${symbol}`}
                            >
                              {symbol}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Sector rotation"
          subtitle="Average change, rule-based strength and rotation quadrant"
        >
          {market.sectorRotation.length === 0 ? (
            <p className="intel-muted small">
              No sector rotation data is available for this snapshot.
            </p>
          ) : (
            <div className="intel-sector-grid">
              {market.sectorRotation.map((sector) => (
                <article className="intel-sector" key={sector.name}>
                  <div className="intel-sector-head">
                    <strong title={sector.name}>{sector.name}</strong>
                    {sector.quadrant === "unknown" ? (
                      <UnknownBadge
                        label="Unknown"
                        why="Not enough stored sector data to place a rotation quadrant — left Unknown, not assumed neutral or leading."
                      />
                    ) : (
                      <Badge tone={quadrantTone(sector.quadrant)}>
                        {quadrantLabel(sector.quadrant)}
                      </Badge>
                    )}
                  </div>
                  <div className="intel-sector-meta">
                    <Delta value={sector.avgChange} pill />
                    <span className="intel-muted small">
                      {sector.count} stock{sector.count === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="intel-sector-strength">
                    <div className="row-between">
                      <span className="intel-muted tiny">Strength</span>
                      <strong className="intel-sector-strength-value">
                        {sector.strength.toFixed(0)}
                        <small>/100</small>
                      </strong>
                    </div>
                    <Meter
                      value={sector.strength}
                      tone={strengthTone(sector.strength)}
                      label={`${sector.name} sector strength`}
                    />
                  </div>
                </article>
              ))}
            </div>
          )}
          <p className="intel-card-note">
            Quadrants and strength come from stored sector averages and
            relative strength — descriptive, not a recommendation.{" "}
            {market.breadth.ratio === null
              ? ""
              : `Breadth ratio ${fmtPlain(market.breadth.ratio)}.`}
          </p>
        </Card>
      </div>

      <UnavailableDisclosure unavailable={data.unavailable} />
    </div>
  );
}
