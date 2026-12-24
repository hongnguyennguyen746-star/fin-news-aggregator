import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { publishEditionAdmin } from "@/lib/db";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  await publishEditionAdmin(decodeURIComponent(id));
  return NextResponse.json({ ok: true });
}
