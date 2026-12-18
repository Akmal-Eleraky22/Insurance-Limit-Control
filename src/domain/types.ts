/**
 * Domain model for Insurance Limit Control.
 *
 * These are application shapes, not Dataverse rows. Repositories translate between the two,
 * so final logical names never leak into screens or calculations.
 *
 * Day numbers are days of the monitored month (1..31 for December 2026). Day 32 = 1 January.
 */

/* ------------------------------------------------------------------ */
/* Limit groups and calculation models                                 */
/* ------------------------------------------------------------------ */

/**
 * OPD and ER share ONE limit and count unique patients across both.
 * INP and ICU each have their own limit and count patient-nights.
 */
export type LimitGroup = "OPD_ER" | "INP" | "ICU";
export type CountingUnit = "patient" | "night";
export type VisitType = "OPD examination" | "OPD follow-up" | "ER" | "INP" | "ICU";
export type LimitStatus = "nodata" | "green" | "amber" | "red";
/**
 * How the month-end forecast continues the month:
 *   trailing7    pace of the last 7 days (Insurance Limit Control prototype, default)
 *   monthToDate  month-to-date run rate x month-to-date average per patient (Synapse V7)
 */
export type ForecastMethod = "trailing7" | "monthToDate";

/* ------------------------------------------------------------------ */
/* Shared list (Business Unit is an existing table)                     */
/* ------------------------------------------------------------------ */

export interface BusinessUnit {
  id: string;
  name: string;
  active: boolean;
}

/* ------------------------------------------------------------------ */
/* Insurance settings (tables being created)                           */
/* ------------------------------------------------------------------ */

export interface Account {
  id: string;
  name: string;
  /** Exact Dotcare account code. Required and unique in Setup. */
  dotcareCode: string;
  active: boolean;
  ownerTeam: string;
}

/** Dotcare code of a business unit (the BU table itself has no Dotcare code column). */
export interface BuMapping {
  id: string;
  businessUnitId: string;
  dotcareCode: string;
  active: boolean;
}

/**
 * A source department code and the limit group its charges belong to (17 Dec data model: there is no Department
 * table; each Dotcare / SQL department maps to one group). `name` is a display name only.
 */
export interface DepartmentMapping {
  id: string;
  name: string;
  dotcareCode: string;
  limitGroup: LimitGroup;
  active: boolean;
}

/** A care unit (clinic, ER, ward, ICU) and the limit group of the charges on it. Each charge line names its unit. */
export interface CareUnit {
  id: string;
  name: string;
  dotcareCode: string;
  limitGroup: LimitGroup;
  active: boolean;
}

export type DotcareCodeType = "Account" | "Business unit" | "Department" | "Care unit";

export interface LimitRule {
  id: string;
  accountId: string;
  /** A business unit, or "All" (all business units). A rule for one BU takes precedence over an "All" rule. */
  buId: string;
  /** The limit group also decides what is counted (GROUP_UNIT): per unique patient or per patient-night. */
  group: LimitGroup;
  /** Limit per patient (OPD & ER) or per patient-night (INP, ICU), SAR. */
  limit: number;
  /** Warning from (% of the limit). */
  amber: number;
  /** Over limit from (% of the limit). */
  red: number;
  /** Patients or nights needed for a status. */
  min: number;
  /** Busy day above (% of a normal day). */
  rush: number;
  /** Valid from / Valid to (empty = open). Rules are never deleted: set Valid to instead. */
  from: string;
  to: string;
  status: "Active" | "Inactive";
}

export interface ThresholdDefaults {
  amber: number;
  red: number;
  min: number;
  rush: number;
}

export type AlertType = "warning" | "overLimit" | "expectedWarning" | "expectedOverLimit";

export type ScopeField = "spec" | "doc" | "dx" | "svc";
export type Scope = Partial<Record<ScopeField, string>>;

