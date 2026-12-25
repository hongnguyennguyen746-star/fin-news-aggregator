"use client";

import type { MarketIndexQuote } from "@/lib/market";

export function MarketTickerStrip({
  indices,
  updatedAt,
  loading,
  lang,
}: {
  indices: MarketIndexQuote[];
  updatedAt: string | null;
  loading: boolean;
  lang: "vi" | "en";
}) {
  return (
    <div
      className="w-full border-b"
      style={{ background: "#12161F", borderColor: "#1E2430", color: "#E8ECF3" }}
      aria-label={lang === "vi" ? "Chỉ số thị trường" : "Market indices"}
    >
      <div className="max-w-[1180px] mx-auto px-4 sm:px-6 min-h-[38px] flex items-center justify-between gap-4">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar py-1.5 min-w-0">
          {indices.length === 0 ? (
            <span className="text-[12px] text-[#9BA4B5] whitespace-nowrap">
              {loading
                ? lang === "vi"
                  ? "Đang tải VN-Index, VN30, HNX…"
                  : "Loading VN-Index, VN30, HNX…"
                : lang === "vi"
                  ? "Dữ liệu chỉ số tạm thời chưa phản hồi."
                  : "Market indices temporarily unavailable."}
            </span>
          ) : (
            indices.map((idx) => {
              const up = idx.change > 0;
              const down = idx.change < 0;
              const tone = up ? "#4CC79A" : down ? "#FF8A80" : "#9BA4B5";
              const arrow = up ? "▲" : down ? "▼" : "—";
              const sign = up ? "+" : "";
              return (
                <div
                  key={idx.code}
                  className="shrink-0 flex items-baseline gap-2 text-[12px] whitespace-nowrap tabular-nums"
                >
                  <span className="font-bold tracking-[0.03em] text-white">{idx.label}</span>
                  <span className="font-semibold text-[#E8ECF3]">
                    {idx.close.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                  <span className="font-semibold" style={{ color: tone }}>
                    {arrow} {sign}
                    {idx.change.toFixed(2)} ({sign}
                    {idx.pctChange.toFixed(2)}%)
                  </span>
                </div>
              );
            })
          )}
        </div>

        {updatedAt ? (
          <span className="hidden sm:inline shrink-0 text-[11px] text-[#9BA4B5] tabular-nums whitespace-nowrap">
            {updatedAt} · VNDirect
          </span>
        ) : null}
      </div>
    </div>
  );
}
