"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ClusterRecord } from "@/lib/db";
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
}: {
  clusters: ClusterRecord[];
  storylineLabels: Record<string, { vi: string; en: string }>;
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

  return (
    <div className="min-h-screen">
      {/* Top Category Taskbar (full-bleed, horizontally scrollable on mobile) */}
      <nav
        aria-label={lang === "vi" ? "Chuyên mục" : "Categories"}
        className="w-full border-b"
        style={{ background: "var(--surface)", borderColor: "var(--line)" }}
      >
        <div className="max-w-[780px] mx-auto px-4 sm:px-5 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={active}
                className="shrink-0 min-h-[44px] px-3 text-[13px] tracking-wide uppercase whitespace-nowrap border-b-2 cursor-pointer transition-colors"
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

      <div className="max-w-[780px] mx-auto px-4 sm:px-5 py-6 sm:py-8">
        <Masthead activeNav="brief" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />

        <main id="main-content">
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

          {visible.length === 0 ? (
            <div className="py-12 border-t text-[15px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
              {lang === "vi"
                ? "Chưa có tin nào trong chuyên mục này."
                : "No stories in this category yet."}
            </div>
          ) : (
            <ul className="divide-y border-t border-b" style={{ borderColor: "var(--line)" }}>
              {visible.map((item) => {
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
                  <li key={item.id} className="py-5">
                    <article className="flex flex-col sm:flex-row gap-4 items-start">
                      {hasImage ? (
                        <Link
                          href={`/news/${encodeURIComponent(item.id)}`}
                          className="block shrink-0 w-full sm:w-[210px] overflow-hidden rounded-[6px]"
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
                          <span aria-hidden="true" style={{ color: "var(--muted)" }}>
                            ·
                          </span>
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
        </main>
      </div>
    </div>
  );
}
