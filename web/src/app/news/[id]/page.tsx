import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getClusterDetail, getStorylineDetail } from "@/lib/db";
import { NewsDetailClient } from "@/components/NewsDetailClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const item = await getClusterDetail(decodeURIComponent(id));
  if (!item) {
    return {
      title: "Không tìm thấy bài viết",
      description: "Bài phân tích vĩ mô này không tồn tại hoặc đã được gỡ khỏi bản tin FinBrief.",
    };
  }
  const title = item.title_vi || item.title_en;
  const rawDesc =
    item.evidence_level === "title_only"
      ? `Tin từ ${item.primary_source_name} — chưa đủ dữ kiện để phân tích chi tiết.`
      : (item.so_what_vi || item.vn_implication_vi || item.so_what_en || "").replace(/\s+/g, " ").trim();
  const description =
    rawDesc.length > 160 ? `${rawDesc.slice(0, 157).trimEnd()}…` : rawDesc || `Phân tích vĩ mô Việt Nam từ nguồn ${item.primary_source_name}.`;
  return { title, description };
}

export default async function NewsDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await getClusterDetail(decodeURIComponent(id));
  if (!item) {
    notFound();
  }
  let topicLabel: { vi: string; en: string } | null = null;
  if (item.storyline_slug) {
    const detail = await getStorylineDetail(item.storyline_slug);
    if (detail) {
      topicLabel = { vi: detail.storyline.title_vi, en: detail.storyline.title_en };
    }
  }
  return <NewsDetailClient item={item} topicLabel={topicLabel} />;
}
