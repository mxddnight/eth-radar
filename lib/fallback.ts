import type {
  AssetId,
  EtfFlows,
  GexHeatmap,
  GoldMacro,
  GoldMarket,
  GoldRatios,
  L2Scoreboard,
  MarketPulse,
  NewsFeed,
  SolanaDefi,
  SolanaNetwork,
  SolStakingSnapshot,
  StakingSnapshot,
  StructureRead,
  TimeframeRead,
  Upgrade,
} from "./types";

export const FALLBACK_MARKET: MarketPulse = {
  asset: "eth",
  priceUsd: 1560.52,
  change24h: 2.22,
  change7d: 6.08,
  btcRatio: 0.03167,
  marketCap: 190_901_481_763,
  volume24h: 11_865_715_959,
  updatedAt: "2026-12-25T00:47:52.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "CoinGecko was unreachable. Showing a labeled snapshot with retry.",
  },
};

export const FALLBACK_SOL_MARKET: MarketPulse = {
  asset: "sol",
  priceUsd: 61.51,
  change24h: 0.4,
  change7d: -2.1,
  btcRatio: 0.001247,
  marketCap: 34_000_000_000,
  volume24h: 2_400_000_000,
  updatedAt: "2026-12-25T00:47:52.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "CoinGecko was unreachable. Showing a labeled SOL snapshot with retry.",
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

function placeholderTimeframe(timeframe: "1D" | "4H", close: number): TimeframeRead {
  return {
    timeframe,
    regime: "Chop",
    bias: "Neutral",
    adx: 16,
    ema20: close,
    ema50: close,
    ema200: close,
    atr: close * 0.03,
    atrPct: 3,
    close,
    closedAt: "2026-12-24T00:00:00.000Z",
    levels: {
      priorDayHigh: close * 1.02,
      priorDayLow: close * 0.98,
      priorWeekHigh: close * 1.05,
      priorWeekLow: close * 0.95,
      avwapSwingLow: close * 0.99,
      avwapSwingHigh: close * 1.01,
      lastSwingHigh: close * 1.03,
      lastSwingLow: close * 0.97,
    },
    setupStatus: "Watching",
    setupLabel: "Watching",
    setupLevel: null,
  };
}

export const FALLBACK_GEX: GexHeatmap = {
  spot: 0,
  netGex: 0,
  callGex: 0,
  putGex: 0,
  callWall: null,
  putWall: null,
  expiries: [],
  strikes: [],
  cells: [],
  contractCount: 0,
  openInterestEth: 0,
  asOf: "2026-12-25T00:00:00.000Z",
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail:
      "Live OKX and Deribit ETH option feeds were unreachable and no cached heat map was available. No gamma figures are shown, because a placeholder GEX map would be invented.",
  },
};

export const FALLBACK_STRUCTURE: Record<AssetId, StructureRead> = {
  eth: {
    daily: placeholderTimeframe("1D", 1560.52),
    h4: placeholderTimeframe("4H", 1560.52),
    updatedAt: "2026-12-25T00:00:00.000Z",
    source: {
      state: "fallback",
      label: "Placeholder snapshot",
      detail: "Candle sources were unreachable. Showing a labeled structure snapshot with retry.",
    },
  },
  sol: {
    daily: placeholderTimeframe("1D", 61.51),
    h4: placeholderTimeframe("4H", 61.51),
    updatedAt: "2026-12-25T00:00:00.000Z",
    source: {
      state: "fallback",
      label: "Placeholder snapshot",
      detail: "Candle sources were unreachable. Showing a labeled SOL structure snapshot with retry.",
    },
  },
  gold: {
    daily: placeholderTimeframe("1D", 3643.5),
    h4: placeholderTimeframe("4H", 3643.5),
    updatedAt: "2026-12-25T00:00:00.000Z",
    source: {
      state: "fallback",
      label: "Placeholder snapshot",
      detail: "Gold candle sources were unreachable. Showing a labeled PAXG structure snapshot with retry.",
    },
  },
};

export const FALLBACK_GOLD_MARKET: GoldMarket = {
  priceUsd: 3643.5,
  change24h: 1.12,
  change7d: -0.85,
  high52w: 5501.7,
  low52w: 3533.2,
  distHigh52wPct: -33.78,
  distLow52wPct: 3.12,
  delayed: true,
  asOf: "2026-12-24",
  session: "AM",
  cadence: "Delayed LBMA daily fix",
  delayLabel: "Delayed · LBMA AM · Dec 24, 2026",
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "Gold API and the World Gold Council LBMA Gold Price were unreachable. Showing a labeled delayed snapshot with retry.",
  },
};

export const FALLBACK_GOLD_RATIOS: GoldRatios = {
  btcUsd: 49348,
  ethUsd: 1564.05,
  solUsd: 61.35,
  goldUsd: 3643.5,
  btcGold: 49348 / 3643.5,
  ethGold: 1564.05 / 3643.5,
  solGold: 61.35 / 3643.5,
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "CoinGecko or the gold print was unreachable. Showing labeled BTC/ETH/SOL gold ratios with retry.",
  },
};

export const FALLBACK_GOLD_MACRO: GoldMacro = {
  nominal10y: 5.02,
  nominal10yDate: "2026-12-22",
  real10y: 2.86,
  real10yDate: "2026-12-22",
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "FRED DGS10 and DFII10 were unreachable. Showing a labeled yield snapshot with retry.",
  },
};

export const SOL_ISSUER_CUMULATIVE_AS_OF = "2026-12-25";

