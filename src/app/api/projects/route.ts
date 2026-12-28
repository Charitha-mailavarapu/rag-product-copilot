import { z } from "zod";
import { answer, body, currentRole, tools } from "@/server/app";
import { createProject, listProjects, readProject } from "@/server/projects";

export const GET = () => answer(async () => listProjects((await tools()).db, await currentRole()));

export const POST = (request: Request) =>
  answer(async () => {
    await body(request, z.object({}));
    const [{ db }, role] = [await tools(), await currentRole()];
    return readProject(db, role, await createProject(db, role));
  });
