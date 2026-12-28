/** Starts the database and the models once, and shares them between requests. */

import path from "node:path";
import { cookies } from "next/headers";
import { ROLES, type Role } from "../shared/types";
import { openDb } from "./db";
import { loadSearchModels } from "./embed";
import { prepareLibrary } from "./library";
import { loadPartner } from "./partner";
import type { Tools } from "./turn";

async function start(): Promise<Tools> {
  const [db, models, partner] = await Promise.all([
    openDb(path.join(process.env.DATA_DIR || path.join(process.cwd(), ".data"), "db")),
    loadSearchModels(),
    loadPartner(),
  ]);
  await prepareLibrary(db, models.embedder);
  return { db, models, partner };
}

// Kept on globalThis, because each route is bundled on its own and must not open a second database.
const shared = globalThis as { blueprint?: Promise<Tools>; busy?: Set<string> };

export function tools(): Promise<Tools> {
  shared.blueprint ??= start().catch((error) => {
    shared.blueprint = undefined; // the next request can try again
    throw error;
  });
  return shared.blueprint;
}

/** Plans that the partner is working on. Two answers at once would overwrite each other. */
export const busy = (shared.busy ??= new Set<string>());

export async function currentRole(): Promise<Role> {
  const value = (await cookies()).get("role")?.value;
  return ROLES.find((r) => r === value) ?? "staff";
}

export class Problem extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Runs a route. Expected problems are explained, and the details of others stay in the server log. */
export async function answer(work: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await work();
    return result instanceof Response ? result : Response.json(result ?? {});
  } catch (error) {
    if (error instanceof Problem) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong. Check the server log." }, { status: 500 });
  }
}

/** Reads JSON only. Another website can make a browser send a form, but not JSON. */
export async function body<T>(request: Request, schema: { safeParse(data: unknown): { success: boolean; data?: T } }): Promise<T> {
  if (!request.headers.get("content-type")?.includes("application/json")) throw new Problem(415, "Send JSON");
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new Problem(422, "Check what you entered and try again.");
  return parsed.data as T;
}

const UUID = /^[0-9a-f-]{36}$/;
export function projectId(id: string): string {
  if (!UUID.test(id)) throw new Problem(404, "This plan does not exist, or it belongs to another role.");
  return id;
}
export const missing = () => new Problem(404, "This plan does not exist, or it belongs to another role.");
