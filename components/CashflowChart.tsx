"use client";

import { useState } from "react";
import type { Projection } from "@/lib/calc";
import { compact, inr } from "@/lib/format";

export default function CashflowChart({ p }: { p: Projection }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const W = 720, H = 260, L = 64, R = 80, T = 16, B = 30;
  const n = p.avg.length - 1;
  const hover = Math.max(0, Math.min(n, chosen ?? n));
  const all = [...p.lean, ...p.avg, 0];
  const rawLo = Math.min(...all), rawHi = Math.max(...all);
  // Round axis to "nice" steps (1, 2, 2.5, 5 x 10^n) so ticks read as clean rupee amounts
  const rough = (rawHi - rawLo) / 4 || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((v) => v >= rough) ?? 10 * mag;
  const lo = Math.floor(rawLo / step) * step, hi = rawHi===rawLo ? lo+step : Math.ceil(rawHi / step) * step;
  const x = (m: number) => L + (m / Math.max(1,n)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (a: number[]) => a.map((v, m) => `${m ? "L" : "M"}${x(m).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const yTicks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, k) => lo + k * step);

  function move(e: React.PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const m = Math.round(((px - L) / (W - L - R)) * n);
    if (m >= 0 && m <= n) setChosen(m);
  }

  const series = [
    { name: "Lean plan", data: p.lean, color: "var(--s1)" },
    { name: "Average plan", data: p.avg, color: "var(--s2)" },
  ];

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onPointerMove={e => { if (e.pointerType === "mouse") move(e); }} onPointerDown={move} role="img"
        aria-label={`Cash balance over ${n} months for lean and average plans`}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 8} y={y(v) + 4} className="axis" textAnchor="end">{compact(v)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="zero" />
        {[0, 6, 12, 18, 24].filter((m) => m <= n).map((m) => (
          <text key={m} x={x(m)} y={H - 8} className="axis" textAnchor="middle">{m === 0 ? "Move" : `M${m}`}</text>
        ))}
        {series.map((s) => (
          <g key={s.name}>
            <path d={path(s.data)} fill="none" stroke={s.color} strokeWidth={2} strokeDasharray={s.name==="Average plan"?"6 4":undefined} strokeLinejoin="round" />

          </g>
        ))}
        {(
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="cross" />
            {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.data[hover])} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />)}
          </g>
        )}
      </svg>
      {(
        <div className="chart-inspector">
          <div className="chart-month-control">
            <label htmlFor="cash-month">Inspect cash balance · <b>{hover === 0 ? "Right after moving" : `Month ${hover}`}</b></label>
            <div className="chart-month-actions">
              <button type="button" aria-label="Previous month" disabled={hover === 0} onClick={() => setChosen(hover - 1)}>−</button>
              <input id="cash-month" aria-label="Inspect month" aria-valuetext={hover === 0 ? "Right after moving" : `Month ${hover}`} type="range" min={0} max={n} value={hover} onChange={e => setChosen(Number(e.target.value))}/>
              <button type="button" aria-label="Next month" disabled={hover === n} onClick={() => setChosen(hover + 1)}>+</button>
            </div>
          </div>
          <div className="chart-values" aria-live="polite" aria-atomic="true">
          {series.map((s) => <div key={s.name}><span><i style={{ background: s.color }} />{s.name}</span><b>{inr(s.data[hover])}</b></div>)}
          </div>
        </div>
      )}
      <ul className="legend">
        {series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name} ({s.name==="Average plan"?"dashed":"solid"}): {compact(s.data[n])} at month {n}</li>)}
      </ul>
      <details><summary>Exact monthly balances (INR)</summary><div className="scroll-x" role="region" tabIndex={0} aria-label="Cash flow data"><table className="tbl"><thead><tr><th>Month</th><th>Lean</th><th>Average</th></tr></thead><tbody>{p.lean.map((v,m)=><tr key={m}><th scope="row">{m}</th><td>{Math.round(v).toLocaleString("en-IN")}</td><td>{Math.round(p.avg[m]).toLocaleString("en-IN")}</td></tr>)}</tbody></table></div></details>
    </div>
  );
}
