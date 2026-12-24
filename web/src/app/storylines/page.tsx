import Link from "next/link";
import { getStorylines } from "@/lib/db";
import { StorylinesClient } from "@/components/StorylinesClient";

export const dynamic = "force-dynamic";

export default async function StorylinesPage() {
  const storylines = await getStorylines();
  return <StorylinesClient storylines={storylines} />;
}
