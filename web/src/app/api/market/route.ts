import { NextRequest, NextResponse } from "next/server";
import {
  sanitizeSymbols,
  type MacroQuote,
  type MarketIndexQuote,
  type MarketPayload,
  type StockQuote,
} from "@/lib/market";

export const dynamic = "force-dynamic";

const UA =
  "Mozilla/5.0 (compatible; FinBrief/1.0; +https://github.com/local/fin-news-aggregator)";
const INDICES_TTL_MS = 3 * 60 * 1000;
const MACRO_TTL_MS = 5 * 60 * 1000;
const STOCKS_TTL_MS = 2 * 60 * 1000;

interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}

let indicesCache: CacheEntry<MarketIndexQuote[]> | null = null;
let macroCache: CacheEntry<MacroQuote[]> | null = null;
const stocksCache = new Map<string, CacheEntry<StockQuote[]>>();

const MACRO_SYMBOLS: { symbol: string; label: string; decimals: number; suffix?: string }[] = [
  { symbol: "VND=X", label: "USD/VND", decimals: 0 },
  { symbol: "DX-Y.NYB", label: "DXY", decimals: 2 },
  { symbol: "^TNX", label: "US 10Y", decimals: 2, suffix: "%" },
  { symbol: "BZ=F", label: "BRENT", decimals: 2 },
  { symbol: "GC=F", label: "GOLD", decimals: 1 },
];

const INDEX_ORDER = ["VNINDEX", "VN30", "HNX"];
const INDEX_LABELS: Record<string, string> = {
  VNINDEX: "VN-INDEX",
  VN30: "VN30",
  HNX: "HNX-INDEX",
};

async function fetchIndices(): Promise<MarketIndexQuote[]> {
  if (indicesCache && indicesCache.expiresAt > Date.now()) {
    return indicesCache.data;
  }
  const url =
    "https://api-finfo.vndirect.com.vn/v4/vnmarket_prices?q=code:VNINDEX,VN30,HNX&size=6&sort=date";
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`VNDirect HTTP ${res.status}`);
  }
  const json = (await res.json()) as { data?: Record<string, unknown>[] };
  const rows = Array.isArray(json.data) ? json.data : [];

  const byCode = new Map<string, MarketIndexQuote>();
  for (const row of rows) {
    const code = String(row.code || "").toUpperCase();
    if (!INDEX_ORDER.includes(code) || byCode.has(code)) continue;
    byCode.set(code, {
      code,
      label: INDEX_LABELS[code] || code,
      close: Number(row.close || 0),
      change: Number(row.change || 0),
      pctChange: Number(row.pctChange || 0),
      date: String(row.date || ""),
      time: String(row.time || ""),
      advances: Number(row.advances || 0),
      declines: Number(row.declines || 0),
      noChange: Number(row.noChange || 0),
      valueVnd: Number(row.accumulatedVal || 0),
    });
  }

  const ordered = INDEX_ORDER.map((c) => byCode.get(c)).filter(
    (x): x is MarketIndexQuote => Boolean(x)
  );
  if (ordered.length > 0) {
    indicesCache = { expiresAt: Date.now() + INDICES_TTL_MS, data: ordered };
  }
  return ordered;
}

