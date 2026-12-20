/**
 * Limit calculations (LIM-R-07, 10, 11, 12, 13). Pure functions: no React, no data access.
 *
 *   Average      = charge ÷ count            (count = unique patients for OPD & ER, patient-nights for INP and ICU)
 *   Ceiling      = count × limit
 *   Utilization  = charge ÷ ceiling
 *   Headroom     = ceiling − charge
 *   Loss         = max(0, charge − ceiling)   (charge above the ceiling, not claimable)
 *   Status       = Over limit if charge ≥ Over-limit-from% × ceiling, Warning if ≥ Warning-from% × ceiling, else Within limit;
 *                  "Not enough data" below the rule minimum.
 */
import { DIM, iso, shortDay } from "../calendar";
import { GROUP_UNIT, RANK } from "../constants";
import type { ForecastMethod, LimitGroup, LimitRule, LimitStatus, Setup } from "../types";
import type { RuleIndex } from "./readModel";

export interface Figures {
  N: number;
  C: number;
  L: number;
  avg: number | null;
  ceiling: number | null;
  headroom: number | null;
  util: number | null;
  loss: number | null;
}

/** OPD + ER average: total OPD and ER charges ÷ unique patients across OPD and ER. */
export function calculateOpdErAverage(totalCharge: number, uniquePatients: number): number | null {
  return uniquePatients > 0 ? totalCharge / uniquePatients : null;
}
/** INP average: total INP-attributed charges ÷ INP patient-nights. */
export function calculateInpAverage(totalCharge: number, patientNights: number): number | null {
  return patientNights > 0 ? totalCharge / patientNights : null;
}
/** ICU average: total ICU-attributed charges ÷ ICU patient-nights. */
export function calculateIcuAverage(totalCharge: number, patientNights: number): number | null {
  return patientNights > 0 ? totalCharge / patientNights : null;
}
export function calculateAverage(group: LimitGroup, charge: number, count: number) {
  return group === "OPD_ER" ? calculateOpdErAverage(charge, count) : group === "INP" ? calculateInpAverage(charge, count) : calculateIcuAverage(charge, count);
}
export function calculateUtilization(charge: number, count: number, limit: number): number | null {
  const ceiling = count * limit;
  return count > 0 && ceiling > 0 ? charge / ceiling : null;
}

export function figures(N: number, C: number, L: number): Figures {
  const ceil = N * L;
  return {
    N, C, L,
    avg: N > 0 ? C / N : null,
    ceiling: N > 0 ? ceil : null,
    headroom: N > 0 ? ceil - C : null,
    util: calculateUtilization(C, N, L),
    loss: N > 0 ? Math.max(0, C - ceil) : null,
  };
}

/** Status against the rule thresholds. `sampleN` is checked against the rule minimum. */
export function determineLimitStatus(N: number, C: number, L: number, rule: Pick<LimitRule, "amber" | "red" | "min">, sampleN: number): LimitStatus {
  if (!(sampleN > 0) || sampleN < rule.min || !(N > 0)) return "nodata";
  const lhs = C * 100, ceil = N * L;
  return lhs >= rule.red * ceil ? "red" : lhs >= rule.amber * ceil ? "amber" : "green";
}

export function worse(a: LimitStatus, b: LimitStatus): LimitStatus {
  return RANK[b] > RANK[a] ? b : a === "nodata" && b !== "nodata" ? b : a;
}

const sum = (arr: number[], a: number, b: number) => {
  let t = 0;
  for (let i = Math.max(a, 0); i <= b; i++) t += arr[i] || 0;
  return t;
};

export interface Projection extends Figures {
  window: number;
  rem: number;
  newPerDay: number;
  chargePerDay: number;
  nFuture: number;
  cFuture: number;
  /** Highest average the remaining count can have and still end within the limit. */
  required: number | null;
  /** Average the remaining count is expected to have at the current pace. */
  expected: number | null;
  status: LimitStatus;
}

/**
 * Month-end forecast. Recovery-plan attendees are left out of the pace so the plan does not inflate it.
 *   trailing7    continue the pace of the last 7 days (fewer early in the month): new units and charge per day
 *   monthToDate  Synapse V7: future = round(month-to-date new units per day x days left),
 *                future charge = future x month-to-date average per unit
 */
