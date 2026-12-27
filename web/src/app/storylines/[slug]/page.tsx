import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStorylineDetail } from "@/lib/db";
import { StorylineTimelineClient } from "@/components/StorylineTimelineClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const detail = await getStorylineDetail(decodeURIComponent(slug));
  if (!detail) {
    return {
      title: "Không tìm thấy chủ đề",
      description: "Chủ đề vĩ mô này không tồn tại hoặc chưa đủ số sự kiện công khai.",
    };
  }
  const s = detail.storyline;
  return {
    title: s.title_vi || s.title_en,
    description: `Dòng thời gian ${s.event_count} sự kiện (${s.major_count} bước ngoặt) thuộc chủ đề ${s.title_vi || s.title_en} trên FinBrief.`,
  };
}

export default async function StorylineDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await getStorylineDetail(decodeURIComponent(slug));
  if (!detail) {
    notFound();
  }
  return <StorylineTimelineClient storyline={detail.storyline} events={detail.events} />;
}
