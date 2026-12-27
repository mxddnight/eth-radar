"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clsChange,
  formatAsOf,
  formatCompactUsd,
  formatEth,
  formatMillions,
  formatPct,
  formatSol,
  formatTime,
  formatTps,
  formatTvlEth,
  formatUsd,
} from "@/lib/format";
import type {
  AssetId,
  DashboardPayload,
  EthDashboardPayload,
  GexHeatmap,
  GoldMarket,
  GoldRatios,
  MarketPulse,
  NewsCategory,
  SolDashboardPayload,
  SourceMeta,
  StructureRead,
  TimeframeRead,
  Upgrade,
} from "@/lib/types";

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
  return ((tvl / ethUsd - priorEth) / priorEth) * 100;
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
        <circle cx="44" cy="44" r={r} className={`gauge-fill ${tone}`} strokeDasharray={`${c * pct} ${c}`} />
      </svg>
      <div>
        <strong>{label}</strong>
      </div>
    </div>
  );
}

function formatLevel(value: number | null): string {
  if (value === null || Number.isNaN(value)) return "—";
  return formatUsd(value, 2);
}

function TimeframeCard({ read }: { read: TimeframeRead }) {
  return (
    <article className="tf-card">
      <div className="tf-head">
        <strong>{read.timeframe === "1D" ? "Daily" : "4H"}</strong>
        <span>Closed {formatTime(read.closedAt)}</span>
      </div>
      <div className="stat-row tf-stats">
        <article>
          <span>Regime</span>
          <strong>{read.regime}</strong>
          <small>ADX {read.adx.toFixed(1)}</small>
        </article>
        <article>
          <span>Bias</span>
          <strong className={read.bias === "Bullish" ? "up" : read.bias === "Bearish" ? "down" : "flat"}>{read.bias}</strong>
          <small>vs 200 EMA {formatLevel(read.ema200)}</small>
        </article>
        <article>
          <span>ATR(14)</span>
          <strong>{read.atrPct.toFixed(2)}%</strong>
          <small>of price</small>
        </article>
      </div>
      <div className="level-grid">
        <div>
          <span>Prior day high</span>
          <strong>{formatLevel(read.levels.priorDayHigh)}</strong>
        </div>
        <div>
          <span>Prior day low</span>
          <strong>{formatLevel(read.levels.priorDayLow)}</strong>
        </div>
        <div>
          <span>Prior week high</span>
          <strong>{formatLevel(read.levels.priorWeekHigh)}</strong>
        </div>
        <div>
          <span>Prior week low</span>
          <strong>{formatLevel(read.levels.priorWeekLow)}</strong>
        </div>
        <div>
          <span>AVWAP swing low</span>
          <strong>{formatLevel(read.levels.avwapSwingLow)}</strong>
        </div>
        <div>
          <span>AVWAP swing high</span>
          <strong>{formatLevel(read.levels.avwapSwingHigh)}</strong>
        </div>
      </div>
      <p className="note">
        Setup A: <strong>{read.setupLabel}</strong>
        {read.levels.lastSwingHigh !== null && read.levels.lastSwingLow !== null
          ? ` · last swing ${formatLevel(read.levels.lastSwingLow)} / ${formatLevel(read.levels.lastSwingHigh)}`
          : ""}
      </p>
    </article>
  );
}

function formatExpiry(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(parsed);
}

const GEX_STALE_MS = 5 * 60 * 1000;
const GEX_VIEWS = [
  { id: "total", label: "Total" },
  { id: "callsPuts", label: "Calls vs Puts" },
  { id: "naive", label: "Naive net" },
] as const;
type GexView = (typeof GEX_VIEWS)[number]["id"];

function heatColor(value: number, maxAbs: number): string {
  if (!maxAbs || !value) return "rgba(255, 255, 255, 0.03)";
  const t = Math.max(-1, Math.min(1, value / maxAbs));
  if (t >= 0) return `rgba(62, 224, 162, ${0.14 + 0.76 * t})`;
  return `rgba(255, 107, 125, ${0.14 + 0.76 * -t})`;
}

function totalHeat(value: number, max: number): string {
  if (!max || value <= 0) return "rgba(255, 255, 255, 0.03)";
  const t = Math.max(0, Math.min(1, value / max));
  return `rgba(139, 124, 255, ${0.12 + 0.78 * t})`;
}

function isGexStale(asOf: string): boolean {
  const fetchedAt = Date.parse(asOf);
  return Number.isFinite(fetchedAt) && Date.now() - fetchedAt > GEX_STALE_MS;
}