/**
 * App roles. In the Power Apps host the role comes from the signed-in user's Dataverse security roles
 * (src/domain/securityRoles.ts): admin = "Insurance Limit Control - Admin", analyst = "… - User",
 * viewer = "… - View Only", none = none of them (No access). coord, mgmt and cc are later-phase roles with no
 * Dataverse role yet: Test tools only. On mock data the role is chosen in Test tools.
 */
export type RoleKey = "admin" | "analyst" | "viewer" | "none" | "coord" | "mgmt" | "cc";

/** A user who can receive messages (Dataverse system user in production). */
export interface Person {
  id: string;
  name: string;
  role: RoleKey;
  /** OPD Coordinators belong to one business unit. */
  buId?: string;
}

/**
 * Alert subscription (Settings › Alert subscriptions): ONE list for who gets which alert or summary.
 *  - instant      operational alerts as they are raised. `sendWhen` picks Warning and/or Over limit; Expected warning
 *                 and Expected over limit follow the same choice. A level scope (specialty, doctor, diagnosis) also
 *                 raises alerts for that level; a doctor makes the subscription doctor level.
 *  - startOfDay / endOfDay   scheduled summaries at `time`. They are messages, never alerts: not counted or acknowledged.
 * Empty (All) account, BU or group means all. Messages never carry patient details.
 */
export type SubscriptionType = "instant" | "startOfDay" | "endOfDay";
export interface AlertSubscription {
  id: string;
  type: SubscriptionType;
  accountId: string | "All";
  buId: string | "All";
  group: LimitGroup | "All";
  scope: Scope;
  sendWhen: ("warning" | "overLimit")[];
  /** Person ids. */
  people: string[];
  /** Teams chat or channel link (https://teams.microsoft.com/...). */
  teamsLink: string;
  /** Send time for summaries (HH:MM). Not used for instant alerts. */
  time: string;
  active: boolean;
  /** Day of the month the subscription was added: level alerts are raised from this day on. */
  fromDay: number;
}

export interface ActionType {
  id: string;
  name: string;
  owner: string;
  scope: ScopeField[];
  direction: "Increase" | "Decrease" | "Both";
  dueDays: number;
  segment: boolean;
  active: boolean;
}

export interface GeneralSettings {
  /** Minimum patients or nights for a drill-down row to get a status. */
  levelMin: number;
  /** Default limit group when the app opens ("Default view"). */
  defaultGroup: LimitGroup;
  /** Default send times offered for new summary subscriptions. */
  startOfDayTime: string;
  endOfDayTime: string;
  /** Charge basis confirmed (C1). Banner shows until confirmed. */
  chargeBasisConfirmed: boolean;
  /** Recovery planning assumptions (configurable, not confirmed business rules). */
  planning: PlanningAssumptions;
  /** How the month-end forecast continues the month (Dotcare codes are always unique across Setup). */
  forecastMethod: ForecastMethod;
  /** Monthly charge per patient above which a patient is flagged for rebooking review (Synapse V5-V7). Separate from the contract limit. */
  patientReference: number;
}

/** Portfolio what-if contract (session only, never saved to Setup): forecast count, charge and limit. */
export interface WhatIfContract { id: string; name: string; N: number; C: number; L: number }

export interface PlanningAssumptions {
  conversionPct: number;
  unitCost: number;
  capacitySharePct: number;
  trials: number;
  /** Fixed specialty weights for capacity (Synapse V7). When absent, the observed month-to-date share is used. */
  capacityWeights?: Record<string, number> | null;
}

export type ActivityEvent =
  | "Rule changed" | "Setting changed" | "Subscription added" | "Subscription changed" | "Subscription removed"
  | "Alert raised" | "Alert acknowledged" | "Action created" | "Action status changed" | "Action reassigned" | "Message sent";

/** One Activity log row (read only for everyone). Setup changes keep the old and the new value. */
export interface ActivityEntry {
  /** Display time, e.g. "17 Dec 14:05". */
  at: string;
  /** Day of the month, for sorting and filtering. */
  day: number;
  /** HH:MM, for sorting within a day. */
  time: string;
  /** Person, or "System". */
  user: string;
  event: ActivityEvent;
  recordType: string;
  record: string;
  field: string;
  old: string;
  new: string;
  note: string;
  /** Subscription the row belongs to (Message sent), for "Last sent" links. */
  subscriptionId?: string;
}

