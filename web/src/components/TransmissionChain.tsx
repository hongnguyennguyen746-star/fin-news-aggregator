"use client";

import type { TransmissionStep } from "@/lib/topics";

export function TransmissionChain({
  steps,
  lang,
  onNavy = true,
}: {
  steps: TransmissionStep[];
  lang: "vi" | "en";
  onNavy?: boolean;
}) {
  // Never show mock/placeholder chains when structured data is absent.
  if (!steps || steps.length === 0) return null;

  const visibleSteps = steps.slice(0, 4);

  return (
    <div
      className="mt-6 pt-5 border-t"
      style={{ borderColor: onNavy ? "var(--navy-line)" : "var(--line)" }}
      aria-label={lang === "vi" ? "Chuỗi truyền dẫn" : "Transmission chain"}
    >
      <div
        className="text-[11px] font-semibold uppercase tracking-[0.09em] mb-3.5"
        style={{ color: onNavy ? "var(--navy-muted)" : "var(--muted)" }}
      >
        {lang === "vi" ? "Chuỗi truyền dẫn" : "Transmission chain"}
      </div>

      <ol className="flex flex-col md:flex-row md:items-stretch gap-3 md:gap-0">
        {visibleSteps.map((step, idx) => {
          const isInference = step.kind === "inference";
          const label = lang === "vi" ? step.label_vi : step.label_en;
          const detail = lang === "vi" ? step.detail_vi : step.detail_en;

          return (
            <li
              key={`${idx}-${label}`}
              className="flex flex-col md:flex-row md:items-center md:flex-1 min-w-0"
            >
              <div
                className="flex-1 min-w-0 px-3.5 py-3"
                style={{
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
                }}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span
                    className="text-[10.5px] font-semibold uppercase tracking-[0.07em] tabular-nums"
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
                  className="font-editorial text-[16px] leading-[1.28] mb-1"
                  style={{ color: onNavy ? "var(--navy-ink)" : "var(--ink)" }}
                >
                  {label}
                </div>
                <p
                  className="text-[12.5px] leading-[1.45]"
                  style={{ color: onNavy ? "var(--navy-muted)" : "var(--muted)" }}
                >
                  {detail}
                </p>
              </div>

              {idx < visibleSteps.length - 1 ? (
                <>
                  {/* Horizontal animated connector on desktop */}
                  <div
                    aria-hidden="true"
                    className="hidden md:block chain-connector h-[2px] w-6 lg:w-8 shrink-0"
                  />
                  {/* Compact vertical divider on mobile */}
                  <div
                    aria-hidden="true"
                    className="md:hidden h-3 w-[2px] ml-5"
                    style={{ backgroundColor: onNavy ? "var(--navy-line)" : "var(--line)" }}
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
