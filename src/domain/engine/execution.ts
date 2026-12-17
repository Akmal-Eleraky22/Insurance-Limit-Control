/**
 * Simulated execution of approved recovery plans (Synapse V7), replayed up to the as-of day.
 * No messages are sent and no real appointments are created. Attendees become stand-in visits
 * so the monitoring figures show the effect of the plan (closed loop).
 *
 * Prospect stages: 0 available, 1 assigned, 2 contacted, 3 interested, 4 booked, 5 attended, 6 eligible unique.
 */
import { DIM } from "../calendar";
import { rnd } from "../random";
import type { PlanVersion, Prospect } from "../types";

export interface Attendee {
  prospectId: number;
  index: number;
  day: number;
  version: number;
  specialty: string;
  amount: number;
}

export interface ExecutionResult {
  stage: Uint8Array;
  version: Uint8Array;
  processDay: Int16Array;
  attendees: Attendee[];
  /** Outstanding approved targets after the last processed day. */
  committed: Record<string, number>;
  /** Snapshot of the last approval (baseline for "achieved since approval"). */
  baseline: Record<string, number>;
  assignedByVersion: Record<number, number>;
  log: { day: number; text: string }[];
  /** Price in effect for each assigned prospect (for actual cost). */
  priceOf: Float32Array;
  activeVersions: PlanVersion[];
}

export function simulateExecution(versions: PlanVersion[], prospects: Prospect[], asof: number): ExecutionResult {
  const N = prospects.length;
  const res: ExecutionResult = {
    stage: new Uint8Array(N), version: new Uint8Array(N), processDay: new Int16Array(N), attendees: [], committed: {}, baseline: {},
    assignedByVersion: {}, log: [], priceOf: new Float32Array(N), activeVersions: [],
  };
  const vs = versions.filter((v) => v.day <= asof && v.day < DIM).sort((a, b) => a.day - b.day || a.no - b.no);
  res.activeVersions = vs;
  if (!vs.length) return res;
  const specIndex: Record<string, number> = {};
  let active = null as PlanVersion | null;
  for (let d = vs[0].day; d <= asof; d++) {
    // 1. Process today's batch under the active version.
    const av = active as PlanVersion | null;
    if (av && d > av.day) {
      const p = av.rate / 100;
      Object.keys(av.specs).forEach((spec, si) => {
        if (specIndex[spec] === undefined) specIndex[spec] = si;
        const limit = Math.round(av.specs[spec].slotRate * (0.8 + 0.4 * rnd(d * 91 + specIndex[spec])));
        let n = 0, batch = 0;
        for (let i = 0; i < N; i++) {
          if (res.stage[i] !== 1 || res.processDay[i] !== d || prospects[i].specialty !== spec) continue;
          batch++;
          const r = rnd(200000 + prospects[i].id);
          res.stage[i] = r < p ? 5 : r < p + (1 - p) * 0.08 ? 5 : r < p + (1 - p) * 0.22 ? 4 : r < p + (1 - p) * 0.5 ? 3 : 2;
          if (r < p && n < limit && n < (res.committed[spec] || 0)) {
            res.stage[i] = 6;
            n++;
            const avg = av.specs[spec].avg;
            res.attendees.push({ prospectId: prospects[i].id, index: i, day: d, version: res.version[i], specialty: spec, amount: Math.round(avg * (0.55 + rnd(prospects[i].id + 900) * 0.9)) });
          }
        }
        res.committed[spec] = Math.max(0, (res.committed[spec] || 0) - n);
        if (batch) res.log.push({ day: d, text: `${spec} · ${batch} contacted · ${n} eligible unique attended` });
      });
    }
    // 2. Approvals made today take effect from tomorrow.
    for (const v of vs.filter((q) => q.day === d)) {
      for (let i = 0; i < N; i++) if (res.stage[i] === 1) res.stage[i] = 0; // unprocessed assignments return to the pool
      res.committed = { ...v.targets };
      res.baseline = { ...v.targets };
      const left = DIM - d;
      let assigned = 0;
      Object.keys(v.targets).forEach((spec) => {
        const need = Math.ceil(((v.targets[spec] || 0) * 100) / v.rate);
        if (!need) return;
        const pool: number[] = [];
        for (let i = 0; i < N && pool.length < need; i++) {
          const q = prospects[i];
          if (res.stage[i] === 0 && q.specialty === spec && q.coverage && q.consent && q.careDue && (v.segment < 0 || q.segment === v.segment)) pool.push(i);
        }
        pool.forEach((i, j) => {
          res.stage[i] = 1;
          res.processDay[i] = d + 1 + Math.floor((j * left) / pool.length);
          res.version[i] = v.no;
          res.priceOf[i] = v.price;
        });
        assigned += pool.length;
      });
      res.assignedByVersion[v.no] = assigned;
      res.log.push({ day: d, text: `Plan v${v.no} approved by ${v.by}: ${v.count} patients, ${assigned} prospects assigned` });
      active = v;
    }
  }
  return res;
}

/** Stage counts for the funnel. Each later stage also counts toward all earlier ones. */
export function funnel(stage: Uint8Array, filter?: (i: number) => boolean): number[] {
  const counts = [0, 0, 0, 0, 0, 0];
  for (let i = 0; i < stage.length; i++) {
    if (!stage[i] || (filter && !filter(i))) continue;
    for (let s = 0; s < 6; s++) if (stage[i] > s) counts[s]++;
  }
  return counts;
}
