"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type LibraryDocument, type Project, type QualityReport, ROLES, type Role, type SearchTrace } from "../shared/types";
import { ROLE_NAMES } from "../shared/words";
import * as api from "./api";
import { Canvas, type CanvasHandle, type Leader, type SheetId, SHEETS } from "./Canvas";
import { EvidenceSheet } from "./EvidenceSheet";
import { Inspector } from "./Inspector";
import { Logo } from "./Logo";
import { PlanSheet } from "./PlanSheet";
import { PrototypeSheet } from "./PrototypeSheet";
import { QualitySheet } from "./QualitySheet";
import { type Progress, Talk } from "./Talk";

type Picked = { line: number } | { passage: number } | null;

const planInAddress = () => new URLSearchParams(location.search).get("plan");
function setAddress(id: string) {
  history.replaceState(null, "", `?plan=${id}`);
}

export function Desk() {
  const [session, setSession] = useState<api.Session | null>(null);
  const [projects, setProjects] = useState<api.ProjectName[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [library, setLibrary] = useState<LibraryDocument[]>([]);
  const [search, setSearch] = useState<SearchTrace | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [picked, setPicked] = useState<Picked>(null);
  const [sheet, setSheet] = useState<SheetId>("plan");
  const [phoneTalk, setPhoneTalk] = useState(true);
  const [report, setReport] = useState<QualityReport | null>(null);
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [light, setLight] = useState(false);
  const canvas = useRef<CanvasHandle>(null);
  const open = useRef<string | null>(null); // the plan on the table now

  const show = useCallback((next: Project) => {
    open.current = next.id;
    setProject(next);
    setAddress(next.id);
    setSearch(next.messages.findLast((m) => m.search)?.search ?? null);
    setPicked(null);
  }, []);

  /** Runs something and explains what went wrong if it fails. */
  const run = useCallback(async (name: string, work: () => Promise<void>) => {
    setError("");
    setWorking(name);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorking("");
    }
  }, []);

  const start = useCallback(async () => {
    const [now, names, documents] = await Promise.all([api.getSession(), api.getProjects(), api.getLibrary()]);
    setSession(now);
    setLibrary(documents);
    const wanted = names.find((p) => p.id === planInAddress()) ?? names[0];
    show(wanted ? await api.getProject(wanted.id) : await api.newProject());
    setProjects(await api.getProjects());
  }, [show]);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    setLight(document.documentElement.dataset.print === "white");
    run("start", start);
  }, [run, start]);

  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).closest("input, textarea, select") || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "0") canvas.current?.flyTo("all");
      const wanted = SHEETS[Number(event.key) - 1];
      if (wanted) canvas.current?.flyTo(wanted.id);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);

  function switchPrint() {
    const next = !light;
    setLight(next);
    document.documentElement.dataset.print = next ? "white" : "blue";
    try {
      localStorage.setItem("print", next ? "white" : "blue");
    } catch {
      // Storage can be turned off. The choice then lasts until the page closes.
    }
  }

  async function send(text: string) {
    if (!project) return;
    const { id } = project;
    setError("");
    setProgress({ text, queries: [], search: null, writing: "" });
    let failed = "";
    try {
      await api.talk(id, text, (event) => {
        if (open.current !== id) return; // another plan was opened meanwhile
        if (event.type === "searching") setProgress((p) => p && { ...p, queries: event.queries });
        if (event.type === "found") {
          setProgress((p) => p && { ...p, search: event.search });
          setSearch(event.search);
        }
        if (event.type === "writing") setProgress((p) => p && { ...p, writing: event.text });
        if (event.type === "done") show(event.project);
        if (event.type === "error") failed = event.text;
      });
    } catch (e) {
      failed = (e as Error).message;
    }
    if (open.current === id) {
      setProgress(null);
      if (failed) {
        setError(failed);
        await api.getProject(id).then(show, () => {}); // the message itself was saved
      }
    }
    setProjects(await api.getProjects().catch(() => projects));
  }

  const lineNow = picked && "line" in picked ? project?.items.find((i) => i.number === picked.line) : undefined;
  const passageNow = lineNow?.passageId ?? (picked && "passage" in picked ? picked.passage : null);
  const leaders = useMemo<Leader[]>(
    () =>
      (project?.items ?? [])
        .filter((i) => i.passageId)
        .map((i) => ({ from: `line-${i.number}`, to: `passage-${i.passageId}`, origin: i.origin, active: lineNow?.number === i.number })),
    [project, lineNow?.number],
  );
  const cited = useMemo(() => new Set((project?.items ?? []).flatMap((i) => i.passageId ?? [])), [project]);

  if (!project || !session) {
    return (
      <main className="opening">
        <Logo size={96} />
        <p>{error || "Rolling out the paper. The first start downloads a small search model and reads the library, so it can take a minute."}</p>
        {error && <button type="button" className="main" onClick={() => run("start", start)}>Try again</button>}
      </main>
    );
  }
  const older = project.shown < (project.revisions.at(-1)?.number ?? 0);

  return (
    <div className={phoneTalk ? "desk talking" : "desk"}>
      <header className="bar">
        <span className="brand"><Logo /> Blueprint</span>
        <label className="hidden" htmlFor="plans">Plan</label>
        <select id="plans" value={project.id} disabled={!!working} onChange={(e) => run("open", async () => { setProgress(null); show(await api.getProject(e.target.value)); })}>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
        </select>
        <button type="button" disabled={!!working} onClick={() => run("new", async () => {
          setProgress(null);
          show(await api.newProject());
          setProjects(await api.getProjects());
          canvas.current?.flyTo("plan");
          setPhoneTalk(true);
        })}>New plan</button>
        {projects.length > 1 && (
          <button type="button" disabled={!!working || !!progress} onClick={() => {
            if (window.confirm(`Delete “${project.title}”? This cannot be undone.`)) run("delete", async () => { await api.deleteProject(project.id); await start(); });
          }}>Delete</button>
        )}
      </header>

      <Talk messages={project.messages} progress={progress} onSend={send} onShowSearch={(s) => { setSearch(s); canvas.current?.flyTo("evidence"); setPhoneTalk(false); }} />

      <div className="table">
        <div className="tools">
          <label htmlFor="role">Search as</label>
          <select id="role" value={session.role} disabled={!!working || !!progress} onChange={(e) => run("role", async () => { await api.setRole(e.target.value as Role); setReport(null); await start(); })}>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_NAMES[r]}</option>)}
          </select>
          <button type="button" onClick={switchPrint}>{light ? "Blue paper" : "White paper"}</button>
        </div>
        <Canvas
          handle={canvas} current={sheet} onCurrent={setSheet} leaders={leaders}
          sheets={{
            plan: <PlanSheet project={project} picked={lineNow?.number ?? null} onPick={(line) => setPicked({ line })} onRevision={(n) => run("revision", async () => {
              const old = await api.getProject(project.id, n);
              if (open.current === old.id) { setProject(old); setPicked(null); }
            })} />,
            evidence: <EvidenceSheet library={library} search={search} picked={passageNow} cited={cited} hasReranker={!!session.reranker} onPick={(passage) => setPicked({ passage })}
              onUpload={(file) => run("upload", async () => setLibrary(await api.upload(file)))}
              onRemove={(id) => run("remove", async () => setLibrary(await api.removeUpload(id)))} />,
            prototype: <PrototypeSheet project={project} working={working === "draw"} onDraw={(change) => run("draw", async () => {
              const drawn = await api.drawPrototype(project.id, change);
              if (open.current === drawn.id) setProject(drawn);
            })} />,
            quality: <QualitySheet report={report} working={working === "measure"} onRun={() => run("measure", async () => setReport(await api.measureQuality()))} />,
          }}
        />
        {(lineNow || passageNow) && (
          <Inspector item={lineNow ?? null} passageId={passageNow} readOnly={older || !!progress} onClose={() => setPicked(null)}
            onChange={(body) => run("change", async () => { const next = await api.changeItem(project.id, body); setProject(next); if ("action" in body && body.action === "remove") setPicked(null); })} />
        )}
        {error && <p className="error" role="alert">{error} <button type="button" onClick={() => setError("")}>Close</button></p>}
        {(session.partner === "demo" || session.notice) && (
          <p className="mode">
            {session.partner === "demo" && "Demo mode: a fixed script stands in for the AI. "}{session.notice}
          </p>
        )}
      </div>

      <nav className="phone" aria-label="Views">
        <button type="button" aria-current={phoneTalk ? "true" : undefined} onClick={() => setPhoneTalk(true)}>Talk</button>
        {SHEETS.map((s) => (
          <button key={s.id} type="button" aria-current={!phoneTalk && sheet === s.id ? "true" : undefined} onClick={() => { setPhoneTalk(false); setSheet(s.id); scrollTo(0, 0); }}>
            {s.id === "quality" ? "Quality" : s.name}
          </button>
        ))}
      </nav>
    </div>
  );
}
