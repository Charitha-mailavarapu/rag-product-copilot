import { beforeAll, describe, expect, it } from "vitest";
import { accessOf, listLibrary, readPassage, removeUpload } from "../src/server/library";
import { firstRight, measure, ndcg } from "../src/server/quality";
import { join, search } from "../src/server/search";
import type { Tools } from "../src/server/turn";
import type { Hit } from "../src/shared/types";
import { makeTools } from "./helpers";

let tools: Tools;
beforeAll(async () => {
  tools = await makeTools();
});
const find = (question: string, role: "staff" | "finance" | "people" = "staff", limit = 8) =>
  search(tools.db, tools.models, role, [question], limit);

describe("search", () => {
  it("finds an exact code that has no meaning of its own", async () => {
    const [first] = await find("KH-REP");
    expect(first!.slug).toBe("report-desk");
    expect(first!.wordRank).toBe(1);
  });

  it("does not need every word of the question", async () => {
    expect((await find("why oh why did the invoice reader zebra stop"))[0]!.slug).toBe("invoice-reader");
  });

  it("uses the new policy and never the outdated one", async () => {
    const hits = await find("Is staff use of AI tools allowed? What is the AI policy?", "staff", 50);
    expect(hits.map((h) => h.slug)).toContain("ai-policy-2026");
    expect(hits.map((h) => h.slug)).not.toContain("ai-policy-2024");
  });

  it("takes at most two passages from one document", async () => {
    const counts = new Map<string, number>();
    for (const h of await find("invoice reader AI typed handwritten supplier test", "staff", 20)) {
      counts.set(h.slug, (counts.get(h.slug) ?? 0) + 1);
    }
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
  });

  it("survives strange input", async () => {
    for (const text of ["'); DROP TABLE documents; --", "& | ! ( ) :*", "日本語", "the and of"]) await find(text);
    expect((await find("KH-REP")).length).toBeGreaterThan(0);
  });

  it("reranks with the slow model when there is one", async () => {
    const reranker = { name: "test", score: async (_: string, passages: string[]) => passages.map((p) => (p.includes("KH-SUP") ? 9 : 0)) };
    const hits = await search(tools.db, { ...tools.models, reranker }, "staff", ["supplier spreadsheet"], 5);
    expect(hits[0]!.slug).toBe("supplier-data-guide");
    expect(hits[0]!.rerank).toBe(9);
  });

  it("adds up the points of a passage that several questions find", () => {
    const hit = (passageId: number, fused: number, meaningRank: number | null): Hit => ({
      passageId, fused, meaningRank, wordRank: null, rerank: null, slug: `${passageId}`, title: "", collection: "", heading: "", text: "", x: 0, y: 0,
    });
    const joined = join([[hit(1, 0.5, 1), hit(2, 0.4, 2)], [hit(2, 0.3, 1)]]);
    expect(joined.map((h) => h.passageId)).toEqual([2, 1]);
    expect(joined[0]!.meaningRank).toBe(1);
  });
});

describe("permissions", () => {
  it("shows restricted documents to the right role only", async () => {
    const question = "What is the budget for internal tools in 2027?";
    expect((await find(question, "finance"))[0]!.slug).toBe("tool-budget-2027");
    for (const role of ["staff", "people"] as const) {
      expect((await find(question, role, 50)).map((h) => h.slug)).not.toContain("tool-budget-2027");
      expect((await listLibrary(tools.db, role)).map((d) => d.slug)).not.toContain("tool-budget-2027");
    }
  });

  it("does not open a restricted passage by its number", async () => {
    const [hit] = await find("budget for internal tools", "finance");
    expect(await readPassage(tools.db, "finance", hit!.passageId)).not.toBeNull();
    expect(await readPassage(tools.db, "staff", hit!.passageId)).toBeNull();
    expect(accessOf("staff")).toEqual(["everyone"]);
  });

  it("can only remove uploads", async () => {
    const [first] = await listLibrary(tools.db, "staff");
    expect(await removeUpload(tools.db, "staff", first!.id)).toBe(false);
  });
});

describe("measuring", () => {
  it("scores places correctly", () => {
    const hits = [{ slug: "a" }, { slug: "a" }, { slug: "b" }, { slug: "c" }];
    expect(firstRight(hits, ["b"])).toBe(2);
    expect(firstRight(hits, ["z"])).toBeNull();
    expect(ndcg(hits, ["a"])).toBe(1);
    expect(ndcg(hits, ["b"])).toBeCloseTo(1 / Math.log2(3));
  });

  it("finds no leaks, and joining both lists is better than either one", async () => {
    const report = await measure(tools.db, tools.models);
    expect(report.leaks).toBe(0);
    const score = Object.fromEntries(report.scores.map((s) => [s.method, s.mrr]));
    expect(score.both).toBeGreaterThan(Math.max(score.words!, score.meaning!));
  });

  it("only uses questions whose documents exist", async () => {
    const slugs = new Set((await tools.db.query<{ slug: string }>("SELECT slug FROM documents")).rows.map((r) => r.slug));
    for (const q of (await measure(tools.db, tools.models)).questions) for (const s of q.expect) expect(slugs).toContain(s);
  });
});