async function fetchStocks(symbols: string[]): Promise<StockQuote[]> {
  if (symbols.length === 0) return [];
  const cacheKey = [...symbols].sort().join(",");
  const hit = stocksCache.get(cacheKey);
  if (hit && hit.expiresAt > Date.now()) {
    return hit.data;
  }

  const url = `https://bgapidatafeed.vps.com.vn/getliststockdata/${encodeURIComponent(symbols.join(","))}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`VPS HTTP ${res.status}`);
  }
  const rows = (await res.json()) as Record<string, unknown>[];
  if (!Array.isArray(rows)) return [];

  const bySym = new Map<string, StockQuote>();
  for (const row of rows) {
    const sym = String(row.sym || "").toUpperCase();
    if (!sym) continue;
    const refPrice = Number(row.r || 0);
    const rawLast = Number(row.lastPrice || 0);
    // When pre-open or no matched trade yet, VPS returns lastPrice=0.
    const price = rawLast > 0 ? rawLast : refPrice;
    // Derive sign directly from (price - refPrice) because VPS `ot`/`changePc` can be unsigned.
    const change = rawLast > 0 && refPrice > 0 ? rawLast - refPrice : 0;
    const pctChange = rawLast > 0 && refPrice > 0 ? (change / refPrice) * 100 : 0;
    const volume = Number(row.lot || 0) * 10;

    bySym.set(sym, {
      symbol: sym,
      price,
      refPrice,
      change,
      pctChange,
      volume,
    });
  }

  const ordered = symbols
    .map((s) => bySym.get(s))
    .filter((x): x is StockQuote => Boolean(x));

  stocksCache.set(cacheKey, { expiresAt: Date.now() + STOCKS_TTL_MS, data: ordered });
  if (stocksCache.size > 40) {
    const firstKey = stocksCache.keys().next().value;
    if (firstKey) stocksCache.delete(firstKey);
  }
  return ordered;
}

async function fetchMacroQuotes(): Promise<MacroQuote[]> {
  if (macroCache && macroCache.expiresAt > Date.now()) {
    return macroCache.data;
  }

  const results = await Promise.allSettled(
    MACRO_SYMBOLS.map(async (def): Promise<MacroQuote | null> => {
      const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(def.symbol)}?interval=1d&range=5d`;
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/json" },
        signal: AbortSignal.timeout(7000),
        cache: "no-store",
      });
      if (!res.ok) return null;
      const json = (await res.json()) as {
        chart?: {
          result?: {
            meta?: { regularMarketPrice?: number; chartPreviousClose?: number; previousClose?: number };
            indicators?: { quote?: { close?: (number | null)[] }[] };
          }[];
        };
      };
      const entry = json.chart?.result?.[0];
      const meta = entry?.meta;
      const price = Number(meta?.regularMarketPrice ?? 0);
      if (!price || !Number.isFinite(price)) return null;

      const closes = (entry?.indicators?.quote?.[0]?.close || []).filter(
        (v): v is number => typeof v === "number" && Number.isFinite(v)
      );
      const lastClose = closes[closes.length - 1];
      let prevClose = Number(meta?.previousClose ?? 0);
      if (!prevClose || !Number.isFinite(prevClose)) {
        if (lastClose !== undefined && closes.length >= 2 && Math.abs(lastClose - price) / price < 0.0005) {
          prevClose = closes[closes.length - 2];
        } else {
          prevClose = lastClose ?? Number(meta?.chartPreviousClose ?? price);
        }
      }
      const change = prevClose > 0 ? price - prevClose : 0;
      const pctChange = prevClose > 0 ? (change / prevClose) * 100 : 0;

      return {
        symbol: def.symbol,
        label: def.label,
        price,
        change,
        pctChange,
        decimals: def.decimals,
        suffix: def.suffix,
      };
    })
  );

  const items = results
    .filter((r): r is PromiseFulfilledResult<MacroQuote | null> => r.status === "fulfilled")
    .map((r) => r.value)
    .filter((x): x is MacroQuote => Boolean(x));

  if (items.length > 0) {
    macroCache = { expiresAt: Date.now() + MACRO_TTL_MS, data: items };
  }
  return items;
}

export async function GET(request: NextRequest) {
  const symbolsParam = request.nextUrl.searchParams.get("symbols");
  const symbols = sanitizeSymbols(symbolsParam);

  const [indicesRes, macroRes, stocksRes] = await Promise.allSettled([
    fetchIndices(),
    fetchMacroQuotes(),
    fetchStocks(symbols),
  ]);

  const indices = indicesRes.status === "fulfilled" ? indicesRes.value : [];
  const macro = macroRes.status === "fulfilled" ? macroRes.value : [];
  const stocks = stocksRes.status === "fulfilled" ? stocksRes.value : [];
  const vnIdx = indices.find((i) => i.code === "VNINDEX") || indices[0];
  const updatedAt = vnIdx ? `${vnIdx.date} ${vnIdx.time.slice(0, 5)}`.trim() : null;

  const errs: string[] = [];
  if (indicesRes.status === "rejected") errs.push("indices_unavailable");
  if (macroRes.status === "rejected") errs.push("macro_unavailable");
  if (stocksRes.status === "rejected") errs.push("stocks_unavailable");

  const payload: MarketPayload = {
    indices,
    macro,
    stocks,
    updatedAt,
    source: "VNDirect · VPS · Yahoo",
    ...(errs.length > 0 ? { error: errs.join(",") } : {}),
  };

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
    },
  });
}
