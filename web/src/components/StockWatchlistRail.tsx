"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RefreshCw, X } from "lucide-react";
import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SYMBOLS, type MarketIndexQuote, type StockQuote } from "@/lib/market";
import { AnimatedNumber } from "./AnimatedNumber";
import {
  InlineSparkline,
  LightweightMiniChart,
  type StockHistoryPoint,
} from "./StockMiniChart";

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
  const [historyMap, setHistoryMap] = useState<Record<string, StockHistoryPoint[]>>({});
  const [historyLoading, setHistoryLoading] = useState(false);
  const [hoveredSym, setHoveredSym] = useState<string | null>(null);
  const [pinnedSym, setPinnedSym] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const fetchedSymsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const missing = symbols.filter((s) => !fetchedSymsRef.current.has(s));
    if (missing.length === 0) return;
    let active = true;
    setHistoryLoading(true);
    (async () => {
      try {
        const res = await fetch(`/api/market/history?symbols=${encodeURIComponent(missing.join(","))}`);
        if (!res.ok) return;
        const json = (await res.json()) as { history?: Record<string, StockHistoryPoint[]> };
        if (!active || !json.history) return;
        for (const s of missing) fetchedSymsRef.current.add(s);
        setHistoryMap((prev) => ({ ...prev, ...json.history }));
      } catch {
        // Keep honest empty history on network failure.
      } finally {
        if (active) setHistoryLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [symbols]);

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
        className="border-t-2 pt-2.5 mb-2 flex items-center justify-between gap-2"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-[11.5px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
            {lang === "vi" ? "Cổ phiếu theo dõi" : "Watchlist"}
          </h2>
          <span className="text-[10.5px] font-medium" style={{ color: "var(--muted)" }}>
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
          className="pb-2 mb-1.5 border-b text-[11px] font-mono-num tabular-nums"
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
                  <AnimatedNumber value={Math.round(liquidityBil)} minimumFractionDigits={0} maximumFractionDigits={0} />
                  {" "}
                  {lang === "vi" ? "tỷ" : "B"}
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
            <div className="mt-1.5 flex items-center justify-between gap-2" style={{ color: "var(--muted)" }}>
              <span>HNX-INDEX</span>
              <span className="font-semibold inline-flex items-center gap-1.5" style={{ color: "var(--ink)" }}>
                <AnimatedNumber value={hnxIndex.close} minimumFractionDigits={2} maximumFractionDigits={2} />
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
                  <AnimatedNumber
                    value={hnxIndex.pctChange}
                    minimumFractionDigits={2}
                    maximumFractionDigits={2}
                    signDisplay="exceptZero"
                    prefix="("
                    suffix="%)"
                  />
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
        <>
          <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
            {(expanded ? symbols : symbols.slice(0, 5)).map((sym) => {
            const q = bySym.get(sym);
            const up = q ? q.change > 0 : false;
            const down = q ? q.change < 0 : false;
            const changeColor = up ? "var(--positive)" : down ? "var(--negative)" : "var(--muted)";
            const arrow = up ? "▲" : down ? "▼" : "—";
            const pts = historyMap[sym] || [];
            const isHoverOpen = hoveredSym === sym;
            const isPinnedOpen = pinnedSym === sym;

            return (
              <li
                key={sym}
                className={`stock-row relative py-1.5 px-1 -mx-1 text-[12.5px] tabular-nums ${flashes[sym] || ""}`}
                onMouseEnter={() => setHoveredSym(sym)}
                onMouseLeave={() => setHoveredSym((cur) => (cur === sym ? null : cur))}
                onFocus={() => setHoveredSym(sym)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setHoveredSym((cur) => (cur === sym ? null : cur));
                  }
                }}
              >
                <div className="flex items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPinnedSym((cur) => (cur === sym ? null : sym))}
                    aria-expanded={isPinnedOpen}
                    aria-label={
                      lang === "vi"
                        ? `Xem biểu đồ mini ${sym}`
                        : `Toggle mini chart for ${sym}`
                    }
                    className="font-bold tracking-[0.03em] text-[13px] w-11 text-left shrink-0 cursor-pointer hover:underline"
                    style={{ color: "var(--ink)" }}
                  >
                    {sym}
                  </button>

                  <InlineSparkline points={pts} />

                  {q ? (
                    <>
                      <span className="font-mono-num font-semibold text-right flex-1 text-[12.5px]" style={{ color: "var(--ink)" }}>
                        <AnimatedNumber value={q.price} minimumFractionDigits={2} maximumFractionDigits={2} />
                      </span>
                      <span
                        className="font-mono-num font-semibold text-right whitespace-nowrap shrink-0 min-w-[68px] text-[11.5px] inline-flex items-center justify-end gap-1"
                        style={{ color: changeColor }}
                      >
                        <span aria-hidden="true" className={`stock-arrow ${up ? "stock-arrow-up" : down ? "stock-arrow-down" : ""} text-[9px] leading-none`}>{arrow}</span>
                        <AnimatedNumber
                          value={Math.abs(q.pctChange)}
                          minimumFractionDigits={2}
                          maximumFractionDigits={2}
                          suffix="%"
                        />
                      </span>
                    </>
                  ) : (
                    <span className="flex-1 text-right text-[12px]" style={{ color: "var(--muted)" }}>
                      {loading ? "…" : "—"}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      if (pinnedSym === sym) setPinnedSym(null);
                      onRemoveSymbol(sym);
                    }}
                    aria-label={lang === "vi" ? `Bỏ mã ${sym}` : `Remove ${sym}`}
                    className="inline-flex items-center justify-center min-w-[26px] min-h-[26px] cursor-pointer hover:opacity-100 opacity-55 shrink-0"
                    style={{ color: "var(--muted)" }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>

                {/* Desktop hover / focus floating chart (positioned cleanly to the left of the rail) */}
                {isHoverOpen && !isPinnedOpen ? (
                  <div
                    className="hidden lg:block absolute right-full top-1/2 -translate-y-1/2 mr-3 z-40 w-[280px] pointer-events-none"
                    role="region"
                    aria-label={`${sym} mini chart`}
                  >
                    <LightweightMiniChart
                      symbol={sym}
                      points={pts}
                      loading={historyLoading}
                      lang={lang}
                    />
                  </div>
                ) : null}

                {/* Click/tap expanded inline chart (works smoothly on mobile & desktop) */}
                {isPinnedOpen ? (
                  <div className="mt-2" role="region" aria-label={`${sym} mini chart`}>
                    <LightweightMiniChart
                      symbol={sym}
                      points={pts}
                      loading={historyLoading}
                      lang={lang}
                    />
                  </div>
                ) : null}
              </li>
              );
            })}
          </ul>
          {symbols.length > 5 ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="w-full mt-1.5 py-1 text-[11.5px] font-semibold border-b text-center cursor-pointer hover:underline"
              style={{ borderColor: "var(--line)", color: "var(--accent)" }}
            >
              {expanded
                ? lang === "vi"
                  ? "Thu gọn danh sách ▴"
                  : "Show fewer ▴"
                : lang === "vi"
                  ? `Xem thêm (+${symbols.length - 5} mã) ▾`
                  : `Show ${symbols.length - 5} more ▾`}
            </button>
          ) : null}
        </>
      )}

      {symbols.length < MAX_WATCHLIST_SYMBOLS ? (
        <form onSubmit={handleSubmit} className="mt-2.5 flex items-center gap-1.5">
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
            className="flex-1 min-w-0 min-h-[34px] px-2.5 text-[12.5px] border bg-transparent"
            style={{ borderColor: "var(--line)", color: "var(--ink)" }}
          />
          <button
            type="submit"
            disabled={submitting || !input.trim()}
            className="cta-btn min-h-[34px] px-3 text-[11.5px] font-bold uppercase tracking-[0.05em] cursor-pointer disabled:opacity-45"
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
