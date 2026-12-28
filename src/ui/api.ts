import type { LibraryDocument, Project, QualityReport, Role, TurnEvent } from "../shared/types";

export type Session = { role: Role; partner: string; embedder: string; reranker: string | null; notice: string | null };
export type ProjectName = { id: string; title: string; madeAt: string; revision: number };
export type Passage = {
  id: number;
  heading: string;
  text: string;
  title: string;
  collection: string;
  source: string | null;
  updated: string;
};

async function call<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const form = options.body instanceof FormData;
  const response = await fetch(`/api${path}`, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: options.body && !form ? { "Content-Type": "application/json" } : {},
    body: form ? (options.body as FormData) : options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error ?? "The server did not answer. Is it still running?");
  return data as T;
}

export const getSession = () => call<Session>("/session");
export const setRole = (role: Role) => call("/session", { body: { role } });
export const getProjects = () => call<ProjectName[]>("/projects");
export const newProject = () => call<Project>("/projects", { body: {} });
export const getProject = (id: string, revision?: number) =>
  call<Project>(`/projects/${id}${revision ? `?revision=${revision}` : ""}`);
export const deleteProject = (id: string) => call(`/projects/${id}`, { method: "DELETE" });
export const changeItem = (id: string, body: object) => call<Project>(`/projects/${id}/items`, { body });
export const drawPrototype = (id: string, change: string) => call<Project>(`/projects/${id}/prototype`, { body: { change } });
export const getLibrary = () => call<LibraryDocument[]>("/library");
export const removeUpload = (id: number) => call<LibraryDocument[]>(`/library/${id}`, { method: "DELETE" });
export const getPassage = (id: number) => call<Passage>(`/passages/${id}`);
export const measureQuality = () => call<QualityReport>("/quality", { body: {} });
export function upload(file: File) {
  const form = new FormData();
  form.append("file", file);
  return call<LibraryDocument[]>("/library", { body: form });
}

/** Sends a message and reports each step of the answer as it arrives. */
export async function talk(id: string, text: string, onEvent: (event: TurnEvent) => void): Promise<void> {
  const response = await fetch(`/api/projects/${id}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!response.ok || !response.body) {
    throw new Error((await response.json().catch(() => null))?.error ?? "The server did not answer.");
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    rest = lines.pop()!;
    for (const line of lines) if (line) onEvent(JSON.parse(line));
  }
}
