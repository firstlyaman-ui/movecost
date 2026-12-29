import { BUSINESSES, Business, CITIES, City, Range } from "./data";

export type HomeSize = 0 | 1 | 2; // 1BHK, 2BHK, 3BHK
export type Lifestyle = "frugal" | "moderate" | "comfortable";

export interface Inputs {
  city: City;
  business: Business | null; // null = moving for a job, no business
  cash: number;
  fromCity: City | null;
  adults: number;
  kids: number;
  home: HomeSize;
  lifestyle: Lifestyle;
  emi: number;
  income?: number;       // other monthly household income (salary etc.)
  overrides?: Overrides; // user edits to cost heads
}

export interface Line { key: string; label: string; min: number; avg: number; note?: string; edited?: boolean; custom?: boolean }
export interface Section { key: SectionKey; title: string; lines: Line[]; min: number; avg: number }

export type SectionKey = "reloc" | "living" | "setup" | "bizMonthly" | "reserves";
export interface SectionOverride {
  edits: Record<string, { min: number; avg: number }>;
  removed: string[];
  added: { key: string; label: string; min: number; avg: number }[];
}
export type Overrides = Partial<Record<SectionKey, SectionOverride>>;

export function applyOverride(s: Section, ov?: SectionOverride): Section {
  if (!ov) return s;
  const lines: Line[] = s.lines
    .filter((l) => !ov.removed.includes(l.key))
    .map((l) => (ov.edits[l.key] ? { ...l, ...ov.edits[l.key], edited: true } : l));
  for (const a of ov.added) if(!s.lines.some(l=>l.key===a.key)&&!lines.some(l=>l.key===a.key)) lines.push({ key: a.key, label: a.label, min: ov.edits[a.key]?.min ?? a.min, avg: ov.edits[a.key]?.avg ?? a.avg, custom: true });
  return { ...s, lines, min: lines.reduce((t, l) => t + l.min, 0), avg: lines.reduce((t, l) => t + l.avg, 0) };
}

const LIFE: Record<Lifestyle, number> = { frugal: 0.82, moderate: 1, comfortable: 1.35 };
const r = (n: number) => Math.round(n / 100) * 100;

function sec(key: SectionKey, title: string, lines: Line[]): Section {
  const ls = lines.map((l) => ({ ...l, min: r(l.min), avg: r(l.avg) }));
  return { key, title, lines: ls, min: ls.reduce((s, l) => s + l.min, 0), avg: ls.reduce((s, l) => s + l.avg, 0) };
}

export function distanceKm(a: City, b: City): number {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h)))) * 1.25); // 1.25 = road factor
}

export function monthlyLiving(i: Inputs): Section {
  const c = i.city, L = LIFE[i.lifestyle];
  const rent = c.rent[i.home];
  const uMul = [0.7, 1, 1.4][i.home];
  const persons = i.adults + i.kids;
  const grocery = (i.adults + 0.6 * i.kids) * c.grocery * L;
  const school = i.kids * (c.tier === 1 ? 8000 : c.tier === 2 ? 5000 : 3500);
  const help = c.wage * 4000 * (i.lifestyle === "frugal" ? 0 : 1) * (persons > 2 ? 1.3 : 1);
  const lines: Line[] = [
    { key: "rent", label: `House rent (${["1", "2", "3"][i.home]} BHK)`, min: rent * 0.68, avg: rent * (i.lifestyle === "comfortable" ? 1.2 : 1), note: "Min = outskirts / older building" },
    { key: "grocery", label: "Groceries & household supplies", min: grocery * 0.8, avg: grocery },
    { key: "utilities", label: "Utilities (power, water, gas)", min: c.utilities * uMul * 0.8, avg: c.utilities * uMul * L },
    { key: "internet", label: "Internet & mobile", min: 700 + 300 * i.adults, avg: 1000 + 500 * i.adults },
    { key: "transport", label: "Local transport / fuel", min: c.transport * i.adults * 0.7, avg: c.transport * i.adults * L },
    { key: "health", label: "Health insurance & medical", min: 900 * persons, avg: 1400 * persons },
    { key: "help", label: "Domestic help", min: 0, avg: help },
  ];
  if (i.kids > 0) lines.push({ key: "school", label: `School fees & supplies (${i.kids} child${i.kids > 1 ? "ren" : ""})`, min: school * 0.5, avg: school });
  if (i.emi > 0) lines.push({ key: "emi", label: "Existing EMIs / loan payments", min: i.emi, avg: i.emi, note: "Fixed obligation" });
  const sub = lines.reduce((s, l) => [s[0] + l.min, s[1] + l.avg], [0, 0]);
  lines.push({ key: "leisure", label: "Dining out, leisure & misc.", min: (sub[0] - i.emi) * 0.05, avg: (sub[1] - i.emi) * 0.1 * L });
  return sec("living", "Monthly living cost", lines);
}

