"use client";

import { useEffect, useRef, useState } from "react";
import { inr } from "@/lib/format";

export interface Head { section: string; key: string; label: string; min: number; avg: number }
export interface Update { section: "reloc" | "living" | "setup" | "bizMonthly" | "reserves"; key: string; label: string; min: number; avg: number; reason: string; sourceUrl: string; confidence: "high" | "medium" | "low" }
interface Result {
  summary: string;
  updates: Update[];
  insights: string[];
  localities: { name: string; why: string }[];
  answer: string;
}

interface Props {
  city: string;
  state?: string;
  business: string | null;
  household: string;
  cash: number;
  heads: Head[];
  onApply: (u: Update) => void;
  preset?: { q: string; n: number }; // set from elsewhere to pre-fill a question
}

const SECTION_NAMES: Record<string, string> = { reloc: "Relocation", living: "Living / month", setup: "Business setup", bizMonthly: "Business / month", reserves: "Reserves" };

export default function ResearchAgent({ city, state, business, household, cash, heads, onApply, preset }: Props) {
  const [mode, setMode] = useState<"costs" | "ask">("costs");
  const [question, setQuestion] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [sources, setSources] = useState<{ url: string; title: string }[]>([]);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const runId = useRef(0);
  const scope = `${city}|${business ?? ""}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  // Drop in-flight results if this panel is reused for a different city or business.
  const scopeReady = useRef(false);
  useEffect(() => {
    if (!scopeReady.current) { scopeReady.current = true; return; }
    runId.current += 1;
    setBusy(false);
    setLog([]);
    setError("");
    setResult(null);
    setSources([]);
    setApplied(new Set());
  }, [scope]);

  // Another section asked to research something: switch to "Ask", fill the question and bring the agent into view
  useEffect(() => {
    if (!preset) return;
    setMode("ask");
    setQuestion(preset.q);
    document.getElementById("agent")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [preset?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    const id = ++runId.current;
    const startedFor = scope;
    const stale = () => id !== runId.current || startedFor !== scopeRef.current;
    setBusy(true); setError(""); setLog([]); setResult(null); setSources([]); setApplied(new Set());
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, city, state, business, household, cash, heads, question, accessCode: code || undefined }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        if (stale()) return;
        if (res.status === 401) setNeedCode(true);
        throw new Error(j.error ?? `Research failed (${res.status})`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        for (const line of parts) {
          if (!line.trim()) continue;
          if (stale()) return;
          const ev = JSON.parse(line);
          if (ev.type === "status") setLog((l) => [...l, ev.text]);
          else if (ev.type === "result") { setResult(ev.data); setSources(ev.sources ?? []); }
          else if (ev.type === "error") setError(ev.text);
        }
      }
    } catch (e) {
      if (!stale()) setError(e instanceof Error ? e.message : "Research failed");
    } finally {
      if (!stale()) setBusy(false);
    }
  }

  function apply(i: number, u: Update) {
    onApply(u);
    setApplied((s) => new Set(s).add(i));
  }

  const current = (u: Update) => heads.find((h) => h.section === u.section && h.key === u.key);

  return (
    <div className="card agent" id="agent">
      <div className="sec-head">
        <h3>Research agent <span className="badge">AI · live web search</span></h3>
      </div>
      <p className="sub">The agent searches current listings, fee schedules and news for {city}, then proposes changes to your cost heads with sources. Nothing changes until you apply it.</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === "costs"} className={mode === "costs" ? "on" : ""} onClick={() => setMode("costs")}>Verify my costs</button>
        <button role="tab" aria-selected={mode === "ask"} className={mode === "ask" ? "on" : ""} onClick={() => setMode("ask")}>Ask a question</button>
      </div>
      {mode === "ask" && (
        <textarea className="q" rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder={`e.g. Which areas of ${city} are best for a ${business ?? "family"} and what is the rent there?`} />
      )}
      {needCode && (
        <input className="code" type="password" placeholder="Access code" value={code} onChange={(e) => setCode(e.target.value)} />
      )}
      <button className="primary" onClick={run} disabled={busy || (mode === "ask" && !question.trim())}>
        {busy ? "Researching… (1–3 min)" : mode === "costs" ? `Research live costs for ${city}` : "Ask the agent"}
      </button>

      {log.length > 0 && (
        <ol className="agent-log" aria-live="polite">
          {log.map((l, i) => <li key={i} className={i === log.length - 1 && busy ? "active" : ""}>{l}</li>)}
        </ol>
      )}
      {error && <p className="err" role="alert">{error}</p>}

      {result && (
        <div className="agent-out">
          {result.answer && <div className="answer">{result.answer}</div>}
          <p>{result.summary}</p>

          {result.updates.length > 0 && (
            <>
              <div className="sec-head">
                <h4>Proposed changes ({result.updates.length})</h4>
                <button className="mini" onClick={() => result.updates.forEach((u, i) => !applied.has(i) && apply(i, u))}>Apply all</button>
              </div>
              <table className="tbl">
                <thead><tr><th>Head</th><th className="num">Now (avg)</th><th className="num">Proposed</th><th /></tr></thead>
                <tbody>
                  {result.updates.map((u, i) => {
                    const cur = current(u);
                    return (
                      <tr key={i}>
                        <td>
                          <b>{u.label}</b> <span className="tag">{SECTION_NAMES[u.section]}</span>{!cur && <span className="tag">new head</span>}
                          <span className={`conf c-${u.confidence}`}>{u.confidence} confidence</span>
                          <div className="note">{u.reason}{u.sourceUrl && <> · <a href={u.sourceUrl} target="_blank" rel="noopener noreferrer">source</a></>}</div>
                        </td>
                        <td className="num">{cur ? inr(cur.avg) : "—"}</td>
                        <td className="num">{inr(u.min)} – {inr(u.avg)}</td>
                        <td>{applied.has(i) ? <span className="ok">Applied ✓</span> : <button className="mini" onClick={() => apply(i, u)}>Apply</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          )}

          {result.localities.length > 0 && (
            <>
              <h4>Suggested localities</h4>
              <ul className="check">{result.localities.map((l) => <li key={l.name}><b>{l.name}</b> — {l.why}</li>)}</ul>
            </>
          )}
          {result.insights.length > 0 && (
            <>
              <h4>Market insights</h4>
              <ul className="check">{result.insights.map((t) => <li key={t}>{t}</li>)}</ul>
            </>
          )}
          {sources.length > 0 && (
            <>
              <h4>Sources consulted</h4>
              <ul className="sources">{sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.title || s.url}</a></li>)}</ul>
            </>
          )}
          <p className="note">AI research can be wrong or out of date. Check the sources before relying on a figure.</p>
        </div>
      )}
    </div>
  );
}
