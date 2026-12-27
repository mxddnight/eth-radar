// gex.ts — ETH options gamma module for ETH Radar
// Data: Deribit public API (no key needed). Contract size = 1 ETH.
// Exposes: fetchGex() -> { asOf, spot, spotSource, stale, sinceExpiry, oiTotal,
//   expiries, strikes, cells, byStrike, callWall, putWall, flip }

const DERIBIT = "https://www.deribit.com/api/v2/public";
const STALE_MS = 5 * 60 * 1000;

type Row = {
  instrument_name: string;     // e.g. ETH-29DEC26-1600-C
  open_interest: number;       // in ETH
  mark_iv: number;             // percent, e.g. 62.5
  underlying_price: number;
};

export type Cell = {
  strike: number;
  expiry: string;              // ISO date
  callGex: number;             // $ gamma per 1% move, always >= 0
  putGex: number;              // $ gamma per 1% move, always >= 0
};

const MONTHS: Record<string, number> = {
  JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5,
  JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11,
};

// "29DEC26" -> Date at 08:00 UTC (Deribit expiry time)
function parseExpiry(code: string): Date {
  const m = code.match(/^(\d{1,2})([A-Z]{3})(\d{2})$/);
  if (!m) throw new Error(`bad expiry ${code}`);
  return new Date(Date.UTC(2000 + +m[3], MONTHS[m[2]], +m[1], 8));
}

const pdf = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

// Black-Scholes gamma, r = 0 (fine for crypto at these tenors)
function bsGamma(S: number, K: number, ivPct: number, T: number): number {
  const sig = ivPct / 100;
  if (T <= 0 || sig <= 0 || S <= 0) return 0;
  const sqrtT = Math.sqrt(T);
  const d1 = (Math.log(S / K) + 0.5 * sig * sig * T) / (sig * sqrtT);
  return pdf(d1) / (S * sig * sqrtT);
}

// Dollar gamma for a 1% move: gamma * OI * S^2 * 0.01
const dollarGamma = (g: number, oi: number, S: number) => g * oi * S * S * 0.01;

type Opt = { K: number; exp: Date; isCall: boolean; oi: number; iv: number };

function netSigned(opts: Opt[], S: number, now: number): number {
  // naive convention: dealers short everything -> calls +, puts -
  let net = 0;
  for (const o of opts) {
    const T = (o.exp.getTime() - now) / (365 * 864e5);
    const dg = dollarGamma(bsGamma(S, o.K, o.iv, T), o.oi, S);
    net += o.isCall ? dg : -dg;
  }
  return net;
}

export async function fetchGex() {
  const res = await fetch(
    `${DERIBIT}/get_book_summary_by_currency?currency=ETH&kind=option`,
    { cache: "no-store" }
  );
  if (!res.ok) throw new Error(`Deribit ${res.status}`);
  const json = await res.json();
  const rows: Row[] = json.result;
  const fetchedAt = Date.now();

  // Spot from Deribit's ETH index, so spot and options come from the same source
  const idx = await fetch(`${DERIBIT}/get_index_price?index_name=eth_usd`, { cache: "no-store" })
    .then(r => r.json());
  const spot: number = idx.result.index_price;

  const now = fetchedAt;
  const opts: Opt[] = [];
  for (const r of rows) {
    const [, exp, k, cp] = r.instrument_name.split("-");
    const expDate = parseExpiry(exp);
    if (expDate.getTime() <= now || !r.open_interest || !r.mark_iv) continue;
    // keep ALL expiries, including dailies (<48h) — that's where gamma is biggest
    opts.push({ K: +k, exp: expDate, isCall: cp === "C", oi: r.open_interest, iv: r.mark_iv });
  }

  // Grid: strike x expiry, calls and puts kept separate (unsigned)
  const map = new Map<string, Cell>();
  for (const o of opts) {
    const T = (o.exp.getTime() - now) / (365 * 864e5);
    const dg = dollarGamma(bsGamma(spot, o.K, o.iv, T), o.oi, spot);
    const expiry = o.exp.toISOString().slice(0, 10);
    const key = `${o.K}|${expiry}`;
    const c = map.get(key) ?? { strike: o.K, expiry, callGex: 0, putGex: 0 };
    if (o.isCall) c.callGex += dg; else c.putGex += dg;
    map.set(key, c);
  }
  const cells = [...map.values()];
  const expiries = [...new Set(cells.map(c => c.expiry))].sort();
  const strikes = [...new Set(cells.map(c => c.strike))].sort((a, b) => b - a);

  // Per-strike totals: unsigned total is the default view
  const byStrike = strikes.map(K => {
    const cs = cells.filter(c => c.strike === K);
    const call = cs.reduce((s, c) => s + c.callGex, 0);
    const put = cs.reduce((s, c) => s + c.putGex, 0);
    return { strike: K, total: call + put, call, put, naiveNet: call - put };
  });

  const callWall = byStrike.reduce((a, b) => (b.call > a.call ? b : a)).strike;
  const putWall = byStrike.reduce((a, b) => (b.put > a.put ? b : a)).strike;

  // Gamma flip: sweep spot ±30%, find where naive net GEX crosses zero nearest spot
  let flip: number | null = null;
  let prev: { S: number; v: number } | null = null;
  let best = Infinity;
  for (let S = spot * 0.7; S <= spot * 1.3; S += spot * 0.005) {
    const v = netSigned(opts, S, now);
    if (prev && Math.sign(v) !== Math.sign(prev.v)) {
      const x = prev.S + (S - prev.S) * (Math.abs(prev.v) / (Math.abs(prev.v) + Math.abs(v)));
      if (Math.abs(x - spot) < best) { best = Math.abs(x - spot); flip = Math.round(x); }
    }
    prev = { S, v };
  }

  // "Since expiry" badge: within 3 days after a last-Friday-of-month expiry
  const d = new Date(now);
  const lastFri = (y: number, m: number) => {
    const t = new Date(Date.UTC(y, m + 1, 0, 8));
    while (t.getUTCDay() !== 5) t.setUTCDate(t.getUTCDate() - 1);
    return t;
  };
  const lf = lastFri(d.getUTCFullYear(), d.getUTCMonth());
  const sinceExpiry = now >= lf.getTime() && now - lf.getTime() < 3 * 864e5
    ? `Monthly/quarterly expiry ${lf.toISOString().slice(0, 10)}: OI just rolled off, walls are lighter than usual`
    : null;

  return {
    asOf: new Date(fetchedAt).toISOString(),
    spot,
    spotSource: "Deribit eth_usd index",
    stale: () => Date.now() - fetchedAt > STALE_MS,
    sinceExpiry,
    oiTotal: opts.reduce((s, o) => s + o.oi, 0),
    expiries,
    strikes,
    cells,
    byStrike,
    callWall,
    putWall,
    flip,
    note: "Naive GEX assumes dealers are short all options. On Deribit, call overwriting often leaves dealers LONG calls, so signed levels may be inverted. Default view is unsigned total gamma.",
  };
}
