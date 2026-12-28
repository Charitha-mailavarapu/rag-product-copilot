"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Item } from "../shared/types";
import { ORIGIN_NAMES } from "../shared/words";
import { getPassage, type Passage } from "./api";

/** The passage with the quoted words marked. Spaces in the file may differ from those in the quote. */
function Marked({ text, quote }: { text: string; quote: string }): ReactNode {
  const pattern = quote.trim().split(/\s+/).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/['’‘"“”]/g, ".")).join("\\s+");
  const found = quote ? text.match(new RegExp(pattern, "i")) : null;
  if (!found) return text;
  const start = found.index!;
  return <>{text.slice(0, start)}<mark>{found[0]}</mark>{text.slice(start + found[0].length)}</>;
}

type Props = {
  item: Item | null;
  passageId: number | null;
  readOnly: boolean;
  onClose(): void;
  onChange(body: object): Promise<void>;
};

export function Inspector({ item, passageId, readOnly, onClose, onChange }: Props) {
  const [passage, setPassage] = useState<Passage | null>(null);
  const [error, setError] = useState("");
  const [text, setText] = useState<string | null>(null);
  const panel = useRef<HTMLElement>(null);
  const wanted = item ? item.passageId : passageId;
  useEffect(() => {
    let active = true;
    setPassage(null);
    setError("");
    if (wanted) getPassage(wanted).then((p) => active && setPassage(p), (e) => active && setError(e.message));
    return () => { active = false; };
  }, [wanted]);
  useEffect(() => setText(null), [item?.number, item?.text]);
  useEffect(() => { panel.current?.focus(); }, [item?.number, passageId]);

  return (
    <aside className="inspector" ref={panel} tabIndex={-1} aria-label={item ? `Line ${item.number}` : "Passage"} onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <button type="button" className="close" onClick={onClose}>Close</button>
      {item && (
        <>
          <h2>Line {item.number}</h2>
          <p className={`origin ${item.origin}`}>{ORIGIN_NAMES[item.origin]}</p>
          {text === null ? <p className="big">{item.text}</p> : (
            <form onSubmit={(e) => { e.preventDefault(); onChange({ action: "edit", number: item.number, text }); }}>
              <label htmlFor="edit">New text</label>
              <textarea id="edit" autoFocus rows={4} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="row">
                <button className="main" disabled={text.trim().length < 2}>Save</button>
                <button type="button" onClick={() => setText(null)}>Keep the old text</button>
              </div>
            </form>
          )}
          {item.origin === "assumption" && <p>No document and nothing you said proves this. Is it true?</p>}
          {item.origin === "person" && item.quote !== item.text && item.quote !== "Confirmed" && <p>Your words: “{item.quote}”</p>}
          {readOnly && <p className="soft">This is an older revision. Go to the newest one to change it.</p>}
          {!readOnly && text === null && (
            <div className="row">
              {item.origin === "assumption" && <button type="button" className="main" onClick={() => onChange({ action: "confirm", number: item.number })}>Yes, it is true</button>}
              <button type="button" onClick={() => setText(item.text)}>Change</button>
              <button type="button" onClick={() => onChange({ action: "remove", number: item.number })}>Remove</button>
            </div>
          )}
        </>
      )}
      {error && <p className="soft">{error}</p>}
      {passage && (
        <blockquote>
          <h3>{passage.heading}</h3>
          <p><Marked text={passage.text} quote={item?.quote ?? ""} /></p>
          <footer>
            {passage.collection === "company" ? "Fictional document of Kestrel Home" : passage.collection === "guides" ? "18F guide, public domain" : "Your file"}, {passage.updated}
            {passage.source && <>. <a href={passage.source} target="_blank" rel="noreferrer">Open the original</a></>}
          </footer>
        </blockquote>
      )}
    </aside>
  );
}
