import { cached, cachedMeta, live, parseJson, stale, store } from "./cache";
import { loadStructure } from "./candles";
import { FALLBACK_GOLD_MACRO, FALLBACK_GOLD_MARKET, FALLBACK_GOLD_RATIOS } from "./fallback";
import { fetchAllowed } from "./safe-fetch";
import type { GoldDashboardPayload, GoldMacro, GoldMarket, GoldRatios } from "./types";

const GOLD_TTL_MS = 10 * 60_000;
const MACRO_TTL_MS = 30 * 60_000;
const RATIO_TTL_MS = 20_000;

type PricePoint = { ts: number; price: number };

function parseSeries(rows: unknown): PricePoint[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .map((row) => {
      if (!Array.isArray(row) || row.length < 2) return null;
      const ts = Number(row[0]);
      const price = Number(row[1]);
      if (!Number.isFinite(ts) || !Number.isFinite(price) || price <= 0) return null;
      return { ts, price };
    })
    .filter((row): row is PricePoint => row !== null)
    .sort((a, b) => a.ts - b.ts);
}

function isoDate(ts: number): string {
  return new Date(ts).toISOString().slice(0, 10);
}

function priorPoint(series: PricePoint[], targetTs: number): PricePoint | null {
  let found: PricePoint | null = null;
  for (const point of series) {
    if (point.ts <= targetTs) found = point;
    else break;
  }
  return found;
}

function marketFromSeries(series: PricePoint[], session: "AM" | "PM", asOf: string): GoldMarket {
  if (series.length < 8) throw new Error("Gold history too short");
  const last = series[series.length - 1];
  const prev = series[series.length - 2];
  const week = priorPoint(series, last.ts - 7 * 86_400_000);
  if (!week || !prev) throw new Error("Gold lookback missing");
  const cutoff = last.ts - 365 * 86_400_000;
  const window = series.filter((point) => point.ts >= cutoff);
  if (window.length < 20) throw new Error("Gold 52-week window too short");
  const high52w = Math.max(...window.map((point) => point.price));
  const low52w = Math.min(...window.map((point) => point.price));
  return {
    priceUsd: last.price,
    change24h: ((last.price - prev.price) / prev.price) * 100,
    change7d: ((last.price - week.price) / week.price) * 100,
    high52w,
    low52w,
    distHigh52wPct: ((last.price - high52w) / high52w) * 100,
    distLow52wPct: ((last.price - low52w) / low52w) * 100,
    delayed: true,
    asOf: asOf || isoDate(last.ts),
    session,
    updatedAt: new Date().toISOString(),
    source: live(
      "World Gold Council / LBMA Gold Price",
      "Official LBMA Gold Price AM/PM benchmark published by the World Gold Council. This is a delayed daily fix, not a real-time spot tick.",
    ),
  };
}

export async function loadGoldMarket(): Promise<GoldMarket> {
  const fresh = cached<GoldMarket>("market-gold", GOLD_TTL_MS);
  if (fresh) return fresh;
  try {
    const text = await fetchAllowed("https://fsapi.gold.org/api/goldprice/v13/chart/main", {
      timeoutMs: 20_000,
    });
    const payload = parseJson<{
      chartData?: { lbma_am_usd?: unknown; lbma_pm_usd?: unknown; asOfDate?: string };
    }>(text);
    const am = parseSeries(payload.chartData?.lbma_am_usd);
    const pm = parseSeries(payload.chartData?.lbma_pm_usd);
    if (am.length === 0 && pm.length === 0) throw new Error("WGC gold series missing");
    const useAm = am.length > 0 && (pm.length === 0 || am[am.length - 1].ts >= pm[pm.length - 1].ts);
    const series = useAm ? am : pm;
    const market = marketFromSeries(series, useAm ? "AM" : "PM", payload.chartData?.asOfDate ?? "");
    return store("market-gold", market);
  } catch {
    const old = stale<GoldMarket>("market-gold");
    if (old) {
      return {
        ...old,
        source: cachedMeta(
          "World Gold Council cache",
          "Live LBMA Gold Price refresh failed; showing last good delayed print.",
        ),
      };
    }
    return FALLBACK_GOLD_MARKET;
  }
}

