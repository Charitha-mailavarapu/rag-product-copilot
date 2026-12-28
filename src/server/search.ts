/**
 * Finds the best passages for a question, in four steps.
 *
 * 1. By meaning: which passages have a vector close to the question's vector?
 * 2. By words: which passages share its words? This finds codes and names, such as KH-REP.
 * 3. Fusion: join the two lists. A passage that is high in both lists wins.
 * 4. Reranking: a slower model reads the question and each passage together.
 */

import type { Hit, Method, Role } from "../shared/types";
import { type Db, toVector } from "./db";
import type { SearchModels } from "./embed";
import { accessOf } from "./library";

const CANDIDATES = 30; // from each list
const TO_RERANK = 20;
const FUSION = 60; // the usual value. A larger one makes the first places matter less.
const FROM_ONE_DOCUMENT = 2; // so that one long document cannot fill the whole answer

// Permissions and outdated documents are part of the query. A hidden passage is never read,
// so it can never reach the AI or the page.
const HYBRID = `
WITH allowed AS (
    SELECT p.*, d.slug, d.title, d.collection
    FROM passages p JOIN documents d ON d.id = p.document_id
    WHERE d.access = ANY ($1) AND d.status <> 'replaced'
),
question AS (
    -- Match any of the words. By default Postgres wants all of them, and a full question
    -- almost never appears word for word.
    SELECT replace(plainto_tsquery('english', $3)::text, '&', '|')::tsquery AS words
),
by_meaning AS (
    SELECT id, row_number() OVER (ORDER BY meaning <=> $2::vector) AS rank
    FROM allowed ORDER BY rank LIMIT ${CANDIDATES}
),
by_words AS (
    SELECT id, row_number() OVER (ORDER BY ts_rank_cd(allowed.words, question.words, 1) DESC, id) AS rank
    FROM allowed, question WHERE allowed.words @@ question.words ORDER BY rank LIMIT ${CANDIDATES}
)
SELECT a.id AS "passageId", a.slug, a.title, a.collection, a.heading, a.text, a.x, a.y,
       m.rank::int AS "meaningRank", w.rank::int AS "wordRank",
       (coalesce(1.0 / (${FUSION} + m.rank), 0) + coalesce(1.0 / (${FUSION} + w.rank), 0))::float AS fused
FROM by_meaning m FULL OUTER JOIN by_words w ON w.id = m.id
JOIN allowed a ON a.id = coalesce(m.id, w.id)
ORDER BY fused DESC, a.id`;

async function hybrid(db: Db, models: SearchModels, role: Role, question: string): Promise<Hit[]> {
  const [vector] = await models.embedder.embed([question], "question");
  const { rows } = await db.query<Hit>(HYBRID, [accessOf(role), toVector(vector!), question]);
  return rows.map((row) => ({ ...row, rerank: null }));
}

/** Several questions can find the same passage. Add up its points and keep its best places. */
export function join(lists: Hit[][]): Hit[] {
  const all = new Map<number, Hit>();
  const best = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
  for (const hit of lists.flat()) {
    const old = all.get(hit.passageId);
    all.set(
      hit.passageId,
      old
        ? {
            ...old,
            fused: old.fused + hit.fused,
            meaningRank: best(old.meaningRank, hit.meaningRank),
            wordRank: best(old.wordRank, hit.wordRank),
          }
        : hit,
    );
  }
  return [...all.values()].sort((a, b) => b.fused - a.fused);
}

export async function search(
  db: Db,
  models: SearchModels,
  role: Role,
  questions: string[],
  limit = 8,
  method: Method = "reranked",
): Promise<Hit[]> {
  const lists: Hit[][] = [];
  for (const question of questions) lists.push(await hybrid(db, models, role, question));
  let hits = join(lists);
  // The first two methods are only used to compare quality.
  if (method === "meaning" || method === "words") {
    const rank = method === "meaning" ? "meaningRank" : "wordRank";
    hits = hits.filter((h) => h[rank] !== null).sort((a, b) => a[rank]! - b[rank]!);
  }
  if (method === "reranked" && models.reranker) {
    hits = hits.slice(0, TO_RERANK);
    const scores = await models.reranker.score(questions[0]!, hits.map((h) => `${h.heading}\n${h.text}`));
    hits = hits.map((h, i) => ({ ...h, rerank: scores[i]! })).sort((a, b) => b.rerank! - a.rerank!);
  }
  const used = new Map<string, number>();
  return hits
    .filter((h) => {
      const count = (used.get(h.slug) ?? 0) + 1;
      used.set(h.slug, count);
      return count <= FROM_ONE_DOCUMENT;
    })
    .slice(0, limit);
}