export interface DuplicateCodeAttempt {
  at: string;
  user: string;
  code: string;
  attemptedFor: string;
  existingOwner: string;
}

export interface Setup {
  accounts: Account[];
  /** Real data set only: Dataverse accounts without a Dotcare account code, offered when an Admin adds an account. */
  accountChoices?: { id: string; name: string }[];
  /** Real data set only: Dataverse subscription rows that were not read, with the reason. */
  subscriptionNotes?: string[];
  buMappings: BuMapping[];
  departmentMappings: DepartmentMapping[];
  careUnits: CareUnit[];
  rules: LimitRule[];
  defaults: ThresholdDefaults;
  subscriptions: AlertSubscription[];
  actionTypes: ActionType[];
  general: GeneralSettings;
  duplicateAttempts: DuplicateCodeAttempt[];
}

/* ------------------------------------------------------------------ */
/* Dotcare feed (read only)                                            */
/* ------------------------------------------------------------------ */

export interface Visit {
  id: string;
  patientId: string;
  day: number;
  accountCode: string;
  buCode: string;
  deptCode: string;
  unitCode: string;
  type: VisitType;
  specialty: string;
  doctor: string;
  diagnosis: string;
}

export interface ChargeLine {
  id: string;
  visitId: string;
  patientId: string;
  day: number;
  accountCode: string;
  buCode: string;
  /** The unit the charge belongs to. INP and ICU charges are attributed by this code. */
  unitCode: string;
  specialty: string;
  doctor: string;
  diagnosis: string;
  service: string;
  amount: number;
  status: "active" | "cancelled" | "credit";
  /** Lines created by the recovery-plan simulation. */
  source?: "feed" | "plan";
  planVersion?: number;
  prospectId?: number;
}

export interface NightStay {
  id: string;
  visitId: string;
  patientId: string;
  accountCode: string;
  buCode: string;
  unitCode: string;
  day: number;
}

export interface Appointment {
  id: string;
  patientId: string;
  accountCode: string;
  buCode: string;
  unitCode: string;
  specialty: string;
  doctor: string;
  day: number;
  bookedDay: number;
}

/* ------------------------------------------------------------------ */
/* SQL / Dataflow snapshots (Dataverse: ilc_chargeperuniquepatient and  */
/* ilc_chargeperuniquepatientdetails). Cumulative month to date per     */
/* DataDate: read one DataDate, never add DataDates together.           */
/* ------------------------------------------------------------------ */

/** One row of Charge Per Unique Patient: the authoritative month-to-date figures of one contractor and department. */
export interface SnapshotSummaryRow {
  id: string;
  /** As-of date of the cumulative SQL data (yyyy-mm-dd). */
  dataDate: string;
  contractor: string;
  department: string;
  charge: number;
  /** Distinct patients, already deduplicated in SQL. Never rebuilt from the details. */
  uniquePatients: number;
  /** When the row was loaded; the latest copy wins if a DataDate was loaded twice. */
  createdOn: string;
}

/** One row of Charge Per Unique Patient Details. UniquePatient is distinct only within this row's grain. */
export interface SnapshotDetailRow {
  id: string;
  dataDate: string;
  contractor: string;
  medicalDepartment: string;
  specialty: string;
  doctorKey: string;
  doctorName: string;
  serviceId: string;
  serviceName: string;
  charge: number;
  uniquePatients: number;
  createdOn: string;
}

export interface DotcareFeed {
  visits: Visit[];
  lines: ChargeLine[];
  nights: NightStay[];
  appointments: Appointment[];
  /** Patients whose insurance coverage needs review before a new booking (stand-in for an eligibility check). */
  coverageReview: string[];
  /** Days available in the feed and the backfill window. */
  maxDay: number;
  backfill: [number, number] | null;
}

