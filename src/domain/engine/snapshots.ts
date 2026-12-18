/**
 * SQL / Dataflow snapshots → the engine's read model.
 *
 * Source (Dataverse, loaded once a day by a Dataflow):
 *   Charge Per Unique Patient          one row per DataDate × contractor × department: month-to-date charge and
 *                                      distinct patients, deduplicated in SQL. This is the authoritative KPI.
 *   Charge Per Unique Patient Details  one row per DataDate × contractor × medical department × specialty × doctor ×
 *                                      service. UniquePatient is distinct only within that row.
 *
 * Rules applied here:
 *   - DataDate is an as-of date. The position on day d is the latest snapshot on or before d. Snapshots are never added together.
 *   - The daily arrays the limit maths uses (new patients and charge per day) are the differences between consecutive
 *     snapshots. Days without a snapshot (before the first one, or a day the Dataflow did not run) share the
 *     difference evenly, so the month-to-date total on every snapshot day is exactly the SQL figure.
 *   - If a DataDate was loaded more than once, the copy loaded last wins.
 *   - Contractor and department values are matched exactly through the mapping in Setup (account code, department code).
 *     Values that match nothing are listed in the unmapped check and left out.
 *   - The source has no business unit: its figures belong to one pseudo business unit, SOURCE_BU, and are judged
 *     against "All business units" rules.
 *   - INP and ICU need patient-nights, which the source does not provide: such rows are reported, never counted as patients.
 *   - Detail rows are summed for charge only. Patients, average and status are exact only for a single detail row.
 */
import { DIM, iso, isoToDay } from "../calendar";
import { GROUP_UNIT } from "../constants";
import type { BusinessUnit, LimitGroup, Scope, ScopeField, Setup, SnapshotDetailRow, SnapshotSummaryRow } from "../types";
import { buildResolver, type UnmappedCode } from "./mapping";
import { ruleKey, type ReadModel, type RuleIndex, type VT } from "./readModel";

/** The source has no business-unit column, so its figures belong to this pseudo business unit. */
export const SOURCE_BU: BusinessUnit = { id: "bu-source", name: "All hospitals", active: true };

/** Scope values for doctors and services carry the source key, with a prefix so the two never collide. */
export const doctorValue = (key: string) => `DR-${key}`;
export const serviceValue = (id: string) => `SV-${id}`;

/**
 * DataDate as yyyy-mm-dd. The column is a date shown in the user's time zone, so Dataverse may return midnight
 * shifted by the time-zone offset (for example 2026-12-15T21:00:00Z for 16 Dec in KSA). Rounding to the nearest
 * UTC midnight gives the intended date for any offset up to ±12 hours.
 */
/**
 * A Dataverse number as the host returns it. Decimal and whole-number columns can arrive as numbers or as text
 * (the generated schema types them as strings), e.g. 1091943, "1091943.00" or "1,091,943". Anything else is 0.
 */
export function toNumber(v: unknown): number {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const t = v.trim().replace(/,/g, "");
    if (!t || !/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return 0;
    return Number(t);
  }
  return 0;
}

export function normalizeDataDate(v: string | null | undefined): string | null {
  if (!v) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  return new Date(t + 12 * 3600e3).toISOString().slice(0, 10);
}

const inMonth = (d: string) => d >= iso(1) && d <= iso(DIM);
const latestFirst = (a: { createdOn: string }, b: { createdOn: string }) => (a.createdOn < b.createdOn ? 1 : a.createdOn > b.createdOn ? -1 : 0);

/** Keep one row per grain (the latest load). Returns the rows kept and how many older copies were dropped. */
function dedupe<T extends { createdOn: string }>(rows: T[], grain: (r: T) => string): { kept: T[]; duplicates: number } {
  const by = new Map<string, T>();
  let duplicates = 0;
  rows.slice().sort(latestFirst).forEach((r) => {
    const k = grain(r);
    if (by.has(k)) duplicates++;
    else by.set(k, r);
  });
  return { kept: [...by.values()], duplicates };
}

export interface SnapshotInfo {
  /** DataDates in the month with at least one summary row, ascending. */
  dates: string[];
  /** Days of the month that have a snapshot. */
  snapshotDays: number[];
  /** Latest day with a snapshot (the newest month-to-date position). 0 when there is none. */
  maxDay: number;
  summaryRows: number;
  /** Older copies of a DataDate that were loaded more than once and ignored. */
  duplicates: number;
  /** Rows for limit groups counted per patient-night: the source has no patient-nights, so they are not used. */
  unsupported: { department: string; group: LimitGroup; rows: number }[];
  /** Two or more source departments counted in the same limit group on the same day (patients may then count twice). */
  merged: string[];
  unmapped: UnmappedCode[];
}

