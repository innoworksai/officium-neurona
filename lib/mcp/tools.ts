import { z } from "zod";
import type { Principal } from "@/lib/acl/authorize";
import type { ActorClient } from "@/lib/constants";
import type { TenantDb } from "@/lib/db";
import {
  appendLog,
  createNote,
  deleteNote,
  listFiles,
  moveNote,
  readNote,
  updateNote,
} from "@/lib/context-engine/notes";
import { searchNotes } from "@/lib/context-engine/search";
import { eq } from "drizzle-orm";
import { systemDb } from "@/lib/db";
import { tenants } from "@/lib/db/schema";
import { lampjes, REGELS } from "@/lib/kaart/lampjes";
import {
  AfdelingInput,
  Koers,
  MensInput,
  ProcesInput,
  SysteemInput,
} from "@/lib/kaart/model";
import {
  bewaarAfdeling,
  bewaarKoers,
  bewaarMens,
  bewaarProces,
  bewaarSysteem,
  leesKaart,
  SOORTEN,
  verwijder,
  type Kaart,
} from "@/lib/kaart/repo";
import { interviewInstructies, SERVER_INSTRUCTIES } from "@/lib/kaart/interview";
import { kaartTekst, procesTekst, stand } from "@/lib/kaart/tekst";

export async function bedrijfsnaam(tenantId: string): Promise<string> {
  const [t] = await systemDb.select({ name: tenants.name }).from(tenants).where(eq(tenants.id, tenantId)).limit(1);
  return t?.name ?? "dit bedrijf";
}

