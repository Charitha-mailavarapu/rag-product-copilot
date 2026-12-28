"use client";
import { useEffect, useRef, useState } from "react";
import type { Message, SearchTrace } from "../shared/types";

const STARTERS = [
  "Our weekly shop reports are a mess. Can AI fix it?",
  "Customers keep asking where their order is",
  "Managers waste hours on stock counts",
  "Everyone asks head office the same policy questions",
];

export type Progress = { text: string; queries: string[]; search: SearchTrace | null; writing: string };

type Props = {
  messages: Message[];
  progress: Progress | null;
  onSend(text: string): void;
  onShowSearch(search: SearchTrace): void;
};

function Found({ search, onShow }: { search: SearchTrace; onShow(): void }) {
  const titles = [...new Set(search.hits.map((h) => h.title))];
  return (
    <button type="button" className="found" onClick={onShow}>
      {search.hits.length
        ? `Read ${search.hits.length} passages from ${titles.length} documents in ${(search.milliseconds / 1000).toFixed(1)} s`
        : "Found nothing in the library"}
    </button>
  );
}

export function Talk({ messages, progress, onSend, onShowSearch }: Props) {
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const last = messages.at(-1);
  const waiting = progress !== null;
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages.length, progress]);

  function send(value: string) {
    if (value.trim().length < 2 || waiting) return;
    onSend(value.trim());
    setText("");
  }

  return (
    <section className="talk" aria-label="Conversation">
      <div className="messages">
        {messages.length === 0 && !waiting && (
          <div className="welcome">
            <h1>Bring a messy problem. Leave with a plan.</h1>
            <p>
              Say it the way you would tell a colleague. Your partner checks what the company already has, asks what is
              missing and draws the plan while you talk.
            </p>
            <ul>
              {STARTERS.map((s) => (
                <li key={s}><button type="button" onClick={() => send(s)}>{s}</button></li>
              ))}
            </ul>
          </div>
        )}
        {messages.map((m) => (
          <article key={m.id} className={m.author}>
            <p>{m.text}</p>
            {m.question && <p className="question">{m.question}</p>}
            {m.search && <Found search={m.search} onShow={() => onShowSearch(m.search!)} />}
          </article>
        ))}
        {progress && (
          <>
            <article className="person"><p>{progress.text}</p></article>
            <article className="partner working" aria-live="polite">
              {progress.writing ? (
                <p>{progress.writing}</p>
              ) : (
                <>
                  <p>{progress.search ? `Reading ${progress.search.hits.length} passages` : progress.queries.length ? "Searching the library for" : "Thinking about what to look up"}</p>
                  <ul>
                    {(progress.search ? [...new Set(progress.search.hits.map((h) => h.title))] : progress.queries).map((q) => <li key={q}>{q}</li>)}
                  </ul>
                </>
              )}
            </article>
          </>
        )}
        {!waiting && last?.author === "partner" && last.options.length > 0 && (
          <div className="options" role="group" aria-label="Suggested answers">
            {last.options.map((o) => <button key={o} type="button" onClick={() => send(o)}>{o}</button>)}
            <button type="button" className="own" onClick={() => box.current?.focus()}>Something else</button>
          </div>
        )}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <label htmlFor="say" className="hidden">Your message</label>
        <textarea
          id="say" ref={box} rows={2} maxLength={2000} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={messages.length ? "Answer, correct or ask" : "Describe the problem"}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(text);
            }
          }}
        />
        <button className="main" disabled={waiting || text.trim().length < 2}>{waiting ? "Working…" : "Send"}</button>
      </form>
    </section>
  );
}
