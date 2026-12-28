/** The database: real Postgres with pgvector, running inside this app (PGlite). */

import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";

export type Db = Pick<PGlite, "query" | "exec" | "transaction">;

export async function openDb(folder?: string): Promise<PGlite> {
  if (folder) await mkdir(folder, { recursive: true });
  const db = await PGlite.create({ dataDir: folder, extensions: { vector } });
  await db.exec(await readFile(path.join(process.cwd(), "db/schema.sql"), "utf8"));
  return db;
}

/** pgvector reads a vector as text, such as "[0.1,0.2]". */
export const toVector = (values: number[]) => `[${values.join(",")}]`;

export async function setting(db: Db, name: string): Promise<string | null> {
  const { rows } = await db.query<{ value: string }>("SELECT value FROM settings WHERE name = $1", [name]);
  return rows[0]?.value ?? null;
}

export async function saveSetting(db: Db, name: string, value: string): Promise<void> {
  await db.query(
    "INSERT INTO settings VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = excluded.value",
    [name, value],
  );
}