/** Doorzoek de kaart zelf (niet de kennisbank): naam/titel/tekst bevat de zoekwoorden. */
function zoekInKaart(k: Kaart, query: string) {
  const woorden = query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
  const kandidaten = [
    ...k.afdelingen.map((a) => ({ id: `afdeling:${a.id}`, title: `Afdeling ${a.naam}`, text: `${a.naam} ${a.doel}` })),
    ...k.processen.map((p) => ({ id: `proces:${p.id}`, title: `Proces ${p.titel}`, text: procesTekst(p, k) })),
    ...k.mensen.map((m) => ({ id: `mens:${m.id}`, title: m.naam, text: `${m.naam} ${m.functie} ${m.vaardigheden.join(" ")}` })),
    ...k.systemen.map((s) => ({ id: `systeem:${s.id}`, title: `Systeem ${s.naam}`, text: `${s.naam} ${s.soort} ${s.data}` })),
  ];
  return kandidaten
    .map((c) => ({ ...c, score: woorden.filter((w) => c.text.toLowerCase().includes(w)).length }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((c) => ({ id: c.id, title: c.title, url: c.id, text: c.text.slice(0, 300) }));
}

function wieVan(rt: ToolRuntime) {
  return { principal: rt.principal, client: rt.client, aiModel: rt.aiModel };
}

export type ToolRuntime = {
  ctx: TenantDb;
  principal: Principal;
  client: ActorClient;
  aiModel?: string;
};

export type ToolResult = {
  text: string;
  structured?: unknown;
  isError?: boolean;
};

type ToolDef<S extends z.ZodTypeAny> = {
  name: string;
  description: string;
  schema: S;
  annotations: { readOnlyHint?: boolean; destructiveHint?: boolean; idempotentHint?: boolean };
  handler: (args: z.infer<S>, rt: ToolRuntime) => Promise<ToolResult>;
};

function def<S extends z.ZodTypeAny>(d: ToolDef<S>): ToolDef<z.ZodTypeAny> {
  return d as unknown as ToolDef<z.ZodTypeAny>;
}

const frontmatterInput = z.object({
  name: z.string().describe("Short human title"),
  description: z.string().describe("One-line summary; shown in listings"),
  tags: z.array(z.string()).optional(),
});

export const TOOLS: ToolDef<z.ZodTypeAny>[] = [
  // ── ChatGPT-required pair (exact names) ──────────────────────────────────
  def({
    name: "search",
    description:
      "Zoek in de kaart van het bedrijf (afdelingen, processen, mensen, systemen) en in de kennisbank. Gebruik dit voordat je een vraag over het bedrijf beantwoordt.",
    schema: z.object({
      query: z.string(),
      mode: z.enum(["keyword", "substring", "regex"]).optional(),
      folder: z.string().optional(),
    }),
    annotations: { readOnlyHint: true },
    async handler(args, rt) {
      const hits = await searchNotes(rt.ctx, rt.principal, args.query, args.mode ?? "keyword", args.folder);
      const kaartHits = args.folder ? [] : zoekInKaart(await leesKaart(rt.ctx), args.query);
      const results = [...kaartHits, ...hits.map((h) => ({ id: h.path, title: h.name, url: h.path, text: h.snippet }))];
      const text =
        results.length === 0
          ? "Niets gevonden."
          : results.map((r) => `- ${r.title} (${r.id})\n  ${r.text}`).join("\n");
      return { text, structured: { results } };
    },
  }),
  def({
    name: "fetch",
    description: "Haal de volledige inhoud op van één resultaat uit search (een kennisdocument-pad of een kaart-id zoals proces:<id>).",
    schema: z.object({ id: z.string() }),
    annotations: { readOnlyHint: true },
    async handler(args, rt) {
      const m = args.id.match(/^(afdeling|proces|mens|systeem):(.+)$/);
      if (m) {
        const k = await leesKaart(rt.ctx);
        const [, soort, id] = m;
        let text: string | null = null;
        if (soort === "proces") {
          const p = k.processen.find((x) => x.id === id);
          if (p) text = procesTekst(p, k);
        } else if (soort === "afdeling") {
          const a = k.afdelingen.find((x) => x.id === id);
          if (a) text = [`## Afdeling ${a.naam}`, a.doel, ...k.processen.filter((p) => p.afdelingId === id).map((p) => procesTekst(p, k))].join("\n\n");
        } else {
          const r = (soort === "mens" ? k.mensen : k.systemen).find((x) => x.id === id);
          if (r) text = JSON.stringify(r, null, 2);
        }
        if (!text) return { text: `Niet gevonden: ${args.id}`, isError: true };
        return { text, structured: { id: args.id, title: args.id, text, url: args.id } };
      }
      const note = await readNote(rt.ctx, rt.principal, args.id);
      if (!note) return { text: `Not found: ${args.id}`, isError: true };
      return {
        text: renderNote(note.path, note.frontmatter, note.body, note.hash),
        structured: {
          id: note.path,
          title: note.frontmatter.name,
          text: note.body,
          url: note.path,
          metadata: { hash: note.hash, kind: note.kind },
        },
      };
    },
  }),

  // ── Navigation / reading ─────────────────────────────────────────────────
  def({
    name: "list_files",
    description: "List notes (with one-line descriptions) under a folder, or the whole tree.",
    schema: z.object({ folder: z.string().optional() }),
    annotations: { readOnlyHint: true },
    async handler(args, rt) {
      const files = await listFiles(rt.ctx, rt.principal, args.folder);
      const text =
        files.length === 0
          ? "No files visible here."
          : files.map((f) => `${f.path}${f.kind === "index" ? " [index]" : ""} — ${f.description}`).join("\n");
      return { text, structured: { files } };
    },
  }),
  def({
    name: "read_file",
    description: "Read one note by path (alias of fetch for non-ChatGPT clients).",
    schema: z.object({ path: z.string() }),
    annotations: { readOnlyHint: true },
    async handler(args, rt) {
      const note = await readNote(rt.ctx, rt.principal, args.path);
      if (!note) return { text: `Not found: ${args.path}`, isError: true };
      return {
        text: renderNote(note.path, note.frontmatter, note.body, note.hash),
        structured: { path: note.path, body: note.body, hash: note.hash, frontmatter: note.frontmatter },
      };
    },
  }),

  // ── Mutations ────────────────────────────────────────────────────────────
  def({
    name: "create_file",
    description: "Create a new note. Frontmatter name + description are required.",
    schema: z.object({
      path: z.string(),
      frontmatter: frontmatterInput,
      body: z.string(),
    }),
    annotations: {},
    async handler(args, rt) {
      const note = await createNote(rt.ctx, rt.principal, args, rt.client, rt.aiModel);
      return { text: `Created ${note.path} (hash ${note.hash}).`, structured: { path: note.path, hash: note.hash } };
    },
  }),
  def({
    name: "update_file",
    description:
      "Update a note's body. Pass base_hash from the last read; on mismatch the current version is returned for you to merge.",
    schema: z.object({
      path: z.string(),
      body: z.string(),
      base_hash: z.string(),
      frontmatter: frontmatterInput.optional(),
    }),
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      const res = await updateNote(
        rt.ctx,
        rt.principal,
        { path: args.path, body: args.body, frontmatter: args.frontmatter, baseHash: args.base_hash },
        rt.client,
        rt.aiModel,
      );
      if (!res.ok) {
        return {
          isError: true,
          text: `CONFLICT: ${args.path} changed since you read it. Current version (hash ${res.current.hash}):\n\n${res.current.body}\n\nMerge your changes and retry with base_hash=${res.current.hash}.`,
          structured: { conflict: true, currentHash: res.current.hash, currentBody: res.current.body },
        };
      }
      return { text: `Updated ${res.note.path} (hash ${res.note.hash}).`, structured: { path: res.note.path, hash: res.note.hash } };
    },
  }),
  def({
    name: "delete_file",
    description: "Delete a note. Requires confirm:true (a deliberate two-step).",
    schema: z.object({ path: z.string(), confirm: z.boolean().optional() }),
    annotations: { destructiveHint: true },
    async handler(args, rt) {
      if (!args.confirm)
        return { isError: true, text: `Refusing to delete ${args.path} without confirm:true.` };
      await deleteNote(rt.ctx, rt.principal, args.path, rt.client, rt.aiModel);
      return { text: `Deleted ${args.path}.` };
    },
  }),
  def({
    name: "move_file",
    description: "Move/rename a note. Inbound links are not rewritten automatically.",
    schema: z.object({ from: z.string(), to: z.string() }),
    annotations: {},
    async handler(args, rt) {
      const note = await moveNote(rt.ctx, rt.principal, args.from, args.to, rt.client, rt.aiModel);
      return { text: `Moved to ${note.path}.`, structured: { path: note.path, hash: note.hash } };
    },
  }),
  def({
    name: "append_log",
    description:
      "Append a timestamped line to a log note (default: your personal log). The '## [ISO] …' prefix is added server-side.",
    schema: z.object({ entry: z.string(), scope: z.string().optional() }),
    annotations: {},
    async handler(args, rt) {
      const note = await appendLog(rt.ctx, rt.principal, args, rt.client, rt.aiModel);
      return { text: `Logged to ${note.path}.`, structured: { path: note.path } };
    },
  }),

  // ── De kaart ─────────────────────────────────────────────────────────────
  def({
    name: "kaart_overzicht",
    description: "De hele kaart van het bedrijf in één keer: koers, afdelingen met eigenaren en processen, mensen, systemen en de lampjes. Begin hier.",
    schema: z.object({}),
    annotations: { readOnlyHint: true },
    async handler(_args, rt) {
      const k = await leesKaart(rt.ctx);
      return { text: kaartTekst(k, await bedrijfsnaam(rt.ctx.tenantId)) };
    },
  }),
  def({
    name: "lampjes",
    description: "Waar brandt het? De vijf vaste regels op de kaart: geen eigenaar, kennis bij één persoon, iemand op meer dan twee stoelen, systeem zonder eigenaar, elke week hetzelfde handwerk.",
    schema: z.object({}),
    annotations: { readOnlyHint: true },
    async handler(_args, rt) {
      const l = lampjes(await leesKaart(rt.ctx));
      const text = l.length === 0 ? "Geen lampjes aan. (Of de kaart is nog leeg: kijk met kaart_overzicht.)" : l.map((x) => `- [${REGELS[x.regel]}] ${x.titel}\n  ${x.uitleg}`).join("\n");
      return { text, structured: { lampjes: l } };
    },
  }),
  def({
    name: "start_interview",
    description: "Krijg de instructies om dit bedrijf samen met de gebruiker in kaart te brengen. Gebruik dit als iemand de kaart wil invullen of bijwerken.",
    schema: z.object({}),
    annotations: { readOnlyHint: true },
    async handler(_args, rt) {
      const k = await leesKaart(rt.ctx);
      return { text: interviewInstructies(await bedrijfsnaam(rt.ctx.tenantId), stand(k)) };
    },
  }),
  def({
    name: "koers_opslaan",
    description: "Sla de koers op (vervangt de hele koers; lees hem eerst met kaart_overzicht). Alleen voor beheerders.",
    schema: Koers,
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      await bewaarKoers(rt.ctx, args, wieVan(rt));
      return { text: "Koers opgeslagen." };
    },
  }),
  def({
    name: "afdeling_opslaan",
    description: "Maak een afdeling aan of werk hem bij (zelfde naam = zelfde afdeling). Eigenaar is de naam van een persoon; die wordt aangemaakt als hij nog niet bestaat.",
    schema: AfdelingInput,
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      const r = await bewaarAfdeling(rt.ctx, args, wieVan(rt));
      return { text: `Afdeling ${r.naam} opgeslagen (id ${r.id}).`, structured: { id: r.id } };
    },
  }),
  def({
    name: "mens_opslaan",
    description: "Voeg een persoon toe of werk hem bij (zelfde naam = zelfde persoon). Geen gevoelige gegevens zoals salaris, BSN of gezondheid.",
    schema: MensInput,
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      const r = await bewaarMens(rt.ctx, args, wieVan(rt));
      return { text: `${r.naam} opgeslagen (id ${r.id}).`, structured: { id: r.id } };
    },
  }),
  def({
    name: "systeem_opslaan",
    description: "Voeg een systeem of tool toe of werk het bij: soort, eigenaar en welke data er staat (en waar).",
    schema: SysteemInput,
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      const r = await bewaarSysteem(rt.ctx, args, wieVan(rt));
      return { text: `Systeem ${r.naam} opgeslagen (id ${r.id}).`, structured: { id: r.id } };
    },
  }),
  def({
    name: "proces_opslaan",
    description: "Leg een proces vast of werk het bij (zelfde titel binnen de afdeling = zelfde proces). Stuur altijd de volledige lijst stappen en kansen mee: die vervangen de vorige. Markeer stappen die steeds hetzelfde handwerk zijn met handwerk:true.",
    schema: ProcesInput,
    annotations: { idempotentHint: true },
    async handler(args, rt) {
      const r = await bewaarProces(rt.ctx, args, wieVan(rt));
      return { text: `Proces ${r.titel} opgeslagen (id ${r.id}).`, structured: { id: r.id } };
    },
  }),
  def({
    name: "kaart_verwijderen",
    description: "Verwijder een afdeling (met haar processen), proces, persoon of systeem. Vereist confirm:true; vraag de gebruiker eerst om bevestiging.",
    schema: z.object({ soort: z.enum(SOORTEN), id: z.string().uuid(), confirm: z.boolean().optional() }),
    annotations: { destructiveHint: true },
    async handler(args, rt) {
      if (!args.confirm) return { isError: true, text: "Niet verwijderd: stuur confirm:true nadat de gebruiker heeft bevestigd." };
      const naam = await verwijder(rt.ctx, args.soort, args.id, wieVan(rt));
      return { text: `${args.soort} ${naam} verwijderd.` };
    },
  }),
];

export const TOOLS_BY_NAME = new Map(TOOLS.map((t) => [t.name, t]));

function renderNote(path: string, fm: { name: string; description: string }, body: string, hash: string): string {
  return `# ${fm.name}\npath: ${path}\nhash: ${hash}\n${fm.description}\n\n${body}`;
}

/**
 * Layer-1 progressive disclosure: the always-loaded navigation hint injected
 * into the server instructions so any client knows how to move around.
 */
export async function navigationHint(rt: ToolRuntime): Promise<string> {
  const [k, naam] = await Promise.all([leesKaart(rt.ctx), bedrijfsnaam(rt.ctx.tenantId)]);
  return `${SERVER_INSTRUCTIES}\n\nBedrijf: ${naam}\n${stand(k)}`;
}

export async function interviewPrompt(rt: ToolRuntime): Promise<string> {
  const [k, naam] = await Promise.all([leesKaart(rt.ctx), bedrijfsnaam(rt.ctx.tenantId)]);
  return interviewInstructies(naam, stand(k));
}
