import { sql } from "drizzle-orm";
import { readableScope, type Principal } from "@/lib/acl/authorize";
import type { TenantDb } from "@/lib/db";
import { notes } from "@/lib/db/schema";
import { loadAclIndex } from "./notes";

export type SearchMode = "keyword" | "substring" | "regex";

export type SearchHit = {
  path: string;
  name: string;
  description: string;
  kind: string;
  snippet: string;
};

/**
 * Scoped search. The principal's readable folder prefixes are computed up front
 * and applied as a WHERE clause, so out-of-scope notes never leave Postgres.
 * starts_with() (not LIKE) is used so '_' in folder names can't act as a wildcard.
 */
export async function searchNotes(
  ctx: TenantDb,
  p: Principal,
  query: string,
  mode: SearchMode = "keyword",
  folder?: string,
): Promise<SearchHit[]> {
  const acls = await loadAclIndex(ctx);
  const { allowPrefixes, denyPrefixes } = readableScope(p, acls);
  const arr = (xs: string[]) => sql`ARRAY[${sql.join(xs.map((x) => sql`${x}`), sql`, `)}]::text[]`;

  const match =
    mode === "regex"
      ? sql`${notes.body} ~* ${query}`
      : mode === "substring"
        ? sql`(${notes.body} ILIKE ${"%" + query + "%"} OR ${notes.path} ILIKE ${"%" + query + "%"})`
        : sql`${notes.fts} @@ websearch_to_tsquery('simple', ${query})`;

  const snippet =
    mode === "keyword"
      ? sql`ts_headline('simple', ${notes.body}, websearch_to_tsquery('simple', ${query}), 'MaxFragments=1, MaxWords=24, MinWords=8')`
      : sql`left(${notes.body}, 200)`;

  const scope = sql`(
    EXISTS (SELECT 1 FROM unnest(${arr(allowPrefixes)}) a WHERE starts_with(${notes.path}, a))
    OR NOT EXISTS (SELECT 1 FROM unnest(${arr(denyPrefixes)}) d WHERE starts_with(${notes.path}, d))
  )`;

  const folderFilter = folder
    ? sql`AND starts_with(${notes.path}, ${folder.replace(/\/+$/, "") + "/"})`
    : sql``;

  const rows = await ctx.db.execute<{
    path: string;
    kind: string;
    name: string | null;
    description: string | null;
    snippet: string;
  }>(sql`
    SELECT ${notes.path} AS path,
           ${notes.kind} AS kind,
           ${notes.frontmatter} ->> 'name'        AS name,
           ${notes.frontmatter} ->> 'description' AS description,
           ${snippet} AS snippet
    FROM ${notes}
    WHERE ${notes.tenantId} = ${ctx.tenantId}
      AND ${match}
      AND ${scope}
      ${folderFilter}
    ORDER BY ${notes.updatedAt} DESC
    LIMIT 25
  `);

  return rows.map((r) => ({
    path: r.path,
    name: r.name ?? r.path,
    description: r.description ?? "",
    kind: r.kind,
    snippet: (r.snippet ?? "").trim(),
  }));
}
