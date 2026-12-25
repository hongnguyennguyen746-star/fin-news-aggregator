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
      className="max-w-[1180px] mx-auto px-4 sm:px-6 pb-16"
      aria-label={lang === "vi" ? "Video nổi bật" : "Featured videos"}
    >
      <div
        className="border-t-2 pt-3 mb-5 flex items-baseline justify-between gap-4"
        style={{ borderColor: "var(--line-strong)" }}
      >
        <h2 className="text-[13px] font-bold uppercase tracking-[0.08em]" style={{ color: "var(--ink)" }}>
          {lang === "vi" ? "Video nổi bật" : "Featured videos"}
        </h2>
        <span className="text-[12px]" style={{ color: "var(--muted)" }}>
          VTV24 · TCBS · CNBC TV
        </span>
      </div>

      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {[0, 1, 2, 3].map((n) => (
            <div key={n} className="aspect-[16/9]" style={{ background: "var(--surface)" }} />
          ))}
        </div>
      ) : items.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-6">
          {items.map((video) => (
            <article key={`${video.channelKey}-${video.id}`} className="flex flex-col min-w-0 group">
              <a
                href={video.url}
                target="_blank"
                rel="noopener noreferrer"
                className="relative block mb-2.5 overflow-clip aspect-[16/9]"
                style={{ background: "var(--surface)" }}
                aria-label={`${video.channelName}: ${video.title}`}
              >
                <NewsThumbnail
                  src={video.thumbnailUrl}
                  alt=""
                  className="w-full h-full object-cover block"
                />
                <span
                  aria-hidden="true"
                  className="absolute bottom-2 left-2 inline-flex items-center justify-center w-7 h-7"
                  style={{ background: "rgba(11, 13, 18, 0.85)", color: "#FFFFFF" }}
                >
                  <Play size={13} fill="currentColor" />
                </span>
              </a>

              <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.05em] mb-1">
                <span className="font-bold" style={{ color: "var(--urgent)" }}>
                  {video.channelName}
                </span>
                {video.publishedAt ? (
                  <span className="tabular-nums" style={{ color: "var(--muted)" }}>
                    {formatVideoDate(video.publishedAt)}
                  </span>
                ) : null}
              </div>

              <h3 className="text-[14.5px] leading-[1.35] font-bold">
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:underline line-clamp-2"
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
          className="mt-4 pt-3 border-t text-[12px] flex flex-wrap items-center gap-x-2 gap-y-1"
          style={{ borderColor: "var(--line)", color: "var(--muted)" }}
        >
          <span>
            {lang === "vi"
              ? "Nguồn tạm chưa phản hồi RSS:"
              : "Temporarily unavailable via RSS:"}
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
          <span>
            {lang === "vi"
              ? "(cấu hình YOUTUBE_API_KEY miễn phí để tự kéo ổn định hơn)"
              : "(set free YOUTUBE_API_KEY for more reliable updates)"}
          </span>
        </p>
      ) : null}
    </section>
  );
}
