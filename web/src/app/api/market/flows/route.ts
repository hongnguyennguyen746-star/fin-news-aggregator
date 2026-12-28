import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export interface FlowSessionBar {
  date: string; // dd/mm
  isoDate: string; // YYYY-MM-DD or dd/mm/yyyy
  buyBil: number;
  sellBil: number;
  netBil: number;
}

export interface FlowStockRank {
  symbol: string;
  netBil: number;
}

export interface MarketFlowsPayload {
  foreign: {
    latestDate: string;
    sessions: FlowSessionBar[];
    topBuy: FlowStockRank[];
    topSell: FlowStockRank[];
  } | null;
  proprietary: {
    latestDate: string;
    sessions: FlowSessionBar[];
    reportPdfUrl: string;
  } | null;
  updatedAt: string;
}

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedFlows: { payload: MarketFlowsPayload; ts: number } | null = null;

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
  Accept: "application/json, text/plain, */*",
};

function isoToShortDm(iso: string): string {
  const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]}/${m[2]}`;
  const m2 = String(iso || "").match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (m2) return `${m2[1]}/${m2[2]}`;
  return String(iso || "").slice(0, 5);
}

async function fetchJsonSafe(url: string, timeoutMs = 8000): Promise<unknown | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchForeignFlows(): Promise<MarketFlowsPayload["foreign"]> {
  const idxJson = (await fetchJsonSafe(
    "https://api-finfo.vndirect.com.vn/v4/foreigns?sort=tradingDate:desc&size=5&q=code:VNINDEX"
  )) as { data?: Array<Record<string, unknown>> } | null;

  const rows = Array.isArray(idxJson?.data) ? idxJson.data : [];
  if (rows.length === 0) return null;

  const latestIso = String(rows[0].tradingDate || "");
  const sessions: FlowSessionBar[] = rows
    .slice(0, 5)
    .reverse()
    .map((r) => ({
      date: isoToShortDm(String(r.tradingDate || "")),
      isoDate: String(r.tradingDate || ""),
      buyBil: Number(r.buyVal || 0) / 1e9,
      sellBil: Number(r.sellVal || 0) / 1e9,
      netBil: Number(r.netVal || 0) / 1e9,
    }));

  const [buyJson, sellJson] = await Promise.all([
    fetchJsonSafe(
      `https://api-finfo.vndirect.com.vn/v4/foreigns?sort=netVal:desc&size=5&q=tradingDate:${encodeURIComponent(latestIso)}~type:STOCK~floor:HOSE`
    ) as Promise<{ data?: Array<Record<string, unknown>> } | null>,
    fetchJsonSafe(
      `https://api-finfo.vndirect.com.vn/v4/foreigns?sort=netVal:asc&size=5&q=tradingDate:${encodeURIComponent(latestIso)}~type:STOCK~floor:HOSE`
    ) as Promise<{ data?: Array<Record<string, unknown>> } | null>,
  ]);

  const topBuy: FlowStockRank[] = (Array.isArray(buyJson?.data) ? buyJson.data : [])
    .map((r) => ({ symbol: String(r.code || "").trim(), netBil: Number(r.netVal || 0) / 1e9 }))
    .filter((x) => x.symbol && x.netBil > 0.05)
    .slice(0, 3);

  const topSell: FlowStockRank[] = (Array.isArray(sellJson?.data) ? sellJson.data : [])
    .map((r) => ({ symbol: String(r.code || "").trim(), netBil: Number(r.netVal || 0) / 1e9 }))
    .filter((x) => x.symbol && x.netBil < -0.05)
    .slice(0, 3);

  return {
    latestDate: isoToShortDm(latestIso),
    sessions,
    topBuy,
    topSell,
  };
}

async function fetchProprietaryFlows(): Promise<MarketFlowsPayload["proprietary"]> {
  const json = (await fetchJsonSafe(
    "https://cafef.vn/du-lieu/Ajax/PageNew/DataHistory/GDTuDoanh.ashx?Symbol=VNINDEX&PageIndex=1&PageSize=5"
  )) as {
    Data?: {
      DateIndex?: string;
      TradingReport?: { Url?: string };
      Data?: { ListDataTudoanh?: Array<Record<string, unknown>> };
    };
  } | null;

  const list = Array.isArray(json?.Data?.Data?.ListDataTudoanh) ? json.Data.Data.ListDataTudoanh : [];
  if (list.length === 0) return null;

  const sessions: FlowSessionBar[] = list
    .slice(0, 5)
    .reverse()
    .map((r) => {
      const buyBil = Number(r.GtMua || 0) / 1e9;
      const sellBil = Number(r.GtBan || 0) / 1e9;
      return {
        date: isoToShortDm(String(r.Date || "")),
        isoDate: String(r.Date || ""),
        buyBil,
        sellBil,
        netBil: buyBil - sellBil,
      };
    });

  const latestRaw = String(json?.Data?.DateIndex || list[0]?.Date || "");
  return {
    latestDate: latestRaw,
    sessions,
    reportPdfUrl: String(json?.Data?.TradingReport?.Url || ""),
  };
}

export async function GET() {
  const now = Date.now();
  if (cachedFlows && now - cachedFlows.ts < CACHE_TTL_MS) {
    return NextResponse.json(cachedFlows.payload);
  }

  const [foreign, proprietary] = await Promise.all([
    fetchForeignFlows(),
    fetchProprietaryFlows(),
  ]);

  const payload: MarketFlowsPayload = {
    foreign,
    proprietary,
    updatedAt: new Date(now + 7 * 3600 * 1000).toISOString().slice(11, 16),
  };

  if (foreign || proprietary) {
    cachedFlows = { payload, ts: now };
  }

  return NextResponse.json(payload);
}
