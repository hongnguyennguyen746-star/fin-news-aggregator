"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { ClusterRecord, StorylineSummary } from "@/lib/db";
import { formatDisplayDate } from "@/lib/format";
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
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <Masthead activeNav="storylines" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-8">
        <main id="main-content">
          <Link
            href="/storylines"
            className="inline-flex items-center gap-1.5 min-h-[40px] text-[14px] font-semibold mb-4 hover:underline"
            style={{ color: "var(--accent)" }}
          >
            <ArrowLeft size={15} aria-hidden="true" />
            {lang === "vi" ? "Tất cả chủ đề" : "All topics"}
          </Link>

          <div className="pb-5 mb-6 border-b-2" style={{ borderColor: "var(--line-strong)" }}>
            <h1 className="font-editorial text-[30px] sm:text-[34px] leading-[1.2] tracking-[-0.02em] font-bold mb-1.5" style={{ color: "var(--ink)" }}>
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
                <li key={ev.id} className="editorial-card py-5">
                  <div className="flex flex-wrap items-center gap-2 text-[11.5px] mb-1.5">
                    <span
                      className="font-bold uppercase tracking-[0.07em]"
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
                      {formatDisplayDate(ev.published_at || ev.edition_date, lang)}
                    </span>
                    <span style={{ color: "var(--muted)" }}>·</span>
                    <span style={{ color: "var(--muted)" }}>{ev.primary_source_name}</span>
                  </div>

                  <h2 className="font-editorial text-[20px] leading-[1.3] font-bold mb-1.5">
                    <Link
                      href={`/news/${encodeURIComponent(ev.id)}`}
                      className="headline-reveal"
                      style={{ color: "var(--ink)" }}
                    >
                      {title}
                    </Link>
                  </h2>

                  {soWhat ? (
                    <p className="text-[14.5px] leading-[1.6]" style={{ color: "var(--muted)" }}>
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
