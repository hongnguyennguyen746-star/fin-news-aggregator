import { NextResponse } from "next/server";
import type { VideoItem, VideosPayload } from "@/lib/market";

export const dynamic = "force-dynamic";

const UA =
  "Mozilla/5.0 (compatible; FinBrief/1.0; +https://github.com/local/fin-news-aggregator)";
const VIDEOS_TTL_MS = 30 * 60 * 1000;
const STALE_FALLBACK_TTL_MS = 24 * 60 * 60 * 1000;

interface ChannelDef {
  key: "vtv24" | "tcbs" | "cnbc";
  name: string;
  channelId: string;
  handleUrl: string;
  preferKeywords: string[];
  strictKeywords?: string[];
  limit: number;
}

const CHANNELS: ChannelDef[] = [
  {
    key: "vtv24",
    name: "VTV24",
    channelId: "UCabsTV34JwALXKGMqHpvUiA",
    handleUrl: "https://www.youtube.com/@vtv24",
    preferKeywords: ["tài chính kinh doanh", "bản tin tài chính", "tài chính"],
    strictKeywords: [
      "tài chính",
      "kinh doanh",
      "chứng khoán",
      "lãi suất",
      "tỷ giá",
      "ngân hàng",
      "tiền tệ",
      "kinh tế",
      "vàng",
      "lạm phát",
      "thuế",
      "tín dụng",
      "bất động sản",
      "xuất khẩu",
      "nhập khẩu",
      "đầu tư",
      "xăng dầu",
      "gdp",
      "cpi",
      "ngân sách",
      "thị trường",
      "doanh nghiệp",
      "fdi",
    ],
    limit: 2,
  },
  {
    key: "tcbs",
    name: "TCBS",
    channelId: "UCkCFfo54a9WQNJQiKV18z2A",
    handleUrl: "https://www.youtube.com/@TechcomSecurities",
    preferKeywords: ["tin thị trường", "thị trường", "bản tin", "quỹ", "nhận định", "vĩ mô"],
    limit: 1,
  },
  {
    key: "cnbc",
    name: "CNBC TV",
    channelId: "UCvJJ_dzjViJCoLf5uKUTwoA",
    handleUrl: "https://www.youtube.com/@CNBCtelevision",
    preferKeywords: ["fed", "rates", "inflation", "market", "economy", "stocks", "oil", "tariff"],
    limit: 1,
  },
];

interface ChannelCacheEntry {
  fetchedAt: number;
  expiresAt: number;
  items: VideoItem[];
  source: "youtube_api" | "youtube_rss";
}

const channelCache = new Map<string, ChannelCacheEntry>();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .trim();
}

function parseYouTubeRss(xml: string, ch: ChannelDef): VideoItem[] {
  const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) || [];
  const items: VideoItem[] = [];
  for (const entry of entries) {
    const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const pubMatch = entry.match(/<published>([^<]+)<\/published>/);
    const thumbMatch = entry.match(/<media:thumbnail[^>]*url="([^"]+)"/);

    const videoId = idMatch?.[1]?.trim() || "";
    const title = titleMatch?.[1] ? decodeXmlEntities(titleMatch[1]) : "";
    if (!videoId || !title) continue;

    items.push({
      id: videoId,
      channelKey: ch.key,
      channelName: ch.name,
      title,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      thumbnailUrl: thumbMatch?.[1] || `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`,
      publishedAt: pubMatch?.[1]?.trim() || "",
    });
  }
  return items;
}

