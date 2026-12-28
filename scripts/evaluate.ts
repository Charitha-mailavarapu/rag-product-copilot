import { openDb } from "../src/server/db";
import { loadSearchModels } from "../src/server/embed";
import { prepareLibrary } from "../src/server/library";
import { measure } from "../src/server/quality";

const models = await loadSearchModels();
if (models.notice) console.log(`Note: ${models.notice}`);
const db = await openDb();
await prepareLibrary(db, models.embedder);
const report = await measure(db, models);

const percent = (value: number) => `${(100 * value).toFixed(1)}%`;
console.log(`\nEmbeddings: ${report.embedder}. Reranking: ${report.reranker ?? "none"}. ${report.questions.length} questions.\n`);
console.log("| Method | Right document in the top 3 | MRR | nDCG@5 |\n|---|---|---|---|");
for (const s of report.scores) console.log(`| ${s.method} | ${percent(s.top3)} | ${s.mrr.toFixed(3)} | ${s.ndcg.toFixed(3)} |`);
const last = report.scores.at(-1)!.method;
const missed = report.questions.filter((q) => (q.ranks[last] ?? 99) > 3);
console.log(`\nMissed by "${last}":`);
for (const q of missed) console.log(`- ${q.ask} (place: ${q.ranks[last] ?? "not found"})`);
console.log(`\nRestricted passages shown to the wrong role: ${report.leaks}`);
process.exit(report.leaks ? 1 : 0);
