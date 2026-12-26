import { cached, cachedMeta, live, parseJson, stale, store } from "./cache";
import { FALLBACK_GEX } from "./fallback";
import { fetchAllowed } from "./safe-fetch";
import type { GexCell, GexHeatmap } from "./types";

const GEX_TTL_MS = 60_000;
const INSTRUMENT_TTL_MS = 10 * 60_000;
const MAX_STRIKES = 28;
const SPOT_BAND = 0.28;

type ContractGex = {
  strike: number;
  expiry: string;
  expiryTs: number;
  isCall: boolean;
  oiEth: number;
  gex: number;
};

type OkxSummary = {
  instId: string;
  gammaBS: string;
  fwdPx: string;
  ts: string;
};

type OkxOi = {
  instId: string;
  oiCcy: string;
  ts: string;
};

type OkxInstrument = {
  instId: string;
  stk: string;
  expTime: string;
  optType: string;
  state: string;
};

type DeribitBook = {
  instrument_name: string;
  open_interest: number;
  mark_iv: number;
  underlying_price: number;
  interest_rate?: number;
  creation_timestamp: number;
};

type DeribitInstrument = {
  instrument_name: string;
  strike: number;
  expiration_timestamp: number;
  option_type: "call" | "put";
  contract_size: number;
  is_active: boolean;
};

function nPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

/** Black-Scholes gamma, matching Deribit's published option gamma. */
export function blackScholesGamma(spot: number, strike: number, years: number, iv: number, rate = 0): number {
  if (spot <= 0 || strike <= 0 || years <= 0 || iv <= 0) return 0;
  const vol = iv * Math.sqrt(years);
  const d1 = (Math.log(spot / strike) + (rate + 0.5 * iv * iv) * years) / vol;
  return nPdf(d1) / (spot * vol);
}

/** Dollar gamma for a 1% spot move. Calls +, puts −, dealer-short-options convention. */
export function dollarGex(gamma: number, oiEth: number, spot: number, isCall: boolean): number {
  const raw = gamma * oiEth * spot * spot * 0.01;
  return isCall ? raw : -raw;
}

