"use client";

import { useEffect, useRef } from "react";
import { AreaSeries, ColorType, createChart, type Time } from "lightweight-charts";

export interface StockHistoryPoint {
  time: string;
  value: number;
}

function isDarkActive(): boolean {
  if (typeof document === "undefined") return false;
  const explicit = document.documentElement.dataset.theme;
  if (explicit === "dark") return true;
  if (explicit === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function InlineSparkline({
  points,
  className = "",
}: {
  points: StockHistoryPoint[];
  className?: string;
}) {
  if (!points || points.length < 2) {
    return <span className={`inline-block w-[46px] h-[16px] shrink-0 ${className}`} aria-hidden="true" />;
  }

  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const w = 46;
  const h = 16;
  const padY = 2;

  const coords = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - padY - ((v - min) / span) * (h - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");

  const first = values[0];
  const last = values[values.length - 1];
  const stroke =
    last > first ? "var(--positive)" : last < first ? "var(--negative)" : "var(--muted)";

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className={`shrink-0 overflow-visible ${className}`}
      aria-hidden="true"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
        className="sparkline-draw"
        points={coords}
      />
    </svg>
  );
}

export function LightweightMiniChart({
  symbol,
  points,
  loading,
  lang,
}: {
  symbol: string;
  points: StockHistoryPoint[];
  loading: boolean;
  lang: "vi" | "en";
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  const first = points.length > 0 ? points[0] : null;
  const last = points.length > 0 ? points[points.length - 1] : null;
  const minVal = points.length > 0 ? Math.min(...points.map((p) => p.value)) : 0;
  const maxVal = points.length > 0 ? Math.max(...points.map((p) => p.value)) : 0;
  const periodPct =
    first && last && first.value > 0 ? ((last.value - first.value) / first.value) * 100 : 0;
  const isUp = periodPct >= 0;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || points.length < 2) return;

    const dark = isDarkActive();
    const bg = dark ? "#0F1929" : "#FFFFFF";
    const text = dark ? "#94A3B8" : "#475569";
    const grid = dark ? "#1E2E46" : "#E8EEF5";
    const lineColor = isUp ? (dark ? "#34D399" : "#047857") : dark ? "#FB7185" : "#B91C1C";
    const topColor = isUp
      ? dark
        ? "rgba(52, 211, 153, 0.24)"
        : "rgba(4, 120, 87, 0.16)"
      : dark
        ? "rgba(251, 113, 133, 0.24)"
        : "rgba(185, 28, 28, 0.16)";
    const bottomColor = isUp
      ? dark
        ? "rgba(52, 211, 153, 0.0)"
        : "rgba(4, 120, 87, 0.0)"
      : dark
        ? "rgba(251, 113, 133, 0.0)"
        : "rgba(185, 28, 28, 0.0)";

    const chart = createChart(el, {
      width: el.clientWidth || 260,
      height: 120,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: text,
        fontSize: 10,
        attributionLogo: false,
      },
      grid: {
        vertLines: { visible: false },
        horzLines: { color: grid },
      },
      rightPriceScale: {
        borderVisible: false,
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderVisible: false,
        fixLeftEdge: true,
        fixRightEdge: true,
        tickMarkFormatter: (time: Time) => {
          const s = String(time);
          return s.length === 10 ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s;
        },
      },
      crosshair: {
        vertLine: { width: 1, color: grid, labelVisible: false },
        horzLine: { width: 1, color: grid },
      },
      handleScroll: false,
      handleScale: false,
    });

    const series = chart.addSeries(AreaSeries, {
      lineColor,
      topColor,
      bottomColor,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerRadius: 3,
    });

    series.setData(points.map((p) => ({ time: p.time as Time, value: p.value })));
    chart.timeScale().fitContent();

    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width;
      if (w && w > 0) chart.applyOptions({ width: Math.floor(w) });
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
    };
  }, [points, isUp]);

  const fmtDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

  return (
    <div
      className="w-full border p-3 text-[11.5px] tabular-nums"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--line)",
        color: "var(--ink)",
        boxShadow: "0 8px 24px rgba(15, 23, 42, 0.14)",
      }}
    >
      <div className="flex items-baseline justify-between gap-2 pb-2 mb-2 border-b" style={{ borderColor: "var(--line)" }}>
        <div className="flex items-baseline gap-2">
          <span className="font-bold text-[13px] tracking-[0.02em]">{symbol}</span>
          <span style={{ color: "var(--muted)" }}>
            {points.length > 0
              ? `${points.length} ${lang === "vi" ? "phiên" : "sessions"}`
              : lang === "vi"
                ? "Lịch sử giá"
                : "Price history"}
          </span>
        </div>
        {points.length >= 2 ? (
          <span
            className="font-semibold"
            style={{ color: isUp ? "var(--positive)" : "var(--negative)" }}
          >
            {isUp ? "+" : ""}
            {periodPct.toFixed(2)}%
          </span>
        ) : null}
      </div>

      {loading && points.length === 0 ? (
        <div className="h-[120px] flex items-center justify-center" style={{ color: "var(--muted)" }}>
          {lang === "vi" ? "Đang tải dữ liệu lịch sử…" : "Loading history…"}
        </div>
      ) : points.length < 2 ? (
        <div className="h-[96px] flex items-center justify-center" style={{ color: "var(--muted)" }}>
          {lang === "vi" ? "Chưa có dữ liệu lịch sử từ VNDirect." : "No historical data from VNDirect."}
        </div>
      ) : (
        <>
          <div ref={containerRef} className="w-full h-[120px]" />
          <div
            className="mt-2 pt-1.5 border-t flex items-center justify-between text-[10.5px]"
            style={{ borderColor: "var(--line)", color: "var(--muted)" }}
          >
            <span>
              {lang === "vi" ? "Thấp/Cao:" : "L/H:"}{" "}
              <strong style={{ color: "var(--ink)" }}>
                {minVal.toFixed(2)} – {maxVal.toFixed(2)}
              </strong>
            </span>
            <span>
              {first && last ? `${fmtDate(first.time)} – ${fmtDate(last.time)}` : ""} · VNDirect
            </span>
          </div>
        </>
      )}
    </div>
  );
}
