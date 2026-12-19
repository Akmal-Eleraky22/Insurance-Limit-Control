/**
 * Dotcare code mapping.
 *  - resolve incoming codes to Setup records (exact match, never normalised)
 *  - validate new or edited codes (required, exact, unique)
 *  - the daily unmapped-code check
 */
import { GROUP_LABEL } from "../constants";
import type { Account, CareUnit, ChargeLine, DepartmentMapping, DotcareCodeType, DotcareFeed, LimitGroup, NightStay, Setup } from "../types";

/**
 * The unit of a charge line (17 Dec data model, answer 1). Normally the unit code on the line itself. When Dotcare
 * sends no unit, the charge counts in the unit where the patient slept on the night of its service date: the night
 * stay of the same visit and day. A charge on the discharge day (the day after the last night) goes to the unit of
 * the last night. Otherwise the unit stays empty and the line is left out as unmapped.
 */
export function unitResolver(nights: NightStay[]): (l: Pick<ChargeLine, "unitCode" | "visitId" | "day">) => string {
  const byVisitDay = new Map<string, string>(), last = new Map<string, NightStay>();
  nights.forEach((n) => {
    byVisitDay.set(n.visitId + "|" + n.day, n.unitCode);
    const p = last.get(n.visitId);
    if (!p || n.day > p.day) last.set(n.visitId, n);
  });
  return (l) => {
    if (l.unitCode) return l.unitCode;
    const same = byVisitDay.get(l.visitId + "|" + l.day);
    if (same) return same;
    const p = last.get(l.visitId);
    return p && l.day === p.day + 1 ? p.unitCode : "";
  };
}

export interface CodeOwner {
  type: DotcareCodeType;
  code: string;
  /** Setup record id that holds the code. */
  recordId: string;
  /** Human label of what the code maps to. */
  target: string;
  active: boolean;
}

export interface Resolver {
  account: Map<string, Account>;
  bu: Map<string, string>;
  dept: Map<string, DepartmentMapping>;
  unit: Map<string, { unit: CareUnit; group: LimitGroup }>;
}

/** Exact-match lookups. Inactive mappings are not used to resolve incoming records. */
export function buildResolver(setup: Setup): Resolver {
  const account = new Map<string, Account>();
  setup.accounts.filter(a => a.active && a.dotcareCode).forEach((a) => account.set(a.dotcareCode, a));
  const bu = new Map<string, string>();
  setup.buMappings.filter((m) => m.active).forEach((m) => bu.set(m.dotcareCode, m.businessUnitId));
  const dept = new Map<string, DepartmentMapping>();
  setup.departmentMappings.filter((m) => m.active).forEach((m) => dept.set(m.dotcareCode, m));
  const unit = new Map<string, { unit: CareUnit; group: LimitGroup }>();
  setup.careUnits.filter((u) => u.active).forEach((u) => unit.set(u.dotcareCode, { unit: u, group: u.limitGroup }));
  return { account, bu, dept, unit };
}

/** Every Dotcare code held in Setup, with the record it maps to. */
export function codeRegistry(setup: Setup, names: { bu: (id: string) => string }): CodeOwner[] {
  const out: CodeOwner[] = [];
  setup.accounts.filter((a) => a.dotcareCode).forEach((a) => out.push({ type: "Account", code: a.dotcareCode, recordId: a.id, target: `Account ${a.name}`, active: a.active }));
  setup.buMappings.forEach((m) => out.push({ type: "Business unit", code: m.dotcareCode, recordId: m.id, target: `BU ${names.bu(m.businessUnitId)}`, active: m.active }));
  setup.departmentMappings.forEach((m) =>
    out.push({ type: "Department", code: m.dotcareCode, recordId: m.id, target: `Department ${m.name} · ${GROUP_LABEL[m.limitGroup]}`, active: m.active }),
  );
  setup.careUnits.forEach((u) =>
    out.push({ type: "Care unit", code: u.dotcareCode, recordId: u.id, target: `Unit ${u.name} · ${GROUP_LABEL[u.limitGroup]}`, active: u.active }),
  );
  return out;
}

export interface CodeCheck {
  errors: string[];
  warnings: string[];
  duplicateOf: CodeOwner | null;
}

/**
 * Validate a Dotcare code before saving. The code is stored exactly as typed:
 * nothing is trimmed, upper-cased or generated.
 */
