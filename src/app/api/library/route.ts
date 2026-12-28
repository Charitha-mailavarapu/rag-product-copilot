import { answer, currentRole, Problem, tools } from "@/server/app";
import { addDocument, listLibrary, refreshMap } from "@/server/library";
import { readUpload } from "@/server/upload";

export const GET = () => answer(async () => listLibrary((await tools()).db, await currentRole()));

export const POST = (request: Request) =>
  answer(async () => {
    // A form can come from another website. Browsers say so in this header.
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin") throw new Problem(403, "Upload files from this page only.");
    const { db, models } = await tools();
    const file = (await request.formData()).get("file");
    if (!(file instanceof File)) throw new Problem(422, "Choose a file first.");
    const { rows } = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM passages");
    const document = await readUpload(file);
    if (rows[0]!.count > 1500) throw new Problem(409, "The library is full. Remove a file first.");
    await addDocument(db, models.embedder, document);
    await refreshMap(db);
    return listLibrary(db, await currentRole());
  });
