import { isAdminAuthenticated, isAdminConfigured } from "@/lib/auth";
import { getLatestEditionForAdmin } from "@/lib/db";
import { AdminClient } from "@/components/AdminClient";

export const dynamic = "force-dynamic";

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
      />
    );
  }
  const { edition, clusters, health } = await getLatestEditionForAdmin();
  return (
    <AdminClient
      authenticated={true}
      adminLocked={false}
      edition={edition}
      clusters={clusters}
      health={health}
    />
  );
}
