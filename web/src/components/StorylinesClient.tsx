"use client";

import Link from "next/link";
import type { StorylineSummary } from "@/lib/db";
import { formatDisplayDate } from "@/lib/format";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

export function StorylinesClient({ storylines }: { storylines: StorylineSummary[] }) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <Masthead activeNav="storylines" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-8">
        <main id="main-content">
          <div className="pb-5 mb-6 border-b-2" style={{ borderColor: "var(--line-strong)" }}>
            <h1 className="font-editorial text-[30px] sm:text-[34px] leading-[1.2] tracking-[-0.02em] font-bold mb-1.5" style={{ color: "var(--ink)" }}>
              {lang === "vi" ? "Chủ đề vĩ mô đang theo dõi" : "Tracked Macro Topics"}
            </h1>
            <p className="text-[14.5px]" style={{ color: "var(--muted)" }}>
              {lang === "vi"
                ? "Chỉ hiển thị các chủ đề đã có từ 2 sự kiện trở lên."
                : "Only topics with at least 2 logged events appear here."}
            </p>
          </div>

          {storylines.length === 0 ? (
            <div className="py-12 text-[15px]" style={{ color: "var(--muted)" }}>
              {lang === "vi"
                ? "Chưa có chủ đề nào đủ 2 sự kiện."
                : "No topics have reached 2 events yet."}
            </div>
          ) : (
            <ul className="divide-y border-b" style={{ borderColor: "var(--line)" }}>
              {storylines.map((s) => (
                <li key={s.slug} className="editorial-card py-4">
                  <Link href={`/storylines/${encodeURIComponent(s.slug)}`} className="block group min-h-[44px]">
                    <h2 className="font-editorial text-[20px] leading-[1.3] font-bold">
                      <span className="headline-reveal" style={{ color: "var(--ink)" }}>
                        {lang === "vi" ? s.title_vi : s.title_en}
                      </span>
                    </h2>
                    <p className="text-[13px] tabular-nums mt-1.5" style={{ color: "var(--muted)" }}>
                      {lang === "vi"
                        ? `${s.major_count} bước ngoặt · ${s.event_count} sự kiện · Cập nhật ${formatDisplayDate(s.last_event_at, lang)}`
                        : `${s.major_count} major · ${s.event_count} events · Updated ${formatDisplayDate(s.last_event_at, lang)}`}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </main>
      </div>
    </div>
  );
}
