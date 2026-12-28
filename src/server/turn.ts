/** One turn of the conversation: search, think, check, save. */

import type { Hit, Item, Project, Prototype, Role, SearchTrace, TurnEvent } from "../shared/types";
import type { Db } from "./db";
import type { SearchModels } from "./embed";
import type { Draft, Partner } from "./partner";
import { addMessage, type Change, readProject, saveRevision } from "./projects";
import { isQuoted, personSaid } from "./quotes";
import { search } from "./search";

const MOST_SEARCHES = 3;
const MOST_CHANGES = 8;

export type Tools = { db: Db; models: SearchModels; partner: Partner };

/**
 * The AI says where each line comes from. This decides if that is true.
 * A line without real support is kept, but it is marked as an assumption.
 */
export function check(draft: Pick<Draft, "changes">, items: Item[], hits: Hit[], said: string[]): Change[] {
  const known = new Map(items.map((i) => [i.number, i]));
  const changes: Change[] = [];
  const touched = new Set<number>();
  for (const change of draft.changes.slice(0, MOST_CHANGES)) {
    const old = change.number === null ? undefined : known.get(change.number);
    if (change.action !== "add") {
      if (!old || touched.has(old.number)) continue; // the AI made up this number, or used it twice
      touched.add(old.number);
      if (change.action === "remove") {
        changes.push({ action: "remove", number: old.number });
        continue;
      }
    }
    const text = change.text.trim();
    if (!text) continue;
    const base = { section: change.section, text };
    const hit = change.origin === "document" ? hits[(change.passage ?? 0) - 1] : undefined;
    const support =
      hit && isQuoted(change.quote, hit.text)
        ? { origin: "document" as const, passageId: hit.passageId, quote: change.quote.trim() }
        : change.origin === "person" && personSaid(change.quote, said)
          ? { origin: "person" as const, passageId: null, quote: change.quote.trim() }
          : { origin: "assumption" as const, passageId: null, quote: "" };
    changes.push(old ? { action: "replace", number: old.number, ...base, ...support } : { action: "add", ...base, ...support });
  }
  return changes;
}

export async function takeTurn(
  { db, models, partner }: Tools,
  role: Role,
  projectId: string,
  text: string,
  send: (event: TurnEvent) => void,
): Promise<void> {
  await addMessage(db, projectId, { author: "person", text });
  const project = (await readProject(db, role, projectId))!;
  const context = { messages: project.messages, items: project.items, verdict: project.revisions.at(-1)?.verdict ?? "unsure" };

  const start = performance.now();
  const planned = (await partner.plan(context)).map((q) => q.trim()).filter(Boolean);
  const queries = (planned.length ? planned : [text]).slice(0, MOST_SEARCHES);
  send({ type: "searching", queries });
  const hits = await search(db, models, role, queries);
  const trace: SearchTrace = { queries, hits, milliseconds: Math.round(performance.now() - start) };
  send({ type: "found", search: trace });

  const draft = await partner.draft(context, hits, (reply) => send({ type: "writing", text: reply }));
  const said = project.messages.filter((m) => m.author === "person").map((m) => m.text);
  const changes = check(draft, project.items, hits, said);

  // The answer and the plan are saved together, so they can never disagree.
  await db.transaction(async (tx) => {
    await addMessage(tx, projectId, {
      author: "partner",
      text: draft.reply,
      question: draft.question,
      options: draft.question ? draft.options.filter((o) => !/^(something else|other)\b/i.test(o)).slice(0, 4) : [],
      search: trace,
    });
    await saveRevision(tx, projectId, changes, {
      madeBy: "partner",
      summary: draft.summary,
      verdict: draft.verdict,
      verdictReason: draft.verdictReason,
    });
    await tx.query("UPDATE projects SET title = $2 WHERE id = $1", [projectId, draft.title.slice(0, 80) || "New plan"]);
  });
  send({ type: "done", project: (await readProject(db, role, projectId))! });
}

/** Models sometimes link to a screen that does not exist. Such a link would be a dead button. */
export function repair(prototype: Prototype): Prototype {
  const screens = prototype.screens.filter((s, i, all) => all.findIndex((o) => o.id === s.id) === i).slice(0, 6);
  const ids = new Set(screens.map((s) => s.id));
  const link = (goTo: string | null) => (goTo && ids.has(goTo) ? goTo : null);
  return {
    ...prototype,
    screens: screens.map((screen) => ({
      ...screen,
      blocks: screen.blocks.map((block) => {
        if (block.type === "button") return { ...block, goTo: link(block.goTo) };
        if (block.type === "list") return { ...block, items: block.items.map((i) => ({ ...i, goTo: link(i.goTo) })) };
        return block;
      }),
    })),
  };
}

export async function drawPrototype({ db, partner }: Tools, role: Role, project: Project, change: string): Promise<Project> {
  const drawn = await partner.draw(
    { messages: project.messages, items: project.items, verdict: project.revisions.at(-1)?.verdict ?? "unsure" },
    project.prototype,
    change,
  );
  const prototype = repair(drawn);
  if (!prototype.screens.length) throw new Error("The prototype has no screens");
  await db.query("UPDATE projects SET prototype = $2 WHERE id = $1", [project.id, JSON.stringify(prototype)]);
  return (await readProject(db, role, project.id))!;
}
