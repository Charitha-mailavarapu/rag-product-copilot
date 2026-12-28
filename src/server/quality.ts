/** Measures search with questions whose right document is known. It uses no language model. */

import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Hit, Method, QualityReport, Role } from "../shared/types";
import type { Db } from "./db";
import type { SearchModels } from "./embed";
import { search } from "./search";

type Question = { ask: string; expect: string[]; role?: Role };
const METHODS: Method[] = ["words", "meaning", "both", "reranked"];
const RESTRICTED = `SELECT slug FROM documents WHERE access <> 'everyone'`;

/** The place of the first right document, starting at 1. */
export function firstRight(hits: Pick<Hit, "slug">[], expect: string[]): number | null {
  const documents = [...new Set(hits.map((h) => h.slug))];
  const place = documents.findIndex((slug) => expect.includes(slug));
  return place < 0 ? null : place + 1;
}

/** nDCG: 1 if every right document is at the top. A right document lower down counts less. */
export function ndcg(hits: Pick<Hit, "slug">[], expect: string[], top = 5): number {
  const documents = [...new Set(hits.map((h) => h.slug))].slice(0, top);
  const gain = (place: number) => 1 / Math.log2(place + 2);
  const got = documents.reduce((sum, slug, i) => sum + (expect.includes(slug) ? gain(i) : 0), 0);
  const ideal = expect.slice(0, top).reduce((sum, _, i) => sum + gain(i), 0);
  return got / ideal;
}

export async function measure(db: Db, models: SearchModels): Promise<QualityReport> {
  const start = performance.now();
  const file = await readFile(path.join(process.cwd(), "library/questions.json"), "utf8");
  const questions: Question[] = JSON.parse(file);
  const restricted = new Set((await db.query<{ slug: string }>(RESTRICTED)).rows.map((r) => r.slug));
  const methods = METHODS.filter((m) => m !== "reranked" || models.reranker);
  const rows: QualityReport["questions"] = [];
  const sums = Object.fromEntries(methods.map((m) => [m, { top3: 0, mrr: 0, ndcg: 0 }]));
  let leaks = 0;

  for (const { ask, expect, role = "staff" } of questions) {
    const ranks: Record<Method, number | null> = { words: null, meaning: null, both: null, reranked: null };
    for (const method of methods) {
      const hits = await search(db, models, role, [ask], 20, method);
      const place = (ranks[method] = firstRight(hits, expect));
      const sum = sums[method]!;
      sum.top3 += place !== null && place <= 3 ? 1 : 0;
      sum.mrr += place ? 1 / place : 0;
      sum.ndcg += ndcg(hits, expect);
    }
    // Ask again as someone without extra permissions. Nothing restricted may come back.
    const open = await search(db, models, "staff", [ask], 50, "both");
    leaks += open.filter((h) => restricted.has(h.slug)).length;
    rows.push({ ask, role, expect, ranks });
  }
  return {
    embedder: models.embedder.name,
    reranker: models.reranker?.name ?? null,
    scores: methods.map((method) => ({
      method,
      top3: sums[method]!.top3 / questions.length,
      mrr: sums[method]!.mrr / questions.length,
      ndcg: sums[method]!.ndcg / questions.length,
    })),
    questions: rows,
    leaks,
    milliseconds: Math.round(performance.now() - start),
  };
}
