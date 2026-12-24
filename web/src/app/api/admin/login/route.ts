import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, createSessionToken, isAdminConfigured, verifyPassword } from "@/lib/auth";

export async function POST(request: Request) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "Admin access is locked: ADMIN_PASSWORD is not configured on the server." },
      { status: 503 }
    );
  }
  const body = (await request.json().catch(() => ({}))) as { password?: string };
  if (!verifyPassword(body.password || "")) {
    return NextResponse.json({ error: "Invalid password" }, { status: 401 });
  }
  const token = createSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
  return res;
}
