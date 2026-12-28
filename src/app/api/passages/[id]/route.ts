import { answer, currentRole, Problem, tools } from "@/server/app";
import { readPassage } from "@/server/library";

export const GET = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const id = Number((await params).id);
    const passage = Number.isInteger(id) ? await readPassage((await tools()).db, await currentRole(), id) : null;
    if (!passage) throw new Problem(404, "This passage does not exist, or your role cannot read it.");
    return passage;
  });
