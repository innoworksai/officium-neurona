import { and, asc, desc, eq, like } from "drizzle-orm";
import type { ActorClient } from "@/lib/constants";
import { LIMITS, NOTE_KINDS } from "@/lib/constants";
import {
  authorize,
  buildAclIndex,
  canRead,
  canWrite,
  type AclIndex,
  type Principal,
} from "@/lib/acl/authorize";
import { writeAudit } from "@/lib/audit";
import type { TenantDb } from "@/lib/db";
import { folderAcls, noteLinks, notes, noteVersions } from "@/lib/db/schema";
import { extractLinks, frontmatterSchema, hashNote, type Frontmatter } from "./frontmatter";
import {
  ancestorFolders,
  folderOf,
  indexPathFor,
  validateNotePath,
} from "./paths";

export class EngineError extends Error {
  constructor(
    public code:
      | "not_found"
      | "forbidden"
      | "exists"
      | "too_large"
      | "folder_full"
      | "invalid",
    message: string,
  ) {
    super(message);
  }
}

export type NoteView = {
  path: string;
  kind: string;
  frontmatter: Frontmatter;
  body: string;
  hash: string;
  updatedAt: Date;
};

export type FileEntry = {
  path: string;
  kind: string;
  name: string;
  description: string;
};

export type WriteResult =
  | { ok: true; note: NoteView }
  | { ok: false; conflict: true; current: NoteView };

// ── ACL loading ──────────────────────────────────────────────────────────────

export async function loadAclIndex(ctx: TenantDb): Promise<AclIndex> {
  const rows = await ctx.db
    .select()
    .from(folderAcls)
    .where(eq(folderAcls.tenantId, ctx.tenantId));
  return buildAclIndex(
    rows.map((r) => ({
      folderPath: r.folderPath,
      allowedRoles: r.allowedRoles,
      allowedGroups: r.allowedGroups,
    })),
  );
}

function toView(row: typeof notes.$inferSelect): NoteView {
  return {
    path: row.path,
    kind: row.kind,
    frontmatter: row.frontmatter as Frontmatter,
    body: row.body,
    hash: row.bodyHash,
    updatedAt: row.updatedAt,
  };
}

// ── Reads ──────────────────────────────────────────────────────────────────

/** Tree listing — only paths the principal may at least read. */
export async function listFiles(
  ctx: TenantDb,
  p: Principal,
  folder?: string,
): Promise<FileEntry[]> {
  const acls = await loadAclIndex(ctx);
  const where = folder
    ? and(eq(notes.tenantId, ctx.tenantId), like(notes.path, `${folder}/%`))
    : eq(notes.tenantId, ctx.tenantId);
  const rows = await ctx.db
    .select({
      path: notes.path,
      kind: notes.kind,
      frontmatter: notes.frontmatter,
    })
    .from(notes)
    .where(where)
    .orderBy(asc(notes.path));
  return rows
    .filter((r) => canRead(p, r.path, acls))
    .map((r) => {
      const fm = r.frontmatter as Frontmatter;
      return { path: r.path, kind: r.kind, name: fm?.name ?? r.path, description: fm?.description ?? "" };
    });
}

/** Read one note, or null if missing OR invisible to the principal. */
export async function readNote(
  ctx: TenantDb,
  p: Principal,
  path: string,
): Promise<NoteView | null> {
  const clean = validateNotePath(path);
  const acls = await loadAclIndex(ctx);
  if (!canRead(p, clean, acls)) return null; // invisible, not "denied"
  const [row] = await ctx.db
    .select()
    .from(notes)
    .where(and(eq(notes.tenantId, ctx.tenantId), eq(notes.path, clean)))
    .limit(1);
  return row ? toView(row) : null;
}

export async function listVersions(ctx: TenantDb, p: Principal, path: string) {
  const note = await readNote(ctx, p, path);
  if (!note) return [];
  const [row] = await ctx.db
    .select({ id: notes.id })
    .from(notes)
    .where(and(eq(notes.tenantId, ctx.tenantId), eq(notes.path, path)))
    .limit(1);
  if (!row) return [];
  return ctx.db
    .select()
    .from(noteVersions)
    .where(eq(noteVersions.noteId, row.id))
    .orderBy(desc(noteVersions.createdAt));
}

// ── Writes ─────────────────────────────────────────────────────────────────

function assertSize(body: string) {
  if (Buffer.byteLength(body, "utf8") > LIMITS.NOTE_BYTES)
    throw new EngineError("too_large", `note exceeds ${LIMITS.NOTE_BYTES} bytes`);
}

