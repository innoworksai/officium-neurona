import { createHash } from "node:crypto";
import { z } from "zod";
import { normalizePath } from "./paths";

// Frontmatter is the small structured header every note carries. name +
// description are required (they power list_files one-liners and search weight).
export const frontmatterSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().min(1).max(500),
  tags: z.array(z.string().max(40)).max(20).optional(),
  owner: z.string().max(64).optional(), // 'app' marks a system file
  readonly: z.boolean().optional(),
});

export type Frontmatter = z.infer<typeof frontmatterSchema>;

/** Optimistic-lock token: stable hash of frontmatter + body. */
export function hashNote(frontmatter: unknown, body: string): string {
  const canonical = JSON.stringify(frontmatter ?? {}, Object.keys(frontmatter ?? {}).sort());
  return createHash("sha256").update(canonical).update("\n").update(body).digest("hex").slice(0, 32);
}

/**
 * Pull outbound links from a note body: both wiki-links [[a/b/c]] and relative
 * markdown links to .md files. Returns normalized, deduped target paths.
 */
export function extractLinks(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(/\[\[([^\]]+)\]\]/g)) {
    let t = m[1].split("|")[0].trim(); // [[path|alias]]
    if (t && !t.endsWith(".md")) t = `${t}.md`;
    if (t) out.add(normalizePath(t));
  }
  for (const m of body.matchAll(/\]\(([^)]+\.md)\)/g)) {
    const t = m[1].trim();
    if (t && !/^https?:\/\//.test(t)) out.add(normalizePath(t));
  }
  return [...out];
}
