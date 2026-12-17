/**
 * Stand-in Setup. Every code and limit below is an ILLUSTRATIVE mock value, not a production code
 * or a confirmed contract term. Limits must come from configuration once the tables exist.
 */
import { pad } from "../../domain/calendar";
import type { AlertSubscription, BusinessUnit, Department, LimitGroup, LimitRule, Person, Setup } from "../../domain/types";

/** Mock rows standing in for the existing Dataverse `businessunit` table. */
export const MOCK_BUSINESS_UNITS: BusinessUnit[] = [
  { id: "bu-ahj", name: "AHJ", active: true },
  { id: "bu-2", name: "BU 2 (mock)", active: true },
];

/** Mock rows standing in for the existing Departments table. */
export const MOCK_DEPARTMENTS: Department[] = [
  { id: "dep-opd", name: "OPD", active: true },
  { id: "dep-er", name: "ER", active: true },
  { id: "dep-inp", name: "Inpatient (INP)", active: true },
  { id: "dep-icu", name: "Intensive Care (ICU)", active: true },
  { id: "dep-dsu", name: "Day Surgery", active: true },
];

/** Mock people directory standing in for Dataverse system users and their security roles. Names are illustrative. */
export const MOCK_PEOPLE: Person[] = [
  { id: "u-admin", name: "Insurance Admin (test)", role: "admin" },
  { id: "u-ins1", name: "Insurance Analyst A", role: "analyst" },
  { id: "u-ins2", name: "Insurance Analyst B", role: "analyst" },
  { id: "u-coord-ahj", name: "OPD Coordinator AHJ", role: "coord", buId: "bu-ahj" },
  { id: "u-coord-bu2", name: "OPD Coordinator BU 2", role: "coord", buId: "bu-2" },
  { id: "u-mgmt", name: "Management Viewer", role: "mgmt" },
  { id: "u-cc", name: "Contact Center Lead", role: "cc" },
];

export const SPECIALTIES = ["Cardiology", "Dermatology", "ENT", "Orthopedics", "Internal Medicine", "Pediatrics", "Neurology", "Urology"];
export const OPD_UNIT: Record<string, string> = {
  Cardiology: "OPD-CARD", Dermatology: "OPD-DERM", ENT: "OPD-ENT", Orthopedics: "OPD-ORTH",
  "Internal Medicine": "OPD-IM", Pediatrics: "OPD-PED", Neurology: "OPD-NEU", Urology: "OPD-URO", Ophthalmology: "OPD-OPH",
};

export function mkRule(n: number, accountId: string, buId: string, group: LimitGroup, limit: number, o: Partial<LimitRule> = {}): LimitRule {
  return { id: "LR-" + pad(n), accountId, buId, group, metric: group === "OPD_ER" ? "patient" : "night", limit, amber: 95, red: 100, min: 50, rush: 130, from: "2026-12-01", to: "", status: "Active", ...o };
}