/* ------------------------------------------------------------------ */
/* Created by the system and by users                                   */
/* ------------------------------------------------------------------ */

export interface Alert {
  id: string;
  type: AlertType;
  ruleId: string;
  accountId: string;
  buId: string;
  group: LimitGroup;
  day: number;
  trigger: string;
  util: number | null;
  projUtil: number | null;
  /** Set for alerts raised by a subscription with a level scope (specialty, doctor or diagnosis). */
  subscriptionId?: string;
  scope?: Scope;
}

export interface Acknowledgement {
  by: string;
  at: string;
  day: number;
}

export type ActionStatus = "Open" | "Acknowledged" | "In progress" | "Done" | "Not feasible";

export interface Action {
  id: string;
  alertId: string | null;
  accountId: string;
  buId: string;
  group: LimitGroup;
  type: string;
  owner: string;
  scope: Scope;
  direction: "Increase" | "Decrease" | "";
  segment: string;
  assigned: string;
  due: string;
  status: ActionStatus;
  note: string;
  createdDay: number;
  before: number | null;
  history: { status: ActionStatus; by: string; at: string }[];
}

export interface RescheduleItem {
  appointmentId: string;
  flexible: "Yes" | "No";
  reason: string;
  by: string;
  taskNo: number | null;
  task: RescheduleTask | null;
  rev: number;
}

export interface RescheduleTask {
  id: string;
  appointmentId: string;
  patientId: string;
  specialty: string;
  day: number;
  reason: string;
  status: "Open" | "Done";
  ruleKey: string;
}

export interface NextMonthRequest {
  id: string;
  patientId: string;
  ruleKey: string;
  day: number;
  by: string;
  at: string;
  charge: number;
  reference: number;
  status: "Requested" | "Booked" | "Declined";
}

export interface Notification {
  id: string;
  day: number;
  time: string;
  kind: "alert" | "task" | "scheduled" | "plan";
  channel: string;
  audience: string;
  buId?: string;
  title: string;
  body: string;
}

export interface Operations {
  /** Real data set: the alerts read from the Dataverse Alert table (what the Alerts screen lists). */
  alertLog?: Alert[];
  acks: Record<string, Acknowledgement>;
  actions: Action[];
  /** Activity log rows written by users (Setup changes, acknowledgements, actions). System rows are derived. */
  activity: ActivityEntry[];
  resched: Record<string, RescheduleItem>;
  /** Patient-level requests for a next-month appointment (clinically flexible, patient agreed). */
  nextMonthRequests: Record<string, NextMonthRequest>;
  notes: Notification[];
  monthClose: MonthCloseSnapshot | null;
}

export interface MonthCloseSnapshot {
  at: string;
  by: string;
  day: number;
  rows: {
    ruleId: string;
    name: string;
    unit: CountingUnit;
    count: number;
    charge: number;
    average: number | null;
    limit: number;
    ceiling: number | null;
    loss: number | null;
    status: LimitStatus;
  }[];
}

/* ------------------------------------------------------------------ */
/* Recovery planning (OPD & ER rules)                                   */
/* ------------------------------------------------------------------ */

export interface Prospect {
  id: number;
  specialty: string;
  segment: number;
  coverage: boolean;
  consent: boolean;
  careDue: boolean;
}

export interface PlanVersion {
  no: number;
  day: number;
  by: string;
  targets: Record<string, number>;
  gap: number;
  forecastCharge: number;
  suggested: number;
  count: number;
  price: number;
  rate: number;
  gross: number;
  segment: number;
  /** Per specialty at approval: headroom, daily slot rate and average used for simulated attendees. */
  specs: Record<string, { net: number; slotRate: number; avg: number }>;
}

export interface SavedScenario {
  name: string;
  targets: Record<string, number>;
}

export interface PlanState {
  ruleKey: string;
  overrides: Record<string, number>;
  locks: Record<string, boolean>;
  scenarios: SavedScenario[];
  versions: PlanVersion[];
  segment: number;
  conversionPct: number;
  unitCost: number;
}
