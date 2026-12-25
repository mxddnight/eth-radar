import { cached, cachedMeta, live, parseJson, stale, store } from "./cache";
import { loadStructure } from "./candles";
import {
  FALLBACK_SOL_DEFI,
  FALLBACK_SOL_ETF,
  FALLBACK_SOL_MARKET,
  FALLBACK_SOL_NETWORK,
  FALLBACK_SOL_NEWS,
  FALLBACK_SOL_STAKING,
  SOL_ISSUER_CUMULATIVE_AS_OF,
  SOL_ISSUER_CUMULATIVE_M,
} from "./fallback";
import { fetchAllowed, fetchAllowedPost, safeExternalUrl, stripTags } from "./safe-fetch";
import type {
  EtfDay,
  EtfFlows,
  EtfIssuerRow,
  MarketPulse,
  NewsCategory,
  NewsFeed,
  NewsItem,
  SolDashboardPayload,
  SolanaDefi,
  SolanaNetwork,
  SolStakingSnapshot,
  TakeItem,
  TodaysTake,
} from "./types";

const MARKET_TTL_MS = 20_000;
const LAMPORTS = 1_000_000_000;
const BASE_FEE_LAMPORTS = 5000;

const SOL_ISSUERS: { ticker: string; name: string; issuer: string }[] = [
  { ticker: "BSOL", name: "Bitwise Solana Staking ETF", issuer: "Bitwise" },
  { ticker: "VSOL", name: "VanEck Solana ETF", issuer: "VanEck" },
  { ticker: "FSOL", name: "Fidelity Solana Fund", issuer: "Fidelity" },
  { ticker: "TSOL", name: "21Shares Solana ETF", issuer: "21Shares" },
  { ticker: "SOEZ", name: "Franklin Solana ETF", issuer: "Franklin" },
  { ticker: "MSOL", name: "Morgan Stanley Solana Trust", issuer: "Morgan Stanley" },
  { ticker: "GSOL", name: "Grayscale Solana Trust", issuer: "Grayscale" },
];

const SOL_NEWS_FEEDS: { source: string; url: string }[] = [
  { source: "CoinDesk", url: "https://feeds.feedburner.com/CoinDesk" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "SolanaFloor", url: "https://www.solanafloor.com/rss" },
];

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

async function rpc<T>(method: string, params: unknown[] = [], maxBytes?: number): Promise<T> {
  const text = await fetchAllowedPost(
    "https://api.mainnet.solana.com",
    { jsonrpc: "2.0", id: 1, method, params },
    { maxBytes, timeoutMs: 15_000 },
  );
  const payload = parseJson<{ result?: T; error?: { message?: string } }>(text);
  if (payload.error || payload.result === undefined) {
    throw new Error(payload.error?.message || `${method} failed`);
  }
  return payload.result;
}

