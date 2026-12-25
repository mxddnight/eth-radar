import type {
  EtfFlows,
  L2Scoreboard,
  MarketPulse,
  NewsFeed,
  StakingSnapshot,
  Upgrade,
} from "./types";

export const FALLBACK_MARKET: MarketPulse = {
  priceUsd: 1560.52,
  change24h: 2.22,
  change7d: 6.08,
  ethBtc: 0.03167,
  marketCap: 190_901_481_763,
  volume24h: 11_865_715_959,
  updatedAt: "2026-12-25T00:47:52.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "CoinGecko was unreachable. Showing a labeled snapshot with retry.",
  },
};

export const FALLBACK_ETF: EtfFlows = {
  dailyNet: -13.7,
  dailyDate: "2026-12-23",
  sevenDayNet: 60.6,
  cumulative: 10_638,
  issuerCumulativeAsOf: "2026-12-25",
  updatedAt: "2026-12-25T00:00:00.000Z",
  days: [
    { date: "2026-12-15", net: 14.0, issuers: { ETHA: 14.0, ETHB: 0, FETH: 0, ETHW: 0, ETHE: 0, ETH: 0 } },
    { date: "2026-12-16", net: -12.0, issuers: { ETHA: 0, ETHB: 0, FETH: 0, ETHW: 0, ETHE: -10.8, ETH: -1.2 } },
    { date: "2026-12-17", net: 49.2, issuers: { ETHA: 48.5, ETHB: 0, FETH: 0, ETHW: 0, ETHE: 0, ETH: 0 } },
    { date: "2026-12-18", net: 43.0, issuers: { ETHA: 37.9, ETHB: 0, FETH: -4.5, ETHW: 0, ETHE: 9.6, ETH: 0 } },
    { date: "2026-12-21", net: 26.6, issuers: { ETHA: 14.6, ETHB: 0, FETH: 5.8, ETHW: 0, ETHE: 0, ETH: 6.2 } },
    { date: "2026-12-22", net: -32.5, issuers: { ETHA: -32.5, ETHB: 0, FETH: 0, ETHW: 0, ETHE: 0, ETH: 0 } },
    { date: "2026-12-23", net: -13.7, issuers: { ETHA: -13.7, ETHB: 0, FETH: 0, ETHW: 0, ETHE: 0, ETH: 0 } },
  ],
  issuers: [
    { ticker: "ETHA", name: "iShares Ethereum Trust", issuer: "BlackRock", daily: -13.7, sevenDay: 41.3, cumulative: 10768 },
    { ticker: "ETHB", name: "iShares Staked Ethereum Trust", issuer: "BlackRock", daily: 0, sevenDay: 0, cumulative: 619 },
    { ticker: "ETH", name: "Grayscale Ethereum Mini Trust", issuer: "Grayscale", daily: 0, sevenDay: 5.0, cumulative: 1855 },
    { ticker: "ETHE", name: "Grayscale Ethereum Trust", issuer: "Grayscale", daily: 0, sevenDay: -1.2, cumulative: -5537 },
    { ticker: "FETH", name: "Fidelity Ethereum Fund", issuer: "Fidelity", daily: 0, sevenDay: 1.3, cumulative: 2235 },
    { ticker: "ETHW", name: "Bitwise Ethereum ETF", issuer: "Bitwise", daily: 0, sevenDay: 0, cumulative: 387 },
  ],
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "Live ETF flow pages were blocked. Figures are a labeled Farside-based snapshot in US$ millions.",
  },
};

export const FALLBACK_STAKING: StakingSnapshot = {
  stakedPct: 36.47,
  stakedEth: 44_606_510,
  entryQueueEth: 178_146,
  exitQueueEth: 1_380_028,
  entryWaitDays: 3.1,
  exitWaitDays: 25.07,
  entryQueue7dAgo: 295_467,
  exitQueue7dAgo: 1_505_254,
  queueTrend: "exit-heavy",
  issuance24h: 2917,
  burn24h: 33.2,
  netIssuance24h: 2884,
  asOf: "2026-12-23",
  updatedAt: "2026-12-23T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "Staking sources were unreachable. Showing a labeled snapshot with retry.",
  },
};

export const UPGRADES: Upgrade[] = [
  {
    id: "glamsterdam",
    name: "Glamsterdam",
    status: "Testing on testnets",
    window: "January 26, 2027 · Date not yet confirmed",
    eips: ["EIP-7732 ePBS", "EIP-7928 Block-Level Access Lists", "EIP-8037/8038 gas pricing"],
    summary:
      "Live on Sepolia since 6 Oct 2026 and Hoodi since 15 Dec 2026. Consensus specs list mainnet epoch 505,600.",
    bullish:
      "Enshrined proposer-builder separation and block-level access lists raise L1 throughput and make Ethereum cheaper to use at scale, which supports fee demand and ETH settlement value.",
    href: "https://ethereum.org/roadmap/glamsterdam/",
  },
  {
    id: "hegota",
    name: "Hegotá",
    status: "Testing on devnets",
    window: "Q2 2027 · Date not yet confirmed",
    eips: ["EIP-8141 Frame transactions", "EIP-7701 / PQ account path", "EIP-4758 SELFDESTRUCT deactivation"],
    summary:
      "Hegotá is in joint devnet testing. Frame transactions are the headliner, with post-quantum account migration as a core goal.",
    bullish:
      "Native account abstraction and a migration path to quantum-resistant signatures keep ETH as the settlement asset for the next security era, which is a long-duration bid for the asset.",
    href: "https://ethereum.org/roadmap/hegota/",
  },
  {
    id: "pq",
    name: "Post-Quantum Security",
    status: "H1 2027",
    window: "Target: H1 2027 Ethereum is post-quantum",
    eips: ["EIP-8141 Frame Tx", "EIP-8558 PQ Orbit", "leanXMSS / leanSPHINCS"],
    summary:
      "The Ethereum Foundation made post-quantum and post-AI security its top priority. Hegotá covers execution-layer accounts; Izar is the candidate consensus step.",
    bullish:
      "A credible PQ timeline reduces the largest long-term cryptographic risk to ETH balances and staking, which is a prerequisite for institutions treating ETH as a reserve-grade asset.",
    href: "https://pq.ethereum.org/plan/",
  },
  {
    id: "lean",
    name: "Lean Ethereum",
    status: "Not production ready, work in progress",
    window: "Status, 23 Dec 2026",
    eips: ["leanVM", "leanXMSS aggregation", "Minimmit / decoupled finality research"],
    summary:
      "Lean Ethereum is the research track for hash-based signatures, recursive proofs, and a simpler consensus stack. leanVM shipped test bindings but is not production ready.",
    bullish:
      "If Lean Ethereum lands, Ethereum keeps security and decentralization while signature aggregation and proving get cheaper — a structural upgrade to ETH monetary premium.",
    href: "https://pq.ethereum.org/briefs/leanvm/",
  },
];

