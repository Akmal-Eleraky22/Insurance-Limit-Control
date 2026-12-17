/**
 * Teaching scenarios: small datasets whose results can be checked by hand.
 *
 * T1 · OPD & ER (shared limit, unique patients)
 *   P-001 visits OPD on 1 Dec, OPD follow-up on 4 Dec and ER on 5 Dec: ONE unique patient.
 *   Bupa ends above its SAR 1,000 limit; Tawuniya ends below its SAR 1,100 limit.
 *
 * T2 · INP and ICU (own limits, patient-nights)
 *   INP: P-A SAR 10,000 over 4 nights = SAR 2,500 per patient-night (below the SAR 5,000 limit).
 *   ICU: 15 patients × 10 nights = 150 patient-nights, SAR 1,020,000 = SAR 6,800 per night (above SAR 6,500).
 *   P-D moves ICU → INP: each charge counts in the unit on its line.
 */
import type { ChargeLine, DotcareFeed, NightStay, Visit, VisitType } from "../../domain/types";
import { baseSetup, mkRule } from "./seedSetup";

function builder() {
  const visits: Visit[] = [], lines: ChargeLine[] = [], nights: NightStay[] = [];
  let vn = 0, ln = 0, nn = 0;
  const add = (o: { pid: string; day: number; acct?: string; dept: string; unit: string; type: VisitType; spec: string; doc: string; dx: string }, svcs: [string, number][], night = false) => {
    const acct = o.acct || "ACC-BUPA";
    const v: Visit = { id: "V-" + ++vn, patientId: o.pid, day: o.day, accountCode: acct, buCode: "BU-01", deptCode: o.dept, unitCode: o.unit, type: o.type, specialty: o.spec, doctor: o.doc, diagnosis: o.dx };
    visits.push(v);
    svcs.forEach(([s, a]) => lines.push({ id: "L-" + ++ln, visitId: v.id, patientId: o.pid, day: o.day, accountCode: acct, buCode: "BU-01", unitCode: o.unit, specialty: o.spec, doctor: o.doc, diagnosis: o.dx, service: s, amount: a, status: "active", source: "feed" }));
    if (night) nights.push({ id: "N-" + ++nn, visitId: v.id, patientId: o.pid, accountCode: acct, buCode: "BU-01", unitCode: o.unit, day: o.day });
  };
  return { visits, lines, nights, add };
}

