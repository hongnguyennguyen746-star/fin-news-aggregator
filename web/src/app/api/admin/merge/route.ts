import { NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/auth";
import { mergeClustersAdmin } from "@/lib/db";

export async function POST(request: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as {
    target_id?: string;
    source_ids?: string[];
  };
  if (!body.target_id || !Array.isArray(body.source_ids) || body.source_ids.length === 0) {
    return NextResponse.json({ error: "target_id and source_ids[] are required" }, { status: 400 });
  }
  await mergeClustersAdmin(body.target_id, body.source_ids);
  return NextResponse.json({ ok: true });
}
