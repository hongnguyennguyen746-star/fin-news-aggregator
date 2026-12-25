import { NextRequest, NextResponse } from "next/server";
import { getPublicClusters } from "@/lib/db";

export const dynamic = "force-dynamic";

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const clusters = await getPublicClusters();
  const daily = clusters.filter((c) => c.bucket === "daily_feed").slice(0, 25);

  const itemsXml = daily
    .map((c) => {
      const link = `${origin}/news/${encodeURIComponent(c.id)}`;
      const title = c.title_vi || c.title_en;
      const summary =
        c.evidence_level === "title_only"
          ? "Chưa đủ dữ kiện."
          : c.so_what_vi || c.vn_implication_vi || c.so_what_en || "";
      const pubDate = c.published_at ? new Date(c.published_at) : new Date();
      const validPub = Number.isNaN(pubDate.getTime()) ? new Date() : pubDate;

      return [
        "    <item>",
        `      <title>${escapeXml(title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(link)}</guid>`,
        `      <pubDate>${validPub.toUTCString()}</pubDate>`,
        `      <description>${escapeXml(summary)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const rss = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>FinBrief — Phân tích vĩ mô Việt Nam</title>",
    `    <link>${escapeXml(origin)}</link>`,
    `    <atom:link href="${escapeXml(`${origin}/feed.xml`)}" rel="self" type="application/rss+xml" />`,
    "    <description>Bản tin chọn lọc giúp hiểu tin vĩ mô Việt Nam có nghĩa là gì: tăng trưởng, lạm phát, lãi suất, tỷ giá và dòng vốn lớn.</description>",
    "    <language>vi</language>",
    itemsXml,
    "  </channel>",
    "</rss>",
  ].join("\n");

  return new NextResponse(rss, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
