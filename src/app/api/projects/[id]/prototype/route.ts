import { z } from "zod";
import { answer, body, busy, currentRole, missing, Problem, projectId, tools } from "@/server/app";
import { readProject } from "@/server/projects";
import { drawPrototype } from "@/server/turn";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const id = projectId((await params).id);
    const { change } = await body(request, z.object({ change: z.string().trim().max(500) }));
    const [shared, role] = [await tools(), await currentRole()];
    const project = await readProject(shared.db, role, id);
    if (!project) throw missing();
    if (!project.items.length) throw new Problem(409, "Describe the problem first, so there is something to draw.");
    if (busy.has(id)) throw new Problem(409, "The partner is still working on this plan.");
    busy.add(id);
    try {
      return await drawPrototype(shared, role, project, change);
    } finally {
      busy.delete(id);
    }
  });
