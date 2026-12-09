"use client";

import { useState } from "react";
import type { Projection } from "@/lib/calc";

const short = (n: number) => {
  const a = Math.abs(n), s = n < 0 ? "−" : "";
  if (a < 500) return "₹0";
  if (a >= 1e7) return `${s}₹${(a / 1e7).toFixed(1)} Cr`;
  if (a >= 1e5) return `${s}₹${(a / 1e5).toFixed(1)} L`;
  return s + "₹" + Math.round(a / 1000) + "k";
};

export default function CashflowChart({ p }: { p: Projection }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720, H = 260, L = 64, R = 80, T = 16, B = 30;
  const n = p.avg.length - 1;
  const all = [...p.lean, ...p.avg, 0];
  const rawLo = Math.min(...all), rawHi = Math.max(...all);
  // Round axis to "nice" steps (1, 2, 2.5, 5 x 10^n) so ticks read as clean rupee amounts
  const rough = (rawHi - rawLo) / 4 || 1;
  const mag = Math.pow(10, Math.floor(Math.log10(rough)));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((v) => v >= rough) ?? 10 * mag;
  const lo = Math.floor(rawLo / step) * step, hi = Math.ceil(rawHi / step) * step;
  const x = (m: number) => L + (m / n) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const path = (a: number[]) => a.map((v, m) => `${m ? "L" : "M"}${x(m).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const yTicks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, k) => lo + k * step);

  function move(e: React.MouseEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const m = Math.round(((px - L) / (W - L - R)) * n);
    setHover(m >= 0 && m <= n ? m : null);
  }

  const series = [
    { name: "Lean plan", data: p.lean, color: "var(--s1)" },
    { name: "Average plan", data: p.avg, color: "var(--s2)" },
  ];

  return (
    <div className="chart-wrap">
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" onMouseMove={move} onMouseLeave={() => setHover(null)} role="img"
        aria-label={`Cash balance over ${n} months for lean and average plans`}>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} className="grid" />
            <text x={L - 8} y={y(v) + 4} className="axis" textAnchor="end">{short(v)}</text>
          </g>
        ))}
        <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} className="zero" />
        {[0, 6, 12, 18, 24].filter((m) => m <= n).map((m) => (
          <text key={m} x={x(m)} y={H - 8} className="axis" textAnchor="middle">{m === 0 ? "Move" : `M${m}`}</text>
        ))}
        {series.map((s) => (
          <g key={s.name}>
            <path d={path(s.data)} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
            <text x={x(n) + 6} y={y(s.data[n]) + 4} className="endlabel">{s.name}</text>
          </g>
        ))}
        {hover !== null && (
          <g>
            <line x1={x(hover)} x2={x(hover)} y1={T} y2={H - B} className="cross" />
            {series.map((s) => <circle key={s.name} cx={x(hover)} cy={y(s.data[hover])} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />)}
          </g>
        )}
      </svg>
      {hover !== null && (
        <div className="tooltip chart-tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
          <b>{hover === 0 ? "Right after moving" : `Month ${hover}`}</b>
          {series.map((s) => <div key={s.name}><i style={{ background: s.color }} />{s.name}: {short(s.data[hover])}</div>)}
        </div>
      )}
      <ul className="legend">
        {series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}
      </ul>
    </div>
  );
}
