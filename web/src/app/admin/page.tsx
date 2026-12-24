import { isAdminAuthenticated } from "@/lib/auth";
import { getLatestEditionForAdmin } from "@/lib/db";
import { AdminClient } from "@/components/AdminClient";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const authed = await isAdminAuthenticated();
  if (!authed) {
    return <AdminClient authenticated={false} edition={null} clusters={[]} health={[]} />;
  }
  const { edition, clusters, health } = await getLatestEditionForAdmin();
  return <AdminClient authenticated={true} edition={edition} clusters={clusters} health={health} />;
}
