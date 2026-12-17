/**
 * Full-month stand-in Dotcare feed for December 2026 (seeded, reproducible).
 * Adapted from the prototype generator (section 9.4) and extended for the confirmed rules:
 *   - every charge line carries the Dotcare unit code it belongs to
 *   - INP and ICU nights are separate night-stay records (one per patient per night)
 *   - named test patients: OPD + ER counted once, INP 10,000 over 4 nights, an INP → ICU transfer
 *   - incoming codes that are not in Setup (daily unmapped check)
 * Names, codes, prices and volumes are illustrative only.
 */
import { DIM, pad, weekday } from "../../domain/calendar";
import { rnd, seeded } from "../../domain/random";
import type { Appointment, ChargeLine, DotcareFeed, NightStay, Visit, VisitType } from "../../domain/types";
import { OPD_UNIT } from "./seedSetup";

type Svc = [string, number, number, 1?];
const SP: Record<string, [string[], string[], number, Svc[]]> = {
  Cardiology: [["Dr. Omar Hassan", "Dr. Sara Ali"], ["I10", "I25"], 300, [["ECG", 150, 0.6], ["Echo", 750, 0.3, 1], ["Stress test", 900, 0.16, 1], ["Lipid panel", 200, 0.4]]],
  Dermatology: [["Dr. Ahmed Salem", "Dr. Lina Nasser"], ["L20", "L40"], 250, [["Biopsy", 400, 0.2], ["Phototherapy", 350, 0.2]]],
  ENT: [["Dr. Khaled Amin", "Dr. Mona Adel"], ["H90", "J32"], 250, [["Audiometry", 300, 0.4], ["CT sinus", 900, 0.2, 1], ["Nasal endoscopy", 450, 0.25]]],
  Orthopedics: [["Dr. Youssef Samir", "Dr. Hala Fathy"], ["M17", "M23"], 300, [["X-ray", 250, 0.6], ["MRI knee", 1500, 0.3, 1], ["Physiotherapy evaluation", 400, 0.35]]],
  "Internal Medicine": [["Dr. Karim Said", "Dr. Reem Adel"], ["E11", "K29"], 300, [["CBC", 100, 0.6], ["HbA1c", 150, 0.5], ["Ultrasound", 450, 0.35], ["Endoscopy", 1600, 0.12, 1]]],
  Pediatrics: [["Dr. Amr Saleh", "Dr. Dina Hassan"], ["J06"], 250, [["CBC", 100, 0.4], ["X-ray", 250, 0.2]]],
  Neurology: [["Dr. Sami Nabil", "Dr. Rania Omar"], ["G43", "G54"], 350, [["MRI brain", 1800, 0.4, 1], ["EEG", 600, 0.35]]],
  Urology: [["Dr. Tarek Mahmoud", "Dr. Noor Ibrahim"], ["N39.0"], 300, [["Urine culture", 180, 0.6], ["Ultrasound", 450, 0.5], ["CT abdomen", 1300, 0.18, 1]]],
};
const MIX: [string, number][] = [["Cardiology", 16], ["Dermatology", 14], ["ENT", 12], ["Orthopedics", 14], ["Internal Medicine", 17], ["Pediatrics", 14], ["Neurology", 7], ["Urology", 6]];
const INP_DX = ["J18", "I21", "K35", "S72", "E11"], ICU_DX = ["A41", "I21", "J18"];

export const ACCOUNT_CODES = { Bupa: "ACC-BUPA", Tawuniya: "ACC-TAWN", MedGulf: "ACC-MEDG" } as const;

interface AcctCfg { code: string; vol: { opd: number; er: number; inp: number; icu: number }; mix: Record<string, [number, number]>; icuHot: Record<string, [number, number]> }
const ACCOUNTS: AcctCfg[] = [
  { code: "ACC-BUPA", vol: { opd: 72, er: 24, inp: 54, icu: 10 }, mix: { "BU-01": [1.38, 0.024], "BU-02": [1.3, 0.001] }, icuHot: { "BU-01": [0.1, 0.05], "BU-02": [0.45, 0] } },
  { code: "ACC-TAWN", vol: { opd: 46, er: 15, inp: 34, icu: 6 }, mix: { "BU-01": [0.85, 0], "BU-02": [0.88, 0] }, icuHot: { "BU-01": [0.45, 0], "BU-02": [0.45, 0] } },
  { code: "ACC-MEDG", vol: { opd: 38, er: 13, inp: 28, icu: 6 }, mix: { "BU-01": [0.98, 0.014], "BU-02": [0.9, 0] }, icuHot: { "BU-01": [0.55, 0], "BU-02": [0.5, 0] } },
];

