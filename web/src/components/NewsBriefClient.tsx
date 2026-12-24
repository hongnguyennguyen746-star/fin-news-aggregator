"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ClusterRecord, StorylineSummary } from "@/lib/db";
import { CATEGORIES, resolveCategory, type CategoryId } from "@/lib/categories";
import { NewsThumbnail } from "./NewsThumbnail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

function formatRelativeTime(iso: string | null, lang: "vi" | "en"): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso.slice(0, 10);
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 60) {
    return lang === "vi" ? `${diffMin} phút trước` : `${diffMin}m ago`;
  }
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 48) {
    return lang === "vi" ? `${diffH} giờ trước` : `${diffH}h ago`;
  }
  const diffD = Math.floor(diffH / 24);
  return lang === "vi" ? `${diffD} ngày trước` : `${diffD}d ago`;
}

export function NewsBriefClient({
  clusters,
  storylineLabels,
  storylines,
}: {
  clusters: ClusterRecord[];
  storylineLabels: Record<string, { vi: string; en: string }>;
  storylines: StorylineSummary[];
}) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<CategoryId>("all");

  const dailyClusters = useMemo(
    () => clusters.filter((c) => c.bucket === "daily_feed"),
    [clusters]
  );

  const visible = useMemo(() => {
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

  // Executive 60-second pulse synthesized strictly from real approved stories' so_what (zero invented facts).
  const macroPulse = useMemo(() => {
    return dailyClusters
      .filter((c) => c.evidence_level !== "title_only")
      .map((c) => {
        const text = lang === "vi" ? c.so_what_vi || c.vn_implication_vi : c.so_what_en || c.vn_implication_en;
        const cat = resolveCategory(c.storyline_slug, c.title_vi || c.title_en);
        return { id: c.id, text, catLabel: lang === "vi" ? cat.vi : cat.en };
      })
      .filter((x) => Boolean(x.text))
      .slice(0, 4);
  }, [dailyClusters, lang]);

  // Aggregated "Watch next" checklist from today's stories.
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

  const showHero = selectedCategory === "all" && !query.trim() && visible.length > 0;
  const heroItem = showHero ? visible[0] : null;
  const listItems = showHero ? visible.slice(1) : visible;

  return (
    <div className="min-h-screen">
      {/* Full-width Category Taskbar */}
      <nav
        aria-label={lang === "vi" ? "Chuyên mục" : "Categories"}
        className="w-full border-b"
        style={{ background: "var(--surface)", borderColor: "var(--line)" }}
      >
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={active}
                className="shrink-0 min-h-[44px] px-3.5 text-[13px] tracking-wide uppercase whitespace-nowrap border-b-2 cursor-pointer transition-colors"
                style={{
                  color: active ? "var(--accent)" : "var(--muted)",
                  borderColor: active ? "var(--accent)" : "transparent",
                  fontWeight: active ? 700 : 500,
                }}
              >
                {lang === "vi" ? cat.vi : cat.en}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <Masthead activeNav="brief" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />

        <main id="main-content" className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* LEFT COLUMN (67%): Main News Stream */}
          <div className="lg:col-span-8 min-w-0">
            <div className="mb-6">
              <label htmlFor="brief-search" className="sr-only">
                {lang === "vi" ? "Tìm kiếm bản tin" : "Search briefing"}
              </label>
              <input
                id="brief-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  lang === "vi"
                    ? "Tìm tiêu đề, chuyên mục, nguồn tin…"
                    : "Search headline, category, or source…"
                }
                className="w-full min-h-[44px] px-3.5 text-[15px] rounded-md border"
                style={{
                  borderColor: "var(--line)",
                  background: "var(--surface)",
                  color: "var(--ink)",
                }}
              />
            </div>

            <h1 className="sr-only">
              {lang === "vi" ? "Bản tin vĩ mô Việt Nam" : "Vietnam Macro Briefing"}
            </h1>

            {/* Featured Hero Story */}
            {heroItem ? (() => {
              const title = lang === "vi" ? heroItem.title_vi : heroItem.title_en;
              const cat = resolveCategory(heroItem.storyline_slug, heroItem.title_vi || heroItem.title_en);
              const isTitleOnly = heroItem.evidence_level === "title_only";
              const soWhat = isTitleOnly
                ? lang === "vi"
                  ? "Chưa đủ dữ kiện"
                  : "Insufficient evidence (headline only)"
                : lang === "vi"
                  ? heroItem.so_what_vi || heroItem.vn_implication_vi
                  : heroItem.so_what_en || heroItem.vn_implication_en;
              const relTime = formatRelativeTime(heroItem.published_at, lang);

              return (
                <article
                  className="pb-6 mb-6 border-b grid grid-cols-1 md:grid-cols-12 gap-5 items-start"
                  style={{ borderColor: "var(--line)" }}
                >
                  <div className={heroItem.primary_image_url ? "md:col-span-7" : "md:col-span-12"}>
                    <div className="flex flex-wrap items-center gap-2 text-[13px] mb-2 tabular-nums">
                      <button
                        type="button"
                        onClick={() => setSelectedCategory(cat.id)}
                        className="font-bold uppercase tracking-wide hover:underline cursor-pointer"
                        style={{ color: "var(--accent)" }}
                      >
                        {lang === "vi" ? cat.vi : cat.en}
                      </button>
                      <span aria-hidden="true" style={{ color: "var(--muted)" }}>·</span>
                      <span style={{ color: "var(--muted)" }}>
                        {heroItem.primary_source_name}
                        {relTime ? ` — ${relTime}` : ""}
                      </span>
                    </div>

                    <h2 className="text-[24px] sm:text-[26px] leading-[1.3] font-bold mb-2.5">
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
                        className="text-[16px] leading-[1.65]"
                        style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}
                      >
                        {soWhat}
                      </p>
                    ) : null}
                  </div>

                  {heroItem.primary_image_url ? (
                    <Link
                      href={`/news/${encodeURIComponent(heroItem.id)}`}
                      className="md:col-span-5 block overflow-hidden rounded-[6px]"
                      style={{ background: "var(--surface)" }}
                      tabIndex={-1}
                      aria-hidden="true"
                    >
                      <NewsThumbnail
                        src={heroItem.primary_image_url}
                        alt=""
                        className="w-full aspect-[16/10] object-cover block"
                      />
                    </Link>
                  ) : null}
                </article>
              );
            })() : null}

            {/* News List */}
            {visible.length === 0 ? (
              <div className="py-12 border-t text-[15px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
                {lang === "vi"
                  ? "Chưa có tin nào trong chuyên mục này."
                  : "No stories in this category yet."}
              </div>
            ) : (
              <ul className="divide-y border-b" style={{ borderColor: "var(--line)" }}>
                {listItems.map((item) => {
                  const title = lang === "vi" ? item.title_vi : item.title_en;
                  const cat = resolveCategory(item.storyline_slug, item.title_vi || item.title_en);
                  const isTitleOnly = item.evidence_level === "title_only";
                  const soWhat = isTitleOnly
                    ? lang === "vi"
                      ? "Chưa đủ dữ kiện"
                      : "Insufficient evidence (headline only)"
                    : lang === "vi"
                      ? item.so_what_vi || item.vn_implication_vi
                      : item.so_what_en || item.vn_implication_en;
                  const relTime = formatRelativeTime(item.published_at, lang);
                  const hasImage = Boolean(item.primary_image_url);

                  return (
                    <li key={item.id} className="py-5 first:pt-0">
                      <article className="flex flex-col sm:flex-row gap-4 items-start">
                        {hasImage ? (
                          <Link
                            href={`/news/${encodeURIComponent(item.id)}`}
                            className="block shrink-0 w-full sm:w-[220px] overflow-hidden rounded-[6px]"
                            style={{ background: "var(--surface)" }}
                            tabIndex={-1}
                            aria-hidden="true"
                          >
                            <NewsThumbnail
                              src={item.primary_image_url}
                              alt=""
                              className="w-full aspect-[16/10] object-cover block"
                            />
                          </Link>
                        ) : null}

                        <div className="flex-1 min-w-0">
                          <h2 className="text-[19px] leading-[1.4] font-bold mb-1.5">
                            <Link
                              href={`/news/${encodeURIComponent(item.id)}`}
                              className="hover:underline inline-block min-h-[28px]"
                              style={{ color: "var(--ink)" }}
                            >
                              <span className="line-clamp-3">{title}</span>
                            </Link>
                          </h2>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] mb-2 tabular-nums">
                            <button
                              type="button"
                              onClick={() => setSelectedCategory(cat.id)}
                              className="font-semibold hover:underline cursor-pointer"
                              style={{ color: "var(--accent)" }}
                            >
                              {lang === "vi" ? cat.vi : cat.en}
                            </button>
                            <span aria-hidden="true" style={{ color: "var(--muted)" }}>·</span>
                            <span style={{ color: "var(--muted)" }}>
                              {item.primary_source_name}
                              {relTime ? ` — ${relTime}` : ""}
                            </span>
                          </div>

                          {soWhat ? (
                            <p
                              className="text-[15px] leading-[1.6]"
                              style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}
                            >
                              {soWhat}
                            </p>
                          ) : null}
                        </div>
                      </article>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* RIGHT COLUMN (33%): Macro Synthesis Sidebar */}
          <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-6">
            {/* 1. Siêu tóm tắt vĩ mô hôm nay */}
            {macroPulse.length > 0 ? (
              <section
                className="p-5 rounded-md border-l-3"
                style={{ background: "var(--surface)", borderColor: "var(--accent)" }}
              >
                <h2 className="text-[14px] font-bold uppercase tracking-wide mb-3" style={{ color: "var(--accent)" }}>
                  {lang === "vi" ? "Siêu tóm tắt hôm nay" : "Today in 60 seconds"}
                </h2>
                <ul className="space-y-3 text-[14px] leading-[1.55]">
                  {macroPulse.map((p) => (
                    <li key={p.id} className="border-b pb-2.5 last:border-0 last:pb-0" style={{ borderColor: "var(--line)" }}>
                      <Link href={`/news/${encodeURIComponent(p.id)}`} className="block hover:underline">
                        <span className="font-semibold mr-1.5" style={{ color: "var(--accent)" }}>
                          {p.catLabel}:
                        </span>
                        <span style={{ color: "var(--ink)" }}>{p.text}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* 2. Cần theo dõi tiếp */}
            {watchNextItems.length > 0 ? (
              <section
                className="p-5 rounded-md border"
                style={{ background: "var(--bg)", borderColor: "var(--line)" }}
              >
                <h2 className="text-[14px] font-bold uppercase tracking-wide mb-3" style={{ color: "var(--ink)" }}>
                  {lang === "vi" ? "Cần theo dõi tiếp" : "Watch next"}
                </h2>
                <ul className="list-disc pl-5 space-y-2 text-[14px] leading-[1.55]">
                  {watchNextItems.map((w, idx) => (
                    <li key={idx}>
                      <Link
                        href={`/news/${encodeURIComponent(w.id)}`}
                        className="hover:underline"
                        style={{ color: "var(--ink)" }}
                      >
                        {w.text}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {/* 3. Chủ đề đang nóng */}
            {storylines.length > 0 ? (
              <section
                className="p-5 rounded-md border"
                style={{ background: "var(--bg)", borderColor: "var(--line)" }}
              >
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-[14px] font-bold uppercase tracking-wide" style={{ color: "var(--ink)" }}>
                    {lang === "vi" ? "Chủ đề đang nóng" : "Active topics"}
                  </h2>
                  <Link
                    href="/storylines"
                    className="text-[13px] font-medium hover:underline"
                    style={{ color: "var(--accent)" }}
                  >
                    {lang === "vi" ? "Xem tất cả" : "View all"}
                  </Link>
                </div>
                <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
                  {storylines.slice(0, 5).map((s) => (
                    <li key={s.slug} className="py-2.5 first:pt-0 last:pb-0">
                      <Link
                        href={`/storylines/${encodeURIComponent(s.slug)}`}
                        className="block group"
                      >
                        <div className="text-[14px] font-bold group-hover:underline" style={{ color: "var(--ink)" }}>
                          {lang === "vi" ? s.title_vi : s.title_en}
                        </div>
                        <div className="text-[12px] tabular-nums mt-0.5" style={{ color: "var(--muted)" }}>
                          {lang === "vi"
                            ? `${s.event_count} sự kiện · ${s.last_event_at.slice(0, 10)}`
                            : `${s.event_count} events · ${s.last_event_at.slice(0, 10)}`}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </aside>
        </main>
      </div>
    </div>
  );
}
