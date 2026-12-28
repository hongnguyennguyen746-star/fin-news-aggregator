import type { Metadata } from "next";
import { getAllStorylineLabels, getPublicClusters, getPublicPolitics, getPublicReports, getStorylines } from "@/lib/db";
import { NewsBriefClient } from "@/components/NewsBriefClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    absolute: "FinBrief — Phân tích vĩ mô Việt Nam",
  },
  description:
    "Tổng hợp tin vĩ mô Việt Nam chọn lọc, chỉ số thị trường trực tiếp (VN-Index, USD/VND, DXY, US 10Y, Brent, Vàng) và phân tích tác động có AI hỗ trợ.",
};

export default async function HomePage() {
  const [clusters, storylineLabels, storylines, reports, politicsItems] = await Promise.all([
    getPublicClusters(),
    getAllStorylineLabels(),
    getStorylines(),
    getPublicReports(20),
    getPublicPolitics(30),
  ]);
  return (
    <NewsBriefClient
      clusters={clusters}
      storylineLabels={storylineLabels}
      storylines={storylines}
      reports={reports}
      politicsItems={politicsItems}
      serverNowMs={Date.now()}
    />
  );
}
