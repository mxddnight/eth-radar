"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { clsChange, formatAsOf, formatCompactUsd, formatEth, formatMillions, formatPct, formatTime, formatTvlEth, formatUsd } from "@/lib/format";
import type { DashboardPayload, MarketPulse, NewsCategory, SourceMeta, Upgrade } from "@/lib/types";

const FILTERS = ["All", "Protocol & Upgrades", "ETFs & Institutions", "L2s & DeFi", "Risks"] as const;
const MARKET_REFRESH_MS = 20_000;
const DASHBOARD_REFRESH_MS = 60_000;

function ethChangeFromUsd(
  tvl: number,
  change7d: number | null,
  ethUsd: number | null,
  ethUsd7dAgo: number | null,
): number | null {
  if (change7d === null || !ethUsd || !ethUsd7dAgo) return null;
  const priorUsd = tvl / (1 + change7d / 100);
  if (!priorUsd) return null;
  const priorEth = priorUsd / ethUsd7dAgo;
  if (!priorEth) return null;
  return (((tvl / ethUsd) - priorEth) / priorEth) * 100;
}

function SourceBadge({ source }: { source: SourceMeta }) {
  return (
    <span className={`badge badge-${source.state}`} title={source.detail}>
      {source.state === "live" ? "Live" : source.state === "cached" ? "Cached" : "Placeholder"} · {source.label}
    </span>
  );
}

function ModuleStamp({ updatedAt }: { updatedAt: string }) {
  return <span className="module-stamp">Last updated {formatTime(updatedAt)}</span>;
}

function AsOf({ date }: { date: string }) {
  return <small className="as-of">as of {formatAsOf(date)}</small>;
}

function Gauge({ value, max, label, tone }: { value: number; max: number; label: string; tone: "good" | "risk" | "neutral" }) {
  const pct = Math.max(0, Math.min(1, value / max));
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="gauge">
      <svg viewBox="0 0 88 88" aria-hidden="true">
        <circle cx="44" cy="44" r={r} className="gauge-track" />
        <circle
          cx="44"
          cy="44"
          r={r}
          className={`gauge-fill ${tone}`}
          strokeDasharray={`${c * pct} ${c}`}
        />
      </svg>
      <div>
        <strong>{label}</strong>
      </div>
    </div>
  );
}

