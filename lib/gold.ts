import { cached, cachedMeta, live, parseJson, stale, store } from "./cache";
import { loadStructure } from "./candles";
import { FALLBACK_GOLD_MACRO, FALLBACK_GOLD_MARKET, FALLBACK_GOLD_RATIOS } from "./fallback";
import { fetchAllowed } from "./safe-fetch";
import type { GoldDashboardPayload, GoldMacro, GoldMarket, GoldRatios } from "./types";

/** Gold API asks clients to cache `/price` for 30 seconds; the UI pulse refreshes every 20s. */
const GOLD_TTL_MS = 30_000;
const LBMA_TTL_MS = 10 * 60_000;
const MACRO_TTL_MS = 30 * 60_000;
const RATIO_TTL_MS = 20_000;
/** Gold API live quotes update about every 30s. Older than 5 minutes is labeled delayed. */
const GOLD_STALE_MS = 5 * 60_000;

type PricePoint = { ts: number; price: number };
type GoldApiSpot = { price: number; asOf: string; ageMs: number };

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

function delayMinutes(ageMs: number): number {
  return Math.max(1, Math.round(ageMs / 60_000));
}

function lookbacks(priceUsd: number, series: PricePoint[], anchorTs: number) {
  if (series.length < 8) throw new Error("Gold history too short");
  const day = priorPoint(series, anchorTs - 24 * 86_400_000) ?? series[series.length - 2];
  const week = priorPoint(series, anchorTs - 7 * 86_400_000);
  if (!day || !week) throw new Error("Gold lookback missing");
  const cutoff = anchorTs - 365 * 86_400_000;
  const window = series.filter((point) => point.ts >= cutoff);
  if (window.length < 20) throw new Error("Gold 52-week window too short");
  const high52w = Math.max(priceUsd, ...window.map((point) => point.price));
  const low52w = Math.min(priceUsd, ...window.map((point) => point.price));
  return {
    change24h: ((priceUsd - day.price) / day.price) * 100,
    change7d: ((priceUsd - week.price) / week.price) * 100,
    high52w,
    low52w,
    distHigh52wPct: ((priceUsd - high52w) / high52w) * 100,
    distLow52wPct: ((priceUsd - low52w) / low52w) * 100,
  };
}

function marketFromLbma(series: PricePoint[], session: "AM" | "PM", asOf: string): GoldMarket {
  const last = series[series.length - 1];
  if (!last) throw new Error("LBMA series empty");
  const stats = lookbacks(last.price, series, last.ts);
  const asOfDate = asOf || isoDate(last.ts);
  return {
    priceUsd: last.price,
    ...stats,
    delayed: true,
    asOf: asOfDate,
    session,
    cadence: "Delayed LBMA daily fix",
    delayLabel: `Delayed · LBMA ${session} · ${asOfDate}`,
    updatedAt: new Date().toISOString(),
    source: {
      state: "fallback",
      label: "World Gold Council / LBMA Gold Price fallback",
      detail:
        "Gold API spot was unreachable. Showing the delayed LBMA Gold Price AM/PM benchmark, which prints twice a day.",
    },
  };
}

function marketFromSpot(spot: GoldApiSpot, series: PricePoint[]): GoldMarket {
  const stats = lookbacks(spot.price, series, Date.parse(spot.asOf) || Date.now());
  const delayed = spot.ageMs > GOLD_STALE_MS;
  const minutes = delayMinutes(spot.ageMs);
  return {
    priceUsd: spot.price,
    ...stats,
    delayed,
    asOf: spot.asOf,
    cadence: delayed ? `Delayed · quote ${minutes} min old` : "Updates about every 30s",
    delayLabel: delayed ? `Delayed · ${minutes} min` : undefined,
    updatedAt: new Date().toISOString(),
    source: delayed
      ? cachedMeta(
          "Gold API",
          `Gold API XAU/USD spot quote is ${minutes} minutes old. The feed normally updates about every 30 seconds. 24h, 7d, and 52-week comparisons use this print against World Gold Council LBMA daily history.`,
        )
      : live(
          "Gold API",
          "Gold API XAU/USD spot. The public feed updates about every 30 seconds. 24h, 7d, and 52-week comparisons use this print against World Gold Council LBMA daily history.",
        ),
  };
}

