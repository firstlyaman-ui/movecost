"use client";

import { useMemo, useState } from "react";
import type { City } from "@/lib/data";
import { EarnerKind, topEarners } from "@/lib/earners";

const short = (n: number) => {
  const d = (v: number) => (v >= 10 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ""));
  if (n >= 1e7) return `₹${d(n / 1e7)} Cr`;
  if (n >= 1e5) return `₹${d(n / 1e5)} L`;
  return "₹" + Math.round(n / 1000) + "k";
};

interface Props {
  city: City;
  cash: number;
  currentPlanId: string;
  onPlan: (bizId: string) => void;
  onResearch: (question: string) => void;
}

const KINDS: ("All" | EarnerKind)[] = ["All", "Business", "Service", "Professional"];
const LABELS: Record<(typeof KINDS)[number], string> = { All: "All", Business: "Businesses", Service: "Services", Professional: "Professional practices" };

export default function TopEarners({ city, cash, currentPlanId, onPlan, onResearch }: Props) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>("All");
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const all = useMemo(() => topEarners(city, cash, 40), [city, cash]);
  const rows = all.filter((r) => (kind === "All" || r.e.kind === kind) && (!onlyAffordable || r.affordable)).slice(0, 20);
  const maxProfit = Math.max(1, ...rows.map((r) => r.profit[1]));

  return (
    <div className="card">
      <div className="sec-head">
        <h3>Top 20 earning businesses & services in {city.name}</h3>
        <button className="mini" onClick={() => onResearch(`What are the highest-earning businesses and services in ${city.name} right now? For the top 10, give typical monthly revenue, net profit, investment needed and the best localities, with sources.`)}>
          Verify with live research
        </button>
      </div>
      <p className="sub">
        Ranked by estimated monthly net profit for one well-run outlet or practice, weighted by local demand ({city.tags.slice(0, 5).join(", ")}) and spending power.
      </p>
      <div className="earn-filters">
        <div className="tabs" role="tablist" aria-label="Filter by type">
          {KINDS.map((k) => (
            <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? "on" : ""} onClick={() => setKind(k)}>{LABELS[k]}</button>
          ))}
        </div>
        <label className="chk"><input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} /> Only what my cash ({short(cash)}) can start</label>
      </div>
      <div className="scroll-x">
        <table className="tbl earn">
          <thead>
            <tr>
              <th className="num">#</th>
              <th>Business / service</th>
              <th>Net profit / month</th>
              <th className="num">Revenue / month</th>
              <th className="num">Investment</th>
              <th className="num">Payback</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.e.id}>
                <td className="num rank">{i + 1}</td>
                <td>
                  <b>{r.e.name}</b> <span className="tag">{r.e.kind}</span>
                  {r.affordable ? <span className="tag ok-tag">within your cash</span> : null}
                  <div className="note">{r.e.why}</div>
                  <div className="note">
                    Demand fit {r.demand}%{r.matched.length ? ` · driven by ${r.matched.join(", ")}` : ""}
                    {r.e.needs ? <> · <span className="needs">Needs: {r.e.needs}</span></> : null}
                  </div>
                </td>
                <td className="profit" data-label="Net profit / month">
                  <div className="pbar" aria-hidden="true">
                    <i className="lean" style={{ width: `${(r.profit[0] / maxProfit) * 100}%` }} />
                    <i className="strong" style={{ left: `${(r.profit[0] / maxProfit) * 100}%`, width: `${((r.profit[1] - r.profit[0]) / maxProfit) * 100}%` }} />
                  </div>
                  <span>{short(r.profit[0])} – {short(r.profit[1])}</span>
                </td>
                <td className="num" data-label="Revenue / month">{short(r.revenue)}</td>
                <td className="num" data-label="Investment">{short(r.e.invest[0])} – {short(r.e.invest[1])}</td>
                <td className="num" data-label="Payback">~{r.payback} mo</td>
                <td>
                  {r.e.planId ? (
                    r.e.planId === currentPlanId ? <span className="ok">Planning ✓</span>
                      : <button className="mini" onClick={() => onPlan(r.e.planId!)}>Plan this</button>
                  ) : null}
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={7}>Nothing in this category fits your cash yet. Untick the filter to see all.</td></tr>}
          </tbody>
        </table>
      </div>
      <ul className="legend">
        <li><i style={{ background: "var(--s1)" }} />Lean outlet profit</li>
        <li><i style={{ background: "var(--s1)", opacity: 0.35 }} />Up to a strong outlet</li>
      </ul>
      <p className="note">
        Estimates for 2026 based on typical Indian small-business economics, adjusted for {city.name}&apos;s demand and income levels. They are not official statistics: actual earnings depend on location, the operator and competition. Payback uses average investment and lean-case profit. "Within your cash" means the minimum investment is under 70% of your cash, leaving the rest for moving costs and reserves. &quot;Plan this&quot; loads the full cost plan for that business above.
      </p>
    </div>
  );
}
