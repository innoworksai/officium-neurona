"use client";

import { useState } from "react";

type FileEntry = { path: string; kind: string; name: string; description: string };
type Note = {
  path: string;
  kind: string;
  frontmatter: { name: string; description: string; tags?: string[] };
  body: string;
  hash: string;
};
type Hit = { path: string; name: string; description: string; kind: string; snippet: string };

export function LibraryClient({ initialFiles }: { initialFiles: FileEntry[] }) {
  const [files, setFiles] = useState<FileEntry[]>(initialFiles);
  const [note, setNote] = useState<Note | null>(null);
  const [body, setBody] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [banner, setBanner] = useState<{ kind: "err" | "ok"; msg: string } | null>(null);
  const [q, setQ] = useState("");
  const [mode, setMode] = useState("keyword");
  const [hits, setHits] = useState<Hit[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);

  async function refreshFiles() {
    const r = await fetch("/api/notes");
    if (r.ok) setFiles((await r.json()).files);
  }

  async function open(path: string) {
    setBanner(null);
    setHits(null);
    const r = await fetch(`/api/notes/read?path=${encodeURIComponent(path)}`);
    if (!r.ok) {
      setBanner({ kind: "err", msg: "Kon het document niet openen." });
      return;
    }
    const n: Note = (await r.json()).note;
    setNote(n);
    setBody(n.body);
    setName(n.frontmatter.name);
    setDesc(n.frontmatter.description);
  }

  async function save() {
    if (!note) return;
    setBusy(true);
    setBanner(null);
    const r = await fetch("/api/notes/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        path: note.path,
        body,
        baseHash: note.hash,
        frontmatter: { name, description: desc, tags: note.frontmatter.tags },
      }),
    });
    setBusy(false);
    if (r.status === 409) {
      const { current } = await r.json();
      setNote(current);
      setBanner({ kind: "err", msg: "Iemand anders heeft dit intussen aangepast. De nieuwste versie staat er nu; voer je wijziging opnieuw in." });
      setBody(current.body);
      return;
    }
    if (!r.ok) {
      setBanner({ kind: "err", msg: (await r.json()).error ?? "Opslaan mislukt." });
      return;
    }
    const n: Note = (await r.json()).note;
    setNote(n);
    setBanner({ kind: "ok", msg: "Opgeslagen." });
    refreshFiles();
  }

  async function remove() {
    if (!note || !confirm(`${note.path} verwijderen?`)) return;
    const r = await fetch("/api/notes/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: note.path }),
    });
    if (r.ok) {
      setNote(null);
      refreshFiles();
    } else setBanner({ kind: "err", msg: "Verwijderen mislukt." });
  }

  async function createNote(form: FormData) {
    const path = String(form.get("path") ?? "");
    const nm = String(form.get("name") ?? "");
    const ds = String(form.get("description") ?? "");
    const r = await fetch("/api/notes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path, frontmatter: { name: nm, description: ds }, body: `# ${nm}\n\n` }),
    });
    if (!r.ok) {
      setBanner({ kind: "err", msg: (await r.json()).error ?? "Aanmaken mislukt." });
      return;
    }
    setCreating(false);
    await refreshFiles();
    open(path);
  }

  async function runSearch() {
    if (!q.trim()) {
      setHits(null);
      return;
    }
    const r = await fetch(`/api/search?q=${encodeURIComponent(q)}&mode=${mode}`);
    if (r.ok) setHits((await r.json()).hits);
  }

  return (
    <div className="lib">
      <aside className="lib__side">
        <div className="searchbar">
          <input
            placeholder="Zoeken…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && runSearch()}
          />
          <select value={mode} onChange={(e) => setMode(e.target.value)} aria-label="search mode">
            <option value="keyword">woorden</option>
            <option value="substring">tekst</option>
            <option value="regex">regex</option>
          </select>
        </div>
        <div style={{ padding: "10px 12px" }}>
          <button className="btn btn--sm btn--primary" onClick={() => setCreating((v) => !v)}>
            + Nieuw document
          </button>
        </div>
        {creating && (
          <form
            style={{ padding: "0 12px 12px", display: "grid", gap: 6 }}
            onSubmit={(e) => {
              e.preventDefault();
              createNote(new FormData(e.currentTarget));
            }}
          >
            <input className="fm" name="path" placeholder="bedrijf/algemeen/notitie.md" required />
            <input className="fm" name="name" placeholder="Titel" required />
            <input className="fm" name="description" placeholder="Waar gaat het over (één regel)" required />
            <button className="btn btn--sm btn--primary" type="submit">Aanmaken</button>
          </form>
        )}
        <ul className="tree">
          {(hits ?? null) !== null
            ? hits!.map((h) => (
                <li key={h.path}>
                  <div className="tree__item" onClick={() => open(h.path)}>
                    <span className="tree__path">{h.path}</span>
                    <span className="tree__desc">{h.snippet || h.description}</span>
                  </div>
                </li>
              ))
            : files.map((f) => (
                <li key={f.path}>
                  <div
                    className={`tree__item${note?.path === f.path ? " active" : ""}`}
                    onClick={() => open(f.path)}
                  >
                    <span className="tree__path">
                      {f.path}
                      {f.kind !== "note" ? <span className="tag">{f.kind}</span> : null}
                    </span>
                    <span className="tree__desc">{f.description}</span>
                  </div>
                </li>
              ))}
          {files.length === 0 && hits === null && (
            <li style={{ padding: 12, color: "var(--muted)", fontSize: 13 }}>
              No notes yet. Create one, or let an AI client write the first one.
            </li>
          )}
        </ul>
      </aside>

      <main className="lib__main">
        {!note ? (
          <div className="empty">
            <div>
              <p>Kies een document, of maak er een.</p>
              <p className="hint">Alles hier kan je gekoppelde AI lezen, met precies jouw rechten.</p>
            </div>
          </div>
        ) : (
          <div className="editor">
            {banner && <div className={`banner banner--${banner.kind}`}>{banner.msg}</div>}
            <input className="fm" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="fm" value={desc} onChange={(e) => setDesc(e.target.value)} />
            <div className="pathline">
              {note.path} 
            </div>
            <textarea value={body} onChange={(e) => setBody(e.target.value)} spellCheck={false} />
            <div className="row">
              <button className="btn btn--primary" onClick={save} disabled={busy}>
                {busy ? "Opslaan…" : "Opslaan"}
              </button>
              <button className="btn btn--danger" onClick={remove}>Verwijderen</button>
              <span className="grow" />
              <span className="hint">Heeft iemand anders het intussen aangepast, dan zie je dat bij opslaan.</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
