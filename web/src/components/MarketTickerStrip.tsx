"use client";

import NumberFlow from "@number-flow/react";
import type { MacroQuote, MarketIndexQuote } from "@/lib/market";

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
      className="w-full border-b"
      style={{ background: "#091525", borderColor: "#173049", color: "#E2E8F0" }}
      aria-label={lang === "vi" ? "Chỉ số thị trường và vĩ mô toàn cầu" : "Market and global macro indices"}
    >
      <div className="w-full px-4 sm:px-6 lg:px-8 min-h-[36px] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1.5 min-w-0">
          {!hasAny ? (
            <span className="text-[11.5px] text-[#9BA4B5] whitespace-nowrap">
              {loading
                ? lang === "vi"
                  ? "Đang tải VN-Index, USD/VND, DXY, US 10Y, Brent, Gold…"
                  : "Loading VN-Index, USD/VND, DXY, US 10Y, Brent, Gold…"
                : lang === "vi"
                  ? "Dữ liệu chỉ số tạm thời chưa phản hồi."
                  : "Market indices temporarily unavailable."}
            </span>
          ) : (
            <>
              {topIndices.map((idx) => {
                const up = idx.change > 0;
                const down = idx.change < 0;
                const tone = up ? "#34D399" : down ? "#FB7185" : "#94A3B8";
                const arrow = up ? "▲" : down ? "▼" : "—";
                const sign = up ? "+" : "";
                return (
                  <div
                    key={idx.code}
                    className="shrink-0 flex items-baseline gap-1 text-[11px] whitespace-nowrap tabular-nums"
                    title={`${idx.label}: ${sign}${idx.change.toFixed(2)} (${sign}${idx.pctChange.toFixed(2)}%)`}
                  >
                    <span className="font-bold tracking-[0.02em] text-white">{idx.label}</span>
                    <span className="font-semibold text-[#E8ECF3]">
                      <NumberFlow
                        value={idx.close}
                        locales="en-US"
                        format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                        respectMotionPreference
                      />
                    </span>
                    <span className="font-semibold inline-flex items-baseline" style={{ color: tone }}>
                      <span>{arrow}</span>
                      <NumberFlow
                        value={Math.abs(idx.pctChange)}
                        locales="en-US"
                        format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                        suffix="%"
                        respectMotionPreference
                      />
                    </span>
                  </div>
                );
              })}

              {topIndices.length > 0 && macro.length > 0 ? (
                <span aria-hidden="true" className="shrink-0 h-3 w-px bg-[#2D3340]" />
              ) : null}

              {macro.map((m) => {
                const up = m.pctChange > 0.004;
                const down = m.pctChange < -0.004;
                const tone = up ? "#34D399" : down ? "#FB7185" : "#94A3B8";
                const arrow = up ? "▲" : down ? "▼" : "—";
                const sign = up ? "+" : "";
                const formatted = m.price.toLocaleString("en-US", {
                  minimumFractionDigits: m.decimals,
                  maximumFractionDigits: m.decimals,
                });
                return (
                  <div
                    key={m.symbol}
                    className="shrink-0 flex items-baseline gap-1 text-[11px] whitespace-nowrap tabular-nums"
                    title={`${m.label}: ${formatted}${m.suffix || ""} (${sign}${m.pctChange.toFixed(2)}%)`}
                  >
                    <span className="font-bold tracking-[0.02em] text-[#C5CCD9]">{m.label}</span>
                    <span className="font-semibold text-[#E8ECF3]">
                      <NumberFlow
                        value={m.price}
                        locales="en-US"
                        format={{ minimumFractionDigits: m.decimals, maximumFractionDigits: m.decimals }}
                        suffix={m.suffix || ""}
                        respectMotionPreference
                      />
                    </span>
                    <span className="font-semibold inline-flex items-baseline" style={{ color: tone }}>
                      <span>{arrow}</span>
                      <NumberFlow
                        value={Math.abs(m.pctChange)}
                        locales="en-US"
                        format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }}
                        suffix="%"
                        respectMotionPreference
                      />
                    </span>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {updatedAt ? (
          <span className="hidden md:inline shrink-0 text-[11px] text-[#9BA4B5] tabular-nums whitespace-nowrap">
            {updatedAt.slice(-5)} · VNDirect · VPS · Yahoo
          </span>
        ) : null}
      </div>
    </div>
  );
}
