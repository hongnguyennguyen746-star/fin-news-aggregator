export interface MarketIndexQuote {
  code: string;
  label: string;
  close: number;
  change: number;
  pctChange: number;
  date: string;
  time: string;
  advances: number;
  declines: number;
  noChange: number;
  valueVnd: number;
}

export interface MacroQuote {
  symbol: string;
  label: string;
  price: number;
  change: number;
  pctChange: number;
  decimals: number;
  suffix?: string;
}

export interface StockQuote {
  symbol: string;
  price: number;
  refPrice: number;
  change: number;
  pctChange: number;
  volume: number;
}

export interface MarketPayload {
  indices: MarketIndexQuote[];
  macro: MacroQuote[];
  stocks: StockQuote[];
  updatedAt: string | null;
  source: string;
  error?: string;
}

export interface VideoItem {
  id: string;
  channelKey: "vtv24" | "tcbs" | "cnbc";
  channelName: string;
  title: string;
  url: string;
  thumbnailUrl: string;
  publishedAt: string;
}

export interface VideosPayload {
  items: VideoItem[];
  unavailableChannels: { key: string; name: string; handleUrl: string }[];
  mode: "youtube_api" | "youtube_rss" | "partial";
}

export const DEFAULT_WATCHLIST = ["VCB", "FPT", "HPG", "TCB", "MWG"];
export const MAX_WATCHLIST_SYMBOLS = 12;

export function sanitizeSymbols(raw: string | null | undefined): string[] {
  if (!raw) return [...DEFAULT_WATCHLIST];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(",")) {
    const sym = part.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(sym) || seen.has(sym)) continue;
    seen.add(sym);
    out.push(sym);
    if (out.length >= MAX_WATCHLIST_SYMBOLS) break;
  }
  return out;
}