export function teachingOpdEr() {
  const b = builder();
  const opd = (day: number, pid: string, spec: string, doc: string, dx: string, unit: string, svcs: [string, number][], acct?: string, type: VisitType = "OPD examination") =>
    b.add({ pid, day, acct, dept: "OPD", unit, type, spec, doc, dx }, svcs);
  // Bupa
  opd(1, "P-001", "Cardiology", "Dr A", "I10", "OPD-CARD", [["Consultation", 300], ["ECG", 150], ["Echo", 750]]);
  opd(1, "P-002", "Cardiology", "Dr A", "E78", "OPD-CARD", [["Consultation", 300], ["Lipid panel", 200]]);
  opd(1, "P-003", "Dermatology", "Dr B", "L20", "OPD-DERM", [["Consultation", 250]]);
  opd(2, "P-004", "ENT", "Dr C", "H90", "OPD-ENT", [["Consultation", 250], ["Audiometry", 300]]);
  opd(2, "P-005", "Orthopedics", "Dr D", "M17", "OPD-ORTH", [["Consultation", 300], ["X-ray", 250], ["MRI knee", 1500]]);
  opd(2, "P-006", "Orthopedics", "Dr D", "M17", "OPD-ORTH", [["Consultation", 300]]);
  opd(3, "P-007", "Internal Medicine", "Dr E", "E11", "OPD-IM", [["Consultation", 300], ["CBC", 100], ["HbA1c", 150], ["Ultrasound", 450]]);
  opd(3, "P-008", "Pediatrics", "Dr F", "J06", "OPD-PED", [["Consultation", 250]]);
  opd(3, "P-009", "Cardiology", "Dr A", "I25", "OPD-CARD", [["Consultation", 300], ["Stress test", 900]]);
  opd(3, "P-010", "Dermatology", "Dr B", "L40", "OPD-DERM", [["Consultation", 250], ["Biopsy", 400]]);
  opd(4, "P-001", "Cardiology", "Dr A", "I10", "OPD-CARD", [["Follow-up", 250]], undefined, "OPD follow-up");
  opd(4, "P-011", "Neurology", "Dr G", "G43", "OPD-NEU", [["Consultation", 350], ["MRI brain", 1800], ["EEG", 600]]);
  opd(4, "P-012", "ENT", "Dr C", "J32", "OPD-ENT", [["Consultation", 250]]);
  opd(5, "P-013", "Neurology", "Dr G", "G54", "OPD-NEU", [["Consultation", 350], ["MRI spine", 1800], ["Nerve conduction", 700]]);
  opd(5, "P-014", "Orthopedics", "Dr D", "M23", "OPD-ORTH", [["Consultation", 300], ["MRI knee", 1500], ["Physiotherapy evaluation", 400]]);
  // ER visits under the same shared limit
  b.add({ pid: "P-001", day: 5, dept: "ER", unit: "ER-01", type: "ER", spec: "Cardiology", doc: "Dr A", dx: "I10" }, [["ER consultation", 350], ["ER laboratory panel", 280]]);
  b.add({ pid: "P-015", day: 5, dept: "ER", unit: "ER-01", type: "ER", spec: "Orthopedics", doc: "Dr D", dx: "S72" }, [["ER consultation", 350], ["X-ray", 250]]);
  // Tawuniya (below its limit)
  const t: [string, number, string, string, [string, number][]][] = [
    ["T-001", 1, "Dermatology", "OPD-DERM", [["Consultation", 250], ["Biopsy", 400]]], ["T-002", 1, "Pediatrics", "OPD-PED", [["Consultation", 250]]],
    ["T-003", 2, "ENT", "OPD-ENT", [["Consultation", 250], ["Audiometry", 300]]], ["T-004", 3, "Internal Medicine", "OPD-IM", [["Consultation", 300], ["CBC", 100]]],
    ["T-005", 4, "Cardiology", "OPD-CARD", [["Consultation", 300], ["ECG", 150]]], ["T-006", 5, "Pediatrics", "OPD-PED", [["Consultation", 250], ["X-ray", 250]]],
  ];
  t.forEach(([pid, day, spec, unit, svcs]) => opd(day, pid, spec, "Dr H", "J06", unit, svcs, "ACC-TAWN"));
  b.add({ pid: "T-002", day: 4, acct: "ACC-TAWN", dept: "ER", unit: "ER-01", type: "ER", spec: "Pediatrics", doc: "Dr H", dx: "J06" }, [["ER consultation", 350]]);
  const setup = baseSetup();
  setup.general.levelMin = 2;
  setup.rules = [mkRule(1, "acc-bupa", "bu-ahj", "OPD_ER", 1000, { amber: 90, min: 5 }), mkRule(2, "acc-tawn", "bu-ahj", "OPD_ER", 1100, { min: 5 })];
  const feed: DotcareFeed = { visits: b.visits, lines: b.lines, nights: b.nights, appointments: [
    { id: "B-1", patientId: "P-001", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: "OPD-CARD", specialty: "Cardiology", doctor: "Dr A", day: 8, bookedDay: 4 },
    { id: "B-2", patientId: "P-020", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: "OPD-DERM", specialty: "Dermatology", doctor: "Dr B", day: 8, bookedDay: 5 },
    { id: "B-3", patientId: "P-011", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: "OPD-NEU", specialty: "Neurology", doctor: "Dr G", day: 9, bookedDay: 5 },
    { id: "B-4", patientId: "P-005", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: "OPD-ORTH", specialty: "Orthopedics", doctor: "Dr D", day: 10, bookedDay: 5 },
  ], coverageReview: [], maxDay: 5, backfill: null };
  return { feed, setup };
}

export function teachingInpIcu() {
  const b = builder();
  const stay = (pid: string, unit: string, dept: "INP" | "ICU", days: number[], svcs: [string, number][], spec = "Internal Medicine", dx = "J18") =>
    days.forEach((d) => b.add({ pid, day: d, dept, unit, type: dept, spec, doc: "Dr E", dx }, svcs, true));
  // INP (limit 5,000 per patient-night)
  stay("P-A", "INP-W1", "INP", [1, 2, 3, 4], [["INP room and nursing", 2200], ["Medication", 300]]); // 4 nights, 10,000
  stay("P-B", "INP-W1", "INP", [2, 3, 4], [["INP room and nursing", 2200], ["Medication", 650], ["Laboratory", 420], ["Imaging", 730]]); // 3 × 4,000
  stay("P-C", "INP-W2", "INP", [5, 6], [["INP room and nursing", 2200], ["Medication", 650], ["Laboratory", 420], ["Imaging", 900], ["Physiotherapy", 1830]]); // 2 × 6,000
  // ICU (limit 6,500 per patient-night): 15 patients × 10 nights × 6,800
  const icu: [string, number][] = [["ICU room and nursing", 4200], ["Medication", 900], ["Laboratory", 600], ["Ventilator support", 1100]];
  for (let p = 1; p <= 14; p++) stay("P-I" + String(p).padStart(2, "0"), p <= 7 ? "ICU-01" : "ICU-02", "ICU", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], icu, "Cardiology", "I21");
  // P-D: ICU for 10 nights, then stepped down to INP for 2 nights (unit on each line decides where it counts)
  stay("P-D", "ICU-02", "ICU", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], icu, "Cardiology", "I21");
  stay("P-D", "INP-W2", "INP", [11, 12], [["INP room and nursing", 2000]], "Cardiology", "I21");
  const setup = baseSetup();
  setup.general.levelMin = 2;
  setup.general.defaultGroup = "ICU";
  setup.rules = [mkRule(1, "acc-bupa", "bu-ahj", "INP", 5000, { min: 5 }), mkRule(2, "acc-bupa", "bu-ahj", "ICU", 6500, { min: 5 })];
  const feed: DotcareFeed = { visits: b.visits, lines: b.lines, nights: b.nights, appointments: [], coverageReview: [], maxDay: 12, backfill: null };
  return { feed, setup };
}
