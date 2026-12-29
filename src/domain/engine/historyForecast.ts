/**
 * Month-end forecast from the last 3 full months of service lines.
 *
 * Chosen on 29 Dec 2026 by testing every method on September, October and November (each month forecast from the
 * other two, on every day of the month, against its real month-end average):
 *
 *   method                                  OPD & ER    INP      ICU     (mean error of the month-end average)
 *   last 7 days continued                   8.5%        8.8%     4.3%
 *   pace since the 1st continued            9.6%        9.4%     3.1%
 *   OPD & ER: same weekday, last 3 months   4.0%
 *   INP / ICU: pace, history-priced nights              4.7%     3.5%
 *
 * OPD & ER  Each day left is expected to bring what the same weekday brought, near the same date, in the past months
 *           (new patients and charge), scaled by how this month compares with them so far. This keeps two things the
 *           simple paces miss: new patients slow down as the month goes on, and Fridays are quiet.
 * INP, ICU  Nights keep the pace since the 1st (they do not slow down like new patients). Each future night is priced
 *           half at this month's average and half at the average of the past months, because one long stay can move a
 *           month's average a lot.
 *
 * The range is how far this same method was off in the past months, around the same day of the month (80% of the
 * cases fall inside it). It is measured again from the data each time, so it narrows as the month goes on.
 */
import { DIM, weekday } from "../calendar";
import type { LimitGroup, LimitRule } from "../types";
import { determineLimitStatus, figures, type Projection } from "./limits";
import type { RuleIndex } from "./readModel";
import { exclude, splitInpatient, type InpatientLine } from "./serviceLines";

/** One month, day by day (index 1 to days): new counting units (patients, or nights) and charge. */
export interface MonthSeries {
  name: string;
  days: number;
  /** Weekday of a day of this month, 0 = Sunday. */
  wd: (day: number) => number;
  n: number[];
  c: number[];
}

/** The series of a finished month from its lines. `from` is its first day, yyyy-mm-dd. `codes`: excluded codes, lower case. */
export function monthSeries(name: string, from: string, lines: InpatientLine[], group: LimitGroup, codes: Set<string>): MonthSeries {
  const y = +from.slice(0, 4), m = +from.slice(5, 7) - 1, days = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const n = new Array(days + 2).fill(0), c = new Array(days + 2).fill(0);
  const dayOf = (at: string) => +at.slice(8, 10);
  const mine = exclude(lines.filter((l) => l.at.slice(0, 7) === from.slice(0, 7)), codes);
  if (group === "OPD_ER") {
    const first = new Map<string, number>();
    for (const l of mine) {
      const d = dayOf(l.at);
      if (l.patient) { const f = first.get(l.patient); if (f === undefined || d < f) first.set(l.patient, d); }
      c[d] += l.charge;
    }
    first.forEach((d) => n[d]++);
  } else {
    const unit = splitInpatient(mine)[group === "ICU" ? "ICU" : "INP"];
    const nights = new Set<string>();
    for (const l of unit.lines) {
      const d = dayOf((l as InpatientLine).at);
      c[d] += l.charge;
      if (l.night && !nights.has(l.night)) { nights.add(l.night); n[d]++; }
    }
  }
  return { name, days, wd: (d) => new Date(Date.UTC(y, m, d)).getUTCDay(), n, c };
}

const upTo = (a: number[], d: number) => { let s = 0; for (let i = 1; i <= d && i < a.length; i++) s += a[i] || 0; return s; };

/** Month-end units and charge of `cur`, standing on day `d` of `days`, from the months `past`. */
function project(cur: { n: number[]; c: number[]; wd: (d: number) => number }, d: number, days: number, past: MonthSeries[], group: LimitGroup): { N: number; C: number } {
  const N = upTo(cur.n, d), C = upTo(cur.c, d), rem = days - d;
  if (rem <= 0 || !past.length) return { N, C };
  if (group !== "OPD_ER") {
    // Nights at the pace since the 1st, priced half at this month's average and half at the past months' average.
    const pastAvg = past.reduce((t, h) => t + (upTo(h.n, h.days) ? upTo(h.c, h.days) / upTo(h.n, h.days) : 0), 0) / past.length;
    const future = (rem * N) / d, price = N ? 0.5 * (C / N) + 0.5 * pastAvg : pastAvg;
    return { N: N + future, C: C + future * price };
  }
  // OPD & ER: each day left as the same weekday near the same date in the past months, scaled to this month so far.
  const meanN = past.reduce((t, h) => t + upTo(h.n, d), 0) / past.length, meanC = past.reduce((t, h) => t + upTo(h.c, d), 0) / past.length;
  const kN = meanN ? N / meanN : 1, kC = meanC ? C / meanC : 1;
  let fn = 0, fc = 0;
  for (let t = d + 1; t <= days; t++) {
    const w = cur.wd(t);
    let sn = 0, sc = 0, k = 0;
    for (const h of past) for (let t2 = t - 3; t2 <= t + 3; t2++) if (t2 >= 1 && t2 <= h.days && h.wd(t2) === w) { sn += h.n[t2]; sc += h.c[t2]; k++; }
    if (k) { fn += sn / k; fc += sc / k; }
  }
  return { N: N + kN * fn, C: C + kC * fc };
}