export function forecastLimitStatus(x: RuleIndex | undefined, rule: LimitRule, d: number, N: number, C: number, method: ForecastMethod = "trailing7"): Projection | null {
  if (!x || !(N > 0)) return null;
  const rem = DIM - d;
  let w: number, nRate: number, cRate: number, nf: number, cf: number;
  if (method === "monthToDate") {
    w = d;
    const baseN = sum(x.newNB, 1, d), baseC = sum(x.newCB, 1, d) + sum(x.retCB, 1, d);
    nRate = baseN / d;
    nf = Math.round(rem * nRate + 1e-9);
    cf = baseN > 0 ? nf * (baseC / baseN) : 0;
    cRate = rem > 0 ? cf / rem : 0;
  } else if (x.snaps) {
    // SQL snapshots: the pace is the difference between the latest snapshot and the earliest one in the 7 days before it.
    // With no earlier snapshot in those days there is no recent pace to continue.
    const from = x.snaps.find((s) => s >= d - 7 && s < d);
    if (from == null) return null;
    w = d - from;
    nRate = sum(x.newNB, from + 1, d) / w;
    cRate = (sum(x.newCB, from + 1, d) + sum(x.retCB, from + 1, d)) / w;
    nf = Math.round(rem * nRate + 1e-9);
    cf = rem * cRate;
  } else {
    w = Math.min(7, d);
    nRate = sum(x.newNB, d - w + 1, d) / w;
    cRate = (sum(x.newCB, d - w + 1, d) + sum(x.retCB, d - w + 1, d)) / w;
    nf = Math.round(rem * nRate + 1e-9);
    cf = rem * cRate;
  }
  const f = figures(N + nf, C + cf, rule.limit);
  return {
    ...f, window: w, rem, newPerDay: nRate, chargePerDay: cRate, nFuture: nf, cFuture: cf,
    required: nf > 0 ? (rule.limit * (N + nf) - C) / nf : null,
    expected: nf > 0 ? cf / nf : null,
    status: determineLimitStatus(N + nf, C + cf, rule.limit, rule, N),
  };
}

/** Which pace the month-end status comes from: the worse of the two, or "both" when they give the same status. */
export type ForecastBasis = "last7" | "since1" | "both";
/** "Based on the last 7 days", "Based on the pace since 1 Dec" (the first day of the month), "Both paces agree". */
export const basisLabel = (b: ForecastBasis) => (b === "last7" ? "Based on the last 7 days" : b === "since1" ? `Based on the pace since ${shortDay(1)}` : "Both paces agree");

/** The worse of two forecasts: higher status first, then the higher month-end average. */
function worseForecast(a: Projection | null, b: Projection | null): { proj: Projection | null; basis: ForecastBasis | null } {
  if (!a || !b) return { proj: a || b, basis: a ? "last7" : b ? "since1" : null };
  if (a.status === b.status) return { proj: (b.avg ?? 0) > (a.avg ?? 0) ? b : a, basis: "both" };
  return RANK[b.status] > RANK[a.status] ? { proj: b, basis: "since1" } : { proj: a, basis: "last7" };
}

export interface Evaluation extends Figures {
  status: LimitStatus;
  /** The month-end forecast the status uses: the worse of the two paces. */
  proj: Projection | null;
  projStatus: LimitStatus;
  /** The pace of the last 7 days (fewer early in the month), continued to month-end. */
  last7: Projection | null;
  /** The pace since the 1st of the month, continued to month-end. */
  since1: Projection | null;
  basis: ForecastBasis | null;
  newCharge: number;
  retCharge: number;
  group: LimitGroup;
}

/**
 * Month-to-date figures, status and forecast of one rule as of day `d`. Both paces are forecast (the last 7 days and since the
 * 1st); the forecast status is the worse of the two, and `basis` says which one. The method argument is kept for callers and ignored.
 */
export function evaluate(x: RuleIndex | undefined, rule: LimitRule, d: number, _method?: ForecastMethod): Evaluation {
  const N = x ? sum(x.newN, 1, d) : 0, C = x ? sum(x.charge, 1, d) : 0;
  const f = figures(N, C, rule.limit);
  const last7 = forecastLimitStatus(x, rule, d, N, C, "trailing7"), since1 = forecastLimitStatus(x, rule, d, N, C, "monthToDate");
  const { proj, basis } = worseForecast(last7, since1);
  return {
    ...f, last7, since1, basis,
    group: x ? x.group : (rule.group as LimitGroup),
    status: determineLimitStatus(N, C, rule.limit, rule, N),
    proj,
    projStatus: proj ? proj.status : "nodata",
    newCharge: x ? sum(x.newC, 1, d) : 0,
    retCharge: x ? sum(x.retC, 1, d) : 0,
  };
}

