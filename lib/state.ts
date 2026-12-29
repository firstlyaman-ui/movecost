import type { SectionKey, SectionOverride, Overrides } from "./calc";
export interface Scenario { id: string; name: string; params: string; totalAvg: number; totalMin: number; oneTimeAvg: number; burnAvg: number; emergency: number; verdict: string; runway: number }
export const MAX_AMOUNT=1e12;
export function validAmount(n: unknown): n is number {return typeof n==="number" && Number.isFinite(n) && n>=0 && n<=MAX_AMOUNT;}
export function safeKey(k: string) {return /^[a-zA-Z0-9_-]{1,80}$/.test(k) && !["__proto__","constructor","prototype"].includes(k);}
export function finiteNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function oneOf<T extends string | number>(value: unknown, allowed: readonly T[], fallback: T): T {
  if (typeof value === "string" && allowed.every((a) => typeof a === "number")) {
    const n = Number(value);
    return (allowed as readonly unknown[]).includes(n) ? (n as T) : fallback;
  }
  return (allowed as readonly unknown[]).includes(value) ? (value as T) : fallback;
}

export const SECTION_KEYS: SectionKey[] = ["reloc", "living", "setup", "bizMonthly", "reserves"];

function sanitizeSection(raw: unknown): SectionOverride | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const edits: SectionOverride["edits"] = Object.create(null);
  if (o.edits && typeof o.edits === "object" && !Array.isArray(o.edits)) {
    for (const [k, v] of Object.entries(o.edits as Record<string, unknown>).slice(0, 200)) {
      if (!safeKey(k) || !v || typeof v !== "object") continue;
      const e = v as Record<string, unknown>;
      const min = e.min, avg = e.avg;
      if (!validAmount(min) || !validAmount(avg) || min > avg) continue;
      edits[k.slice(0, 80)] = { min, avg };
    }
  }
  const removed = Array.isArray(o.removed) ? o.removed.filter((k): k is string => typeof k === "string" && safeKey(k)).slice(0, 200) : [];
  const added: SectionOverride["added"] = [];
  if (Array.isArray(o.added)) {
    for (const item of o.added.slice(0, 100)) {
      if (!item || typeof item !== "object") continue;
      const a = item as Record<string, unknown>;
      if (typeof a.key !== "string" || !safeKey(a.key) || !a.key.startsWith("c") || added.some(x=>x.key===a.key) || typeof a.label !== "string" || !a.label.trim()) continue;
      const min = a.min, avg = a.avg;
      if (!validAmount(min) || !validAmount(avg) || min > avg) continue;
      added.push({ key: a.key.slice(0, 80), label: a.label.slice(0, 200), min, avg });
    }
  }
  return { edits, removed, added };
}

export function sanitizeOverrides(raw: unknown): Overrides {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Overrides = {};
  for (const key of SECTION_KEYS) {
    const sec = sanitizeSection((raw as Record<string, unknown>)[key]);
    if (sec) out[key] = sec;
  }
  return out;
}

export function sanitizeOverrideStore(raw: unknown): Record<string, Overrides> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, Overrides> = Object.create(null);
  for (const [ctx, value] of Object.entries(raw as Record<string, unknown>).slice(0, 200)) {
    if (ctx.includes("|") && ctx.length <= 200 && !/[\x00-\x1f]/.test(ctx)) out[ctx] = sanitizeOverrides(value);
  }
  return out;
}

export function sanitizeScenarios(raw: unknown): Scenario[] {
  if (!Array.isArray(raw)) return [];
  const out: Scenario[] = [];
  for (const item of raw.slice(-6)) {
    if (!item || typeof item !== "object") continue;
    const s = item as Record<string, unknown>;
    if (typeof s.id !== "string" || typeof s.name !== "string" || typeof s.params !== "string" || typeof s.verdict !== "string") continue;
    const nums = [s.totalAvg, s.totalMin, s.oneTimeAvg, s.burnAvg, s.emergency, s.runway].map(n=> n === "infinite" ? Infinity : n);
    if (nums.slice(0,5).some(n=> !validAmount(n)) || !(nums[5]===Infinity || validAmount(nums[5])) || s.params.length>60000 || s.name.length>250 || s.id.length>100) continue;
    out.push({
      id: s.id, name: s.name, params: s.params, verdict: s.verdict,
      totalAvg: nums[0] as number, totalMin: nums[1] as number, oneTimeAvg: nums[2] as number, burnAvg: nums[3] as number, emergency: nums[4] as number, runway: nums[5] as number,
    });
  }
  return out;
}


