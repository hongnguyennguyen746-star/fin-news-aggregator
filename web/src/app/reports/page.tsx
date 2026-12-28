import type { Metadata } from "next";
import { getPublicReports } from "@/lib/db";
import { ReportsClient } from "@/components/ReportsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Phân tích chuyên sâu — Báo cáo CTCK & Substack Vĩ mô",
  description:
    "Tổng hợp báo cáo vĩ mô, chiến lược thị trường từ các CTCK Việt Nam (SSI, TCBS, MBS, BSC, KIS…) và bài phân tích có biểu đồ từ Substack vĩ mô quốc tế.",
};

export default async function ReportsPage() {
  const reports = await getPublicReports(48);
  return <ReportsClient reports={reports} />;
}