async function fetchChannelViaApi(ch: ChannelDef, apiKey: string): Promise<VideoItem[]> {
  const uploadsId = `UU${ch.channelId.slice(2)}`;
  const maxResults = ch.key === "vtv24" ? 35 : 15;
  const url =
    `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet` +
    `&playlistId=${encodeURIComponent(uploadsId)}&maxResults=${maxResults}&key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`YouTube API HTTP ${res.status}`);
  }
  const json = (await res.json()) as {
    items?: {
      snippet?: {
        title?: string;
        publishedAt?: string;
        resourceId?: { videoId?: string };
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
    }[];
  };
  const out: VideoItem[] = [];
  for (const row of json.items || []) {
    const s = row.snippet;
    const videoId = s?.resourceId?.videoId || "";
    const title = s?.title || "";
    if (!videoId || !title || title === "Private video" || title === "Deleted video") continue;
    const thumb =
      s?.thumbnails?.high?.url ||
      s?.thumbnails?.medium?.url ||
      s?.thumbnails?.default?.url ||
      `https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/hqdefault.jpg`;
    out.push({
      id: videoId,
      channelKey: ch.key,
      channelName: ch.name,
      title,
      url: `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`,
      thumbnailUrl: thumb,
      publishedAt: s?.publishedAt || "",
    });
  }
  return out;
}

async function fetchChannelViaRss(ch: ChannelDef): Promise<VideoItem[]> {
  const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(ch.channelId)}`;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0) await sleep(500);
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, Accept: "application/atom+xml, application/xml, text/xml" },
        signal: AbortSignal.timeout(8000),
        cache: "no-store",
      });
      if (res.ok) {
        const xml = await res.text();
        return parseYouTubeRss(xml, ch);
      }
      lastErr = new Error(`YouTube RSS HTTP ${res.status}`);
      if (res.status < 500) break;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("YouTube RSS unavailable");
}

function selectChannelVideos(raw: VideoItem[], ch: ChannelDef): VideoItem[] {
  if (raw.length === 0) return [];
  const lowerMatch = (title: string, kws: string[]) => {
    const t = title.toLowerCase();
    return kws.some((k) => t.includes(k));
  };

  const preferred = raw.filter((v) => lowerMatch(v.title, ch.preferKeywords));
  if (preferred.length >= ch.limit) return preferred.slice(0, ch.limit);

  if (ch.strictKeywords && ch.strictKeywords.length > 0) {
    const secondary = raw.filter(
      (v) => !preferred.includes(v) && lowerMatch(v.title, ch.strictKeywords!)
    );
    return [...preferred, ...secondary].slice(0, ch.limit);
  }

  const rest = raw.filter((v) => !preferred.includes(v));
  return [...preferred, ...rest].slice(0, ch.limit);
}

export async function GET() {
  const now = Date.now();
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  let usedApi = false;
  let usedRss = false;
  const collected: VideoItem[] = [];
  const unavailableChannels: { key: string; name: string; handleUrl: string }[] = [];

  for (let i = 0; i < CHANNELS.length; i++) {
    const ch = CHANNELS[i];
    const cached = channelCache.get(ch.key);
    if (cached && cached.expiresAt > now) {
      collected.push(...cached.items);
      if (cached.source === "youtube_api") usedApi = true;
      else usedRss = true;
      continue;
    }

    if (i > 0) await sleep(200);
    let raw: VideoItem[] = [];
    let fetched = false;
    let source: "youtube_api" | "youtube_rss" = "youtube_rss";

    if (apiKey) {
      try {
        raw = await fetchChannelViaApi(ch, apiKey);
        source = "youtube_api";
        usedApi = true;
        fetched = true;
      } catch {
        // Fall back to RSS below.
      }
    }

    if (!fetched) {
      try {
        raw = await fetchChannelViaRss(ch);
        source = "youtube_rss";
        usedRss = true;
        fetched = true;
      } catch {
        // Serve last good cached videos for this channel if still reasonably fresh.
        if (cached && now - cached.fetchedAt < STALE_FALLBACK_TTL_MS && cached.items.length > 0) {
          collected.push(...cached.items);
          if (cached.source === "youtube_api") usedApi = true;
          else usedRss = true;
        } else {
          unavailableChannels.push({ key: ch.key, name: ch.name, handleUrl: ch.handleUrl });
        }
      }
    }

    if (fetched) {
      const selected = selectChannelVideos(raw, ch);
      channelCache.set(ch.key, {
        fetchedAt: now,
        expiresAt: now + VIDEOS_TTL_MS,
        items: selected,
        source,
      });
      collected.push(...selected);
    }
  }

  const mode: VideosPayload["mode"] =
    unavailableChannels.length > 0
      ? "partial"
      : usedApi && !usedRss
        ? "youtube_api"
        : "youtube_rss";

  const payload: VideosPayload = {
    items: collected,
    unavailableChannels,
    mode,
  };

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control":
        unavailableChannels.length > 0
          ? "no-store"
          : "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
