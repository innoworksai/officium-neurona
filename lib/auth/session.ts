import { randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import type { Principal } from "@/lib/acl/authorize";
import { systemDb } from "@/lib/db";
import { memberships, sessions, tenants, users } from "@/lib/db/schema";
import { loadPrincipal } from "./principal";

const COOKIE = "neurona_sessie";
const TENANT_COOKIE = "neurona_bedrijf";
const SESSION_DAYS = 30;

export async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86400_000);
  await systemDb.insert(sessions).values({ token, userId, expiresAt });
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return token;
}

export async function destroySession(): Promise<void> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await systemDb.delete(sessions).where(eq(sessions.token, token));
  jar.delete(COOKIE);
}

export type SessionContext = {
  user: { id: string; email: string; name: string | null };
  tenantId: string;
  tenantSlug: string;
  principal: Principal;
};

/** Resolve the logged-in user + active tenant + principal, or null. */
export async function getSession(): Promise<SessionContext | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;

  const [row] = await systemDb
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date())))
    .limit(1);
  if (!row) return null;

  // Active tenant: cookie hint, else first membership.
  const wanted = jar.get(TENANT_COOKIE)?.value;
  const mine = await systemDb
    .select({ tenantId: memberships.tenantId, slug: tenants.slug })
    .from(memberships)
    .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
    .where(eq(memberships.userId, row.user.id));
  if (mine.length === 0) return null;
  const active = mine.find((m) => m.tenantId === wanted) ?? mine[0];

  const principal = await loadPrincipal(row.user.id, active.tenantId);
  if (!principal) return null;

  return {
    user: { id: row.user.id, email: row.user.email, name: row.user.name },
    tenantId: active.tenantId,
    tenantSlug: active.slug,
    principal,
  };
}

export async function setActiveTenant(tenantId: string): Promise<void> {
  const jar = await cookies();
  jar.set(TENANT_COOKIE, tenantId, { sameSite: "lax", path: "/" });
}
