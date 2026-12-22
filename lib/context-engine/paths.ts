import { LIMITS, PERSONAL_ROOT, SYSTEM_OWNER } from "@/lib/constants";

// Paths are POSIX-style, relative, no leading slash, '.md' on leaf notes.
//   'bedrijf/financieel/q2-forecast.md'
// Folders are the same string minus the leaf, e.g. 'bedrijf/financieel'.

const SEGMENT_RE = /^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$/i;

export function segments(path: string): string[] {
  return path.split("/").filter(Boolean);
}

/** Normalize: trim, drop leading/trailing slashes, collapse doubles, lowercase. */
export function normalizePath(input: string): string {
  return input
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .replace(/\/{2,}/g, "/")
    .toLowerCase();
}

export class PathError extends Error {}

/** Validate a note path or throw PathError. Returns the normalized path. */
export function validateNotePath(input: string): string {
  const path = normalizePath(input);
  const segs = segments(path);
  if (segs.length === 0) throw new PathError("path is empty");
  if (segs.length > LIMITS.MAX_DEPTH)
    throw new PathError(`path too deep (max ${LIMITS.MAX_DEPTH})`);
  for (const s of segs) {
    if (s === "." || s === "..") throw new PathError("path traversal is not allowed");
    const bare = s.endsWith(".md") ? s.slice(0, -3) : s;
    if (!SEGMENT_RE.test(bare)) throw new PathError(`invalid path segment: "${s}"`);
  }
  if (!path.endsWith(".md")) throw new PathError("note path must end in .md");
  return path;
}

/** The folder that directly contains a note path ('' = tenant root). */
export function folderOf(notePath: string): string {
  const segs = segments(notePath);
  segs.pop();
  return segs.join("/");
}

/**
 * Folder prefixes from root down to (and including) the given folder, deepest
 * last. For 'a/b/c' → ['a', 'a/b', 'a/b/c'].
 */
export function ancestorFolders(folder: string): string[] {
  const segs = segments(folder);
  const out: string[] = [];
  for (let i = 1; i <= segs.length; i++) out.push(segs.slice(0, i).join("/"));
  return out;
}

export function isPersonalSpace(path: string): boolean {
  return segments(path)[0] === PERSONAL_ROOT;
}

/** The userId that owns a persoon/{userId}/** path, or null. */
export function personalOwnerId(path: string): string | null {
  const segs = segments(path);
  return segs[0] === PERSONAL_ROOT && segs[1] ? segs[1] : null;
}

export function isSystemPath(path: string): boolean {
  return segments(path)[0] === SYSTEM_OWNER;
}

/** The canonical index note path for a folder ('' → tenant/index.md). */
export function indexPathFor(folder: string): string {
  return folder ? `${folder}/index.md` : "tenant/index.md";
}
