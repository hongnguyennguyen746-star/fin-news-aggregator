"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { ClusterRecord } from "@/lib/db";
import { resolveCategory } from "@/lib/categories";
import { NewsThumbnail } from "./NewsThumbnail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

const CONFIDENCE_LABEL: Record<string, { vi: string; en: string }> = {
  low: { vi: "Độ chắc chắn: Thấp", en: "Confidence: Low" },
  medium: { vi: "Độ chắc chắn: Trung bình", en: "Confidence: Medium" },
  high: { vi: "Độ chắc chắn: Cao", en: "Confidence: High" },
};

export function NewsDetailClient({
  item,
  topicLabel,
}: {
  item: ClusterRecord;
  topicLabel: { vi: string; en: string } | null;
}) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);
  const isTitleOnly = item.evidence_level === "title_only";
  const cat = resolveCategory(item.storyline_slug, item.title_vi || item.title_en);
  const title = lang === "vi" ? item.title_vi : item.title_en;
  const soWhat = isTitleOnly
    ? lang === "vi"
      ? "Chưa đủ dữ kiện"
      : "Insufficient evidence (headline only)"
    : lang === "vi"
      ? item.so_what_vi || item.vn_implication_vi
      : item.so_what_en || item.vn_implication_en;
  const facts = isTitleOnly ? [] : (lang === "vi" ? item.facts_vi : item.facts_en);
  const fallbackFacts = isTitleOnly ? [] : (lang === "vi" ? item.bullets_vi : item.bullets_en);
  const displayedFacts = facts.length > 0 ? facts : fallbackFacts;
  const transmission = isTitleOnly ? [] : (lang === "vi" ? item.transmission_vi : item.transmission_en);
  const winners = isTitleOnly ? [] : (lang === "vi" ? item.winners_vi : item.winners_en);
  const losers = isTitleOnly ? [] : (lang === "vi" ? item.losers_vi : item.losers_en);
  const watchNext = isTitleOnly ? [] : (lang === "vi" ? item.watch_next_vi : item.watch_next_en);
  const conf = CONFIDENCE_LABEL[item.confidence] || CONFIDENCE_LABEL.low;

  const hasInference =
    !isTitleOnly && (transmission.length > 0 || winners.length > 0 || losers.length > 0);

  return (
    <div className="min-h-screen">
      <div
        className="reading-progress-bar"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <Masthead activeNav="brief" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[740px] mx-auto px-4 sm:px-6 py-8">
        <main id="main-content">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-[14px] font-medium mb-4 hover:underline"
          style={{ color: "var(--accent)" }}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {lang === "vi" ? "Quay lại bản tin" : "Back to briefing"}
        </Link>

        <article>
          <div className="flex flex-wrap items-center gap-2 mb-2 text-[13px] font-semibold">
            <span style={{ color: "var(--accent)" }}>{lang === "vi" ? cat.vi : cat.en}</span>
            {topicLabel && item.storyline_slug ? (
              <>
                <span aria-hidden="true" style={{ color: "var(--muted)" }}>·</span>
                <Link
                  href={`/storylines/${encodeURIComponent(item.storyline_slug)}`}
                  className="font-medium hover:underline"
                  style={{ color: "var(--muted)" }}
                >
                  {lang === "vi" ? topicLabel.vi : topicLabel.en}
                </Link>
              </>
            ) : null}
          </div>

          <h1 className="text-[28px] leading-[1.3] font-bold mb-3" style={{ color: "var(--ink)" }}>
            {title}
          </h1>

          <p className="text-[13px] tabular-nums mb-5 pb-4 border-b" style={{ color: "var(--muted)", borderColor: "var(--line)" }}>
            {item.primary_source_name}
            {item.published_at ? ` · ${item.published_at.slice(0, 16).replace("T", " ")}` : ""}
          </p>

          {item.primary_image_url ? (
            <div className="mb-6 overflow-hidden">
              <NewsThumbnail
                src={item.primary_image_url}
                alt={title}
                className="w-full max-h-[400px] object-cover block"
              />
            </div>
          ) : null}

          {/* 1. Vậy thì sao */}
          <section className="mb-7 p-4 rounded-md" style={{ background: "var(--surface)" }}>
            <h2 className="text-[13px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--accent)" }}>
              {lang === "vi" ? "Vậy thì sao" : "So what"}
            </h2>
            <p className="text-[16px] leading-[1.65]" style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}>
              {soWhat || (lang === "vi" ? "Chưa đủ dữ kiện" : "Insufficient evidence.")}
            </p>
          </section>

          {/* 2. Sự kiện */}
          {displayedFacts.length > 0 ? (
            <section className="mb-7">
              <h2 className="text-[17px] font-bold mb-2.5">
                {lang === "vi" ? "Sự kiện chính" : "Key facts"}
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[16px] leading-[1.65]">
                {displayedFacts.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 3. Suy luận */}
          {hasInference ? (
            <section className="mb-7 pt-5 border-t" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-[17px] font-bold">
                  {lang === "vi" ? "AI suy luận" : "AI inference"}
                </h2>
                <span className="text-[13px] font-medium" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? conf.vi : conf.en}
                </span>
              </div>

              {transmission.length > 0 ? (
                <ul className="space-y-2 mb-4 text-[16px] leading-[1.65]">
                  {transmission.map((step, idx) => (
                    <li key={idx} className="pl-3 border-l-2" style={{ borderColor: "var(--accent)" }}>
                      {step}
                    </li>
                  ))}
                </ul>
              ) : null}

              {winners.length > 0 || losers.length > 0 ? (
                <div className="grid gap-4 sm:grid-cols-2 mt-4">
                  {winners.length > 0 ? (
                    <div>
                      <div className="text-[13px] font-bold mb-1.5" style={{ color: "var(--positive)" }}>
                        {lang === "vi" ? "Tích cực (Nhóm hưởng lợi)" : "Positive (Potential winners)"}
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-[15px]">
                        {winners.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {losers.length > 0 ? (
                    <div>
                      <div className="text-[13px] font-bold mb-1.5" style={{ color: "var(--negative)" }}>
                        {lang === "vi" ? "Tiêu cực (Nhóm chịu áp lực)" : "Negative (Potential pressures)"}
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-[15px]">
                        {losers.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* 4. Theo dõi tiếp */}
          {watchNext.length > 0 ? (
            <section className="mb-7 pt-5 border-t" style={{ borderColor: "var(--line)" }}>
              <h2 className="text-[17px] font-bold mb-2.5">
                {lang === "vi" ? "Theo dõi tiếp" : "Watch next"}
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-[16px] leading-[1.65]">
                {watchNext.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 5. Nguồn và link gốc */}
          <section className="pt-5 border-t" style={{ borderColor: "var(--line)" }}>
            <h2 className="text-[15px] font-bold mb-2.5">
              {lang === "vi" ? "Nguồn và link gốc" : "Sources"}
            </h2>
            <ul className="space-y-2 text-[15px]">
              <li>
                <a
                  href={item.primary_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium hover:underline min-h-[36px]"
                  style={{ color: "var(--accent)" }}
                >
                  <span>{item.primary_source_name}</span>
                  <ExternalLink size={14} aria-hidden="true" />
                </a>
              </li>
              {item.reference_sources.map((ref, idx) => (
                <li key={idx}>
                  <a
                    href={ref.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:underline min-h-[36px]"
                    style={{ color: "var(--muted)" }}
                  >
                    <span>
                      {ref.source_name}
                      {ref.paywall ? (lang === "vi" ? " (trả phí)" : " (paywall)") : ""}
                    </span>
                    <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </article>
      </main>
      </div>
    </div>
  );
}
