import { z } from "zod";
import { answer, body, currentRole, tools } from "@/server/app";
import { ROLES } from "@/shared/types";

export const GET = () =>
  answer(async () => {
    const { models, partner } = await tools();
    return {
      role: await currentRole(),
      partner: partner.name,
      embedder: models.embedder.name,
      reranker: models.reranker?.name ?? null,
      notice: models.notice,
    };
  });

/** Change the role. There is no login: this only shows how permissions change the search. */
export const POST = (request: Request) =>
  answer(async () => {
    const { role } = await body(request, z.object({ role: z.enum(ROLES) }));
    const response = Response.json({ role });
    response.headers.set("Set-Cookie", `role=${role}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`);
    return response;
  });
