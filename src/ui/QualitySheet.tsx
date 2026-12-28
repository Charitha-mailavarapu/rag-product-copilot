"use client";
import type { QualityReport } from "../shared/types";
import { METHOD_NAMES } from "../shared/words";

const MEASURES = [
  { key: "top3", name: "Right document in the top 3", help: "How often a person would see it straight away." },
  { key: "mrr", name: "First right answer (MRR)", help: "1.0 means that it was always in first place." },
  { key: "ndcg", name: "Order of the top 5 (nDCG)", help: "Right documents count more near the top." },
] as const;

export function QualitySheet({ report, working, onRun }: { report: QualityReport | null; working: boolean; onRun(): void }) {
  const best = report?.scores.at(-1)?.method;
  return (
    <div className="paper quality">
      <header>
        <h1>Search quality</h1>
        <p>
          A list of questions where the right document is already known. This sheet compares four ways to search. It uses
          no language model, so running it is free.
        </p>
        <button type="button" className="main" disabled={working} onClick={onRun}>{working ? "Measuring…" : report ? "Measure again" : "Measure now"}</button>
      </header>
      {!report && <p className="hint">No measurement yet. It takes a few seconds to a minute.</p>}
      {report && (
        <>
          <div className="scores">
            {MEASURES.map(({ key, name, help }) => (
              <section key={key}>
                <h2>{name}</h2>
                <p>{help}</p>
                {report.scores.map((s) => (
                  <div key={s.method} className={s.method === best ? "score best" : "score"}>
                    <span>{METHOD_NAMES[s.method]}</span>
                    <i><b style={{ width: `${100 * s[key]}%` }} /></i>
                    <strong>{key === "top3" ? `${Math.round(100 * s[key])}%` : s[key].toFixed(2)}</strong>
                  </div>
                ))}
              </section>
            ))}
          </div>
          <p className="facts">
            {report.leaks === 0 ? "No restricted passage was shown to the wrong role." : `Problem: ${report.leaks} restricted passages were shown to the wrong role.`}{" "}
            Embeddings: {report.embedder}. Reranker: {report.reranker ?? "none"}. {report.questions.length} questions in {(report.milliseconds / 1000).toFixed(1)} s.
          </p>
          <h2>Place of the right document for each question</h2>
          <div className="places" data-scroll>
            <table>
              <thead><tr><th scope="col">Question</th>{report.scores.map((s) => <th key={s.method} scope="col">{METHOD_NAMES[s.method]}</th>)}</tr></thead>
              <tbody>
                {report.questions.map((q) => (
                  <tr key={q.ask}>
                    <th scope="row">{q.ask}</th>
                    {report.scores.map(({ method }) => {
                      const place = q.ranks[method];
                      return <td key={method}><span className={place === null ? "none" : place <= 3 ? "good" : "low"}>{place ?? "Not found"}</span></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
