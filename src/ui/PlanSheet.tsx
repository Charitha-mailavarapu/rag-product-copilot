"use client";
import { type Item, type Project, SECTIONS, type Section, type Verdict } from "../shared/types";
import { ORIGIN_NAMES, SECTION_NAMES, VERDICT_NAMES } from "../shared/words";

const HINTS: Record<Section, string> = {
  problem: "What goes wrong, how often, and what it costs.",
  people: "Who has the problem.",
  needs: "What the tool must do to be useful.",
  data: "What it needs to know, and how far to trust that.",
  risks: "What could go wrong, and which rules apply.",
  measures: "One number that will show success.",
};

const STOPS: Verdict[] = ["existing", "software", "mixed", "ai"];

/** A dial with four stops, from using what exists to building something with a lot of AI. */
function Dial({ verdict, reason }: { verdict: Verdict; reason: string }) {
  const stop = STOPS.indexOf(verdict);
  const angle = stop < 0 ? 0 : -67.5 + 45 * stop;
  const point = (degrees: number, radius: number) => {
    const a = ((degrees - 90) * Math.PI) / 180;
    return `${(150 + radius * Math.cos(a)).toFixed(1)} ${(150 + radius * Math.sin(a)).toFixed(1)}`;
  };
  return (
    <div className="dial">
      <svg viewBox="0 0 300 168" role="img" aria-label={`What to build: ${VERDICT_NAMES[verdict]}`}>
        {STOPS.map((s, i) => (
          <path key={s} className={i === stop ? "arc on" : "arc"} d={`M${point(-89 + 45 * i, 120)}A120 120 0 0 1 ${point(-46 + 45 * i, 120)}`} />
        ))}
        {Array.from({ length: 21 }, (_, i) => (
          <path key={i} className="tick" d={`M${point(-90 + 9 * i, 98)}L${point(-90 + 9 * i, i % 5 ? 92 : 86)}`} />
        ))}
        <g className={stop < 0 ? "needle resting" : "needle"} style={{ transform: `rotate(${angle}deg)` }}>
          <path d="M150 150V46M143 62l7-18 7 18" />
        </g>
        <circle cx="150" cy="150" r="9" className="hub" />
      </svg>
      <div>
        <h2>What to build</h2>
        <p className="verdict">{VERDICT_NAMES[verdict]}</p>
        <p>{reason || "The needle moves when there is enough to decide."}</p>
      </div>
    </div>
  );
}

function Line({ item, picked, fresh, onPick }: { item: Item; picked: boolean; fresh: boolean; onPick(): void }) {
  return (
    <li className={fresh ? "fresh" : ""}>
      <button type="button" className={`line ${item.origin}${picked ? " picked" : ""}`} data-anchor={`line-${item.number}`} aria-pressed={picked} onClick={onPick}>
        <span className="balloon">{item.number}</span>
        <span>
          {item.text}
          <small>{item.origin === "document" ? (item.source ?? "The document was removed") : ORIGIN_NAMES[item.origin]}</small>
        </span>
      </button>
    </li>
  );
}

type Props = {
  project: Project;
  picked: number | null;
  onPick(number: number): void;
  onRevision(number: number): void;
};

export function PlanSheet({ project, picked, onPick, onRevision }: Props) {
  const { items, revisions, shown } = project;
  const revision = revisions.find((r) => r.number === shown);
  const latest = revisions.at(-1)?.number ?? 0;
  const empty = SECTIONS.filter((s) => !items.some((i) => i.section === s));
  const guesses = items.filter((i) => i.origin === "assumption").length;
  const left = [
    ...empty.map((s) => `Nothing yet about ${SECTION_NAMES[s].toLowerCase()}`),
    ...(guesses ? [`${guesses} ${guesses === 1 ? "assumption" : "assumptions"} to check`] : []),
  ];
  return (
    <div className="paper plan">
      <header>
        <h1>{project.title}</h1>
        <Dial verdict={revision?.verdict ?? "unsure"} reason={revision?.verdictReason ?? ""} />
      </header>
      <div className="sections">
        {SECTIONS.map((section) => {
          const own = items.filter((i) => i.section === section);
          return (
            <section key={section} className={section}>
              <h2>{SECTION_NAMES[section]}</h2>
              {own.length === 0 && <p className="hint">{HINTS[section]}</p>}
              <ul>
                {own.map((item) => (
                  <Line key={`${item.number}-${item.text}`} item={item} picked={picked === item.number} fresh={shown === latest} onPick={() => onPick(item.number)} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>
      <footer>
        <div className="key">
          <h2>Where each line comes from</h2>
          <ul>
            {(["document", "person", "assumption"] as const).map((o) => (
              <li key={o}><svg width="44" height="8" className={o} aria-hidden="true"><path d="M0 4H44" /></svg>{ORIGIN_NAMES[o]}</li>
            ))}
          </ul>
        </div>
        <div className="left">
          <h2>Still open</h2>
          {left.length ? <ul>{left.map((l) => <li key={l}>{l}</li>)}</ul> : <p>Nothing. This plan is ready to share.</p>}
        </div>
        <div className="history">
          <h2>{latest ? `Revision ${shown} of ${latest}` : "No revisions yet"}</h2>
          {latest > 1 && (
            <input type="range" min={1} max={latest} value={shown} aria-label="Show an older revision" aria-valuetext={`Revision ${shown}: ${revision?.summary}`} onChange={(e) => onRevision(Number(e.target.value))} />
          )}
          <p>{revision ? revision.summary : "Each answer will add one."}</p>
          {latest > 0 && <a href={`/api/projects/${project.id}/export`} download>Download the plan</a>}
        </div>
      </footer>
    </div>
  );
}
