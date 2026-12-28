import { z } from "zod";

export const ROLES = ["staff", "finance", "people"] as const;
export type Role = (typeof ROLES)[number];

export const SECTIONS = ["problem", "people", "needs", "data", "risks", "measures"] as const;
export type Section = (typeof SECTIONS)[number];

export const VERDICTS = ["unsure", "existing", "software", "mixed", "ai"] as const;
export type Verdict = (typeof VERDICTS)[number];

/** Where a line of the plan comes from. Code decides this, not the AI. */
export type Origin = "document" | "person" | "assumption";

export type Item = {
  number: number;
  section: Section;
  text: string;
  origin: Origin;
  passageId: number | null;
  quote: string;
  source: string | null;
};

export type Hit = {
  passageId: number;
  slug: string;
  title: string;
  collection: string;
  heading: string;
  text: string;
  x: number;
  y: number;
  /** Position in each list, starting at 1. Null means that this method did not find it. */
  meaningRank: number | null;
  wordRank: number | null;
  fused: number;
  rerank: number | null;
};

export type SearchTrace = { queries: string[]; hits: Hit[]; milliseconds: number };

export type Message = {
  id: number;
  author: "partner" | "person";
  text: string;
  question: string | null;
  options: string[];
  search: SearchTrace | null;
};

export type Revision = {
  number: number;
  madeBy: "partner" | "person";
  summary: string;
  verdict: Verdict;
  verdictReason: string;
  madeAt: string;
};

// The screens of a prototype. The AI describes them as data and our own code draws them,
// so nothing that a model writes ever runs in the browser.
const goTo = z.string().nullable().describe("Id of the screen to open, or null");
export const Block = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string() }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("notice"), text: z.string(), tone: z.enum(["info", "good", "warning"]) }),
  z.object({
    type: z.literal("numbers"),
    items: z.array(z.object({ label: z.string(), value: z.string() })),
  }),
  z.object({
    type: z.literal("bars"),
    title: z.string(),
    items: z.array(z.object({ label: z.string(), value: z.number() })),
  }),
  z.object({ type: z.literal("table"), columns: z.array(z.string()), rows: z.array(z.array(z.string())) }),
  z.object({
    type: z.literal("list"),
    items: z.array(z.object({ title: z.string(), detail: z.string(), goTo })),
  }),
  z.object({
    type: z.literal("field"),
    label: z.string(),
    input: z.enum(["text", "long text", "date", "file", "choice"]),
    options: z.array(z.string()).describe("Only for a choice, otherwise empty"),
  }),
  z.object({ type: z.literal("button"), text: z.string(), goTo, main: z.boolean() }),
]);
export type Block = z.infer<typeof Block>;

export const Prototype = z.object({
  name: z.string().describe("A short name for the tool"),
  screens: z.array(z.object({ id: z.string(), title: z.string(), blocks: z.array(Block) })),
});
export type Prototype = z.infer<typeof Prototype>;

export type Project = {
  id: string;
  title: string;
  role: Role;
  items: Item[];
  messages: Message[];
  revisions: Revision[];
  shown: number;
  prototype: Prototype | null;
};

export type LibraryDocument = {
  id: number;
  slug: string;
  title: string;
  collection: "company" | "guides" | "uploads";
  kind: string;
  access: string;
  status: string;
  updated: string;
  source: string | null;
  passages: { id: number; heading: string; x: number; y: number }[];
};

export type Method = "words" | "meaning" | "both" | "reranked";
export type QualityReport = {
  embedder: string;
  reranker: string | null;
  scores: { method: Method; top3: number; mrr: number; ndcg: number }[];
  questions: { ask: string; role: Role; expect: string[]; ranks: Record<Method, number | null> }[];
  leaks: number;
  milliseconds: number;
};

/** What the server sends while the partner works, one JSON object on each line. */
export type TurnEvent =
  | { type: "searching"; queries: string[] }
  | { type: "found"; search: SearchTrace }
  | { type: "writing"; text: string }
  | { type: "done"; project: Project }
  | { type: "error"; text: string };
