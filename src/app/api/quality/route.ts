import { z } from "zod";
import { answer, body, tools } from "@/server/app";
import { measure } from "@/server/quality";

export const POST = (request: Request) =>
  answer(async () => {
    await body(request, z.object({}));
    const { db, models } = await tools();
    return measure(db, models);
  });
