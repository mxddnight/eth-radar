export type SourceState = "live" | "cached" | "fallback";

export type SourceMeta = {
  state: SourceState;
  label: string;
  detail?: string;
};

export type MarketPulse = {
  priceUsd: number;
  change24h: number;
  change7d: number;
  ethBtc: number;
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

export type DashboardPayload = {
  updatedAt: string;
  market: MarketPulse;
  take: TodaysTake;
  etf: EtfFlows;
  staking: StakingSnapshot;
  upgrades: Upgrade[];
  l2: L2Scoreboard;
  news: NewsFeed;
};
