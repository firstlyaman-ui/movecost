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
  contextKey: string;
  heads: Head[];
  currentHeads:Head[];
  onApply: (u: Update) => void;
  preset?: { q: string; n: number }; // set from elsewhere to pre-fill a question
}

const SECTION_NAMES: Record<string, string> = { reloc: "Relocation", living: "Living / month", setup: "Business setup", bizMonthly: "Business / month", reserves: "Reserves" };

export default function ResearchAgent({ city, state, business, household, cash, contextKey, heads, currentHeads, onApply, preset }: Props) {
  const [mode, setMode] = useState<"costs" | "ask">("costs");
  const [question, setQuestion] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [code, setCode] = useState("");
  const resultScope=useRef("");
  const [result, setResult] = useState<Result | null>(null);
  const [sources, setSources] = useState<{ url: string; title: string }[]>([]);
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const runId = useRef(0);
  const scope = contextKey;
  const controller=useRef<AbortController|null>(null);
  const [consent,setConsent]=useState(false);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;

  // Drop in-flight results if this panel is reused for a different city or business.
  const scopeReady = useRef(false);
  useEffect(() => {
    if (!scopeReady.current) { scopeReady.current = true; return; }
    runId.current += 1; controller.current?.abort(); setConsent(false);
    setBusy(false);
    setLog([]);
    setError("");
    setResult(null);
    setSources([]);
    setApplied(new Set());
  }, [scope]);

  useEffect(()=>()=>{controller.current?.abort();runId.current+=1;},[]);
  // Another section asked to research something: switch to "Ask", fill the question and bring the agent into view
  useEffect(() => {
    if (!preset) return;
    setMode("ask");
    setQuestion(preset.q);
    document.getElementById("agent")?.scrollIntoView({ behavior: "auto", block: "start" });
  }, [preset?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run() {
    if(!consent)return;
    controller.current?.abort(); const abort=new AbortController();controller.current=abort;
    const id = ++runId.current;
    const startedFor = scope;
    const stale = () => id !== runId.current || startedFor !== scopeRef.current;
    setBusy(true); setError(""); setLog([]); setResult(null); setSources([]); setApplied(new Set());
    try {
      const res = await fetch("/api/research", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal:abort.signal,
        body: JSON.stringify({ mode, city, state, business, heads, question:mode==="ask"?question:undefined, accessCode: code || undefined }),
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
          if (stale()) {await reader.cancel(); return;}
          const ev = JSON.parse(line);
          if (ev.type === "status") setLog((l) => [...l.slice(-29), ev.text]);
          else if (ev.type === "result") { resultScope.current=startedFor;setResult(ev.data); setSources(ev.sources ?? []); }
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
    if(resultScope.current!==scopeRef.current || scopeRef.current!==scope || !Number.isFinite(u.min)||!Number.isFinite(u.avg)||u.min<0||u.avg<u.min||u.avg>1e12)return;
    onApply(u);
    setApplied((s) => new Set(s).add(i));
  }

  const current = (u: Update) => currentHeads.find((h) => h.section === u.section && h.key === u.key);

  return (
    <div className="card agent" id="agent">
      <div className="sec-head">
        <h3>Research agent <span className="badge">Optional AI research</span></h3>
      </div>
      <p className="sub">When enabled by the owner, the agent sends your chosen city, business, generic model cost heads and optional question to external research providers. Exact cash, income, EMIs and custom cost labels are not sent automatically. Research is optional and may incur provider charges; do not type personal or confidential details. Nothing changes until you apply a reviewed proposal.</p>
      <div className="tabs" role="group" aria-label="Research mode">
        <button aria-pressed={mode === "costs"} className={mode === "costs" ? "on" : ""} disabled={busy} onClick={() => setMode("costs")}>Verify my costs</button>
        <button aria-pressed={mode === "ask"} className={mode === "ask" ? "on" : ""} disabled={busy} onClick={() => setMode("ask")}>Ask a question</button>
      </div>
      {mode === "ask" && (
        <textarea aria-label="Public research question" maxLength={2000} className="q" rows={2} value={question} onChange={(e) => setQuestion(e.target.value)}
          placeholder={`e.g. Which areas of ${city} are best for a ${business ?? "family"} and what is the rent there?`} />
      )}
      {needCode && (
        <input aria-label="Research access code" autoComplete="off" maxLength={200} className="code" type="password" placeholder="Access code" value={code} onChange={(e) => setCode(e.target.value)} />
      )}
      <label className="chk"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>setConsent(e.target.checked)}/> I agree to send these generic details and my question to external research providers.</label>
      <button className="primary" onClick={run} disabled={!consent || busy || (mode === "ask" && !question.trim())}>
        {busy ? "Researching… (1–3 min)" : mode === "costs" ? `Research live costs for ${city}` : "Ask the agent"}
      </button>

      {busy && <button className="mini" onClick={()=>{controller.current?.abort();runId.current++;setBusy(false);setError("Research cancelled.");}}>Cancel research</button>}
      {log.length > 0 && (
        <ol className="agent-log" aria-live="polite">
          {log.map((l, i) => <li key={i} className={i === log.length - 1 && busy ? "active" : ""}>{l}</li>)}
        </ol>
      )}
      {error && <p className="err" role="alert">{error}</p>}

      {result && resultScope.current===scope && (
        <div className="agent-out">
          {result.answer && <div className="answer">{result.answer}</div>}
          <p>{result.summary}</p>

          {result.updates.length > 0 && (
            <>
              <div className="sec-head">
                <h4>Proposed changes ({result.updates.length})</h4>
                <span className="note">Review one change at a time; a changed budget requires a new review.</span>
              </div>
              <div className="scroll-x" tabIndex={0} role="region" aria-label="Proposed research changes"><table className="tbl">
                <thead><tr><th>Head</th><th className="num">Now (avg)</th><th className="num">Proposed</th><th /></tr></thead>
                <tbody>
                  {result.updates.map((u, i) => {
                    const cur = current(u);
                    return (
                      <tr key={i}>
                        <td>
                          <b>{u.label}</b> <span className="tag">{SECTION_NAMES[u.section]}</span>{!cur && <span className="tag">new head</span>}
                          <span className={`conf c-${u.confidence}`}>{u.confidence} model confidence (not verified)</span>
                          <div className="note">{u.reason}{u.sourceUrl && <> · <a href={u.sourceUrl} target="_blank" rel="noopener noreferrer">source</a></>}</div>
                        </td>
                        <td className="num">{cur ? inr(cur.avg) : "—"}</td>
                        <td className="num">{inr(u.min)} – {inr(u.avg)}</td>
                        <td>{applied.has(i) ? <span className="ok">Applied ✓</span> : <button className="mini" disabled={!cur&&u.key!=="new"} onClick={() => apply(i, u)}>Apply</button>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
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
