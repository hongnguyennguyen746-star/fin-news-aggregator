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
        className="max-w-[1180px] mx-auto px-4 sm:px-6 pt-7 pb-12 grid grid-cols-1 lg:grid-cols-12 gap-y-10 lg:gap-y-0 items-start"
      >
        <h1 className="sr-only">
          {lang === "vi" ? "Bản tin vĩ mô Việt Nam" : "Vietnam Macro Briefing"}
        </h1>

        {/* LEFT MAIN COLUMN (Bloomberg-style flat open editorial grid) */}
        <div
          className="lg:col-span-8 lg:pr-8 lg:border-r min-w-0"
          style={{ borderColor: "var(--line)" }}
        >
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
              <article
                className="pb-7 mb-7 border-b"
                style={{ borderColor: "var(--line)" }}
              >
                {heroItem.primary_image_url ? (
                  <Link
                    href={`/news/${encodeURIComponent(heroItem.id)}`}
                    className="block mb-4 overflow-clip"
                    style={{ background: "var(--surface)" }}
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <NewsThumbnail
                      src={heroItem.primary_image_url}
                      alt=""
                      priority
                      className="w-full aspect-[16/9] max-h-[370px] object-cover object-top block"
                    />
                  </Link>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.06em] mb-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className="font-bold hover:underline cursor-pointer"
                    style={{ color: "var(--urgent)" }}
                  >
                    {lang === "vi" ? cat.vi : cat.en}
                  </button>
                  <span aria-hidden="true" style={{ color: "var(--muted)" }}>·</span>
                  <span className="font-medium tabular-nums" style={{ color: "var(--muted)" }}>
                    {heroItem.primary_source_name}
                    {rel ? ` — ${rel}` : ""}
                  </span>
                </div>

                <h2 className="text-[26px] sm:text-[30px] leading-[1.2] tracking-[-0.02em] font-bold mb-2.5">
                  <Link
                    href={`/news/${encodeURIComponent(heroItem.id)}`}
                    className="hover:underline"
                    style={{ color: "var(--ink)" }}
                  >
                    {title}
                  </Link>
                </h2>

                {soWhat ? (
                  <p
                    className="text-[15px] leading-[1.55] line-clamp-2"
                    style={{ color: isTitleOnly ? "var(--muted)" : "var(--muted)" }}
                  >
                    {soWhat}
                  </p>
                ) : null}
              </article>
            );
          })() : null}

          {/* 2-Column Aligned Photo Grid (odd trailing item expands to horizontal split feature) */}
          {photoStories.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-8 pb-7">
              {photoStories.map((item, idx) => {
                const isOddLast = photoStories.length % 2 === 1 && idx === photoStories.length - 1;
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
                    className={
                      isOddLast
                        ? "sm:col-span-2 grid grid-cols-1 sm:grid-cols-12 gap-x-6 gap-y-3 items-start pb-5 border-b"
                        : "flex flex-col pb-5 border-b"
                    }
                    style={{ borderColor: "var(--line)" }}
                  >
                    <Link
                      href={`/news/${encodeURIComponent(item.id)}`}
                      className={
                        isOddLast
                          ? "sm:col-span-5 block overflow-clip"
                          : "block mb-3 overflow-clip"
                      }
                      style={{ background: "var(--surface)" }}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <NewsThumbnail
                        src={item.primary_image_url}
                        alt=""
                        className="w-full aspect-[16/10] object-cover object-top block"
                      />
                    </Link>

                    <div className={isOddLast ? "sm:col-span-7 flex flex-col min-w-0 h-full" : "flex flex-col flex-1 min-w-0"}>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] uppercase tracking-[0.05em] mb-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedCategory(cat.id)}
                          className="font-bold hover:underline cursor-pointer"
                          style={{ color: "var(--accent)" }}
                        >
                          {lang === "vi" ? cat.vi : cat.en}
                        </button>
                      </div>

                      <h2
                        className={
                          isOddLast
                            ? "text-[20px] leading-[1.3] tracking-[-0.015em] font-bold mb-2"
                            : "text-[17px] leading-[1.35] tracking-[-0.01em] font-bold mb-1.5"
                        }
                      >
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="hover:underline line-clamp-3"
                          style={{ color: "var(--ink)" }}
                        >
                          {title}
                        </Link>
                      </h2>

                      {soWhat ? (
                        <p
                          className={
                            isOddLast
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

          {/* Text-Only Briefs Section (keeps photo grid 100% aligned!) */}
          {textOnlyStories.length > 0 ? (
            <section className="pt-2">
              <div
                className="border-t-2 pt-3 mb-4 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ borderColor: "var(--line-strong)", color: "var(--ink)" }}
              >
                {lang === "vi" ? "Điểm tin nhanh" : "Key briefs"}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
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
                      className="pb-4 border-b"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className="text-[11px] font-bold uppercase tracking-[0.05em] mb-1 hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        {lang === "vi" ? cat.vi : cat.en}
                      </button>
                      <h3 className="text-[16px] leading-[1.35] font-bold mb-1">
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="hover:underline"
                          style={{ color: "var(--ink)" }}
                        >
                          {title}
                        </Link>
                      </h3>
                      {soWhat ? (
                        <p className="text-[13.5px] leading-[1.5] line-clamp-2 mb-1.5" style={{ color: "var(--muted)" }}>
                          {soWhat}
                        </p>
                      ) : null}
                      <div className="text-[12px] tabular-nums" style={{ color: "var(--muted)" }}>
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

        {/* RIGHT RAIL (Flat, hairline-ruled, Bloomberg Latest-style) */}
        <aside className="lg:col-span-4 lg:pl-8 space-y-9 min-w-0">
          {/* 1. MỚI NHẤT (Headline-only + red tabular timestamp gutter) */}
          {latestRail.length > 0 ? (
            <section>
              <div
                className="border-t-2 pt-3 mb-3 flex items-center gap-2"
                style={{ borderColor: "var(--line-strong)" }}
              >
                <span
                  aria-hidden="true"
                  className="inline-block w-2 h-2 rounded-full"
                  style={{ background: "var(--urgent)" }}
                />
                <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--urgent)" }}>
                  {lang === "vi" ? "Mới nhất" : "Latest"}
                </h2>
              </div>

              <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                {latestRail.map((item) => {
                  const title = lang === "vi" ? item.title_vi : item.title_en;
                  const age = formatCompactAge(item.published_at, lang, serverNowMs);
                  return (
                    <li key={item.id} className="py-3 first:pt-1">
                      <Link
                        href={`/news/${encodeURIComponent(item.id)}`}
                        className="flex items-baseline gap-3 group"
                      >
                        <span
                          className="shrink-0 w-[38px] text-[12px] font-bold tabular-nums"
                          style={{ color: "var(--urgent)" }}
                        >
                          {age || "—"}
                        </span>
                        <span
                          className="text-[14px] leading-[1.4] font-semibold group-hover:underline line-clamp-3"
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

          {/* 2. CỔ PHIẾU THEO DÕI (HOSE breadth + live VPS quotes + editable local watchlist) */}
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

          {/* 3. CẦN THEO DÕI TIẾP (Numbered editorial list, zero boxes) */}
          {watchNextItems.length > 0 ? (
            <section>
              <h2
                className="border-t-2 pt-3 mb-3 text-[12px] font-bold uppercase tracking-[0.08em]"
                style={{ borderColor: "var(--line-strong)", color: "var(--ink)" }}
              >
                {lang === "vi" ? "Cần theo dõi tiếp" : "Watch next"}
              </h2>
              <ol className="divide-y" style={{ borderColor: "var(--line)" }}>
                {watchNextItems.map((w, idx) => (
                  <li key={idx} className="py-2.5 first:pt-1">
                    <Link
                      href={`/news/${encodeURIComponent(w.id)}`}
                      className="flex items-baseline gap-3 group"
                    >
                      <span
                        className="shrink-0 w-[24px] text-[12px] font-bold tabular-nums"
                        style={{ color: "var(--accent)" }}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        className="text-[13.5px] leading-[1.45] group-hover:underline"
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

          {/* 3. CHỦ ĐỀ ĐANG NÓNG (1-line scannable rows + event counts) */}
          {storylines.length > 0 ? (
            <section>
              <div
                className="border-t-2 pt-3 mb-3 flex items-center justify-between"
                style={{ borderColor: "var(--line-strong)" }}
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
                  <li key={s.slug} className="py-2.5 first:pt-1">
                    <Link
                      href={`/storylines/${encodeURIComponent(s.slug)}`}
                      className="flex items-baseline justify-between gap-3 group"
                    >
                      <span
                        className="text-[14px] font-semibold leading-[1.35] group-hover:underline"
                        style={{ color: "var(--ink)" }}
                      >
                        {lang === "vi" ? s.title_vi : s.title_en}
                      </span>
                      <span
                        className="shrink-0 text-[12px] font-bold tabular-nums"
                        style={{ color: "var(--muted)" }}
                      >
                        {s.event_count}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </main>

      <VideoSection data={videosData} loading={videosLoading} lang={lang} />

      <footer
        className="w-full border-t"
        style={{ borderColor: "var(--line)", color: "var(--muted)" }}
      >
        <div className="max-w-[1180px] mx-auto px-4 sm:px-6 py-5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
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
