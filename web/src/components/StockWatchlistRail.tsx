"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RefreshCw, X } from "lucide-react";
import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SYMBOLS, type MarketIndexQuote, type StockQuote } from "@/lib/market";

export function StockWatchlistRail({
  symbols,
  stocks,
  vnIndex,
  hnxIndex,
  loading,
  error,
  lang,
  onAddSymbol,
  onRemoveSymbol,
  onResetWatchlist,
  onRefresh,
}: {
  symbols: string[];
  stocks: StockQuote[];
  vnIndex: MarketIndexQuote | null;
  hnxIndex: MarketIndexQuote | null;
  loading: boolean;
  error: string;
  lang: "vi" | "en";
  onAddSymbol: (sym: string) => Promise<void>;
  onRemoveSymbol: (sym: string) => void;
  onResetWatchlist: () => void;
  onRefresh: () => void;
}) {
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [flashes, setFlashes] = useState<Record<string, "flash-up" | "flash-down">>({});
  const prevPricesRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const prev = prevPricesRef.current;
    const nextFlashes: Record<string, "flash-up" | "flash-down"> = {};
    for (const s of stocks) {
      const oldPrice = prev.get(s.symbol);
      if (oldPrice !== undefined && s.price !== oldPrice) {
        nextFlashes[s.symbol] = s.price > oldPrice ? "flash-up" : "flash-down";
      }
      prev.set(s.symbol, s.price);
    }
    if (Object.keys(nextFlashes).length === 0) return;
    setFlashes(nextFlashes);
    const timer = window.setTimeout(() => setFlashes({}), 600);
    return () => window.clearTimeout(timer);
  }, [stocks]);

  const bySym = new Map(stocks.map((s) => [s.symbol, s]));
  const isCustomList =
    symbols.length !== DEFAULT_WATCHLIST.length ||
    symbols.some((s, i) => s !== DEFAULT_WATCHLIST[i]);
  const breadthTotal = vnIndex
    ? vnIndex.advances + vnIndex.declines + vnIndex.noChange
    : 0;
  const liquidityBil = vnIndex && vnIndex.valueVnd > 0 ? vnIndex.valueVnd / 1e9 : 0;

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
        className="border-t-2 pt-3 mb-2.5 flex items-center justify-between gap-2"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
            {lang === "vi" ? "Cổ phiếu theo dõi" : "Watchlist"}
          </h2>
          <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
            {lang === "vi" ? "(nghìn đ)" : "(k VND)"}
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

      {/* HOSE Market Breadth, Liquidity & HNX quick cue (zero extra API calls) */}
      {breadthTotal > 0 ? (
        <div
          className="pb-3 mb-2 border-b text-[11.5px] tabular-nums"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5" style={{ color: "var(--muted)" }}>
            <span>
              <strong style={{ color: "var(--positive)" }}>▲ {vnIndex!.advances}</strong>
              {" · "}
              <span>{vnIndex!.noChange}</span>
              {" · "}
              <strong style={{ color: "var(--negative)" }}>▼ {vnIndex!.declines}</strong>
            </span>
            {liquidityBil > 0 ? (
              <span>
                {lang === "vi" ? "GTGD:" : "Val:"}{" "}
                <strong style={{ color: "var(--ink)" }}>
                  {Math.round(liquidityBil).toLocaleString("en-US")} {lang === "vi" ? "tỷ" : "B"}
                </strong>
              </span>
            ) : null}
          </div>
          <div className="flex h-1 w-full overflow-clip" style={{ background: "var(--surface)" }} aria-hidden="true">
            <div style={{ width: `${(vnIndex!.advances / breadthTotal) * 100}%`, background: "var(--positive)" }} />
            <div style={{ width: `${(vnIndex!.noChange / breadthTotal) * 100}%`, background: "var(--muted)" }} />
            <div style={{ width: `${(vnIndex!.declines / breadthTotal) * 100}%`, background: "var(--negative)" }} />
          </div>
          {hnxIndex ? (
            <div className="mt-1.5 flex items-center justify-between" style={{ color: "var(--muted)" }}>
              <span>HNX-INDEX</span>
              <span className="font-semibold" style={{ color: "var(--ink)" }}>
                {hnxIndex.close.toFixed(2)}{" "}
                <span
                  style={{
                    color:
                      hnxIndex.change > 0
                        ? "var(--positive)"
                        : hnxIndex.change < 0
                          ? "var(--negative)"
                          : "var(--muted)",
                  }}
                >
                  ({hnxIndex.change > 0 ? "+" : ""}
                  {hnxIndex.pctChange.toFixed(2)}%)
                </span>
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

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
            const changeColor = up ? "var(--positive)" : down ? "var(--negative)" : "var(--muted)";
            const arrow = up ? "▲" : down ? "▼" : "—";
            const sign = up ? "+" : "";

            return (
              <li
                key={sym}
                className={`stock-row py-2 px-1 -mx-1 flex items-center justify-between gap-2 text-[13px] tabular-nums ${flashes[sym] || ""}`}
              >
                <span
                  className="font-bold tracking-[0.03em] text-[13px] w-12 shrink-0"
                  style={{ color: "var(--ink)" }}
                >
                  {sym}
                </span>

                {q ? (
                  <>
                    <span className="font-semibold text-right flex-1 text-[13px]" style={{ color: "var(--ink)" }}>
                      {q.price.toFixed(2)}
                    </span>
                    <span
                      className="font-semibold text-right whitespace-nowrap shrink-0 text-[12px] inline-flex items-center gap-1"
                      style={{ color: changeColor }}
                    >
                      <span aria-hidden="true" className="text-[10px]">{arrow}</span>
                      <span>
                        {sign}
                        {q.change.toFixed(2)} ({sign}
                        {q.pctChange.toFixed(2)}%)
                      </span>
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
                  className="inline-flex items-center justify-center min-w-[28px] min-h-[28px] cursor-pointer hover:opacity-100 opacity-55 shrink-0"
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
            className="cta-btn min-h-[36px] px-3.5 text-[12px] font-bold uppercase tracking-[0.05em] cursor-pointer disabled:opacity-45"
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
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px]" style={{ color: "var(--muted)" }}>
        <span>{lang === "vi" ? "Nguồn: VPS (lưu trên trình duyệt)" : "Source: VPS (saved locally)"}</span>
        {isCustomList ? (
          <button
            type="button"
            onClick={onResetWatchlist}
            className="font-semibold hover:underline cursor-pointer"
            style={{ color: "var(--accent)" }}
          >
            {lang === "vi" ? "Mặc định" : "Reset"}
          </button>
        ) : null}
      </div>
    </section>
  );
}
