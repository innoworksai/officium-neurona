import { sql } from "drizzle-orm";
import {
  boolean,
  customType,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

// Postgres full-text-search vector. Drizzle has no native tsvector type, so we
// declare a thin custom type; the column is GENERATED in the database (below).
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

// ── Tenancy ──────────────────────────────────────────────────────────────────

export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  plan: text("plan").notNull().default("free"),
  settings: jsonb("settings").notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name"),
  image: text("image"),
  // null for social-only accounts; scrypt hash otherwise (lib/auth/password.ts)
  passwordHash: text("password_hash"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memberships = pgTable(
  "memberships",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull().default("member"), // 'admin' | 'member' | 'readonly'
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.userId] })],
);

export const groups = pgTable(
  "groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
  },
  (t) => [unique("groups_tenant_name").on(t.tenantId, t.name)],
);

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: uuid("group_id")
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.groupId, t.userId] })],
);

export const tenantDomains = pgTable(
  "tenant_domains",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    domain: text("domain").notNull(),
    verifyToken: text("verify_token").notNull(),
    verified: boolean("verified").notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.domain] })],
);

// ── The context tree ───────────────────────────────────────────────────────

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    path: text("path").notNull(), // 'bedrijf/financieel/q2-forecast.md'
    kind: text("kind").notNull().default("note"), // 'note' | 'index' | 'log'
    frontmatter: jsonb("frontmatter").notNull().default({}),
    body: text("body").notNull().default(""),
    bodyHash: text("body_hash").notNull(), // optimistic-lock token
    // GENERATED in the DB from body + frontmatter.name/description; see migration.
    fts: tsvector("fts").generatedAlwaysAs(
      sql`to_tsvector('simple', coalesce(body, '') || ' ' || coalesce(frontmatter ->> 'name', '') || ' ' || coalesce(frontmatter ->> 'description', ''))`,
    ),
    createdBy: uuid("created_by"),
    updatedBy: uuid("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("notes_tenant_path").on(t.tenantId, t.path),
    index("notes_fts_idx").using("gin", t.fts),
    index("notes_path_trgm_idx").using("gin", sql`${t.path} gin_trgm_ops`),
    index("notes_body_trgm_idx").using("gin", sql`${t.body} gin_trgm_ops`),
  ],
);

export const noteVersions = pgTable("note_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  noteId: uuid("note_id")
    .notNull()
    .references(() => notes.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  frontmatter: jsonb("frontmatter").notNull().default({}),
  hash: text("hash").notNull(),
  author: uuid("author"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const noteLinks = pgTable(
  "note_links",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    fromPath: text("from_path").notNull(),
    toPath: text("to_path").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.tenantId, t.fromPath, t.toPath] }),
    index("note_links_to_idx").on(t.tenantId, t.toPath),
  ],
);

// ── Governance ──────────────────────────────────────────────────────────────

export const folderAcls = pgTable(
  "folder_acls",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    folderPath: text("folder_path").notNull(), // 'bedrijf/hr'
    allowedRoles: text("allowed_roles").array().notNull().default(sql`'{}'`),
    allowedGroups: uuid("allowed_groups").array().notNull().default(sql`'{}'`),
  },
  (t) => [unique("folder_acls_tenant_folder").on(t.tenantId, t.folderPath)],
);

export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id"),
    actorClient: text("actor_client").notNull(), // 'web'|'chatgpt'|'claude'|'other'|'librarian'
    aiModel: text("ai_model"),
    action: text("action").notNull(), // 'note.create' | 'acl.change' | ...
    notePath: text("note_path"),
    diff: jsonb("diff"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_tenant_time_idx").on(t.tenantId, t.createdAt)],
);

// ── Auth (own minimal layer — swap-in seam for better-auth, see lib/auth) ─────

