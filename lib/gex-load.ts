import { cached, stale, store } from "./cache";
import { FALLBACK_GEX } from "./fallback";
import { fetchGex } from "./gex";
import type { GexHeatmap } from "./types";

const GEX_TTL_MS = 60_000;

function serializeGex(raw: Awaited<ReturnType<typeof fetchGex>>): GexHeatmap {
  return {
    asOf: raw.asOf,
    spot: raw.spot,
    spotSource: raw.spotSource,
    sinceExpiry: raw.sinceExpiry,
    oiTotal: raw.oiTotal,
    expiries: raw.expiries,
    strikes: raw.strikes,
    cells: raw.cells,
    byStrike: raw.byStrike,
    callWall: raw.callWall,
    putWall: raw.putWall,
    flip: raw.flip,
    note: raw.note,
  };
}

export async function loadGex(): Promise<GexHeatmap> {
  const fresh = cached<GexHeatmap>("gex", GEX_TTL_MS);
  if (fresh) return fresh;
  try {
    return store("gex", serializeGex(await fetchGex()));
  } catch {
    const old = stale<GexHeatmap>("gex");
    if (old) return old;
    return FALLBACK_GEX;
  }
}