export function relocation(i: Inputs): Section & { km: number } {
  const c = i.city;
  const km = c.id==="custom" ? 1000 : i.fromCity && i.fromCity.id !== c.id ? distanceKm(i.fromCity, c) : i.fromCity ? 0 : 1000;
  const rent = c.rent[i.home];
  const base = [9000, 14000, 20000][i.home], perKm = [10, 15, 21][i.home];
  const movers = km === 0 ? 6000 : base + perKm * km;
  const persons = i.adults + i.kids;
  const travel = km === 0 ? 0 : persons * (km > 800 ? 5500 : 2000);
  const lines: Line[] = [
    { key: "movers", label: "Packers & movers (incl. transit insurance)", min: movers * 0.75, avg: movers, note: `${km.toLocaleString("en-IN")} km ${i.fromCity && c.id !== "custom" ? "approximate road distance (straight-line × 1.25)" : "assumed distance (edit moving quote)"}` },
    { key: "travel", label: "Family travel to new city", min: travel * 0.6, avg: travel },
    { key: "deposit", label: `Rental security deposit (${c.deposit[0]}–${c.deposit[1]} months)`, min: rent * 0.68 * c.deposit[0], avg: rent * c.deposit[1], note: "Refundable, but locks up cash" },
    { key: "firstRent", label: "First month's rent (advance)", min: rent * 0.68, avg: rent },
    { key: "brokerage", label: "Brokerage", min: 0, avg: rent * c.brokerage, note: "Min = direct-owner listing" },
    { key: "furnishing", label: "Basic furnishing & appliances", min: [15000, 25000, 40000][i.home], avg: [45000, 75000, 120000][i.home] * LIFE[i.lifestyle] },
    { key: "tempStay", label: "Temporary stay (1–2 weeks)", min: 8000, avg: 2000 * 10 * (c.tier === 1 ? 1.4 : 1) },
    { key: "paperwork", label: "Address change, vehicle re-registration, connections", min: 3000, avg: 12000 + (i.adults > 1 ? 5000 : 0) },
  ];
  if (i.kids > 0) lines.push({ key: "admission", label: "School admission / donation fees", min: 5000 * i.kids, avg: (c.tier === 1 ? 40000 : 20000) * i.kids });
  return { ...sec("reloc", "One-time relocation cost", lines), km };
}

export function businessSetup(i: Inputs, b: Business): Section {
  const c = i.city;
  const fitMul = 0.85 + 0.15 * c.wage;
  const rentMin = b.area[0] * c.commRent * 0.65, rentAvg = b.area[1] * c.commRent;
  const depM: Range = c.deposit[1] >= 5 ? [6, 10] : [3, 6];
  const lines: Line[] = [
    { key: "commDeposit", label: `Commercial rent deposit (${depM[0]}–${depM[1]} months)`, min: rentMin * depM[0], avg: rentAvg * depM[1], note: `${b.area[0]}–${b.area[1]} sq ft @ ₹${Math.round(c.commRent * 0.65)}–${c.commRent}/sq ft` },
    { key: "fitout", label: "Interiors & fit-out", min: b.area[0] * b.fitout[0] * fitMul, avg: b.area[1] * b.fitout[1] * fitMul },
    { key: "equipment", label: "Equipment, furniture & tech", min: b.equipment[0], avg: b.equipment[1] },
    { key: "licences", label: "Licences, registrations & legal", min: b.licenses[0], avg: b.licenses[1] },
    { key: "inventory", label: "Opening inventory / raw material", min: b.inventory[0], avg: b.inventory[1] },
    { key: "launchMkt", label: "Launch marketing & branding", min: b.launchMkt[0], avg: b.launchMkt[1] },
    { key: "hiring", label: "Hiring & training (one month pre-opening)", min: b.staff[0] * b.salary * c.wage * 0.5, avg: b.staff[1] * b.salary * c.wage },
  ];
  return sec("setup", `Business setup — ${b.name}`, lines.filter((l) => l.avg > 0));
}

