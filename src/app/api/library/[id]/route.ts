import { answer, currentRole, Problem, tools } from "@/server/app";
import { listLibrary, refreshMap, removeUpload } from "@/server/library";

export const DELETE = (_: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const [{ db }, role] = [await tools(), await currentRole()];
    const id = Number((await params).id);
    if (!Number.isInteger(id) || !(await removeUpload(db, role, id))) throw new Problem(404, "Only files that were uploaded can be removed.");
    await refreshMap(db);
    return listLibrary(db, role);
  });
