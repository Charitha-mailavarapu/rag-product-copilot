/** Reads documents, cuts them into passages and saves them for search. */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { LibraryDocument, Role } from "../shared/types";
import { type Db, saveSetting, setting, toVector } from "./db";
import type { Embedder } from "./embed";
import { layOut } from "./map";

export const LONGEST = 900; // letters in one passage

type NewDocument = {
  slug: string;
  title: string;
  collection: "company" | "guides" | "uploads";
  kind: string;
  access: string;
  status: string;
  replacedBy: string | null;
  source: string | null;
  updated: string;
  body: string;
};

/** Which documents a role may read. Every query uses this, so there is one place to check. */
export const accessOf = (role: Role) => (role === "staff" ? ["everyone"] : ["everyone", role]);

/** A long paragraph as sentences. Text from a PDF can have no full stops, so then cut between words. */
function pieces(paragraph: string): string[] {
  if (paragraph.length <= LONGEST) return [paragraph];
  return paragraph
    .split(/(?<=[.!?])\s+/)
    .flatMap((s) => (s.length <= LONGEST ? [s] : (s.match(new RegExp(`\\S[^]{0,${LONGEST - 2}}(?=\\s|$)|\\S{${LONGEST}}`, "g")) ?? [s])));
}

/** Cut at headings first, then between paragraphs. A sentence is only cut if it is longer than a passage. */
export function cutIntoPassages(title: string, body: string): { heading: string; text: string }[] {
  const passages: { heading: string; text: string }[] = [];
  for (const part of `\n${body}`.split(/\n(?=#{1,3} )/)) {
    const [, found, rest] = part.match(/^\s*(?:#{1,3} (.+)\n)?([\s\S]*)$/)!;
    const heading = found?.trim() || title;
    let text = "";
    const save = () => {
      if (text.trim()) passages.push({ heading, text: text.trim() });
      text = "";
    };
    for (const paragraph of rest!.split(/\n\s*\n|\n(?=- )/)) {
      for (const [i, piece] of pieces(paragraph.trim()).entries()) {
        if (text && text.length + piece.length >= LONGEST) save();
        text += (text ? (i ? " " : "\n") : "") + piece;
      }
    }
    save();
  }
  return passages;
}

export function readDocument(slug: string, collection: NewDocument["collection"], file: string): NewDocument {
  const [, header = "", body = ""] = file.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
  const facts = Object.fromEntries(header.split("\n").map((l) => l.split(/: (.*)/s).slice(0, 2)));
  return {
    slug,
    collection,
    title: facts.title,
    kind: facts.kind,
    access: facts.access,
    status: facts.status,
    replacedBy: facts.replaced_by ?? null,
    source: facts.source ?? null,
    updated: facts.updated,
    body: body.trim(),
  };
}

/** The title and heading are added, because "Results" alone does not say what was tested. */
const forEmbedding = (title: string, heading: string, text: string) =>
  heading === title ? `${title}\n${text}` : `${title}: ${heading}\n${text}`;

export async function addDocument(db: Db, embedder: Embedder, doc: NewDocument): Promise<number> {
  const passages = cutIntoPassages(doc.title, doc.body);
  const vectors = await embedder.embed(
    passages.map((p) => forEmbedding(doc.title, p.heading, p.text)),
    "passage",
  );
  return db.transaction(async (tx) => {
    const { rows } = await tx.query<{ id: number }>(
      `INSERT INTO documents (slug, title, collection, kind, access, status, replaced_by, source, updated)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [doc.slug, doc.title, doc.collection, doc.kind, doc.access, doc.status, doc.replacedBy, doc.source, doc.updated],
    );
    const id = rows[0]!.id;
    for (const [i, passage] of passages.entries()) {
      const heading = passage.heading === doc.title ? doc.title : `${doc.title}: ${passage.heading}`;
      await tx.query(
        "INSERT INTO passages (document_id, position, heading, text, meaning) VALUES ($1, $2, $3, $4, $5)",
        [id, i, heading, passage.text, toVector(vectors[i]!)],
      );
    }
    return id;
  });
}

/** Draw the map again after the library changes. */
export async function refreshMap(db: Db): Promise<void> {
  const { rows } = await db.query<{ id: number; meaning: string }>("SELECT id, meaning::text FROM passages ORDER BY id");
  const places = layOut(rows.map((r) => JSON.parse(r.meaning)));
  await db.query(
    `UPDATE passages SET x = place.x, y = place.y
     FROM unnest($1::int[], $2::real[], $3::real[]) AS place (id, x, y) WHERE passages.id = place.id`,
    [rows.map((r) => r.id), places.map((p) => p.x), places.map((p) => p.y)],
  );
}

/** Fill an empty library. If the search model changed, work out every vector again. */
export async function prepareLibrary(db: Db, embedder: Embedder): Promise<void> {
  const known = await setting(db, "embedder");
  if (known === embedder.name) return;
  if (known === null) {
    for (const collection of ["company", "guides"] as const) {
      const folder = path.join(/* turbopackIgnore: true */ process.cwd(), "library", collection);
      const names = (await readdir(folder)).filter((n) => n.endsWith(".md")).sort();
      for (const name of names) {
        const file = await readFile(path.join(folder, name), "utf8");
        await addDocument(db, embedder, readDocument(name.replace(/\.md$/, ""), collection, file)).catch((error) => {
          // A first start that was stopped halfway leaves some documents behind. Keep those.
          if (!String(error).includes("documents_slug_key")) throw error;
        });
      }
    }
  } else {
    const { rows } = await db.query<{ id: number; heading: string; text: string }>(
      "SELECT id, heading, text FROM passages ORDER BY id",
    );
    const vectors = await embedder.embed(rows.map((r) => `${r.heading}\n${r.text}`), "passage");
    for (const [i, row] of rows.entries()) {
      await db.query("UPDATE passages SET meaning = $1 WHERE id = $2", [toVector(vectors[i]!), row.id]);
    }
  }
  await refreshMap(db);
  await saveSetting(db, "embedder", embedder.name);
}

export async function listLibrary(db: Db, role: Role): Promise<LibraryDocument[]> {
  const { rows } = await db.query<LibraryDocument>(
    `SELECT d.id, d.slug, d.title, d.collection, d.kind, d.access, d.status, d.source, d.updated::text,
            json_agg(json_build_object('id', p.id, 'heading', p.heading, 'x', p.x, 'y', p.y)
                     ORDER BY p.position) AS passages
     FROM documents d JOIN passages p ON p.document_id = d.id
     WHERE d.access = ANY ($1) GROUP BY d.id ORDER BY d.collection, d.title`,
    [accessOf(role)],
  );
  return rows;
}

export async function readPassage(db: Db, role: Role, id: number) {
  const { rows } = await db.query<{ id: number; heading: string; text: string; title: string; collection: string; source: string | null; status: string; updated: string }>(
    `SELECT p.id, p.heading, p.text, d.title, d.collection, d.source, d.status, d.updated::text
     FROM passages p JOIN documents d ON d.id = p.document_id
     WHERE p.id = $1 AND d.access = ANY ($2)`,
    [id, accessOf(role)],
  );
  return rows[0] ?? null;
}

export async function removeUpload(db: Db, role: Role, id: number): Promise<boolean> {
  const { rows } = await db.query(
    "DELETE FROM documents WHERE id = $1 AND collection = 'uploads' AND access = ANY ($2) RETURNING id",
    [id, accessOf(role)],
  );
  return rows.length === 1;
}
