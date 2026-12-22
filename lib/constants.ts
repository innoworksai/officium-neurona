// ── Server-side limits & enums (single source of truth) ──────────────────────
// Mirrors bouwplan §2. These are enforced in the context-engine, never
// trusted from the client.

export const LIMITS = {
  /** Max body size of a single note, in bytes. */
  NOTE_BYTES: 50_000,
  /** Max notes under one folder prefix. */
  NOTES_PER_FOLDER: 200,
  /** Hard cap on path depth. */
  MAX_DEPTH: 6,
  /** Soft cap the UI/Librarian nudges toward. */
  PROMPTED_DEPTH: 4,
  /** Reads a single MCP turn may perform. */
  READS_PER_TURN: 20,
  /** Token budget surfaced to clients per turn (advisory). */
  TURN_TOKEN_BUDGET: 40_000,
} as const;

export const ROLES = ["admin", "member", "readonly"] as const;
export type Role = (typeof ROLES)[number];

export const NOTE_KINDS = ["note", "index", "log"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];

/** Where a mutation came from — recorded on every audit row. */
export const ACTOR_CLIENTS = ["web", "chatgpt", "claude", "other", "librarian"] as const;
export type ActorClient = (typeof ACTOR_CLIENTS)[number];

export const PLANS = ["free", "team", "business"] as const;
export type Plan = (typeof PLANS)[number];

/** Reserved top-level folders with special semantics (see authorize()). */
export const PERSONAL_ROOT = "persoon"; // persoon/{userId}/**  — hard-scoped to one user
export const SYSTEM_OWNER = "app"; // frontmatter.owner === 'app' → read-only for tenants

/** Canonical names for the always-present per-tenant entry points. */
export const ROOT_INDEX_PATH = "tenant/index.md";
