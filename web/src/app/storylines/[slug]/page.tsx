import { notFound } from "next/navigation";
import { getStorylineDetail } from "@/lib/db";
import { StorylineTimelineClient } from "@/components/StorylineTimelineClient";

export const dynamic = "force-dynamic";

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
