"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { ArrowUpRight, FileText, Pin } from "lucide-react";
import type { ReportRecord } from "@/lib/db";
import { formatDisplayDate } from "@/lib/format";
import { NewsThumbnail } from "./NewsThumbnail";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

type SourceFilter = "all" | "vn_brokerage" | "substack";
type TopicFilter = "all" | ReportRecord["topic_tag"];

const TOPIC_LABELS: Record<TopicFilter, { vi: string; en: string }> = {
  all: { vi: "Tất cả chủ đề", en: "All topics" },
  macro: { vi: "Vĩ mô", en: "Macro" },
  banking: { vi: "Ngân hàng & Tiền tệ", en: "Banking & Rates" },
  fiscal: { vi: "Tài chính công", en: "Fiscal" },
  trade: { vi: "Thương mại & FDI", en: "Trade & Tariffs" },
  markets: { vi: "Chiến lược thị trường", en: "Market Strategy" },
  global: { vi: "Vĩ mô quốc tế", en: "Global Macro" },
};

function ReportVisual({
  report,
  lang,
  priority = false,
  aspectClass = "aspect-[16/10]",
}: {
  report: ReportRecord;
  lang: "vi" | "en";
  priority?: boolean;
  aspectClass?: string;
}) {
  if (report.image_url) {
    return (
      <div
        className={`thumb-frame relative w-full ${aspectClass} overflow-clip border`}
        style={{ background: "var(--surface-subtle)", borderColor: "var(--line)" }}
      >
        <NewsThumbnail
          src={report.image_url}
          alt=""
          priority={priority}
          className="thumb-zoom w-full h-full object-cover object-top block"
        />
      </div>
    );
  }

  const topicLabel = TOPIC_LABELS[report.topic_tag] || TOPIC_LABELS.macro;
  return (
    <div
      className={`relative w-full ${aspectClass} p-4 flex flex-col justify-between border`}
      style={{ background: "var(--surface-subtle)", borderColor: "var(--line)" }}
      aria-hidden="true"
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="text-[11px] font-bold uppercase tracking-[0.09em]"
          style={{ color: "var(--accent)" }}
        >
          {report.author_or_firm}
        </span>
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: "var(--muted)" }}
        >
          {report.pdf_url ? "PDF" : report.source_type === "vn_brokerage" ? "REPORT" : "CHART"}
        </span>
      </div>
      <div>
        <div
          className="w-8 h-[2px] mb-2"
          style={{ background: "var(--accent)" }}
        />
        <div
          className="font-editorial text-[14px] font-bold leading-snug line-clamp-2"
          style={{ color: "var(--ink)" }}
        >
          {lang === "vi" ? topicLabel.vi : topicLabel.en}
        </div>
      </div>
    </div>
  );
}

