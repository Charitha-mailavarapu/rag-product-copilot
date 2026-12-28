"use client";
import { useMemo, useRef, useState } from "react";
import type { LibraryDocument, SearchTrace } from "../shared/types";

const [WIDTH, HEIGHT] = [1040, 600];
const NAMES = { company: "Kestrel Home (fictional)", guides: "Public guides", uploads: "Your files" } as const;

function Mark({ collection, x, y, size }: { collection: LibraryDocument["collection"]; x: number; y: number; size: number }) {
  if (collection === "guides") return <rect x={x - size} y={y - size} width={2 * size} height={2 * size} />;
  if (collection === "uploads") return <path d={`M${x} ${y - size * 1.3}l${size * 1.3} ${size * 2.2}h${-size * 2.6}z`} />;
  return <circle cx={x} cy={y} r={size * 1.1} />;
}

type Props = {
  library: LibraryDocument[];
  search: SearchTrace | null;
  picked: number | null;
  cited: Set<number>;
  onPick(passage: number): void;
  onUpload(file: File): Promise<void>;
  onRemove(id: number): void;
  hasReranker: boolean;
};

export function EvidenceSheet({ library, search, picked, cited, onPick, onUpload, onRemove, hasReranker }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const [adding, setAdding] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const dots = useMemo(
    () => library.flatMap((d) => d.passages.map((p) => ({ ...p, collection: d.collection, px: p.x * WIDTH, py: p.y * HEIGHT }))),
    [library],
  );
  const place = useMemo(() => new Map(dots.map((d) => [d.id, d])), [dots]);
  const hits = (search?.hits ?? []).filter((h) => place.has(h.passageId));

  const ranks = new Map(hits.map((h, i) => [h.passageId, i]));

  // The question sits between its results, closest to the best ones.
  const weights = hits.map((_, i) => 1 / (i + 1));
  const sum = weights.reduce((a, b) => a + b, 0);
  const middle = (axis: "px" | "py") => hits.reduce((t, h, i) => t + place.get(h.passageId)![axis] * weights[i]!, 0) / sum;
  const question = hits.length ? { x: middle("px"), y: middle("py") } : null;
  const near = hover ?? picked;
  const label = near ? place.get(near) : undefined;
  const shown = library.filter((d) => d.title.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="paper evidence">
      <header>
        <h1>Evidence</h1>
        <p>
          Each mark is one passage. Marks that are close together have a similar meaning. The rings show where your last
          question landed. Point at a mark to see the rest of its document.
        </p>
      </header>
      <figure>
        <svg viewBox={`-20 -20 ${WIDTH + 40} ${HEIGHT + 40}`} role="group" aria-label="Map of all passages">
          {library.filter((d) => d.passages.some((p) => p.id === near)).map((d) => (
            <path key={d.id} className="thread" d={d.passages.map((p, i) => `${i ? "L" : "M"}${p.x * WIDTH} ${p.y * HEIGHT}`).join("")} />
          ))}
          {question && (
            <g className="landing" key={`${question.x}-${question.y}`}>
              {[34, 78, 132].map((r) => <circle key={r} cx={question.x} cy={question.y} r={r} />)}
              <path d={`M${question.x - 14} ${question.y}h28M${question.x} ${question.y - 14}v28`} />
              {hits.map((h) => {
                const p = place.get(h.passageId)!;
                return <path key={h.passageId} className="ray" d={`M${question.x} ${question.y}L${p.px} ${p.py}`} />;
              })}
            </g>
          )}
          {/* Results come last, so that they are drawn on top. */}
          {[...dots.filter((d) => !ranks.has(d.id)), ...dots.filter((d) => ranks.has(d.id))].map((d) => {
            const rank = ranks.get(d.id) ?? -1;
            const state = [rank >= 0 && "hit", cited.has(d.id) && "cited", picked === d.id && "picked"].filter(Boolean).join(" ");
            return (
              <g key={d.id} data-anchor={`passage-${d.id}`} className={`mark ${state}`} onPointerEnter={() => setHover(d.id)} onPointerLeave={() => setHover(null)} onClick={() => onPick(d.id)}>
                <circle className="target" cx={d.px} cy={d.py} r="11" />
                <Mark collection={d.collection} x={d.px} y={d.py} size={rank >= 0 ? 11 : 4.5} />
                {rank >= 0 && <text x={d.px} y={d.py + 4.5} textAnchor="middle">{rank + 1}</text>}
              </g>
            );
          })}
          {label && (
            <text className="label" x={Math.min(Math.max(label.px, 170), WIDTH - 170)} y={label.py < 40 ? label.py + 32 : label.py - 20} textAnchor="middle">
              {label.heading.length > 60 ? `${label.heading.slice(0, 58)}…` : label.heading}
            </text>
          )}
        </svg>
        <figcaption>
          <span><svg width="14" height="14"><Mark collection="company" x={7} y={7} size={5} /></svg>{NAMES.company}</span>
          <span><svg width="14" height="14"><Mark collection="guides" x={7} y={7} size={4.5} /></svg>{NAMES.guides}</span>
          <span><svg width="14" height="14"><Mark collection="uploads" x={7} y={7} size={4.5} /></svg>{NAMES.uploads}</span>
        </figcaption>
      </figure>

      <section className="trace">
        <h2>Why these passages</h2>
        {!hits.length && <p className="hint">Ask something, and this table shows how each passage was found.</p>}
        {hits.length > 0 && (
          <>
            <p>Searched for {search!.queries.map((q) => `“${q}”`).join(", ")}</p>
            <table>
              <thead>
                <tr>
                  <th scope="col">Final place</th><th scope="col">Passage</th><th scope="col">By meaning</th>
                  <th scope="col">By words</th><th scope="col">{hasReranker ? "Reranker score" : "Joined score"}</th>
                </tr>
              </thead>
              <tbody>
                {hits.map((h, i) => (
                  <tr key={h.passageId}>
                    <td>{i + 1}</td>
                    <th scope="row"><button type="button" className="plain" onClick={() => onPick(h.passageId)}>{h.heading}</button></th>
                    <td>{h.meaningRank ?? "Not found"}</td><td>{h.wordRank ?? "Not found"}</td>
                    <td>{h.rerank === null ? h.fused.toFixed(4) : h.rerank.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section className="shelf">
        <div className="shelf-head">
          <h2>Library, {library.length} documents</h2>
          <label htmlFor="filter" className="hidden">Find a document by title</label>
          <input id="filter" type="search" placeholder="Find by title" value={filter} onChange={(e) => setFilter(e.target.value)} />
          <input ref={file} type="file" accept=".pdf,.txt,.md" className="hidden" aria-label="Choose a file to add" tabIndex={-1} onChange={async (e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (!chosen) return;
            setAdding(true);
            await onUpload(chosen);
            setAdding(false);
          }} />
          <button type="button" disabled={adding} onClick={() => file.current?.click()}>{adding ? "Reading…" : "Add a file"}</button>
        </div>
        <ul data-scroll>
          {shown.map((d) => (
            <li key={d.id}>
              <button type="button" className="plain" onClick={() => onPick(d.passages[0]!.id)}>{d.title}</button>
              <small>
                {NAMES[d.collection]}
                {d.access !== "everyone" && `, only for ${d.access}`}
                {d.status === "replaced" && ", outdated and not searched"}
              </small>
              {d.collection === "uploads" && <button type="button" className="plain remove" onClick={() => onRemove(d.id)}>Remove</button>}
            </li>
          ))}
          {!shown.length && <li>No title matches “{filter}”.</li>}
        </ul>
      </section>
    </div>
  );
}