export const sessions = pgTable("sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  token: text("token").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// OAuth 2.1 Authorization Server tables (we are AS + RS for MCP clients).
export const oauthClients = pgTable("oauth_clients", {
  id: text("id").primaryKey(), // client_id (DCR-generated)
  name: text("name").notNull(),
  redirectUris: text("redirect_uris").array().notNull().default(sql`'{}'`),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const oauthCodes = pgTable("oauth_codes", {
  code: text("code").primaryKey(),
  clientId: text("client_id").notNull(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge"), // PKCE S256
  scope: text("scope").notNull().default(""),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const oauthTokens = pgTable("oauth_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  jti: text("jti").notNull().unique(), // access-token id (for revocation)
  refreshToken: text("refresh_token").unique(),
  clientId: text("client_id").notNull(),
  userId: uuid("user_id").notNull(),
  tenantId: uuid("tenant_id").notNull(),
  client: text("client").notNull().default("other"), // chatgpt|claude|other
  scope: text("scope").notNull().default(""),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
});

// ── De kaart: vijf delen, één structuur (Officium Neurona) ─────────────────
//
//   Koers       waar je heen wilt en de afspraken die altijd gelden
//   Afdelingen  per afdeling één eigenaar en waarvoor hij er is
//   Processen   aanleiding, resultaat, stappen en wie wat doet
//   Mensen      wie je hebt, wat ze kunnen
//   Systemen    welke tools, wie de eigenaar is en welke data waar staat
//
// Vrije kennis (werkwijzen, afspraken, uitleg) blijft in `notes`.

const tenantRef = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "cascade" });
const stamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Eén rij per bedrijf. De inhoud is een vast document (lib/kaart/model.ts → Koers). */
export const koers = pgTable("koers", {
  tenantId: uuid("tenant_id")
    .primaryKey()
    .references(() => tenants.id, { onDelete: "cascade" }),
  data: jsonb("data").notNull().default({}),
  updatedBy: uuid("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const mensen = pgTable(
  "mensen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: tenantRef(),
    naam: text("naam").notNull(),
    functie: text("functie").notNull().default(""),
    email: text("email"),
    vaardigheden: text("vaardigheden").array().notNull().default(sql`'{}'`),
    /** Gekoppeld login-account, als deze persoon zelf inlogt. */
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    ...stamps(),
  },
  (t) => [unique("mensen_tenant_naam").on(t.tenantId, t.naam)],
);

export const afdelingen = pgTable(
  "afdelingen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: tenantRef(),
    naam: text("naam").notNull(),
    doel: text("doel").notNull().default(""),
    eigenaarId: uuid("eigenaar_id").references(() => mensen.id, { onDelete: "set null" }),
    volgorde: text("volgorde").notNull().default(""),
    ...stamps(),
  },
  (t) => [unique("afdelingen_tenant_naam").on(t.tenantId, t.naam)],
);

export const systemen = pgTable(
  "systemen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: tenantRef(),
    naam: text("naam").notNull(),
    soort: text("soort").notNull().default(""), // 'boekhouding' | 'crm' | 'mail' | ...
    eigenaarId: uuid("eigenaar_id").references(() => mensen.id, { onDelete: "set null" }),
    /** Welke data staat hier, en waar (EU/VS, cloud/lokaal). */
    data: text("data").notNull().default(""),
    ...stamps(),
  },
  (t) => [unique("systemen_tenant_naam").on(t.tenantId, t.naam)],
);

export const processen = pgTable(
  "processen",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: tenantRef(),
    afdelingId: uuid("afdeling_id")
      .notNull()
      .references(() => afdelingen.id, { onDelete: "cascade" }),
    titel: text("titel").notNull(),
    aanleiding: text("aanleiding").notNull().default(""),
    resultaat: text("resultaat").notNull().default(""),
    /** 'dagelijks' | 'wekelijks' | 'maandelijks' | 'kwartaal' | 'jaarlijks' | 'soms' */
    frequentie: text("frequentie").notNull().default("soms"),
    eigenaarId: uuid("eigenaar_id").references(() => mensen.id, { onDelete: "set null" }),
    /** Wie weet hoe dit werkt (naast de eigenaar). Eén persoon = lampje. */
    kenners: uuid("kenners").array().notNull().default(sql`'{}'`),
    /** [{stap, wie, systeem, tijd, handwerk, knelpunt}] — zie lib/kaart/model.ts */
    stappen: jsonb("stappen").notNull().default([]),
    /** [{naam, impact, haalbaarheid, horizon, effect, mens}] — AI-kansen */
    kansen: jsonb("kansen").notNull().default([]),
    toelichting: text("toelichting").notNull().default(""),
    ...stamps(),
  },
  (t) => [
    unique("processen_tenant_afdeling_titel").on(t.tenantId, t.afdelingId, t.titel),
    index("processen_tenant_idx").on(t.tenantId),
  ],
);

// ── Inferred types ───────────────────────────────────────────────────────────
export type Tenant = typeof tenants.$inferSelect;
export type User = typeof users.$inferSelect;
export type Note = typeof notes.$inferSelect;
export type NewNote = typeof notes.$inferInsert;
export type FolderAcl = typeof folderAcls.$inferSelect;
export type Membership = typeof memberships.$inferSelect;
