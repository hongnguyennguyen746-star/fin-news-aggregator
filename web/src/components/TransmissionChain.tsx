"use client";

import { useState, type CSSProperties } from "react";
import type { TransmissionStep } from "@/lib/topics";

export function TransmissionChain({
  steps,
  lang,
  onNavy = true,
  sourceName = "",
}: {
  steps: TransmissionStep[];
  lang: "vi" | "en";
  onNavy?: boolean;
  sourceName?: string;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  // Never show mock/placeholder chains when structured data is absent.
  if (!steps || steps.length === 0) return null;

  const visibleSteps = steps.slice(0, 4);

  return (
    <div
      className="mt-6 pt-5 border-t"
      style={{ borderColor: onNavy ? "var(--navy-line)" : "var(--line)" }}
      aria-label={lang === "vi" ? "Chuỗi truyền dẫn" : "Transmission chain"}
      onMouseLeave={() => setActiveIdx(null)}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
        <span
          className="text-[11px] font-semibold uppercase tracking-[0.09em]"
          style={{ color: onNavy ? "var(--navy-muted)" : "var(--muted)" }}
        >
          {lang === "vi" ? "Chuỗi truyền dẫn" : "Transmission chain"}
        </span>
        <span
          className="text-[11px]"
          style={{ color: onNavy ? "var(--navy-muted)" : "var(--muted)" }}
        >
          {lang === "vi"
            ? "Rê chuột hoặc nhấn Tab vào từng bước để xem nguồn"
            : "Hover or focus a step to inspect grounding"}
        </span>
      </div>

      <ol className="flex flex-col md:flex-row md:items-stretch gap-3 md:gap-0">
        {visibleSteps.map((step, idx) => {
          const isInference = step.kind === "inference";
          const label = lang === "vi" ? step.label_vi : step.label_en;
          const detail = lang === "vi" ? step.detail_vi : step.detail_en;
          const isActive = activeIdx === idx;
          const isDimmed = activeIdx !== null && !isActive;

          const metaLine = isInference
            ? lang === "vi"
              ? "Suy luận AI · Chưa phải dữ kiện"
              : "AI inference · Analytical projection"
            : sourceName
              ? lang === "vi"
                ? `Nguồn: ${sourceName} · Đã đối chiếu`
                : `Source: ${sourceName} · Verified`
              : lang === "vi"
                ? "Dữ kiện trích từ bài nguồn"
                : "Grounded in source article";

          return (
            <li
              key={`${idx}-${label}`}
              className="flex flex-col md:flex-row md:items-stretch md:flex-1 min-w-0"
            >
              <div
                tabIndex={0}
                onMouseEnter={() => setActiveIdx(idx)}
                onFocus={() => setActiveIdx(idx)}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setActiveIdx((cur) => (cur === idx ? null : cur));
                  }
                }}
                aria-label={`${String(idx + 1).padStart(2, "0")}. ${label}. ${detail}. ${metaLine}`}
                className={`chain-step-card flex-1 min-w-0 px-3.5 py-3 flex flex-col cursor-default ${
                  isActive ? "chain-step-active" : isDimmed ? "chain-step-dimmed" : ""
                }`}
                style={
                  {
                    "--step-i": idx,
                    border: isInference
                      ? `1px dashed ${onNavy ? "#4FE0CC" : "var(--accent)"}`
                      : `1px solid ${onNavy ? "var(--navy-line)" : "var(--line)"}`,
                    backgroundColor: isInference
                      ? onNavy
                        ? "rgba(79, 224, 204, 0.08)"
                        : "rgba(11, 107, 99, 0.05)"
                      : onNavy
                        ? "var(--navy-elevated)"
                        : "var(--surface)",
                  } as CSSProperties
                }
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.07em] font-mono-num"
                    style={{
                      color: isInference
                        ? onNavy
                          ? "#4FE0CC"
                          : "var(--accent)"
                        : onNavy
                          ? "var(--navy-muted)"
                          : "var(--muted)",
                    }}
                  >
                    {String(idx + 1).padStart(2, "0")} ·{" "}
                    {isInference
                      ? lang === "vi"
                        ? "Suy luận"
                        : "Inference"
                      : lang === "vi"
                        ? "Dữ kiện"
                        : "Fact"}
                  </span>
                </div>
                <div
                  className="font-editorial text-[15.5px] font-bold leading-[1.28] mb-1"
                  style={{ color: onNavy ? "var(--navy-ink)" : "var(--ink)" }}
                >
                  {label}
                </div>
                <p
                  className="text-[12.5px] leading-[1.45] mb-2.5"
                  style={{ color: onNavy ? "var(--navy-muted)" : "var(--muted)" }}
                >
                  {detail}
                </p>
                <div
                  className="chain-step-meta mt-auto pt-1.5 border-t text-[10.5px] leading-[1.35] font-medium min-h-[24px]"
                  style={{
                    borderColor: onNavy ? "var(--navy-line)" : "var(--line)",
                    color: isInference
                      ? onNavy
                        ? "#4FE0CC"
                        : "var(--accent)"
                      : onNavy
                        ? "var(--navy-muted)"
                        : "var(--muted)",
                  }}
                >
                  {metaLine}
                </div>
              </div>

              {idx < visibleSteps.length - 1 ? (
                <>
                  {/* Horizontal animated connector on desktop */}
                  <div
                    aria-hidden="true"
                    className="hidden md:block self-center chain-connector h-[2px] w-5 lg:w-6 shrink-0"
                  />
                  {/* Vertical animated connector on mobile */}
                  <div
                    aria-hidden="true"
                    className="md:hidden chain-connector-v h-4 w-[2px] ml-5"
                  />
                </>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
