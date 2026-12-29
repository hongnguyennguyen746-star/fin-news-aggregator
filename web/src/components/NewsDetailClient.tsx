"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import type { ClusterRecord } from "@/lib/db";
import { resolveCategory } from "@/lib/categories";
import { formatDisplayDateTime } from "@/lib/format";
import { NewsThumbnail } from "./NewsThumbnail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";
import { TransmissionChain } from "./TransmissionChain";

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
  const deep = isTitleOnly ? null : item.deep_analysis;
  const ratios = deep ? (lang === "vi" ? deep.ratios_vi : deep.ratios_en) : [];
  const counters = deep ? (lang === "vi" ? deep.counter_vi : deep.counter_en) : [];
  const falsifiers = deep ? (lang === "vi" ? deep.falsifier_vi : deep.falsifier_en) : [];
  const relatedSources = deep?.related_sources || [];
  const conf = CONFIDENCE_LABEL[item.confidence] || CONFIDENCE_LABEL.low;

  const hasInference =
    !isTitleOnly &&
    (transmission.length > 0 || winners.length > 0 || losers.length > 0 || counters.length > 0);

  return (
    <div className="min-h-screen" style={{ background: "var(--bg)" }}>
      <div
        className="reading-progress-bar"
        style={{ transform: `scaleX(${progress})` }}
        aria-hidden="true"
      />
      <Masthead activeNav="brief" lang={lang} onLangChange={updateLang} onToggleTheme={toggleTheme} />
      <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-7">
        <main id="main-content">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 min-h-[40px] text-[14px] font-semibold mb-4 hover:underline"
          style={{ color: "var(--accent)" }}
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {lang === "vi" ? "Quay lại bản tin" : "Back to briefing"}
        </Link>

        <article className="pt-2">
          <div className="flex flex-wrap items-center gap-2 mb-3 text-[12px] font-semibold">
            <span className="cat-kicker">{lang === "vi" ? cat.vi : cat.en}</span>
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

          <h1 className="font-editorial text-[30px] sm:text-[34px] leading-[1.2] tracking-[-0.02em] font-bold mb-3" style={{ color: "var(--ink)" }}>
            {title}
          </h1>

          <p className="text-[13px] tabular-nums mb-5 pb-4 border-b" style={{ color: "var(--muted)", borderColor: "var(--line)" }}>
            {item.primary_source_name}
            {item.published_at ? ` · ${formatDisplayDateTime(item.published_at, lang)}` : ""}
          </p>

          {item.primary_image_url ? (
            <div className="mb-6 overflow-clip" style={{ background: "var(--surface-subtle)" }}>
              <NewsThumbnail
                src={item.primary_image_url}
                alt={title}
                className="w-full max-h-[400px] object-cover object-top block"
              />
            </div>
          ) : null}

          {/* 1. Vậy thì sao */}
          <section className="mb-7 p-4 border-l-2" style={{ background: "var(--surface-subtle)", borderColor: "var(--accent)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--accent)" }}>
                {lang === "vi" ? "Vậy thì sao" : "So what"}
              </h2>
              {deep ? (
                <span className="text-[11.5px] font-medium tabular-nums" style={{ color: "var(--muted)" }}>
                  {deep.evidence_used === "full_text"
                    ? lang === "vi"
                      ? `Toàn văn bài gốc (${deep.source_chars.toLocaleString("en-US")} ký tự)${relatedSources.length > 0 ? ` + ${relatedSources.length} bài đối chiếu` : ""}`
                      : `Full text (${deep.source_chars.toLocaleString("en-US")} chars)${relatedSources.length > 0 ? ` + ${relatedSources.length} related` : ""}`
                    : lang === "vi"
                      ? `Tóm tắt RSS${relatedSources.length > 0 ? ` + ${relatedSources.length} bài đối chiếu` : ""}`
                      : `RSS snippet${relatedSources.length > 0 ? ` + ${relatedSources.length} related` : ""}`}
                </span>
              ) : null}
            </div>
            <p className="text-[16px] leading-[1.65]" style={{ color: isTitleOnly ? "var(--muted)" : "var(--ink)" }}>
              {soWhat || (lang === "vi" ? "Chưa đủ dữ kiện" : "Insufficient evidence.")}
            </p>
          </section>

          {/* 2. Dữ kiện & Tự tính từ dữ kiện */}
          {displayedFacts.length > 0 ? (
            <section className="mb-7">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                <h2 className="text-[16px] font-bold uppercase tracking-[0.03em]">
                  {lang === "vi" ? "Dữ kiện bài báo" : "Reported facts"}
                </h2>
                <span className="text-[12px]" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? "Trích trực tiếp từ nguồn" : "Directly from sources"}
                </span>
              </div>
              <ul className="list-disc pl-5 space-y-1.5 text-[15.5px] leading-[1.65]">
                {displayedFacts.map((f, idx) => (
                  <li key={idx}>{f}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {ratios.length > 0 ? (
            <section className="mb-7 pt-5 border-t" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5">
                <h2 className="text-[16px] font-bold uppercase tracking-[0.03em]">
                  {lang === "vi" ? "Tự tính từ dữ kiện" : "Derived ratios"}
                </h2>
                <span className="text-[12px]" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? "Đối chiếu quy mô & nền so sánh" : "Scale & base-effect checks"}
                </span>
              </div>
              <ul className="space-y-2 text-[15.5px] leading-[1.6] tabular-nums">
                {ratios.map((r, idx) => (
                  <li key={idx} className="pl-3 border-l-2" style={{ borderColor: "var(--line-strong)" }}>
                    {r}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {/* 3. Giả thuyết & Phản biện */}
          {hasInference ? (
            <section className="mb-7 pt-5 border-t" style={{ borderColor: "var(--line)" }}>
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
                <h2 className="text-[16px] font-bold uppercase tracking-[0.03em]">
                  {lang === "vi" ? "Giả thuyết & phản biện" : "Inference & counter-view"}
                </h2>
                <span className="text-[12px] font-medium" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? `Suy luận AI · ${conf.vi}` : `AI inference · ${conf.en}`}
                </span>
              </div>

              {!isTitleOnly && item.transmission_chain && item.transmission_chain.length > 0 ? (
                <div className="mb-4">
                  <TransmissionChain
                    steps={item.transmission_chain}
                    lang={lang}
                    onNavy={false}
                    sourceName={item.primary_source_name}
                  />
                </div>
              ) : null}

              {transmission.length > 0 ? (
                <ul className="space-y-2 mb-4 text-[15.5px] leading-[1.65]">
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
                      <div className="text-[12.5px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--positive)" }}>
                        {lang === "vi" ? "Tích cực (Nhóm hưởng lợi)" : "Positive (Potential winners)"}
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-[14.5px] leading-[1.55]">
                        {winners.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {losers.length > 0 ? (
                    <div>
                      <div className="text-[12.5px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--negative)" }}>
                        {lang === "vi" ? "Tiêu cực (Nhóm chịu áp lực)" : "Negative (Potential pressures)"}
                      </div>
                      <ul className="list-disc pl-5 space-y-1 text-[14.5px] leading-[1.55]">
                        {losers.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {counters.length > 0 ? (
                <div className="mt-5 pt-4 border-t" style={{ borderColor: "var(--line)" }}>
                  <div className="text-[12.5px] font-bold uppercase tracking-wide mb-1.5" style={{ color: "var(--muted)" }}>
                    {lang === "vi" ? "Giới hạn & góc nhìn phản biện" : "Caveats & counter-arguments"}
                  </div>
                  <ul className="list-disc pl-5 space-y-1.5 text-[15px] leading-[1.6]">
                    {counters.map((c, idx) => (
                      <li key={idx}>{c}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* 4. Theo dõi & Ngưỡng kiểm chứng */}
          {watchNext.length > 0 || falsifiers.length > 0 ? (
            <section className="mb-7 pt-5 border-t" style={{ borderColor: "var(--line)" }}>
              <h2 className="text-[16px] font-bold uppercase tracking-[0.03em] mb-2.5">
                {lang === "vi" ? "Theo dõi & ngưỡng kiểm chứng" : "Watch next & checkpoints"}
              </h2>
              {watchNext.length > 0 ? (
                <ul className="list-disc pl-5 space-y-1.5 text-[15.5px] leading-[1.65]">
                  {watchNext.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              ) : null}
              {falsifiers.length > 0 ? (
                <div className="mt-3 p-3 text-[14.5px] leading-[1.6]" style={{ background: "var(--surface)" }}>
                  <span className="font-bold mr-1.5" style={{ color: "var(--accent)" }}>
                    {lang === "vi" ? "Ngưỡng kiểm chứng:" : "Falsifier:"}
                  </span>
                  {falsifiers.join(" ")}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* 5. Nguồn và bài đối chiếu */}
          <section className="pt-5 border-t" style={{ borderColor: "var(--line)" }}>
            <h2 className="text-[14px] font-bold uppercase tracking-[0.04em] mb-2.5">
              {lang === "vi" ? "Nguồn & bài đối chiếu" : "Sources & cross-checks"}
            </h2>
            <ul className="space-y-2 text-[14.5px]">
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
              {relatedSources.map((rel, idx) => (
                <li key={`rel-${idx}`}>
                  <a
                    href={rel.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 hover:underline min-h-[36px]"
                    style={{ color: "var(--muted)" }}
                  >
                    <span>
                      {lang === "vi" ? "Đối chiếu:" : "Related:"}{" "}
                      <strong style={{ color: "var(--ink)" }}>{rel.source_name}</strong> — {rel.title}
                    </span>
                    <ExternalLink size={13} className="shrink-0" aria-hidden="true" />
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
