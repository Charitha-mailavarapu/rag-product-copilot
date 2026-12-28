"use client";
import { useEffect, useId, useState } from "react";
import type { Block, Project, Prototype } from "../shared/types";

type Go = (screen: string) => void;

function Field({ block }: { block: Extract<Block, { type: "field" }> }) {
  const id = useId();
  return (
    <div className="p-field">
      <label htmlFor={id}>{block.label}</label>
      {block.input === "choice" ? (
        <select id={id}>{block.options.map((o, i) => <option key={i}>{o}</option>)}</select>
      ) : block.input === "long text" ? (
        <textarea id={id} rows={3} />
      ) : (
        <input id={id} type={block.input} />
      )}
    </div>
  );
}

function Draw({ block, go }: { block: Block; go: Go }) {
  switch (block.type) {
    case "heading":
      return <h3>{block.text}</h3>;
    case "text":
      return <p>{block.text}</p>;
    case "notice":
      return <p className={`p-notice ${block.tone}`}><strong>{{ info: "Note", good: "Done", warning: "Check" }[block.tone]}</strong> {block.text}</p>;
    case "numbers":
      return <dl className="p-numbers">{block.items.map((n, i) => <div key={i}><dt>{n.label}</dt><dd>{n.value}</dd></div>)}</dl>;
    case "bars": {
      const most = Math.max(...block.items.map((b) => b.value), 1);
      return (
        <div className="p-bars">
          <h4>{block.title}</h4>
          {block.items.map((b, i) => <p key={i}><span>{b.label}</span><i style={{ width: `${(55 * Math.max(0, b.value)) / most}%` }} />{b.value.toLocaleString("en-US")}</p>)}
        </div>
      );
    }
    case "table":
      return (
        <div className="p-table" data-scroll>
          <table>
            <thead><tr>{block.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr></thead>
            <tbody>{block.rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    case "list":
      return (
        <ul className="p-list">
          {block.items.map((item, i) => {
            const inside = <><strong>{item.title}</strong><small>{item.detail}</small></>;
            return <li key={i}>{item.goTo ? <button type="button" onClick={() => go(item.goTo!)}>{inside}</button> : <div>{inside}</div>}</li>;
          })}
        </ul>
      );
    case "field":
      return <Field block={block} />;
    case "button":
      return <button type="button" className={block.main ? "p-button on" : "p-button"} onClick={() => block.goTo && go(block.goTo)}>{block.text}</button>;
  }
}

/** The screens as a small map, with an arrow for each link. */
function Flow({ prototype, current, go }: { prototype: Prototype; current: string; go: Go }) {
  const place = new Map(prototype.screens.map((s, i) => [s.id, { x: 20 + (i % 2) * 40, y: 14 + i * 104 }]));
  const links = new Set<string>();
  for (const s of prototype.screens) {
    for (const b of s.blocks) {
      if (b.type === "button" && b.goTo) links.add(`${s.id}|${b.goTo}`);
      if (b.type === "list") for (const i of b.items) if (i.goTo) links.add(`${s.id}|${i.goTo}`);
    }
  }
  const height = prototype.screens.length * 104 + 10;
  return (
    <div className="flow">
      <h2>Screens</h2>
      <div style={{ height }}>
        <svg width="300" height={height} aria-hidden="true">
          <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1L9 5L0 9" /></marker></defs>
          {[...links].map((link) => {
            const [a, b] = link.split("|").map((id) => place.get(id)!) as [{ x: number; y: number }, { x: number; y: number }];
            if (a === b) return null;
            const down = b.y > a.y;
            const [x1, x2, bend] = down ? [a.x + 190, b.x + 190, 60] : [a.x, b.x, -34];
            const [y1, y2] = [a.y + (down ? 42 : 24), b.y + (down ? 20 : 44)];
            return <path key={link} markerEnd="url(#arrow)" d={`M${x1} ${y1}C${x1 + bend} ${y1} ${x2 + bend} ${y2} ${x2} ${y2}`} />;
          })}
        </svg>
        {prototype.screens.map((s) => (
          <button key={s.id} type="button" className={s.id === current ? "on" : ""} aria-pressed={s.id === current} style={{ left: place.get(s.id)!.x, top: place.get(s.id)!.y }} onClick={() => go(s.id)}>
            {s.title}
          </button>
        ))}
      </div>
    </div>
  );
}

type Props = { project: Project; working: boolean; onDraw(change: string): void };

export function PrototypeSheet({ project, working, onDraw }: Props) {
  const { prototype } = project;
  const [screen, setScreen] = useState("");
  const [change, setChange] = useState("");
  const shown = prototype?.screens.find((s) => s.id === screen) ?? prototype?.screens[0];
  useEffect(() => setChange(""), [prototype]);
  return (
    <div className="paper prototype">
      <header>
        <h1>{prototype ? prototype.name : "Prototype"}</h1>
        <p>{prototype ? "Click through it. The content is invented, and nothing is saved." : "A clickable sketch of the tool, drawn from the plan."}</p>
      </header>
      {!prototype && (
        <div className="undrawn">
          <svg viewBox="0 0 520 300" aria-hidden="true">
            <path d="M20 20h480v260H20zM20 62h480M44 92h200v60H44zM264 92h212v60H264zM44 176h432M44 206h432M44 236h432" />
            <path d="M20 20l480 260M500 20L20 280" className="cross" />
          </svg>
          <p>{project.items.length ? "There is enough in the plan for a first sketch." : "Describe the problem first. Then this sheet can be drawn."}</p>
          <button type="button" className="main" disabled={working || !project.items.length} onClick={() => onDraw("")}>
            {working ? "Drawing…" : "Draw the first version"}
          </button>
        </div>
      )}
      {prototype && shown && (
        <div className="workbench">
          <Flow prototype={prototype} current={shown.id} go={setScreen} />
          <div className={working ? "device busy" : "device"}>
            <div className="device-top"><strong>{prototype.name}</strong><span>{shown.title}</span></div>
            <div className="device-body" key={shown.id}>
              {shown.blocks.map((b, i) => <Draw key={i} block={b} go={setScreen} />)}
            </div>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); onDraw(change); }}>
            <label htmlFor="change">What should change?</label>
            <textarea id="change" rows={3} maxLength={500} value={change} onChange={(e) => setChange(e.target.value)} placeholder="Add a screen for the area manager" />
            <button className="main" disabled={working || !change.trim()}>{working ? "Drawing…" : "Change it"}</button>
          </form>
        </div>
      )}
    </div>
  );
}
