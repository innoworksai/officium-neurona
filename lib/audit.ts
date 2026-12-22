import type { ActorClient } from "@/lib/constants";
import type { TenantDb } from "@/lib/db";
import { auditLog } from "@/lib/db/schema";

export type AuditAction =
  | "note.create"
  | "note.update"
  | "note.delete"
  | "note.move"
  | "acl.change"
  | "member.invite"
  | "member.update"
  | "member.remove"
  | "export.vault"
  | "auth.login"
  | "auth.oauth_grant"
  | `kaart.${string}`;

export type AuditEntry = {
  actorUserId?: string | null;
  actorClient: ActorClient;
  aiModel?: string | null;
  action: AuditAction;
  notePath?: string | null;
  diff?: unknown;
};

/**
 * Append one audit row. MUST be called inside the same transaction as the
 * mutation it records (bouwplan §2: "Every mutation calls writeAudit() in
 * the same transaction. No exceptions."). Pass the tx-scoped ctx from ctx.tx().
 */
export async function writeAudit(ctx: TenantDb, entry: AuditEntry): Promise<void> {
  await ctx.db.insert(auditLog).values({
    tenantId: ctx.tenantId,
    actorUserId: entry.actorUserId ?? null,
    actorClient: entry.actorClient,
    aiModel: entry.aiModel ?? null,
    action: entry.action,
    notePath: entry.notePath ?? null,
    diff: (entry.diff as object) ?? null,
  });
}
