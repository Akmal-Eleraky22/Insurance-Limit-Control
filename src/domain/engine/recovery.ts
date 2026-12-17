/**
 * Recovery planning for OPD & ER (unique-patient) limits. Ported from the Synapse V7 record and
 * driven by the Insurance Limit Control forecast instead of a separate simulation.
 *
 *   Forecast gap        = max(0, forecast charge − forecast unique patients × L)
 *   Specialty headroom  = L − specialty average (base month-to-date, plan attendees excluded)
 *   Capacity            = floor(remaining days × baseline daily rate × specialty weight × capacity share)
 *                         (weight = configured fixed weight, else the observed month-to-date share)
 *   Required alone      = ceil(gap ÷ positive headroom)
 *   Needed contacts     = ceil(target × 100 ÷ conversion %)
 *   Outreach cost       = usable contacts × unit price
 *   Gross               = Σ target × headroom ;  Remaining gap = max(0, gap − gross)
 *   Net benefit         = min(gap, gross) − outreach cost
 *   Planned utilization = (forecast charge + L × targets − gross) ÷ (L × (forecast patients + targets))
 *   Closure frequency   = share of N seeded trials (conversion ±30%, capacity ±20%) where headroom ≥ gap
 *
 * Capacity share, conversion, price and trials are planning ASSUMPTIONS (General settings), not contract terms.
 * Recovery means reaching eligible patients with a genuine care need. It never delays or reduces care.
 */
import { DIM } from "../calendar";
import { rnd } from "../random";
import type { LimitRule, PlanState, Prospect } from "../types";
import { cut } from "./drill";
import type { Evaluation } from "./limits";
import type { RuleIndex } from "./readModel";

export interface SpecOption {
  name: string;
  k: number;
  avg: number;
  net: number;
  capacity: number;
  need: number | null;
  weight: number;
  baseN: number;
}

export interface PlanningModel {
  left: number;
  rate: number;
  gap: number;
  forecastN: number;
  forecastC: number;
  L: number;
  options: SpecOption[];
  plan: (SpecOption & { n: number; impact: number })[];
  remaining: number;
}

/** `weights`: fixed specialty weights for capacity (Synapse V7); when absent the observed share of base patients is used. */
export function planningModel(x: RuleIndex | undefined, rule: LimitRule, d: number, ev: Evaluation, capacitySharePct: number, specialties: string[], weights?: Record<string, number> | null): PlanningModel {
  const L = rule.limit, left = DIM - d;
  const base = x ? x.lines.filter((l) => !l.plan && l.day <= d) : [];
  const rows = cut(base, "spec", L);
  const baseN = x ? x.newNB.slice(1, d + 1).reduce((a, b) => a + b, 0) : 0;
  const rate = d > 0 ? baseN / d : 0;
  const totalSpecN = rows.reduce((a, r) => a + r.n, 0) || 1;
  const gap = ev.proj ? Math.max(0, ev.proj.C - ev.proj.N * L) : 0;
  const options: SpecOption[] = specialties
    .map((name, k) => {
      const r = rows.find((q) => q.v === name);
      const avg = r && r.avg != null ? r.avg : L;
      const net = L - avg, weight = weights && weights[name] != null ? weights[name] : r ? r.n / totalSpecN : 0;
      const capacity = Math.max(0, Math.floor(left * rate * weight * (capacitySharePct / 100)));
      return { name, k, avg, net, capacity, need: net > 0 ? Math.ceil(gap / net) : null, weight, baseN: r ? r.n : 0 };
    })
    .sort((a, b) => b.net - a.net);
  let remaining = gap;
  const plan: PlanningModel["plan"] = [];
  for (const o of options) {
    if (o.net <= 0 || remaining <= 0) continue;
    const n = Math.min(o.capacity, Math.ceil(remaining / o.net));
    if (n > 0) {
      plan.push({ ...o, n, impact: n * o.net });
      remaining = Math.max(0, remaining - n * o.net);
    }
  }
  return { left, rate, gap, forecastN: ev.proj ? ev.proj.N : ev.N, forecastC: ev.proj ? ev.proj.C : ev.C, L, options, plan, remaining };
}

export const positiveOptions = (m: PlanningModel) => m.options.filter((o) => o.net > 0);
export const suggested = (m: PlanningModel, name: string) => m.plan.find((p) => p.name === name)?.n || 0;
export const proposed = (m: PlanningModel, ps: PlanState, name: string) =>
  Object.prototype.hasOwnProperty.call(ps.overrides, name) ? ps.overrides[name] : suggested(m, name);
