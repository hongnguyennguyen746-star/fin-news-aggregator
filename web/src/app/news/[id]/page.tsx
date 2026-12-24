import { notFound } from "next/navigation";
import { getClusterDetail, getStorylineDetail } from "@/lib/db";
import { NewsDetailClient } from "@/components/NewsDetailClient";

export const dynamic = "force-dynamic";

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
