/**
 * Roles and what each can see and do (Phase 1 changes, B7 role table).
 * In production the role comes from the signed-in user's Dataverse security role:
 *   Insurance Admin, Insurance team, OPD Coordinator, Management, Contact Center.
 * On mock data it is chosen in Test tools so every journey can be tested.
 * Items a role may not use are hidden, never shown disabled.
 */
import type { BusinessUnit, RoleKey, ScopeField } from "./types";
import { ROLE_LABEL } from "./constants";

export type ScreenId =
  | "overview" | "status" | "drill" | "alerts"
  | "rules" | "subscriptions" | "settings" | "activity" | "mapping"
  // Later phases: kept in the code, hidden in Phase 1 (shown only when Test tools turns them on).
  | "patients" | "drivers" | "portfolio" | "close"
  | "flow" | "scenarios" | "plan" | "opportunities" | "execution" | "learning" | "advisor"
  | "integrations";

export type ScreenGroup = "Monitor" | "Settings" | "Later phases";

/** `menu: false` screens open from another screen only (Dotcare mapping opens from System settings). */
export const SCREENS: Record<ScreenId, { title: string; group: ScreenGroup; menu?: false }> = {
  overview: { title: "Overview", group: "Monitor" },
  status: { title: "Limit status", group: "Monitor" },
  drill: { title: "Drill-down", group: "Monitor" },
  alerts: { title: "Alerts & actions", group: "Monitor" },
  rules: { title: "Limit rules", group: "Settings" },
  subscriptions: { title: "Alert subscriptions", group: "Settings" },
  settings: { title: "System settings", group: "Settings" },
  activity: { title: "Activity log", group: "Settings" },
  mapping: { title: "Dotcare mapping", group: "Settings", menu: false },
  patients: { title: "Patients", group: "Later phases" },
  drivers: { title: "Drivers", group: "Later phases" },
  portfolio: { title: "Portfolio", group: "Later phases" },
  close: { title: "Month close", group: "Later phases" },
  flow: { title: "Decision flow", group: "Later phases" },
  scenarios: { title: "Recovery scenarios", group: "Later phases" },
  plan: { title: "Action center", group: "Later phases" },
  opportunities: { title: "Opportunities", group: "Later phases" },
  execution: { title: "Execution", group: "Later phases" },
  learning: { title: "Learning", group: "Later phases" },
  advisor: { title: "Advisor", group: "Later phases" },
  integrations: { title: "Integrations and roadmap", group: "Later phases" },
};
/** Sidebar order: daily work first, settings after, later-phase screens (Test tools only) last. */
export const GROUP_ORDER = ["Monitor", "Settings", "Later phases"] as const;

const PHASE1: ScreenId[] = ["overview", "status", "drill", "alerts"];
const SETTINGS: ScreenId[] = ["rules", "subscriptions", "settings", "activity", "mapping"];
const LATER_INSURANCE: ScreenId[] = ["patients", "drivers", "portfolio", "close", "flow", "scenarios", "plan", "opportunities", "execution", "learning", "advisor", "integrations"];
const LATER_MGMT: ScreenId[] = ["drivers", "portfolio", "close", "flow", "scenarios", "plan", "execution", "learning", "advisor"];

export interface Role {
  id: string;
  label: string;
  buId?: string;
}

export const roleKey = (roleId: string) => roleId.split(":")[0] as RoleKey;

export function rolesFor(bus: BusinessUnit[]): Role[] {
  return [{ id: "admin", label: ROLE_LABEL.admin }, { id: "analyst", label: ROLE_LABEL.analyst }]
    .concat(bus.filter((b) => b.active).map((b) => ({ id: "coord:" + b.id, label: `${ROLE_LABEL.coord} · ${b.name}`, buId: b.id })))
    .concat([{ id: "mgmt", label: ROLE_LABEL.mgmt }, { id: "cc", label: ROLE_LABEL.cc }]);
}

/** Alerts & actions tabs. Phase 1: Alerts and Actions only. Reschedule list and Contact Center tasks return in Phase 3. */
export type AlertTab = "alerts" | "actions" | "resched" | "tasks";

export interface Perms {
  screens: ScreenId[];
  createAction: boolean;
  ack: boolean;
  editSetup: boolean;
  flex: boolean;
  cuts: ScopeField[];
  tabs: AlertTab[];
  team: string | null;
  audience: string | null;
  insurance: boolean;
  editPlan: boolean;
  approvePlan: boolean;
  closeMonth: boolean;
  doneTasks: boolean;
  /** May record a patient-level next-month request (later phase). */
  requestNextMonth: boolean;
}

/** `laterPhases`: Test tools switch that shows the screens hidden in Phase 1. */
export function permsFor(roleId: string, laterPhases = false): Perms {
  const k = roleKey(roleId), admin = k === "admin", ins = admin || k === "analyst", co = k === "coord", mgmt = k === "mgmt";
  const screens: ScreenId[] =
    admin ? PHASE1.concat(SETTINGS, laterPhases ? LATER_INSURANCE : [])
    : ins ? PHASE1.concat(laterPhases ? LATER_INSURANCE : [])
    : co ? PHASE1.concat(laterPhases ? ["patients"] : [])
    : mgmt ? PHASE1.concat(laterPhases ? LATER_MGMT : [])
    : laterPhases ? ["alerts"] : []; // Contact Center: receives Teams alerts only in Phase 1.
  return {
    screens,
    createAction: ins,
    ack: ins || co,
    editSetup: admin,
    flex: co && laterPhases,
    cuts: ins || co ? ["spec", "doc", "dx"] : ["spec", "dx"],
    tabs: k === "cc" ? ["tasks"] : (["alerts", "actions"] as AlertTab[]).concat(laterPhases && (ins || co) ? ["resched"] : []),
    team: co ? "OPD Coordinators" : k === "cc" ? "Contact Center" : null,
    audience: co ? "OPD Coordinators of the BU" : k === "cc" ? "Contact Center lead" : null,
    insurance: ins,
    editPlan: ins,
    approvePlan: admin,
    closeMonth: admin,
    doneTasks: k === "cc",
    requestNextMonth: (ins || co) && laterPhases,
  };
}
