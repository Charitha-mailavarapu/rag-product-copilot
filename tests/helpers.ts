import { DemoPartner } from "../src/server/demo";
import { openDb } from "../src/server/db";
import { spellingEmbedder } from "../src/server/embed";
import { prepareLibrary } from "../src/server/library";
import type { Tools } from "../src/server/turn";

/** A full app in memory: a real Postgres database, the sample library and no language model. */
export async function makeTools(): Promise<Tools> {
  const db = await openDb();
  await prepareLibrary(db, spellingEmbedder);
  return { db, models: { embedder: spellingEmbedder, reranker: null, notice: null }, partner: new DemoPartner() };
}