interface Point { N: number; C: number }

/** Add an unmapped value to a list of codes (one entry per code type and value). */
function noteUnmapped(by: Map<string, UnmappedCode>, codeType: UnmappedCode["codeType"], code: string, day: number, charge: number, context: string) {
  const k = codeType + "|" + code;
  const c = by.get(k) || ({ codeType, code, firstDay: day, lastDay: day, visits: 0, lines: 0, charge: 0, sampleVisits: [], context, hits: [] } as UnmappedCode);
  c.firstDay = Math.min(c.firstDay, day);
  if (day >= c.lastDay) { c.lastDay = day; c.charge = charge; }
  c.visits++;
  by.set(k, c);
}

/**
 * Turn cumulative points (by day) into the per-day arrays of a rule index.
 * Patients are spread as whole numbers so the running total on every snapshot day equals the SQL figure.
 */
function seriesFromPoints(points: Map<number, Point>): { newN: number[]; charge: number[] } {
  const newN = new Array(DIM + 1).fill(0), charge = new Array(DIM + 1).fill(0);
  let prevDay = 0, prev: Point = { N: 0, C: 0 };
  [...points.keys()].sort((a, b) => a - b).forEach((s) => {
    const p = points.get(s)!, span = s - prevDay;
    for (let d = prevDay + 1; d <= s; d++) {
      const f0 = (d - 1 - prevDay) / span, f1 = (d - prevDay) / span;
      newN[d] = Math.round(prev.N + (p.N - prev.N) * f1) - Math.round(prev.N + (p.N - prev.N) * f0);
      charge[d] = (p.C - prev.C) / span;
    }
    prevDay = s;
    prev = p;
  });
  return { newN, charge };
}

/** Build the read model from the summary snapshots of the month. */
export function buildSnapshotModel(summary: SnapshotSummaryRow[], setup: Setup, sourceBuId = SOURCE_BU.id): { model: ReadModel; info: SnapshotInfo } {
  const r = buildResolver(setup);
  const month = summary.filter((s) => inMonth(s.dataDate));
  const { kept, duplicates } = dedupe(month, (s) => `${s.dataDate}|${s.contractor}|${s.department}`);
  const unmapped = new Map<string, UnmappedCode>();
  const unsupported = new Map<string, { department: string; group: LimitGroup; rows: number }>();
  const points = new Map<string, { accountId: string; group: LimitGroup; byDay: Map<number, Point>; depts: Map<number, Set<string>> }>();
  const dates = new Set<string>();
  kept.forEach((s) => {
    const day = isoToDay(s.dataDate);
    dates.add(s.dataDate);
    const acct = r.account.get(s.contractor), dm = r.dept.get(s.department);
    if (!acct) noteUnmapped(unmapped, "Account", s.contractor, day, s.charge, `Contractor in Charge Per Unique Patient · department ${s.department}`);
    if (!dm) noteUnmapped(unmapped, "Department", s.department, day, s.charge, `Department in Charge Per Unique Patient · contractor ${s.contractor}`);
    if (!acct || !dm) return;
    const group = dm.limitGroup;
    if (GROUP_UNIT[group] === "night") {
      const u = unsupported.get(s.department) || { department: s.department, group, rows: 0 };
      u.rows++;
      unsupported.set(s.department, u);
      return;
    }
    const k = ruleKey(acct.id, sourceBuId, group);
    const e = points.get(k) || { accountId: acct.id, group, byDay: new Map(), depts: new Map() };
    const p = e.byDay.get(day) || { N: 0, C: 0 };
    p.N += s.uniquePatients;
    p.C += s.charge;
    e.byDay.set(day, p);
    const ds = e.depts.get(day) || new Set<string>();
    ds.add(s.department);
    e.depts.set(day, ds);
    points.set(k, e);
  });
  const idx = new Map<string, RuleIndex>();
  const merged: string[] = [];
  const zero = () => new Array(DIM + 1).fill(0);
  points.forEach((e, k) => {
    const { newN, charge } = seriesFromPoints(e.byDay);
    e.depts.forEach((ds) => { if (ds.size > 1) merged.push(`${[...ds].join(" + ")} (${e.group})`); });
    idx.set(k, {
      key: k, accountId: e.accountId, buId: sourceBuId, group: e.group, closed: false, lines: [], first: {},
      newN, dayN: newN.map((n) => Math.max(0, n)), charge, newC: charge.slice(), retC: zero(),
      newNB: newN.slice(), newCB: charge.slice(), retCB: zero(), nights: [],
    });
  });
  const sortedDates = [...dates].sort();
  const snapshotDays = sortedDates.map(isoToDay);
  return {
    model: {
      idx,
      quality: { total: 0, noAccount: 0, noDoctor: 0, noDiagnosis: 0, negative: 0, duplicate: duplicates, cancelled: 0, credit: 0, unmappedLines: 0, unmappedCharge: 0 },
      visits: new Map(),
    },
    info: {
      dates: sortedDates, snapshotDays, maxDay: snapshotDays.length ? snapshotDays[snapshotDays.length - 1] : 0,
      summaryRows: kept.length, duplicates, unsupported: [...unsupported.values()], merged: [...new Set(merged)],
      unmapped: [...unmapped.values()],
    },
  };
}

