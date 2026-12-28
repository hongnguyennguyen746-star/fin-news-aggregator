import type { Metadata } from "next";
import { isAdminAuthenticated, isAdminConfigured } from "@/lib/auth";
import { getAdminReports, getLatestEditionForAdmin } from "@/lib/db";
import { AdminClient } from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Quản trị duyệt tin",
  description: "Hàng đợi duyệt và biên tập bản tin nội bộ FinBrief.",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const configured = isAdminConfigured();
  if (!configured) {
    return (
      <AdminClient
        authenticated={false}
        adminLocked={true}
        edition={null}
        clusters={[]}
        health={[]}
        reports={[]}
      />
    );
  }
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return (
      <AdminClient
        authenticated={false}
        adminLocked={false}
        edition={null}
        clusters={[]}
        health={[]}
        reports={[]}
      />
    );
  }
  const [{ edition, clusters, health }, reports] = await Promise.all([
    getLatestEditionForAdmin(),
    getAdminReports(),
  ]);
  return (
    <AdminClient
      authenticated={true}
      adminLocked={false}
      edition={edition}
      clusters={clusters}
      health={health}
      reports={reports}
    />
  );
}
