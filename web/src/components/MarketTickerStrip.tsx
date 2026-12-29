"use client";

import type { MacroQuote, MarketIndexQuote } from "@/lib/market";
import { AnimatedNumber } from "./AnimatedNumber";

export function MarketTickerStrip({
  indices,
  macro,
  updatedAt,
  loading,
  lang,
}: {
  indices: MarketIndexQuote[];
  macro: MacroQuote[];
  updatedAt: string | null;
  loading: boolean;
  lang: "vi" | "en";
}) {
  // Put VN-INDEX and VN30 on the top strip; HNX sits in the right-rail market summary.
  const topIndices = indices.filter((i) => i.code === "VNINDEX" || i.code === "VN30");
  const hasAny = topIndices.length > 0 || macro.length > 0;

  return (
    <div
      className="w-full border-b ticker-bar font-mono-num"
      aria-label={lang === "vi" ? "Chỉ số thị trường và vĩ mô toàn cầu" : "Market and global macro indices"}
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 min-h-[40px] flex items-center justify-between gap-4">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar py-2 min-w-0">
          {!hasAny ? (
            loading ? (
              <div
                className="flex items-center gap-5 h-[22px]"
                role="status"
                aria-label={
                  lang === "vi"
                    ? "Đang tải chỉ số thị trường và vĩ mô"
                    : "Loading market and macro indices"
                }
              >
                <span className="sr-only">
                  {lang === "vi" ? "Đang tải dữ liệu chỉ số…" : "Loading market indices…"}
                </span>
                {[58, 40].map((lw, i) => (
                  <span key={`idx-sk-${i}`} className="shrink-0 inline-flex items-center gap-2" aria-hidden="true">
                    <span className="skeleton-bar-dark h-3" style={{ width: `${lw}px` }} />
                    <span className="skeleton-bar-dark h-3 w-14" />
                    <span className="skeleton-bar-dark h-[19px] w-[52px]" />
                  </span>
                ))}
                <span aria-hidden="true" className="shrink-0 h-3.5 w-px bg-[#2A3B52]" />
                {[54, 30, 44, 42, 34].map((lw, i) => (
                  <span key={`mac-sk-${i}`} className="shrink-0 inline-flex items-center gap-2" aria-hidden="true">
                    <span className="skeleton-bar-dark h-3" style={{ width: `${lw}px` }} />
                    <span className="skeleton-bar-dark h-3 w-12" />
                    <span className="skeleton-bar-dark h-[19px] w-[50px]" />
                  </span>
                ))}
              </div>
            ) : (
              <span className="text-[12px] text-[#9BA4B5] whitespace-nowrap">
                {lang === "vi"
                  ? "Dữ liệu chỉ số tạm thời chưa phản hồi."
                  : "Market indices temporarily unavailable."}
              </span>
            )
          ) : (
            <>
              {topIndices.map((idx) => {
                const up = idx.change > 0;
                const down = idx.change < 0;
                const tone = up ? "#34D399" : down ? "#FB7185" : "#94A3B8";
                const pillBg = up
                  ? "rgba(52, 211, 153, 0.14)"
                  : down
                    ? "rgba(251, 113, 133, 0.14)"
                    : "rgba(148, 163, 184, 0.12)";
                const arrow = up ? "▲" : down ? "▼" : "—";
                const sign = up ? "+" : "";
                return (
                  <div
                    key={idx.code}
                    className="shrink-0 flex items-center gap-2 text-[12px] leading-none whitespace-nowrap tabular-nums"
                    title={`${idx.label}: ${sign}${idx.change.toFixed(2)} (${sign}${idx.pctChange.toFixed(2)}%)`}
                  >
                    <span className="font-bold tracking-[0.03em] text-white">{idx.label}</span>
                    <span className="font-semibold text-[#F1F5F9]">
                      <AnimatedNumber value={idx.close} minimumFractionDigits={2} maximumFractionDigits={2} />
                    </span>
                    <span
                      className="font-semibold inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[11px]"
                      style={{ color: tone, backgroundColor: pillBg }}
                    >
                      <span className="text-[9px] leading-none" aria-hidden="true">{arrow}</span>
                      <AnimatedNumber
                        value={Math.abs(idx.pctChange)}
                        minimumFractionDigits={2}
                        maximumFractionDigits={2}
                        suffix="%"
                      />
                    </span>
                  </div>
                );
              })}

              {topIndices.length > 0 && macro.length > 0 ? (
                <span aria-hidden="true" className="shrink-0 h-3.5 w-px bg-[#2A3B52]" />
              ) : null}

              {macro.map((m) => {
                const up = m.pctChange > 0.004;
                const down = m.pctChange < -0.004;
                const tone = up ? "#34D399" : down ? "#FB7185" : "#94A3B8";
                const pillBg = up
                  ? "rgba(52, 211, 153, 0.14)"
                  : down
                    ? "rgba(251, 113, 133, 0.14)"
                    : "rgba(148, 163, 184, 0.12)";
                const arrow = up ? "▲" : down ? "▼" : "—";
                const sign = up ? "+" : "";
                const formatted = m.price.toLocaleString("en-US", {
                  minimumFractionDigits: m.decimals,
                  maximumFractionDigits: m.decimals,
                });
                return (
                  <div
                    key={m.symbol}
                    className="shrink-0 flex items-center gap-2 text-[12px] leading-none whitespace-nowrap tabular-nums"
                    title={`${m.label}: ${formatted}${m.suffix || ""} (${sign}${m.pctChange.toFixed(2)}%)`}
                  >
                    <span className="font-semibold tracking-[0.03em] text-[#9FB2C5]">{m.label}</span>
                    <span className="font-semibold text-[#F1F5F9]">
                      <AnimatedNumber
                        value={m.price}
                        minimumFractionDigits={m.decimals}
                        maximumFractionDigits={m.decimals}
                        suffix={m.suffix || ""}
                      />
                    </span>
                    <span
                      className="font-semibold inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[11px]"
                      style={{ color: tone, backgroundColor: pillBg }}
                    >
                      <span className="text-[9px] leading-none" aria-hidden="true">{arrow}</span>
                      <AnimatedNumber
                        value={Math.abs(m.pctChange)}
                        minimumFractionDigits={2}
                        maximumFractionDigits={2}
                        suffix="%"
                      />
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {updatedAt ? (
          <span className="hidden xl:inline shrink-0 text-[11px] text-[#8DA2B8] tabular-nums whitespace-nowrap">
            {updatedAt.slice(-5)} · VNDirect · VPS · Yahoo
          </span>
        ) : loading && !hasAny ? (
          <span className="hidden xl:inline-flex shrink-0 items-center" aria-hidden="true">
            <span className="skeleton-bar-dark h-3 w-36" />
          </span>
        ) : null}
      </div>
    </div>
  );
}