export function businessMonthly(i: Inputs, b: Business): Section {
  const c = i.city;
  const lines: Line[] = [
    { key: "commRent", label: "Commercial rent", min: b.area[0] * c.commRent * 0.65, avg: b.area[1] * c.commRent },
    { key: "salaries", label: `Staff salaries (${b.staff[0]}–${b.staff[1]} people)`, min: b.staff[0] * b.salary * c.wage * 0.9, avg: b.staff[1] * b.salary * c.wage },
    { key: "bizUtilities", label: "Electricity, water & internet", min: b.utilities[0] * (0.8 + 0.2 * c.wage), avg: b.utilities[1] * (0.8 + 0.2 * c.wage) },
    { key: "marketing", label: "Ongoing marketing", min: b.monthlyMkt[0], avg: b.monthlyMkt[1] },
    { key: "software", label: "Software, consumables, fees, accounting", min: b.other[0] + 1500, avg: b.other[1] + 3000 },
  ];
  return sec("bizMonthly", "Business fixed costs per month", lines);
}

export interface Result {
  living: Section;
  reloc: Section & { km: number };
  setup: Section | null;
  bizMonthly: Section | null;
  reserves: Section;
  totalMin: number;
  totalAvg: number;
  oneTimeMin: number;
  oneTimeAvg: number;
  burnMin: number;
  burnAvg: number;
  breakevenRevenue: Range | null;
  runwayMonths: number;
  verdict: { level: "ready" | "tight" | "risky" | "short"; title: string; text: string };
  gap: number;
  score: number;
}

export function compute(i: Inputs): Result {
  const ov = i.overrides ?? {};
  const living = applyOverride(monthlyLiving(i), ov.living);
  const baseReloc = relocation(i);
  const reloc = { ...applyOverride(baseReloc, ov.reloc), km: baseReloc.km };
  const b = i.business;
  const setup = b ? applyOverride(businessSetup(i, b), ov.setup) : null;
  const bizMonthly = b ? applyOverride(businessMonthly(i, b), ov.bizMonthly) : null;

  // Reserves — manager's rule of thumb:
  // personal emergency fund: 6 months (min) to 9 months (avg) of living cost when income depends on a new business; 4–6 months for a salaried move.
  const efM: Range = b ? [6, 9] : [4, 6];
  // working capital: 3 (lean) to 6 (typical) months of fixed business costs to absorb ramp-up losses.
  const wcM: Range = b ? [3, 6] : [0, 0];
  const resLines: Line[] = [
    { key: "emergency", label: `Personal emergency fund (${efM[0]}–${efM[1]} months of living)`, min: living.min * efM[0], avg: living.avg * efM[1], note: "Keep in a liquid FD / sweep account" },
  ];
  if (b && bizMonthly && setup) {
    resLines.push({ key: "workingCapital", label: `Business working capital (${wcM[0]}–${wcM[1]} months of fixed costs)`, min: bizMonthly.min * wcM[0], avg: bizMonthly.avg * wcM[1], note: "Covers losses until break-even" });
    resLines.push({ key: "contingency", label: "Setup contingency (10–15% of capex)", min: setup.min * 0.1, avg: setup.avg * 0.15, note: "Cost overruns are the norm" });
  }
  const reserves = applyOverride(sec("reserves", "Reserves to set aside", resLines), ov.reserves);

  const oneTimeMin = reloc.min + (setup?.min ?? 0);
  const oneTimeAvg = reloc.avg + (setup?.avg ?? 0);
  const totalMin = oneTimeMin + reserves.min;
  const totalAvg = oneTimeAvg + reserves.avg;
  const income = Math.max(0, i.income ?? 0);
  const burnMin = Math.max(0, living.min + (bizMonthly?.min ?? 0) - income);
  const burnAvg = Math.max(0, living.avg + (bizMonthly?.avg ?? 0) - income);
  const runwayMonths = i.cash < oneTimeMin ? 0 : burnMin === 0 ? Infinity : Math.max(0, (i.cash - oneTimeMin) / burnMin); // lean-plan basis
  const breakevenRevenue: Range | null = b && bizMonthly ? [r(bizMonthly.min / b.margin), r(bizMonthly.avg / b.margin)] : null;

  let verdict: Result["verdict"];
  const cash = i.cash;
  if (cash >= totalAvg) verdict = { level: "ready", title: "Average estimate covered", text: "Your cash covers the average-case plan including full reserves. Keep the reserves untouched and track actuals monthly." };
  else if (cash >= totalMin) verdict = { level: "tight", title: "Lean estimate covered", text: "You can cover the minimum plan with reserves, but not the average one. Choose the lean options (smaller space, used equipment, direct-owner rentals)." };
  else if (cash >= oneTimeMin) verdict = { level: "risky", title: "Risky — thin safety net", text: "You can pay for the move and setup, but not a full emergency fund. Raise funds, delay the move, or start smaller before committing." };
  else verdict = { level: "short", title: "Not enough capital yet", text: "Your cash doesn't cover even the minimum one-time costs. Consider a cheaper city, a lower-capex business, or review funding options carefully." };

  const gap = cash - totalAvg;
  const score = Math.max(0, Math.min(100, Math.round((totalAvg === 0 ? 1 : Math.min(1, cash / totalAvg)) * 50 + (totalMin === 0 ? 1 : Math.min(1, cash / totalMin)) * 35 + (b ? (b.risk === "Low" ? 10 : b.risk === "Medium" ? 5 : 0) : 10) + (i.emi > living.avg * 0.3 ? -10 : 5))));
  return { living, reloc, setup, bizMonthly, reserves, totalMin, totalAvg, oneTimeMin, oneTimeAvg, burnMin, burnAvg, breakevenRevenue, runwayMonths, verdict, gap, score };
}

