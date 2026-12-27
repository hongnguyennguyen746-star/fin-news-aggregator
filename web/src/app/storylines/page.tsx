import type { Metadata } from "next";
import { getStorylines } from "@/lib/db";
import { StorylinesClient } from "@/components/StorylinesClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Chủ đề vĩ mô đang theo dõi",
  description:
    "Theo dõi diễn biến các chủ đề vĩ mô Việt Nam và quốc tế nổi bật (từ 2 sự kiện trở lên): lãi suất NHNN, tín dụng, lạm phát, tỷ giá, thương mại và dầu thô.",
};

export default async function StorylinesPage() {
  const storylines = await getStorylines();
  return <StorylinesClient storylines={storylines} />;
}
