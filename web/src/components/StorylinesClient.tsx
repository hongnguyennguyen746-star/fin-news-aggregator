"use client";

import Link from "next/link";
import type { StorylineSummary } from "@/lib/db";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

export function StorylinesClient({ storylines }: { storylines: StorylineSummary[] }) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();

  return (
    <div className="min-h-screen">
      <Masthead activeNav="storylines" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-8">
        <main id="main-content">
        <div className="mb-6">
          <h1 className="text-[28px] leading-[1.3] font-bold mb-1.5">
            {lang === "vi" ? "Chủ đề vĩ mô đang theo dõi" : "Tracked Macro Topics"}
          </h1>
          <p className="text-[15px]" style={{ color: "var(--muted)" }}>
            {lang === "vi"
              ? "Chỉ hiển thị các chủ đề đã có từ 2 sự kiện trở lên."
              : "Only topics with at least 2 logged events appear here."}
          </p>
        </div>

        {storylines.length === 0 ? (
          <div className="py-12 border-t text-[15px]" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
            {lang === "vi"
              ? "Chưa có chủ đề nào đủ 2 sự kiện."
              : "No topics have reached 2 events yet."}
          </div>
        ) : (
          <ul className="divide-y border-t border-b" style={{ borderColor: "var(--line)" }}>
            {storylines.map((s) => (
              <li key={s.slug} className="py-4">
                <Link href={`/storylines/${encodeURIComponent(s.slug)}`} className="block group min-h-[44px]">
                  <h2
                    className="text-[19px] leading-[1.4] font-bold group-hover:underline"
                    style={{ color: "var(--ink)" }}
                  >
                    {lang === "vi" ? s.title_vi : s.title_en}
                  </h2>
                  <p className="text-[13px] tabular-nums mt-1" style={{ color: "var(--muted)" }}>
                    {lang === "vi"
                      ? `${s.major_count} bước ngoặt · ${s.event_count} sự kiện · Cập nhật ${s.last_event_at.slice(0, 10)}`
                      : `${s.major_count} major · ${s.event_count} events · Updated ${s.last_event_at.slice(0, 10)}`}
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
