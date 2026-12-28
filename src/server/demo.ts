/**
 * Stands in for the language model when there is no key. It follows a fixed list of questions and
 * copies sentences from the passages, so everything around it can be tried and tested for free.
 */

import type { Hit, Prototype, Section, Verdict } from "../shared/types";
import type { Context, Draft, Partner } from "./partner";

type Asked = { section: Section; question: string; options: string[] };

const QUESTIONS: Asked[] = [
  {
    section: "people",
    question: "Who has this problem most often?",
    options: ["Shop managers", "Head office", "Customer support", "Shop staff"],
  },
  {
    section: "problem",
    question: "How much time does it take today?",
    options: ["Under an hour a week", "About 3 hours a week", "A full day a week", "I have not measured it"],
  },
  {
    section: "needs",
    question: "What must the tool do on its first day to be worth using?",
    options: ["Save typing the same thing twice", "Show everything in one place", "Warn us when something is wrong"],
  },
  {
    section: "measures",
    question: "Which number would show that it worked?",
    options: ["Hours saved each week", "Fewer mistakes", "Faster answers", "More people using it"],
  },
];

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const sentences = (text: string) => text.match(/[^.!?\n]+(?:\.(?=\d)[^.!?\n]+)*[.!?]/g)?.map((s) => s.replace(/^- /, "").trim()) ?? [];
const words = (text: string) => new Set(text.toLowerCase().match(/[a-z]{4,}/g) ?? []);

/** The sentence that shares the most words with the question. */
function bestSentence(hit: Hit, about: Set<string>): string {
  const scored = sentences(hit.text).map((s) => ({ s, score: [...words(s)].filter((w) => about.has(w)).length }));
  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.s ?? "";
}

function sectionOf(hit: Hit): Section {
  if (hit.collection === "guides") return "measures";
  if (/policy|rules|how we|how long|screens/i.test(hit.title)) return "risks";
  if (/guide to|numbers mean/i.test(hit.title)) return "data";
  if (/why|failed|wrong|learned/i.test(hit.heading)) return "risks";
  return "problem";
}

export class DemoPartner implements Partner {
  readonly name = "demo";
  constructor(private readonly delay = 0) {}

  async plan({ messages }: Context): Promise<string[]> {
    await wait(this.delay);
    const said = messages.filter((m) => m.author === "person").map((m) => m.text);
    const topic = said[0]!;
    return said.length === 1 ? [topic, `Do we already have a tool for this? ${topic}`] : [`${topic} ${said.at(-1)}`];
  }

  async draft({ messages, items }: Context, hits: Hit[], writing: (text: string) => void): Promise<Draft> {
    const said = messages.filter((m) => m.author === "person").map((m) => m.text);
    const last = said.at(-1)!;
    const asked = QUESTIONS.find((q) => q.question === messages.filter((m) => m.author === "partner").at(-1)?.question);
    const next = QUESTIONS[said.length - 1];
    const about = words(said.join(" "));

    const changes: Draft["changes"] = [
      ...(asked || said.length === 1
        ? [{ action: "add" as const, number: null, section: asked?.section ?? ("problem" as const), text: last, origin: "person" as const, passage: null, quote: last }]
        : []),
    ];
    for (const [i, hit] of hits.entries()) {
      const quote = bestSentence(hit, about);
      if (changes.length >= 3 || !quote || items.some((item) => item.quote === quote)) continue;
      changes.push({ action: "add", number: null, section: sectionOf(hit), text: quote, origin: "document", passage: i + 1, quote });
    }
    if (!next) {
      changes.push({
        action: "add",
        number: null,
        section: "needs",
        text: "A person can check and correct every result.",
        origin: "assumption",
        passage: null,
        quote: "",
      });
    }
    const tool = hits.find((h) => /tool catalogue|project review/i.test(h.title));
    const verdict: Verdict = said.length < 3 ? "unsure" : tool ? "existing" : "software";
    const reply = hits[0]
      ? `I found something useful in “${hits[0].title}” and added what it says to the plan.${next ? "" : " The plan has all its parts now, so check the dotted lines next."}`
      : "I found nothing about this in the library, so the plan rests on what you tell me.";
    for (let end = 12; end < reply.length + 12; end += 12) {
      writing(reply.slice(0, end));
      await wait(this.delay / 8);
    }
    return {
      reply,
      question: next?.question ?? null,
      options: next?.options ?? [],
      title: (said[0]!.match(/^[^.?!]{4,60}(?=[.?!]|$)/)?.[0] ?? `${said[0]!.slice(0, 57)}…`).trim(),
      changes,
      summary: asked ? `Added your answer about ${asked.section}` : "First version of the plan",
      verdict,
      verdictReason:
        verdict === "unsure"
          ? "It is too early to say. Two more answers will help."
          : verdict === "existing"
            ? `“${tool!.title}” covers part of this already. Look there first.`
            : "The steps you described can be written as fixed rules.",
    };
  }

  async draw({ items }: Context, old: Prototype | null, change: string): Promise<Prototype> {
    await wait(this.delay * 2);
    if (old) {
      const [first, ...rest] = old.screens;
      return { ...old, screens: [{ ...first!, blocks: [...first!.blocks, { type: "notice", tone: "info", text: `Asked for: ${change}` }] }, ...rest] };
    }
    const need = items.find((i) => i.section === "needs")?.text ?? "Show everything in one place";
    return {
      name: "Morning desk",
      screens: [
        {
          id: "start",
          title: "Today",
          blocks: [
            { type: "text", text: need },
            { type: "numbers", items: [{ label: "Ready", value: "31" }, { label: "To check", value: "3" }, { label: "Minutes saved", value: "160" }] },
            { type: "list", items: [{ title: "Wichita East", detail: "Online orders are missing", goTo: "check" }, { title: "Tulsa Central", detail: "Total differs by 4%", goTo: "check" }] },
            { type: "button", text: "Add a file", goTo: "add", main: false },
          ],
        },
        {
          id: "check",
          title: "Check one shop",
          blocks: [
            { type: "notice", tone: "warning", text: "Online orders for yesterday arrive tomorrow." },
            { type: "table", columns: ["Day", "Shop", "Online"], rows: [["Monday", "$4,120", "$980"], ["Tuesday", "$3,870", "Waiting"]] },
            { type: "field", label: "Note for the team", input: "long text", options: [] },
            { type: "button", text: "Mark as checked", goTo: "start", main: true },
          ],
        },
        {
          id: "add",
          title: "Add a file",
          blocks: [
            { type: "field", label: "File", input: "file", options: [] },
            { type: "field", label: "Shop", input: "choice", options: ["Tulsa Central", "Wichita East"] },
            { type: "button", text: "Save", goTo: "start", main: true },
          ],
        },
      ],
    };
  }
}