function isoDateFromMs(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function parseOkxExpiry(expTime: string): { expiry: string; expiryTs: number } | null {
  const expiryTs = Number(expTime);
  if (!Number.isFinite(expiryTs) || expiryTs <= 0) return null;
  return { expiry: isoDateFromMs(expiryTs), expiryTs };
}

function parseDeribitName(name: string): { expiryLabel: string; strike: number; isCall: boolean } | null {
  const match = name.match(/^ETH-(\d{1,2}[A-Z]{3}\d{2})-(\d+(?:\.\d+)?)-([CP])$/);
  if (!match) return null;
  return { expiryLabel: match[1], strike: Number(match[2]), isCall: match[3] === "C" };
}

function yearsUntil(expiryTs: number, now = Date.now()): number {
  return Math.max((expiryTs - now) / (365.25 * 24 * 3600 * 1000), 1 / (365.25 * 24));
}

function pickStrikes(contracts: ContractGex[], spot: number): number[] {
  const byStrike = new Map<number, number>();
  for (const row of contracts) {
    byStrike.set(row.strike, (byStrike.get(row.strike) ?? 0) + Math.abs(row.gex));
  }
  const near = [...byStrike.keys()].filter((strike) => Math.abs(strike / spot - 1) <= SPOT_BAND);
  const ranked = (near.length >= 8 ? near : [...byStrike.keys()]).sort(
    (a, b) => (byStrike.get(b) ?? 0) - (byStrike.get(a) ?? 0),
  );
  const chosen = new Set(ranked.slice(0, MAX_STRIKES));
  const nearest = [...byStrike.keys()].sort((a, b) => Math.abs(a - spot) - Math.abs(b - spot))[0];
  if (nearest !== undefined) chosen.add(nearest);
  return [...chosen].sort((a, b) => b - a);
}

function buildHeatmap(
  contracts: ContractGex[],
  spot: number,
  asOf: string,
  source: GexHeatmap["source"],
): GexHeatmap {
  if (!Number.isFinite(spot) || spot <= 0) throw new Error("ETH spot missing");
  const liveContracts = contracts.filter((row) => row.oiEth > 0 && Number.isFinite(row.gex) && row.expiryTs > Date.now() - 60_000);
  if (liveContracts.length < 20) throw new Error("Too few ETH option contracts with open interest");

  const expiries = [...new Set(liveContracts.map((row) => row.expiry))].sort();
  const strikes = pickStrikes(liveContracts, spot);
  const strikeSet = new Set(strikes);
  const expirySet = new Set(expiries);
  const cells = new Map<string, GexCell>();

  for (const strike of strikes) {
    for (const expiry of expiries) {
      cells.set(`${strike}|${expiry}`, {
        strike,
        expiry,
        callGex: 0,
        putGex: 0,
        netGex: 0,
        callOi: 0,
        putOi: 0,
      });
    }
  }

  let callGex = 0;
  let putGex = 0;
  let openInterestEth = 0;
  const strikeNet = new Map<number, number>();

  for (const row of liveContracts) {
    openInterestEth += row.oiEth;
    if (row.isCall) callGex += row.gex;
    else putGex += row.gex;
    strikeNet.set(row.strike, (strikeNet.get(row.strike) ?? 0) + row.gex);
    if (!strikeSet.has(row.strike) || !expirySet.has(row.expiry)) continue;
    const cell = cells.get(`${row.strike}|${row.expiry}`);
    if (!cell) continue;
    if (row.isCall) {
      cell.callGex += row.gex;
      cell.callOi += row.oiEth;
    } else {
      cell.putGex += row.gex;
      cell.putOi += row.oiEth;
    }
    cell.netGex = cell.callGex + cell.putGex;
  }

  let callWall: number | null = null;
  let putWall: number | null = null;
  let maxCall = 0;
  let minPut = 0;
  for (const [strike, net] of strikeNet) {
    if (net > maxCall) {
      maxCall = net;
      callWall = strike;
    }
    if (net < minPut) {
      minPut = net;
      putWall = strike;
    }
  }

  return {
    spot,
    netGex: callGex + putGex,
    callGex,
    putGex,
    callWall,
    putWall,
    expiries,
    strikes,
    cells: [...cells.values()],
    contractCount: liveContracts.length,
    openInterestEth,
    asOf,
    updatedAt: new Date().toISOString(),
    source,
  };
}

async function loadOkxInstruments(): Promise<OkxInstrument[]> {
  const fresh = cached<OkxInstrument[]>("gex-okx-inst", INSTRUMENT_TTL_MS);
  if (fresh) return fresh;
  const text = await fetchAllowed("https://www.okx.com/api/v5/public/instruments?instType=OPTION&instFamily=ETH-USD", {
    maxBytes: 2_000_000,
  });
  const body = parseJson<{ code: string; data: OkxInstrument[] }>(text);
  if (body.code !== "0" || !Array.isArray(body.data) || body.data.length < 20) {
    throw new Error("OKX ETH option instruments missing");
  }
  return store(
    "gex-okx-inst",
    body.data.filter((row) => row.state === "live"),
  );
}

async function loadOkxGex(): Promise<GexHeatmap> {
  const [summaryText, oiText, instruments, indexText] = await Promise.all([
    fetchAllowed("https://www.okx.com/api/v5/public/opt-summary?instFamily=ETH-USD", { maxBytes: 2_000_000 }),
    fetchAllowed("https://www.okx.com/api/v5/public/open-interest?instType=OPTION&instFamily=ETH-USD", {
      maxBytes: 2_000_000,
    }),
    loadOkxInstruments(),
    fetchAllowed("https://www.okx.com/api/v5/market/index-tickers?instId=ETH-USD"),
  ]);
  const summary = parseJson<{ code: string; data: OkxSummary[] }>(summaryText);
  const oi = parseJson<{ code: string; data: OkxOi[] }>(oiText);
  const index = parseJson<{ code: string; data: Array<{ idxPx: string; ts: string }> }>(indexText);
  if (summary.code !== "0" || oi.code !== "0") throw new Error("OKX ETH options feed failed");

  const oiById = new Map(oi.data.map((row) => [row.instId, row]));
  const instById = new Map(instruments.map((row) => [row.instId, row]));
  const spot = Number(index.data?.[0]?.idxPx) || Number(summary.data[0]?.fwdPx);
  if (!Number.isFinite(spot) || spot <= 0) throw new Error("OKX ETH spot missing");
  const contracts: ContractGex[] = [];
  let latestTs = Number(index.data?.[0]?.ts) || 0;

  for (const row of summary.data) {
    const meta = instById.get(row.instId);
    const interest = oiById.get(row.instId);
    if (!meta || !interest) continue;
    const expiry = parseOkxExpiry(meta.expTime);
    const strike = Number(meta.stk);
    const gamma = Number(row.gammaBS);
    const oiEth = Number(interest.oiCcy);
    if (!expiry || !Number.isFinite(strike) || !Number.isFinite(gamma) || !Number.isFinite(oiEth)) continue;
    const ts = Math.max(Number(row.ts) || 0, Number(interest.ts) || 0);
    if (ts > latestTs) latestTs = ts;
    contracts.push({
      strike,
      expiry: expiry.expiry,
      expiryTs: expiry.expiryTs,
      isCall: meta.optType === "C",
      oiEth,
      gex: dollarGex(gamma, oiEth, spot, meta.optType === "C"),
    });
  }

  const asOf = latestTs ? new Date(latestTs).toISOString() : new Date().toISOString();
  return buildHeatmap(
    contracts,
    spot,
    asOf,
    live(
      "OKX ETH-USD options",
      "Live public OKX gammaBS and open interest. Dollar GEX is gamma × OI × spot² × 1%, calls positive and puts negative.",
    ),
  );
}

async function loadDeribitInstruments(): Promise<DeribitInstrument[]> {
  const fresh = cached<DeribitInstrument[]>("gex-deribit-inst", INSTRUMENT_TTL_MS);
  if (fresh) return fresh;
  const text = await fetchAllowed(
    "https://www.deribit.com/api/v2/public/get_instruments?currency=ETH&kind=option&expired=false",
    { maxBytes: 2_000_000 },
  );
  const body = parseJson<{ result: DeribitInstrument[] }>(text);
  if (!Array.isArray(body.result) || body.result.length < 20) throw new Error("Deribit ETH option instruments missing");
  return store(
    "gex-deribit-inst",
    body.result.filter((row) => row.is_active),
  );
}

async function loadDeribitGex(): Promise<GexHeatmap> {
  const [bookText, instruments] = await Promise.all([
    fetchAllowed("https://www.deribit.com/api/v2/public/get_book_summary_by_currency?currency=ETH&kind=option", {
      maxBytes: 2_000_000,
    }),
    loadDeribitInstruments(),
  ]);
  const book = parseJson<{ result: DeribitBook[] }>(bookText);
  if (!Array.isArray(book.result) || book.result.length < 20) throw new Error("Deribit ETH option book missing");
  const instByName = new Map(instruments.map((row) => [row.instrument_name, row]));
  const contracts: ContractGex[] = [];
  let spot = 0;
  let latestTs = 0;

  for (const row of book.result) {
    const meta = instByName.get(row.instrument_name);
    const parsed = parseDeribitName(row.instrument_name);
    if (!meta || !parsed) continue;
    const iv = Number(row.mark_iv) / 100;
    const underlying = Number(row.underlying_price);
    const oiEth = Number(row.open_interest) * (meta.contract_size || 1);
    if (!Number.isFinite(iv) || !Number.isFinite(underlying) || underlying <= 0) continue;
    if (underlying > 0) spot = underlying;
    const gamma = blackScholesGamma(underlying, meta.strike, yearsUntil(meta.expiration_timestamp), iv, Number(row.interest_rate) || 0);
    const ts = Number(row.creation_timestamp) || 0;
    if (ts > latestTs) latestTs = ts;
    contracts.push({
      strike: meta.strike,
      expiry: isoDateFromMs(meta.expiration_timestamp),
      expiryTs: meta.expiration_timestamp,
      isCall: parsed.isCall,
      oiEth,
      gex: dollarGex(gamma, oiEth, underlying, parsed.isCall),
    });
  }

  const asOf = latestTs ? new Date(latestTs).toISOString() : new Date().toISOString();
  return buildHeatmap(
    contracts,
    spot,
    asOf,
    live(
      "Deribit ETH options",
      "OKX live options feed failed. Gamma is Black-Scholes from Deribit live mark IV and spot. Deribit publishes option open interest with an 8-hour delay.",
    ),
  );
}

export async function loadGex(): Promise<GexHeatmap> {
  const fresh = cached<GexHeatmap>("gex", GEX_TTL_MS);
  if (fresh) return fresh;
  try {
    return store("gex", await loadOkxGex());
  } catch {
    try {
      return store("gex", await loadDeribitGex());
    } catch {
      const old = stale<GexHeatmap>("gex");
      if (old) {
        return {
          ...old,
          source: cachedMeta("GEX cache", "Live OKX and Deribit option feeds failed; showing last good heat map."),
        };
      }
      return FALLBACK_GEX;
    }
  }
}