/** The DataDate whose details describe day `day`: the latest snapshot on or before it. */
export function snapshotDateOn(info: Pick<SnapshotInfo, "dates">, day: number): string | null {
  const d = iso(day);
  let best: string | null = null;
  info.dates.forEach((x) => { if (x <= d) best = x; });
  return best;
}

/* ------------------------------------------------------------------ */
/* Details (drill-down)                                                 */
/* ------------------------------------------------------------------ */

export interface DetailLine {
  id: string;
  accountId: string;
  group: LimitGroup;
  /** "R" for the ER medical department, "E" for outpatient. */
  vt: VT;
  medicalDepartment: string;
  spec: string;
  /** Scope values: doctorValue(key) and serviceValue(id). */
  doc: string;
  svc: string;
  charge: number;
  /** Distinct patients within this row only. */
  n: number;
}

/** "ER" in the source's medical department is the ER part of OPD & ER; every other mapped value is outpatient. */
export const vtOfMedicalDepartment = (v: string): VT => (v.trim().toUpperCase() === "ER" ? "R" : "E");

/** Rows written by one Dataflow run arrive within minutes; separate runs are hours apart. */
export const LOAD_GAP_MINUTES = 60;

/**
 * Keep only the latest load of each DataDate and contractor.
 * The details are NOT unique on contractor, medical department, specialty, doctor and service: the real data has
 * separate rows with the same values (for example two "Examination" rows of one doctor with different charges), so
 * rows cannot be de-duplicated by their values. A reload of a DataDate, though, is a later Dataflow run: its rows
 * are created hours after the earlier copy. Rows are grouped into loads by created-on time (a new load starts after a
 * gap of more than LOAD_GAP_MINUTES) and only the newest load is kept.
 */
export function latestLoad<T extends { dataDate: string; contractor: string; createdOn: string }>(rows: T[]): { kept: T[]; duplicates: number } {
  const by = new Map<string, T[]>();
  rows.forEach((d) => { const k = d.dataDate + "|" + d.contractor; by.set(k, (by.get(k) || []).concat(d)); });
  const kept: T[] = [];
  by.forEach((rs) => {
    const t = (d: T) => Date.parse(d.createdOn) || 0;
    const sorted = rs.slice().sort((a, b) => t(a) - t(b));
    let start = 0;
    for (let i = 1; i < sorted.length; i++) if (t(sorted[i]) - t(sorted[i - 1]) > LOAD_GAP_MINUTES * 60e3) start = i;
    kept.push(...sorted.slice(start));
  });
  return { kept, duplicates: rows.length - kept.length };
}

/**
 * Largest difference between the details and the summary charge that is only rounding: the charge columns hold
 * whole numbers, so each detail row can be off by up to half a unit.
 */
export const roundingTolerance = (detailRows: number) => Math.max(1, detailRows * 0.5);

/** Resolve one DataDate's detail rows through the mapping. Also returns display names for doctor and service values. */
export function resolveDetails(rows: SnapshotDetailRow[], setup: Setup): { lines: DetailLine[]; unmapped: UnmappedCode[]; names: [string, string][]; duplicates: number } {
  const r = buildResolver(setup);
  const { kept, duplicates } = latestLoad(rows);
  const unmapped = new Map<string, UnmappedCode>();
  const names = new Map<string, string>();
  const lines: DetailLine[] = [];
  kept.forEach((d) => {
    const day = isoToDay(d.dataDate);
    const acct = r.account.get(d.contractor), dm = r.dept.get(d.medicalDepartment);
    if (!acct) noteUnmapped(unmapped, "Account", d.contractor, day, d.charge, "Contractor in Charge Per Unique Patient Details");
    if (!dm) noteUnmapped(unmapped, "Department", d.medicalDepartment, day, d.charge, `Medical department in Charge Per Unique Patient Details · contractor ${d.contractor}`);
    if (!acct || !dm || GROUP_UNIT[dm.limitGroup] === "night") return;
    const doc = d.doctorKey ? doctorValue(d.doctorKey) : "", svc = d.serviceId ? serviceValue(d.serviceId) : "";
    if (doc) names.set(doc, d.doctorName || doc);
    if (svc) names.set(svc, d.serviceName || svc);
    lines.push({ id: d.id, accountId: acct.id, group: dm.limitGroup, vt: vtOfMedicalDepartment(d.medicalDepartment), medicalDepartment: d.medicalDepartment, spec: d.specialty || "", doc, svc, charge: d.charge, n: d.uniquePatients });
  });
  // Charge of each unmapped value is the sum over its rows (the details hold many rows per value).
  unmapped.forEach((u) => {
    u.charge = kept.filter((d) => (u.codeType === "Account" ? d.contractor : d.medicalDepartment) === u.code).reduce((a, d) => a + d.charge, 0);
  });
  return { lines, unmapped: [...unmapped.values()], names: [...names.entries()], duplicates };
}