async function existing(ctx: TenantDb, path: string) {
  const [row] = await ctx.db
    .select()
    .from(notes)
    .where(and(eq(notes.tenantId, ctx.tenantId), eq(notes.path, path)))
    .limit(1);
  return row ?? null;
}

/** Create the index.md for each ancestor folder that has none yet. */
async function ensureFolderIndexes(
  ctx: TenantDb,
  p: Principal,
  acls: AclIndex,
  folder: string,
  actorClient: ActorClient,
  skipPath?: string,
) {
  for (const f of ancestorFolders(folder)) {
    const idxPath = indexPathFor(f);
    if (idxPath === skipPath) continue; // don't pre-create the note we're inserting
    if (await existing(ctx, idxPath)) continue;
    if (authorize(p, idxPath, acls) !== "write") continue;
    const fm: Frontmatter = {
      name: f.split("/").pop() ?? f,
      description: `Index van ${f}`,
    };
    const body = `# ${fm.name}\n\nAutomatisch aangemaakte index.\n`;
    await ctx.db.insert(notes).values({
      tenantId: ctx.tenantId,
      path: idxPath,
      kind: "index",
      frontmatter: fm,
      body,
      bodyHash: hashNote(fm, body),
      createdBy: p.userId,
      updatedBy: p.userId,
    });
  }
}

export async function createNote(
  ctx: TenantDb,
  p: Principal,
  input: { path: string; frontmatter: unknown; body: string; kind?: string },
  actorClient: ActorClient,
  aiModel?: string,
): Promise<NoteView> {
  const path = validateNotePath(input.path);
  const fm = frontmatterSchema.parse(input.frontmatter);
  const body = input.body ?? "";
  const kind = input.kind && (NOTE_KINDS as readonly string[]).includes(input.kind) ? input.kind : "note";
  assertSize(body);

  const acls = await loadAclIndex(ctx);
  if (!canWrite(p, path, acls)) throw new EngineError("forbidden", "no write access to this path");
  if (await existing(ctx, path)) throw new EngineError("exists", "a note already exists at this path");

  const folder = folderOf(path);
  const childCount = await ctx.db.$count(
    notes,
    and(eq(notes.tenantId, ctx.tenantId), like(notes.path, `${folder}/%`)),
  );
  if (childCount >= LIMITS.NOTES_PER_FOLDER)
    throw new EngineError("folder_full", `folder has reached ${LIMITS.NOTES_PER_FOLDER} notes`);

  return ctx.tx(async (tx) => {
    await ensureFolderIndexes(tx, p, acls, folder, actorClient, path);
    const hash = hashNote(fm, body);
    const [row] = await tx.db
      .insert(notes)
      .values({
        tenantId: tx.tenantId,
        path,
        kind,
        frontmatter: fm,
        body,
        bodyHash: hash,
        createdBy: p.userId,
        updatedBy: p.userId,
      })
      .returning();
    await tx.db.insert(noteVersions).values({
      noteId: row.id,
      body,
      frontmatter: fm,
      hash,
      author: p.userId,
    });
    await syncLinks(tx, path, body);
    await writeAudit(tx, {
      actorUserId: p.userId,
      actorClient,
      aiModel,
      action: "note.create",
      notePath: path,
    });
    return toView(row);
  });
}

export async function updateNote(
  ctx: TenantDb,
  p: Principal,
  input: { path: string; body: string; frontmatter?: unknown; baseHash: string },
  actorClient: ActorClient,
  aiModel?: string,
): Promise<WriteResult> {
  const path = validateNotePath(input.path);
  assertSize(input.body);
  const acls = await loadAclIndex(ctx);
  if (!canWrite(p, path, acls)) throw new EngineError("forbidden", "no write access to this path");

  const current = await existing(ctx, path);
  if (!current) throw new EngineError("not_found", "note does not exist");

  // Compare-and-set on the hash; mismatch → hand the caller the current version.
  if (current.bodyHash !== input.baseHash) {
    return { ok: false, conflict: true, current: toView(current) };
  }

  const fm = input.frontmatter
    ? frontmatterSchema.parse(input.frontmatter)
    : (current.frontmatter as Frontmatter);
  const body = input.body;
  const hash = hashNote(fm, body);

  return ctx.tx(async (tx) => {
    const [row] = await tx.db
      .update(notes)
      .set({ body, frontmatter: fm, bodyHash: hash, updatedBy: p.userId, updatedAt: new Date() })
      .where(and(eq(notes.tenantId, tx.tenantId), eq(notes.path, path)))
      .returning();
    await tx.db.insert(noteVersions).values({
      noteId: row.id,
      body,
      frontmatter: fm,
      hash,
      author: p.userId,
    });
    await syncLinks(tx, path, body);
    await writeAudit(tx, {
      actorUserId: p.userId,
      actorClient,
      aiModel,
      action: "note.update",
      notePath: path,
    });
    return { ok: true, note: toView(row) };
  });
}

