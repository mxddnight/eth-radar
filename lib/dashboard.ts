import { cached, cachedMeta, clearCache, live, parseJson, stale, store } from "./cache";
import { loadStructure } from "./candles";
import {
  FALLBACK_ETF,
  FALLBACK_L2,
  FALLBACK_MARKET,
  FALLBACK_NEWS,
  FALLBACK_STAKING,
  ISSUER_CUMULATIVE_AS_OF,
  ISSUER_CUMULATIVE_M,
  UPGRADES,
} from "./fallback";
import { fetchAllowed, safeExternalUrl, stripTags } from "./safe-fetch";
import { loadGex } from "./gex-load";
import { loadGoldDashboard, loadGoldMarketPulse } from "./gold";
import { loadSolDashboard, loadSolMarketPulse } from "./solana";
import type {
  AssetId,
  DashboardPayload,
  EthDashboardPayload,
  GoldMarket,
  GoldRatios,
  EtfDay,
  EtfFlows,
  EtfIssuerRow,
  L2Scoreboard,
  MarketPulse,
  NewsCategory,
  NewsFeed,
  NewsItem,
  StakingSnapshot,
  TakeItem,
  TodaysTake,
} from "./types";

const ISSUERS: { ticker: string; name: string; issuer: string }[] = [
  { ticker: "ETHA", name: "iShares Ethereum Trust", issuer: "BlackRock" },
  { ticker: "ETHB", name: "iShares Staked Ethereum Trust", issuer: "BlackRock" },
  { ticker: "ETH", name: "Grayscale Ethereum Mini Trust", issuer: "Grayscale" },
  { ticker: "ETHE", name: "Grayscale Ethereum Trust", issuer: "Grayscale" },
  { ticker: "FETH", name: "Fidelity Ethereum Fund", issuer: "Fidelity" },
  { ticker: "ETHW", name: "Bitwise Ethereum ETF", issuer: "Bitwise" },
];

const L2_CHAINS: { llama: string; label: string }[] = [
  { llama: "Base", label: "Base" },
  { llama: "Arbitrum", label: "Arbitrum" },
  { llama: "OP Mainnet", label: "Optimism" },
  { llama: "Robinhood Chain", label: "Robinhood Chain" },
  { llama: "Polygon", label: "Polygon" },
  { llama: "Mantle", label: "Mantle" },
  { llama: "Scroll", label: "Scroll" },
  { llama: "Linea", label: "Linea" },
  { llama: "ZKsync Era", label: "ZKsync Era" },
  { llama: "Unichain", label: "Unichain" },
  { llama: "World Chain", label: "World Chain" },
  { llama: "Ink", label: "Ink" },
];

const NEWS_FEEDS: { source: string; url: string }[] = [
  { source: "CoinDesk", url: "https://feeds.feedburner.com/CoinDesk" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "Ethereum Foundation", url: "https://blog.ethereum.org/en/feed.xml" },
  { source: "Vitalik Buterin", url: "https://vitalik.eth.limo/feed.xml" },
];

/** CoinGecko keyless access is about 5–15 calls/min; 20s keeps the pulse inside that budget. */
const MARKET_TTL_MS = 20_000;

