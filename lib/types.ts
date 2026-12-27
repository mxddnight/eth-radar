export type SourceState = "live" | "cached" | "fallback";

export type AssetId = "eth" | "sol" | "gold";

export type SourceMeta = {
  state: SourceState;
  label: string;
  detail?: string;
};

export type MarketPulse = {
  asset: AssetId;
  priceUsd: number;
  change24h: number;
  change7d: number;
  btcRatio: number;
  marketCap: number;
  volume24h: number;
  updatedAt: string;
  source: SourceMeta;
};

export type TakeItem = {
  title: string;
  summary: string;
  href: string;
  source: string;
};

export type TodaysTake = {
  catalysts: TakeItem[];
  risk: TakeItem;
  digest: string;
  updatedAt: string;
  source: SourceMeta;
};

export type EtfDay = {
  date: string;
  net: number;
  issuers: Record<string, number>;
};

export type EtfIssuerRow = {
  ticker: string;
  name: string;
  issuer: string;
  daily: number | null;
  sevenDay: number;
  cumulative: number | null;
};

export type EtfFlows = {
  dailyNet: number | null;
  dailyDate: string | null;
  sevenDayNet: number;
  cumulative: number | null;
  issuerCumulativeAsOf: string;
  updatedAt: string;
  days: EtfDay[];
  issuers: EtfIssuerRow[];
  source: SourceMeta;
};

export type StakingSnapshot = {
  stakedPct: number;
  stakedEth: number;
  entryQueueEth: number;
  exitQueueEth: number;
  entryWaitDays: number;
  exitWaitDays: number;
  entryQueue7dAgo: number | null;
  exitQueue7dAgo: number | null;
  queueTrend: "entry-heavy" | "exit-heavy" | "balanced";
  issuance24h: number;
  burn24h: number;
  netIssuance24h: number;
  asOf: string;
  updatedAt: string;
  source: SourceMeta;
};

export type UpgradeStatus =
  | "Testing on testnets"
  | "Testing on devnets"
  | "H1 2027"
  | "Not production ready, work in progress";

export type Upgrade = {
  id: string;
  name: string;
  status: UpgradeStatus;
  window: string;
  eips: string[];
  summary: string;
  bullish: string;
  href: string;
};

export type L2Row = {
  name: string;
  tvl: number;
  tvlEth: number | null;
  change7d: number | null;
  change7dEth: number | null;
  share: number;
};

export type L2Scoreboard = {
  rows: L2Row[];
  totalTvl: number;
  totalTvlEth: number | null;
  ethUsd: number | null;
  ethUsd7dAgo: number | null;
  updatedAt: string;
  rwa: {
    tvl: number;
    changeHint: string;
    leaders: { name: string; tvl: number }[];
  };
  source: SourceMeta;
};

export type NewsCategory =
  | "Protocol & Upgrades"
  | "ETFs & Institutions"
  | "L2s & DeFi"
  | "Risks";

export type NewsItem = {
  id: string;
  source: string;
  headline: string;
  publishedAt: string;
  takeaway: string;
  href: string;
  categories: NewsCategory[];
};

export type NewsFeed = {
  items: NewsItem[];
  failedSources: string[];
  updatedAt: string;
  source: SourceMeta;
};

export type Regime = "Trend" | "Chop";
export type Bias = "Bullish" | "Bearish" | "Neutral";
export type SetupStatus = "Watching" | "Broke" | "Retesting" | "Retest held";

export type StructureLevels = {
  priorDayHigh: number;
  priorDayLow: number;
  priorWeekHigh: number;
  priorWeekLow: number;
  avwapSwingLow: number | null;
  avwapSwingHigh: number | null;
  lastSwingHigh: number | null;
  lastSwingLow: number | null;
};

export type TimeframeRead = {
  timeframe: "1D" | "4H";
  regime: Regime;
  bias: Bias;
  adx: number;
  ema20: number;
  ema50: number;
  ema200: number;
  atr: number;
  atrPct: number;
  close: number;
  closedAt: string;
  levels: StructureLevels;
  setupStatus: SetupStatus;
  setupLabel: string;
  setupLevel: string | null;
};

export type StructureRead = {
  daily: TimeframeRead;
  h4: TimeframeRead;
  updatedAt: string;
  source: SourceMeta;
};

export type GexCell = {
  strike: number;
  expiry: string;
  callGex: number;
  putGex: number;
};

export type GexStrikeRow = {
  strike: number;
  total: number;
  call: number;
  put: number;
  naiveNet: number;
};

export type GexHeatmap = {
  asOf: string;
  spot: number;
  spotSource: string;
  sinceExpiry: string | null;
  oiTotal: number;
  expiries: string[];
  strikes: number[];
  cells: GexCell[];
  byStrike: GexStrikeRow[];
  callWall: number;
  putWall: number;
  flip: number | null;
  note: string;
};

export type SolanaNetwork = {
  tps: number;
  nonVoteTps: number;
  slotTimeMs: number;
  health: string;
  clusterStatus: string;
  medianPriorityFee: number;
  baseFeeLamports: number;
  sampleCount: number;
  updatedAt: string;
  source: SourceMeta;
};

export type SolanaDefi = {
  tvl: number;
  tvlChange7d: number | null;
  dexVolume24h: number;
  dexVolume7d: number;
  dexChange1d: number | null;
  updatedAt: string;
  source: SourceMeta;
};

export type SolStakingSnapshot = {
  stakedPct: number;
  stakedSol: number;
  totalSupplySol: number;
  inflationPct: number;
  aprPct: number;
  apyPct: number;
  validatorCount: number;
  epoch: number;
  updatedAt: string;
  source: SourceMeta;
};

export type EthDashboardPayload = {
  asset: "eth";
  updatedAt: string;
  market: MarketPulse;
  structure: StructureRead;
  gex: GexHeatmap;
  take: TodaysTake;
  etf: EtfFlows;
  staking: StakingSnapshot;
  upgrades: Upgrade[];
  l2: L2Scoreboard;
  news: NewsFeed;
};

export type SolDashboardPayload = {
  asset: "sol";
  updatedAt: string;
  market: MarketPulse;
  structure: StructureRead;
  take: TodaysTake;
  etf: EtfFlows;
  staking: SolStakingSnapshot;
  network: SolanaNetwork;
  defi: SolanaDefi;
  news: NewsFeed;
};

export type GoldMarket = {
  priceUsd: number;
  change24h: number;
  change7d: number;
  high52w: number;
  low52w: number;
  distHigh52wPct: number;
  distLow52wPct: number;
  delayed: boolean;
  asOf: string;
  session?: "AM" | "PM";
  cadence: string;
  delayLabel?: string;
  updatedAt: string;
  source: SourceMeta;
};

export type GoldRatios = {
  btcUsd: number;
  ethUsd: number;
  solUsd: number;
  goldUsd: number;
  btcGold: number;
  ethGold: number;
  solGold: number;
  updatedAt: string;
  source: SourceMeta;
};

export type GoldMacro = {
  nominal10y: number;
  nominal10yDate: string;
  real10y: number;
  real10yDate: string;
  updatedAt: string;
  source: SourceMeta;
};

export type GoldDashboardPayload = {
  asset: "gold";
  updatedAt: string;
  market: GoldMarket;
  structure: StructureRead;
  ratios: GoldRatios;
  macro: GoldMacro;
};

export type DashboardPayload = EthDashboardPayload | SolDashboardPayload | GoldDashboardPayload;