async function loadLbmaSeries(): Promise<{ series: PricePoint[]; session: "AM" | "PM"; asOf: string }> {
  const fresh = cached<{ series: PricePoint[]; session: "AM" | "PM"; asOf: string }>("history-gold-lbma", LBMA_TTL_MS);
  if (fresh) return fresh;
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
  return store("history-gold-lbma", {
    series: useAm ? am : pm,
    session: useAm ? "AM" : "PM",
    asOf: payload.chartData?.asOfDate ?? "",
  });
}

async function loadGoldApiSpot(): Promise<GoldApiSpot> {
  const payload = parseJson<{ price?: unknown; updatedAt?: unknown; symbol?: unknown; currency?: unknown }>(
    await fetchAllowed("https://api.gold-api.com/price/XAU"),
  );
  const price = Number(payload.price);
  const asOf = typeof payload.updatedAt === "string" ? payload.updatedAt : "";
  const quotedAt = Date.parse(asOf);
  if (!Number.isFinite(price) || price <= 0) throw new Error("Gold API price missing");
  if (!Number.isFinite(quotedAt)) throw new Error("Gold API timestamp missing");
  if (payload.symbol && payload.symbol !== "XAU") throw new Error("Gold API symbol mismatch");
  if (payload.currency && payload.currency !== "USD") throw new Error("Gold API currency mismatch");
  return { price, asOf, ageMs: Math.max(0, Date.now() - quotedAt) };
}

export async function loadGoldMarket(): Promise<GoldMarket> {
  const fresh = cached<GoldMarket>("market-gold", GOLD_TTL_MS);
  if (fresh) return fresh;
  const [spotResult, historyResult] = await Promise.allSettled([loadGoldApiSpot(), loadLbmaSeries()]);
  const spot = spotResult.status === "fulfilled" ? spotResult.value : null;
  const history = historyResult.status === "fulfilled" ? historyResult.value : stale<{
    series: PricePoint[];
    session: "AM" | "PM";
    asOf: string;
  }>("history-gold-lbma");
  try {
    if (spot && history) return store("market-gold", marketFromSpot(spot, history.series));
    if (spot) {
      const fallback = FALLBACK_GOLD_MARKET;
      const delayed = spot.ageMs > GOLD_STALE_MS;
      const minutes = delayMinutes(spot.ageMs);
      return store("market-gold", {
        ...fallback,
        priceUsd: spot.price,
        delayed,
        asOf: spot.asOf,
        session: undefined,
        cadence: delayed ? `Delayed · quote ${minutes} min old` : "Updates about every 30s",
        delayLabel: delayed ? `Delayed · ${minutes} min` : undefined,
        distHigh52wPct: ((spot.price - fallback.high52w) / fallback.high52w) * 100,
        distLow52wPct: ((spot.price - fallback.low52w) / fallback.low52w) * 100,
        updatedAt: new Date().toISOString(),
        source: cachedMeta(
          "Gold API",
          "Gold API spot is live, but LBMA daily history was unreachable. 24h, 7d, and 52-week figures are a labeled snapshot.",
        ),
      });
    }
    if (history) return store("market-gold", marketFromLbma(history.series, history.session, history.asOf));
  } catch {
    // Fall through to cache or placeholder.
  }
  const old = stale<GoldMarket>("market-gold");
  if (old) {
    return {
      ...old,
      delayed: true,
      delayLabel: old.delayLabel ?? "Delayed · cached print",
      source: cachedMeta(
        old.source.label.includes("Gold API") ? "Gold API cache" : "World Gold Council cache",
        "Live gold refresh failed; showing last good print.",
      ),
    };
  }
  return FALLBACK_GOLD_MARKET;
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
  if (fresh && fresh.goldUsd === goldUsd) return fresh;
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
      source: live("CoinGecko + Gold API", "Ratios divide CoinGecko USD prices by the same XAU/USD print shown in Market Pulse."),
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

export async function loadGoldMarketPulse(): Promise<{ updatedAt: string; market: GoldMarket; ratios: GoldRatios }> {
  const market = await loadGoldMarket();
  const ratios = await loadGoldRatios(market.priceUsd);
  return { updatedAt: new Date().toISOString(), market, ratios };
}
