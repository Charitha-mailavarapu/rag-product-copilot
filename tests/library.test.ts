import { describe, expect, it } from "vitest";
import { spellingEmbedder } from "../src/server/embed";
import { cutIntoPassages, LONGEST } from "../src/server/library";
import { layOut } from "../src/server/map";

describe("cutting documents", () => {
  it("cuts at headings and keeps all of the text", () => {
    const passages = cutIntoPassages("Title", "Opening line.\n\n## First\nOne.\n\n## Second\nTwo.");
    expect(passages).toEqual([
      { heading: "Title", text: "Opening line." },
      { heading: "First", text: "One." },
      { heading: "Second", text: "Two." },
    ]);
  });

  it("never cuts a sentence in half", () => {
    const sentence = "The shop sold 3.5 tons of apples in May.";
    const passages = cutIntoPassages("T", Array(100).fill(sentence).join(" "));
    expect(passages.length).toBeGreaterThan(3);
    for (const p of passages) {
      expect(p.text.length).toBeLessThanOrEqual(LONGEST);
      expect(p.text.startsWith("The shop")).toBe(true);
      expect(p.text.endsWith("May.")).toBe(true);
    }
    expect(passages.map((p) => p.text.split("The shop").length - 1).reduce((a, b) => a + b)).toBe(100);
  });
});

it("keeps every word of a long text without full stops", () => {
  const words = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
  const passages = cutIntoPassages("T", words);
  expect(passages.map((p) => p.text).join(" ")).toBe(words);
  expect(Math.max(...passages.map((p) => p.text.length))).toBeLessThanOrEqual(LONGEST);
});

describe("the map", () => {
  it("puts similar texts closer together than different ones, and is always the same", async () => {
    const texts = [
      ...["invoice payment supplier late", "supplier invoice payment fee", "late invoice supplier approval", "payment invoice approval supplier"],
      ...["shift staff schedule swap", "staff shift swap hours", "schedule shift staff manager", "swap shift hours staff"],
    ];
    const vectors = await spellingEmbedder.embed(texts, "passage");
    const map = layOut(vectors);
    expect(layOut(vectors)).toEqual(map);
    const distance = (a: number, b: number) => Math.hypot(map[a]!.x - map[b]!.x, map[a]!.y - map[b]!.y);
    const average = (pairs: [number, number][]) => pairs.reduce((s, [a, b]) => s + distance(a, b), 0) / pairs.length;
    const all = texts.flatMap((_, a) => texts.map((_, b) => [a, b] as [number, number])).filter(([a, b]) => a < b);
    const same = all.filter(([a, b]) => a < 4 === b < 4);
    const other = all.filter(([a, b]) => a < 4 !== b < 4);
    expect(average(same)).toBeLessThan(average(other) * 0.7);
    for (const { x, y } of map) expect(Math.min(x, y) >= 0 && Math.max(x, y) <= 1).toBe(true);
  });
});