export function Dashboard() {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [activeUpgrade, setActiveUpgrade] = useState("glamsterdam");
  const [l2Unit, setL2Unit] = useState<"usd" | "eth">("usd");
  const marketInFlight = useRef(false);

  const load = useCallback(async (force = false, silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const response = await fetch(force ? "/api/dashboard?refresh=1" : "/api/dashboard", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Refresh failed");
      }
      const payload = (await response.json()) as DashboardPayload;
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadMarket = useCallback(async () => {
    if (marketInFlight.current) return;
    marketInFlight.current = true;
    try {
      const response = await fetch("/api/dashboard?market=1", { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Market refresh failed");
      }
      const payload = (await response.json()) as { updatedAt: string; market: MarketPulse };
      setData((current) => (current ? { ...current, updatedAt: payload.updatedAt, market: payload.market } : current));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Market refresh failed");
    } finally {
      marketInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void load();
    const marketTimer = window.setInterval(() => void loadMarket(), MARKET_REFRESH_MS);
    const dashboardTimer = window.setInterval(() => void load(false, true), DASHBOARD_REFRESH_MS);
    return () => {
      window.clearInterval(marketTimer);
      window.clearInterval(dashboardTimer);
    };
  }, [load, loadMarket]);

  const news = useMemo(() => {
    if (!data) return [];
    if (filter === "All") return data.news.items;
    return data.news.items.filter((item) => item.categories.includes(filter as NewsCategory));
  }, [data, filter]);

  const selectedUpgrade: Upgrade | undefined = data?.upgrades.find((item) => item.id === activeUpgrade) ?? data?.upgrades[0];

  async function copyDigest() {
    if (!data) return;
    await navigator.clipboard.writeText(data.take.digest);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const maxFlow = Math.max(1, ...(data?.etf.days.map((d) => Math.abs(d.net)) ?? [1]));
  const ethUsd = data?.l2.ethUsd ?? data?.market.priceUsd ?? null;
  const ethUsd7dAgo =
    data?.l2.ethUsd7dAgo ??
    (data && Number.isFinite(data.market.change7d) ? data.market.priceUsd / (1 + data.market.change7d / 100) : null);

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Ethereum intelligence</p>
          <h1>ETH Radar</h1>
        </div>
        <div className="top-actions">
          <div className="stamp">
            <span>Last updated</span>
            <strong>{data ? formatTime(data.updatedAt) : "Loading…"}</strong>
          </div>
          <button className="refresh" onClick={() => void load(true)} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {error && (
        <div className="banner">
          <span>{error}. Showing the last successful view when available.</span>
          <button onClick={() => void load(true)}>Retry</button>
        </div>
      )}

      {!data && loading && <div className="loading-card">Pulling live ETH signals…</div>}

      {data && (
        <>
          <section className="pulse" aria-label="Live market pulse">
            <div className="pulse-head">
              <h2>Live Market Pulse</h2>
              <div className="head-meta">
                <span className="module-stamp">Updates every 20s</span>
                <ModuleStamp updatedAt={data.market.updatedAt} />
                <SourceBadge source={data.market.source} />
              </div>
            </div>
            {data.market.source.state !== "live" && (
              <>
                <AsOf date={data.market.updatedAt} />
                <button className="retry" onClick={() => void load(true)}>
                  Retry market feed
                </button>
              </>
            )}
            <div className="pulse-grid">
              <article>
                <span>ETH / USD</span>
                <strong>{formatUsd(data.market.priceUsd)}</strong>
              </article>
              <article>
                <span>24h</span>
                <strong className={clsChange(data.market.change24h)}>{formatPct(data.market.change24h)}</strong>
              </article>
              <article>
                <span>7d</span>
                <strong className={clsChange(data.market.change7d)}>{formatPct(data.market.change7d)}</strong>
              </article>
              <article>
                <span>ETH / BTC</span>
                <strong>{data.market.ethBtc.toFixed(5)}</strong>
              </article>
              <article>
                <span>Market cap</span>
                <strong>{formatCompactUsd(data.market.marketCap)}</strong>
              </article>
              <article>
                <span>24h volume</span>
                <strong>{formatCompactUsd(data.market.volume24h)}</strong>
              </article>
            </div>
          </section>

          <section className="card take">
            <div className="section-head">
              <div>
                <p className="eyebrow">Executive summary</p>
                <h2>Today&apos;s Take</h2>
              </div>
              <div className="head-meta">
                <ModuleStamp updatedAt={data.take.updatedAt} />
                <SourceBadge source={data.take.source} />
                <button className="copy" onClick={() => void copyDigest()}>
                  {copied ? "Copied" : "Copy Digest"}
                </button>
              </div>
            </div>
            <div className="take-grid">
              {data.take.catalysts.map((item, index) => (
                <a key={item.title} className="catalyst" href={item.href} target="_blank" rel="noopener noreferrer">
                  <span>Catalyst {index + 1}</span>
                  <strong>{item.title}</strong>
                  <p>{item.summary}</p>
                  <em>{item.source}</em>
                </a>
              ))}
              <a className="risk" href={data.take.risk.href} target="_blank" rel="noopener noreferrer">
                <span>Risk to Watch</span>
                <strong>{data.take.risk.title}</strong>
                <p>{data.take.risk.summary}</p>
                <em>{data.take.risk.source}</em>
              </a>
            </div>
          </section>

          <div className="split">
            <section className="card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">U.S. spot products</p>
                  <h2>Spot ETH ETF Flows</h2>
                </div>
                <div className="head-meta">
                  <ModuleStamp updatedAt={data.etf.updatedAt} />
                  <SourceBadge source={data.etf.source} />
                </div>
              </div>
              {data.etf.source.state !== "live" && (
                <button className="retry" onClick={() => void load(true)}>
                  Retry ETF feed
                </button>
              )}
              <div className="stat-row">
                <article>
                  <span>Daily net {data.etf.dailyDate ? formatAsOf(data.etf.dailyDate) : ""}</span>
                  <strong className={clsChange(data.etf.dailyNet ?? 0)}>{formatMillions(data.etf.dailyNet)}</strong>
                </article>
                <article>
                  <span>7-day net</span>
                  <strong className={clsChange(data.etf.sevenDayNet)}>{formatMillions(data.etf.sevenDayNet)}</strong>
                </article>
                <article>
                  <span>Cumulative inflows</span>
                  <strong>{data.etf.cumulative === null ? "—" : formatMillions(data.etf.cumulative).replace("+", "")}</strong>
                  <AsOf date={data.etf.issuerCumulativeAsOf} />
                </article>
              </div>
              <div className="bars" role="img" aria-label="Daily ETF net flows">
                {data.etf.days.map((day) => (
                  <div key={day.date} className="bar-col">
                    <div className="bar-track">
                      <div
                        className={`bar ${day.net >= 0 ? "in" : "out"}`}
                        style={{ height: `${Math.max(8, (Math.abs(day.net) / maxFlow) * 100)}%` }}
                        title={`${day.date}: ${formatMillions(day.net)}`}
                      />
                    </div>
                    <span>{day.date.slice(5)}</span>
                  </div>
                ))}
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Issuer</th>
                      <th>Daily</th>
                      <th>7d</th>
                      <th>Cumulative</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.etf.issuers.map((row) => (
                      <tr key={row.ticker}>
                        <td>
                          <strong>{row.ticker}</strong>
                          <small>
                            {row.issuer} · {row.name}
                          </small>
                        </td>
                        <td className={clsChange(row.daily ?? 0)}>{formatMillions(row.daily)}</td>
                        <td className={clsChange(row.sevenDay)}>{formatMillions(row.sevenDay)}</td>
                        <td>
                          {row.cumulative === null ? "—" : formatMillions(row.cumulative).replace("+", "")}
                          {row.cumulative !== null && <AsOf date={data.etf.issuerCumulativeAsOf} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Proof of stake</p>
                  <h2>Staking & Supply Lockup</h2>
                </div>
                <div className="head-meta">
                  <ModuleStamp updatedAt={data.staking.updatedAt} />
                  <SourceBadge source={data.staking.source} />
                </div>
              </div>
              <AsOf date={data.staking.asOf} />
              {data.staking.source.state !== "live" && (
                <button className="retry" onClick={() => void load(true)}>
                  Retry staking feed
                </button>
              )}
              <div className="gauge-row">
                <Gauge value={data.staking.stakedPct} max={50} label={`${data.staking.stakedPct.toFixed(1)}% staked`} tone="good" />
                <Gauge
                  value={data.staking.exitQueueEth}
                  max={Math.max(data.staking.exitQueueEth, data.staking.entryQueueEth, 1)}
                  label={`Exit ${formatEth(data.staking.exitQueueEth)}`}
                  tone="risk"
                />
                <Gauge
                  value={Math.max(data.staking.netIssuance24h, 0)}
                  max={Math.max(Math.abs(data.staking.netIssuance24h), 4000)}
                  label={`Issuance ${formatEth(data.staking.netIssuance24h)}`}
                  tone="neutral"
                />
              </div>
              <div className="stat-row">
                <article>
                  <span>Total ETH staked</span>
                  <strong>{formatEth(data.staking.stakedEth)}</strong>
                </article>
                <article>
                  <span>Entry queue</span>
                  <strong>{formatEth(data.staking.entryQueueEth)}</strong>
                  <small>{data.staking.entryWaitDays.toFixed(1)}d wait</small>
                </article>
                <article>
                  <span>Exit queue</span>
                  <strong>{formatEth(data.staking.exitQueueEth)}</strong>
                  <small>{data.staking.exitWaitDays.toFixed(1)}d wait</small>
                </article>
              </div>
              <p className="note">
                Queue trend: <strong>{data.staking.queueTrend.replace("-", " ")}</strong>
                {data.staking.exitQueue7dAgo !== null && (
                  <> · exit queue 7d ago {formatEth(data.staking.exitQueue7dAgo)}</>
                )}
                . 24h burn {formatEth(data.staking.burn24h)}; supply change {formatEth(data.staking.issuance24h)}.
              </p>
            </section>
          </div>

          <section className="card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Protocol path</p>
                <h2>Upgrade Roadmap</h2>
              </div>
              <ModuleStamp updatedAt={data.updatedAt} />
            </div>
            <AsOf date={data.updatedAt} />
            <div className="timeline" role="tablist" aria-label="Ethereum upgrades">
              {data.upgrades.map((upgrade) => (
                <button
                  key={upgrade.id}
                  role="tab"
                  aria-selected={selectedUpgrade?.id === upgrade.id}
                  className={selectedUpgrade?.id === upgrade.id ? "active" : ""}
                  onClick={() => setActiveUpgrade(upgrade.id)}
                >
                  <span className={`status status-${upgrade.status.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`}>{upgrade.status}</span>
                  <strong>{upgrade.name}</strong>
                  <small>{upgrade.window}</small>
                </button>
              ))}
            </div>
            {selectedUpgrade && (
              <div className="upgrade-detail">
                <p>{selectedUpgrade.summary}</p>
                <div className="eip-row">
                  {selectedUpgrade.eips.map((eip) => (
                    <span key={eip}>{eip}</span>
                  ))}
                </div>
                <p className="bullish">
                  <strong>Why it is bullish for ETH. </strong>
                  {selectedUpgrade.bullish}
                </p>
                <a href={selectedUpgrade.href} target="_blank" rel="noopener noreferrer">
                  Open source brief
                </a>
              </div>
            )}
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Execution demand</p>
                <h2>Layer-2 & Tokenization</h2>
              </div>
              <div className="head-meta">
                <ModuleStamp updatedAt={data.l2.updatedAt} />
                <SourceBadge source={data.l2.source} />
              </div>
            </div>
            {data.l2.source.state !== "live" && <AsOf date={data.l2.updatedAt} />}
            {data.l2.source.state !== "live" && (
                <button className="retry" onClick={() => void load(true)}>
                Retry L2 feed
              </button>
            )}
            <div className="unit-toggle" role="group" aria-label="L2 TVL unit">
              <button type="button" className={l2Unit === "usd" ? "active" : ""} onClick={() => setL2Unit("usd")}>
                USD
              </button>
              <button type="button" className={l2Unit === "eth" ? "active" : ""} onClick={() => setL2Unit("eth")}>
                ETH
              </button>
            </div>
            <p className="note">
              {l2Unit === "usd"
                ? "USD TVL moves with both deposits and the ETH price."
                : "ETH TVL divides DefiLlama USD TVL by the ETH price, so a price move alone does not look like an inflow."}
              {ethUsd ? ` ETH price used: ${formatUsd(ethUsd)}.` : " ETH price unavailable, so ETH figures are blank."}
            </p>
            <div className="table-wrap">
              <table className="l2-table">
                <thead>
                  <tr>
                    <th>Network</th>
                    <th>TVL</th>
                    <th>7d</th>
                    <th>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data.l2.rows.map((row) => {
                    const tvlEth = row.tvlEth ?? (ethUsd ? row.tvl / ethUsd : null);
                    const change =
                      l2Unit === "usd"
                        ? row.change7d
                        : (row.change7dEth ?? ethChangeFromUsd(row.tvl, row.change7d, ethUsd, ethUsd7dAgo));
                    return (
                      <tr key={row.name}>
                        <td>{row.name}</td>
                        <td>{l2Unit === "usd" ? formatCompactUsd(row.tvl) : formatTvlEth(tvlEth)}</td>
                        <td className={clsChange(change ?? 0)}>{change === null ? "—" : formatPct(change)}</td>
                        <td>
                          <div className="share">
                            <span className="share-track" aria-hidden="true">
                              <i style={{ width: `${Math.max(6, row.share)}%` }} />
                            </span>
                            <span>{row.share.toFixed(1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="rwa">
              <strong>RWA / tokenization momentum</strong>
              <p>
                Ethereum RWA TVL is{" "}
                {l2Unit === "usd"
                  ? formatCompactUsd(data.l2.rwa.tvl)
                  : formatTvlEth(ethUsd ? data.l2.rwa.tvl / ethUsd : null)}
                . {data.l2.rwa.changeHint} Leaders:{" "}
                {data.l2.rwa.leaders
                  .map((item) =>
                    l2Unit === "usd"
                      ? `${item.name} (${formatCompactUsd(item.tvl)})`
                      : `${item.name} (${formatTvlEth(ethUsd ? item.tvl / ethUsd : null)})`,
                  )
                  .join(" · ")}
                .
              </p>
            </div>
          </section>

          <section className="card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Curated tape</p>
                <h2>ETH News & Voices</h2>
              </div>
              <div className="head-meta">
                <ModuleStamp updatedAt={data.news.updatedAt} />
                <SourceBadge source={data.news.source} />
              </div>
            </div>
            {data.news.failedSources.length > 0 && (
              <div className="banner slim">
                <span>Some feeds missed: {data.news.failedSources.join(", ")}.</span>
                <button onClick={() => void load(true)}>Retry</button>
              </div>
            )}
            <div className="pills">
              {FILTERS.map((item) => (
                <button key={item} className={filter === item ? "active" : ""} onClick={() => setFilter(item)}>
                  {item}
                </button>
              ))}
            </div>
            <div className="news-list">
              {news.length === 0 && (
                <div className="empty">
                  <p>No items in this filter right now.</p>
                  <button onClick={() => setFilter("All")}>Show all</button>
                </div>
              )}
              {news.map((item) => (
                <a key={item.id} className="news-item" href={item.href} target="_blank" rel="noopener noreferrer">
                  <span className="src">{item.source}</span>
                  <strong>{item.headline}</strong>
                </a>
              ))}
            </div>
          </section>

          <footer className="site-footer">
            Data: CoinGecko, DefiLlama, Farside, validatorqueue.com, ultrasound.money. News links go to original publishers.
          </footer>
        </>
      )}
    </div>
  );
}