export interface DayRow {
  day: number;
  n: number;
  newN: number;
  charge: number;
  avg: number | null;
  cum: number | null;
  trailing: number | null;
  rush: boolean;
  ratio: number | null;
  /** False when the day has no real daily figure (SQL snapshots: no snapshot on the day or the day before). */
  known: boolean;
  /** SQL snapshots: the day has a snapshot (the running average is exact on it). */
  snap: boolean;
}

/** Day-by-day figures with rush days (LIM-R-13): volume above rush% of the 7 days before. */
export function dayRows(x: RuleIndex | undefined, rule: LimitRule | null, d: number): DayRow[] {
  const out: DayRow[] = [];
  let cn = 0, cc = 0;
  const snaps = x?.snaps ? new Set(x.snaps) : null;
  const known = (i: number) => !snaps || (snaps.has(i) && snaps.has(i - 1));
  for (let i = 1; i <= d; i++) {
    const ok = known(i), n = x && ok ? x.dayN[i] : 0, c = x && ok ? x.charge[i] : 0;
    cn += x ? x.newN[i] : 0;
    cc += x ? x.charge[i] : 0;
    // Busy day: against the known days among the 7 before.
    const prev = Array.from({ length: Math.min(7, i - 1) }, (_, j) => i - 1 - j).filter(known);
    const t = ok && prev.length && x ? prev.reduce((a, j) => a + x.dayN[j], 0) / prev.length : null;
    const exact = !snaps || snaps.has(i);
    out.push({ day: i, n, newN: x && ok ? x.newN[i] : 0, charge: c, avg: ok && n ? c / n : null, cum: exact && cn ? cc / cn : null, trailing: t, rush: !!(t && rule && n * 100 > rule.rush * t), ratio: t ? n / t : null, known: ok, snap: !!snaps?.has(i) });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Rule lookups (LIM-R-01, 18)                                          */
/* ------------------------------------------------------------------ */

export function ruleOn(setup: Setup, accountId: string, buId: string, group: LimitGroup, isoDate: string): LimitRule | null {
  const a = setup.accounts.find((x) => x.id === accountId);
  if (!a || !a.active) return null;
  const live = (r: LimitRule, bu: string) => r.status === "Active" && r.accountId === accountId && r.buId === bu && r.group === group && r.from <= isoDate && (!r.to || isoDate <= r.to);
  // A rule for this business unit wins over an "All business units" rule.
  return setup.rules.find((r) => live(r, buId)) || setup.rules.find((r) => live(r, "All")) || null;
}
export const ruleOnDay = (setup: Setup, accountId: string, buId: string, group: LimitGroup, day: number) => ruleOn(setup, accountId, buId, group, iso(day));

/**
 * An active rule that covers some of the same dates for the same account and limit group, or null.
 * Business units: two rules for the same BU overlap, and so do an ALL rule and a rule for one BU (an ALL rule means
 * any business unit, so it may not run alongside a specific-BU rule). Two different specific BUs do not.
 */
export function overlap(setup: Setup, r: LimitRule, ignoreId?: string): LimitRule | null {
  if (r.status !== "Active") return null;
  return (
    setup.rules.find(
      (o) => o.id !== ignoreId && o.status === "Active" && o.accountId === r.accountId && o.group === r.group &&
        (o.buId === r.buId || o.buId === "All" || r.buId === "All") &&
        o.from <= (r.to || "9999-12-31") && r.from <= (o.to || "9999-12-31"),
    ) || null
  );
}

export const metricOf = (g: LimitGroup) => GROUP_UNIT[g];

/**
 * Cumulative charge and ceiling per day up to `d`, then the forecast continuation to month-end
 * (used by the charge-against-ceiling chart). Ceiling = count to date × limit.
 */
export function ceilingSeries(x: RuleIndex | undefined, L: number, d: number, proj: Projection | null) {
  // ok: the day has a real month-to-date figure (always, except SQL snapshot days without a snapshot).
  const actual: { c: number; cap: number; ok?: boolean }[] = [];
  const snaps = x?.snaps ? new Set(x.snaps) : null;
  let n = 0, ch = 0;
  for (let i = 1; i <= d; i++) {
    n += x?.newN[i] || 0;
    ch += x?.charge[i] || 0;
    actual.push({ c: ch, cap: n * L, ok: !snaps || snaps.has(i) || i === d });
  }
  const forecast = proj && proj.rem > 0
    ? Array.from({ length: proj.rem }, (_, i) => ({ c: ch + ((i + 1) / proj.rem) * proj.cFuture, cap: (n + Math.round(((i + 1) / proj.rem) * proj.nFuture)) * L }))
    : [];
  return { actual, forecast };
}