export function draft(m: PlanningModel, ps: PlanState): Record<string, number> {
  return Object.fromEntries(positiveOptions(m).map((o) => [o.name, proposed(m, ps, o.name)]));
}

/** Prospects that can be used for a plan: available (stage 0, eligible) plus pending assignments that can be released. */
export function stockBySpecialty(prospects: Prospect[], stage: Uint8Array, segment: number): Record<string, number> {
  const a: Record<string, number> = {};
  prospects.forEach((p, i) => {
    const seg = segment < 0 || p.segment === segment;
    if (!seg) return;
    if ((stage[i] === 0 && p.coverage && p.consent && p.careDue) || stage[i] === 1) a[p.specialty] = (a[p.specialty] || 0) + 1;
  });
  return a;
}

/** Auto-balance (and presets): fill unlocked rows by capacity, converted supply and residual gap. */
export function mix(m: PlanningModel, stock: Record<string, number>, conversionPct: number, f = 1, pin?: { locks: Record<string, boolean>; current: Record<string, number> }) {
  const t: Record<string, number> = {};
  let gap = m.gap * f;
  const opts = positiveOptions(m);
  if (pin) for (const o of opts) if (pin.locks[o.name]) { t[o.name] = pin.current[o.name] || 0; gap -= t[o.name] * o.net; }
  for (const o of opts)
    if (!(o.name in t)) {
      t[o.name] = Math.max(0, Math.min(o.capacity, Math.floor(((stock[o.name] || 0) * conversionPct) / 100), Math.ceil(gap / o.net)));
      gap -= t[o.name] * o.net;
    }
  return t;
}

export interface Assessment {
  n: number;
  gross: number;
  calls: number;
  missing: number;
  overCapacity: number;
  cost: number;
  net: number;
  prob: number;
  remaining: number;
  util: number | null;
  rows: { name: string; target: number; contacts: number; usable: number; short: number; over: number }[];
}

export function assess(m: PlanningModel, t: Record<string, number>, stock: Record<string, number>, conversionPct: number, unitCost: number, trials: number): Assessment {
  let n = 0, gross = 0, calls = 0, missing = 0, cap = 0;
  const rows: Assessment["rows"] = [], sim: { o: (typeof m.options)[number]; v: number; use: number }[] = [];
  for (const o of positiveOptions(m)) {
    const v = t[o.name] || 0, c = Math.ceil((v * 100) / conversionPct), use = Math.min(c, stock[o.name] || 0);
    n += v; gross += v * o.net; calls += use; missing += c - use; cap += Math.max(0, v - o.capacity);
    rows.push({ name: o.name, target: v, contacts: c, usable: use, short: c - use, over: Math.max(0, v - o.capacity) });
    sim.push({ o, v, use });
  }
  let wins = 0;
  for (let i = 0; i < trials; i++) {
    let gain = 0;
    for (const { o, v, use } of sim) {
      const r = rnd(900 + i * 17 + o.k), b = rnd(650 + i * 13 + o.k);
      gain += Math.min(v, Math.floor(((use * conversionPct) / 100) * (0.7 + 0.6 * r)), Math.round(o.capacity * (0.8 + 0.4 * b))) * o.net;
    }
    if (gain >= m.gap) wins++;
  }
  const denom = (m.forecastN + n) * m.L;
  return {
    n, gross, calls, missing, overCapacity: cap, cost: calls * unitCost, net: Math.min(m.gap, gross) - calls * unitCost,
    prob: trials > 0 ? wins / trials : 0, remaining: Math.max(0, m.gap - gross),
    util: denom > 0 ? (m.forecastC + m.L * n - gross) / denom : null, rows,
  };
}

export const PRESETS: { name: string; f: number }[] = [
  { name: "Conservative", f: 0.75 },
  { name: "Balanced", f: 1 },
  { name: "Stretch", f: 1.18 },
];

/** Early warning: the required pace today versus after one day of delay (V7). */
export function costOfDelay(m: PlanningModel, capacitySharePct: number) {
  const t = m.plan.reduce((a, p) => a + p.n, 0);
  const after = positiveOptions(m).reduce((a, o) => a + Math.floor(Math.max(0, m.left - 1) * m.rate * o.weight * (capacitySharePct / 100)) * o.net, 0);
  return {
    total: t,
    paceNow: m.left > 0 ? Math.ceil(t / m.left) : null,
    paceAfter: m.left > 1 ? Math.ceil(t / (m.left - 1)) : null,
    extraExposure: Math.max(0, m.gap - after - m.remaining),
  };
}