export function baseSetup(): Setup {
  const units: [string, string, string][] = [
    ...Object.entries(OPD_UNIT).map(([s, c]) => [c, `${s} clinic`, "dep-opd"] as [string, string, string]),
    ["ER-01", "Emergency", "dep-er"],
    ["INP-W1", "Ward 1", "dep-inp"], ["INP-W2", "Ward 2", "dep-inp"], ["INP-W3", "Ward 3", "dep-inp"],
    ["ICU-01", "ICU 1", "dep-icu"], ["ICU-02", "ICU 2", "dep-icu"],
  ];
  const sub = (n: number, o: Partial<AlertSubscription>): AlertSubscription =>
    ({ id: "SB-" + pad(n), type: "instant", accountId: "All", buId: "All", group: "All", scope: {}, sendWhen: ["warning", "overLimit"], people: [], teamsLink: "", time: "", active: true, fromDay: 1, ...o });
  const subscriptions: AlertSubscription[] = [
    sub(1, { people: ["u-ins1", "u-ins2", "u-admin"], teamsLink: "https://teams.microsoft.com/l/channel/insurance-limit-alerts" }),
    sub(2, { buId: "bu-ahj", people: ["u-coord-ahj"] }),
    sub(3, { buId: "bu-2", people: ["u-coord-bu2"] }),
    sub(4, { sendWhen: ["overLimit"], people: ["u-cc"] }),
    sub(5, { type: "startOfDay", sendWhen: [], time: "07:30", people: ["u-ins1", "u-ins2", "u-coord-ahj", "u-coord-bu2"] }),
    sub(6, { type: "endOfDay", sendWhen: [], time: "20:00", people: ["u-ins1", "u-mgmt"] }),
  ];
  return {
    accounts: [
      { id: "acc-bupa", name: "Bupa", dotcareCode: "ACC-BUPA", active: true, ownerTeam: "Insurance" },
      { id: "acc-tawn", name: "Tawuniya", dotcareCode: "ACC-TAWN", active: true, ownerTeam: "Insurance" },
      { id: "acc-medg", name: "MedGulf", dotcareCode: "ACC-MEDG", active: true, ownerTeam: "Insurance" },
      { id: "acc-gig", name: "GIG", dotcareCode: "ACC-GIG", active: false, ownerTeam: "Insurance" },
    ],
    buMappings: [
      { id: "BM-01", businessUnitId: "bu-ahj", dotcareCode: "BU-01", active: true },
      { id: "BM-02", businessUnitId: "bu-2", dotcareCode: "BU-02", active: true },
    ],
    departmentMappings: [
      { id: "DM-01", departmentId: "dep-opd", dotcareCode: "OPD", limitGroup: "OPD_ER", active: true },
      { id: "DM-02", departmentId: "dep-er", dotcareCode: "ER", limitGroup: "OPD_ER", active: true },
      { id: "DM-03", departmentId: "dep-inp", dotcareCode: "INP", limitGroup: "INP", active: true },
      { id: "DM-04", departmentId: "dep-icu", dotcareCode: "ICU", limitGroup: "ICU", active: true },
    ],
    careUnits: units.map(([code, name, dep], i) => ({ id: "CU-" + pad(i + 1), name, dotcareCode: code, departmentId: dep, active: true })),
    rules: [],
    defaults: { amber: 95, red: 100, min: 50, rush: 130 },
    subscriptions,
    actionTypes: (
      [
        ["Decrease campaign volume", "CRM Campaigns", ["spec", "dx"], "Decrease", 2],
        ["Increase campaign volume", "CRM Campaigns", ["spec", "dx"], "Increase", 2],
        ["Defer clinically flexible repeat bookings to next month", "Contact Center", ["spec"], "Decrease", 1],
        ["Reschedule listed appointments", "Contact Center", ["spec"], "Decrease", 1],
        ["Doctor ordering review", "OPD Coordinators", ["spec", "doc", "dx", "svc"], "Decrease", 3],
        ["Service mix review", "Insurance", ["spec", "doc", "dx", "svc"], "Both", 5],
        ["Other", "Insurance", ["spec", "doc", "dx", "svc"], "Both", 3],
      ] as const
    ).map((a, i) => ({ id: "AT-" + pad(i + 1), name: a[0], owner: a[1], scope: [...a[2]], direction: a[3], dueDays: a[4], segment: a[0] === "Increase campaign volume", active: true })),
    general: {
      levelMin: 10,
      defaultGroup: "OPD_ER",
      startOfDayTime: "07:30",
      endOfDayTime: "20:00",
      chargeBasisConfirmed: false,
      planning: { conversionPct: 25, unitCost: 5, capacitySharePct: 35, trials: 400 },
      forecastMethod: "trailing7",
      patientReference: 1000,
    },
    flagMessages: { green: "No restriction", amber: "Review: consider the booking date", red: "Consider next month for clinically flexible visits", newMonth: "New month", none: "No limit account" },
    duplicateAttempts: [],
  };
}

