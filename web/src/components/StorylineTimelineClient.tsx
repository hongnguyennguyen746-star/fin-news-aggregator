"use client";

import Link from "next/link";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { ClusterRecord, StorylineSummary } from "@/lib/db";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

export function StorylineTimelineClient({
  storyline,
  events,
}: {
  storyline: StorylineSummary;
  events: ClusterRecord[];
}) {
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

      <Link
        href="/storylines"
        className="inline-flex items-center gap-1.5 text-xs font-semibold mb-4 hover:underline"
        style={{ color: "var(--accent)" }}
      >
        <ArrowLeft size={13} /> All Storylines
      </Link>

      <div className="border-b pb-4 mb-8" style={{ borderColor: "var(--line)" }}>
        <div className="text-xs font-mono font-semibold mb-1" style={{ color: "var(--accent)" }}>
          #{storyline.slug}
        </div>
        <h1 className="font-editorial text-3xl font-bold mb-2">
          {lang === "vi" ? storyline.title_vi : storyline.title_en}
        </h1>
        <p className="text-xs tabular-nums" style={{ color: "var(--muted)" }}>
          {storyline.major_count} major inflection point(s) · {storyline.event_count} total logged event(s)
        </p>
      </div>

      <ol className="relative border-l-2 pl-6 space-y-6" style={{ borderColor: "var(--line)" }}>
        {events.map((ev) => {
          const isMajor = ev.bucket === "daily_feed" || ev.is_inflection_point;
          const title = lang === "vi" ? ev.title_vi : ev.title_en;
          const bullets = lang === "vi" && ev.bullets_vi.length ? ev.bullets_vi : ev.bullets_en;
          const imp = lang === "vi" ? ev.vn_implication_vi : ev.vn_implication_en;

          return (
            <li key={ev.id} className="relative">
              <span
                className="absolute -left-[33px] top-1.5 w-3.5 h-3.5 rounded-full border-2"
                style={
                  isMajor
                    ? { background: "var(--accent)", borderColor: "var(--bg)" }
                    : { background: "var(--surface)", borderColor: "var(--muted)" }
                }
              />
              <div
                className="rounded-lg border p-4"
                style={{ borderColor: "var(--line)", background: "var(--surface)" }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="px-2 py-0.5 rounded font-semibold uppercase tracking-wide text-[11px]"
                      style={
                        isMajor
                          ? { background: "var(--good-bg)", color: "var(--good)" }
                          : { background: "var(--surface-alt)", color: "var(--muted)" }
                      }
                    >
                      {isMajor ? "Major Inflection" : "Background Update"}
                    </span>
                    <span className="font-mono" style={{ color: "var(--muted)" }}>
                      {(ev.published_at || ev.edition_date || "").slice(0, 16).replace("T", " ")}
                    </span>
                    <span className="font-semibold">{ev.primary_source_name}</span>
                    <span style={{ color: "var(--muted)" }}>
                      (T{ev.best_tier} · {ev.independent_source_count} indep.)
                    </span>
                  </div>
                  <span className="font-mono font-bold tabular-nums" style={{ color: "var(--accent)" }}>
                    {ev.total_score.toFixed(1)}
                  </span>
                </div>

                <h2 className="font-editorial text-lg font-bold leading-snug mb-1">
                  <a
                    href={ev.primary_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline inline-flex items-baseline gap-1.5"
                  >
                    <span>{title}</span>
                    <ExternalLink size={12} className="inline shrink-0 opacity-60" />
                  </a>
                </h2>

                {lang === "both" && ev.title_vi && ev.title_vi !== ev.title_en && (
                  <p className="text-xs mb-2" style={{ color: "var(--muted)" }}>
                    {ev.title_vi}
                  </p>
                )}

                {bullets.length > 0 && (
                  <ul className="list-disc pl-5 mt-2 space-y-1 text-sm">
                    {bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                )}

                {imp && (
                  <p className="mt-2 text-xs" style={{ color: "var(--muted)" }}>
                    <strong style={{ color: "var(--accent)" }}>VN Impact:</strong> {imp}
                  </p>
                )}

                {ev.reference_sources.length > 0 && (
                  <div className="mt-2 text-xs flex flex-wrap gap-2" style={{ color: "var(--muted)" }}>
                    <span>Sources:</span>
                    {ev.reference_sources.map((r, i) => (
                      <a
                        key={i}
                        href={r.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="underline"
                        style={{ color: "var(--accent)" }}
                      >
                        {r.source_name} (T{r.tier}
                        {r.paywall ? ", paywall" : ""})
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
