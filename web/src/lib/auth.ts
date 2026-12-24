import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "finbrief_admin_session";

function getAdminPassword(): string {
  return (process.env.ADMIN_PASSWORD || "admin123").trim();
}

function getSigningSecret(): string {
  return (process.env.ADMIN_SECRET || `finbrief-secret-${getAdminPassword()}`).trim();
}

export function verifyPassword(candidate: string): boolean {
  const expected = Buffer.from(getAdminPassword(), "utf8");
  const actual = Buffer.from(candidate || "", "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function createSessionToken(): string {
  const issuedAt = String(Date.now());
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(issuedAt)
    .digest("hex");
  return `${issuedAt}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  if (!token || !token.includes(".")) return false;
  const [issuedAt, sig] = token.split(".", 2);
  if (!issuedAt || !sig) return false;
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(issuedAt)
    .digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
