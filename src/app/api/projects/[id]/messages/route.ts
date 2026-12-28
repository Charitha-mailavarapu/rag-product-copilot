import { z } from "zod";
import { answer, body, busy, currentRole, missing, Problem, projectId, tools } from "@/server/app";
import { readProject } from "@/server/projects";
import { takeTurn } from "@/server/turn";
import type { TurnEvent } from "@/shared/types";

const Input = z.object({ text: z.string().trim().min(2).max(2000) });

/** Sends the partner's work as it happens, one JSON object on each line. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  answer(async () => {
    const id = projectId((await params).id);
    const { text } = await body(request, Input);
    const [shared, role] = [await tools(), await currentRole()];
    if (!(await readProject(shared.db, role, id))) throw missing();
    if (busy.has(id)) throw new Problem(409, "The partner is still working on this plan.");
    busy.add(id);
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        let open = true;
        const send = (event: TurnEvent) => {
          if (!open) return;
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
          } catch {
            open = false; // the person closed the page. The work still finishes and is saved.
          }
        };
        try {
          await takeTurn(shared, role, id, text, send);
        } catch (error) {
          console.error(error);
          send({ type: "error", text: "The partner could not answer. Check the server log, then try again." });
        } finally {
          busy.delete(id);
          if (open) controller.close();
        }
      },
    });
    return new Response(stream, {
      headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" },
    });
  });
