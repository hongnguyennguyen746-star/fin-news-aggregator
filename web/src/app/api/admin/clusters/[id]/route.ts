import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { updateClusterAdmin } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    review_status?: "draft" | "approved" | "hidden";
    bucket?: "daily_feed" | "watchlist" | "timeline_only" | "perspective" | "filtered_out";
    title_en?: string;
    title_vi?: string;
    storyline_slug?: string | null;
  };
  await updateClusterAdmin(decodeURIComponent(id), body);
  return NextResponse.json({ ok: true });
}
