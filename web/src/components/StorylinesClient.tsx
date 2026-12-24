"use client";

import Link from "next/link";
import { ArrowRight, Layers } from "lucide-react";
import type { StorylineSummary } from "@/lib/db";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

export function StorylinesClient({ storylines }: { storylines: StorylineSummary[] }) {
  const { lang, updateLang, dark, toggleDark } = useLangAndTheme();

  return (
    <div className="max-w-4xl mx-auto px-5 py-8">
      <Masthead
        activeNav="storylines"
        lang={lang}
        onLangChange={updateLang}
        dark={dark}
        onToggleDark={toggleDark}
      />

      <div className="mb-6">
        <h1 className="font-editorial text-2xl font-bold mb-1">Active Macro &amp; Market Storylines</h1>
        <p className="text-sm" style={{ color: "var(--muted)" }}>
          Long-running financial themes tracked chronologically. Major inflection points surface to Daily Brief;
          background updates archive quietly inside each timeline.
        </p>
      </div>

      {storylines.length === 0 ? (
        <div
          className="rounded-lg border border-dashed p-10 text-center text-sm"
          style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--muted)" }}
        >
          No published storylines yet.
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {storylines.map((s) => (
            <Link
              key={s.slug}
              href={`/storylines/${encodeURIComponent(s.slug)}`}
              className="block rounded-lg border p-4 transition-colors hover:opacity-90"
              style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            >
              <div className="flex items-center justify-between text-xs mb-1.5" style={{ color: "var(--accent)" }}>
                <span className="inline-flex items-center gap-1 font-mono font-semibold">
                  <Layers size={12} />#{s.slug}
                </span>
                <ArrowRight size={14} />
              </div>
              <h2 className="font-editorial text-lg font-bold leading-snug mb-1">
                {lang === "vi" ? s.title_vi : s.title_en}
              </h2>
              <div className="flex items-center gap-3 text-xs tabular-nums" style={{ color: "var(--muted)" }}>
                <span>{s.major_count} major</span>
                <span>·</span>
                <span>{s.event_count} total events</span>
                <span>·</span>
                <span>Updated {s.last_event_at.slice(0, 10)}</span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
