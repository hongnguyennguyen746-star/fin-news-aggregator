"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ClusterRecord, StorylineSummary } from "@/lib/db";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

export function StorylineTimelineClient({
  storyline,
  events,
}: {
  storyline: StorylineSummary;
  events: ClusterRecord[];
}) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();

  return (
    <div className="min-h-screen">
      <Masthead activeNav="storylines" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-8">
        <main id="main-content">
        <Link
          href="/storylines"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-[14px] font-medium mb-4 hover:underline"
          style={{ color: "var(--accent)" }}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {lang === "vi" ? "Tất cả chủ đề" : "All topics"}
        </Link>

        <div className="pb-5 mb-6 border-b" style={{ borderColor: "var(--line)" }}>
          <h1 className="text-[28px] leading-[1.3] font-bold mb-1.5">
            {lang === "vi" ? storyline.title_vi : storyline.title_en}
          </h1>
          <p className="text-[13px] tabular-nums" style={{ color: "var(--muted)" }}>
            {lang === "vi"
              ? `${storyline.major_count} bước ngoặt · ${storyline.event_count} sự kiện`
              : `${storyline.major_count} major · ${storyline.event_count} events`}
          </p>
        </div>

        <ol className="divide-y border-b" style={{ borderColor: "var(--line)" }}>
          {events.map((ev) => {
            const isMajor = ev.bucket === "daily_feed" || ev.is_inflection_point;
            const title = lang === "vi" ? ev.title_vi : ev.title_en;
            const isTitleOnly = ev.evidence_level === "title_only";
            const soWhat = isTitleOnly
              ? lang === "vi"
                ? "Chưa đủ dữ kiện"
                : "Insufficient evidence"
              : lang === "vi"
                ? ev.so_what_vi || ev.vn_implication_vi
                : ev.so_what_en || ev.vn_implication_en;

            return (
              <li key={ev.id} className="py-5">
                <div className="flex flex-wrap items-center gap-2 text-[13px] mb-1.5">
                  <span
                    className="font-semibold"
                    style={{ color: isMajor ? "var(--accent)" : "var(--muted)" }}
                  >
                    {isMajor
                      ? lang === "vi"
                        ? "Bước ngoặt"
                        : "Major shift"
                      : lang === "vi"
                        ? "Cập nhật"
                        : "Update"}
                  </span>
                  <span style={{ color: "var(--muted)" }}>·</span>
                  <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                    {(ev.published_at || ev.edition_date || "").slice(0, 10)}
                  </span>
                  <span style={{ color: "var(--muted)" }}>·</span>
                  <span style={{ color: "var(--muted)" }}>{ev.primary_source_name}</span>
                </div>

                <h2 className="text-[19px] leading-[1.4] font-bold mb-1">
                  <Link
                    href={`/news/${encodeURIComponent(ev.id)}`}
                    className="hover:underline"
                    style={{ color: "var(--ink)" }}
                  >
                    {title}
                  </Link>
                </h2>

                {soWhat ? (
                  <p className="text-[15px] leading-[1.6]" style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}>
                    {soWhat}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ol>
        </main>
      </div>
    </div>
  );
}
