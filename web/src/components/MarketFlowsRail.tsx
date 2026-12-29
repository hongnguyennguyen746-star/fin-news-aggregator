"use client";

import Link from "next/link";
import { useMemo, useState, type CSSProperties } from "react";
import { Plus } from "lucide-react";
import type { ReportRecord } from "@/lib/db";
import type { FlowSessionBar, MarketFlowsPayload } from "@/app/api/market/flows/route";

type FlowTab = "foreign" | "proprietary" | "sectors";

const SECTOR_META: Record<
  string,
  { vi: string; en: string }
> = {
  markets: { vi: "Chứng khoán & Chiến lược", en: "Equities & Strategy" },
  macro: { vi: "Vĩ mô & Lạm phát", en: "Macro & Inflation" },
  banking: { vi: "Ngân hàng & Trái phiếu", en: "Banking & Bonds" },
  trade: { vi: "Thương mại & Xuất khẩu", en: "Trade & Exports" },
  fiscal: { vi: "Tài khóa & Đầu tư công", en: "Fiscal & Public Inv." },
};

function DivergingSessionBars({
  sessions,
  lang,
}: {
  sessions: FlowSessionBar[];
  lang: "vi" | "en";
}) {
  if (sessions.length === 0) return null;
  const maxAbs = Math.max(50, ...sessions.map((s) => Math.abs(s.netBil)));

  return (
    <div
      className="py-2 my-1.5 border-y"
      style={{ borderColor: "var(--line)" }}
      aria-label={lang === "vi" ? "Biểu đồ mua bán ròng 5 phiên gần nhất" : "5-session net flow bar chart"}
    >
      <div className="grid grid-cols-5 gap-1.5 items-end">
        {sessions.map((s) => {
          const pos = s.netBil >= 0;
          const pct = Math.max(12, Math.round((Math.abs(s.netBil) / maxAbs) * 100));
          const color = pos ? "var(--positive)" : "var(--negative)";
          const sign = pos ? "+" : "";
          return (
            <div
              key={s.isoDate}
              className="flex flex-col items-center gap-1 min-w-0"
              title={`${s.date}: ${sign}${s.netBil.toFixed(1)} ${lang === "vi" ? "tỷ" : "B VND"}`}
            >
              <span
                className="font-mono-num text-[10px] font-semibold leading-none truncate"
                style={{ color }}
              >
                {sign}
                {Math.round(s.netBil)}
              </span>
              <div
                className="w-full h-[46px] flex flex-col justify-center"
                aria-hidden="true"
              >
                {/* Upper half (positive) */}
                <div className="h-1/2 flex items-end justify-center pb-[1px]">
                  {pos ? (
                    <div
                      className="w-4/5"
                      style={{ height: `${pct}%`, backgroundColor: color }}
                    />
                  ) : null}
                </div>
                {/* Zero baseline */}
                <div className="h-px w-full" style={{ backgroundColor: "var(--line)" }} />
                {/* Lower half (negative) */}
                <div className="h-1/2 flex items-start justify-center pt-[1px]">
                  {!pos ? (
                    <div
                      className="w-4/5"
                      style={{ height: `${pct}%`, backgroundColor: color }}
                    />
                  ) : null}
                </div>
              </div>
              <span className="font-mono-num text-[10px] leading-none" style={{ color: "var(--muted)" }}>
                {s.date}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function MarketFlowsRail({
  flows,
  loading,
  reports,
  watchlist,
  lang,
  onAddSymbol,
}: {
  flows: MarketFlowsPayload | null;
  loading: boolean;
  reports: ReportRecord[];
  watchlist: string[];
  lang: "vi" | "en";
  onAddSymbol: (symbol: string) => Promise<void>;
}) {
  const [tab, setTab] = useState<FlowTab>("foreign");
  const [switchCount, setSwitchCount] = useState(0);

  const handleTabChange = (next: FlowTab) => {
    if (next === tab) return;
    setTab(next);
    setSwitchCount((n) => n + 1);
  };
  const staggerCls = switchCount > 0 ? "stagger-item" : "";
  const staggerStyle = (idx: number): CSSProperties =>
    switchCount > 0
      ? ({ "--stagger-i": Math.min(idx, 4) } as CSSProperties)
      : {};

  const sectorHighlights = useMemo(() => {
    const vnReports = reports.filter((r) => r.source_type === "vn_brokerage");
    const grouped = new Map<string, { firms: string[]; lead: ReportRecord }>();
    for (const r of vnReports) {
      const key = SECTOR_META[r.topic_tag] ? r.topic_tag : "macro";
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, { firms: [r.author_or_firm], lead: r });
      } else {
        if (!existing.firms.includes(r.author_or_firm)) {
          existing.firms.push(r.author_or_firm);
        }
      }
    }
    return Array.from(grouped.entries()).slice(0, 4);
  }, [reports]);

  const foreign = flows?.foreign || null;
  const proprietary = flows?.proprietary || null;
  const latestForeign = foreign?.sessions[foreign.sessions.length - 1] || null;
  const latestProp = proprietary?.sessions[proprietary.sessions.length - 1] || null;

  return (
    <section aria-label={lang === "vi" ? "Dòng tiền và góc nhìn CTCK" : "Institutional flows and sector views"}>
      <div
        className="border-t-2 pt-2.5 mb-2 flex items-baseline justify-between gap-2"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <h2 className="text-[11.5px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
          {lang === "vi" ? "Dòng tiền & Góc nhìn" : "Flows & Views"}
        </h2>
        <span className="font-mono-num text-[10.5px]" style={{ color: "var(--muted)" }}>
          {lang === "vi" ? "HOSE · tỷ đ" : "HOSE · B VND"}
        </span>
      </div>

      {/* Compact 3-tab Switcher */}
      <div
        role="tablist"
        aria-label={lang === "vi" ? "Chọn nhóm dữ liệu dòng tiền" : "Flow data tabs"}
        className="grid grid-cols-3 border mb-2.5"
        style={{ borderColor: "var(--line)", background: "var(--surface)" }}
      >
        {(
          [
            ["foreign", lang === "vi" ? "Khối ngoại" : "Foreign"],
            ["proprietary", lang === "vi" ? "Tự doanh" : "Prop desk"],
            ["sectors", lang === "vi" ? "Ngành CTCK" : "Sectors"],
          ] as [FlowTab, string][]
        ).map(([key, label]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(key)}
              className="min-h-[34px] px-1.5 text-[11.5px] cursor-pointer transition-colors border-r last:border-r-0 truncate"
              style={{
                borderColor: "var(--line)",
                background: active ? "var(--navy)" : "transparent",
                color: active ? "#FFFFFF" : "var(--muted)",
                fontWeight: active ? 700 : 500,
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: FOREIGN FLOWS */}
      {tab === "foreign" ? (
        loading && !foreign ? (
          <div
            role="status"
            aria-label={lang === "vi" ? "Đang tải dòng tiền khối ngoại" : "Loading foreign flows"}
          >
            <span className="sr-only">
              {lang === "vi" ? "Đang tải dòng tiền khối ngoại…" : "Loading foreign flows…"}
            </span>
            <div className="flex items-center justify-between gap-2 h-[22px]" aria-hidden="true">
              <span className="skeleton-bar h-3 w-20" />
              <span className="skeleton-bar h-4 w-24" />
            </div>
            <div className="flex items-center justify-between mt-1 h-[16px]" aria-hidden="true">
              <span className="skeleton-bar h-3 w-16" />
              <span className="skeleton-bar h-3 w-16" />
            </div>
            <div className="py-2 my-1.5 border-y" style={{ borderColor: "var(--line)" }} aria-hidden="true">
              <div className="grid grid-cols-5 gap-1.5 items-end">
                {[34, 46, 26, 40, 30].map((barH, i) => (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <span className="skeleton-bar h-2.5 w-8" />
                    <div className="w-full h-[46px] flex flex-col justify-center">
                      <div className="h-1/2 flex items-end justify-center pb-[1px]">
                        {i % 2 === 0 ? (
                          <span className="skeleton-bar w-4/5" style={{ height: `${Math.round((barH / 46) * 100)}%` }} />
                        ) : null}
                      </div>
                      <div className="h-px w-full" style={{ backgroundColor: "var(--line)" }} />
                      <div className="h-1/2 flex items-start justify-center pt-[1px]">
                        {i % 2 === 1 ? (
                          <span className="skeleton-bar w-4/5" style={{ height: `${Math.round((barH / 46) * 100)}%` }} />
                        ) : null}
                      </div>
                    </div>
                    <span className="skeleton-bar h-2.5 w-8" />
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1" aria-hidden="true">
              {[0, 1].map((col) => (
                <div key={col} className={col === 1 ? "border-l pl-3" : ""} style={{ borderColor: "var(--line)" }}>
                  <span className="skeleton-bar h-2.5 w-20 mb-2 block" />
                  <div className="space-y-2">
                    {[0, 1, 2].map((r) => (
                      <div key={r} className="flex items-center justify-between gap-2">
                        <span className="skeleton-bar h-3 w-11" />
                        <span className="skeleton-bar h-3 w-10" />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-2 h-[15px] flex items-center" aria-hidden="true">
              <span className="skeleton-bar h-2.5 w-40" />
            </div>
          </div>
        ) : foreign && latestForeign ? (
          <div key={`foreign-${switchCount}`}>
            <div className={staggerCls} style={staggerStyle(0)}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? `Phiên ${foreign.latestDate}` : `Session ${foreign.latestDate}`}
                </div>
                <div
                  className="font-mono-num text-[14px] font-bold"
                  style={{ color: latestForeign.netBil >= 0 ? "var(--positive)" : "var(--negative)" }}
                >
                  {latestForeign.netBil >= 0 ? "+" : ""}
                  {latestForeign.netBil.toFixed(1)} {lang === "vi" ? "tỷ" : "B"}
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-num mt-0.5" style={{ color: "var(--muted)" }}>
                <span>
                  {lang === "vi" ? "Mua" : "Buy"}: <strong style={{ color: "var(--ink)" }}>{latestForeign.buyBil.toFixed(0)}</strong>
                </span>
                <span>
                  {lang === "vi" ? "Bán" : "Sell"}: <strong style={{ color: "var(--ink)" }}>{latestForeign.sellBil.toFixed(0)}</strong>
                </span>
              </div>
            </div>

            <div className={staggerCls} style={staggerStyle(1)}>
              <DivergingSessionBars sessions={foreign.sessions} lang={lang} />
            </div>

            {/* Top 3 Buy / Top 3 Sell */}
            <div className={`grid grid-cols-2 gap-3 pt-1 ${staggerCls}`} style={staggerStyle(2)}>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.06em] mb-1" style={{ color: "var(--positive)" }}>
                  {lang === "vi" ? "Top gom ròng" : "Top net buy"}
                </div>
                <ul className="space-y-1 font-mono-num text-[11.5px]">
                  {foreign.topBuy.map((item) => {
                    const tracked = watchlist.includes(item.symbol);
                    return (
                      <li key={item.symbol} className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 font-bold" style={{ color: "var(--ink)" }}>
                          {item.symbol}
                          {!tracked ? (
                            <button
                              type="button"
                              onClick={() => void onAddSymbol(item.symbol)}
                              title={lang === "vi" ? `Thêm ${item.symbol} vào Cổ phiếu theo dõi` : `Add ${item.symbol} to Watchlist`}
                              className="opacity-55 hover:opacity-100 cursor-pointer"
                              style={{ color: "var(--accent)" }}
                            >
                              <Plus size={11} aria-hidden="true" />
                            </button>
                          ) : null}
                        </span>
                        <span className="font-semibold" style={{ color: "var(--positive)" }}>
                          +{item.netBil.toFixed(1)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="border-l pl-3" style={{ borderColor: "var(--line)" }}>
                <div className="text-[10px] font-bold uppercase tracking-[0.06em] mb-1" style={{ color: "var(--negative)" }}>
                  {lang === "vi" ? "Top xả ròng" : "Top net sell"}
                </div>
                <ul className="space-y-1 font-mono-num text-[11.5px]">
                  {foreign.topSell.map((item) => {
                    const tracked = watchlist.includes(item.symbol);
                    return (
                      <li key={item.symbol} className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1 font-bold" style={{ color: "var(--ink)" }}>
                          {item.symbol}
                          {!tracked ? (
                            <button
                              type="button"
                              onClick={() => void onAddSymbol(item.symbol)}
                              title={lang === "vi" ? `Thêm ${item.symbol} vào Cổ phiếu theo dõi` : `Add ${item.symbol} to Watchlist`}
                              className="opacity-55 hover:opacity-100 cursor-pointer"
                              style={{ color: "var(--accent)" }}
                            >
                              <Plus size={11} aria-hidden="true" />
                            </button>
                          ) : null}
                        </span>
                        <span className="font-semibold" style={{ color: "var(--negative)" }}>
                          {item.netBil.toFixed(1)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
            <div className={`mt-2 text-[10.5px] ${staggerCls}`} style={{ color: "var(--muted)", ...staggerStyle(3) }}>
              {lang === "vi" ? "Nguồn: VNDirect (bấm + để theo dõi mã)" : "Source: VNDirect (click + to track)"}
            </div>
          </div>
        ) : (
          <p className="py-4 text-[12px]" style={{ color: "var(--muted)" }}>
            {lang === "vi" ? "Tạm chưa tải được dữ liệu khối ngoại." : "Foreign flow data unavailable."}
          </p>
        )
      ) : null}

      {/* TAB 2: PROPRIETARY DESK FLOWS */}
      {tab === "proprietary" ? (
        loading && !proprietary ? (
          <div
            role="status"
            aria-label={lang === "vi" ? "Đang tải dữ liệu tự doanh" : "Loading proprietary desk flows"}
          >
            <span className="sr-only">
              {lang === "vi" ? "Đang tải dữ liệu tự doanh…" : "Loading proprietary flows…"}
            </span>
            <div className="flex items-center justify-between gap-2 h-[22px]" aria-hidden="true">
              <span className="skeleton-bar h-3 w-28" />
              <span className="skeleton-bar h-4 w-24" />
            </div>
            <div className="flex items-center justify-between mt-1 h-[16px]" aria-hidden="true">
              <span className="skeleton-bar h-3 w-16" />
              <span className="skeleton-bar h-3 w-16" />
            </div>
            <div className="py-2 my-1.5 border-y" style={{ borderColor: "var(--line)" }} aria-hidden="true">
              <div className="grid grid-cols-5 gap-1.5 items-end">
                {[30, 44, 24, 18, 36].map((barH, i) => (
                  <div key={i} className="flex flex-col items-center gap-1">
                    <span className="skeleton-bar h-2.5 w-8" />
                    <div className="w-full h-[46px] flex flex-col justify-center">
                      <div className="h-1/2 flex items-end justify-center pb-[1px]">
                        {i === 2 || i === 3 ? (
                          <span className="skeleton-bar w-4/5" style={{ height: `${Math.round((barH / 46) * 100)}%` }} />
                        ) : null}
                      </div>
                      <div className="h-px w-full" style={{ backgroundColor: "var(--line)" }} />
                      <div className="h-1/2 flex items-start justify-center pt-[1px]">
                        {i !== 2 && i !== 3 ? (
                          <span className="skeleton-bar w-4/5" style={{ height: `${Math.round((barH / 46) * 100)}%` }} />
                        ) : null}
                      </div>
                    </div>
                    <span className="skeleton-bar h-2.5 w-8" />
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-1.5 flex items-center justify-between h-[16px]" aria-hidden="true">
              <span className="skeleton-bar h-2.5 w-36" />
              <span className="skeleton-bar h-2.5 w-14" />
            </div>
          </div>
        ) : proprietary && latestProp ? (
          <div key={`prop-${switchCount}`}>
            <div className={staggerCls} style={staggerStyle(0)}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[11px]" style={{ color: "var(--muted)" }}>
                  {lang === "vi" ? `Phiên gần nhất: ${proprietary.latestDate}` : `Latest: ${proprietary.latestDate}`}
                </div>
                <div
                  className="font-mono-num text-[14px] font-bold"
                  style={{ color: latestProp.netBil >= 0 ? "var(--positive)" : "var(--negative)" }}
                >
                  {latestProp.netBil >= 0 ? "+" : ""}
                  {latestProp.netBil.toFixed(1)} {lang === "vi" ? "tỷ" : "B"}
                </div>
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-num mt-0.5" style={{ color: "var(--muted)" }}>
                <span>
                  {lang === "vi" ? "Mua" : "Buy"}: <strong style={{ color: "var(--ink)" }}>{latestProp.buyBil.toFixed(0)}</strong>
                </span>
                <span>
                  {lang === "vi" ? "Bán" : "Sell"}: <strong style={{ color: "var(--ink)" }}>{latestProp.sellBil.toFixed(0)}</strong>
                </span>
              </div>
            </div>

            <div className={staggerCls} style={staggerStyle(1)}>
              <DivergingSessionBars sessions={proprietary.sessions} lang={lang} />
            </div>

            <div
              className={`flex items-center justify-between gap-2 text-[10.5px] mt-1.5 ${staggerCls}`}
              style={{ color: "var(--muted)", ...staggerStyle(2) }}
            >
              <span>
                {lang === "vi"
                  ? "Theo lịch công bố công khai HSX / CafeF"
                  : "Per public HSX / CafeF release"}
              </span>
              {proprietary.reportPdfUrl ? (
                <a
                  href={proprietary.reportPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold hover:underline shrink-0"
                  style={{ color: "var(--accent)" }}
                >
                  HSX PDF ↗
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <p className="py-4 text-[12px]" style={{ color: "var(--muted)" }}>
            {lang === "vi" ? "Tạm chưa có dữ liệu tự doanh công khai." : "Proprietary desk data unavailable."}
          </p>
        )
      ) : null}

      {/* TAB 3: SECTOR VIEWS FROM BROKERAGE REPORTS */}
      {tab === "sectors" ? (
        sectorHighlights.length > 0 ? (
          <div key={`sectors-${switchCount}`}>
            <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
              {sectorHighlights.map(([key, info], sIdx) => {
                const label = SECTOR_META[key] || SECTOR_META.macro;
                const thesis = lang === "vi" ? info.lead.summary_vi : info.lead.summary_en;
                return (
                  <li key={key} className={`py-2 first:pt-0.5 ${staggerCls}`} style={staggerStyle(sIdx)}>
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span className="text-[11.5px] font-bold" style={{ color: "var(--ink)" }}>
                        {lang === "vi" ? label.vi : label.en}
                      </span>
                      <span
                        className="font-mono-num text-[10px] font-bold uppercase truncate max-w-[130px]"
                        style={{ color: "var(--accent)" }}
                      >
                        {info.firms.slice(0, 3).join(" · ")}
                      </span>
                    </div>
                    <a
                      href={info.lead.report_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11.5px] leading-[1.42] line-clamp-2 hover:underline block"
                      style={{ color: "var(--muted)" }}
                    >
                      {thesis || (lang === "vi" ? info.lead.title_vi : info.lead.title_en)}
                    </a>
                  </li>
                );
              })}
            </ul>
            <div
              className={`mt-2 pt-1.5 border-t flex items-center justify-between text-[11px] ${staggerCls}`}
              style={{ borderColor: "var(--line)", ...staggerStyle(sectorHighlights.length) }}
            >
              <span style={{ color: "var(--muted)" }}>
                {lang === "vi" ? "Tổng hợp báo cáo CTCK (chỉ tham khảo)" : "Brokerage synthesis (reference only)"}
              </span>
              <Link href="/reports" className="font-semibold hover:underline shrink-0" style={{ color: "var(--accent)" }}>
                {lang === "vi" ? "Chi tiết →" : "All →"}
              </Link>
            </div>
          </div>
        ) : (
          <p className="py-4 text-[12px]" style={{ color: "var(--muted)" }}>
            {lang === "vi" ? "Chưa có báo cáo ngành CTCK trong tuần." : "No brokerage sector reports yet."}
          </p>
        )
      ) : null}
    </section>
  );
}
