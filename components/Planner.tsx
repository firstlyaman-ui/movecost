"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { BUSINESSES, CITIES, City, TIER_TEMPLATE } from "@/lib/data";
import {
  compareCities, compute, FUNDING, HomeSize, Inputs, Lifestyle, Overrides, projection, riskFlags, SectionKey, SectionOverride, suggestBusinesses, toCSV,
} from "@/lib/calc";
import EditableSection from "./EditableSection";
import CashflowChart from "./CashflowChart";
import ResearchAgent, { Update } from "./ResearchAgent";
import TopEarners from "./TopEarners";
import { inr, lakhs } from "@/lib/format";

import { finiteNumber, oneOf, sanitizeOverrides, sanitizeOverrideStore, sanitizeScenarios, MAX_AMOUNT, validAmount, type Scenario } from "@/lib/state";
const emptyOv = (): SectionOverride => ({ edits: {}, removed: [], added: [] });


function newId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "id-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
}

function findCity(name: string): City | null {
  const n = name.trim().toLowerCase();
  if (!n) return null;
  return CITIES.find((c) => c.name.toLowerCase() === n || c.id === n || c.name.toLowerCase().startsWith(n + " ")) ?? null;
}

export default function Planner() {
  const [cityName, setCityName] = useState("Bengaluru");
  const [tier, setTier] = useState<1 | 2 | 3>(2);
  const [bizId, setBizId] = useState("cafe");
  const [cash, setCash] = useState(2500000);
  const [fromName, setFromName] = useState("");
  const [adults, setAdults] = useState(2);
  const [kids, setKids] = useState(0);
  const [home, setHome] = useState<HomeSize>(1);
  const [lifestyle, setLifestyle] = useState<Lifestyle>("moderate");
  const [emi, setEmi] = useState(0);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tip, setTip] = useState<{ x: number; text: string } | null>(null);
  const [income, setIncome] = useState(0);
  const [allOv, setAllOv] = useState<Record<string, Overrides>>({});
  const [ramp, setRamp] = useState(0); // 0 = use business default
  const [agentPreset, setAgentPreset] = useState<{ q: string; n: number } | undefined>();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [storageIssue,setStorageIssue]=useState(false);
  const [shareIssue,setShareIssue]=useState("");
  const [stressMode,setStressMode]=useState(false);
  const [restoreNotice,setRestoreNotice]=useState("");

  // Load state: shared URL first, else the last session saved in this browser
  useEffect(() => {
    const p = new URLSearchParams((window.location.hash.startsWith("#plan=") ? window.location.hash.slice(6) : window.location.search).slice(0, 60000));
    let ovStore: Record<string, Overrides> = {};
    try { ovStore = sanitizeOverrideStore(JSON.parse(localStorage.getItem("movecost.overrides") ?? "{}")); } catch {}
    try { setScenarios(sanitizeScenarios(JSON.parse(localStorage.getItem("movecost.scenarios") ?? "[]"))); } catch { setScenarios([]); }
    let saved = ""; try { saved = localStorage.getItem("movecost.last") ?? ""; } catch {}
    const src = p.get("city") ? p : new URLSearchParams(saved.slice(0,60000));
    if (src.get("city")) {
      setCityName(src.get("city")!.slice(0, 120));
      if (src.get("tier")) setTier(oneOf(src.get("tier"), [1, 2, 3] as const, 2));
      if (src.get("biz")) setBizId(oneOf(src.get("biz"), ["none",...BUSINESSES.map(b=>b.id)], "none"));
      setRamp(Math.round(finiteNumber(src.get("ramp"),0,0,36))); setStressMode(src.get("stress")==="1"); if(src.get("basic")==="1")setRestoreNotice("Basic scenario imported without personal budget. Enter your own amounts.");
      if (src.get("cash")) setCash(finiteNumber(src.get("cash"), 2500000, 0, 1e12));
      if (src.get("from")) setFromName(src.get("from")!.slice(0, 120));
      if (src.get("a")) setAdults(Math.round(finiteNumber(src.get("a"), 2, 1, 8)));
      if (src.get("k")) setKids(Math.round(finiteNumber(src.get("k"), 0, 0, 6)));
      if (src.get("h")) setHome(oneOf(src.get("h"), [0, 1, 2] as const, 1));
      if (src.get("l")) setLifestyle(oneOf(src.get("l"), ["frugal", "moderate", "comfortable"] as const, "moderate"));
      if (src.get("emi")) setEmi(finiteNumber(src.get("emi"), 0, 0, 1e10));
      if (src.get("inc")) setIncome(finiteNumber(src.get("inc"), 0, 0, 1e10));
      if (p.get("city") || src.get("ov")) {
        const cn=src.get("city")!.slice(0,120); const bk=oneOf(src.get("biz"),["none",...BUSINESSES.map(b=>b.id)],"none"); const restoreCtx=`${findCity(cn)?.id ?? "custom:"+cn.trim().toLowerCase()}|${bk}`;
        try { ovStore={...ovStore,[restoreCtx]:sanitizeOverrides(JSON.parse(src.get("ov")??"{}"))}; } catch {}
      }
      if (p.get("city")) { setShown(true); window.history.replaceState(null,"",window.location.pathname); }
    }
    setAllOv(ovStore);
    setLoaded(true);
  }, []);

  useEffect(() => { if (loaded) try { localStorage.setItem("movecost.overrides", JSON.stringify(allOv)); } catch { setStorageIssue(true); } }, [allOv, loaded]);
  useEffect(() => { if (loaded) try { localStorage.setItem("movecost.scenarios", JSON.stringify(scenarios,(_,v)=>v===Infinity?"infinite":v)); } catch { setStorageIssue(true); } }, [scenarios, loaded]);

  const known = findCity(cityName);
  const city: City | null = known ?? (cityName.trim()
    ? { id: "custom", name: cityName.trim(), state: "Custom", lat: 22, lng: 79, ...TIER_TEMPLATE[tier] }
    : null);
  const fromCity = findCity(fromName);
  const business = BUSINESSES.find((b) => b.id === bizId) ?? null;

  // Edits are remembered per city + business, so switching back restores them
  const ctx = `${known ? known.id : "custom:" + cityName.trim().toLowerCase()}|${bizId}`;
  const overrides = allOv[ctx] ?? {};
  const inputs: Inputs | null = city && cash >= 0
    ? { city, business, cash, fromCity, adults: Math.max(1, adults), kids: Math.max(0, kids), home, lifestyle, emi: Math.max(0, emi), income: Math.max(0, income), overrides }
    : null;
  const key = JSON.stringify(inputs);
  const res = useMemo(() => (inputs ? compute(inputs) : null), [key]); // eslint-disable-line
  // Heavy comparisons (19 businesses x 33 cities) run on a deferred copy so typing stays smooth
  const deferredKey = useDeferredValue(key);
  const suggestions = useMemo(() => (inputs ? suggestBusinesses(inputs).slice(0, 6) : []), [deferredKey]); // eslint-disable-line
  const cities = useMemo(() => (inputs ? compareCities(inputs) : []), [deferredKey]); // eslint-disable-line
  const proj = useMemo(() => (inputs && res ? projection(inputs, res, 24, ramp || undefined) : null), [key, ramp]); // eslint-disable-line
  const stress = useMemo(()=>inputs&&res?projection(inputs,res,24,ramp||undefined,{costIncrease:0.15,salesFactor:0.75,delayMonths:3}):null,[key,ramp]);
  const emergency = res?.reserves.lines.find((l) => l.key === "emergency") ?? { min: 0, avg: 0 };

  function updOv(section: SectionKey, fn: (o: SectionOverride) => SectionOverride | null) {
    setAllOv((all) => {
      const cur = { ...(all[ctx] ?? {}) };
      const prev = cur[section] ?? emptyOv();
      const next = fn({ edits: { ...prev.edits }, removed: [...prev.removed], added: [...prev.added] });
      if (next) cur[section] = next; else delete cur[section];
      return { ...all, [ctx]: cur };
    });
  }
  const editHead = (section: SectionKey) => (k: string, min: number, avg: number) => updOv(section, (o) => { if (validAmount(min)&&validAmount(avg)&&min<=avg) o.edits[k] = { min: Math.round(min), avg: Math.round(avg) }; return o; });
  const removeHead = (section: SectionKey) => (k: string, custom: boolean) => updOv(section, (o) => {
    if (custom) o.added = o.added.filter((a) => a.key !== k); else o.removed.push(k);
    delete o.edits[k];
    return o;
  });
  const addHead = (section: SectionKey) => (label: string, min: number, avg: number) => updOv(section, (o) => {
    if (validAmount(min)&&validAmount(avg)&&o.added.length<100&&label.trim()) o.added.push({ key: "c" + newId(), label: label.slice(0,200), min: Math.round(min), avg: Math.round(Math.max(min, avg)) });
    return o;
  });
  const resetSection = (section: SectionKey) => () => updOv(section, () => null);
  function applyResearch(u: Update) {
    const sec = res?.[u.section];
    const exists = sec && "lines" in sec && sec.lines.some((l) => l.key === u.key);
    if (!sec) return;
    if (exists) editHead(u.section)(u.key, Math.min(u.min, u.avg), Math.max(u.min, u.avg));
    else if (u.key==="new") addHead(u.section)(u.label, Math.min(u.min, u.avg), Math.max(u.min, u.avg));
  }
  const sectionProps = (k: SectionKey) => ({
    hasEdits: !!overrides[k], onEdit: editHead(k), onRemove: removeHead(k), onAdd: addHead(k), onReset: resetSection(k),
  });

  function params() {
    const p = new URLSearchParams({ city: cityName, biz: bizId, cash: String(cash), a: String(adults), k: String(kids), h: String(home), l: lifestyle, emi: String(emi) });
    if(stressMode)p.set("stress","1");
    if (ramp) p.set("ramp",String(ramp));
    if (income) p.set("inc", String(income));
    if (!known) p.set("tier", String(tier));
    if (fromName) p.set("from", fromName);
    if (Object.keys(overrides).length) { p.set("ctx", ctx); p.set("ov", JSON.stringify(overrides)); }
    return p;
  }
  useEffect(() => { if (loaded) try { localStorage.setItem("movecost.last", params().toString()); } catch { setStorageIssue(true); } }); // eslint-disable-line

  function saveScenario() {
    if (!res || !city) return;
    const name = `${city.name} · ${business ? business.name : "Job move"} · ${lakhs(cash)}`;
    setScenarios((s) => [...s.filter((x) => x.params !== params().toString()), {
      id: newId(), name, params: params().toString(), totalAvg: res.totalAvg, totalMin: res.totalMin, oneTimeAvg: res.oneTimeAvg,
      burnAvg: res.burnAvg, emergency: emergency.avg, verdict: res.verdict.title, runway: res.runwayMonths,
    }].slice(-6));
  }
  function loadScenario(sc: Scenario) {
    window.location.hash = "#plan=" + sc.params; window.location.reload();
  }
  function downloadCSV() {
    if (!res || !city) return;
    const blob = new Blob([toCSV(res)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `movecost-${city.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function go() {
    if (!inputs) return;
    setShown(true);
    setTimeout(()=>document.getElementById("results")?.focus(),50);
  }

  async function share(basic=false) {
    if (!basic && !window.confirm("This link contains exact budget amounts, household details and custom cost labels. Anyone with the link can see them. Copy only if you intend to share these details.")) return;
    const p=basic?new URLSearchParams({city:known?.name??"",biz:bizId,cash:"0",basic:"1"}):params();
    if(basic&&!known){setShareIssue("Choose a listed city for a basic share link.");return;}
    if(p.toString().length>60000){setShareIssue("Plan too large for a link; export CSV instead.");return;}
    const link=window.location.origin+window.location.pathname+"#plan="+p.toString();
    try { await navigator.clipboard.writeText(link); setCopied(true); setShareIssue(""); setTimeout(() => setCopied(false), 2000); } catch {setShareIssue("Could not copy. Your budget was not placed in the address bar.");}
  }

  // Allocation bar (average case)
  const alloc = res ? [
    { key: "Relocation", v: res.reloc.avg, c: "var(--s1)" },
    { key: "Business setup", v: res.setup?.avg ?? 0, c: "var(--s2)" },
    { key: "Other reserves", v: res.reserves.avg - emergency.avg, c: "var(--s3)" },
    { key: "Emergency fund", v: emergency.avg, c: "var(--s4)" },
  ].filter((a) => a.v > 0) : [];
  const barTotal = res ? Math.max(1,res.totalAvg, cash) : 1;

  const cheapest = [...cities].sort((a, b) => a.totalAvg - b.totalAvg);
  const bestFit = inputs?.business ? [...cities].filter((c) => c.fits).sort((a, b) => b.demand - a.demand || a.totalAvg - b.totalAvg).slice(0, 5) : cheapest.slice(0, 5);
  const thisCityRank = city ? cheapest.findIndex((c) => c.city.id === city.id) + 1 : 0;

  return (
    <>
      <form className="card form" aria-label="Your move" onSubmit={e=>{e.preventDefault();go();}}>
        <h2>1. Your move</h2><p className="sub">Edit the illustrative starting values. All amounts are Indian rupees (INR).</p>
        <div className="grid3">
          <label>
            <span>Destination city</span>
            <input list="cities" value={cityName} onChange={(e) => setCityName(e.target.value.slice(0,120))} placeholder="e.g. Pune" />
            <datalist id="cities">{CITIES.map((c) => <option key={c.id} value={c.name}>{c.state}</option>)}</datalist>
            {city && !known && (
              <select aria-label="Estimated city tier" value={tier} onChange={(e) => setTier(Number(e.target.value) as 1 | 2 | 3)} className="mt">
                <option value={1}>Not in our data — treat as large metro (tier 1)</option>
                <option value={2}>Not in our data — treat as mid-size city (tier 2)</option>
                <option value={3}>Not in our data — treat as small town (tier 3)</option>
              </select>
            )}
          </label>
          <label>
            <span>Type of business</span>
            <select value={bizId} onChange={(e) => setBizId(e.target.value)}>
              <option value="none">No business — moving for a job</option>
              {BUSINESSES.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
          </label>
          <label>
            <span>Total liquid cash (₹)</span>
            <input type="number" min={0} step={1} max={MAX_AMOUNT} value={cash || ""} onChange={(e) => setCash(finiteNumber(e.target.value,0,0,MAX_AMOUNT))} />
            <small className="hint">{cash > 0 ? lakhs(cash) : "Savings you can actually use"}</small>
          </label>
        </div>

        <details>
          <summary>Refine your estimate (optional)</summary>
          <div className="grid3">
            <label><span>Moving from</span>
              <input list="cities" value={fromName} onChange={(e) => setFromName(e.target.value.slice(0,120))} placeholder="Current city (for movers cost)" />
            </label>
            <label><span>Adults</span><input type="number" min={1} max={8} value={adults} onChange={(e) => setAdults(Math.round(finiteNumber(e.target.value,1,1,8)))} /></label>
            <label><span>Children</span><input type="number" min={0} max={6} value={kids} onChange={(e) => setKids(Math.round(finiteNumber(e.target.value,0,0,6)))} /></label>
            <label><span>Home size</span>
              <select value={home} onChange={(e) => setHome(Number(e.target.value) as HomeSize)}>
                <option value={0}>1 BHK</option><option value={1}>2 BHK</option><option value={2}>3 BHK</option>
              </select>
            </label>
            <label><span>Lifestyle</span>
              <select value={lifestyle} onChange={(e) => setLifestyle(e.target.value as Lifestyle)}>
                <option value="frugal">Frugal</option><option value="moderate">Moderate</option><option value="comfortable">Comfortable</option>
              </select>
            </label>
            <label><span>Existing EMIs per month (₹)</span><input type="number" min={0} step={1} value={emi || ""} onChange={(e) => setEmi(finiteNumber(e.target.value,0,0,1e+10))} placeholder="0" /></label>
            <label><span>Other monthly income after tax (₹)</span><input type="number" min={0} step={1} value={income || ""} onChange={(e) => setIncome(finiteNumber(e.target.value,0,0,1e+10))} placeholder="Salary, rent received…" /></label>
          </div>
        </details>

        {restoreNotice&&<p role="status" className="note">{restoreNotice}</p>}
        <p className="note">The calculator runs locally. Inputs and saved plans stay in this browser unless you explicitly share a link or use optional research.</p>
        <button type="button" className="mini" onClick={()=>{if(!window.confirm("Clear locally saved MoveCost plans and edits?"))return; try {for(const k of ["movecost.last","movecost.overrides","movecost.scenarios"])localStorage.removeItem(k);}catch{setStorageIssue(true);return;} window.location.replace(window.location.pathname);}}>Clear saved plans</button>
        {storageIssue && <p role="status" className="note">Browser storage is unavailable. Save or export manually before closing.</p>}
        <button type="submit" className="primary" disabled={!inputs}>Calculate my moving cost</button>
      </form>

      {shown && res && inputs && city && (
        <div id="results" className="results" tabIndex={-1} aria-label="Budget results">
          <div className={`verdict v-${res.verdict.level}`}>
            <div>
              <div className="eyebrow">{city.name}{known ? `, ${city.state}` : " (estimated)"} · {business ? business.name : "Job relocation"}</div>
              <h2>{res.verdict.title}</h2>
              <p>{res.verdict.text}</p>
            </div>
            <div className="score" aria-label={`Readiness score ${res.score} out of 100`}>
              <b>{res.score}</b><span>Budget coverage<br />score / 100</span>
            </div>
          </div>

          <div className="tiles">
            <div className="tile"><span>Total capital needed</span><b>{lakhs(res.totalAvg)}</b><small>Minimum {lakhs(res.totalMin)}</small></div>
            <div className="tile"><span>One-time costs</span><b>{lakhs(res.oneTimeAvg)}</b><small>Minimum {lakhs(res.oneTimeMin)}</small></div>
            <div className="tile"><span>Monthly burn</span><b>{lakhs(res.burnAvg)}</b><small>Living{business ? " + business" : ""} · min {lakhs(res.burnMin)}</small></div>
            <div className="tile"><span>Emergency fund</span><b>{lakhs(emergency.avg)}</b><small>Set aside · min {lakhs(emergency.min)}</small></div>
            <div className="tile"><span>{res.gap >= 0 ? "Surplus after plan" : "Shortfall vs average plan"}</span><b className={res.gap >= 0 ? "pos" : "neg"}>{lakhs(res.gap)}</b><small>{res.gap < 0 && cash >= res.totalMin ? "Covered on the lean plan" : "Against average case"}</small></div>
            <div className="tile"><span>Cash runway</span><b>{!Number.isFinite(res.runwayMonths) ? "∞" : res.runwayMonths.toFixed(1) + " mo"}</b><small>Lean plan, after one-time costs</small></div>
          </div>

          <div className="card">
            <h3>How your cash gets used (average case)</h3>
            <div className="bar-wrap" onMouseLeave={() => setTip(null)}>
              <div className="bar" role="img" aria-label="Capital allocation">
                {alloc.map((a) => (
                  <div key={a.key} className="seg" style={{ width: `${(a.v / barTotal) * 100}%`, background: a.c }}
                    onMouseMove={(e) => { const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, text: `${a.key}: ${inr(a.v)} (${Math.round((a.v / res.totalAvg) * 100)}% of plan)` }); }} />
                ))}
                {cash > res.totalAvg && <div className="seg rest" style={{ width: `${((cash - res.totalAvg) / barTotal) * 100}%` }}
                  onMouseMove={(e) => { const r = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect(); setTip({ x: e.clientX - r.left, text: `Unallocated cash: ${inr(cash - res.totalAvg)}` }); }} />}
              </div>
              {cash < res.totalAvg && <div className="cashmark" style={{ left: `${(cash / barTotal) * 100}%` }}><span>Your cash {lakhs(cash)}</span></div>}
              {tip && <div className="tooltip" style={{ left: tip.x }}>{tip.text}</div>}
            </div>
            <ul className="legend">
              {alloc.map((a) => <li key={a.key}><i style={{ background: a.c }} />{a.key} <b>{lakhs(a.v)}</b></li>)}
              {cash > res.totalAvg && <li><i className="rest" />Unallocated <b>{lakhs(cash - res.totalAvg)}</b></li>}
            </ul>
          </div>

          <nav className="jump-nav" aria-label="Results sections"><a href="#breakdown">Cost breakdown</a><a href="#cashflow">Cash flow</a><a href="#agent">Research</a><a href="#export">Export</a></nav>
          <p className="hint edit-hint">Tip: use <b>Edit</b> on any table to change amounts, remove a head or add your own. Your changes are saved in this browser when storage is available. Sharing exact finances requires consent.</p>
          <div className="cols" id="breakdown">
            <EditableSection s={res.reloc} {...sectionProps("reloc")} />
            <EditableSection s={res.living} {...sectionProps("living")} />
            {res.setup && <EditableSection s={res.setup} {...sectionProps("setup")} />}
            {res.bizMonthly && business && res.breakevenRevenue && (
              <EditableSection s={res.bizMonthly} {...sectionProps("bizMonthly")} extra={
                <p className="callout">To break even you need roughly <b>{lakhs(res.breakevenRevenue[0])}–{lakhs(res.breakevenRevenue[1])} in monthly sales</b> (at ~{Math.round(business.margin * 100)}% assumed contribution margin). Assumed operating break-even period: {business.breakeven[0]}–{business.breakeven[1]} months.</p>
              } />
            )}
            <EditableSection s={res.reserves} {...sectionProps("reserves")} extra={<p className="callout">Park reserves in a liquid fund or sweep-in FD, separate from your business account. Touch them only for genuine emergencies.</p>} />
          </div>

          {proj && (
            <div className="card" id="cashflow">
              <div className="sec-head">
                <h3>24-month cash-flow projection</h3>
                {business && (
                  <label className="ramp">Months to break even: <b>{ramp || `${business.breakeven[0]}/${business.breakeven[1]}`}</b>
                    <input type="range" min={0} max={36} value={ramp} onChange={(e) => setRamp(Number(e.target.value))} aria-label="Months to break even (0 = typical)" />
                  </label>
                )}
              </div>
              <p className="sub">
                {(() => {
                  const when = (m: number | null) => (m === 0 ? "from day one" : `in month ${m}`);
                  if (proj.avgOut === null && proj.leanOut === null) return "No negative month-end balance in 24 months on both plans.";
                  if (proj.avgOut === null) return `Lean plan cash becomes negative ${when(proj.leanOut)}; average plan has no negative balance within 24 months.`;
                  if (proj.leanOut === null) return `On the average plan cash runs out ${when(proj.avgOut)}; the lean plan stays positive for 24 months.`;
                  return `Cash runs out ${when(proj.leanOut)} on the lean plan${proj.avgOut !== null ? ` and ${when(proj.avgOut)} on the average plan` : ""}.`;
                })()}
                {" "}First month rent paid upfront is credited against month 1 up to the modeled rent. Deposits remain locked in this illustration. Assumes {business ? "sales ramp from 25% to break-even, then grow 3%/month" : "no new income"}{income ? ` plus ${lakhs(income)}/month other income` : ""}.
              </p>
              <label className="chk"><input type="checkbox" checked={stressMode} onChange={e=>setStressMode(e.target.checked)}/> Test downside assumptions: costs +15%{business ? ", sales −25%, opening delayed 3 months":""}</label>
              {stressMode && stress && <p className="callout">Downside average balance at month 24: <b>{inr(stress.avg[24])}</b>. First negative month: {stress.avgOut===null?"none within model":stress.avgOut}. This is a deterministic scenario, not an AI forecast.</p>}
              <CashflowChart p={stressMode&&stress?stress:proj} />
              <p className="note">Excludes inflation, income tax, GST treatment, delayed collections, financing changes and replacement capital unless added to costs. Business operating break-even does not cover household costs.</p>
            </div>
          )}

          <ResearchAgent
            key={`${city.name}|${business?.id ?? "none"}`}
            city={city.name}
            state={known ? city.state : undefined}
            business={business?.name ?? null}
            household={`${adults} adult(s), ${kids} child(ren), ${["1", "2", "3"][home]} BHK, ${lifestyle} lifestyle`}
            cash={cash}
            contextKey={key}
            heads={(() => { const generic=compute({...inputs,cash:0,emi:0,income:0,adults:2,kids:0,home:1,lifestyle:"moderate",fromCity:null,overrides:undefined}); return [generic.reloc,generic.living,generic.setup,generic.bizMonthly,generic.reserves].flatMap((sec) => sec ? sec.lines.map((l) => ({ section: sec.key, key: l.key, label: l.label, min: l.min, avg: l.avg })) : []);})()}
            currentHeads={[res.reloc,res.living,res.setup,res.bizMonthly,res.reserves].flatMap(sec=>sec?sec.lines.map(l=>({section:sec.key,key:l.key,label:l.label,min:l.min,avg:l.avg})):[])}
            onApply={applyResearch}
            preset={agentPreset}
          />

          {business && (
            <div className="cols">
              <div className="card">
                <h3>Licences & compliance checklist — {business.name}</h3>
                <ul className="check">{business.compliance.map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
              <div className="card">
                <h3>Manager's cost-saving tips</h3>
                <ul className="check">{business.tips.map((c) => <li key={c}>{c}</li>)}
                  <li>Sign a 3-year lease with a lock-in of 1 year and capped 5% annual escalation.</li></ul>
              </div>
            </div>
          )}

          <TopEarners
            city={city}
            cash={cash}
            currentPlanId={bizId}
            onPlan={(id) => { setBizId(id); setRamp(0); document.getElementById("results")?.focus(); }}
            onResearch={(q) => setAgentPreset({ q, n: Date.now() })}
          />

          <div className="card">
            <h3>Business ideas to investigate in {city.name}</h3>
            <p className="sub">Ranked by bundled demand tags ({city.tags.slice(0, 5).join(", ")}), your cash and risk. {city.economy}</p>
            <div className="sugg">
              {suggestions.map((s) => (
                <button key={s.biz.id} className={`sg ${s.biz.id === bizId ? "active" : ""}`} onClick={() => { setBizId(s.biz.id); setRamp(0); }}>
                  <div className="sg-top"><b>{s.biz.name}</b><span className="fit">{s.fit}% heuristic fit</span></div>
                  <div className="meter"><div style={{ width: `${s.fit}%` }} /></div>
                  <div className="sg-cap">Capital needed: {lakhs(s.capitalMin)} – {lakhs(s.capitalAvg)}</div>
                  <ul>{s.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                </button>
              ))}
            </div>
            <p className="note">Choose a suggestion to recalculate. Alternatives exclude custom cost edits.</p>
          </div>

          <div className="cols">
            <div className="card">
              <h3>Risk flags</h3>
              <ul className="flags">{riskFlags(inputs, res).map((f) => <li key={f}>{f}</li>)}</ul>
            </div>
            <div className="card">
              <h3>How {city.name} compares</h3>
              <p className="sub">{known ? `#${thisCityRank} of ${cities.length} cities by bundled total capital (excludes custom edits).` : "Your custom city vs. cities in our data."} {business ? "Best alternatives your cash covers, ranked by demand fit:" : "Cheapest cities for this plan:"}</p>
              <div className="scroll-x" role="region" tabIndex={0} aria-label="City comparison"><table className="tbl">
                <thead><tr><th>City</th><th className="num">Living / mo</th><th className="num">Total needed</th></tr></thead>
                <tbody>
                  {bestFit.map((c) => (
                    <tr key={c.city.id}><td><button className="link" onClick={() => setCityName(c.city.name)}>{c.city.name}</button></td><td className="num">{lakhs(c.living)}</td><td className="num">{lakhs(c.totalAvg)}</td></tr>
                  ))}
                  {!bestFit.length && <tr><td colSpan={3}>No city in our data fits this budget for this business — try a lower-capex business.</td></tr>}
                </tbody>
              </table></div>
            </div>
          </div>

          <div className="card">
            <h3>Your 90-day move plan</h3>
            <ol className="timeline">
              <li><b>Days −60 to −30 · Validate</b>Visit {city.name} for 3–4 days. Shortlist 2 localities, check commercial footfall at peak & off-peak, talk to 5 local shop owners. Open a separate business bank account.</li>
              <li><b>Days −30 to 0 · Secure</b>Move the emergency fund ({lakhs(emergency.avg)}) into a liquid account first. Book movers (get 3 quotes), negotiate deposits, apply for {business ? "GST, Udyam and Shop & Establishment registrations" : "address change and utility connections"}.</li>
              <li><b>Days 1–30 · Settle</b>Move in, register address (Aadhaar, bank, vehicle). {business ? "Sign the commercial lease with a rent-free fit-out period; start interiors and pre-launch marketing." : "Set up local healthcare, schooling and commute."}</li>
              <li><b>Days 31–60 · Launch</b>{business ? "Soft-launch to friends & neighbours, fix operations, then public launch with local digital ads and Google Business Profile." : "Track actual spending vs. this plan and adjust budget categories."}</li>
              <li><b>Days 61–90 · Review</b>Compare actuals with this plan. {business ? `If monthly sales are under ${lakhs((res.breakevenRevenue?.[0] ?? 0) * 0.5)} by day 90, cut fixed costs or pivot early.` : "Top up the emergency fund before any big purchases."}</li>
            </ol>
          </div>

          {business && (
            <div className="card">
              <h3>Funding options if you fall short</h3>
              <div className="fund">{FUNDING.map((f) => <div key={f.name}><b>{f.name}</b><p>{f.detail}</p></div>)}</div>
            </div>
          )}

          <div className="card">
            <div className="sec-head">
              <h3>Compare scenarios</h3>
              <button className="mini" onClick={saveScenario}>Save this scenario</button>
            </div>
            {scenarios.length === 0 ? (
              <p className="sub">Save up to 6 plans (different cities, businesses or budgets) and compare them side by side.</p>
            ) : (
              <div className="scroll-x" role="region" tabIndex={0} aria-label="Saved scenario comparison">
                <table className="tbl">
                  <thead><tr><th>Scenario</th><th className="num">Total needed</th><th className="num">One-time</th><th className="num">Monthly burn</th><th className="num">Emergency fund</th><th className="num">Runway</th><th>Verdict</th><th /></tr></thead>
                  <tbody>
                    {scenarios.map((sc) => (
                      <tr key={sc.id}>
                        <td><button className="link" onClick={() => loadScenario(sc)}>{sc.name}</button></td>
                        <td className="num">{lakhs(sc.totalAvg)}</td><td className="num">{lakhs(sc.oneTimeAvg)}</td><td className="num">{lakhs(sc.burnAvg)}</td>
                        <td className="num">{lakhs(sc.emergency)}</td><td className="num">{!Number.isFinite(sc.runway) ? "∞" : sc.runway.toFixed(1) + " mo"}</td><td>{sc.verdict}</td>
                        <td><button className="del" onClick={() => setScenarios((s) => s.filter((x) => x.id !== sc.id))} aria-label={`Delete ${sc.name}`}>✕</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="actions" id="export">
            <button onClick={()=>share(true)}>Copy basic link (no personal budget)</button><button onClick={()=>share(false)}>Copy full plan link</button>{copied&&<span role="status">Link copied ✓</span>}
            <button onClick={downloadCSV}>Download CSV</button>
            <button onClick={() => window.print()}>Print / Save as PDF</button>
          </div>
          {shareIssue && <p role="alert">{shareIssue}</p>}
          <p className="disclaimer">These are bundled 2026 planning assumptions, not independently verified current quotes. Actual costs vary by locality, season and negotiation. Verify scheme limits on official portals before applying. This is not financial advice.</p>
        </div>
      )}
    </>
  );
}
