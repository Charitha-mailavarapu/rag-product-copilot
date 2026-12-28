/** Saves plans. Nothing is overwritten: each change makes a new revision. */

import type { Transaction } from "@electric-sql/pglite";
import type { Item, Message, Project, Prototype, Revision, Role, SearchTrace, Section, Verdict } from "../shared/types";
import type { Db } from "./db";
import { accessOf } from "./library";

export type Change =
  | { action: "add"; section: Section; text: string; origin: Item["origin"]; passageId: number | null; quote: string }
  | { action: "replace"; number: number; section: Section; text: string; origin: Item["origin"]; passageId: number | null; quote: string }
  | { action: "remove"; number: number };

export async function createProject(db: Db, role: Role): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    "INSERT INTO projects (title, role) VALUES ('New plan', $1) RETURNING id",
    [role],
  );
  return rows[0]!.id;
}

/** People only see plans made in their own role, because a plan can quote restricted files. */
export async function listProjects(db: Db, role: Role) {
  const { rows } = await db.query<{ id: string; title: string; madeAt: string; revision: number }>(
    `SELECT p.id, p.title, p.made_at::text AS "madeAt", coalesce(max(r.number), 0)::int AS revision
     FROM projects p LEFT JOIN revisions r ON r.project_id = p.id
     WHERE p.role = $1 GROUP BY p.id ORDER BY p.made_at DESC`,
    [role],
  );
  return rows;
}

export async function readProject(db: Db, role: Role, id: string, revision?: number): Promise<Project | null> {
  const { rows } = await db.query<{ id: string; title: string; role: Role; prototype: Prototype | null }>(
    "SELECT id, title, role, prototype FROM projects WHERE id = $1 AND role = $2",
    [id, role],
  );
  const project = rows[0];
  if (!project) return null;
  const revisions = await db.query<Revision>(
    `SELECT number, made_by AS "madeBy", summary, verdict, verdict_reason AS "verdictReason", made_at::text AS "madeAt"
     FROM revisions WHERE project_id = $1 ORDER BY number`,
    [id],
  );
  const shown = Math.min(revision ?? Infinity, revisions.rows.at(-1)?.number ?? 0);
  // The plan at any moment: lines that had started, and had not ended yet.
  const items = await db.query<Item>(
    `SELECT i.number, i.section, i.text, i.origin, i.passage_id AS "passageId", i.quote, p.heading AS source
     FROM items i
     LEFT JOIN (passages p JOIN documents d ON d.id = p.document_id AND d.access = ANY ($3)) ON p.id = i.passage_id
     WHERE i.project_id = $1 AND i.made_in <= $2 AND (i.gone_in IS NULL OR i.gone_in > $2)
     ORDER BY i.number`,
    [id, shown, accessOf(role)],
  );
  const messages = await db.query<Message>(
    "SELECT id, author, text, question, options, search FROM messages WHERE project_id = $1 ORDER BY id",
    [id],
  );
  return { ...project, items: items.rows, messages: messages.rows, revisions: revisions.rows, shown };
}

export async function addMessage(
  db: Db | Transaction,
  projectId: string,
  message: { author: "partner" | "person"; text: string; question?: string | null; options?: string[]; search?: SearchTrace | null },
): Promise<void> {
  await db.query(
    "INSERT INTO messages (project_id, author, text, question, options, search) VALUES ($1, $2, $3, $4, $5, $6)",
    [projectId, message.author, message.text, message.question ?? null, JSON.stringify(message.options ?? []), message.search ? JSON.stringify(message.search) : null],
  );
}

/** Save one revision. Either all of its changes are saved, or none. */
export async function saveRevision(
  tx: Transaction,
  projectId: string,
  changes: Change[],
  about: { madeBy: "partner" | "person"; summary: string; verdict?: Verdict; verdictReason?: string },
): Promise<number> {
  const { rows } = await tx.query<Revision>(
    `SELECT number, verdict, verdict_reason AS "verdictReason" FROM revisions
     WHERE project_id = $1 ORDER BY number DESC LIMIT 1`,
    [projectId],
  );
  const last = rows[0];
  const revision = (last?.number ?? 0) + 1;
  await tx.query(
    `INSERT INTO revisions (project_id, number, made_by, summary, verdict, verdict_reason) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      projectId,
      revision,
      about.madeBy,
      about.summary,
      about.verdict ?? last?.verdict ?? "unsure",
      about.verdictReason ?? last?.verdictReason ?? "",
    ],
  );
  const numbers = await tx.query<{ next: number }>(
    "SELECT coalesce(max(number), 0)::int + 1 AS next FROM items WHERE project_id = $1",
    [projectId],
  );
  let next = numbers.rows[0]!.next;
  for (const change of changes) {
    if (change.action !== "add") {
      const ended = await tx.query(
        "UPDATE items SET gone_in = $3 WHERE project_id = $1 AND number = $2 AND gone_in IS NULL RETURNING id",
        [projectId, change.number, revision],
      );
      if (!ended.rows.length || change.action === "remove") continue;
    }
    // A changed line keeps its number, so people can still say "line 4".
    const number = change.action === "replace" ? change.number : next++;
    await tx.query(
      `INSERT INTO items (project_id, number, section, text, origin, passage_id, quote, made_in)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [projectId, number, change.section, change.text, change.origin, change.passageId, change.quote, revision],
    );
  }
  return revision;
}