export interface Suggestion { biz: Business; fit: number; capitalMin: number; capitalAvg: number; reasons: string[]; affordable: boolean }

export function suggestBusinesses(i: Inputs): Suggestion[] {
  return BUSINESSES.map((biz) => {
    const res = compute({ ...i, business: biz, overrides: undefined });
    const overlap = biz.tags.filter((t) => i.city.tags.includes(t));
    const tagScore = Math.min(1, overlap.length / 3);
    const afford = i.cash >= res.totalAvg ? 1 : i.cash >= res.totalMin ? 0.6 : i.cash >= res.oneTimeMin ? 0.25 : 0;
    const riskAdj = biz.risk === "Low" ? 0.1 : biz.risk === "Medium" ? 0.05 : 0;
    const fit = Math.round((tagScore * 0.55 + afford * 0.35 + riskAdj) * 100);
    const reasons: string[] = [];
    if (overlap.length) reasons.push(`Matches assumed demand tags: ${overlap.slice(0, 3).join(", ")}`);
    if (afford === 1) reasons.push("Your cash covers the full average plan");
    else if (afford >= 0.6) reasons.push("Your cash covers the lean plan with reserves");
    else if (afford > 0) reasons.push("Fits setup cost; reserves would be thin");
    reasons.push(`${biz.risk} risk · break-even ~${biz.breakeven[0]}–${biz.breakeven[1]} mo`);
    return { biz, fit, capitalMin: res.totalMin, capitalAvg: res.totalAvg, reasons, affordable: afford >= 0.6 };
  }).sort((a, b) => b.fit - a.fit);
}

export function compareCities(i: Inputs) {
  return CITIES.map((c) => {
    const res = compute({ ...i, city: c, overrides: undefined });
    return { city: c, totalAvg: res.totalAvg, totalMin: res.totalMin, living: res.living.avg, fits: i.cash >= res.totalMin, demand: i.business ? i.business.tags.filter((t) => c.tags.includes(t)).length : 0 };
  });
}

export function riskFlags(i: Inputs, res: Result): string[] {
  const f: string[] = [];
  const c = i.city;
  if (c.deposit[1] >= 5) f.push(`${c.name} landlords often ask ${c.deposit[0]}–${c.deposit[1]} months' deposit — negotiate down to 3 or use deposit-free rental platforms.`);
  if (i.emi > res.living.avg * 0.3) f.push(`Your EMIs are ${(res.living.avg > 0 ? Math.round((i.emi / res.living.avg) * 100) : 100)}% of monthly living cost. Above 30% is risky when income is uncertain — review obligations with a qualified adviser.`);
  if (i.business?.risk === "High") f.push(`${i.business.name} is a high-risk, capex-heavy category: uncertain demand and fixed expenses may create losses. Pilot (pop-up, cloud, shared space) before full build-out.`);
  if (res.verdict.level === "risky" || res.verdict.level === "short") f.push("Your emergency fund would be under-funded. Don't resign from a current income source until the gap is closed.");
  if (res.runwayMonths < 6) f.push(`Even on the lean plan, cash left after one-time costs covers only ~${res.runwayMonths.toFixed(1)} months of total burn (living + business).`);
  if (i.business && res.setup && res.setup.avg > i.cash * 0.6) f.push("Setup capex is above 60% of your cash. Prefer leasing equipment and revenue-share rentals to stay liquid.");
  if (c.tags.includes("tourism") && i.business && i.business.tags.includes("tourism")) f.push(`Tourism demand in ${c.name} is seasonal — plan cash for 3–4 lean months a year.`);
  if (!f.length) f.push("No flags from these limited budgeting rules. Keep a monthly budget-vs-actual review for the first year.");
  return f;
}

