import { and, eq } from "drizzle-orm";
import type { Principal } from "@/lib/acl/authorize";
import type { Role } from "@/lib/constants";
import { ROLES } from "@/lib/constants";
import { systemDb } from "@/lib/db";
import { groupMembers, groups, memberships } from "@/lib/db/schema";

/**
 * Build the Principal (role + group ids) for a user within a tenant. Returns
 * null if the user is not a member of the tenant. The single source of the
 * identity that authorize() consumes — used by both web routes and MCP.
 */
export async function loadPrincipal(
  userId: string,
  tenantId: string,
): Promise<Principal | null> {
  const [m] = await systemDb
    .select({ role: memberships.role })
    .from(memberships)
    .where(and(eq(memberships.userId, userId), eq(memberships.tenantId, tenantId)))
    .limit(1);
  if (!m) return null;

  const grows = await systemDb
    .select({ id: groups.id })
    .from(groupMembers)
    .innerJoin(groups, eq(groups.id, groupMembers.groupId))
    .where(and(eq(groupMembers.userId, userId), eq(groups.tenantId, tenantId)));

  const role: Role = (ROLES as readonly string[]).includes(m.role) ? (m.role as Role) : "member";
  return { userId, tenantId, role, groups: grows.map((g) => g.id) };
}
