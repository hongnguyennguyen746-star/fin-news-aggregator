"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalLink, Layers } from "lucide-react";
import type { ClusterRecord, EditionRecord } from "@/lib/db";
import { Masthead, useLangAndTheme } from "./ThemeAndLangBar";

const SLOT_LABELS: Record<string, string> = {
  morning: "Morning Edition (Pre-Open)",
  midday: "Midday Edition",
  evening: "Evening Edition (Post-Close)",
};

export function NewsBriefClient({
  clusters,
  editions,
}: {
  clusters: ClusterRecord[];
  editions: EditionRecord[];
}) {
  const { lang, updateLang, dark, toggleDark } = useLangAndTheme();
  const [tab, setTab] = useState<"daily_feed" | "perspective">("daily_feed");
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return clusters.filter((c) => {
      if (c.bucket !== tab) return false;
      if (!q) return true;
      const hay = [
        c.title_en,
        c.title_vi,
        c.storyline_slug || "",
        c.primary_source_name,
        c.vn_implication_en,
        c.vn_implication_vi,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [clusters, tab, query]);

  const groupedByEdition = useMemo(() => {
    const map = new Map<string, { label: string; items: ClusterRecord[] }>();
    for (const item of filtered) {
      const key = item.edition_id;
      const slotLabel = SLOT_LABELS[item.edition_slot || ""] || item.edition_slot || "Edition";
      const label = item.edition_date ? `${item.edition_date} · ${slotLabel}` : key;
      const group = map.get(key) || { label, items: [] };
      group.items.push(item);
      map.set(key, group);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const dailyCount = clusters.filter((c) => c.bucket === "daily_feed").length;
  const perspCount = clusters.filter((c) => c.bucket === "perspective").length;

  return (
    <div className="max-w-4xl mx-auto px-5 py-8">
      <Masthead
        activeNav="brief"
        lang={lang}
        onLangChange={updateLang}
        dark={dark}
        onToggleDark={toggleDark}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("daily_feed")}
            className="px-4 py-1.5 rounded-full text-sm font-semibold border cursor-pointer"
            style={
              tab === "daily_feed"
                ? { background: "var(--ink)", color: "var(--bg)", borderColor: "var(--ink)" }
                : { background: "var(--surface)", color: "var(--ink)", borderColor: "var(--line)" }
            }
          >
            Daily Brief ({dailyCount})
          </button>
          <button
            type="button"
            onClick={() => setTab("perspective")}
            className="px-4 py-1.5 rounded-full text-sm font-semibold border cursor-pointer"
            style={
              tab === "perspective"
                ? { background: "var(--ink)", color: "var(--bg)", borderColor: "var(--ink)" }
                : { background: "var(--surface)", color: "var(--ink)", borderColor: "var(--line)" }
            }
          >
            Perspective ({perspCount})
          </button>
        </div>

        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search headline, storyline, source…"
          className="px-3 py-1.5 text-sm rounded-md border w-full sm:w-64"
          style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--ink)" }}
        />
      </div>

      {editions.length === 0 || groupedByEdition.length === 0 ? (
        <div
          className="rounded-lg border border-dashed p-10 text-center text-sm"
          style={{ borderColor: "var(--line)", background: "var(--surface)", color: "var(--muted)" }}
        >
          <p className="font-semibold text-base mb-1" style={{ color: "var(--ink)" }}>
            No published items in this view yet.
          </p>
          <p>
            Run <code className="px-1.5 py-0.5 rounded" style={{ background: "var(--surface-alt)" }}>python -m src.ingest --auto-publish</code> or approve drafts in{" "}
            <Link href="/admin" className="underline" style={{ color: "var(--accent)" }}>
              /admin
            </Link>
            .
          </p>
        </div>
      ) : (
        <div className="space-y-10">
          {groupedByEdition.map(([edId, group]) => (
            <section key={edId}>
              <div
                className="flex items-center justify-between border-b pb-2 mb-5 text-xs font-semibold uppercase tracking-wider"
                style={{ borderColor: "var(--line)", color: "var(--accent)" }}
              >
                <span>{group.label}</span>
                <span>{group.items.length} stories</span>
              </div>

              <div className="divide-y" style={{ borderColor: "var(--line)" }}>
                {group.items.map((item) => {
                  const primaryTitle = lang === "vi" ? item.title_vi : item.title_en;
                  const bullets = lang === "vi" && item.bullets_vi.length ? item.bullets_vi : item.bullets_en;
                  const vnImp = lang === "vi" ? item.vn_implication_vi : item.vn_implication_en;
                  const reason = lang === "vi" ? item.reason_vi : item.reason_en;

                  return (
                    <article key={item.id} className="py-6 first:pt-0">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs mb-2">
                            <span
                              className="px-2 py-0.5 rounded font-semibold"
                              style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                            >
                              Tier {item.best_tier}
                            </span>
                            <span className="font-semibold" style={{ color: "var(--ink)" }}>
                              {item.primary_source_name}
                            </span>
                            <span style={{ color: "var(--muted)" }}>
                              · {item.independent_source_count} independent source
                              {item.independent_source_count > 1 ? "s" : ""}
                            </span>
                            {item.rehash_count > 0 && (
                              <span style={{ color: "var(--muted)" }}>
                                · {item.rehash_count} rehash collapsed
                              </span>
                            )}
                            {item.primary_via_gnews && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[11px]"
                                style={{ background: "var(--warn-bg)", color: "var(--warn)" }}
                              >
                                via Google News RSS
                              </span>
                            )}
                            {item.storyline_slug && (
                              <Link
                                href={`/storylines/${encodeURIComponent(item.storyline_slug)}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-medium hover:underline"
                                style={{ background: "var(--surface-alt)", color: "var(--accent)" }}
                              >
                                <Layers size={11} />#{item.storyline_slug}
                              </Link>
                            )}
                          </div>

                          <h2 className="font-editorial text-xl font-bold leading-snug mb-1">
                            <a
                              href={item.primary_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:underline inline-flex items-baseline gap-1.5"
                            >
                              <span>{primaryTitle}</span>
                              <ExternalLink size={13} className="inline shrink-0 opacity-60" />
                            </a>
                          </h2>

                          {lang === "both" && item.title_vi && item.title_vi !== item.title_en && (
                            <p className="text-sm mb-2" style={{ color: "var(--muted)" }}>
                              {item.title_vi}
                            </p>
                          )}

                          {bullets.length > 0 && (
                            <ul className="list-disc pl-5 mt-2 space-y-1 text-sm">
                              {bullets.map((b, i) => (
                                <li key={i}>{b}</li>
                              ))}
                            </ul>
                          )}

                          {vnImp && (
                            <div
                              className="mt-3 px-3 py-2 rounded-md text-xs border-l-2"
                              style={{
                                background: "var(--surface-alt)",
                                borderColor: "var(--accent)",
                              }}
                            >
                              <span className="font-semibold uppercase tracking-wide mr-1.5" style={{ color: "var(--accent)" }}>
                                Vietnam Impact:
                              </span>
                              <span>{vnImp}</span>
                            </div>
                          )}

                          <details className="mt-3 text-xs" style={{ color: "var(--muted)" }}>
                            <summary className="cursor-pointer font-medium hover:underline">
                              Why selected · Score {item.total_score.toFixed(1)}/100
                              {item.reference_sources.length > 0
                                ? ` · ${item.reference_sources.length} reference source(s)`
                                : ""}
                            </summary>
                            <div className="mt-2 space-y-2 pl-2">
                              <p>{reason}</p>
                              <div className="flex flex-wrap gap-2 font-mono text-[11px]">
                                <span className="px-2 py-0.5 rounded" style={{ background: "var(--surface-alt)" }}>
                                  Impact {item.impact_norm}
                                </span>
                                <span className="px-2 py-0.5 rounded" style={{ background: "var(--surface-alt)" }}>
                                  Consensus {item.consensus_norm}
                                </span>
                                <span className="px-2 py-0.5 rounded" style={{ background: "var(--surface-alt)" }}>
                                  VN Rel {item.vn_relevance_norm}
                                </span>
                                <span className="px-2 py-0.5 rounded" style={{ background: "var(--surface-alt)" }}>
                                  Novelty {item.novelty_norm}
                                </span>
                              </div>
                              {item.reference_sources.length > 0 && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <span className="font-semibold">Sources / Đối chiếu:</span>
                                  {item.reference_sources.map((ref, idx) => (
                                    <a
                                      key={idx}
                                      href={ref.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="underline"
                                      style={{ color: "var(--accent)" }}
                                    >
                                      {ref.source_name} (T{ref.tier}
                                      {ref.paywall ? ", paywall" : ""})
                                    </a>
                                  ))}
                                </div>
                              )}
                            </div>
                          </details>
                        </div>

                        <div
                          className="shrink-0 w-14 text-center py-2 rounded-md font-bold text-base tabular-nums"
                          style={{ background: "var(--good-bg)", color: "var(--good)" }}
                          title="Rubric score (0-100)"
                        >
                          {item.total_score.toFixed(1)}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