export const DETAIL_FIELDS: ScopeField[] = ["spec", "doc", "svc"];
const fieldOf = (l: DetailLine, f: ScopeField) => (f === "spec" ? l.spec : f === "doc" ? l.doc : f === "svc" ? l.svc : "");

export function filterDetails(lines: DetailLine[], scope: Scope = {}, vt: VT | null = null): DetailLine[] {
  const keys = (Object.keys(scope) as ScopeField[]).filter((k) => scope[k] !== undefined);
  return lines.filter((l) => keys.every((k) => fieldOf(l, k) === scope[k]) && (!vt || l.vt === vt));
}

export interface DetailCutRow {
  v: string;
  /** Sum of the rows' patients. Exact only when `exact` (one source row); otherwise a patient may count more than once. */
  n: number;
  /** Patients used for average, over/under and status: `n` for one source row, otherwise estimatePatients(). */
  est: number;
  rows: number;
  charge: number;
  exact: boolean;
  avg: number | null;
  contribution: number | null;
  share: number | null;
  byVt: { E: number; R: number };
}

/**
 * Estimated distinct patients of several detail rows. The source counts patients per row (doctor × service), so adding
 * rows counts one visit many times (examination, blood count, cannula, …). Instead: per medical department, specialty
 * and doctor take the row with the most patients (usually Examination, which every visit has), then add the doctors up.
 * On the real 17 Dec snapshot this gives 864 for the 795 patients of the summary; the plain sum gives 6,375.
 */
export function estimatePatients(lines: DetailLine[]): number {
  const best = new Map<string, number>();
  lines.forEach((l) => {
    const k = l.vt + "|" + l.spec + "|" + l.doc;
    best.set(k, Math.max(best.get(k) || 0, l.n));
  });
  let n = 0;
  best.forEach((v) => (n += v));
  return n;
}

/**
 * Group detail lines by one field. Charge adds up exactly. Patients are exact for one source row and estimated
 * (estimatePatients) for a group of rows; average and over/under use that number.
 */
export function detailCut(lines: DetailLine[], field: ScopeField, L: number): DetailCutRow[] {
  const g = new Map<string, { n: number; rows: number; charge: number; byVt: { E: number; R: number }; lines: DetailLine[] }>();
  lines.forEach((l) => {
    const v = fieldOf(l, field);
    const r = g.get(v) || { n: 0, rows: 0, charge: 0, byVt: { E: 0, R: 0 }, lines: [] };
    r.n += l.n;
    r.rows++;
    r.charge += l.charge;
    r.byVt[l.vt === "R" ? "R" : "E"] += l.charge;
    r.lines.push(l);
    g.set(v, r);
  });
  const total = lines.reduce((a, l) => a + l.charge, 0);
  return [...g.entries()].map(([v, r]) => {
    const exact = r.rows === 1;
    const est = exact ? r.n : estimatePatients(r.lines);
    return { v, n: r.n, est, rows: r.rows, charge: r.charge, exact, avg: est > 0 ? r.charge / est : null, contribution: r.charge - L * est, share: total ? r.charge / total : null, byVt: r.byVt };
  }).sort((a, b) => b.charge - a.charge || (a.v < b.v ? -1 : 1));
}

export function detailTotals(lines: DetailLine[]) {
  const t = { charge: 0, rows: lines.length, byVt: { E: 0, R: 0 } };
  lines.forEach((l) => { t.charge += l.charge; t.byVt[l.vt === "R" ? "R" : "E"] += l.charge; });
  return t;
}

/** Distinct values of one field (for scope pickers). */
export const detailValues = (lines: DetailLine[], f: ScopeField) => [...new Set(lines.map((l) => fieldOf(l, f)))].filter(Boolean).sort();