export async function loadSolMarket(): Promise<MarketPulse> {
  const fresh = cached<MarketPulse>("market-sol", MARKET_TTL_MS);
  if (fresh) return fresh;
  try {
    const text = await fetchAllowed(
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=solana,bitcoin&price_change_percentage=24h,7d",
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
    const sol = rows.find((row) => row.id === "solana");
    const btc = rows.find((row) => row.id === "bitcoin");
    if (!sol || !btc || !btc.current_price) throw new Error("CoinGecko SOL rows missing");
    const pulse: MarketPulse = {
      asset: "sol",
      priceUsd: sol.current_price,
      change24h: sol.price_change_percentage_24h_in_currency,
      change7d: sol.price_change_percentage_7d_in_currency,
      btcRatio: sol.current_price / btc.current_price,
      marketCap: sol.market_cap,
      volume24h: sol.total_volume,
      updatedAt: sol.last_updated,
      source: live("CoinGecko"),
    };
    return store("market-sol", pulse);
  } catch {
    const old = stale<MarketPulse>("market-sol");
    if (old) {
      return {
        ...old,
        source: cachedMeta("CoinGecko cache", "Live refresh failed; showing last good SOL print."),
      };
    }
    return FALLBACK_SOL_MARKET;
  }
}

function parseSolEtfMonth(html: string): EtfDay[] {
  const days: EtfDay[] = [];
  const rowRe = /<tr id="(\d{4}-\d{2}-\d{2})">([\s\S]*?)<\/tr>/g;
  let match: RegExpExecArray | null;
  while ((match = rowRe.exec(html))) {
    const date = match[1];
    const cells = [...match[2].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((m) => stripTags(m[1]));
    if (cells.length < 8) continue;
    const tickers = ["BSOL", "VSOL", "FSOL", "TSOL", "SOEZ", "MSOL", "GSOL"];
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

function issuerRows(days: EtfDay[]): EtfIssuerRow[] {
  const last = days[days.length - 1];
  const last7 = days.slice(-7);
  return SOL_ISSUERS.map((issuer) => ({
    ...issuer,
    daily: last ? (last.issuers[issuer.ticker] ?? 0) : null,
    sevenDay: last7.reduce((sum, day) => sum + (day.issuers[issuer.ticker] ?? 0), 0),
    cumulative: SOL_ISSUER_CUMULATIVE_M[issuer.ticker] ?? null,
  }));
}

async function loadSolEtf(): Promise<EtfFlows> {
  const fresh = cached<EtfFlows>("etf-sol", 10 * 60_000);
  if (fresh) return fresh;
  try {
    const now = new Date();
    const months = [monthStamp(prevMonth(now)), monthStamp(now)];
    const pages = await Promise.all(
      months.map((month) => fetchAllowed(`https://cryptodataapi.com/etf-flows/sol/${month}`, { accept: "text/html" })),
    );
    const index = await fetchAllowed("https://cryptodataapi.com/etf-flows/sol", { accept: "text/html" });
    const days = pages.flatMap(parseSolEtfMonth);
    const uniq = new Map(days.map((d) => [d.date, d]));
    const ordered = [...uniq.values()].sort((a, b) => a.date.localeCompare(b.date));
    if (ordered.length < 3) throw new Error("SOL ETF table parse failed");
    const last7 = ordered.slice(-7);
    const last = ordered[ordered.length - 1];
    const flows: EtfFlows = {
      dailyNet: last.net,
      dailyDate: last.date,
      sevenDayNet: last7.reduce((sum, day) => sum + day.net, 0),
      cumulative: parseCumulative(index),
      issuerCumulativeAsOf: SOL_ISSUER_CUMULATIVE_AS_OF,
      updatedAt: new Date().toISOString(),
      days: last7,
      issuers: issuerRows(ordered),
      source: live(
        "CryptoDataAPI HTML / Farside snapshot",
        "Daily SOL ETF flows are scraped from the public CryptoDataAPI HTML table sourced from Farside. Issuer cumulative totals are a Farside snapshot.",
      ),
    };
    return store("etf-sol", flows);
  } catch {
    const old = stale<EtfFlows>("etf-sol");
    if (old) {
      return { ...old, source: cachedMeta("SOL ETF cache", "Live flow pages failed; showing last good table.") };
    }
    return FALLBACK_SOL_ETF;
  }
}

async function loadSolStaking(): Promise<SolStakingSnapshot> {
  const fresh = cached<SolStakingSnapshot>("staking-sol", 5 * 60_000);
  if (fresh) return fresh;
  try {
    const [inflation, supply, votes, epoch, samples] = await Promise.all([
      rpc<{ total: number; epoch: number }>("getInflationRate"),
      rpc<{ value: { total: number } }>("getSupply"),
      rpc<{ current: Array<{ activatedStake: number }> }>("getVoteAccounts", [], 2_000_000),
      rpc<{ slotsInEpoch: number }>("getEpochInfo"),
      rpc<Array<{ numSlots: number; samplePeriodSecs: number }>>("getRecentPerformanceSamples", [20]),
    ]);
    const totalSupplySol = supply.value.total / LAMPORTS;
    const stakedSol = votes.current.reduce((sum, row) => sum + row.activatedStake, 0) / LAMPORTS;
    const stakedPct = totalSupplySol ? (stakedSol / totalSupplySol) * 100 : 0;
    const inflationPct = inflation.total * 100;
    const aprPct = stakedPct ? inflationPct / (stakedPct / 100) : 0;
    const slotSample = samples[0];
    const slotTimeSec =
      slotSample && slotSample.numSlots > 0 ? slotSample.samplePeriodSecs / slotSample.numSlots : 0.4;
    const epochSeconds = epoch.slotsInEpoch * slotTimeSec;
    const epochsPerYear = epochSeconds > 0 ? (365.25 * 86_400) / epochSeconds : 182;
    const apyPct = (Math.pow(1 + aprPct / 100 / epochsPerYear, epochsPerYear) - 1) * 100;
    const snapshot: SolStakingSnapshot = {
      stakedPct,
      stakedSol,
      totalSupplySol,
      inflationPct,
      aprPct,
      apyPct,
      validatorCount: votes.current.length,
      epoch: inflation.epoch,
      updatedAt: new Date().toISOString(),
      source: live(
        "Solana RPC",
        "Staked share is activated vote-account stake over total supply. Yield is inflation divided by the staked share, compounded over estimated epochs per year.",
      ),
    };
    return store("staking-sol", snapshot);
  } catch {
    const old = stale<SolStakingSnapshot>("staking-sol");
    if (old) return { ...old, source: cachedMeta("SOL staking cache") };
    return FALLBACK_SOL_STAKING;
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

async function loadSolNetwork(): Promise<SolanaNetwork> {
  const fresh = cached<SolanaNetwork>("network-sol", 60_000);
  if (fresh) return fresh;
  try {
    const [health, samples, fees, statusText] = await Promise.all([
      rpc<string>("getHealth"),
      rpc<
        Array<{
          numTransactions: number;
          numNonVoteTransactions: number | null;
          samplePeriodSecs: number;
          numSlots: number;
        }>
      >("getRecentPerformanceSamples", [12]),
      rpc<Array<{ prioritizationFee: number }>>("getRecentPrioritizationFees", [[]]),
      fetchAllowed("https://status.solana.com/api/v2/status.json"),
    ]);
    if (!samples.length) throw new Error("No performance samples");
    const tps =
      samples.reduce((sum, sample) => sum + sample.numTransactions / Math.max(sample.samplePeriodSecs, 1), 0) /
      samples.length;
    const nonVoteTps =
      samples.reduce((sum, sample) => {
        const txs = sample.numNonVoteTransactions ?? sample.numTransactions;
        return sum + txs / Math.max(sample.samplePeriodSecs, 1);
      }, 0) / samples.length;
    const slotTimeMs =
      (samples.reduce((sum, sample) => sum + sample.samplePeriodSecs / Math.max(sample.numSlots, 1), 0) / samples.length) *
      1000;
    const status = parseJson<{ status?: { description?: string } }>(statusText);
    const snapshot: SolanaNetwork = {
      tps,
      nonVoteTps,
      slotTimeMs,
      health: health === "ok" ? "ok" : String(health),
      clusterStatus: status.status?.description ?? "Status unavailable",
      medianPriorityFee: median(fees.map((row) => row.prioritizationFee)),
      baseFeeLamports: BASE_FEE_LAMPORTS,
      sampleCount: samples.length,
      updatedAt: new Date().toISOString(),
      source: live("Solana RPC + status.solana.com", "TPS and slot time come from official RPC performance samples. Fees are the protocol base fee plus the median recent prioritization fee."),
    };
    return store("network-sol", snapshot);
  } catch {
    try {
      const health = await rpc<string>("getHealth");
      const old = stale<SolanaNetwork>("network-sol") ?? FALLBACK_SOL_NETWORK;
      return store("network-sol", {
        ...old,
        health: health === "ok" ? "ok" : String(health),
        updatedAt: new Date().toISOString(),
        source: {
          state: "fallback",
          label: "Partial fallback",
          detail: "Some Solana health reads failed. RPC getHealth is live; other figures are from the last snapshot.",
        },
      });
    } catch {
      const old = stale<SolanaNetwork>("network-sol");
      if (old) return { ...old, source: cachedMeta("SOL network cache") };
      return FALLBACK_SOL_NETWORK;
    }
  }
}

async function loadSolDefi(): Promise<SolanaDefi> {
  const fresh = cached<SolanaDefi>("defi-sol", 5 * 60_000);
  if (fresh) return fresh;
  try {
    const [chainsText, dexText, histText] = await Promise.all([
      fetchAllowed("https://api.llama.fi/v2/chains"),
      fetchAllowed("https://api.llama.fi/overview/dexs/solana?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true"),
      fetchAllowed("https://api.llama.fi/v2/historicalChainTvl/Solana"),
    ]);
    const chains = parseJson<Array<{ name: string; tvl: number }>>(chainsText);
    const sol = chains.find((chain) => chain.name === "Solana");
    if (!sol) throw new Error("Solana TVL missing");
    const dex = parseJson<{ total24h?: number; total7d?: number; change_1d?: number }>(dexText);
    const hist = parseJson<Array<{ date: number; tvl: number }>>(histText);
    let tvlChange7d: number | null = null;
    if (hist.length >= 8) {
      const latest = hist[hist.length - 1].tvl;
      const prior = hist[hist.length - 8].tvl;
      if (prior) tvlChange7d = ((latest - prior) / prior) * 100;
    }
    const board: SolanaDefi = {
      tvl: sol.tvl,
      tvlChange7d,
      dexVolume24h: dex.total24h ?? 0,
      dexVolume7d: dex.total7d ?? 0,
      dexChange1d: dex.change_1d ?? null,
      updatedAt: new Date().toISOString(),
      source: live("DefiLlama"),
    };
    return store("defi-sol", board);
  } catch {
    const old = stale<SolanaDefi>("defi-sol");
    if (old) return { ...old, source: cachedMeta("DefiLlama cache") };
    return FALLBACK_SOL_DEFI;
  }
}

function classifySol(text: string): NewsCategory[] {
  const t = text.toLowerCase();
  const cats: NewsCategory[] = [];
  if (/(upgrade|alpenglow|firedancer|validator|staking|runtime|token-2022|simd-|consensus|client)/.test(t)) {
    cats.push("Protocol & Upgrades");
  }
  if (/(etf|blackrock|fidelity|grayscale|bitwise|vaneck|institutional|treasury|bsol|gsol|inflow|outflow)/.test(t)) {
    cats.push("ETFs & Institutions");
  }
  if (/(defi|tvl|dex|jupiter|raydium|kamino|marinade|jito|nft|seeker)/.test(t)) {
    cats.push("L2s & DeFi");
  }
  if (/(hack|exploit|outflow|sec |lawsuit|ban |risk|outage|halt|drain|attack|probe)/.test(t)) {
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
    const solRelated = /(solana|\bsol\b|jupiter|jito|firedancer|seeker)/i.test(blob) || source === "SolanaFloor";
    if (!solRelated) return [];
    return [
      {
        id: `${source}-${index}-${title.slice(0, 24)}`,
        source,
        headline: title,
        publishedAt: Number.isNaN(Date.parse(publishedAt)) ? new Date().toISOString() : publishedAt,
        takeaway: takeawayFor(title, desc),
        href,
        categories: classifySol(blob),
      },
    ];
  });
}

async function loadSolNews(): Promise<NewsFeed> {
  const fresh = cached<NewsFeed>("news-sol", 5 * 60_000);
  if (fresh) return fresh;
  const results = await Promise.all(
    SOL_NEWS_FEEDS.map(async (feed) => {
      try {
        const xml = await fetchAllowed(feed.url, { accept: "application/rss+xml, application/xml, text/xml" });
        return { source: feed.source, items: parseRss(xml, feed.source), ok: true };
      } catch {
        return { source: feed.source, items: [] as NewsItem[], ok: false };
      }
    }),
  );
  const failedSources = results.filter((r) => !r.ok).map((r) => r.source);
  const items = results.flatMap((r) => r.items).sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
  const deduped: NewsItem[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const key = item.headline.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
    if (deduped.length >= 24) break;
  }
  if (deduped.length === 0) {
    const old = stale<NewsFeed>("news-sol");
    if (old) return { ...old, source: cachedMeta("SOL news cache") };
    return FALLBACK_SOL_NEWS;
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
  return store("news-sol", feed);
}

function pickSolTake(
  market: MarketPulse,
  etf: EtfFlows,
  staking: SolStakingSnapshot,
  defi: SolanaDefi,
  network: SolanaNetwork,
  news: NewsFeed,
): TodaysTake {
  const catalysts: TakeItem[] = [
    {
      title: `SOL is ${market.change7d >= 0 ? "up" : "down"} ${Math.abs(market.change7d).toFixed(1)}% on the week`,
      summary: `Spot SOL is printing ${market.priceUsd.toLocaleString("en-US", { style: "currency", currency: "USD" })} with 24h volume still active.`,
      href: "https://www.coingecko.com/en/coins/solana",
      source: "CoinGecko",
    },
    {
      title: `Solana DEX volume is ${Math.round(defi.dexVolume24h / 1e6)}M over 24h`,
      summary: `Chain TVL is ${Math.round(defi.tvl / 1e9 * 100) / 100}B. On-chain activity is the live usage bid for SOL blockspace.`,
      href: "https://defillama.com/chain/solana",
      source: "DefiLlama",
    },
    {
      title: `${staking.stakedPct.toFixed(1)}% of SOL is staked`,
      summary: `Gross staking APR is about ${staking.aprPct.toFixed(2)}% with inflation at ${staking.inflationPct.toFixed(2)}%.`,
      href: "https://solana.com/docs/references/staking",
      source: "Solana RPC",
    },
  ];

  const etfNews = news.items.find((item) => item.categories.includes("ETFs & Institutions"));
  const risk: TakeItem =
    etf.sevenDayNet < 0
      ? {
          title: "ETF tape is the risk to watch",
          summary: `Seven-day spot SOL ETF net flow is ${etf.sevenDayNet.toFixed(1)} million USD.`,
          href: etfNews?.href ?? "https://cryptodataapi.com/etf-flows/sol",
          source: "ETF flows",
        }
      : network.health !== "ok"
        ? {
            title: "Cluster health is the risk to watch",
            summary: `RPC health is ${network.health}. ${network.clusterStatus}.`,
            href: "https://status.solana.com",
            source: "Solana status",
          }
        : {
            title: "Macro beta is the risk to watch",
            summary: "SOL is still trading with crypto beta. A sharp BTC drawdown can overwhelm otherwise constructive SOL-specific signals.",
            href: "https://www.coingecko.com/en/coins/solana",
            source: "Market",
          };

  const digest = [
    "SOL Radar — Today's Take",
    ...catalysts.map((item, i) => `${i + 1}. ${item.title} — ${item.summary} (${item.href})`),
    `Risk to Watch: ${risk.title} — ${risk.summary} (${risk.href})`,
  ].join("\n");

  return {
    catalysts,
    risk,
    digest,
    updatedAt: new Date().toISOString(),
    source: [market.source, etf.source, staking.source, defi.source, network.source, news.source].some(
      (source) => source.state !== "live",
    )
      ? cachedMeta("Synthesized from available modules", "One or more inputs were cached or fallback, so this take is not fully live.")
      : live("Synthesized from live modules"),
  };
}

export async function loadSolDashboard(force = false): Promise<SolDashboardPayload> {
  if (force) {
    // Caller clears the shared cache when a full refresh is requested.
  }
  const market = await loadSolMarket();
  const [structure, etf, staking, network, defi, news] = await Promise.all([
    loadStructure("sol"),
    loadSolEtf(),
    loadSolStaking(),
    loadSolNetwork(),
    loadSolDefi(),
    loadSolNews(),
  ]);
  return {
    asset: "sol",
    updatedAt: new Date().toISOString(),
    market,
    structure,
    take: pickSolTake(market, etf, staking, defi, network, news),
    etf,
    staking,
    network,
    defi,
    news,
  };
}

export async function loadSolMarketPulse(): Promise<{ updatedAt: string; market: MarketPulse }> {
  const market = await loadSolMarket();
  return { updatedAt: new Date().toISOString(), market };
}
