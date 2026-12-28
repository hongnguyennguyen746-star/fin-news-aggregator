"use client";

import { Play } from "lucide-react";
import type { VideoItem, VideosPayload } from "@/lib/market";
import { formatDisplayDate } from "@/lib/format";
import { NewsThumbnail } from "./NewsThumbnail";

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
    <section aria-label={lang === "vi" ? "Video nổi bật" : "Featured videos"}>
      <div
        className="border-t-2 pt-2.5 mb-2 flex items-baseline justify-between gap-2"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <h2 className="text-[11.5px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
          {lang === "vi" ? "Video nổi bật" : "Featured videos"}
        </h2>
        <span className="text-[10.5px] font-medium" style={{ color: "var(--muted)" }}>
          VTV24 · TCBS · CNBC
        </span>
      </div>

      {loading && items.length === 0 ? (
        <div className="space-y-2.5">
          {[0, 1, 2].map((n) => (
            <div key={n} className="h-[58px] w-full" style={{ background: "var(--surface)" }} />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="divide-y" style={{ borderColor: "var(--line)" }}>
          {items.map((video) => (
            <article key={`${video.channelKey}-${video.id}`} className="editorial-card py-2.5 first:pt-1 flex items-start gap-2.5 min-w-0 group">
              <a
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="thumb-frame relative shrink-0 block overflow-clip w-[104px] h-[58px] border"
                style={{ background: "var(--surface-subtle)", borderColor: "var(--line)" }}
                aria-label={`${video.channelName}: ${video.title}`}
              >
                <NewsThumbnail
                  src={video.thumbnailUrl.replace("/hqdefault.jpg", "/mqdefault.jpg")}
                  alt=""
                  className="thumb-zoom absolute inset-0 w-full h-full object-cover block"
                />
                <span
                  aria-hidden="true"
                  className="play-badge absolute bottom-1 left-1 inline-flex items-center justify-center w-5 h-5"
                  style={{ background: "rgba(15, 30, 51, 0.88)", color: "#FFFFFF" }}
                >
                  <Play size={10} fill="currentColor" />
                </span>
              </a>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.05em] mb-0.5">
                  <span className="font-bold" style={{ color: "var(--accent)" }}>
                    {video.channelName}
                  </span>
                  {video.publishedAt ? (
                    <span className="font-mono-num" style={{ color: "var(--muted)" }}>
                      · {formatDisplayDate(video.publishedAt, lang).slice(0, 5)}
                    </span>
                  ) : null}
                </div>

                <h3 className="font-editorial text-[13px] leading-[1.3] font-semibold">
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
              </div>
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
