import { randomUUID } from "node:crypto";
import { Problem } from "./app";

const LARGEST = 5 * 1024 * 1024;
const MOST_LETTERS = 150_000;

/** Reads a text, Markdown or PDF file. */
export async function readUpload(file: File) {
  const type = file.name.toLowerCase().match(/\.(md|txt|pdf)$/)?.[1];
  if (!type) throw new Problem(415, "Use a .pdf, .txt or .md file.");
  if (file.size > LARGEST) throw new Problem(413, "The file is larger than 5 MB.");
  let body: string;
  if (type === "pdf") {
    const { extractText } = await import("unpdf");
    try {
      const { text } = await extractText(new Uint8Array(await file.arrayBuffer()), { mergePages: false });
      body = text.join("\n\n");
    } catch {
      throw new Problem(422, "This PDF could not be read.");
    }
  } else {
    body = await file.text();
  }
  body = body.replaceAll("\0", "").replaceAll("\r\n", "\n").trim();
  if (body.length < 20) throw new Problem(422, "No text was found. A scanned PDF has pictures of text only.");
  if (body.length > MOST_LETTERS) throw new Problem(413, "The file has too much text. Upload the part you need.");
  return {
    slug: `upload-${randomUUID()}`,
    title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 100),
    collection: "uploads" as const,
    kind: "upload",
    access: "everyone",
    status: "current",
    replacedBy: null,
    source: null,
    updated: new Date().toISOString().slice(0, 10),
    body,
  };
}
