import { answer, currentRole, missing, projectId, tools } from "@/server/app";
import { toMarkdown } from "@/server/markdown";
import { readProject } from "@/server/projects";

export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const project = await readProject((await tools()).db, await currentRole(), projectId((await params).id));
    if (!project) throw missing();
    return new Response(toMarkdown(project), {
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Content-Disposition": 'attachment; filename="plan.md"' },
    });
  });
