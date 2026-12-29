"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import type { ClusterRecord, PoliticsRecord, ReportRecord, StorylineSummary } from "@/lib/db";
import { CATEGORIES, resolveCategory, type CategoryId } from "@/lib/categories";
import { dedupeHomepageClusters, formatDisplayDate } from "@/lib/format";
import {
  DEFAULT_WATCHLIST,
  MAX_WATCHLIST_SYMBOLS,
  type MarketPayload,
  type VideosPayload,
} from "@/lib/market";
import { MarketTickerStrip } from "./MarketTickerStrip";
import { MarketFlowsRail } from "./MarketFlowsRail";
import { NewsThumbnail } from "./NewsThumbnail";
import { StockWatchlistRail } from "./StockWatchlistRail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";
import { VideoSection } from "./VideoSection";
import type { MarketFlowsPayload } from "@/app/api/market/flows/route";

function getIctDayKey(tsMs: number): string {
  // Shift UTC ms by +7h so YYYY-MM-DD reflects Vietnam calendar date deterministically on SSR & client.
  const d = new Date(tsMs + 7 * 3600 * 1000);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatDayGroupLabel(dayKey: string, nowMs: number, lang: "vi" | "en"): string {
  const todayKey = getIctDayKey(nowMs);
  const yesterdayKey = getIctDayKey(nowMs - 24 * 3600 * 1000);
  if (dayKey === todayKey) return lang === "vi" ? "Hôm nay" : "Today";
  if (dayKey === yesterdayKey) return lang === "vi" ? "Hôm qua" : "Yesterday";
  const parts = dayKey.split("-");
  if (parts.length !== 3) return dayKey;
  const [, mm, dd] = parts;
  if (lang === "vi") return `${Number(dd)}/${Number(mm)}`;
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Math.max(0, Number(mm) - 1)] || mm} ${Number(dd)}`;
}

function formatRelativeTime(iso: string | null, lang: "vi" | "en", nowMs: number): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  const diffMin = Math.max(1, Math.floor((nowMs - ts) / 60000));
  if (diffMin < 60) return lang === "vi" ? `${diffMin} phút trước` : `${diffMin} min ago`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 48) return lang === "vi" ? `${diffH} giờ trước` : `${diffH} hr ago`;
  const diffD = Math.floor(diffH / 24);
  return lang === "vi" ? `${diffD} ngày trước` : `${diffD} d ago`;
}

export function NewsBriefClient({
  clusters,
  storylineLabels,
  storylines,
  reports = [],
  politicsItems = [],
  serverNowMs,
}: {
  clusters: ClusterRecord[];
  storylineLabels: Record<string, { vi: string; en: string }>;
  storylines: StorylineSummary[];
  reports?: ReportRecord[];
  politicsItems?: PoliticsRecord[];
  serverNowMs: number;
}) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>("all");
  const [politicsRegion, setPoliticsRegion] = useState<"all" | "vn" | "global">("all");
  const [catSwitchCount, setCatSwitchCount] = useState(0);

  const selectCategory = useCallback((next: CategoryId) => {
    setSelectedCategory((cur) => {
      if (cur === next) return cur;
      setCatSwitchCount((n) => n + 1);
      return next;
    });
  }, []);

  const selectPoliticsRegion = useCallback((next: "all" | "vn" | "global") => {
    setPoliticsRegion((cur) => {
      if (cur === next) return cur;
      setCatSwitchCount((n) => n + 1);
      return next;
    });
  }, []);

  const staggerCls = catSwitchCount > 0 ? "stagger-item" : "";
  const staggerStyle = (idx: number): CSSProperties =>
    catSwitchCount > 0 ? ({ "--stagger-i": Math.min(idx, 4) } as CSSProperties) : {};

  // Client-only watchlist + market/video state (zero SSR hydration mismatch).
  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [watchlistReady, setWatchlistReady] = useState(false);
  const [marketData, setMarketData] = useState<MarketPayload | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [watchlistError, setWatchlistError] = useState("");
  const [videosData, setVideosData] = useState<VideosPayload | null>(null);
  const [videosLoading, setVideosLoading] = useState(true);
  const [flowsData, setFlowsData] = useState<MarketFlowsPayload | null>(null);
  const [flowsLoading, setFlowsLoading] = useState(true);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("finbrief_watchlist");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const valid = parsed
            .map((s) => String(s || "").trim().toUpperCase())
            .filter((s) => /^[A-Z0-9]{2,10}$/.test(s))
            .slice(0, MAX_WATCHLIST_SYMBOLS);
          setWatchlist(valid);
        }
      }
    } catch {
      // Ignore storage errors.
    } finally {
      setWatchlistReady(true);
    }
  }, []);

  const persistWatchlist = (next: string[]) => {
    setWatchlist(next);
    try {
      window.localStorage.setItem("finbrief_watchlist", JSON.stringify(next));
    } catch {
      // Ignore storage errors.
    }
  };

  const loadMarket = useCallback(async (symbols: string[]) => {
    setMarketLoading(true);
    try {
      const q = encodeURIComponent(symbols.join(","));
      const res = await fetch(`/api/market?symbols=${q}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as MarketPayload;
      setMarketData(json);
    } catch {
      // Keep last known quotes on transient error.
    } finally {
      setMarketLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!watchlistReady) return;
    void loadMarket(watchlist);
  }, [watchlistReady, watchlist, loadMarket]);

  useEffect(() => {
    let active = true;
    (async () => {
      setVideosLoading(true);
      setFlowsLoading(true);
      try {
        const [vRes, fRes] = await Promise.all([
          fetch("/api/videos").catch(() => null),
          fetch("/api/market/flows").catch(() => null),
        ]);
        if (active && vRes?.ok) {
          setVideosData((await vRes.json()) as VideosPayload);
        }
        if (active && fRes?.ok) {
          setFlowsData((await fRes.json()) as MarketFlowsPayload);
        }
      } catch {
        // Leave empty on failure.
      } finally {
        if (active) {
          setVideosLoading(false);
          setFlowsLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleAddSymbol = async (raw: string) => {
    setWatchlistError("");
    const sym = raw.trim().toUpperCase();
    if (!/^[A-Z0-9]{2,10}$/.test(sym)) {
      setWatchlistError(lang === "vi" ? "Mã không hợp lệ." : "Invalid ticker format.");
      return;
    }
    if (watchlist.includes(sym)) {
      setWatchlistError(lang === "vi" ? `${sym} đã có trong danh sách.` : `${sym} is already tracked.`);
      return;
    }
    if (watchlist.length >= MAX_WATCHLIST_SYMBOLS) {
      setWatchlistError(
        lang === "vi"
          ? `Tối đa ${MAX_WATCHLIST_SYMBOLS} mã.`
          : `Maximum ${MAX_WATCHLIST_SYMBOLS} tickers.`
      );
      return;
    }
    try {
      const res = await fetch(`/api/market?symbols=${encodeURIComponent(sym)}`);
      if (!res.ok) throw new Error("lookup_failed");
      const json = (await res.json()) as MarketPayload;
      const found = json.stocks.some((s) => s.symbol === sym && (s.price > 0 || s.refPrice > 0));
      if (!found) {
        setWatchlistError(
          lang === "vi" ? `Không tìm thấy mã ${sym} trên VPS.` : `Ticker ${sym} not found on VPS.`
        );
        return;
      }
      persistWatchlist([...watchlist, sym]);
    } catch {
      setWatchlistError(
        lang === "vi" ? "Không kiểm tra được mã lúc này." : "Could not verify ticker right now."
      );
    }
  };

  const handleRemoveSymbol = (sym: string) => {
    setWatchlistError("");
    persistWatchlist(watchlist.filter((s) => s !== sym));
  };

  const dailyClusters = useMemo(
    () => dedupeHomepageClusters(clusters.filter((c) => c.bucket === "daily_feed")),
    [clusters]
  );

  // For category tabs other than "all", include perspective & timeline_only so Global Finance / Markets never look artificially empty.
  const allApprovedClusters = useMemo(() => {
    const sorted = [...clusters].sort((a, b) => {
      const ta = a.published_at ? Date.parse(a.published_at) : 0;
      const tb = b.published_at ? Date.parse(b.published_at) : 0;
      return tb - ta;
    });
    return dedupeHomepageClusters(sorted);
  }, [clusters]);

  const visibleDaily = useMemo(() => {
    if (selectedCategory === "politics") return [];
    const q = query.trim().toLowerCase();
    const pool = selectedCategory === "all" ? dailyClusters : allApprovedClusters;
    return pool.filter((c) => {
      const cat = resolveCategory(c.storyline_slug, c.title_vi || c.title_en);
      if (selectedCategory !== "all" && cat.id !== selectedCategory) return false;
      if (!q) return true;
      const hay = [
        c.title_vi,
        c.title_en,
        c.so_what_vi,
        c.so_what_en,
        c.primary_source_name,
        cat.vi,
        cat.en,
        c.storyline_slug ? storylineLabels[c.storyline_slug]?.vi || "" : "",
        c.storyline_slug ? storylineLabels[c.storyline_slug]?.en || "" : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [dailyClusters, allApprovedClusters, query, selectedCategory, storylineLabels]);

  const matchingReports = useMemo(() => {
    if (selectedCategory !== "markets") return [];
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (r.topic_tag !== "markets") return false;
      if (!q) return true;
      return `${r.title_vi} ${r.title_en} ${r.author_or_firm} ${r.summary_vi}`.toLowerCase().includes(q);
    });
  }, [selectedCategory, reports, query]);

  const visiblePolitics = useMemo(() => {
    if (selectedCategory !== "politics") return [];
    const q = query.trim().toLowerCase();
    return politicsItems.filter((p) => {
      if (politicsRegion !== "all" && p.region !== politicsRegion) return false;
      if (!q) return true;
      return `${p.title_vi} ${p.title_en} ${p.summary_vi} ${p.summary_en} ${p.source_name}`.toLowerCase().includes(q);
    });
  }, [selectedCategory, politicsItems, politicsRegion, query]);

  const activeCategoryDef = CATEGORIES.find((c) => c.id === selectedCategory);

  // Keep Hero on default unfiltered view; pick first photo story so the anchor always looks sharp.
  const showHero = selectedCategory === "all" && !query.trim() && visibleDaily.length > 0;
  const heroItem = showHero
    ? visibleDaily.find((c) => Boolean(c.primary_image_url)) || visibleDaily[0]
    : null;
  const remaining = heroItem ? visibleDaily.filter((c) => c.id !== heroItem.id) : visibleDaily;

  // Split remaining into evenly aligned photo grid vs text-only hairline briefs.
  const photoStories = remaining.filter((c) => Boolean(c.primary_image_url));
  const textOnlyStories = remaining.filter((c) => !c.primary_image_url);

  // Group "Latest" stories by Vietnam calendar date (eliminating repeated "2n" badges).
  const latestGroups = useMemo(() => {
    const sorted = [...clusters]
      .sort((a, b) => {
        const ta = a.published_at ? Date.parse(a.published_at) : 0;
        const tb = b.published_at ? Date.parse(b.published_at) : 0;
        return tb - ta;
      })
      .slice(0, 8);

    const groups: { dayKey: string; label: string; items: ClusterRecord[] }[] = [];
    const byKey = new Map<string, { dayKey: string; label: string; items: ClusterRecord[] }>();
    for (const item of sorted) {
      const ts = item.published_at ? Date.parse(item.published_at) : serverNowMs;
      const dayKey = Number.isNaN(ts) ? getIctDayKey(serverNowMs) : getIctDayKey(ts);
      let grp = byKey.get(dayKey);
      if (!grp) {
        grp = { dayKey, label: formatDayGroupLabel(dayKey, serverNowMs, lang), items: [] };
        byKey.set(dayKey, grp);
        groups.push(grp);
      }
      grp.items.push(item);
    }
    return groups;
  }, [clusters, serverNowMs, lang]);

  // Concise numbered "Watch next" cues aggregated from daily stories.
  const watchNextItems = useMemo(() => {
    const seen = new Set<string>();
    const out: { id: string; text: string }[] = [];
    for (const c of dailyClusters) {
      if (c.evidence_level === "title_only") continue;
      const list = lang === "vi" ? c.watch_next_vi : c.watch_next_en;
      for (const w of list) {
        const key = w.trim().toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push({ id: c.id, text: w.trim() });
        if (out.length >= 5) return out;
      }
    }
    return out;
  }, [dailyClusters, lang]);

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <Masthead
        activeNav="brief"
        lang={lang}
        onLangChange={updateLang}
        onToggleTheme={toggleTheme}
        selectedCategory={selectedCategory}
        onSelectCategory={selectCategory}
        searchQuery={query}
        onSearchChange={setQuery}
      />

      <MarketTickerStrip
        indices={marketData?.indices || []}
        macro={marketData?.macro || []}
        updatedAt={marketData?.updatedAt || null}
        loading={marketLoading}
        lang={lang}
      />

      <main
        id="main-content"
        className="w-full px-4 sm:px-6 lg:px-8 pt-4 pb-8 grid grid-cols-1 lg:grid-cols-12 2xl:grid-cols-[minmax(0,1fr)_655px] gap-y-8 lg:gap-y-0 items-start"
      >
        <h1 className="sr-only">
          {lang === "vi" ? "Bản tin vĩ mô Việt Nam" : "Vietnam Macro Briefing"}
        </h1>

        {/* LEFT MAIN COLUMN (Flat broadsheet layout: 1px rules + whitespace, no shadow cards) */}
        <div
          className="lg:col-span-8 2xl:col-span-1 lg:pr-7 lg:border-r min-w-0"
          style={{ borderColor: "var(--line)" }}
        >
          {selectedCategory === "politics" ? (
            <section aria-label={lang === "vi" ? "Chính trị và địa chính trị" : "Politics and geopolitics"}>
              <div
                className="border-t-2 pt-3 pb-3 mb-4 border-b flex flex-wrap items-center justify-between gap-3"
                style={{ borderTopColor: "var(--accent)", borderBottomColor: "var(--line)" }}
              >
                <div>
                  <h2
                    className="font-editorial text-[24px] leading-tight font-bold"
                    style={{ color: "var(--ink)" }}
                  >
                    {lang === "vi" ? "Chính trị & Địa chính trị" : "Politics & Geopolitics"}
                  </h2>
                  <p className="text-[12.5px] mt-0.5" style={{ color: "var(--muted)" }}>
                    {lang === "vi"
                      ? "Tách riêng khỏi bản tin vĩ mô · Chỉ giữ chính sách, ngoại giao, bầu cử & địa chính trị (đã lọc bỏ tai nạn, hình sự)."
                      : "Isolated from the macro brief · Policy, diplomacy, elections & geopolitics only (noise filtered)."}
                  </p>
                </div>
                <div
                  role="group"
                  aria-label={lang === "vi" ? "Lọc khu vực" : "Filter region"}
                  className="inline-flex border"
                  style={{ borderColor: "var(--line)", background: "var(--surface)" }}
                >
                  {(
                    [
                      ["all", lang === "vi" ? "Tất cả" : "All"],
                      ["vn", lang === "vi" ? "Việt Nam" : "Vietnam"],
                      ["global", lang === "vi" ? "Quốc tế" : "Global"],
                    ] as ["all" | "vn" | "global", string][]
                  ).map(([key, label]) => {
                    const active = politicsRegion === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => selectPoliticsRegion(key)}
                        className="min-h-[36px] px-3 text-[12px] cursor-pointer border-r last:border-r-0 transition-colors"
                        style={{
                          borderColor: "var(--line)",
                          background: active ? "var(--navy)" : "transparent",
                          color: active ? "#FFFFFF" : "var(--ink)",
                          fontWeight: active ? 700 : 500,
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {visiblePolitics.length === 0 ? (
                <p className="py-12 text-[14.5px]" style={{ color: "var(--muted)" }}>
                  {lang === "vi"
                    ? "Chưa có tin chính trị phù hợp bộ lọc hiện tại."
                    : "No political stories match the current filter."}
                </p>
              ) : (
                <div
                  key={`pol-${politicsRegion}-${catSwitchCount}`}
                  className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5"
                >
                  {visiblePolitics.map((item, idx) => {
                    const title = lang === "vi" ? item.title_vi : item.title_en;
                    const summary = lang === "vi" ? item.summary_vi : item.summary_en;
                    const dateStr = formatDisplayDate(item.published_at, lang);
                    const tagMap: Record<PoliticsRecord["topic_tag"], { vi: string; en: string }> = {
                      policy: { vi: "Chính sách", en: "Policy" },
                      diplomacy: { vi: "Ngoại giao", en: "Diplomacy" },
                      geopolitics: { vi: "Địa chính trị", en: "Geopolitics" },
                      election: { vi: "Bầu cử", en: "Election" },
                    };
                    const tagLbl = tagMap[item.topic_tag] || tagMap.policy;

                    return (
                      <article
                        key={item.id}
                        className={`editorial-card story-card-accent pt-2.5 pb-4 border-b flex flex-col min-w-0 ${staggerCls}`}
                        style={{ borderColor: "var(--line)", ...staggerStyle(idx) }}
                      >
                        {item.image_url ? (
                          <a
                            href={item.article_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="thumb-frame block mb-2.5 overflow-clip border"
                            style={{ background: "var(--surface-subtle)", borderColor: "var(--line)" }}
                            tabIndex={-1}
                            aria-hidden="true"
                          >
                            <NewsThumbnail
                              src={item.image_url}
                              alt=""
                              className="thumb-zoom w-full aspect-[16/9] object-cover object-top block"
                            />
                          </a>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5 text-[10.5px]">
                          <span
                            className="px-1.5 py-[1px] font-bold uppercase tracking-[0.06em] border"
                            style={
                              item.region === "vn"
                                ? { borderColor: "var(--accent)", background: "var(--accent-soft)", color: "var(--accent)" }
                                : { borderColor: "var(--amber-border)", background: "var(--amber-soft)", color: "var(--amber)" }
                            }
                          >
                            {item.region === "vn" ? (lang === "vi" ? "Việt Nam" : "Vietnam") : lang === "vi" ? "Quốc tế" : "Global"}
                          </span>
                          <span className="cat-kicker">{lang === "vi" ? tagLbl.vi : tagLbl.en}</span>
                        </div>

                        <h3 className="font-editorial text-[18px] leading-[1.3] font-bold mb-1.5">
                          <a
                            href={item.article_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="headline-reveal"
                            style={{ color: "var(--ink)" }}
                          >
                            {title}
                          </a>
                        </h3>

                        {summary ? (
                          <p className="text-[13px] leading-[1.52] line-clamp-2 mb-2" style={{ color: "var(--muted)" }}>
                            {summary}
                          </p>
                        ) : null}

                        <div className="mt-auto flex items-center justify-between gap-2 text-[11.5px] font-mono-num" style={{ color: "var(--muted)" }}>
                          <span>
                            {item.source_name}
                            {dateStr ? ` · ${dateStr}` : ""}
                          </span>
                          <a
                            href={item.article_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-sans font-semibold hover:underline"
                            style={{ color: "var(--accent)" }}
                          >
                            {lang === "vi" ? "Nguồn gốc ↗" : "Original ↗"}
                          </a>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          ) : null}

          {selectedCategory !== "all" && selectedCategory !== "politics" ? (
            <div
              className="border-t-2 pt-2.5 pb-2.5 mb-5 border-b flex flex-wrap items-baseline justify-between gap-2"
              style={{ borderTopColor: "var(--accent)", borderBottomColor: "var(--line)" }}
            >
              <h2 className="font-editorial text-[22px] font-bold" style={{ color: "var(--ink)" }}>
                {lang === "vi" ? activeCategoryDef?.vi : activeCategoryDef?.en}
              </h2>
              <span className="text-[12px] font-mono-num" style={{ color: "var(--muted)" }}>
                {visibleDaily.length} {lang === "vi" ? "bài tin" : "stories"}
                {matchingReports.length > 0
                  ? lang === "vi"
                    ? ` · ${matchingReports.length} báo cáo CTCK/Substack`
                    : ` · ${matchingReports.length} reports`
                  : ""}
              </span>
            </div>
          ) : null}

          {selectedCategory !== "politics" && visibleDaily.length === 0 && matchingReports.length === 0 ? (
            <div
              className="py-16 border-t text-[15px]"
              style={{ borderColor: "var(--line)", color: "var(--muted)" }}
            >
              {lang === "vi"
                ? "Chưa có tin nào khớp chuyên mục hoặc từ khóa hiện tại."
                : "No stories match the current category or search."}
            </div>
          ) : null}

          {/* Horizontal Hero Lead Story (fits completely inside 1920x860 first viewport) */}
          {heroItem ? (() => {
            const title = lang === "vi" ? heroItem.title_vi : heroItem.title_en;
            const cat = resolveCategory(heroItem.storyline_slug, heroItem.title_vi || heroItem.title_en);
            const isTitleOnly = heroItem.evidence_level === "title_only";
            const soWhat = isTitleOnly
              ? lang === "vi"
                ? "Chưa đủ dữ kiện"
                : "Insufficient evidence"
              : lang === "vi"
                ? heroItem.so_what_vi || heroItem.vn_implication_vi
                : heroItem.so_what_en || heroItem.vn_implication_en;
            const rel = formatRelativeTime(heroItem.published_at, lang, serverNowMs);

            return (
              <article
                key={`hero-${catSwitchCount}`}
                className={`editorial-card hero-rule pt-3.5 pb-5 mb-5 border-b grid grid-cols-1 lg:grid-cols-12 gap-5 items-center ${staggerCls}`}
                style={{ borderColor: "var(--line)", ...staggerStyle(0) }}
              >
                <div className="lg:col-span-7 flex flex-col min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-2">
                    <span className="featured-kicker">
                      {lang === "vi" ? "Tiêu điểm" : "Featured"}
                    </span>
                    <button
                      type="button"
                      onClick={() => selectCategory(cat.id)}
                      className="cat-kicker cursor-pointer"
                    >
                      {lang === "vi" ? cat.vi : cat.en}
                    </button>
                  </div>

                  <h2 className="font-editorial text-[24px] xl:text-[30px] leading-[1.2] tracking-[-0.02em] font-bold mb-2">
                    <Link
                      href={`/news/${encodeURIComponent(heroItem.id)}`}
                      className="headline-reveal"
                      style={{ color: "var(--ink)" }}
                    >
                      {title}
                    </Link>
                  </h2>

                  {soWhat ? (
                    <p
                      className="text-[14px] leading-[1.55] line-clamp-2 mb-2.5"
                      style={{ color: "var(--muted)" }}
                    >
                      {soWhat}
                    </p>
                  ) : null}

                  <div className="text-[11.5px] font-medium tabular-nums" style={{ color: "var(--muted)" }}>
                    {heroItem.primary_source_name}
                    {rel ? ` · ${rel}` : ""}
                  </div>
                </div>

                {heroItem.primary_image_url ? (
                  <Link
                    href={`/news/${encodeURIComponent(heroItem.id)}`}
                    className="lg:col-span-5 thumb-frame relative block overflow-clip"
                    style={{ background: "var(--surface-subtle)" }}
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <NewsThumbnail
                      src={heroItem.primary_image_url}
                      alt=""
                      priority
                      className="thumb-zoom w-full aspect-[16/9] max-h-[240px] object-cover object-top block"
                    />
                  </Link>
                ) : null}
              </article>
            );
          })() : null}

          {/* Flat Secondary Photo Grid (compact 16:9 thumbs, 1px bottom dividers) */}
          {photoStories.length > 0 ? (
            <div
              key={`photo-${selectedCategory}-${catSwitchCount}`}
              className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-6 gap-x-5 gap-y-5 pb-5"
            >
              {photoStories.map((item, idx) => {
                const total = photoStories.length;
                const isOddLast2 = total % 2 === 1 && idx === total - 1;
                const rem3 = total % 3;
                const isTrailing1Of3 = rem3 === 1 && idx === total - 1;
                const isTrailing2Of3 = rem3 === 2 && idx >= total - 2;
                const wideSpan = isTrailing1Of3
                  ? "2xl:col-span-6"
                  : isTrailing2Of3
                    ? "2xl:col-span-3"
                    : "2xl:col-span-2";
                const smSpan = isOddLast2 ? "sm:col-span-2" : "";
                const useSplitOnSm = isOddLast2 && !isTrailing2Of3;
                const useSplitSmOnly = isOddLast2 && isTrailing2Of3;
                const title = lang === "vi" ? item.title_vi : item.title_en;
                const cat = resolveCategory(item.storyline_slug, item.title_vi || item.title_en);
                const isTitleOnly = item.evidence_level === "title_only";
                const soWhat = isTitleOnly
                  ? lang === "vi"
                    ? "Chưa đủ dữ kiện"
                    : "Insufficient evidence"
                  : lang === "vi"
                    ? item.so_what_vi || item.vn_implication_vi
                    : item.so_what_en || item.vn_implication_en;
                const rel = formatRelativeTime(item.published_at, lang, serverNowMs);

                return (
                  <article
                    key={item.id}
                    className={`editorial-card story-card-accent pt-2.5 pb-5 border-b ${smSpan} ${wideSpan} ${staggerCls} ${
                      useSplitOnSm
                        ? "grid grid-cols-1 sm:grid-cols-12 gap-x-6 gap-y-3 items-start"
                        : useSplitSmOnly
                          ? "grid grid-cols-1 sm:grid-cols-12 2xl:flex 2xl:flex-col gap-x-6 gap-y-3 2xl:gap-0 items-start 2xl:items-stretch"
                          : "flex flex-col"
                    }`}
                    style={{ borderColor: "var(--line)", ...staggerStyle(heroItem ? idx + 1 : idx) }}
                  >
                    <Link
                      href={`/news/${encodeURIComponent(item.id)}`}
                      className={
                        useSplitOnSm
                          ? "thumb-frame sm:col-span-5 block overflow-clip"
                          : useSplitSmOnly
                            ? "thumb-frame sm:col-span-5 2xl:w-full 2xl:mb-3 block overflow-clip"
                            : "thumb-frame block mb-3 overflow-clip"
                      }
                      style={{ background: "var(--surface-subtle)" }}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <NewsThumbnail
                        src={item.primary_image_url}
                        alt=""
                        className="thumb-zoom w-full aspect-[16/9] object-cover object-top block"
                      />
                    </Link>

                    <div
                      className={
                        useSplitOnSm
                          ? "sm:col-span-7 flex flex-col min-w-0 h-full"
                          : useSplitSmOnly
                            ? "sm:col-span-7 flex flex-col flex-1 min-w-0 h-full 2xl:h-auto"
                            : "flex flex-col flex-1 min-w-0"
                      }
                    >
                      <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                        <button
                          type="button"
                          onClick={() => selectCategory(cat.id)}
                          className="cat-kicker cursor-pointer"
                        >
                          {lang === "vi" ? cat.vi : cat.en}
                        </button>
                      </div>

                      <h2
                        className={
                          useSplitOnSm
                            ? "font-editorial text-[22px] leading-[1.24] tracking-[-0.015em] font-bold mb-2"
                            : "font-editorial text-[18.5px] leading-[1.28] tracking-[-0.01em] font-bold mb-1.5"
                        }
                      >
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="headline-reveal line-clamp-3"
                          style={{ color: "var(--ink)" }}
                        >
                          {title}
                        </Link>
                      </h2>

                      {soWhat ? (
                        <p
                          className={
                            useSplitOnSm
                              ? "text-[14px] leading-[1.55] line-clamp-3 mb-3"
                              : "text-[13.5px] leading-[1.5] line-clamp-2 mb-2.5"
                          }
                          style={{ color: "var(--muted)" }}
                        >
                          {soWhat}
                        </p>
                      ) : null}

                      <div className="mt-auto text-[12px] tabular-nums" style={{ color: "var(--muted)" }}>
                        {item.primary_source_name}
                        {rel ? ` · ${rel}` : ""}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {/* Flat Text-Only Briefs Section (1px dividers, no cards) */}
          {textOnlyStories.length > 0 ? (
            <section className="pt-2">
              <div
                className="border-t pt-3 mb-4 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ borderColor: "var(--line-strong)", color: "var(--ink)" }}
              >
                {lang === "vi" ? "Điểm tin nhanh" : "Key briefs"}
              </div>
              <div
                key={`text-${selectedCategory}-${catSwitchCount}`}
                className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5"
              >
                {textOnlyStories.map((item, idx) => {
                  const title = lang === "vi" ? item.title_vi : item.title_en;
                  const cat = resolveCategory(item.storyline_slug, item.title_vi || item.title_en);
                  const isTitleOnly = item.evidence_level === "title_only";
                  const soWhat = isTitleOnly
                    ? lang === "vi"
                      ? "Chưa đủ dữ kiện"
                      : "Insufficient evidence"
                    : lang === "vi"
                      ? item.so_what_vi || item.vn_implication_vi
                      : item.so_what_en || item.vn_implication_en;
                  const rel = formatRelativeTime(item.published_at, lang, serverNowMs);

                  return (
                    <article
                      key={item.id}
                      className={`editorial-card pb-4 border-b flex flex-col ${staggerCls}`}
                      style={{ borderColor: "var(--line)", ...staggerStyle(idx + photoStories.length) }}
                    >
                      <button
                        type="button"
                        onClick={() => selectCategory(cat.id)}
                        className="cat-kicker self-start mb-1.5 cursor-pointer"
                      >
                        {lang === "vi" ? cat.vi : cat.en}
                      </button>
                      <h3 className="font-editorial text-[17.5px] leading-[1.3] font-bold mb-1.5">
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="headline-reveal"
                          style={{ color: "var(--ink)" }}
                        >
                          {title}
                        </Link>
                      </h3>
                      {soWhat ? (
                        <p className="text-[13.5px] leading-[1.55] line-clamp-2 mb-2" style={{ color: "var(--muted)" }}>
                          {soWhat}
                        </p>
                      ) : null}
                      <div className="mt-auto text-[12px] tabular-nums" style={{ color: "var(--muted)" }}>
                        {item.primary_source_name}
                        {rel ? ` · ${rel}` : ""}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* Related brokerage/Substack reports shown inline inside the Markets & Flows tab */}
          {matchingReports.length > 0 ? (
            <section className="pt-6 mt-4">
              <div
                className="border-t-2 pt-3 mb-4 flex items-baseline justify-between gap-2"
                style={{ borderColor: "var(--accent)" }}
              >
                <h3 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
                  {lang === "vi" ? "Báo cáo chiến lược & thị trường (CTCK / Substack)" : "Market Strategy Reports (Brokerages / Substack)"}
                </h3>
                <Link href="/reports" className="text-[12px] font-semibold hover:underline" style={{ color: "var(--accent)" }}>
                  {lang === "vi" ? "Xem tất cả /reports →" : "All /reports →"}
                </Link>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                {matchingReports.map((rep) => (
                  <article
                    key={rep.id}
                    className="editorial-card pb-4 border-b flex flex-col"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div className="flex items-center gap-2 mb-1.5 text-[10.5px]">
                      <span
                        className="font-mono-num font-bold uppercase px-1.5 py-[1px] border"
                        style={{ borderColor: "var(--accent)", background: "var(--accent-soft)", color: "var(--accent)" }}
                      >
                        {rep.author_or_firm}
                      </span>
                      <span className="font-mono-num" style={{ color: "var(--muted)" }}>
                        {formatDisplayDate(rep.published_at, lang)}
                      </span>
                    </div>
                    <h4 className="font-editorial text-[17.5px] leading-[1.3] font-bold mb-1.5">
                      <a href={rep.report_url} target="_blank" rel="noopener noreferrer" className="headline-reveal" style={{ color: "var(--ink)" }}>
                        {lang === "vi" ? rep.title_vi : rep.title_en}
                      </a>
                    </h4>
                    <p className="text-[13px] leading-[1.5] line-clamp-2 mb-2" style={{ color: "var(--muted)" }}>
                      {lang === "vi" ? rep.summary_vi : rep.summary_en}
                    </p>
                    <a
                      href={rep.pdf_url || rep.report_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-auto text-[12px] font-semibold hover:underline"
                      style={{ color: "var(--accent)" }}
                    >
                      {rep.pdf_url ? (lang === "vi" ? "Mở PDF gốc ↗" : "Open PDF ↗") : lang === "vi" ? "Đọc bài gốc ↗" : "Read report ↗"}
                    </a>
                  </article>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        {/* RIGHT NEWSROOM AREA (Compact Priority Hierarchy: Middle = Deep Reports + Watch Next + Topics, Right = Watchlist + Compact Videos) */}
        <aside className="lg:col-span-4 2xl:col-span-1 lg:pl-6 2xl:pl-0 grid grid-cols-1 2xl:grid-cols-[310px_345px] gap-y-7 2xl:gap-y-0 items-start min-w-0">
          {/* MIDDLE RAIL: 1. PHÂN TÍCH CHUYÊN SÂU (TOP) -> 2. CẦN THEO DÕI TIẾP -> 3. CHỦ ĐỀ ĐANG NÓNG */}
          <div
            className="2xl:px-5 2xl:border-r space-y-6 min-w-0"
            style={{ borderColor: "var(--line)" }}
          >
            {/* 1. PHÂN TÍCH CHUYÊN SÂU (Promoted to top of middle rail) */}
            {reports.length > 0 ? (
              <section aria-label={lang === "vi" ? "Phân tích chuyên sâu" : "Deep Research"}>
                <div
                  className="border-t-2 pt-2.5 mb-2 flex items-center justify-between gap-2"
                  style={{ borderColor: "var(--accent)" }}
                >
                  <h2
                    className="text-[11.5px] font-bold uppercase tracking-[0.08em]"
                    style={{ color: "var(--ink)" }}
                  >
                    {lang === "vi" ? "Phân tích chuyên sâu" : "Deep research"}
                  </h2>
                  <Link
                    href="/reports"
                    className="text-[11.5px] font-semibold hover:underline whitespace-nowrap"
                    style={{ color: "var(--accent)" }}
                  >
                    {lang === "vi" ? "Tất cả →" : "All →"}
                  </Link>
                </div>

                <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                  {reports.slice(0, 5).map((rep) => {
                    const title = lang === "vi" ? rep.title_vi : rep.title_en;
                    const summary = lang === "vi" ? rep.summary_vi : rep.summary_en;
                    const shortDate = formatDisplayDate(rep.published_at, lang).slice(0, 5);
                    const isSubstack = rep.source_type === "substack";
                    return (
                      <li key={rep.id} className="editorial-card rail-interactive py-2 pr-1">
                        <div className="flex items-center justify-between gap-1.5 mb-0.5 text-[10.5px]">
                          <span
                            className="font-mono-num font-bold uppercase px-1.5 py-[1px] border truncate max-w-[165px]"
                            style={
                              isSubstack
                                ? {
                                    borderColor: "var(--amber-border)",
                                    background: "var(--amber-soft)",
                                    color: "var(--amber)",
                                  }
                                : {
                                    borderColor: "var(--accent)",
                                    background: "var(--accent-soft)",
                                    color: "var(--accent)",
                                  }
                            }
                          >
                            {rep.author_or_firm}
                          </span>
                          <span className="shrink-0 font-mono-num inline-flex items-center gap-1.5" style={{ color: "var(--muted)" }}>
                            {shortDate ? <span>{shortDate}</span> : null}
                            <a
                              href={rep.pdf_url || rep.report_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold hover:underline"
                              style={{ color: "var(--accent)" }}
                            >
                              {rep.pdf_url ? "PDF ↗" : isSubstack ? "Chart ↗" : "Gốc ↗"}
                            </a>
                          </span>
                        </div>
                        <a
                          href={rep.report_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block group"
                        >
                          <span
                            className="font-editorial headline-reveal text-[14px] leading-[1.3] font-bold line-clamp-2"
                            style={{ color: "var(--ink)" }}
                          >
                            {title}
                          </span>
                        </a>
                        {summary ? (
                          <p
                            className="text-[11.5px] leading-[1.42] line-clamp-1 mt-0.5"
                            style={{ color: "var(--muted)" }}
                          >
                            {summary}
                          </p>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {/* 2. CẦN THEO DÕI TIẾP */}
            {watchNextItems.length > 0 ? (
              <section>
                <h2
                  className="border-t-2 pt-2.5 mb-1.5 text-[11.5px] font-bold uppercase tracking-[0.08em]"
                  style={{ borderColor: "var(--line-strong)", color: "var(--ink)" }}
                >
                  {lang === "vi" ? "Cần theo dõi tiếp" : "Watch next"}
                </h2>
                <ol className="divide-y" style={{ borderColor: "var(--line)" }}>
                  {watchNextItems.map((w, idx) => (
                    <li key={idx} className="editorial-card rail-interactive py-2 pr-1">
                      <Link
                        href={`/news/${encodeURIComponent(w.id)}`}
                        className="flex items-start gap-2 group"
                      >
                        <span className="index-chip shrink-0 font-mono-num mt-0.5">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          className="headline-reveal text-[12.5px] leading-[1.42]"
                          style={{ color: "var(--ink)" }}
                        >
                          {w.text}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            {/* 3. CHỦ ĐỀ ĐANG NÓNG (Compact flat 1px chips) */}
            {storylines.length > 0 ? (
              <section>
                <div
                  className="border-t pt-2.5 mb-2 flex items-center justify-between"
                  style={{ borderColor: "var(--line-strong)" }}
                >
                  <h2 className="text-[11.5px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
                    {lang === "vi" ? "Chủ đề đang nóng" : "Tracked topics"}
                  </h2>
                  <Link
                    href="/storylines"
                    className="text-[11.5px] font-semibold hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {lang === "vi" ? "Tất cả" : "All"}
                  </Link>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {storylines.slice(0, 6).map((s) => (
                    <Link
                      key={s.slug}
                      href={`/storylines/${encodeURIComponent(s.slug)}`}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 border text-[12px] font-semibold transition-colors hover:underline"
                      style={{
                        borderColor: "var(--line)",
                        background: "var(--surface)",
                        color: "var(--ink)",
                      }}
                    >
                      <span>{lang === "vi" ? s.title_vi : s.title_en}</span>
                      <span className="font-mono-num text-[11px]" style={{ color: "var(--muted)" }}>
                        {s.event_count}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}
          </div>

          {/* FAR-RIGHT RAIL: 1. CỔ PHIẾU THEO DÕI (TOP!) -> 2. VIDEO NỔI BẬT (COMPACT BELOW!) */}
          <div className="2xl:pl-5 space-y-6 min-w-0">
            <StockWatchlistRail
              symbols={watchlist}
              stocks={marketData?.stocks || []}
              vnIndex={marketData?.indices.find((i) => i.code === "VNINDEX") || null}
              hnxIndex={marketData?.indices.find((i) => i.code === "HNX") || null}
              loading={marketLoading}
              error={watchlistError}
              lang={lang}
              onAddSymbol={handleAddSymbol}
              onRemoveSymbol={handleRemoveSymbol}
              onResetWatchlist={() => {
                setWatchlistError("");
                persistWatchlist([...DEFAULT_WATCHLIST]);
              }}
              onRefresh={() => void loadMarket(watchlist)}
            />

            <MarketFlowsRail
              flows={flowsData}
              loading={flowsLoading}
              reports={reports}
              watchlist={watchlist}
              lang={lang}
              onAddSymbol={handleAddSymbol}
            />

            <VideoSection data={videosData} loading={videosLoading} lang={lang} />
          </div>
        </aside>
      </main>

      {/* BOTTOM FULL-WIDTH COMPACT BAND: MỚI NHẤT (Demoted to bottom as 4-col horizontal archive) */}
      {latestGroups.length > 0 ? (
        <section
          aria-label={lang === "vi" ? "Mới nhất" : "Latest"}
          className="w-full px-4 sm:px-6 lg:px-8 pb-8"
        >
          <div
            className="border-t-2 pt-3.5 mb-4 flex items-baseline justify-between gap-2"
            style={{ borderColor: "var(--line-strong)" }}
          >
            <h2
              className="text-[12px] font-bold uppercase tracking-[0.08em]"
              style={{ color: "var(--ink)" }}
            >
              {lang === "vi" ? "Mới nhất — Đọc nhanh theo ngày" : "Latest — Quick daily wire"}
            </h2>
            <span className="text-[11.5px]" style={{ color: "var(--muted)" }}>
              {lang === "vi" ? "Các tin phụ & cập nhật gần đây" : "Recent wire updates"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            {latestGroups.flatMap((group) =>
              group.items.map((item) => {
                const title = lang === "vi" ? item.title_vi : item.title_en;
                return (
                  <article
                    key={item.id}
                    className="editorial-card border-l-2 pl-3 py-0.5 flex flex-col"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <div
                      className="font-mono-num text-[10.5px] font-bold uppercase tracking-[0.06em] mb-0.5"
                      style={{ color: "var(--muted)" }}
                    >
                      {group.label} · {item.primary_source_name}
                    </div>
                    <Link href={`/news/${encodeURIComponent(item.id)}`} className="block group">
                      <span
                        className="font-editorial headline-reveal text-[14px] leading-[1.35] font-semibold line-clamp-2"
                        style={{ color: "var(--ink)" }}
                      >
                        {title}
                      </span>
                    </Link>
                  </article>
                );
              })
            )}
          </div>
        </section>
      ) : null}

      <footer
        className="w-full border-t"
        style={{ background: "var(--surface)", borderColor: "var(--line)", color: "var(--muted)" }}
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <span>
            <strong className="font-editorial text-[14px]" style={{ color: "var(--ink)" }}>FinBrief</strong> —{" "}
            {lang === "vi"
              ? "Phân tích vĩ mô Việt Nam & kênh truyền dẫn quốc tế"
              : "Vietnam macro briefing & global transmission"}
          </span>
          <div className="flex items-center gap-4">
            <Link href="/reports" className="hover:underline" style={{ color: "var(--ink)" }}>
              {lang === "vi" ? "Phân tích" : "Analysis"}
            </Link>
            <Link href="/storylines" className="hover:underline" style={{ color: "var(--ink)" }}>
              {lang === "vi" ? "Chủ đề" : "Topics"}
            </Link>
            <a href="/feed.xml" className="hover:underline" style={{ color: "var(--accent)" }}>
              RSS
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
