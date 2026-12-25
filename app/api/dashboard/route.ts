import { NextRequest, NextResponse } from "next/server";
import { loadDashboard, loadMarketPulse } from "@/lib/dashboard";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const hits = new Map<string, number[]>();
const WINDOW_MS = 60_000;
const MAX_HITS = 30;

function clientKey(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

function allow(key: string): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  return true;
}

export async function GET(request: NextRequest) {
  if (!allow(clientKey(request))) {
    return NextResponse.json({ error: "Too many refresh requests. Try again shortly." }, { status: 429 });
  }
  try {
    const force = request.nextUrl.searchParams.get("refresh") === "1";
    const marketOnly = request.nextUrl.searchParams.get("market") === "1";
    const assetParam = request.nextUrl.searchParams.get("asset");
    const asset = assetParam === "sol" || assetParam === "gold" ? assetParam : "eth";
    const payload = marketOnly ? await loadMarketPulse(asset) : await loadDashboard(force, asset);
    return NextResponse.json(payload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json({ error: "Dashboard refresh failed." }, { status: 500 });
  }
}