export async function deleteNote(
  ctx: TenantDb,
  p: Principal,
  path: string,
  actorClient: ActorClient,
  aiModel?: string,
): Promise<void> {
  const clean = validateNotePath(path);
  const acls = await loadAclIndex(ctx);
  if (!canWrite(p, clean, acls)) throw new EngineError("forbidden", "no write access to this path");
  const current = await existing(ctx, clean);
  if (!current) throw new EngineError("not_found", "note does not exist");
  await ctx.tx(async (tx) => {
    await tx.db
      .delete(notes)
      .where(and(eq(notes.tenantId, tx.tenantId), eq(notes.path, clean)));
    await tx.db
      .delete(noteLinks)
      .where(and(eq(noteLinks.tenantId, tx.tenantId), eq(noteLinks.fromPath, clean)));
    await writeAudit(tx, {
      actorUserId: p.userId,
      actorClient,
      aiModel,
      action: "note.delete",
      notePath: clean,
    });
  });
}

export async function moveNote(
  ctx: TenantDb,
  p: Principal,
  from: string,
  to: string,
  actorClient: ActorClient,
  aiModel?: string,
): Promise<NoteView> {
  const src = validateNotePath(from);
  const dst = validateNotePath(to);
  const acls = await loadAclIndex(ctx);
  if (!canWrite(p, src, acls) || !canWrite(p, dst, acls))
    throw new EngineError("forbidden", "no write access to source or destination");
  const current = await existing(ctx, src);
  if (!current) throw new EngineError("not_found", "source note does not exist");
  if (await existing(ctx, dst)) throw new EngineError("exists", "destination already exists");

  return ctx.tx(async (tx) => {
    await ensureFolderIndexes(tx, p, acls, folderOf(dst), actorClient);
    const [row] = await tx.db
      .update(notes)
      .set({ path: dst, updatedBy: p.userId, updatedAt: new Date() })
      .where(and(eq(notes.tenantId, tx.tenantId), eq(notes.path, src)))
      .returning();
    await tx.db
      .update(noteLinks)
      .set({ fromPath: dst })
      .where(and(eq(noteLinks.tenantId, tx.tenantId), eq(noteLinks.fromPath, src)));
    await writeAudit(tx, {
      actorUserId: p.userId,
      actorClient,
      aiModel,
      action: "note.move",
      notePath: dst,
      diff: { from: src, to: dst },
    });
    return toView(row);
  });
}

/** Append-only log entry. Server enforces the '## [ISO] entry' line prefix. */
export async function appendLog(
  ctx: TenantDb,
  p: Principal,
  input: { entry: string; scope?: string },
  actorClient: ActorClient,
  aiModel?: string,
): Promise<NoteView> {
  const logPath = input.scope
    ? `${input.scope.replace(/\/+$/, "")}/log.md`
    : `persoon/${p.userId}/log.md`;
  const path = validateNotePath(logPath);
  const acls = await loadAclIndex(ctx);
  if (!canWrite(p, path, acls)) throw new EngineError("forbidden", "no write access to the log");

  const line = `## [${new Date().toISOString()}] ${input.entry.replace(/\n+/g, " ").trim()}\n`;
  const current = await existing(ctx, path);

  if (!current) {
    const fm: Frontmatter = { name: "Log", description: "Append-only logboek" };
    return createNote(ctx, p, { path, frontmatter: fm, body: line, kind: "log" }, actorClient, aiModel);
  }
  const body = `${current.body}${line}`;
  assertSize(body);
  const res = await updateNote(
    ctx,
    p,
    { path, body, baseHash: current.bodyHash },
    actorClient,
    aiModel,
  );
  if (!res.ok) throw new EngineError("invalid", "log was modified concurrently, retry");
  return res.note;
}

// ── Links ──────────────────────────────────────────────────────────────────

async function syncLinks(ctx: TenantDb, fromPath: string, body: string) {
  await ctx.db
    .delete(noteLinks)
    .where(and(eq(noteLinks.tenantId, ctx.tenantId), eq(noteLinks.fromPath, fromPath)));
  const targets = extractLinks(body).filter((t) => t !== fromPath);
  if (targets.length === 0) return;
  await ctx.db
    .insert(noteLinks)
    .values(targets.map((to) => ({ tenantId: ctx.tenantId, fromPath, toPath: to })))
    .onConflictDoNothing();
}
