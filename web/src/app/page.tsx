import { getPublicClusters, getPublishedEditions } from "@/lib/db";
import { NewsBriefClient } from "@/components/NewsBriefClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [clusters, editions] = await Promise.all([getPublicClusters(), getPublishedEditions(6)]);
  return <NewsBriefClient clusters={clusters} editions={editions} />;
}
