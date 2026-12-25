"use client";

import { useState, type FormEvent } from "react";
import { RefreshCw, X } from "lucide-react";
import { MAX_WATCHLIST_SYMBOLS, type StockQuote } from "@/lib/market";

export function StockWatchlistRail({
  symbols,
  stocks,
  loading,
  error,
  lang,
  onAddSymbol,
  onRemoveSymbol,
  onRefresh,
}: {
  symbols: string[];
  stocks: StockQuote[];
  loading: boolean;
  error: string;
  lang: "vi" | "en";
  onAddSymbol: (sym: string) => Promise<void>;
  onRemoveSymbol: (sym: string) => void;
  onRefresh: () => void;
}) {
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const bySym = new Map(stocks.map((s) => [s.symbol, s]));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const sym = input.trim().toUpperCase();
    if (!sym) return;
    setSubmitting(true);
    try {
      await onAddSymbol(sym);
      setInput("");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section aria-label={lang === "vi" ? "Cổ phiếu theo dõi" : "Stock watchlist"}>
      <div
        className="border-t-2 pt-3 mb-2 flex items-center justify-between gap-2"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
            {lang === "vi" ? "Cổ phiếu theo dõi" : "Watchlist"}
          </h2>
          <span className="text-[11px]" style={{ color: "var(--muted)" }}>
            {lang === "vi" ? "nghìn đồng" : "k VND"}
          </span>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label={lang === "vi" ? "Làm mới giá cổ phiếu" : "Refresh stock quotes"}
          className="inline-flex items-center justify-center min-w-[32px] min-h-[32px] cursor-pointer disabled:opacity-50"
          style={{ color: "var(--muted)" }}
        >
          <RefreshCw size={13} className={loading ? "animate-spin" : ""} aria-hidden="true" />
        </button>
      </div>

      {symbols.length === 0 ? (
        <p className="text-[13px] py-3" style={{ color: "var(--muted)" }}>
          {lang === "vi"
            ? "Chưa có mã nào. Nhập mã bên dưới để theo dõi."
            : "No tickers yet. Add one below to track."}
        </p>
      ) : (
        <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
          {symbols.map((sym) => {
            const q = bySym.get(sym);
            const up = q ? q.change > 0 : false;
            const down = q ? q.change < 0 : false;
            const tone = up ? "var(--positive)" : down ? "var(--negative)" : "var(--muted)";
            const arrow = up ? "▲" : down ? "▼" : "—";
            const sign = up ? "+" : "";

            return (
              <li
                key={sym}
                className="py-2 flex items-center justify-between gap-2 text-[13px] tabular-nums"
              >
                <span className="font-bold tracking-[0.02em] w-[52px] shrink-0" style={{ color: "var(--ink)" }}>
                  {sym}
                </span>

                {q ? (
                  <>
                    <span className="font-semibold text-right flex-1" style={{ color: "var(--ink)" }}>
                      {q.price.toFixed(2)}
                    </span>
                    <span className="font-semibold text-right w-[108px] shrink-0 text-[12px]" style={{ color: tone }}>
                      {arrow} {sign}
                      {q.change.toFixed(2)} ({sign}
                      {q.pctChange.toFixed(2)}%)
                    </span>
                  </>
                ) : (
                  <span className="flex-1 text-right text-[12px]" style={{ color: "var(--muted)" }}>
                    {loading ? "…" : "—"}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => onRemoveSymbol(sym)}
                  aria-label={lang === "vi" ? `Bỏ mã ${sym}` : `Remove ${sym}`}
                  className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] cursor-pointer hover:opacity-100 opacity-60 shrink-0"
                  style={{ color: "var(--muted)" }}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {symbols.length < MAX_WATCHLIST_SYMBOLS ? (
        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
          <label htmlFor="watchlist-add-input" className="sr-only">
            {lang === "vi" ? "Thêm mã cổ phiếu" : "Add stock ticker"}
          </label>
          <input
            id="watchlist-add-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            maxLength={10}
            value={input}
            onChange={(e) => setInput(e.target.value.toUpperCase())}
            placeholder={lang === "vi" ? "Thêm mã (vd. SSI, VNM)" : "Add ticker (e.g. SSI)"}
            className="flex-1 min-w-0 min-h-[36px] px-2.5 text-[13px] border bg-transparent"
            style={{ borderColor: "var(--line)", color: "var(--ink)" }}
          />
          <button
            type="submit"
            disabled={submitting || !input.trim()}
            className="min-h-[36px] px-3 text-[12px] font-bold uppercase tracking-[0.04em] cursor-pointer disabled:opacity-45"
            style={{ background: "var(--ink)", color: "var(--bg)" }}
          >
            {lang === "vi" ? "Thêm" : "Add"}
          </button>
        </form>
      ) : null}

      {error ? (
        <p className="mt-1.5 text-[12px]" style={{ color: "var(--negative)" }}>
          {error}
        </p>
      ) : null}
      <p className="mt-2 text-[11px]" style={{ color: "var(--muted)" }}>
        {lang === "vi" ? "Nguồn: VPS (lưu trên trình duyệt)" : "Source: VPS (saved locally)"}
      </p>
    </section>
  );
}