function flipInsertIndex(strikes: number[], flip: number | null): number | null {
  if (flip === null || strikes.length === 0) return null;
  const exact = strikes.indexOf(flip);
  if (exact >= 0) return exact;
  const below = strikes.findIndex((strike) => strike < flip);
  return below === -1 ? strikes.length : below;
}

function GexModule({ gex, onRetry }: { gex: GexHeatmap; onRetry: () => void }) {
  const [view, setView] = useState<GexView>("total");
  const [, setStaleTick] = useState(0);
  const cellMap = new Map(gex.cells.map((cell) => [`${cell.strike}|${cell.expiry}`, cell]));
  const nearestStrike =
    gex.strikes.length === 0
      ? null
      : gex.strikes.reduce((best, strike) => (Math.abs(strike - gex.spot) < Math.abs(best - gex.spot) ? strike : best));
  const stale = gex.cells.length > 0 && isGexStale(gex.asOf);
  const flipAt = flipInsertIndex(gex.strikes, gex.flip);
  const maxTotal = Math.max(1, ...gex.cells.map((cell) => cell.callGex + cell.putGex));
  const maxNaive = Math.max(1, ...gex.cells.map((cell) => Math.abs(cell.callGex - cell.putGex)));
  const maxSide = Math.max(1, ...gex.cells.flatMap((cell) => [cell.callGex, cell.putGex]));

  useEffect(() => {
    const timer = window.setInterval(() => setStaleTick((tick) => tick + 1), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  function cellValue(strike: number, expiry: string): { call: number; put: number; total: number; naive: number } {
    const cell = cellMap.get(`${strike}|${expiry}`);
    const call = cell?.callGex ?? 0;
    const put = cell?.putGex ?? 0;
    return { call, put, total: call + put, naive: call - put };
  }

  function renderFlipRow() {
    if (gex.flip === null) return null;
    return (
      <tr key="gex-flip" className="gex-flip">
        <th scope="row">
          flip
          <small>{formatUsd(gex.flip, 0)}</small>
        </th>
        <td colSpan={gex.expiries.length + 1}>
          <span className="gex-flip-line" />
        </td>
      </tr>
    );
  }

  return (
    <section className="card">
      <div className="section-head">
        <div>
          <p className="eyebrow">Options gamma</p>
          <h2>GEX Heat Map</h2>
        </div>
        <div className="head-meta">
          {gex.spot > 0 ? <strong className="gex-spot-print">{formatUsd(gex.spot)}</strong> : null}
          <span className="module-stamp">as of {gex.asOf ? formatTime(gex.asOf) : "—"}</span>
          <span className="module-stamp">{gex.spotSource}</span>
          {stale ? <span className="badge badge-stale">STALE</span> : null}
        </div>
      </div>
      {gex.cells.length === 0 ? (
        <div className="empty">
          <p>No live ETH options heat map is available. Placeholder gamma is not shown.</p>
          <button className="retry" onClick={onRetry}>
            Retry GEX feed
          </button>
        </div>
      ) : (
        <>
          <div className="stat-row gex-stats">
            <article>
              <span>Call wall</span>
              <strong>{formatUsd(gex.callWall, 0)}</strong>
              <small>largest call gamma strike</small>
            </article>
            <article>
              <span>Put wall</span>
              <strong>{formatUsd(gex.putWall, 0)}</strong>
              <small>largest put gamma strike</small>
            </article>
            <article>
              <span>Gamma flip</span>
              <strong>{gex.flip === null ? "—" : formatUsd(gex.flip, 0)}</strong>
              <small>naive net zero cross</small>
            </article>
            <article>
              <span>Total OI (ETH)</span>
              <strong>{gex.oiTotal.toLocaleString("en-US", { maximumFractionDigits: 0 })}</strong>
              <small>ETH contracts</small>
            </article>
          </div>
          <div className="unit-toggle gex-toggle" role="group" aria-label="GEX view">
            {GEX_VIEWS.map((item) => (
              <button key={item.id} type="button" className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}>
                {item.label}
              </button>
            ))}
          </div>
          {view === "naive" ? <p className="gex-note">{gex.note}</p> : null}
          {gex.sinceExpiry ? <div className="banner slim gex-expiry-banner">{gex.sinceExpiry}</div> : null}
          {view === "naive" ? (
            <div className="gex-legend" aria-hidden="true">
              <span>Put gamma</span>
              <i className="gex-legend-bar" />
              <span>Call gamma</span>
            </div>
          ) : view === "callsPuts" ? (
            <div className="gex-legend" aria-hidden="true">
              <span>Puts</span>
              <i className="gex-legend-bar gex-legend-puts" />
              <span>Calls</span>
              <i className="gex-legend-bar gex-legend-calls" />
            </div>
          ) : (
            <div className="gex-legend" aria-hidden="true">
              <span>Lower total</span>
              <i className="gex-legend-bar gex-legend-total" />
              <span>Higher total</span>
            </div>
          )}
          <div className="gex-wrap">
            <table className="gex-table">
              <thead>
                <tr>
                  <th>Strike</th>
                  {gex.expiries.map((expiry) => (
                    <th key={expiry}>{formatExpiry(expiry)}</th>
                  ))}
                  <th>{view === "naive" ? "Net" : view === "callsPuts" ? "C / P" : "Total"}</th>
                </tr>
              </thead>
              <tbody>
                {gex.strikes.flatMap((strike, index) => {
                  const rows = [];
                  if (flipAt === index) rows.push(renderFlipRow());
                  const totals = gex.expiries.reduce(
                    (sum, expiry) => {
                      const cell = cellValue(strike, expiry);
                      return {
                        call: sum.call + cell.call,
                        put: sum.put + cell.put,
                        total: sum.total + cell.total,
                        naive: sum.naive + cell.naive,
                      };
                    },
                    { call: 0, put: 0, total: 0, naive: 0 },
                  );
                  rows.push(
                    <tr key={strike} className={strike === nearestStrike ? "gex-spot" : undefined}>
                      <th scope="row">
                        {formatUsd(strike, 0)}
                        {strike === nearestStrike ? <small>spot</small> : null}
                      </th>
                      {gex.expiries.map((expiry) => {
                        const cell = cellValue(strike, expiry);
                        if (view === "callsPuts") {
                          return (
                            <td
                              key={expiry}
                              className="gex-split"
                              title={`${formatUsd(strike, 0)} · ${expiry}: calls ${formatCompactUsd(cell.call)} · puts ${formatCompactUsd(cell.put)}`}
                            >
                              <span style={{ background: totalHeat(cell.call, maxSide) }}>C {cell.call === 0 ? "·" : formatCompactUsd(cell.call)}</span>
                              <span style={{ background: heatColor(-cell.put, maxSide) }}>P {cell.put === 0 ? "·" : formatCompactUsd(cell.put)}</span>
                            </td>
                          );
                        }
                        const value = view === "naive" ? cell.naive : cell.total;
                        return (
                          <td
                            key={expiry}
                            style={{ background: view === "naive" ? heatColor(value, maxNaive) : totalHeat(value, maxTotal) }}
                            title={`${formatUsd(strike, 0)} · ${expiry}: ${formatCompactUsd(value)}`}
                          >
                            {value === 0 ? "·" : formatCompactUsd(value)}
                          </td>
                        );
                      })}
                      {view === "callsPuts" ? (
                        <td className="gex-split">
                          <span>C {formatCompactUsd(totals.call)}</span>
                          <span>P {formatCompactUsd(totals.put)}</span>
                        </td>
                      ) : (
                        <td className={view === "naive" ? clsChange(totals.naive) : undefined}>
                          {formatCompactUsd(view === "naive" ? totals.naive : totals.total)}
                        </td>
                      )}
                    </tr>,
                  );
                  return rows;
                })}
                {flipAt === gex.strikes.length ? renderFlipRow() : null}
              </tbody>
            </table>
          </div>
          <p className="structure-foot">GEX heat map, not financial advice. As of {formatTime(gex.asOf)}.</p>
        </>
      )}
    </section>
  );
}

function StructureModule({
  structure,
  onRetry,
}: {
  structure: StructureRead;
  onRetry: () => void;
}) {
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <p className="eyebrow">Closed-candle map</p>
          <h2>Structure Read</h2>
        </div>
        <div className="head-meta">
          <ModuleStamp updatedAt={structure.updatedAt} />
          <SourceBadge source={structure.source} />
        </div>
      </div>
      {structure.source.state !== "live" && (
        <>
          <AsOf date={structure.updatedAt} />
          <button className="retry" onClick={onRetry}>
            Retry structure feed
          </button>
        </>
      )}
      <div className="split structure-split">
        <TimeframeCard read={structure.daily} />
        <TimeframeCard read={structure.h4} />
      </div>
      <p className="structure-foot">Structure read, not financial advice.</p>
    </section>
  );
}

export function Dashboard() {
  const [asset, setAsset] = useState<AssetId>("eth");
  const [books, setBooks] = useState<Partial<Record<AssetId, DashboardPayload>>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("All");
  const [activeUpgrade, setActiveUpgrade] = useState("glamsterdam");
  const [l2Unit, setL2Unit] = useState<"usd" | "eth">("usd");
  const marketInFlight = useRef(false);
  const assetRef = useRef<AssetId>("eth");
  assetRef.current = asset;

  const data = books[asset] ?? null;

  const load = useCallback(async (nextAsset: AssetId, force = false, silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ asset: nextAsset });
      if (force) params.set("refresh", "1");
      const response = await fetch(`/api/dashboard?${params.toString()}`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Refresh failed");
      }
      const payload = (await response.json()) as DashboardPayload;
      setBooks((current) => ({ ...current, [payload.asset]: payload }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const loadMarket = useCallback(async () => {
    if (marketInFlight.current) return;
    marketInFlight.current = true;
    const nextAsset = assetRef.current;
    try {
      const response = await fetch(`/api/dashboard?market=1&asset=${nextAsset}`, { cache: "no-store" });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || "Market refresh failed");
      }
      const payload = (await response.json()) as {
        updatedAt: string;
        market: MarketPulse | GoldMarket;
        ratios?: GoldRatios;
      };
      setBooks((current) => {
        const existing = current[nextAsset];
        if (!existing) return current;
        if (existing.asset === "gold") {
          return {
            ...current,
            gold: {
              ...existing,
              updatedAt: payload.updatedAt,
              market: payload.market as GoldMarket,
              ratios: payload.ratios ?? existing.ratios,
            },
          };
        }
        return {
          ...current,
          [nextAsset]: { ...existing, updatedAt: payload.updatedAt, market: payload.market as MarketPulse },
        };
      });
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Market refresh failed");
    } finally {
      marketInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    void load(asset);
    const marketTimer = window.setInterval(() => void loadMarket(), MARKET_REFRESH_MS);
    const dashboardTimer = window.setInterval(() => void load(assetRef.current, false, true), DASHBOARD_REFRESH_MS);
    return () => {
      window.clearInterval(marketTimer);
      window.clearInterval(dashboardTimer);
    };
  }, [asset, load, loadMarket]);

  const news = useMemo(() => {
    if (!data || data.asset === "gold") return [];
    if (filter === "All") return data.news.items;
    return data.news.items.filter((item) => item.categories.includes(filter as NewsCategory));
  }, [data, filter]);

  const ethData = data?.asset === "eth" ? data : null;
  const solData = data?.asset === "sol" ? data : null;
  const goldData = data?.asset === "gold" ? data : null;
  const coinData = ethData ?? solData;
  const selectedUpgrade: Upgrade | undefined =
    ethData?.upgrades.find((item) => item.id === activeUpgrade) ?? ethData?.upgrades[0];

  async function copyDigest() {
    if (!coinData) return;
    await navigator.clipboard.writeText(coinData.take.digest);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  }

  const maxFlow = Math.max(1, ...(coinData?.etf.days.map((d) => Math.abs(d.net)) ?? [1]));
  const ethUsd = ethData?.l2.ethUsd ?? ethData?.market.priceUsd ?? null;
  const ethUsd7dAgo =
    ethData?.l2.ethUsd7dAgo ??
    (ethData && Number.isFinite(ethData.market.change7d)
      ? ethData.market.priceUsd / (1 + ethData.market.change7d / 100)
      : null);
  const symbol = asset === "sol" ? "SOL" : asset === "gold" ? "GOLD" : "ETH";

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">
            {asset === "sol" ? "Solana intelligence" : asset === "gold" ? "Gold intelligence" : "Ethereum intelligence"}
          </p>
          <h1>{asset === "sol" ? "SOL Radar" : asset === "gold" ? "GOLD Radar" : "ETH Radar"}</h1>
          <div className="coin-switch" role="group" aria-label="Coin switch">
            <button type="button" className={asset === "eth" ? "active" : ""} onClick={() => setAsset("eth")}>
              ETH
            </button>
            <button type="button" className={asset === "sol" ? "active" : ""} onClick={() => setAsset("sol")}>
              SOL
            </button>
            <button type="button" className={asset === "gold" ? "active" : ""} onClick={() => setAsset("gold")}>
              GOLD
            </button>
          </div>
        </div>
        <div className="top-actions">
          <div className="stamp">
            <span>Last updated</span>
            <strong>{data ? formatTime(data.updatedAt) : "Loading…"}</strong>
          </div>
          <button className="refresh" onClick={() => void load(asset, true)} disabled={loading}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </header>

      {error && (
        <div className="banner">
          <span>{error}. Showing the last successful view when available.</span>
          <button onClick={() => void load(asset, true)}>Retry</button>
        </div>
      )}

      {!data && loading && <div className="loading-card">Pulling live {symbol} signals…</div>}

      {goldData && (
        <>
          <section className="pulse" aria-label="Gold market pulse">
            <div className="pulse-head">
              <h2>Market Pulse</h2>
              <div className="head-meta">
                <span className="module-stamp">{goldData.market.cadence}</span>
                <ModuleStamp updatedAt={goldData.market.updatedAt} />
                <SourceBadge source={goldData.market.source} />
              </div>
            </div>
            {goldData.market.source.state !== "live" && (
              <>
                <AsOf date={goldData.market.asOf} />
                <button className="retry" onClick={() => void load("gold", true)}>
                  Retry market feed
                </button>
              </>
            )}
            <div className="pulse-grid gold-pulse">
              <article>
                <span>
                  XAU / USD{" "}
                  {goldData.market.delayed ? (
                    <em className="delayed-tag">{goldData.market.delayLabel ?? "Delayed"}</em>
                  ) : null}
                </span>
                <strong>{formatUsd(goldData.market.priceUsd)}</strong>
                <small>
                  {goldData.market.session
                    ? `LBMA ${goldData.market.session} · as of ${formatAsOf(goldData.market.asOf)}`
                    : `Gold API · quote ${formatTime(goldData.market.asOf)}`}
                </small>
              </article>
              <article>
                <span>24h</span>
                <strong className={clsChange(goldData.market.change24h)}>{formatPct(goldData.market.change24h)}</strong>
              </article>
              <article>
                <span>7d</span>
                <strong className={clsChange(goldData.market.change7d)}>{formatPct(goldData.market.change7d)}</strong>
              </article>
              <article>
                <span>Vs 52-week high</span>
                <strong className={clsChange(goldData.market.distHigh52wPct)}>
                  {formatPct(goldData.market.distHigh52wPct)}
                </strong>
                <small>{formatUsd(goldData.market.high52w)}</small>
              </article>
              <article>
                <span>Vs 52-week low</span>
                <strong className={clsChange(goldData.market.distLow52wPct)}>
                  {formatPct(goldData.market.distLow52wPct)}
                </strong>
                <small>{formatUsd(goldData.market.low52w)}</small>
              </article>
            </div>
          </section>

          <StructureModule structure={goldData.structure} onRetry={() => void load("gold", true)} />

          <div className="split">
            <section className="card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Cross-asset</p>
                  <h2>Gold Ratios</h2>
                </div>
                <div className="head-meta">
                  <ModuleStamp updatedAt={goldData.ratios.updatedAt} />
                  <SourceBadge source={goldData.ratios.source} />
                </div>
              </div>
              {goldData.ratios.source.state !== "live" && (
                <>
                  <AsOf date={goldData.ratios.updatedAt} />
                  <button className="retry" onClick={() => void load("gold", true)}>
                    Retry ratio feed
                  </button>
                </>
              )}
              <div className="stat-row">
                <article>
                  <span>BTC / gold</span>
                  <strong>{goldData.ratios.btcGold.toFixed(3)}</strong>
                  <small>BTC {formatUsd(goldData.ratios.btcUsd)}</small>
                </article>
                <article>
                  <span>ETH / gold</span>
                  <strong>{goldData.ratios.ethGold.toFixed(4)}</strong>
                  <small>ETH {formatUsd(goldData.ratios.ethUsd)}</small>
                </article>
                <article>
                  <span>SOL / gold</span>
                  <strong>{goldData.ratios.solGold.toFixed(5)}</strong>
                  <small>SOL {formatUsd(goldData.ratios.solUsd)}</small>
                </article>
              </div>
              <p className="note">Each ratio is the coin’s USD price divided by the same XAU/USD print.</p>
            </section>

            <section className="card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Rates</p>
                  <h2>Macro</h2>
                </div>
                <div className="head-meta">
                  <ModuleStamp updatedAt={goldData.macro.updatedAt} />
                  <SourceBadge source={goldData.macro.source} />
                </div>
              </div>
              {goldData.macro.source.state !== "live" && (
                <>
                  <AsOf date={goldData.macro.nominal10yDate} />
                  <button className="retry" onClick={() => void load("gold", true)}>
                    Retry macro feed
                  </button>
                </>
              )}
              <div className="stat-row">
                <article>
                  <span>US 10-year yield</span>
                  <strong>{goldData.macro.nominal10y.toFixed(2)}%</strong>
                  <AsOf date={goldData.macro.nominal10yDate} />
                </article>
                <article>
                  <span>10-year real yield</span>
                  <strong>{goldData.macro.real10y.toFixed(2)}%</strong>
                  <AsOf date={goldData.macro.real10yDate} />
                </article>
                <article>
                  <span>Breakeven gap</span>
                  <strong>{(goldData.macro.nominal10y - goldData.macro.real10y).toFixed(2)}%</strong>
                  <small>nominal minus real</small>
                </article>
              </div>
              <p className="note">FRED series DGS10 and DFII10. Daily official prints, not live futures ticks.</p>
            </section>
          </div>

          <footer className="site-footer">
            Data: Gold API XAU/USD spot, World Gold Council / LBMA Gold Price fallback and daily history, CoinGecko, FRED, Kraken PAXGUSD.
          </footer>
        </>
      )}

      {coinData && (
        <>
          <section className="pulse" aria-label="Live market pulse">
            <div className="pulse-head">
              <h2>Live Market Pulse</h2>
              <div className="head-meta">
                <span className="module-stamp">Updates every 20s</span>
                <ModuleStamp updatedAt={coinData.market.updatedAt} />
                <SourceBadge source={coinData.market.source} />
              </div>
            </div>
            {coinData.market.source.state !== "live" && (
              <>
                <AsOf date={coinData.market.updatedAt} />
                <button className="retry" onClick={() => void load(asset, true)}>
                  Retry market feed
                </button>
              </>
            )}
            <div className="pulse-grid">
              <article>
                <span>{symbol} / USD</span>
                <strong>{formatUsd(coinData.market.priceUsd)}</strong>
              </article>
              <article>
                <span>24h</span>
                <strong className={clsChange(coinData.market.change24h)}>{formatPct(coinData.market.change24h)}</strong>
              </article>
              <article>
                <span>7d</span>
                <strong className={clsChange(coinData.market.change7d)}>{formatPct(coinData.market.change7d)}</strong>
              </article>
              <article>
                <span>{symbol} / BTC</span>
                <strong>{coinData.market.btcRatio.toFixed(asset === "sol" ? 6 : 5)}</strong>
              </article>
              <article>
                <span>Market cap</span>
                <strong>{formatCompactUsd(coinData.market.marketCap)}</strong>
              </article>
              <article>
                <span>24h volume</span>
                <strong>{formatCompactUsd(coinData.market.volume24h)}</strong>
              </article>
            </div>
          </section>

          <StructureModule structure={coinData.structure} onRetry={() => void load(asset, true)} />

          {ethData ? <GexModule gex={ethData.gex} onRetry={() => void load("eth", true)} /> : null}

          <section className="card take">
            <div className="section-head">
              <div>
                <p className="eyebrow">Executive summary</p>
                <h2>Today&apos;s Take</h2>
              </div>
              <div className="head-meta">
                <ModuleStamp updatedAt={coinData.take.updatedAt} />
                <SourceBadge source={coinData.take.source} />
                <button className="copy" onClick={() => void copyDigest()}>
                  {copied ? "Copied" : "Copy Digest"}
                </button>
              </div>
            </div>
            <div className="take-grid">
              {coinData.take.catalysts.map((item, index) => (
                <a key={item.title} className="catalyst" href={item.href} target="_blank" rel="noopener noreferrer">
                  <span>Catalyst {index + 1}</span>
                  <strong>{item.title}</strong>
                  <p>{item.summary}</p>
                  <em>{item.source}</em>
                </a>
              ))}
              <a className="risk" href={coinData.take.risk.href} target="_blank" rel="noopener noreferrer">
                <span>Risk to Watch</span>
                <strong>{coinData.take.risk.title}</strong>
                <p>{coinData.take.risk.summary}</p>
                <em>{coinData.take.risk.source}</em>
              </a>
            </div>
          </section>

          <div className="split">
            <section className="card">
              <div className="section-head">
                <div>
                  <p className="eyebrow">U.S. spot products</p>
                  <h2>Spot {symbol} ETF Flows</h2>
                </div>
                <div className="head-meta">
                  <ModuleStamp updatedAt={coinData.etf.updatedAt} />
                  <SourceBadge source={coinData.etf.source} />
                </div>
              </div>
              {coinData.etf.source.state !== "live" && (
                <button className="retry" onClick={() => void load(asset, true)}>
                  Retry ETF feed
                </button>
              )}
              <div className="stat-row">
                <article>
                  <span>Daily net {coinData.etf.dailyDate ? formatAsOf(coinData.etf.dailyDate) : ""}</span>
                  <strong className={clsChange(coinData.etf.dailyNet ?? 0)}>{formatMillions(coinData.etf.dailyNet)}</strong>
                </article>
                <article>
                  <span>7-day net</span>
                  <strong className={clsChange(coinData.etf.sevenDayNet)}>{formatMillions(coinData.etf.sevenDayNet)}</strong>
                </article>
                <article>
                  <span>Cumulative inflows</span>
                  <strong>{coinData.etf.cumulative === null ? "—" : formatMillions(coinData.etf.cumulative).replace("+", "")}</strong>
                  <AsOf date={coinData.etf.issuerCumulativeAsOf} />
                </article>
              </div>
              <div className="bars" role="img" aria-label="Daily ETF net flows">
                {coinData.etf.days.map((day) => (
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
                    {coinData.etf.issuers.map((row) => (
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
                          {row.cumulative !== null && <AsOf date={coinData.etf.issuerCumulativeAsOf} />}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {ethData ? <EthStakingCard data={ethData} onRetry={() => void load("eth", true)} /> : null}
            {solData ? <SolStakingCard data={solData} onRetry={() => void load("sol", true)} /> : null}
          </div>

          {ethData && (
            <>
              <section className="card">
                <div className="section-head">
                  <div>
                    <p className="eyebrow">Protocol path</p>
                    <h2>Upgrade Roadmap</h2>
                  </div>
                  <ModuleStamp updatedAt={ethData.updatedAt} />
                </div>
                <AsOf date={ethData.updatedAt} />
                <div className="timeline" role="tablist" aria-label="Ethereum upgrades">
                  {ethData.upgrades.map((upgrade) => (
                    <button
                      key={upgrade.id}
                      role="tab"
                      aria-selected={selectedUpgrade?.id === upgrade.id}
                      className={selectedUpgrade?.id === upgrade.id ? "active" : ""}
                      onClick={() => setActiveUpgrade(upgrade.id)}
                    >
                      <span className={`status status-${upgrade.status.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`}>
                        {upgrade.status}
                      </span>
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
                    <ModuleStamp updatedAt={ethData.l2.updatedAt} />
                    <SourceBadge source={ethData.l2.source} />
                  </div>
                </div>
                {ethData.l2.source.state !== "live" && <AsOf date={ethData.l2.updatedAt} />}
                {ethData.l2.source.state !== "live" && (
                  <button className="retry" onClick={() => void load("eth", true)}>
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
                      {ethData.l2.rows.map((row) => {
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
                      ? formatCompactUsd(ethData.l2.rwa.tvl)
                      : formatTvlEth(ethUsd ? ethData.l2.rwa.tvl / ethUsd : null)}
                    . {ethData.l2.rwa.changeHint} Leaders:{" "}
                    {ethData.l2.rwa.leaders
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
            </>
          )}

          {solData && (
            <>
              <section className="card">
                <div className="section-head">
                  <div>
                    <p className="eyebrow">Cluster health</p>
                    <h2>Network Health</h2>
                  </div>
                  <div className="head-meta">
                    <ModuleStamp updatedAt={solData.network.updatedAt} />
                    <SourceBadge source={solData.network.source} />
                  </div>
                </div>
                {solData.network.source.state !== "live" && (
                  <>
                    <AsOf date={solData.network.updatedAt} />
                    <button className="retry" onClick={() => void load("sol", true)}>
                      Retry network feed
                    </button>
                  </>
                )}
                <div className="stat-row">
                  <article>
                    <span>TPS</span>
                    <strong>{formatTps(solData.network.tps)}</strong>
                    <small>non-vote {formatTps(solData.network.nonVoteTps)}</small>
                  </article>
                  <article>
                    <span>Fees</span>
                    <strong>{solData.network.baseFeeLamports.toLocaleString("en-US")} lamports</strong>
                    <small>median priority {solData.network.medianPriorityFee.toLocaleString("en-US")} µ-lamports</small>
                  </article>
                  <article>
                    <span>Uptime</span>
                    <strong>{solData.network.health === "ok" ? "Healthy" : solData.network.health}</strong>
                    <small>{solData.network.clusterStatus}</small>
                  </article>
                </div>
                <p className="note">
                  Slot time {solData.network.slotTimeMs.toFixed(0)} ms from {solData.network.sampleCount} official RPC
                  performance samples.
                </p>
              </section>

              <section className="card">
                <div className="section-head">
                  <div>
                    <p className="eyebrow">On-chain demand</p>
                    <h2>TVL & DEX Volume</h2>
                  </div>
                  <div className="head-meta">
                    <ModuleStamp updatedAt={solData.defi.updatedAt} />
                    <SourceBadge source={solData.defi.source} />
                  </div>
                </div>
                {solData.defi.source.state !== "live" && (
                  <>
                    <AsOf date={solData.defi.updatedAt} />
                    <button className="retry" onClick={() => void load("sol", true)}>
                      Retry DeFi feed
                    </button>
                  </>
                )}
                <div className="stat-row">
                  <article>
                    <span>Solana TVL</span>
                    <strong>{formatCompactUsd(solData.defi.tvl)}</strong>
                    <small className={clsChange(solData.defi.tvlChange7d ?? 0)}>
                      {solData.defi.tvlChange7d === null ? "7d n/a" : `${formatPct(solData.defi.tvlChange7d)} 7d`}
                    </small>
                  </article>
                  <article>
                    <span>DEX volume 24h</span>
                    <strong>{formatCompactUsd(solData.defi.dexVolume24h)}</strong>
                    <small className={clsChange(solData.defi.dexChange1d ?? 0)}>
                      {solData.defi.dexChange1d === null ? "1d n/a" : `${formatPct(solData.defi.dexChange1d)} 1d`}
                    </small>
                  </article>
                  <article>
                    <span>DEX volume 7d</span>
                    <strong>{formatCompactUsd(solData.defi.dexVolume7d)}</strong>
                  </article>
                </div>
              </section>
            </>
          )}

          <section className="card">
            <div className="section-head">
              <div>
                <p className="eyebrow">Curated tape</p>
                <h2>{symbol} News & Voices</h2>
              </div>
              <div className="head-meta">
                <ModuleStamp updatedAt={coinData.news.updatedAt} />
                <SourceBadge source={coinData.news.source} />
              </div>
            </div>
            {coinData.news.source.state !== "live" && <AsOf date={coinData.news.updatedAt} />}
            {coinData.news.failedSources.length > 0 && (
              <div className="banner slim">
                <span>Some feeds missed: {coinData.news.failedSources.join(", ")}.</span>
                <button onClick={() => void load(asset, true)}>Retry</button>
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
                  <small>{item.takeaway}</small>
                  <small>{formatTime(item.publishedAt)}</small>
                </a>
              ))}
            </div>
          </section>

          <footer className="site-footer">
            {asset === "sol"
              ? "Data: CoinGecko, DefiLlama, CryptoDataAPI / Farside, Solana RPC, status.solana.com, Kraken. News links go to original publishers."
              : "Data: CoinGecko, DefiLlama, Farside, validatorqueue.com, ultrasound.money, Deribit ETH options, Kraken. News links go to original publishers."}
          </footer>
        </>
      )}
    </div>
  );
}

function EthStakingCard({ data, onRetry }: { data: EthDashboardPayload; onRetry: () => void }) {
  return (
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
        <button className="retry" onClick={onRetry}>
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
        {data.staking.exitQueue7dAgo !== null && <> · exit queue 7d ago {formatEth(data.staking.exitQueue7dAgo)}</>}. 24h
        burn {formatEth(data.staking.burn24h)}; supply change {formatEth(data.staking.issuance24h)}.
      </p>
    </section>
  );
}

function SolStakingCard({ data, onRetry }: { data: SolDashboardPayload; onRetry: () => void }) {
  return (
    <section className="card">
      <div className="section-head">
        <div>
          <p className="eyebrow">Proof of stake</p>
          <h2>Staking & Yield</h2>
        </div>
        <div className="head-meta">
          <ModuleStamp updatedAt={data.staking.updatedAt} />
          <SourceBadge source={data.staking.source} />
        </div>
      </div>
      {data.staking.source.state !== "live" && (
        <>
          <AsOf date={data.staking.updatedAt} />
          <button className="retry" onClick={onRetry}>
            Retry staking feed
          </button>
        </>
      )}
      <div className="gauge-row">
        <Gauge value={data.staking.stakedPct} max={80} label={`${data.staking.stakedPct.toFixed(1)}% staked`} tone="good" />
        <Gauge value={data.staking.aprPct} max={10} label={`APR ${data.staking.aprPct.toFixed(2)}%`} tone="neutral" />
        <Gauge value={data.staking.apyPct} max={10} label={`APY ${data.staking.apyPct.toFixed(2)}%`} tone="good" />
      </div>
      <div className="stat-row">
        <article>
          <span>Total SOL staked</span>
          <strong>{formatSol(data.staking.stakedSol)}</strong>
        </article>
        <article>
          <span>Inflation</span>
          <strong>{data.staking.inflationPct.toFixed(2)}%</strong>
          <small>epoch {data.staking.epoch}</small>
        </article>
        <article>
          <span>Active validators</span>
          <strong>{data.staking.validatorCount.toLocaleString("en-US")}</strong>
        </article>
      </div>
      <p className="note">
        Yield is derived from official RPC inflation and activated stake. Commission is not deducted, so this is a gross
        network print.
      </p>
    </section>
  );
}