function monthStamp(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function prevMonth(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
}

function parseFlowNumber(raw: string): number | null {
  const cleaned = raw.replace(/[,$]/g, "").replace(/−/g, "-").replace(/–/g, "").trim();
  if (!cleaned || cleaned === "-" || cleaned === "—") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export async function loadMarket(): Promise<MarketPulse> {
  const fresh = cached<MarketPulse>("market", MARKET_TTL_MS);
  if (fresh) return fresh;
  try {
    const text = await fetchAllowed(
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=ethereum,bitcoin&price_change_percentage=24h,7d",
    );
    const rows = parseJson<
      Array<{
        id: string;
        current_price: number;
        price_change_percentage_24h_in_currency: number;
        price_change_percentage_7d_in_currency: number;
        market_cap: number;
        total_volume: number;
        last_updated: string;
      }>
    >(text);
    const eth = rows.find((row) => row.id === "ethereum");
    const btc = rows.find((row) => row.id === "bitcoin");
    if (!eth || !btc || !btc.current_price) throw new Error("CoinGecko market rows missing");
    // ETH/BTC is ETH USD divided by BTC USD from the same CoinGecko markets print.
    const pulse: MarketPulse = {
      asset: "eth",
      priceUsd: eth.current_price,
      change24h: eth.price_change_percentage_24h_in_currency,
      change7d: eth.price_change_percentage_7d_in_currency,
      btcRatio: eth.current_price / btc.current_price,
      marketCap: eth.market_cap,
      volume24h: eth.total_volume,
      updatedAt: eth.last_updated,
      source: live("CoinGecko"),
    };
    return store("market", pulse);
  } catch {
    const old = stale<MarketPulse>("market");
    if (old) {
      return {
        ...old,
        source: cachedMeta("CoinGecko cache", "Live refresh failed; showing last good print."),
      };
    }
    return FALLBACK_MARKET;
  }
}

export async function loadMarketPulse(
  asset: AssetId = "eth",
): Promise<{ updatedAt: string; market: MarketPulse | GoldMarket; ratios?: GoldRatios }> {
  if (asset === "sol") return loadSolMarketPulse();
  if (asset === "gold") return loadGoldMarketPulse();
  const market = await loadMarket();
  return { updatedAt: new Date().toISOString(), market };
}

function parseEtfMonth(html: string): EtfDay[] {
  const days: EtfDay[] = [];
  const rowRe = /<tr id="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/tr>/g;
  let match: RegExpExecArray | null;
  while ((match = rowRe.exec(html))) {
    const date = match[1];
    const cells = [...match[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]));
    if (cells.length < 12) continue;
    const tickers = ["ETHA", "ETHB", "FETH", "ETHW", "TETH", "ETHV", "QETH", "EZET", "MSSE", "ETHE", "ETH"];
    const issuers: Record<string, number> = {};
    tickers.forEach((ticker, i) => {
      const n = parseFlowNumber(cells[i] ?? "");
      if (n !== null) issuers[ticker] = n;
    });
    const net = parseFlowNumber(cells[cells.length - 1] ?? "");
    if (net === null) continue;
    days.push({ date, net, issuers });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

function parseCumulative(html: string): number | null {
  const m = html.match(/cumulative net inflows of \$([0-9.]+)B/i);
  if (!m) return null;
  return Number(m[1]) * 1000;
}

function issuerRows(days: EtfDay[], cumulativeByTicker?: Record<string, number>): EtfIssuerRow[] {
  const last = days[days.length - 1];
  const last7 = days.slice(-7);
  return ISSUERS.map((issuer) => ({
    ...issuer,
    daily: last ? (last.issuers[issuer.ticker] ?? 0) : null,
    sevenDay: last7.reduce((sum, day) => sum + (day.issuers[issuer.ticker] ?? 0), 0),
    cumulative: cumulativeByTicker?.[issuer.ticker] ?? ISSUER_CUMULATIVE_M[issuer.ticker] ?? null,
  }));
}

async function loadEtf(): Promise<EtfFlows> {
  const fresh = cached<EtfFlows>("etf", 10 * 60_000);
  if (fresh) return fresh;
  try {
    const now = new Date();
    const months = [monthStamp(prevMonth(now)), monthStamp(now)];
    const pages = await Promise.all(
      months.map((month) => fetchAllowed(`https://cryptodataapi.com/etf-flows/eth/${month}`, { accept: "text/html" })),
    );
    const index = await fetchAllowed("https://cryptodataapi.com/etf-flows/eth", { accept: "text/html" });
    const days = pages.flatMap(parseEtfMonth);
    const uniq = new Map(days.map((d) => [d.date, d]));
    const ordered = [...uniq.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.length < 3) throw new Error("ETF table parse failed");
    const last7 = ordered.slice(-7);
    const last = ordered[ordered.length - 1];
    const flows: EtfFlows = {
      dailyNet: last.net,
      dailyDate: last.date,
      sevenDayNet: last7.reduce((sum, day) => sum + day.net, 0),
      cumulative: parseCumulative(index),
      issuerCumulativeAsOf: ISSUER_CUMULATIVE_AS_OF,
      updatedAt: new Date().toISOString(),
      days: last7,
      issuers: issuerRows(ordered),
      source: live(
        "CryptoDataAPI HTML / Farside snapshot",
        "Daily flows are scraped from the public CryptoDataAPI HTML table because the official ETF JSON API requires a paid key. Issuer cumulative totals are a Farside snapshot.",
      ),
    };
    return store("etf", flows);
  } catch {
    const old = stale<EtfFlows>("etf");
    if (old) {
      return { ...old, source: cachedMeta("ETF cache", "Live flow pages failed; showing last good table.") };
    }
    return {
      ...FALLBACK_ETF,
      source: {
        state: "fallback",
        label: "Placeholder snapshot",
        detail: "ETF HTML scrape failed and no official free JSON feed was available. Showing a labeled Farside snapshot.",
      },
    };
  }
}

function parseQueueHistory(html: string): Array<Record<string, number | string | null>> {
  const objs = [...html.matchAll(/\{"date": "[^"]+", "validators": [^}]+\}/g)].map((m) => JSON.parse(m[0]));
  return objs;
}

async function loadStaking(): Promise<StakingSnapshot> {
  const fresh = cached<StakingSnapshot>("staking", 5 * 60_000);
  if (fresh) return fresh;
  try {
    const [queueHtml, supplyText, burnText] = await Promise.all([
      fetchAllowed("https://www.validatorqueue.com", { accept: "text/html" }),
      fetchAllowed("https://ultrasound.money/api/v2/fees/supply-over-time"),
      fetchAllowed("https://ultrasound.money/api/v2/fees/burn-sums"),
    ]);
    const history = parseQueueHistory(queueHtml);
    const latest = history[history.length - 1];
    const weekAgo = history[Math.max(0, history.length - 8)];
    if (!latest) throw new Error("Queue history missing");

    const headline = stripTags(queueHtml);
    const stakedMatch = headline.match(/Staked ETH:\s*([0-9.]+)M\s*\(([0-9.]+)%\)/i);
    const supply = parseJson<{ d1: Array<{ supply: number }> }>(supplyText);
    const burn = parseJson<{ d1: { sum: { eth: number } } }>(burnText);
    const d1 = supply.d1 ?? [];
    const issuance24h = d1.length >= 2 ? d1[d1.length - 1].supply - d1[0].supply : 0;
    const burn24h = burn.d1.sum.eth;
    const entryQueueEth = Number(latest.entry_queue);
    const exitQueueEth = Number(latest.exit_queue);
    const snapshot: StakingSnapshot = {
      stakedPct: stakedMatch ? Number(stakedMatch[2]) : Number(latest.staked_percent),
      stakedEth: stakedMatch ? Number(stakedMatch[1]) * 1_000_000 : Number(latest.staked_amount),
      entryQueueEth,
      exitQueueEth,
      entryWaitDays: Number(latest.entry_wait),
      exitWaitDays: Number(latest.exit_wait),
      entryQueue7dAgo: weekAgo ? Number(weekAgo.entry_queue) : null,
      exitQueue7dAgo: weekAgo ? Number(weekAgo.exit_queue) : null,
      queueTrend:
        exitQueueEth > entryQueueEth * 2 ? "exit-heavy" : entryQueueEth > exitQueueEth * 2 ? "entry-heavy" : "balanced",
      issuance24h,
      burn24h,
      netIssuance24h: issuance24h,
      asOf: String(latest.date),
      updatedAt: new Date().toISOString(),
      source: live("Validator Queue HTML + ultrasound.money", "Queue history is embedded JSON inside the validatorqueue.com HTML page; no public JSON endpoint was available."),
    };
    return store("staking", snapshot);
  } catch {
    try {
      const parts = parseJson<{ beaconBalancesSum: string }>(
        await fetchAllowed("https://ultrasound.money/api/v2/fees/supply-parts"),
      );
      const stakedEth = Number(parts.beaconBalancesSum) / 1e9;
      const old = stale<StakingSnapshot>("staking") ?? FALLBACK_STAKING;
      const snapshot: StakingSnapshot = {
        ...old,
        stakedEth,
        updatedAt: new Date().toISOString(),
        source: {
          state: "fallback",
          label: "Partial fallback",
          detail: "Validator Queue HTML scrape failed. Staked ETH is live from ultrasound.money; queue figures are from the last snapshot.",
        },
      };
      return store("staking", snapshot);
    } catch {
      const old = stale<StakingSnapshot>("staking");
      if (old) return { ...old, source: cachedMeta("Staking cache") };
      return FALLBACK_STAKING;
    }
  }
}

async function chainChange7d(name: string): Promise<number | null> {
  try {
    const text = await fetchAllowed(`https://api.llama.fi/v2/historicalChainTvl/${encodeURIComponent(name)}`);
    const rows = parseJson<Array<{ date: number; tvl: number }>>(text);
    if (rows.length < 8) return null;
    const latest = rows[rows.length - 1].tvl;
    const prior = rows[rows.length - 8].tvl;
    if (!prior) return null;
    return ((latest - prior) / prior) * 100;
  } catch {
    return null;
  }
}

function ethChange7d(tvl: number, change7d: number | null, ethUsd: number | null, ethUsd7dAgo: number | null): number | null {
  if (change7d === null || !ethUsd || !ethUsd7dAgo) return null;
  const priorUsd = tvl / (1 + change7d / 100);
  if (!priorUsd) return null;
  const nowEth = tvl / ethUsd;
  const priorEth = priorUsd / ethUsd7dAgo;
  if (!priorEth) return null;
  return ((nowEth - priorEth) / priorEth) * 100;
}

async function loadL2(market: MarketPulse): Promise<L2Scoreboard> {
  const fresh = cached<L2Scoreboard>("l2", 5 * 60_000);
  if (fresh) return fresh;
  try {
    const [chainsText, protocolsText] = await Promise.all([
      fetchAllowed("https://api.llama.fi/v2/chains"),
      fetchAllowed("https://api.llama.fi/protocols", { maxBytes: 12_000_000, timeoutMs: 20_000 }),
    ]);
    const ethUsd = market.priceUsd || null;
    const ethUsd7dAgo = ethUsd && Number.isFinite(market.change7d) ? ethUsd / (1 + market.change7d / 100) : null;
    const chains = parseJson<Array<{ name: string; tvl: number }>>(chainsText);
    const byName = new Map(chains.map((c) => [c.name, c.tvl]));
    const selected = L2_CHAINS.map((c) => ({
      name: c.label,
      llama: c.llama,
      tvl: byName.get(c.llama) ?? 0,
    })).filter((c) => c.tvl > 0);
    const totalTvl = selected.reduce((sum, row) => sum + row.tvl, 0);
    const changes = await Promise.all(selected.map((row) => chainChange7d(row.llama)));
    const rows = selected
      .map((row, i) => ({
        name: row.name,
        tvl: row.tvl,
        tvlEth: ethUsd ? row.tvl / ethUsd : null,
        change7d: changes[i] ?? null,
        change7dEth: ethChange7d(row.tvl, changes[i] ?? null, ethUsd, ethUsd7dAgo),
        share: totalTvl ? (row.tvl / totalTvl) * 100 : 0,
      }))
      .sort((a, b) => b.tvl - a.tvl);

    const protocols = parseJson<
      Array<{ name: string; category?: string; chainTvls?: Record<string, number>; change_7d?: number }>
    >(protocolsText);
    const rwa = protocols.filter((p) => p.category === "RWA");
    const leaders = rwa
      .map((p) => ({ name: p.name, tvl: p.chainTvls?.Ethereum ?? 0, change7d: p.change_7d ?? 0 }))
      .filter((p) => p.tvl > 0)
      .sort((a, b) => b.tvl - a.tvl)
      .slice(0, 3);
    const rwaTvl = rwa.reduce((sum, p) => sum + (p.chainTvls?.Ethereum ?? 0), 0);
    const rwaUp = leaders.filter((p) => p.change7d > 0).length;

    const board: L2Scoreboard = {
      rows,
      totalTvl,
      totalTvlEth: ethUsd ? totalTvl / ethUsd : null,
      ethUsd,
      ethUsd7dAgo,
      rwa: {
        tvl: rwaTvl,
        changeHint:
          rwaUp >= 2
            ? "Tokenized products on Ethereum are printing positive 7-day TVL among the leaders."
            : "RWA TVL on Ethereum is mixed this week; watch whether tokenized cash and credit keep compounding.",
        leaders: leaders.map(({ name, tvl }) => ({ name, tvl })),
      },
      updatedAt: new Date().toISOString(),
      source: live("DefiLlama"),
    };
    return store("l2", board);
  } catch {
    const old = stale<L2Scoreboard>("l2");
    if (old) return { ...old, source: cachedMeta("DefiLlama cache") };
    return FALLBACK_L2;
  }
}

function classify(text: string): NewsCategory[] {
  const t = text.toLowerCase();
  const cats: NewsCategory[] = [];
  if (/(upgrade|eip-|hard fork|glamsterdam|hegota|hegotá|fusaka|pectra|validator|staking|consensus|client|post-quantum|leanvm)/.test(t)) {
    cats.push("Protocol & Upgrades");
  }
  if (/(etf|blackrock|fidelity|grayscale|bitwise|institutional|treasury|etha|ethe|inflow|outflow)/.test(t)) {
    cats.push("ETFs & Institutions");
  }
  if (/(layer[- ]2|\bl2\b|\bbase\b|arbitrum|optimism|defi|tvl|rollup|tokeniz|\brwa\b|robinhood)/.test(t)) {
    cats.push("L2s & DeFi");
  }
  if (/(hack|exploit|outflow|sec |lawsuit|ban |risk|quantum|slash|outage|drain|attack)/.test(t)) {
    cats.push("Risks");
  }
  return cats;
}

function takeawayFor(headline: string, description: string): string {
  const base = description || headline;
  const sentence = base.split(/(?<=[.!?])\s/)[0] ?? base;
  return sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence;
}

function parseRss(xml: string, source: string): NewsItem[] {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 18);
  return items.flatMap((item, index) => {
    const block = item[1];
    const title = stripTags((block.match(/<title>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
    const linkRaw = stripTags((block.match(/<link>([\s\S]*?)<\/link>/i) ?? [])[1] ?? "");
    const href = safeExternalUrl(linkRaw);
    const pub = stripTags((block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) ?? [])[1] ?? "");
    const desc = stripTags(
      (block.match(/<description>([\s\S]*?)<\/description>/i) ?? [])[1] ??
        (block.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i) ?? [])[1] ??
        "",
    );
    if (!title || !href) return [];
    const publishedAt = pub ? new Date(pub).toISOString() : new Date().toISOString();
    const blob = `${title} ${desc}`;
    const ethRelated = /(ethereum|\beth\b|ether|vitalik|layer[- ]2|l2|staking|etf)/i.test(blob) || source === "Ethereum Foundation" || source === "Vitalik Buterin";
    if (!ethRelated && source !== "Ethereum Foundation" && source !== "Vitalik Buterin") {
      // Keep a few general crypto headlines so the feed never looks empty, but prefer ETH.
    }
    return [
      {
        id: `${source}-${index}-${title.slice(0, 24)}`,
        source,
        headline: title,
        publishedAt: Number.isNaN(Date.parse(publishedAt)) ? new Date().toISOString() : publishedAt,
        takeaway: takeawayFor(title, desc),
        href,
        categories: classify(blob),
      },
    ];
  });
}

async function loadNews(): Promise<NewsFeed> {
  const fresh = cached<NewsFeed>("news", 5 * 60_000);
  if (fresh) return fresh;
  const results = await Promise.all(
    NEWS_FEEDS.map(async (feed) => {
      try {
        const xml = await fetchAllowed(feed.url, { accept: "application/rss+xml, application/xml, text/xml" });
        return { source: feed.source, items: parseRss(xml, feed.source), ok: true };
      } catch {
        return { source: feed.source, items: [] as NewsItem[], ok: false };
      }
    }),
  );
  const failedSources = results.filter((r) => !r.ok).map((r) => r.source);
  const items = results
    .flatMap((r) => r.items)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const ethFirst = [
    ...items.filter((item) => /(ethereum|\beth\b|ether|vitalik|staking|etf|layer)/i.test(`${item.headline} ${item.takeaway}`) || item.source === "Ethereum Foundation" || item.source === "Vitalik Buterin"),
    ...items.filter((item) => !/(ethereum|\beth\b|ether|vitalik|staking|etf|layer)/i.test(`${item.headline} ${item.takeaway}`) && item.source !== "Ethereum Foundation" && item.source !== "Vitalik Buterin"),
  ];
  const deduped: NewsItem[] = [];
  const seen = new Set<string>();
  for (const item of ethFirst) {
    const key = item.headline.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 24) break;
  }
  if (deduped.length === 0) {
    const old = stale<NewsFeed>("news");
    if (old) return { ...old, source: cachedMeta("News cache") };
    return FALLBACK_NEWS;
  }
  const feed: NewsFeed = {
    items: deduped,
    failedSources,
    updatedAt: new Date().toISOString(),
    source:
      failedSources.length === 0
        ? live("RSS feeds")
        : cachedMeta("RSS feeds", `Some sources failed: ${failedSources.join(", ")}. Showing the feeds that loaded.`),
  };
  return store("news", feed);
}

function pickTake(market: MarketPulse, etf: EtfFlows, staking: StakingSnapshot, l2: L2Scoreboard, news: NewsFeed): TodaysTake {
  const catalysts: TakeItem[] = [];
  if (market.change7d > 0) {
    catalysts.push({
      title: `ETH is ${market.change7d >= 0 ? "up" : "down"} ${Math.abs(market.change7d).toFixed(1)}% on the week`,
      summary: `Spot ETH is printing ${market.priceUsd.toLocaleString("en-US", { style: "currency", currency: "USD" })} with 24h volume still deep.`,
      href: "https://www.coingecko.com/en/coins/ethereum",
      source: "CoinGecko",
    });
  }
  const upgradeNews = news.items.find((item) => item.categories.includes("Protocol & Upgrades"));
  catalysts.push({
    title: "Glamsterdam is live on testnets ahead of a January mainnet window",
    summary: "ePBS and block-level access lists are the L1 scaling bid. Hoodi already forked; mainnet is the next catalyst.",
    href: upgradeNews?.href ?? "https://ethereum.org/roadmap/glamsterdam/",
    source: upgradeNews?.source ?? "ethereum.org",
  });
  const l2Leader = l2.rows[0];
  if (l2Leader) {
    catalysts.push({
      title: `${l2Leader.name} leads Ethereum L2 TVL`,
      summary: `Tracked L2 TVL is ${Math.round(l2.totalTvl / 1e9 * 100) / 100}B. Tokenization on Ethereum remains a second demand leg.`,
      href: "https://defillama.com/chains",
      source: "DefiLlama",
    });
  }
  const etfNews = news.items.find((item) => item.categories.includes("ETFs & Institutions"));
  if (catalysts.length < 3 && etf.sevenDayNet > 0) {
    catalysts.push({
      title: "Spot ETH ETFs posted a positive 7-day net flow",
      summary: `Seven-day net flow is ${etf.sevenDayNet.toFixed(1)} million USD.`,
      href: etfNews?.href ?? "https://cryptodataapi.com/etf-flows/eth",
      source: etfNews?.source ?? "ETF tape",
    });
  }
  while (catalysts.length < 3) {
    const item = news.items[catalysts.length];
    catalysts.push({
      title: item?.headline ?? "ETH supply remains structurally locked in staking",
      summary: item?.takeaway ?? `${staking.stakedPct.toFixed(1)}% of ETH is staked, keeping liquid float tight.`,
      href: item?.href ?? "https://www.validatorqueue.com",
      source: item?.source ?? "Staking",
    });
  }

  const risk: TakeItem =
    etf.sevenDayNet < 0
      ? {
          title: "ETF tape is the risk to watch",
          summary: `Seven-day spot ETH ETF net flow is ${etf.sevenDayNet.toFixed(1)} million USD. A continued redemption streak can cap upside even if L1 catalysts stay intact.`,
          href: "https://cryptodataapi.com/etf-flows/eth",
          source: "ETF flows",
        }
      : staking.queueTrend === "exit-heavy"
        ? {
            title: "Exit queue is the risk to watch",
            summary: `About ${Math.round(staking.exitQueueEth).toLocaleString()} ETH is waiting to unstake versus ${Math.round(staking.entryQueueEth).toLocaleString()} ETH entering. Watch whether the exit line keeps shrinking.`,
            href: "https://www.validatorqueue.com",
            source: "Validator Queue",
          }
        : {
            title: "Macro beta is the risk to watch",
            summary: "ETH is still trading with crypto beta. A sharp BTC drawdown can overwhelm otherwise constructive ETH-specific signals.",
            href: "https://www.coingecko.com/en/coins/ethereum",
            source: "Market",
          };

  const top = catalysts.slice(0, 3);
  const digest = [
    "ETH Radar — Today's Take",
    ...top.map((item, i) => `${i + 1}. ${item.title} — ${item.summary} (${item.href})`),
    `Risk to Watch: ${risk.title} — ${risk.summary} (${risk.href})`,
  ].join("\n");

  return {
    catalysts: top,
    risk,
    digest,
    updatedAt: new Date().toISOString(),
    source: [market.source, etf.source, staking.source, l2.source, news.source].some((source) => source.state !== "live")
      ? cachedMeta("Synthesized from available modules", "One or more inputs were cached or fallback, so this take is not fully live.")
      : live("Synthesized from live modules"),
  };
}

export async function loadEthDashboard(force = false): Promise<EthDashboardPayload> {
  if (force) clearCache();
  const market = await loadMarket();
  const [structure, gex, etf, staking, l2, news] = await Promise.all([
    loadStructure("eth"),
    loadGex(),
    loadEtf(),
    loadStaking(),
    loadL2(market),
    loadNews(),
  ]);
  return {
    asset: "eth",
    updatedAt: new Date().toISOString(),
    market,
    structure,
    gex,
    take: pickTake(market, etf, staking, l2, news),
    etf,
    staking,
    upgrades: UPGRADES,
    l2,
    news,
  };
}

export async function loadDashboard(force = false, asset: AssetId = "eth"): Promise<DashboardPayload> {
  if (asset === "sol") {
    if (force) clearCache();
    return loadSolDashboard(force);
  }
  if (asset === "gold") {
    if (force) clearCache();
    return loadGoldDashboard();
  }
  return loadEthDashboard(force);
}
