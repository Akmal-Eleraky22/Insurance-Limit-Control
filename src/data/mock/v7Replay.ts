/**
 * Synapse V7 replay scenario (Bupa_Synapse_Full_Record_V1-V7, sections 6-7).
 *
 * Rebuilds V7's synthetic OPD month with the same seeded generator, so the opening snapshot on
 * 14 December reproduces the record: 4,890 unique patients, 9,850 visits, SAR 5,047,430 charges,
 * forecast 10,828 patients / SAR 11,176,599.60 / gap SAR 348,599.60 (month-to-date forecast method,
 * fixed capacity weights, 12,000 prospects).
 *
 * Each V7 patient has one specialty, one doctor and one to three visits on the same day; the patient's
 * claim is split into consultation, diagnostics and medication exactly as V7 does, so lines reconcile.
 * All figures are illustrative: they are neither Bupa contract terms nor hospital data.
 */
import { DIM } from "../../domain/calendar";
import { rnd } from "../../domain/random";
import type { Appointment, ChargeLine, DotcareFeed, Prospect, Setup, Visit } from "../../domain/types";
import { baseSetup, mkRule, OPD_UNIT } from "./seedSetup";

export const V7_SPECS = ["Cardiology", "Dermatology", "ENT", "Orthopedics", "Internal Medicine", "Ophthalmology", "Pediatrics", "Neurology"];
const COSTS = [1680, 510, 420, 1450, 940, 650, 560, 1900];
export const V7_WEIGHTS = [0.13, 0.12, 0.12, 0.15, 0.15, 0.11, 0.12, 0.1];
const NAMES = ["Dr. Omar Hassan", "Dr. Sara Ali", "Dr. Ahmed Salem", "Dr. Lina Nasser", "Dr. Khaled Amin", "Dr. Mona Adel", "Dr. Youssef Samir", "Dr. Hala Fathy", "Dr. Karim Said", "Dr. Reem Adel", "Dr. Tarek Mahmoud", "Dr. Noor Ibrahim", "Dr. Amr Saleh", "Dr. Dina Hassan", "Dr. Sami Nabil", "Dr. Rania Omar"];
const DX = ["I10", "L20", "J32", "M17", "E11", "H52", "J06", "G43"];
const SERVICES = ["Consultation", "Diagnostics", "Medication"];
const pid = (id: number) => "P-" + String(id).padStart(5, "0");

/** V7 split(): consultation 18-40% of the claim, diagnostics a share of the rest, medication the balance. */
function split(n: number, id: number) {
  const a = Math.floor(n * (0.18 + 0.22 * rnd(id))), b = Math.floor((n - a) * rnd(id + 118));
  return [a, b, n - a - b];
}

export function generateV7Feed(): DotcareFeed {
  const visits: Visit[] = [], lines: ChargeLine[] = [], appointments: Appointment[] = [], coverageReview: string[] = [];
  let id = 0, vn = 0, ln = 0;
  for (let d = 1; d <= DIM; d++) {
    const n = 330 + (d % 5) * 9;
    for (let j = 0; j < n; j++) {
      id++;
      const r = rnd(id);
      let k = 0, w = V7_WEIGHTS[0];
      while (r > w && k < 7) w += V7_WEIGHTS[++k];
      const nv = 1 + Math.floor(rnd(id + 800) * 3), amount = Math.round(COSTS[k] * (0.55 + rnd(id + 900) * 0.9));
      const doc = NAMES[k * 2 + (rnd(id + 100) > 0.5 ? 1 : 0)], spec = V7_SPECS[k], unit = OPD_UNIT[spec], parts = split(amount, id);
      for (let i = 0; i < nv; i++) {
        const v: Visit = { id: "V-" + ++vn, patientId: pid(id), day: d, accountCode: "ACC-BUPA", buCode: "BU-01", deptCode: "OPD", unitCode: unit, type: i === 0 ? "OPD examination" : "OPD follow-up", specialty: spec, doctor: doc, diagnosis: DX[k] };
        visits.push(v);
        parts.forEach((p, c) => {
          const a = Math.floor(p / nv) + (i < p % nv ? 1 : 0);
          if (a > 0) lines.push({ id: "L-" + ++ln, visitId: v.id, patientId: v.patientId, day: d, accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: unit, specialty: spec, doctor: doc, diagnosis: DX[k], service: SERVICES[c], amount: a, status: "active", source: "feed" });
        });
      }
      // V7 booking check: about 30% already hold a January appointment; about 15% need a coverage review.
      if (rnd(id + 13) > 0.7) appointments.push({ id: "B-" + id, patientId: pid(id), accountCode: "ACC-BUPA", buCode: "BU-01", unitCode: unit, specialty: spec, doctor: doc, day: DIM + 1 + (id % 20), bookedDay: d });
      if (!(rnd(id + 101) > 0.15)) coverageReview.push(pid(id));
    }
  }
  return { visits, lines, nights: [], appointments, coverageReview, maxDay: DIM, backfill: null };
}

export function v7Setup(): Setup {
  const s = baseSetup();
  s.accounts = s.accounts.map((a) => ({ ...a, active: a.id === "acc-bupa" }));
  s.rules = [mkRule(1, "acc-bupa", "bu-ahj", "OPD_ER", 1000)];
  s.general.forecastMethod = "monthToDate";
  s.general.patientReference = 1000;
  s.general.planning = { conversionPct: 25, unitCost: 5, capacitySharePct: 35, trials: 400, capacityWeights: Object.fromEntries(V7_SPECS.map((sp, i) => [sp, V7_WEIGHTS[i]])) };
  return s;
}

/** V7 synthetic CRM pool: 12,000 prospects, specialty by id mod 8, segment by (id div 8) mod 5. */
export function v7Prospects(specialties: string[]): Prospect[] {
  const n = specialties.length || 1;
  return Array.from({ length: 12000 }, (_, i) => ({ id: i + 1, specialty: specialties[i % n], segment: Math.floor(i / n) % 5, coverage: rnd(i + 27) > 0.12, consent: rnd(i + 75) > 0.18, careDue: rnd(i + 97) > 0.16 }));
}

/** V7 portfolio: other insurers are what-if contracts (editable), Bupa follows the forecast. */
export const V7_PORTFOLIO_EXTRAS = [
  { id: "X-1", name: "Tawuniya", N: 8200, C: 7954000, L: 1000 },
  { id: "X-2", name: "MedGulf", N: 6100, C: 6222000, L: 1000 },
  { id: "X-3", name: "GIG", N: 4900, C: 4606000, L: 1000 },
];
