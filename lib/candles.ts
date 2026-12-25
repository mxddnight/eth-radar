import { cached, cachedMeta, live, parseJson, stale, store } from "./cache";
import { fetchAllowed } from "./safe-fetch";
import { buildStructureRead, type Candle } from "./structure";
import type { AssetId, StructureRead } from "./types";
import { FALLBACK_STRUCTURE } from "./fallback";

const KRAKEN_PAIR: Record<AssetId, string> = { eth: "ETHUSD", sol: "SOLUSD", gold: "PAXGUSD" };
const COINBASE_PRODUCT: Record<AssetId, string> = { eth: "ETH-USD", sol: "SOL-USD", gold: "PAXG-USD" };
const OKX_INST: Record<AssetId, string> = { eth: "ETH-USDT", sol: "SOL-USDT", gold: "PAXG-USDT" };

function parseKraken(text: string): Candle[] {
  const payload = parseJson<{ error?: string[]; result?: Record<string, unknown> }>(text);
  if (payload.error?.length) throw new Error(payload.error.join(", "));
  const result = payload.result ?? {};
  const rows = Object.entries(result).find(([key]) => key !== "last")?.[1];
  if (!Array.isArray(rows)) throw new Error("Kraken OHLC missing");
  return rows.map((row) => {
    const item = row as [number, string, string, string, string, string, string, number];
    return {
      time: Number(item[0]),
      open: Number(item[1]),
      high: Number(item[2]),
      low: Number(item[3]),
      close: Number(item[4]),
      volume: Number(item[6]),
    };
  });
}

function parseCoinbase(text: string): Candle[] {
  const rows = parseJson<Array<[number, number, number, number, number, number]>>(text);
  if (!Array.isArray(rows) || rows.length < 50) throw new Error("Coinbase candles missing");
  return rows
    .map((row) => ({
      time: Number(row[0]),
      low: Number(row[1]),
      high: Number(row[2]),
      open: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .sort((a, b) => a.time - b.time);
}

function parseOkx(text: string): Candle[] {
  const payload = parseJson<{ code?: string; data?: string[][] }>(text);
  if (payload.code !== "0" || !payload.data?.length) throw new Error("OKX candles missing");
  return payload.data
    .map((row) => ({
      time: Math.floor(Number(row[0]) / 1000),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volume: Number(row[5]),
    }))
    .sort((a, b) => a.time - b.time);
}

async function loadKraken(asset: AssetId, interval: 1440 | 240): Promise<Candle[]> {
  const text = await fetchAllowed(
    `https://api.kraken.com/0/public/OHLC?pair=${KRAKEN_PAIR[asset]}&interval=${interval}`,
  );
  const candles = parseKraken(text);
  if (candles.length < 220) throw new Error("Kraken history too short");
  return candles;
}

async function loadDailyFallback(asset: AssetId): Promise<Candle[]> {
  const text = await fetchAllowed(
    `https://api.exchange.coinbase.com/products/${COINBASE_PRODUCT[asset]}/candles?granularity=86400`,
  );
  return parseCoinbase(text);
}

async function loadH4Fallback(asset: AssetId): Promise<Candle[]> {
  const pages: Candle[] = [];
  let after: string | undefined;
  for (let i = 0; i < 4; i += 1) {
    const url = new URL("https://www.okx.com/api/v5/market/history-candles");
    url.searchParams.set("instId", OKX_INST[asset]);
    url.searchParams.set("bar", "4H");
    url.searchParams.set("limit", "100");
    if (after) url.searchParams.set("after", after);
    const batch = parseOkx(await fetchAllowed(url.toString()));
    if (batch.length === 0) break;
    pages.push(...batch);
    after = String(batch[0].time * 1000);
    if (pages.length >= 300) break;
  }
  const uniq = new Map(pages.map((c) => [c.time, c]));
  const candles = [...uniq.values()].sort((a, b) => a.time - b.time);
  if (candles.length < 220) throw new Error("OKX 4H history too short");
  return candles;
}

export async function loadStructure(asset: AssetId): Promise<StructureRead> {
  const key = `structure-${asset}`;
  const fresh = cached<StructureRead>(key, 5 * 60_000);
  if (fresh) return fresh;
  try {
    let daily: Candle[];
    let h4: Candle[];
    let label = "Kraken OHLC";
    try {
      [daily, h4] = await Promise.all([loadKraken(asset, 1440), loadKraken(asset, 240)]);
    } catch {
      daily = await loadDailyFallback(asset);
      h4 = await loadH4Fallback(asset);
      label = "Coinbase daily + OKX 4H";
    }
    const built = buildStructureRead(daily, h4);
    const read: StructureRead = {
      ...built,
      updatedAt: new Date().toISOString(),
      source: live(
        asset === "gold" ? `${label} · PAXGUSD` : label,
        asset === "gold"
          ? "Gold structure uses closed PAXGUSD candles as the 4H/daily OHLC proxy. Regime, bias, levels, and Setup A use closed candles only."
          : "Regime, bias, levels, and Setup A use closed candles only.",
      ),
    };
    return store(key, read);
  } catch {
    const old = stale<StructureRead>(key);
    if (old) {
      return {
        ...old,
        source: cachedMeta("Structure cache", "Live candle refresh failed; showing last good structure read."),
      };
    }
    return FALLBACK_STRUCTURE[asset];
  }
}
