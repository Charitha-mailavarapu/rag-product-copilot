import { beforeEach, describe, expect, it } from "vitest";
import { toMarkdown } from "../src/server/markdown";
import type { Draft, Partner } from "../src/server/partner";
import { createProject, listProjects, readProject, saveRevision } from "../src/server/projects";
import { isQuoted, personSaid } from "../src/server/quotes";
import { check, drawPrototype, repair, takeTurn, type Tools } from "../src/server/turn";
import type { Hit, Item, TurnEvent } from "../src/shared/types";
import { makeTools } from "./helpers";

const hit = { passageId: 7, text: "It read 94% of typed invoices correctly, but only 61% of handwritten ones." } as Hit;
const item = (number: number): Item => ({ number, section: "problem", text: "Old", origin: "person", passageId: null, quote: "Old", source: null });
const change = (c: Partial<Draft["changes"][number]>): Draft["changes"][number] => ({
  action: "add", number: null, section: "risks", text: "A line", origin: "assumption", passage: null, quote: "", ...c,
});

describe("quotes", () => {
  it("accepts small differences in marks and spaces", () => {
    expect(isQuoted("The team’s “first”  plan.", "It was the team's \"first\"\nplan, they said")).toBe(true);
    expect(isQuoted("only 71% of handwritten", hit.text)).toBe(false);
    expect(isQuoted("a", "a")).toBe(false); // too short to prove anything
  });

  it("matches whole words of a person", () => {
    expect(personSaid("3 hours", ["About 3 hours a week"])).toBe(true);
    expect(personSaid("our", ["About 3 hours a week"])).toBe(false);
  });
});

describe("checking what the AI says", () => {
  it("keeps a real quote and links it to the passage", () => {
    const [line] = check({ changes: [change({ origin: "document", passage: 1, quote: "only 61% of handwritten ones" })] }, [], [hit], []);
    expect(line).toMatchObject({ origin: "document", passageId: 7 });
  });

  it.each([
    ["an invented quote", { origin: "document" as const, passage: 1, quote: "it never makes a mistake at all" }],
    ["a passage that does not exist", { origin: "document" as const, passage: 9, quote: "only 61% of handwritten ones" }],
    ["words that the person never said", { origin: "person" as const, quote: "we have a budget of $90,000" }],
  ])("turns %s into an assumption", (_, bad) => {
    expect(check({ changes: [change(bad)] }, [], [hit], ["Can AI help?"])[0]).toMatchObject({ origin: "assumption", passageId: null, quote: "" });
  });

  it("ignores lines that do not exist and lines that are changed twice", () => {
    const changes = [change({ action: "remove", number: 5 }), change({ action: "replace", number: 1 }), change({ action: "remove", number: 1 })];
    expect(check({ changes }, [item(1)], [], [])).toHaveLength(1);
  });
});

describe("the whole app", () => {
  let tools: Tools;
  let id: string;
  beforeEach(async () => {
    tools = await makeTools();
    id = await createProject(tools.db, "staff");
  });

  it("builds a plan while people talk, and every quote is real", async () => {
    const events: TurnEvent[] = [];
    await takeTurn(tools, "staff", id, "Our weekly shop reports are a mess. Can AI fix it?", (e) => events.push(e));
    await takeTurn(tools, "staff", id, "Shop managers", (e) => events.push(e));
    expect(events[0]!.type).toBe("searching");
    expect(new Set(events.map((e) => e.type))).toEqual(new Set(["searching", "found", "writing", "done"]));
    const project = (await readProject(tools.db, "staff", id))!;
    expect(project.messages).toHaveLength(4);
    expect(project.items.some((i) => i.section === "people" && i.origin === "person")).toBe(true);
    const cited = project.items.filter((i) => i.origin === "document");
    expect(cited.length).toBeGreaterThan(1);
    for (const line of cited) {
      const { rows } = await tools.db.query<{ text: string }>("SELECT text FROM passages WHERE id = $1", [line.passageId]);
      expect(isQuoted(line.quote, rows[0]!.text)).toBe(true);
    }
    expect(toMarkdown(project)).toContain("## Sources");
  });

  it("can show every old revision exactly as it was", async () => {
    const line = { action: "add" as const, section: "needs" as const, origin: "person" as const, passageId: null, quote: "" };
    const save = (changes: Parameters<typeof saveRevision>[2]) =>
      tools.db.transaction((tx) => saveRevision(tx, id, changes, { madeBy: "person", summary: "Test" }));
    await save([{ ...line, text: "First" }, { ...line, text: "Second" }]);
    await save([{ ...line, action: "replace", number: 1, text: "First, better" }]);
    await save([{ action: "remove", number: 2 }]);
    await save([{ ...line, text: "Third" }]);
    const texts = async (n?: number) => (await readProject(tools.db, "staff", id, n))!.items.map((i) => `${i.number} ${i.text}`);
    expect(await texts(1)).toEqual(["1 First", "2 Second"]);
    expect(await texts(2)).toEqual(["1 First, better", "2 Second"]);
    expect(await texts(3)).toEqual(["1 First, better"]);
    expect(await texts()).toEqual(["1 First, better", "3 Third"]); // a number is never used again
  });

  it("saves nothing from an answer that fails halfway", async () => {
    const broken: Partner = {
      name: "broken",
      plan: async () => ["reports"],
      draft: async () => ({ reply: "x", question: null, options: [], title: "x", changes: [change({})], summary: "x", verdict: "wrong" as never, verdictReason: "" }),
      draw: async () => ({ name: "", screens: [] }),
    };
    await expect(takeTurn({ ...tools, partner: broken }, "staff", id, "Hello there", () => {})).rejects.toThrow();
    const project = (await readProject(tools.db, "staff", id))!;
    expect([project.items.length, project.revisions.length, project.messages.length]).toEqual([0, 0, 1]);
  });

  it("hides a plan from other roles, because it can quote restricted files", async () => {
    expect(await readProject(tools.db, "finance", id)).toBeNull();
    expect(await listProjects(tools.db, "finance")).toEqual([]);
  });

  it("draws a prototype without dead links", async () => {
    await takeTurn(tools, "staff", id, "Managers waste hours on stock counts", () => {});
    const project = await drawPrototype(tools, "staff", (await readProject(tools.db, "staff", id))!, "");
    expect(project.prototype!.screens.length).toBeGreaterThan(1);
    const fixed = repair({ name: "x", screens: [{ id: "a", title: "A", blocks: [{ type: "button", text: "Go", goTo: "nowhere", main: true }] }] });
    expect(fixed.screens[0]!.blocks[0]).toMatchObject({ goTo: null });
  });
});
