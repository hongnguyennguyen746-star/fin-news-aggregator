import { getAllStorylineLabels, getPublicClusters, getStorylines } from "@/lib/db";
import { NewsBriefClient } from "@/components/NewsBriefClient";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [clusters, storylineLabels, storylines] = await Promise.all([
    getPublicClusters(),
    getAllStorylineLabels(),
    getStorylines(),
  ]);
  return (
    <NewsBriefClient
      clusters={clusters}
      storylineLabels={storylineLabels}
      storylines={storylines}
      serverNowMs={Date.now()}
    />
  );
}
