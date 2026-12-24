"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { ClusterRecord } from "@/lib/db";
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
  const [selectedSlug, setSelectedSlug] = useState("");

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clusters.filter((c) => {
      if (c.bucket !== "daily_feed") return false;
      if (selectedSlug && c.storyline_slug !== selectedSlug) return false;
      if (!q) return true;
      const hay = [
        c.title_vi,
        c.title_en,
        c.so_what_vi,
        c.so_what_en,
        c.primary_source_name,
        c.storyline_slug ? storylineLabels[c.storyline_slug]?.vi || "" : "",
        c.storyline_slug ? storylineLabels[c.storyline_slug]?.en || "" : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clusters, query, selectedSlug, storylineLabels]);

  const activeTopics = useMemo(() => {
    const set = new Set<string>();
    for (const c of clusters) {
      if (c.bucket === "daily_feed" && c.storyline_slug) {
        set.add(c.storyline_slug);
      }
    }
    return Array.from(set).filter((slug) => Boolean(storylineLabels[slug]));
  }, [clusters, storylineLabels]);

  return (
    <div className="max-w-[720px] mx-auto px-4 sm:px-5 py-6 sm:py-10">
      <Masthead activeNav="brief" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />

      <main id="main-content">
        <div className="mb-6 space-y-3">
          <div>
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
                  ? "Tìm tiêu đề, chủ đề, nguồn tin…"
                  : "Search headline, topic, or source…"
              }
              className="w-full min-h-[44px] px-3.5 text-[15px] rounded-md border"
              style={{
                borderColor: "var(--line)",
                background: "var(--surface)",
                color: "var(--ink)",
              }}
            />
          </div>

          {activeTopics.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedSlug("")}
                className="min-h-[36px] px-2.5 text-[13px] font-medium cursor-pointer border-b"
                style={{
                  color: selectedSlug === "" ? "var(--accent)" : "var(--muted)",
                  borderColor: selectedSlug === "" ? "var(--accent)" : "transparent",
                }}
              >
                {lang === "vi" ? "Tất cả" : "All"}
              </button>
              {activeTopics.map((slug) => {
                const label = lang === "vi" ? storylineLabels[slug].vi : storylineLabels[slug].en;
                const active = selectedSlug === slug;
                return (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => setSelectedSlug(active ? "" : slug)}
                    className="min-h-[36px] px-2.5 text-[13px] font-medium cursor-pointer border-b"
                    style={{
                      color: active ? "var(--accent)" : "var(--muted)",
                      borderColor: active ? "var(--accent)" : "transparent",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        <h1 className="sr-only">
          {lang === "vi" ? "Bản tin vĩ mô Việt Nam" : "Vietnam Macro Briefing"}
        </h1>

        {visible.length === 0 ? (
          <div className="py-12 border-t text-[15px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
            {lang === "vi"
              ? "Chưa có tin vĩ mô nào khớp bộ lọc hiện tại."
              : "No macro stories match your current filter."}
          </div>
        ) : (
          <ul className="divide-y border-t border-b" style={{ borderColor: "var(--line)" }}>
            {visible.map((item) => {
              const title = lang === "vi" ? item.title_vi : item.title_en;
              const topic = item.storyline_slug
                ? lang === "vi"
                  ? storylineLabels[item.storyline_slug]?.vi
                  : storylineLabels[item.storyline_slug]?.en
                : null;
              const isTitleOnly = item.evidence_level === "title_only";
              const soWhat = isTitleOnly
                ? lang === "vi"
                  ? "Chưa đủ dữ kiện"
                  : "Insufficient evidence (headline only)"
                : (lang === "vi" ? item.so_what_vi || item.vn_implication_vi : item.so_what_en || item.vn_implication_en);
              const relTime = formatRelativeTime(item.published_at, lang);

              return (
                <li key={item.id} className="py-5">
                  <article>
                    {topic ? (
                      <div className="text-[13px] font-medium mb-1.5" style={{ color: "var(--accent)" }}>
                        {topic}
                      </div>
                    ) : null}

                    <h2 className="text-[19px] leading-[1.4] font-bold mb-1.5">
                      <Link
                        href={`/news/${encodeURIComponent(item.id)}`}
                        className="hover:underline inline-block min-h-[28px]"
                        style={{ color: "var(--ink)" }}
                      >
                        <span className="line-clamp-3">{title}</span>
                      </Link>
                    </h2>

                    {soWhat ? (
                      <p className="text-[15px] leading-[1.6] mb-2" style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}>
                        {soWhat}
                      </p>
                    ) : null}

                    <div className="text-[13px] tabular-nums" style={{ color: "var(--muted)" }}>
                      <span>{item.primary_source_name}</span>
                      {relTime ? <span>{`, ${relTime}`}</span> : null}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