export function ReportsClient({ reports }: { reports: ReportRecord[] }) {
  const { lang, updateLang, toggleTheme } = useLangAndTheme();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [topicFilter, setTopicFilter] = useState<TopicFilter>("all");
  const [query, setQuery] = useState("");
  const [tabSwitchCount, setTabSwitchCount] = useState(0);

  const staggerCls = tabSwitchCount > 0 ? "stagger-item" : "";
  const staggerStyle = (idx: number): CSSProperties =>
    tabSwitchCount > 0 ? ({ "--stagger-i": Math.min(idx, 4) } as CSSProperties) : {};

  const counts = useMemo(() => {
    let vn = 0;
    let sub = 0;
    for (const r of reports) {
      if (r.source_type === "vn_brokerage") vn += 1;
      else sub += 1;
    }
    return { all: reports.length, vn_brokerage: vn, substack: sub };
  }, [reports]);

  const availableTopics = useMemo(() => {
    const present = new Set<ReportRecord["topic_tag"]>();
    for (const r of reports) {
      if (sourceFilter === "all" || r.source_type === sourceFilter) {
        present.add(r.topic_tag);
      }
    }
    const ordered: TopicFilter[] = ["all"];
    for (const k of ["macro", "banking", "fiscal", "trade", "markets", "global"] as const) {
      if (present.has(k)) ordered.push(k);
    }
    return ordered;
  }, [reports, sourceFilter]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reports.filter((r) => {
      if (sourceFilter !== "all" && r.source_type !== sourceFilter) return false;
      if (topicFilter !== "all" && r.topic_tag !== topicFilter) return false;
      if (!q) return true;
      const hay = [
        r.author_or_firm,
        r.title_vi,
        r.title_en,
        r.summary_vi,
        r.summary_en,
        ...r.takeaways_vi,
        ...r.takeaways_en,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [reports, sourceFilter, topicFilter, query]);

  const leadReport = filtered[0] || null;
  const restReports = filtered.slice(1);

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "var(--bg)" }}>
      <Masthead
        activeNav="reports"
        lang={lang}
        onLangChange={updateLang}
        onToggleTheme={toggleTheme}
        searchQuery={query}
        onSearchChange={setQuery}
      />

      <main id="main-content" className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
        {/* Editorial Section Header */}
        <div className="pb-5 mb-5 border-b-2" style={{ borderColor: "var(--line-strong)" }}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="max-w-3xl">
              <div className="cat-kicker mb-1.5">
                {lang === "vi" ? "Nghiên cứu & Biểu đồ công khai" : "Public Research & Macro Charts"}
              </div>
              <h1
                className="font-editorial text-[28px] sm:text-[36px] leading-[1.16] tracking-[-0.02em] font-bold"
                style={{ color: "var(--ink)" }}
              >
                {lang === "vi"
                  ? "Phân tích chuyên sâu: Báo cáo CTCK & Substack Vĩ mô"
                  : "Deep Research: Brokerage Reports & Macro Substacks"}
              </h1>
              <p className="text-[14.5px] mt-1.5" style={{ color: "var(--muted)" }}>
                {lang === "vi"
                  ? "Chọn lọc báo cáo vĩ mô, chiến lược từ các công ty chứng khoán Việt Nam (TCBS, SSI, MBS, BSC, KIS…) và các cây viết vĩ mô quốc tế có biểu đồ kiểm chứng."
                  : "Curated macro and strategy reports from Vietnam securities firms alongside chart-driven global macro essays."}
              </p>
            </div>

            {/* Source Group Tabs (min 44px touch target) */}
            <div
              role="tablist"
              aria-label={lang === "vi" ? "Nhóm nguồn phân tích" : "Research source groups"}
              className="flex flex-wrap items-center border"
              style={{ borderColor: "var(--line)", background: "var(--surface)" }}
            >
              {(
                [
                  ["all", lang === "vi" ? "Tất cả" : "All", counts.all],
                  ["vn_brokerage", lang === "vi" ? "CTCK Việt Nam" : "VN Brokerages", counts.vn_brokerage],
                  ["substack", lang === "vi" ? "Substack Quốc tế" : "Macro Substack", counts.substack],
                ] as [SourceFilter, string, number][]
              ).map(([key, label, cnt]) => {
                const active = sourceFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      if (key === sourceFilter && topicFilter === "all") return;
                      setSourceFilter(key);
                      setTopicFilter("all");
                      setTabSwitchCount((n) => n + 1);
                    }}
                    className="min-h-[44px] px-3.5 text-[13px] inline-flex items-center gap-1.5 cursor-pointer transition-colors border-r last:border-r-0"
                    style={{
                      borderColor: "var(--line)",
                      background: active ? "var(--navy)" : "transparent",
                      color: active ? "#FFFFFF" : "var(--ink)",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    <span>{label}</span>
                    <span
                      className="text-[11.5px] tabular-nums"
                      style={{ color: active ? "#4FE0CC" : "var(--muted)" }}
                    >
                      ({cnt})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Topic Sub-filter Bar */}
          {availableTopics.length > 2 ? (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-4 mt-4 border-t" style={{ borderColor: "var(--line)" }}>
              {availableTopics.map((tKey) => {
                const active = topicFilter === tKey;
                const lbl = TOPIC_LABELS[tKey];
                return (
                  <button
                    key={tKey}
                    type="button"
                    onClick={() => {
                      if (tKey === topicFilter) return;
                      setTopicFilter(tKey);
                      setTabSwitchCount((n) => n + 1);
                    }}
                    aria-pressed={active}
                    className="shrink-0 min-h-[44px] px-3 text-[12.5px] border cursor-pointer transition-colors"
                    style={{
                      borderColor: active ? "var(--accent)" : "var(--line)",
                      background: active ? "var(--accent-soft)" : "var(--surface)",
                      color: active ? "var(--accent)" : "var(--muted)",
                      fontWeight: active ? 700 : 500,
                    }}
                  >
                    {lang === "vi" ? lbl.vi : lbl.en}
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 text-center border-b" style={{ borderColor: "var(--line)", color: "var(--muted)" }}>
            <p className="text-[15px]">
              {lang === "vi"
                ? "Chưa có báo cáo phù hợp với bộ lọc hiện tại."
                : "No research reports match the current filter."}
            </p>
          </div>
        ) : (
          <>
            {/* Lead Featured Report */}
            {leadReport ? (() => {
              const title = lang === "vi" ? leadReport.title_vi : leadReport.title_en;
              const summary = lang === "vi" ? leadReport.summary_vi : leadReport.summary_en;
              const takeaways = lang === "vi" ? leadReport.takeaways_vi : leadReport.takeaways_en;
              const dateStr = formatDisplayDate(leadReport.published_at, lang);
              const topicLbl = TOPIC_LABELS[leadReport.topic_tag] || TOPIC_LABELS.macro;

              return (
                <article
                  key={`lead-${sourceFilter}-${topicFilter}-${tabSwitchCount}`}
                  className={`editorial-card hero-rule pt-5 pb-7 mb-8 border-b grid grid-cols-1 lg:grid-cols-12 gap-6 items-start ${staggerCls}`}
                  style={{ borderColor: "var(--line)", ...staggerStyle(0) }}
                >
                  <div className="lg:col-span-7 flex flex-col min-w-0">
                    <div className="flex flex-wrap items-center gap-2 mb-2">
                      {leadReport.is_pinned ? (
                        <span className="featured-kicker">
                          <Pin size={11} aria-hidden="true" />
                          {lang === "vi" ? "Đáng chú ý" : "Pinned"}
                        </span>
                      ) : null}
                      <span
                        className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.07em] border"
                        style={{
                          borderColor: "var(--accent)",
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        {leadReport.author_or_firm}
                      </span>
                      <span className="cat-kicker">
                        {lang === "vi" ? topicLbl.vi : topicLbl.en}
                      </span>
                      {dateStr ? (
                        <span className="text-[12px] tabular-nums" style={{ color: "var(--muted)" }}>
                          · {dateStr}
                        </span>
                      ) : null}
                      {leadReport.ai_assisted ? (
                        <span
                          className="text-[11px] px-1.5 py-0.5 border"
                          style={{ borderColor: "var(--line)", color: "var(--muted)" }}
                        >
                          {lang === "vi" ? "AI hỗ trợ tóm tắt" : "AI-assisted brief"}
                        </span>
                      ) : null}
                    </div>

                    <h2 className="font-editorial text-[26px] sm:text-[32px] leading-[1.2] tracking-[-0.02em] font-bold mb-3">
                      <a
                        href={leadReport.report_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="headline-reveal"
                        style={{ color: "var(--ink)" }}
                      >
                        {title}
                      </a>
                    </h2>

                    {summary ? (
                      <p className="text-[15.5px] leading-[1.62] mb-3.5" style={{ color: "var(--ink)" }}>
                        {summary}
                      </p>
                    ) : null}

                    {takeaways.length > 0 ? (
                      <ul
                        className="space-y-1.5 pl-4 mb-4 border-l-2 text-[14px] leading-[1.55]"
                        style={{ borderColor: "var(--accent)", color: "var(--muted)" }}
                      >
                        {takeaways.map((pt, i) => (
                          <li key={i} className="tabular-nums">
                            • {pt}
                          </li>
                        ))}
                      </ul>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3 mt-1">
                      <a
                        href={leadReport.report_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="cta-btn inline-flex items-center gap-1.5 min-h-[42px] px-4 text-[13px] font-semibold"
                      >
                        <span>
                          {leadReport.source_type === "substack"
                            ? lang === "vi"
                              ? "Đọc bài gốc & biểu đồ"
                              : "Read essay & charts"
                            : lang === "vi"
                              ? "Xem nguồn báo cáo"
                              : "Open report page"}
                        </span>
                        <ArrowUpRight size={15} aria-hidden="true" />
                      </a>

                      {leadReport.pdf_url ? (
                        <a
                          href={leadReport.pdf_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 text-[13px] font-semibold border transition-colors hover:underline"
                          style={{
                            borderColor: "var(--line-strong)",
                            color: "var(--ink)",
                            background: "var(--surface)",
                          }}
                        >
                          <FileText size={14} aria-hidden="true" />
                          <span>{lang === "vi" ? "Tải báo cáo PDF" : "Open PDF"}</span>
                        </a>
                      ) : null}
                    </div>
                  </div>

                  <a
                    href={leadReport.report_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="lg:col-span-5 block"
                    tabIndex={-1}
                    aria-hidden="true"
                  >
                    <ReportVisual report={leadReport} lang={lang} priority={true} aspectClass="aspect-[16/10]" />
                  </a>
                </article>
              );
            })() : null}

            {/* 2-Column Editorial Research Broadsheet Grid */}
            {restReports.length > 0 ? (
              <div
                key={`rest-${sourceFilter}-${topicFilter}-${tabSwitchCount}`}
                className="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-7"
              >
                {restReports.map((rep, idx) => {
                  const title = lang === "vi" ? rep.title_vi : rep.title_en;
                  const summary = lang === "vi" ? rep.summary_vi : rep.summary_en;
                  const takeaways = lang === "vi" ? rep.takeaways_vi : rep.takeaways_en;
                  const dateStr = formatDisplayDate(rep.published_at, lang);
                  const topicLbl = TOPIC_LABELS[rep.topic_tag] || TOPIC_LABELS.macro;

                  return (
                    <article
                      key={rep.id}
                      className={`editorial-card story-card-accent pt-3 pb-6 border-b grid grid-cols-1 sm:grid-cols-12 gap-4 items-start ${staggerCls}`}
                      style={{ borderColor: "var(--line)", ...staggerStyle(idx + 1) }}
                    >
                      <a
                        href={rep.report_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sm:col-span-4 block"
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        <ReportVisual report={rep} lang={lang} priority={false} aspectClass="aspect-[16/10]" />
                      </a>

                      <div className="sm:col-span-8 flex flex-col min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <span
                            className="px-1.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.07em] border"
                            style={{
                              borderColor: "var(--accent)",
                              background: "var(--accent-soft)",
                              color: "var(--accent)",
                            }}
                          >
                            {rep.author_or_firm}
                          </span>
                          <span className="cat-kicker">
                            {lang === "vi" ? topicLbl.vi : topicLbl.en}
                          </span>
                          {dateStr ? (
                            <span className="text-[11.5px] tabular-nums" style={{ color: "var(--muted)" }}>
                              · {dateStr}
                            </span>
                          ) : null}
                        </div>

                        <h3 className="font-editorial text-[20px] leading-[1.28] tracking-[-0.01em] font-bold mb-1.5">
                          <a
                            href={rep.report_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="headline-reveal"
                            style={{ color: "var(--ink)" }}
                          >
                            {title}
                          </a>
                        </h3>

                        {summary ? (
                          <p className="text-[13.5px] leading-[1.55] mb-2" style={{ color: "var(--muted)" }}>
                            {summary}
                          </p>
                        ) : null}

                        {takeaways.length > 0 ? (
                          <ul
                            className="space-y-1 pl-3 mb-2.5 border-l text-[12.5px] leading-[1.5]"
                            style={{ borderColor: "var(--line-strong)", color: "var(--ink)" }}
                          >
                            {takeaways.slice(0, 2).map((pt, idx) => (
                              <li key={idx} className="tabular-nums line-clamp-2">
                                • {pt}
                              </li>
                            ))}
                          </ul>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-3 mt-auto pt-1 text-[12px] font-semibold">
                          <a
                            href={rep.report_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 hover:underline"
                            style={{ color: "var(--accent)" }}
                          >
                            <span>
                              {rep.source_type === "substack"
                                ? lang === "vi"
                                  ? "Bài gốc & Chart"
                                  : "Original & Charts"
                                : lang === "vi"
                                  ? "Nguồn báo cáo"
                                  : "Report page"}
                            </span>
                            <ArrowUpRight size={13} aria-hidden="true" />
                          </a>
                          {rep.pdf_url ? (
                            <a
                              href={rep.pdf_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 hover:underline"
                              style={{ color: "var(--ink)" }}
                            >
                              <FileText size={12} aria-hidden="true" />
                              <span>PDF</span>
                            </a>
                          ) : null}
                          {rep.ai_assisted ? (
                            <span className="font-normal text-[11px] ml-auto" style={{ color: "var(--muted)" }}>
                              {lang === "vi" ? "AI hỗ trợ" : "AI-assisted"}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : null}
          </>
        )}
      </main>

      <footer
        className="w-full border-t mt-10"
        style={{ background: "var(--surface)", borderColor: "var(--line)", color: "var(--muted)" }}
      >
        <div className="w-full px-4 sm:px-6 lg:px-8 py-5 flex flex-wrap items-center justify-between gap-3 text-[12px]">
          <span>
            <strong className="font-editorial text-[14px]" style={{ color: "var(--ink)" }}>
              FinBrief
            </strong>{" "}
            —{" "}
            {lang === "vi"
              ? "Tóm tắt có AI hỗ trợ từ báo cáo công khai, chỉ để tham khảo, không phải khuyến nghị đầu tư."
              : "AI-assisted summaries of public research, for reference only and not investment advice."}
          </span>
          <div className="flex items-center gap-4">
            <Link href="/" className="hover:underline" style={{ color: "var(--ink)" }}>
              {lang === "vi" ? "Bản tin" : "Brief"}
            </Link>
            <Link href="/storylines" className="hover:underline" style={{ color: "var(--ink)" }}>
              {lang === "vi" ? "Chủ đề" : "Topics"}
            </Link>
            <a href="/feed.xml" className="hover:underline" style={{ color: "var(--accent)" }}>
              RSS
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