function parseFredCsv(text: string): Array<{ date: string; value: number }> {
  const rows: Array<{ date: string; value: number }> = [];
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^observation_date/i.test(trimmed) || /^date/i.test(trimmed)) continue;
    const [date, raw] = trimmed.split(",");
    if (!date || raw === undefined) continue;
    const value = Number(raw);
    if (!Number.isFinite(value)) continue;
    rows.push({ date, value });
  }
  return rows;
}

function lastFred(rows: Array<{ date: string; value: number }>): { date: string; value: number } {
  const last = rows[rows.length - 1];
  if (!last) throw new Error("FRED series empty");
  return last;
}

async function loadFredSeries(seriesId: "DGS10" | "DFII10"): Promise<{ date: string; value: number; via: string }> {
  const key = process.env.FRED_API_KEY?.trim();
  if (key) {
    const url = new URL("https://api.stlouisfed.org/fred/series/observations");
    url.searchParams.set("series_id", seriesId);
    url.searchParams.set("api_key", key);
    url.searchParams.set("file_type", "json");
    url.searchParams.set("sort_order", "desc");
    url.searchParams.set("limit", "12");
    const payload = parseJson<{ observations?: Array<{ date: string; value: string }> }>(
      await fetchAllowed(url.toString()),
    );
    const rows = (payload.observations ?? [])
      .map((row) => ({ date: row.date, value: Number(row.value) }))
      .filter((row) => Number.isFinite(row.value));
    const latest = rows[0];
    if (!latest) throw new Error(`${seriesId} FRED API empty`);
    return { ...latest, via: "FRED API" };
  }
  const csv = await fetchAllowed(`https://alfred.stlouisfed.org/graph/alfredgraph.csv?id=${seriesId}`, {
    accept: "text/csv, text/plain, */*",
    timeoutMs: 20_000,
  });
  return { ...lastFred(parseFredCsv(csv)), via: "FRED / ALFRED" };
}

