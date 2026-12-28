import { answer, currentRole, missing, projectId, tools } from "@/server/app";
import { readProject } from "@/server/projects";

type Params = { params: Promise<{ id: string }> };

export const GET = (request: Request, { params }: Params) =>
  answer(async () => {
    const revision = Number(new URL(request.url).searchParams.get("revision")) || undefined;
    const project = await readProject((await tools()).db, await currentRole(), projectId((await params).id), revision);
    if (!project) throw missing();
    return project;
  });

export const DELETE = (_: Request, { params }: Params) =>
  answer(async () => {
    const { db } = await tools();
    const { rows } = await db.query("DELETE FROM projects WHERE id = $1 AND role = $2 RETURNING id", [
      projectId((await params).id),
      await currentRole(),
    ]);
    if (!rows.length) throw missing();
  });