/** How far the method was off in the past months around day `d`: the 80th percentile of the relative error of the average. */
function errorBand(d: number, past: MonthSeries[], group: LimitGroup): number | null {
  const errs: number[] = [];
  for (const h of past) {
    const others = past.filter((o) => o !== h), N = upTo(h.n, h.days), real = N ? upTo(h.c, h.days) / N : 0;
    if (!others.length || !real) continue;
    for (let dd = d - 2; dd <= d + 2; dd++) {
      if (dd < 1 || dd >= h.days || !upTo(h.n, dd)) continue;
      const p = project(h, dd, h.days, others, group);
      if (p.N) errs.push(Math.abs(p.C / p.N - real) / real);
    }
  }
  if (!errs.length) return null;
  errs.sort((a, b) => a - b);
  return errs[Math.min(errs.length - 1, Math.floor(0.8 * errs.length))];
}

export interface HistoryProjection extends Projection {
  /** The month-end average range (80% of past cases), and the loss at its two ends. */
  avgLo: number | null;
  avgHi: number | null;
  lossLo: number;
  lossHi: number;
  /** The past months used, oldest first. */
  months: string[];
}

/** The month-end forecast of the selected limit on day `d`, from the past months. Null without past months or data. */
export function historyForecast(x: RuleIndex | undefined, group: LimitGroup, rule: LimitRule, d: number, past: MonthSeries[]): HistoryProjection | null {
  const usable = past.filter((h) => upTo(h.n, h.days) > 0);
  if (!x || !usable.length) return null;
  const cur = { n: x.newN, c: x.charge, wd: weekday };
  const N0 = upTo(cur.n, d), C0 = upTo(cur.c, d);
  if (!(N0 > 0)) return null;
  const rem = DIM - d, p = project(cur, d, DIM, usable, group);
  const nf = p.N - N0, cf = p.C - C0, L = rule.limit;
  const f = figures(p.N, p.C, L);
  const band = rem > 0 ? errorBand(d, usable, group) : 0;
  const avgLo = f.avg == null || band == null ? null : f.avg * (1 - band), avgHi = f.avg == null || band == null ? null : f.avg * (1 + band);
  const lossAt = (a: number | null) => (a == null ? 0 : Math.max(0, (a - L) * p.N));
  return {
    ...f, window: usable.length, rem, newPerDay: rem > 0 ? nf / rem : 0, chargePerDay: rem > 0 ? cf / rem : 0, nFuture: nf, cFuture: cf,
    required: nf > 0 ? (L * p.N - C0) / nf : null, expected: nf > 0 ? cf / nf : null,
    status: determineLimitStatus(p.N, p.C, L, rule, N0),
    avgLo, avgHi, lossLo: lossAt(avgLo), lossHi: lossAt(avgHi), months: usable.map((h) => h.name),
  };
}

/** How the last full month actually ended (newest of `past`), measured against today's limit. For comparison, not a forecast. */
export function lastMonthActual(rule: LimitRule, past: MonthSeries[]): (Projection & { name: string; days: number }) | null {
  const h = [...past].reverse().find((q) => upTo(q.n, q.days) > 0);
  if (!h) return null;
  const N = upTo(h.n, h.days), C = upTo(h.c, h.days), L = rule.limit;
  return {
    ...figures(N, C, L), window: h.days, rem: 0, newPerDay: N / h.days, chargePerDay: C / h.days, nFuture: 0, cFuture: 0,
    required: null, expected: null, status: determineLimitStatus(N, C, L, rule, N), name: h.name, days: h.days,
  };
}