function parseTreasuryCsv(text: string, column: string): { date: string; value: number } {
  const lines = text.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) throw new Error("Treasury CSV empty");
  const headers = lines[0].split(",").map((cell) => cell.replace(/"/g, "").trim());
  const index = headers.findIndex((header) => header === column);
  if (index < 0) throw new Error(`Treasury column ${column} missing`);
  for (const line of lines.slice(1)) {
    const cells = line.split(",").map((cell) => cell.replace(/"/g, "").trim());
    const value = Number(cells[index]);
    if (!cells[0] || !Number.isFinite(value)) continue;
    const [month, day, year] = cells[0].split("/");
    const date = year && month && day ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}` : cells[0];
    return { date, value };
  }
  throw new Error("Treasury yield missing");
}

async function loadTreasuryMacro(): Promise<GoldMacro> {
  const year = new Date().getUTCFullYear();
  const [nominalText, realText] = await Promise.all([
    fetchAllowed(
      `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`,
      { accept: "text/csv, text/plain, */*", timeoutMs: 20_000 },
    ),
    fetchAllowed(
      `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_real_yield_curve&field_tdr_date_value=${year}&page&_format=csv`,
      { accept: "text/csv, text/plain, */*", timeoutMs: 20_000 },
    ),
  ]);
  const nominal = parseTreasuryCsv(nominalText, "10 Yr");
  const real = parseTreasuryCsv(realText, "10 YR");
  return {
    nominal10y: nominal.value,
    nominal10yDate: nominal.date,
    real10y: real.value,
    real10yDate: real.date,
    updatedAt: new Date().toISOString(),
    source: {
      state: "fallback",
      label: "U.S. Treasury fallback",
      detail: "FRED was unreachable. Showing official Treasury daily 10-year nominal and real yields.",
    },
  };
}

export async function loadGoldMacro(): Promise<GoldMacro> {
  const fresh = cached<GoldMacro>("macro-gold", MACRO_TTL_MS);
  if (fresh) return fresh;
  try {
    const [nominal, real] = await Promise.all([loadFredSeries("DGS10"), loadFredSeries("DFII10")]);
    const macro: GoldMacro = {
      nominal10y: nominal.value,
      nominal10yDate: nominal.date,
      real10y: real.value,
      real10yDate: real.date,
      updatedAt: new Date().toISOString(),
      source: live(
        nominal.via === "FRED API" ? "FRED API" : "FRED",
        "DGS10 is the U.S. 10-year Treasury yield. DFII10 is the 10-year inflation-indexed real yield. Both are official St. Louis Fed series.",
      ),
    };
    return store("macro-gold", macro);
  } catch {
    try {
      return store("macro-gold", await loadTreasuryMacro());
    } catch {
      const old = stale<GoldMacro>("macro-gold");
      if (old) {
        return {
          ...old,
          source: cachedMeta("FRED cache", "Live FRED refresh failed; showing last good yield print."),
        };
      }
      return FALLBACK_GOLD_MACRO;
    }
  }
}

export async function loadGoldRatios(goldUsd: number): Promise<GoldRatios> {
  const fresh = cached<GoldRatios>("ratios-gold", RATIO_TTL_MS);
  if (fresh) return fresh;
  try {
    if (!goldUsd) throw new Error("Gold price missing");
    const text = await fetchAllowed(
      "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=bitcoin,ethereum,solana",
    );
    const rows = parseJson<Array<{ id: string; current_price: number }>>(text);
    const btc = rows.find((row) => row.id === "bitcoin")?.current_price;
    const eth = rows.find((row) => row.id === "ethereum")?.current_price;
    const sol = rows.find((row) => row.id === "solana")?.current_price;
    if (!btc || !eth || !sol) throw new Error("CoinGecko ratio rows missing");
    const ratios: GoldRatios = {
      btcUsd: btc,
      ethUsd: eth,
      solUsd: sol,
      goldUsd,
      btcGold: btc / goldUsd,
      ethGold: eth / goldUsd,
      solGold: sol / goldUsd,
      updatedAt: new Date().toISOString(),
      source: live("CoinGecko + World Gold Council", "Ratios divide CoinGecko USD prices by the delayed LBMA gold print."),
    };
    return store("ratios-gold", ratios);
  } catch {
    const old = stale<GoldRatios>("ratios-gold");
    if (old) {
      return {
        ...old,
        source: cachedMeta("Ratio cache", "Live ratio refresh failed; showing last good BTC/ETH/SOL gold ratios."),
      };
    }
    return {
      ...FALLBACK_GOLD_RATIOS,
      goldUsd,
      btcGold: goldUsd ? FALLBACK_GOLD_RATIOS.btcUsd / goldUsd : FALLBACK_GOLD_RATIOS.btcGold,
      ethGold: goldUsd ? FALLBACK_GOLD_RATIOS.ethUsd / goldUsd : FALLBACK_GOLD_RATIOS.ethGold,
      solGold: goldUsd ? FALLBACK_GOLD_RATIOS.solUsd / goldUsd : FALLBACK_GOLD_RATIOS.solGold,
    };
  }
}

export async function loadGoldDashboard(): Promise<GoldDashboardPayload> {
  const market = await loadGoldMarket();
  const [structure, ratios, macro] = await Promise.all([
    loadStructure("gold"),
    loadGoldRatios(market.priceUsd),
    loadGoldMacro(),
  ]);
  return {
    asset: "gold",
    updatedAt: new Date().toISOString(),
    market,
    structure,
    ratios,
    macro,
  };
}

export async function loadGoldMarketPulse(): Promise<{ updatedAt: string; market: GoldMarket }> {
  const market = await loadGoldMarket();
  return { updatedAt: new Date().toISOString(), market };
}
