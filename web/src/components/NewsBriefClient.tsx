"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { ClusterRecord, StorylineSummary } from "@/lib/db";
import { resolveCategory, type CategoryId } from "@/lib/categories";
import {
  DEFAULT_WATCHLIST,
  MAX_WATCHLIST_SYMBOLS,
  type MarketPayload,
  type VideosPayload,
} from "@/lib/market";
import { MarketTickerStrip } from "./MarketTickerStrip";
import { NewsThumbnail } from "./NewsThumbnail";
import { StockWatchlistRail } from "./StockWatchlistRail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";
import { VideoSection } from "./VideoSection";

function formatCompactAge(iso: string | null, lang: "vi" | "en", nowMs: number): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso.slice(5, 10);
  const diffMin = Math.max(1, Math.floor((nowMs - ts) / 60000));
  if (diffMin < 60) return lang === "vi" ? `${diffMin}p` : `${diffMin}m`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 48) return lang === "vi" ? `${diffH}g` : `${diffH}h`;
  const diffD = Math.floor(diffH / 24);
  return lang === "vi" ? `${diffD}n` : `${diffD}d`;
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
  serverNowMs,
}: {
  clusters: ClusterRecord[];
  storylineLabels: Record<string, { vi: string; en: string }>;
  storylines: StorylineSummary[];
  serverNowMs: number;
}) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>("all");

  // Client-only watchlist + market/video state (zero SSR hydration mismatch).
  const [watchlist, setWatchlist] = useState<string[]>(DEFAULT_WATCHLIST);
  const [watchlistReady, setWatchlistReady] = useState(false);
  const [marketData, setMarketData] = useState<MarketPayload | null>(null);
  const [marketLoading, setMarketLoading] = useState(true);
  const [watchlistError, setWatchlistError] = useState("");
  const [videosData, setVideosData] = useState<VideosPayload | null>(null);
  const [videosLoading, setVideosLoading] = useState(true);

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
      try {
        const res = await fetch("/api/videos");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as VideosPayload;
        if (active) setVideosData(json);
      } catch {
        // Leave empty on failure.
      } finally {
        if (active) setVideosLoading(false);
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
    () => clusters.filter((c) => c.bucket === "daily_feed"),
    [clusters]
  );

  const visibleDaily = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dailyClusters.filter((c) => {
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
  }, [dailyClusters, query, selectedCategory, storylineLabels]);

  // Keep Hero on default unfiltered view; pick first photo story so the anchor always looks sharp.
  const showHero = selectedCategory === "all" && !query.trim() && visibleDaily.length > 0;
  const heroItem = showHero
    ? visibleDaily.find((c) => Boolean(c.primary_image_url)) || visibleDaily[0]
    : null;
  const remaining = heroItem ? visibleDaily.filter((c) => c.id !== heroItem.id) : visibleDaily;

  // Split remaining into evenly aligned photo grid vs text-only hairline briefs.
  const photoStories = remaining.filter((c) => Boolean(c.primary_image_url));
  const textOnlyStories = remaining.filter((c) => !c.primary_image_url);

  // Bloomberg-style "Latest" rail: compact timestamp + headline ONLY (zero duplicated prose).
  const latestRail = useMemo(() => {
    const sorted = [...clusters].sort((a, b) => {
      const ta = a.published_at ? Date.parse(a.published_at) : 0;
      const tb = b.published_at ? Date.parse(b.published_at) : 0;
      return tb - ta;
    });
    return sorted.slice(0, 8);
  }, [clusters]);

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
        onSelectCategory={setSelectedCategory}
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
        className="w-full px-4 sm:px-6 lg:px-8 pt-6 pb-14 grid grid-cols-1 lg:grid-cols-12 2xl:grid-cols-[minmax(0,1fr)_650px] gap-y-8 lg:gap-y-0 items-start"
      >
        <h1 className="sr-only">
          {lang === "vi" ? "Bản tin vĩ mô Việt Nam" : "Vietnam Macro Briefing"}
        </h1>

        {/* LEFT MAIN COLUMN (Fintech-Newsroom elevated cards on soft canvas) */}
        <div className="lg:col-span-8 2xl:col-span-1 lg:pr-6 min-w-0">
          {visibleDaily.length === 0 ? (
            <div
              className="py-16 border-t text-[15px]"
              style={{ borderColor: "var(--line)", color: "var(--muted)" }}
            >
              {lang === "vi"
                ? "Chưa có tin nào khớp chuyên mục hoặc từ khóa hiện tại."
                : "No stories match the current category or search."}
            </div>
          ) : null}

          {/* Hero Lead Story (image on top, sharp 0px corners, above the fold) */}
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
              <article className="editorial-card news-card reveal-item overflow-clip mb-6">
                {heroItem.primary_image_url ? (
                  <Link
                    href={`/news/${encodeURIComponent(heroItem.id)}`}
                    className="thumb-frame relative block overflow-clip"
                    style={{ background: "var(--surface-subtle)" }}
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <NewsThumbnail
                      src={heroItem.primary_image_url}
                      alt=""
                      priority
                      className="thumb-zoom w-full aspect-[16/9] max-h-[430px] object-cover object-top block"
                    />
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-24"
                      style={{ background: "linear-gradient(to top, rgba(11, 25, 44, 0.45), transparent)" }}
                    />
                  </Link>
                ) : null}

                <div className="p-5 sm:p-6">
                  <div className="flex flex-wrap items-center gap-2 mb-2.5">
                    <span className="amber-badge inline-flex items-center px-2.5 py-0.5 rounded-full text-[10.5px] font-bold uppercase tracking-[0.06em]">
                      {lang === "vi" ? "Tiêu điểm" : "Featured"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`cat-pill ${cat.pillClass} cursor-pointer`}
                    >
                      {lang === "vi" ? cat.vi : cat.en}
                    </button>
                    <span
                      className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-medium tabular-nums ml-auto"
                      style={{ background: "var(--surface-subtle)", color: "var(--muted)" }}
                    >
                      {heroItem.primary_source_name}
                      {rel ? ` · ${rel}` : ""}
                    </span>
                  </div>

                  <h2 className="text-[26px] sm:text-[30px] leading-[1.22] tracking-[-0.02em] font-bold mb-2.5">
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
                      className="text-[15px] leading-[1.6] line-clamp-2"
                      style={{ color: "var(--muted)" }}
                    >
                      {soWhat}
                    </p>
                  ) : null}
                </div>
              </article>
            );
          })() : null}

          {/* Balanced Photo Grid: elevated rounded cards with colored category pills */}
          {photoStories.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-6 gap-5 pb-6">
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
                    className={`editorial-card news-card reveal-item overflow-clip relative ${smSpan} ${wideSpan} ${
                      useSplitOnSm
                        ? "grid grid-cols-1 sm:grid-cols-12 items-stretch"
                        : useSplitSmOnly
                          ? "grid grid-cols-1 sm:grid-cols-12 2xl:flex 2xl:flex-col items-stretch"
                          : "flex flex-col"
                    }`}
                    style={{ animationDelay: `${Math.min(idx + 1, 6) * 55}ms` }}
                  >
                    <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-[3px] z-10 ${cat.barClass}`} />
                    <Link
                      href={`/news/${encodeURIComponent(item.id)}`}
                      className={
                        useSplitOnSm
                          ? "thumb-frame sm:col-span-5 block overflow-clip"
                          : useSplitSmOnly
                            ? "thumb-frame sm:col-span-5 2xl:w-full block overflow-clip"
                            : "thumb-frame block overflow-clip"
                      }
                      style={{ background: "var(--surface-subtle)" }}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <NewsThumbnail
                        src={item.primary_image_url}
                        alt=""
                        className="thumb-zoom w-full h-full aspect-[16/10] object-cover object-top block"
                      />
                    </Link>

                    <div
                      className={
                        useSplitOnSm
                          ? "sm:col-span-7 p-4 sm:p-5 flex flex-col min-w-0 h-full"
                          : useSplitSmOnly
                            ? "sm:col-span-7 p-4 flex flex-col flex-1 min-w-0 h-full 2xl:h-auto"
                            : "p-4 flex flex-col flex-1 min-w-0"
                      }
                    >
                      <div className="flex flex-wrap items-center gap-1.5 mb-2">
                        <button
                          type="button"
                          onClick={() => setSelectedCategory(cat.id)}
                          className={`cat-pill ${cat.pillClass} cursor-pointer`}
                        >
                          {lang === "vi" ? cat.vi : cat.en}
                        </button>
                      </div>

                      <h2
                        className={
                          useSplitOnSm
                            ? "text-[20px] leading-[1.3] tracking-[-0.015em] font-bold mb-2"
                            : "text-[16.5px] leading-[1.38] tracking-[-0.01em] font-bold mb-1.5"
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

                      <div className="mt-auto pt-2 border-t text-[12px] tabular-nums" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                        {item.primary_source_name}
                        {rel ? ` · ${rel}` : ""}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}

          {/* Text-Only Briefs Section (elevated cards) */}
          {textOnlyStories.length > 0 ? (
            <section className="pt-2">
              <div
                className="flex items-center gap-2 mb-3 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ color: "var(--ink)" }}
              >
                <span aria-hidden="true" className="w-1.5 h-4 rounded-full" style={{ background: "var(--accent)" }} />
                {lang === "vi" ? "Điểm tin nhanh" : "Key briefs"}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {textOnlyStories.map((item) => {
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
                      className="editorial-card news-card p-4 flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className={`cat-pill ${cat.pillClass} self-start mb-2 cursor-pointer`}
                      >
                        {lang === "vi" ? cat.vi : cat.en}
                      </button>
                      <h3 className="text-[16px] leading-[1.35] font-bold mb-1.5">
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="headline-reveal"
                          style={{ color: "var(--ink)" }}
                        >
                          {title}
                        </Link>
                      </h3>
                      {soWhat ? (
                        <p className="text-[13.5px] leading-[1.55] line-clamp-2 mb-2.5" style={{ color: "var(--muted)" }}>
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
        </div>

        {/* RIGHT NEWSROOM AREA: elevated panel cards */}
        <aside className="lg:col-span-4 2xl:col-span-1 lg:pl-0 2xl:pl-0 grid grid-cols-1 2xl:grid-cols-[295px_335px] gap-5 items-start min-w-0">
          {/* MIDDLE RAIL: MỚI NHẤT, CẦN THEO DÕI TIẾP, CHỦ ĐỀ ĐANG NÓNG */}
          <div className="space-y-5 min-w-0">
            {/* 1. MỚI NHẤT */}
            {latestRail.length > 0 ? (
              <section className="panel-card p-4 reveal-item" style={{ animationDelay: "60ms" }}>
                <div
                  className="pb-2.5 mb-2 border-b-2 flex items-center gap-2"
                  style={{ borderColor: "var(--urgent)" }}
                >
                  <span
                    aria-hidden="true"
                    className="live-dot-pulse inline-block w-2 h-2 rounded-full"
                    style={{ background: "var(--urgent)" }}
                  />
                  <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--urgent)" }}>
                    {lang === "vi" ? "Mới nhất" : "Latest"}
                  </h2>
                </div>

                <ul className="space-y-1">
                  {latestRail.map((item) => {
                    const title = lang === "vi" ? item.title_vi : item.title_en;
                    const age = formatCompactAge(item.published_at, lang, serverNowMs);
                    return (
                      <li key={item.id} className="editorial-card rail-row-urgent">
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="flex items-start gap-2.5 px-2 py-2.5 group"
                        >
                          <span className="age-pill shrink-0 tabular-nums mt-0.5">
                            {age || "—"}
                          </span>
                          <span
                            className="headline-reveal text-[13.5px] leading-[1.4] font-semibold line-clamp-3"
                            style={{ color: "var(--ink)" }}
                          >
                            {title}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {/* 2. CẦN THEO DÕI TIẾP */}
            {watchNextItems.length > 0 ? (
              <section className="panel-card p-4 reveal-item" style={{ animationDelay: "140ms" }}>
                <h2
                  className="pb-2.5 mb-2 border-b-2 text-[12px] font-bold uppercase tracking-[0.08em]"
                  style={{ borderColor: "var(--accent)", color: "var(--ink)" }}
                >
                  {lang === "vi" ? "Cần theo dõi tiếp" : "Watch next"}
                </h2>
                <ol className="space-y-1">
                  {watchNextItems.map((w, idx) => (
                    <li key={idx} className="editorial-card rail-row-teal">
                      <Link
                        href={`/news/${encodeURIComponent(w.id)}`}
                        className="flex items-start gap-2.5 px-2 py-2.5 group"
                      >
                        <span className="num-badge shrink-0 tabular-nums mt-0.5">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span
                          className="headline-reveal text-[13px] leading-[1.45]"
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

            {/* 3. CHỦ ĐỀ ĐANG NÓNG */}
            {storylines.length > 0 ? (
              <section className="panel-card p-4 reveal-item" style={{ animationDelay: "200ms" }}>
                <div
                  className="pb-2.5 mb-2 border-b-2 flex items-center justify-between"
                  style={{ borderColor: "var(--accent-amber)" }}
                >
                  <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
                    {lang === "vi" ? "Chủ đề đang nóng" : "Tracked topics"}
                  </h2>
                  <Link
                    href="/storylines"
                    className="text-[12px] font-semibold hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {lang === "vi" ? "Tất cả" : "All"}
                  </Link>
                </div>
                <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                  {storylines.slice(0, 6).map((s) => (
                    <li key={s.slug} className="editorial-card py-2.5 first:pt-1.5">
                      <Link
                        href={`/storylines/${encodeURIComponent(s.slug)}`}
                        className="flex items-center justify-between gap-3 group"
                      >
                        <span
                          className="headline-reveal text-[13.5px] font-semibold leading-[1.35]"
                          style={{ color: "var(--ink)" }}
                        >
                          {lang === "vi" ? s.title_vi : s.title_en}
                        </span>
                        <span
                          className="shrink-0 min-w-[24px] px-1.5 py-0.5 rounded-full text-center text-[11px] font-bold tabular-nums"
                          style={{ background: "var(--surface-subtle)", color: "var(--accent)" }}
                        >
                          {s.event_count}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          {/* FAR-RIGHT RAIL: VIDEO NỔI BẬT + CỔ PHIẾU THEO DÕI */}
          <div className="space-y-5 min-w-0">
            <VideoSection data={videosData} loading={videosLoading} lang={lang} />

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
          </div>
        </aside>
      </main>

      <footer
        className="w-full border-t"
        style={{ background: "var(--surface)", borderColor: "var(--line)", color: "var(--muted)" }}
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <span>
            <strong style={{ color: "var(--ink)" }}>FinBrief</strong> —{" "}
            {lang === "vi"
              ? "Phân tích vĩ mô Việt Nam & kênh truyền dẫn quốc tế"
              : "Vietnam macro briefing & global transmission"}
          </span>
          <div className="flex items-center gap-4">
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
