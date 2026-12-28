import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { updateReportAdmin } from "@/lib/db";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    review_status?: "approved" | "hidden";
    is_pinned?: boolean;
  };
  await updateReportAdmin(decodeURIComponent(id), body);
  return NextResponse.json({ ok: true });
}
