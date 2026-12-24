import crypto from "node:crypto";
import { cookies } from "next/headers";

export const ADMIN_COOKIE_NAME = "finbrief_admin_session";

function getAdminPassword(): string | null {
  const pwd = (process.env.ADMIN_PASSWORD || "").trim();
  return pwd.length > 0 ? pwd : null;
}

export function isAdminConfigured(): boolean {
  return getAdminPassword() !== null;
}

function getSigningSecret(): string | null {
  const explicit = (process.env.ADMIN_SECRET || "").trim();
  if (explicit.length > 0) return explicit;
  const pwd = getAdminPassword();
  return pwd ? `finbrief-hmac-${pwd}` : null;
}

export function verifyPassword(candidate: string): boolean {
  const configured = getAdminPassword();
  if (!configured) return false;
  const expected = Buffer.from(configured, "utf8");
  const actual = Buffer.from(candidate || "", "utf8");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function createSessionToken(): string {
  const secret = getSigningSecret();
  if (!secret) {
    throw new Error("ADMIN_PASSWORD is not configured");
  }
  const issuedAt = String(Date.now());
  const sig = crypto.createHmac("sha256", secret).update(issuedAt).digest("hex");
  return `${issuedAt}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): boolean {
  const secret = getSigningSecret();
  if (!secret || !token || !token.includes(".")) return false;
  const [issuedAt, sig] = token.split(".", 2);
  if (!issuedAt || !sig) return false;
  const expectedSig = crypto.createHmac("sha256", secret).update(issuedAt).digest("hex");
  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function isAdminAuthenticated(): Promise<boolean> {
  if (!isAdminConfigured()) return false;
  const cookieStore = await cookies();
  const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