export const SOL_ISSUER_CUMULATIVE_M: Record<string, number> = {
  BSOL: 1077.5,
  VSOL: 19.1,
  FSOL: 211.9,
  TSOL: -100.2,
  SOEZ: 12.6,
  MSOL: 38.0,
  GSOL: 122.9,
};

export const FALLBACK_SOL_ETF: EtfFlows = {
  dailyNet: 4.1,
  dailyDate: "2026-12-24",
  sevenDayNet: -2.3,
  cumulative: 1390,
  issuerCumulativeAsOf: SOL_ISSUER_CUMULATIVE_AS_OF,
  updatedAt: "2026-12-25T00:00:00.000Z",
  days: [
    { date: "2026-12-16", net: 0, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-17", net: 0, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-18", net: 0, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-21", net: -6.4, issuers: { BSOL: -6.5, VSOL: 0, FSOL: 0, TSOL: 0.1, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-22", net: 0, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-23", net: 0, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 0 } },
    { date: "2026-12-24", net: 4.1, issuers: { BSOL: 0, VSOL: 0, FSOL: 0, TSOL: 0, SOEZ: 0, MSOL: 0, GSOL: 4.1 } },
  ],
  issuers: [
    { ticker: "BSOL", name: "Bitwise Solana Staking ETF", issuer: "Bitwise", daily: 0, sevenDay: -6.5, cumulative: 1077.5 },
    { ticker: "VSOL", name: "VanEck Solana ETF", issuer: "VanEck", daily: 0, sevenDay: 0, cumulative: 19.1 },
    { ticker: "FSOL", name: "Fidelity Solana Fund", issuer: "Fidelity", daily: 0, sevenDay: 0, cumulative: 211.9 },
    { ticker: "TSOL", name: "21Shares Solana ETF", issuer: "21Shares", daily: 0, sevenDay: 0.1, cumulative: -100.2 },
    { ticker: "SOEZ", name: "Franklin Solana ETF", issuer: "Franklin", daily: 0, sevenDay: 0, cumulative: 12.6 },
    { ticker: "MSOL", name: "Morgan Stanley Solana Trust", issuer: "Morgan Stanley", daily: 0, sevenDay: 0, cumulative: 38.0 },
    { ticker: "GSOL", name: "Grayscale Solana Trust", issuer: "Grayscale", daily: 4.1, sevenDay: 4.1, cumulative: 122.9 },
  ],
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "SOL ETF HTML scrape failed. Figures are a labeled Farside-based snapshot in US$ millions.",
  },
};

export const FALLBACK_SOL_STAKING: SolStakingSnapshot = {
  stakedPct: 65.1,
  stakedSol: 416_540_289,
  totalSupplySol: 639_857_730,
  inflationPct: 3.5,
  aprPct: 5.37,
  apyPct: 5.51,
  validatorCount: 642,
  epoch: 1124,
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "Solana RPC staking reads failed. Showing a labeled snapshot with retry.",
  },
};

export const FALLBACK_SOL_NETWORK: SolanaNetwork = {
  tps: 1450,
  nonVoteTps: 1450,
  slotTimeMs: 400,
  health: "unknown",
  clusterStatus: "Status unavailable",
  medianPriorityFee: 0,
  baseFeeLamports: 5000,
  sampleCount: 0,
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "Official Solana RPC and status feeds were unreachable. Showing a labeled snapshot with retry.",
  },
};

export const FALLBACK_SOL_DEFI: SolanaDefi = {
  tvl: 4_123_924_064,
  tvlChange7d: null,
  dexVolume24h: 1_385_873_471,
  dexVolume7d: 7_227_439_319,
  dexChange1d: 11.4,
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "DefiLlama was unreachable. Showing a labeled Solana TVL and DEX snapshot with retry.",
  },
};

export const FALLBACK_SOL_NEWS: NewsFeed = {
  failedSources: ["CoinDesk", "The Block", "Decrypt", "SolanaFloor"],
  updatedAt: "2026-12-25T00:00:00.000Z",
  source: {
    state: "fallback",
    label: "Placeholder snapshot",
    detail: "SOL news feeds were blocked. Showing labeled placeholder headlines with retry.",
  },
  items: [
    {
      id: "sol-fb-1",
      source: "SolanaFloor",
      headline: "Solana Seeker hardware and app launches stay in focus",
      publishedAt: "2026-12-24T16:00:00.000Z",
      takeaway: "Placeholder: ecosystem shipping remains a live SOL demand signal.",
      href: "https://solanafloor.com/",
      categories: ["Protocol & Upgrades"],
    },
    {
      id: "sol-fb-2",
      source: "CoinDesk",
      headline: "Spot SOL ETF tape stays mixed after a quiet week",
      publishedAt: "2026-12-24T21:00:00.000Z",
      takeaway: "Placeholder: watch whether GSOL creations offset Bitwise redemptions.",
      href: "https://www.coindesk.com/",
      categories: ["ETFs & Institutions"],
    },
    {
      id: "sol-fb-3",
      source: "The Block",
      headline: "Solana DEX volume remains a core on-chain activity print",
      publishedAt: "2026-12-24T12:00:00.000Z",
      takeaway: "Placeholder: DEX volume is a live usage signal for SOL blockspace.",
      href: "https://www.theblock.co/",
      categories: ["L2s & DeFi"],
    },
    {
      id: "sol-fb-4",
      source: "Decrypt",
      headline: "Exploit probes keep Solana DeFi risk in view",
      publishedAt: "2026-12-24T10:00:00.000Z",
      takeaway: "Placeholder: application-layer incidents can hit SOL beta even if the cluster stays healthy.",
      href: "https://decrypt.co/",
      categories: ["Risks"],
    },
  ],
};