const FALLBACK_ETH_USD = 1560.52;
const FALLBACK_ETH_USD_7D = FALLBACK_ETH_USD / 1.0608;

function fallbackL2Row(name: string, tvl: number, change7d: number, share: number) {
  const tvlEth = tvl / FALLBACK_ETH_USD;
  const priorUsd = tvl / (1 + change7d / 100);
  const priorEth = priorUsd / FALLBACK_ETH_USD_7D;
  return {
    name,
    tvl,
    tvlEth,
    change7d,
    change7dEth: ((tvlEth - priorEth) / priorEth) * 100,
    share,
  };
}

export const FALLBACK_L2: L2Scoreboard = {
  totalTvl: 6_650_000_000,
  totalTvlEth: 6_650_000_000 / FALLBACK_ETH_USD,
  ethUsd: FALLBACK_ETH_USD,
  ethUsd7dAgo: FALLBACK_ETH_USD_7D,
  updatedAt: "2026-12-25T00:00:00.000Z",
  rows: [
    fallbackL2Row("Base", 4_166_428_362, 12.16, 62.7),
    fallbackL2Row("Arbitrum", 1_097_886_185, 6.89, 16.5),
    fallbackL2Row("Robinhood Chain", 997_060_614, 5.78, 15.0),
    fallbackL2Row("Optimism", 389_499_163, 9.79, 5.9),
  ],
  rwa: {
    tvl: 1_137_680_923,
    changeHint: "Ethereum RWA TVL remains a multi-billion-dollar settlement niche.",
    leaders: [
      { name: "Ethena USDtb", tvl: 305_751_575 },
      { name: "Re", tvl: 259_151_991 },
      { name: "Theo Network thUSD", tvl: 125_658_253 },
    ],
  },
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "DefiLlama was unreachable. Showing a labeled L2 snapshot with retry.",
  },
};

export const ISSUER_CUMULATIVE_AS_OF = "2026-12-25";

export const ISSUER_CUMULATIVE_M: Record<string, number> = {
  ETHA: 10768,
  ETHB: 619,
  ETH: 1855,
  ETHE: -5537,
  FETH: 2235,
  ETHW: 387,
};

export const FALLBACK_NEWS: NewsFeed = {
  failedSources: ["CoinDesk", "The Block", "Decrypt", "Ethereum Foundation", "Vitalik Buterin"],
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "News feeds were blocked. Showing labeled placeholder headlines with retry.",
  },
  items: [
    {
      id: "fb-1",
      source: "Ethereum Foundation",
      headline: "Glamsterdam Hoodi activation keeps January mainnet window in view",
      publishedAt: "2026-12-15T19:12:24.000Z",
      takeaway: "Placeholder: Hoodi fork success is the remaining gate for the January L1 upgrade.",
      href: "https://blog.ethereum.org/2026/12/01/glamsterdam-hoodi-reschedule",
      categories: ["Protocol & Upgrades"],
    },
    {
      id: "fb-2",
      source: "CoinDesk",
      headline: "Spot ETH ETF tape stays mixed as issuers report daily creations",
      publishedAt: "2026-12-23T21:00:00.000Z",
      takeaway: "Placeholder: watch whether ETHA creations offset FETH and mini-trust redemptions.",
      href: "https://www.coindesk.com/",
      categories: ["ETFs & Institutions"],
    },
    {
      id: "fb-3",
      source: "The Block",
      headline: "Base and Robinhood Chain keep Ethereum L2 TVL concentrated",
      publishedAt: "2026-12-24T16:00:00.000Z",
      takeaway: "Placeholder: L2 TVL growth is a live demand signal for ETH blockspace.",
      href: "https://www.theblock.co/",
      categories: ["L2s & DeFi"],
    },
    {
      id: "fb-4",
      source: "Decrypt",
      headline: "Exit queue remains the staking risk to watch into year-end",
      publishedAt: "2026-12-24T12:00:00.000Z",
      takeaway: "Placeholder: a long exit queue can slow unstaking, but also signals locked supply.",
      href: "https://decrypt.co/",
      categories: ["Risks"],
    },
    {
      id: "fb-5",
      source: "Vitalik Buterin",
      headline: "Notes on Ethereum’s post-quantum transition",
      publishedAt: "2026-12-08T00:00:00.000Z",
      takeaway: "Placeholder: PQ migration is now a first-order roadmap item, not a distant research topic.",
      href: "https://vitalik.eth.limo/",
      categories: ["Protocol & Upgrades"],
    },
  ],
};
