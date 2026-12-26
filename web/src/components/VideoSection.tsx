"use client";

import { Play } from "lucide-react";
import type { VideoItem, VideosPayload } from "@/lib/market";
import { NewsThumbnail } from "./NewsThumbnail";

function formatVideoDate(iso: string): string {
  if (!iso) return "";
  return iso.slice(0, 10);
}

export function VideoSection({
  data,
  loading,
  lang,
}: {
  data: VideosPayload | null;
  loading: boolean;
  lang: "vi" | "en";
}) {
  const items: VideoItem[] = data?.items || [];
  const unavailable = data?.unavailableChannels || [];

  return (
    <section
      className="panel-card p-4 reveal-item"
      style={{ animationDelay: "120ms" }}
      aria-label={lang === "vi" ? "Video nổi bật" : "Featured videos"}
    >
      <div
        className="pb-2.5 mb-3 border-b-2 flex items-baseline justify-between gap-2"
        style={{ borderColor: "var(--accent)" }}
      >
        <h2 className="text-[12px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
          {lang === "vi" ? "Video nổi bật" : "Featured videos"}
        </h2>
        <span className="text-[11px] font-medium" style={{ color: "var(--muted)" }}>
          VTV24 · TCBS · CNBC
        </span>
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-4">
          {[0, 1].map((n) => (
            <div key={n} className="aspect-[16/9] w-full" style={{ background: "var(--surface)" }} />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="divide-y" style={{ borderColor: "var(--line)" }}>
          {items.map((video) => (
            <article key={`${video.channelKey}-${video.id}`} className="editorial-card py-3.5 first:pt-1 flex flex-col min-w-0 group">
              <a
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="thumb-frame relative block mb-2 rounded-lg overflow-clip aspect-[16/9] w-full"
                style={{ background: "var(--surface-subtle)" }}
                aria-label={`${video.channelName}: ${video.title}`}
              >
                <NewsThumbnail
                  src={video.thumbnailUrl.replace("/hqdefault.jpg", "/mqdefault.jpg")}
                  alt=""
                  className="thumb-zoom absolute inset-0 w-full h-full object-cover block"
                />
                <span
                  aria-hidden="true"
                  className="play-badge absolute bottom-2 left-2 rounded-md inline-flex items-center justify-center w-7 h-7"
                  style={{ background: "rgba(11, 25, 44, 0.88)", color: "#FFFFFF" }}
                >
                  <Play size={13} fill="currentColor" />
                </span>
              </a>

              <div className="flex items-center gap-2 text-[10.5px] uppercase tracking-[0.05em] mb-1">
                <span className="font-bold" style={{ color: "var(--urgent)" }}>
                  {video.channelName}
                </span>
                {video.publishedAt ? (
                  <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                    {formatVideoDate(video.publishedAt)}
                  </span>
                ) : null}
              </div>

              <h3 className="text-[13.5px] leading-[1.35] font-bold">
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="headline-reveal line-clamp-2"
                  style={{ color: "var(--ink)" }}
                >
                  {video.title}
                </a>
              </h3>
            </article>
          ))}
        </div>
      ) : null}

      {unavailable.length > 0 ? (
        <p
          className="mt-3 pt-2.5 border-t text-[11.5px] flex flex-wrap items-center gap-x-2 gap-y-1"
          style={{ borderColor: "var(--line)", color: "var(--muted)" }}
        >
          <span>
            {lang === "vi"
              ? "Tạm chưa tải được video:"
              : "Temporarily unavailable:"}
          </span>
          {unavailable.map((ch) => (
            <a
              key={ch.key}
              href={ch.handleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold hover:underline"
              style={{ color: "var(--accent)" }}
            >
              {ch.name} ↗
            </a>
          ))}
        </p>
      ) : null}
    </section>
  );
}
