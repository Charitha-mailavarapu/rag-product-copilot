import { z } from "zod";
import { answer, body, busy, currentRole, missing, Problem, projectId, tools } from "@/server/app";
import { readProject, saveRevision } from "@/server/projects";

const text = z.string().trim().min(2).max(500);
const Input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), number: z.number().int() }),
  z.object({ action: z.literal("edit"), number: z.number().int(), text }),
  z.object({ action: z.literal("remove"), number: z.number().int() }),
]);

/** A person changes one line. It becomes theirs, so it no longer points to a document. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const id = projectId((await params).id);
    const input = await body(request, Input);
    const [{ db }, role] = [await tools(), await currentRole()];
    const project = await readProject(db, role, id);
    if (!project) throw missing();
    if (busy.has(id)) throw new Problem(409, "Wait until the partner has finished.");
    const item = project.items.find((i) => i.number === input.number);
    if (!item) throw new Problem(404, "This line is no longer in the plan.");
    const { number, section } = item;
    const mine = { origin: "person" as const, passageId: null };
    await db.transaction((tx) =>
      input.action === "remove"
        ? saveRevision(tx, id, [{ action: "remove", number }], { madeBy: "person", summary: `You removed line ${number}` })
        : input.action === "confirm"
          ? saveRevision(tx, id, [{ action: "replace", number, section, text: item.text, ...mine, quote: "Confirmed" }], {
              madeBy: "person",
              summary: `You confirmed line ${number}`,
            })
          : saveRevision(tx, id, [{ action: "replace", number, section, text: input.text, ...mine, quote: input.text }], {
              madeBy: "person",
              summary: `You changed line ${number}`,
            }),
    );
    return readProject(db, role, id);
  });
