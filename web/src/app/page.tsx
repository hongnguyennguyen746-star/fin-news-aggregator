import { getAllStorylineLabels, getPublicClusters } from "@/lib/db";
import { NewsBriefClient } from "@/components/NewsBriefClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [clusters, storylineLabels] = await Promise.all([
    getPublicClusters(),
    getAllStorylineLabels(),
  ]);
  return <NewsBriefClient clusters={clusters} storylineLabels={storylineLabels} />;
}