export function validateDotcareCode(
  code: string,
  type: DotcareCodeType,
  registry: CodeOwner[],
  ignoreRecordId: string | null,
): CodeCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!code) errors.push("Enter the Dotcare code. It is required so incoming records can be matched.");
  else {
    if (code !== code.trim())
      errors.push("The code starts or ends with a space. Codes are saved exactly as typed, so remove the space to match Dotcare.");
    if (/\s{2,}/.test(code)) warnings.push("The code contains several spaces in a row. Check that Dotcare uses the same spacing.");
  }
  const pool = registry.filter((r) => r.recordId !== ignoreRecordId || r.type !== type);
  const duplicateOf = code ? pool.find((r) => r.code === code) || null : null;
  if (duplicateOf)
    errors.push(
      `Dotcare code "${code}" is already used by ${duplicateOf.target} (${duplicateOf.type}). Each Dotcare code can map to one Setup record only.`,
    );
  const near = code && !duplicateOf ? pool.find((r) => r.code.toLowerCase() === code.toLowerCase()) : null;
  if (near)
    warnings.push(
      `"${near.code}" (${near.target}) differs only in upper or lower case. Matching is exact, so both will be kept as different codes.`,
    );
  return { errors, warnings, duplicateOf };
}

/* ------------------------------------------------------------------ */
/* Daily unmapped-code check                                            */
/* ------------------------------------------------------------------ */

export interface UnmappedHit {
  visitId: string;
  day: number;
  codeType: DotcareCodeType;
  code: string;
  visitType: string;
  deptCode: string;
  unitCode: string;
  accountCode: string;
  buCode: string;
  lines: number;
  charge: number;
}

export interface UnmappedCode {
  codeType: DotcareCodeType;
  code: string;
  firstDay: number;
  lastDay: number;
  visits: number;
  lines: number;
  charge: number;
  sampleVisits: string[];
  context: string;
  hits: UnmappedHit[];
}

/**
 * For each visit up to `day`, look up its account, BU, department and unit codes (and the unit code
 * of each charge line) in Setup. Anything not found is an unmapped hit. Those visits and lines are
 * left out of every limit calculation until the code is mapped.
 */
export function unmappedCheck(feed: DotcareFeed, setup: Setup, day: number): { hits: UnmappedHit[]; codes: UnmappedCode[] } {
  const r = buildResolver(setup), unitOf = unitResolver(feed.nights);
  const lineAgg = new Map<string, { lines: number; charge: number; units: Set<string> }>();
  feed.lines.forEach((l) => {
    if (l.day > day || l.status === "cancelled" || l.source === "plan") return;
    const a = lineAgg.get(l.visitId) || { lines: 0, charge: 0, units: new Set<string>() };
    a.lines++;
    a.charge += l.amount;
    a.units.add(unitOf(l));
    lineAgg.set(l.visitId, a);
  });
  const hits: UnmappedHit[] = [];
  feed.visits.forEach((v) => {
    if (v.day > day) return;
    const agg = lineAgg.get(v.id) || { lines: 0, charge: 0, units: new Set<string>() };
    const base = { visitId: v.id, day: v.day, visitType: v.type, deptCode: v.deptCode, unitCode: v.unitCode, accountCode: v.accountCode, buCode: v.buCode, lines: agg.lines, charge: agg.charge };
    if (v.accountCode && !r.account.has(v.accountCode)) hits.push({ ...base, codeType: "Account", code: v.accountCode });
    if (!r.bu.has(v.buCode)) hits.push({ ...base, codeType: "Business unit", code: v.buCode });
    if (!r.dept.has(v.deptCode)) hits.push({ ...base, codeType: "Department", code: v.deptCode });
    const units = new Set<string>([v.unitCode, ...agg.units]);
    units.forEach((u) => {
      if (!r.unit.has(u)) hits.push({ ...base, codeType: "Care unit", code: u || "(no unit)", unitCode: u });
    });
  });
  const by = new Map<string, UnmappedCode>();
  hits.forEach((h) => {
    const k = h.codeType + "|" + h.code;
    const c =
      by.get(k) ||
      ({ codeType: h.codeType, code: h.code, firstDay: h.day, lastDay: h.day, visits: 0, lines: 0, charge: 0, sampleVisits: [], context: "", hits: [] } as UnmappedCode);
    c.firstDay = Math.min(c.firstDay, h.day);
    c.lastDay = Math.max(c.lastDay, h.day);
    c.visits++;
    c.lines += h.lines;
    c.charge += h.charge;
    if (c.sampleVisits.length < 3) c.sampleVisits.push(h.visitId);
    c.context = h.codeType === "Care unit" || h.codeType === "Department" ? `Visit type ${h.visitType} · department code ${h.deptCode}` : `Visit type ${h.visitType}`;
    c.hits.push(h);
    by.set(k, c);
  });
  hits.sort((a, b) => b.day - a.day || (a.visitId < b.visitId ? -1 : 1));
  return { hits, codes: [...by.values()].sort((a, b) => b.lastDay - a.lastDay || b.visits - a.visits) };
}