export function generateDemoFeed(): DotcareFeed {
  const R = seeded(20261217);
  const around = (n: number) => Math.max(0, Math.round(n * (0.9 + 0.2 * R())));
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  const spec = () => { let t = R() * 100; for (const [s, w] of MIX) { t -= w; if (t < 0) return s; } return MIX[0][0]; };
  const visits: Visit[] = [], lines: ChargeLine[] = [], nights: NightStay[] = [], appts: Appointment[] = [];
  let ln = 0, vn = 10000, pn = 10000, an = 0, nn = 0;
  const newPid = () => "P-" + ++pn;

  interface O { pid: string; day: number; acct: string; bu: string; dept: string; unit: string; type: VisitType; spec: string; doc: string; dx: string }
  function visit(o: O, services: [string, number, ("base" | number)?, string?][]): Visit {
    const v: Visit = { id: "V-" + ++vn, patientId: o.pid, day: o.day, accountCode: o.acct, buCode: o.bu, deptCode: o.dept, unitCode: o.unit, type: o.type, specialty: o.spec, doctor: o.doc, diagnosis: o.dx };
    visits.push(v);
    services.forEach((s) => {
      let st: ChargeLine["status"] = "active";
      if (s[2] !== "base" && R() < 0.006) st = "cancelled";
      const base = { visitId: v.id, patientId: o.pid, day: o.day, accountCode: o.acct, buCode: o.bu, unitCode: s[3] || o.unit, specialty: o.spec, doctor: o.doc, diagnosis: o.dx, service: s[0], source: "feed" as const };
      lines.push({ id: "L-" + ++ln, ...base, amount: s[1], status: st });
      if (s[2] !== "base" && R() < 0.003) lines.push({ id: "L-" + ++ln, ...base, amount: -Math.round(s[1] / 2), status: "credit" });
    });
    return v;
  }
  const draw = (sp: string, mix: number) => SP[sp][3].filter((s) => R() < s[2] * (s[3] ? mix : 1)).map((s) => [s[0], s[1]] as [string, number]);
  const book = (o: O) => { if (R() < 0.22) appts.push({ id: "B-" + ++an, patientId: o.pid, accountCode: o.acct, buCode: o.bu, unitCode: o.unit, specialty: o.spec, doctor: o.doc, day: o.day, bookedDay: o.day - 3 - Math.floor(R() * 3) }); };

  ACCOUNTS.forEach((A) => {
    const ahjPool: string[] = [];
    ["BU-01", "BU-02"].forEach((bu) => {
      const v = A.vol, cfg = A.mix[bu], pool: string[] = [], plan: Record<number, O[]> = {};
      for (let d = 1; d <= DIM + 5; d++) {
        const wd = weekday(Math.min(d, DIM)), wk = wd === 5 ? 0.55 : wd === 6 ? 0.85 : 1.12, live = d <= DIM;
        const mix = cfg[0] + cfg[1] * Math.min(d, DIM), surge = d === 13 || d === 27 ? 1.45 : 1;
        // OPD new patients
        const nNew = around(v.opd * wk * surge);
        for (let i = 0; i < nNew; i++) {
          const sp = spec();
          const pid = bu === "BU-02" && R() < 0.03 && ahjPool.length ? pick(ahjPool) : newPid();
          // Mock: a new Cardiology clinic code starts arriving on 15 Dec and is not yet in Setup.
          const unit = A.code === "ACC-BUPA" && bu === "BU-01" && sp === "Cardiology" && d >= 15 && R() < 0.18 ? "CARD-OPD-17" : OPD_UNIT[sp];
          const o: O = { pid, day: d, acct: A.code, bu, dept: "OPD", unit, type: "OPD examination", spec: sp, doc: pick(SP[sp][0]), dx: pick(SP[sp][1]) };
          if (live) { visit(o, [[ "Consultation", SP[sp][2], "base"] as [string, number, "base"], ...draw(sp, mix)]); pool.push(pid); if (bu === "BU-01") ahjPool.push(pid); }
          book(o);
          if (live && R() < 0.38) { const rd = d + 3 + Math.floor(R() * 11); (plan[rd] = plan[rd] || []).push(o); }
        }
        // OPD returning visits, sometimes in a second specialty
        (plan[d] || []).forEach((q) => {
          const same = R() >= 0.3, sp2 = same ? q.spec : spec();
          const o2: O = { ...q, day: d, spec: sp2, unit: same ? q.unit : OPD_UNIT[sp2], type: same ? "OPD follow-up" : "OPD examination", doc: same ? q.doc : pick(SP[sp2][0]), dx: same ? q.dx : pick(SP[sp2][1]) };
          if (live) visit(o2, [(same ? ["Follow-up", 200, "base"] : ["Consultation", SP[sp2][2], "base"]) as [string, number, "base"], ...draw(sp2, same ? mix * 0.45 : mix)]);
          book(o2);
        });
        if (!live) continue;
        // ER: same shared limit as OPD; some ER patients are OPD patients of the month (counted once)
        const nEr = around(v.er);
        for (let i = 0; i < nEr; i++) {
          const sp = spec();
          visit({ pid: R() < 0.08 && pool.length ? pick(pool) : newPid(), day: d, acct: A.code, bu, dept: "ER", unit: "ER-01", type: "ER", spec: sp, doc: pick(SP[sp][0]), dx: pick(SP[sp][1]) },
            [["ER consultation", 350, "base"], ...([["ER laboratory panel", 280, 0.6], ["X-ray", 250, 0.4], ["CT scan", 1100, 0.2], ["IV treatment", 320, 0.45]] as [string, number, number][]).filter((s) => R() < s[2]).map((s) => [s[0], s[1]] as [string, number])]);
        }
      }
      // INP and ICU: bed occupancy night by night. Each night = one night-stay record + that night's charge lines.
      (["INP", "ICU"] as const).forEach((dep) => {
        const cap = dep === "INP" ? v.inp : v.icu, occ: ({ pid: string; spec: string; doc: string; dx: string; vid: string } | null)[] = [], hot = A.icuHot[bu];
        for (let d = 1; d <= DIM; d++) {
          for (let bed = 1; bed <= cap; bed++) {
            const unit = dep === "INP" ? (bed <= 20 ? "INP-W1" : bed <= 40 ? "INP-W2" : "INP-W3")
              : A.code === "ACC-BUPA" && bu === "BU-02" && bed > cap - 2 && d >= 16 ? "ICU-03" // mock: a new ICU unit code not yet mapped
              : bed <= 6 ? "ICU-01" : "ICU-02";
            if (!occ[bed] || R() < (dep === "INP" ? 0.24 : 0.16)) {
              const sp = spec();
              let pid = R() < 0.1 && pool.length ? pick(pool) : newPid();
              for (let z = 1; z < bed; z++) if (occ[z] && occ[z]!.pid === pid) pid = newPid();
              occ[bed] = { pid, spec: sp, doc: pick(SP[sp][0]), dx: pick(dep === "INP" ? INP_DX : ICU_DX), vid: "" };
            }
            const q = occ[bed]!, f = dep === "ICU" ? hot[0] + hot[1] * d : 0.45;
            const sv: [string, number][] = dep === "INP"
              ? [["INP room and nursing", 2200], ...([["Medication", 650, 0.9], ["Laboratory", 420, 0.7], ["Imaging", 900, 0.3], ["Operating room", 8500, 0.07]] as [string, number, number][]).filter((s) => R() < s[2]).map((s) => [s[0], s[1]] as [string, number])]
              : [["ICU room and nursing", 4200], ...([["Medication", 900, 0.95], ["Laboratory", 600, 0.9], ["Ventilator support", 1100, 0.55 * f], ["Imaging", 900, 0.45 * f], ["Dialysis session", 1600, 0.28 * f], ["Operating room", 8500, 0.03 * f]] as [string, number, number][]).filter((s) => R() < s[2]).map((s) => [s[0], s[1]] as [string, number])];
            const vv = visit({ pid: q.pid, day: d, acct: A.code, bu, dept: dep, unit, type: dep, spec: q.spec, doc: q.doc, dx: q.dx }, sv.map((s, i) => [s[0], s[1], i === 0 ? "base" : 1] as [string, number, "base" | number]));
            nights.push({ id: "N-" + ++nn, visitId: vv.id, patientId: q.pid, accountCode: A.code, buCode: bu, unitCode: unit, day: d });
          }
        }
      });
    });
  });

  /* ---------- Named test cases (Bupa · AHJ) ---------- */
  const T = (pid: string, day: number, dept: string, unit: string, type: VisitType, sp: string, dx: string, svcs: [string, number][]) =>
    visit({ pid, day, acct: "ACC-BUPA", bu: "BU-01", dept, unit, type, spec: sp, doc: SP[sp] ? SP[sp][0][0] : "Dr. Omar Hassan", dx }, svcs.map((s) => [s[0], s[1], "base"]));
  // P-20001: OPD twice and ER once in December -> one unique patient.
  T("P-20001", 2, "OPD", "OPD-CARD", "OPD examination", "Cardiology", "I10", [["Consultation", 300], ["ECG", 150]]);
  T("P-20001", 9, "OPD", "OPD-CARD", "OPD follow-up", "Cardiology", "I10", [["Follow-up", 200]]);
  T("P-20001", 12, "ER", "ER-01", "ER", "Cardiology", "I10", [["ER consultation", 350], ["ER laboratory panel", 280]]);
  // P-20002: INP, 4 nights, SAR 10,000 in total -> SAR 2,500 per patient-night.
  [3, 4, 5, 6].forEach((d) => {
    const v = T("P-20002", d, "INP", "INP-W1", "INP", "Internal Medicine", "J18", [["INP room and nursing", 2200], ["Medication", 300]]);
    nights.push({ id: "N-" + ++nn, visitId: v.id, patientId: "P-20002", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: "INP-W1", day: d });
  });
  // P-20004: INP -> ICU transfer. Each charge is attributed by the unit code on the line.
  [[8, "INP", "INP-W2", 2400], [9, "INP", "INP-W2", 2600], [10, "ICU", "ICU-02", 7800], [11, "ICU", "ICU-02", 8200], [12, "ICU", "ICU-02", 7400]].forEach(([d, dep, unit, amt]) => {
    const v = T("P-20004", d as number, dep as string, unit as string, dep as VisitType, "Cardiology", "I21", [[dep === "ICU" ? "ICU room and nursing" : "INP room and nursing", (amt as number) - 900], ["Medication", 900]]);
    nights.push({ id: "N-" + ++nn, visitId: v.id, patientId: "P-20004", accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: unit as string, day: d as number });
  });

  /* ---------- Incoming codes not in Setup (daily unmapped check) ---------- */
  const R2 = seeded(77);
  for (let d = 12; d <= DIM; d++)
    for (let i = 0; i < 3 + Math.floor(R2() * 4); i++) {
      const sp = MIX[Math.floor(R2() * MIX.length)][0];
      visit({ pid: newPid(), day: d, acct: "ACC-ALRJ", bu: "BU-01", dept: "OPD", unit: OPD_UNIT[sp], type: "OPD examination", spec: sp, doc: SP[sp][0][0], dx: SP[sp][1][0] }, [["Consultation", SP[sp][2], "base"], ["Laboratory", 180]]);
    }
  for (let d = 17; d <= DIM; d++)
    for (let i = 0; i < 4; i++) visit({ pid: newPid(), day: d, acct: "ACC-TAWN", bu: "BU-07", dept: "OPD", unit: "OPD-ENT", type: "OPD examination", spec: "ENT", doc: "Dr. Khaled Amin", dx: "J32" }, [["Consultation", 250, "base"]]);

  /* ---------- Feed issues for the Data feed counters ---------- */
  const taken = new Set<number>();
  const hit = (n: number, fn: (l: ChargeLine) => void) => { for (let i = 0; i < n;) { const k = Math.floor(R() * lines.length), l = lines[k]; if (taken.has(k) || l.status !== "active" || l.id.startsWith("L-") === false) continue; taken.add(k); fn(l); i++; } };
  hit(9, (l) => (l.doctor = ""));
  hit(14, (l) => (l.diagnosis = ""));
  hit(6, (l) => lines.push({ ...l, id: "L-" + ++ln, accountCode: "" }));
  hit(4, (l) => lines.push({ ...l }));

  // Stand-in eligibility check: about 1 in 7 patients needs a coverage review before a new booking.
  const coverageReview = [...new Set(visits.map((v) => v.patientId))].filter((p) => rnd(+p.replace(/\D/g, "") + 101) <= 0.15);
  return { visits, lines, nights, appointments: appts, coverageReview, maxDay: DIM, backfill: [1, 16] };
}

export const DEMO_SPECIALTIES = MIX.map((m) => m[0]);
export const padId = pad;
