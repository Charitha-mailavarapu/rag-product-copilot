import type { Method, Origin, Role, Section, Verdict } from "./types";

export const SECTION_NAMES: Record<Section, string> = {
  problem: "Problem",
  people: "People",
  needs: "What it must do",
  data: "Data",
  risks: "Risks and rules",
  measures: "How we will know it worked",
};

export const VERDICT_NAMES: Record<Verdict, string> = {
  unsure: "Too early to say",
  existing: "Use what you have",
  software: "Normal software",
  mixed: "Software with some AI",
  ai: "Mostly AI",
};

export const ORIGIN_NAMES: Record<Origin, string> = {
  document: "From a document",
  person: "You said this",
  assumption: "Assumption to check",
};

export const ROLE_NAMES: Record<Role, string> = { staff: "Staff", finance: "Finance", people: "People team" };

export const METHOD_NAMES: Record<Method, string> = {
  words: "By words",
  meaning: "By meaning",
  both: "Both, joined",
  reranked: "Joined, then reranked",
};