export const FUNDING = [
  { name: "PM MUDRA Yojana", detail: "Collateral-free loans: Shishu ≤ ₹50k, Kishor ≤ ₹5 L, Tarun ≤ ₹10 L, Tarun Plus ≤ ₹20 L (for repaid Tarun borrowers)." },
  { name: "CGTMSE-backed MSME loans", detail: "Credit guarantee for collateral-free bank loans up to ₹10 crore for Udyam-registered units." },
  { name: "Stand-Up India", detail: "₹10 L – ₹1 crore for SC/ST and women entrepreneurs setting up greenfield units." },
  { name: "PMEGP", detail: "Subsidy of 15–35% on project cost for new manufacturing/service micro-enterprises." },
  { name: "State startup schemes", detail: "Most states offer rent, interest or capital subsidies for startups — check your state's startup portal." },
  { name: "Equipment leasing / NBFC finance", detail: "Lease kitchen, gym or IT equipment to convert capex into monthly opex." },
];

// ---------- Cash-flow projection ----------
export interface Projection { lean: number[]; avg: number[]; leanOut: number | null; avgOut: number | null; ramp: Range | null }

/** Month-by-month cash balance. Revenue ramps from 25% of break-even sales to 100% by the
 *  break-even month, then grows 3%/month up to 1.5x break-even. Reserves stay in the balance. */
export function projection(i: Inputs, res: Result, months = 24, rampOverride?: number, stress?: {costIncrease:number;salesFactor:number;delayMonths:number}): Projection {
  const b = i.business;
  const income = Math.max(0, i.income ?? 0);
  const ramp: Range | null = b ? (rampOverride ? [rampOverride, rampOverride] : b.breakeven) : null;
  const run = (oneTime: number, living: number, biz: number, rampM: number, prepaid: number) => {
    const factor = 1+(stress?.costIncrease??0);
    const out: number[] = [i.cash - oneTime*factor];
    const beRev = b ? biz / b.margin : 0;
    for (let m = 1; m <= months; m++) {
      let contribution = 0;
      if (b && m>(stress?.delayMonths??0)) {
        const sm=m-(stress?.delayMonths??0);
        const rev = sm <= rampM ? beRev * ((rampM===1?1:0.25 + 0.75 * ((sm-1) / (rampM-1)))) : beRev * Math.min(1.5, 1 + 0.03 * (sm - rampM));
        contribution = rev * b.margin * (stress?.salesFactor??1);
      }
      out.push(out[m - 1] - (living + biz)*factor + income + contribution + (m === 1 ? prepaid*factor : 0));
    }
    return out;
  };
  const credit = (caseKey: "min" | "avg") => Math.min(res.reloc.lines.find(l => l.key === "firstRent")?.[caseKey] ?? 0, res.living.lines.find(l => l.key === "rent")?.[caseKey] ?? 0);
  const lean = run(res.oneTimeMin, res.living.min, res.bizMonthly?.min ?? 0, ramp ? ramp[0] : 1, credit("min"));
  const avg = run(res.oneTimeAvg, res.living.avg, res.bizMonthly?.avg ?? 0, ramp ? ramp[1] : 1, credit("avg"));
  const firstNeg = (a: number[]) => { const k = a.findIndex((v) => v < 0); return k < 0 ? null : k; };
  return { lean, avg, leanOut: firstNeg(lean), avgOut: firstNeg(avg), ramp };
}

export function toCSV(res: Result): string {
  const rows: string[][] = [["Section", "Item", "Minimum (INR)", "Average (INR)", "Note"]];
  for (const s of [res.reloc, res.living, res.setup, res.bizMonthly, res.reserves]) {
    if (!s) continue;
    for (const l of s.lines) rows.push([s.title, l.label, String(l.min), String(l.avg), l.custom ? "Custom head" : l.edited ? "Edited" : l.note ?? ""]);
    rows.push([s.title, "TOTAL", String(s.min), String(s.avg), ""]);
  }
  rows.push(["Summary", "Total capital needed", String(res.totalMin), String(res.totalAvg), ""]);
  rows.push(["Summary", "Monthly burn", String(res.burnMin), String(res.burnAvg), ""]);
  return rows.map((r) => r.map(csvCell).join(",")).join("\n");
}

/** Quote a CSV cell and neutralize spreadsheet formula injection. */
function csvCell(c: string): string {
  const safe = /^[\s\p{Cc}\p{Cf}]*[=+\-@]|^[\t\r\n]/u.test(c) ? "'" + c : c;
  return `"${safe.replace(/"/g, '""')}"`;
}
