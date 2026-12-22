import type { Role } from "@/lib/constants";
import { ROOT_INDEX_PATH } from "@/lib/constants";
import {
  ancestorFolders,
  folderOf,
  isPersonalSpace,
  isSystemPath,
  personalOwnerId,
} from "@/lib/context-engine/paths";

// The single authorization function. Every MCP tool, every web API route and
// the search query (as a prefix list) route their access decisions through here.
// It is pure: same inputs → same output, so it is unit-tested to death.
//
// Decision semantics (bouwplan §3.3):
//   'write' — read + create/update/delete
//   'read'  — read only
//   'none'  — INVISIBLE. Not "denied" — the path is absent from list_files,
//             search results and reads. The model cannot leak what it never sees.

export type Decision = "read" | "write" | "none";

const PERSONAL_PREFIX = "persoon/";

export type Principal = {
  userId: string;
  tenantId: string;
  role: Role;
  groups: string[]; // group ids the user belongs to
};

export type AclEntry = {
  /** folder this ACL guards, e.g. 'bedrijf/hr' */
  folderPath: string;
  allowedRoles: string[];
  allowedGroups: string[];
};

/** folderPath → entry. Pass every folder_acls row for the tenant. */
export type AclIndex = Map<string, AclEntry>;

export function buildAclIndex(entries: AclEntry[]): AclIndex {
  const m: AclIndex = new Map();
  for (const e of entries) m.set(e.folderPath, e);
  return m;
}

function nearestAcl(folder: string, index: AclIndex): AclEntry | undefined {
  // Deepest matching folder wins → walk ancestors from deepest to shallowest.
  const chain = ancestorFolders(folder);
  for (let i = chain.length - 1; i >= 0; i--) {
    const hit = index.get(chain[i]);
    if (hit) return hit;
  }
  return undefined;
}

function inScope(p: Principal, acl: AclEntry): boolean {
  if (acl.allowedRoles.includes(p.role)) return true;
  return acl.allowedGroups.some((g) => p.groups.includes(g));
}

export function authorize(p: Principal, path: string, acls: AclIndex): Decision {
  // 1. Personal space is hard-scoped, checked BEFORE any ACL.
  if (isPersonalSpace(path)) {
    const owner = personalOwnerId(path);
    return owner && owner === p.userId ? "write" : "none";
  }

  // 2. App/system files are read-only for every tenant member, never writable.
  if (isSystemPath(path)) return "read";

  // 3. Root index: admins curate it; everyone else may read it.
  if (path === ROOT_INDEX_PATH) return p.role === "admin" ? "write" : "read";

  // 4. Walk up to the nearest folder ACL.
  const acl = nearestAcl(folderOf(path), acls);

  // 4a. No ACL on the path → open tree by default within the tenant.
  if (!acl) return p.role === "readonly" ? "read" : "write";

  // 4b. ACL present but principal out of scope → invisible.
  if (!inScope(p, acl)) return "none";

  // 4c. In scope → readonly reads, everyone else writes.
  return p.role === "readonly" ? "read" : "write";
}

/** True if the principal may at least see the path. */
export function canRead(p: Principal, path: string, acls: AclIndex): boolean {
  return authorize(p, path, acls) !== "none";
}

export function canWrite(p: Principal, path: string, acls: AclIndex): boolean {
  return authorize(p, path, acls) === "write";
}

/**
 * Folder prefixes the principal can read, precomputed for SQL scoping. Returns
 * either {all:true} (open tenant, no readable-blocking ACLs) or an allow/deny
 * pair the search query applies as path-prefix filters. This keeps scoping in
 * the database, not in JS after the fact.
 */
export function readableScope(
  p: Principal,
  acls: AclIndex,
): { allowPrefixes: string[]; denyPrefixes: string[] } {
  const allow: string[] = [`${PERSONAL_PREFIX}${p.userId}/`];
  const deny: string[] = [];
  for (const acl of acls.values()) {
    if (inScope(p, acl)) allow.push(`${acl.folderPath}/`);
    else deny.push(`${acl.folderPath}/`);
  }
  // Other users' personal spaces are always denied (own space is in `allow`,
  // which the search query treats as an override of `deny`).
  deny.push(PERSONAL_PREFIX);
  return { allowPrefixes: allow, denyPrefixes: deny };
}
