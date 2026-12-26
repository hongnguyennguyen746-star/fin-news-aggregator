import { NextRequest, NextResponse } from "next/server";
import { sanitizeSymbols } from "@/lib/market";

export const dynamic = "force-dynamic";

const UA =
  "Mozilla/5.0 (compatible; FinBrief/1.0; +https://github.com/local/fin-news-aggregator)";
const HISTORY_TTL_MS = 15 * 60 * 1000;
const POINTS_LIMIT = 25;

export interface HistoryPoint {
  time: string;
  value: number;
}

interface CacheEntry {
  expiresAt: number;
  points: HistoryPoint[];
}

const historyCache = new Map<string, CacheEntry>();

async function fetchSymbolHistory(symbol: string): Promise<HistoryPoint[]> {
  const hit = historyCache.get(symbol);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.points;
  }

  const url = `https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date&q=code:${encodeURIComponent(symbol)}&size=${POINTS_LIMIT}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`VNDirect history HTTP ${res.status}`);
  }

  const json = (await res.json()) as { data?: Record<string, unknown>[] };
  const rows = Array.isArray(json.data) ? json.data : [];

  const byDate = new Map<string, number>();
  for (const row of rows) {
    const date = String(row.date || "").slice(0, 10);
    const close = Number(row.close ?? row.adClose ?? 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(close) && close > 0) {
      byDate.set(date, close);
    }
  }

  const points: HistoryPoint[] = Array.from(byDate.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([time, value]) => ({ time, value }));

  if (points.length > 0) {
    historyCache.set(symbol, { expiresAt: Date.now() + HISTORY_TTL_MS, points });
    if (historyCache.size > 60) {
      const firstKey = historyCache.keys().next().value;
      if (firstKey) historyCache.delete(firstKey);
    }
  }
  return points;
}

export async function GET(request: NextRequest) {
  const single = request.nextUrl.searchParams.get("symbol");
  const multi = request.nextUrl.searchParams.get("symbols");
  const symbols = sanitizeSymbols(single || multi);

  const settled = await Promise.allSettled(
    symbols.map(async (sym) => [sym, await fetchSymbolHistory(sym)] as const)
  );

  const history: Record<string, HistoryPoint[]> = {};
  for (let i = 0; i < symbols.length; i++) {
    const sym = symbols[i];
    const r = settled[i];
    history[sym] = r.status === "fulfilled" ? r.value[1] : [];
  }

  return NextResponse.json(
    {
      history,
      source: "VNDirect",
    },
    {
      headers: {
        "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      },
    }
  );
}
