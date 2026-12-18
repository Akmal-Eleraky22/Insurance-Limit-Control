/**
 * Repository contracts. Screens and the store only talk to these interfaces.
 * Phase 1: mock implementations (src/data/mock). Phase 2: Dataverse implementations (src/data/dataverse),
 * one table at a time, without changing screens.
 *
 * Every method is async so the mock behaves like the real data layer.
 */
import type {
  Acknowledgement, Action, ActivityEntry, Alert, BusinessUnit, NextMonthRequest, DotcareFeed, DuplicateCodeAttempt, MonthCloseSnapshot,
  Notification, Operations, Person, PlanState, Prospect, RescheduleItem, RoleKey, Setup, SnapshotDetailRow, SnapshotSummaryRow,
} from "../domain/types";
import type { DetailSliceFilter } from "../domain/engine/snapshotAlerts";

/** Existing Dataverse tables: Business Unit (`businessunit`) and Departments. Read only for this app. */
export interface ReferenceDataRepository {
  listBusinessUnits(): Promise<BusinessUnit[]>;
  /** People who can receive alerts and summaries (Dataverse system users, with their security role). */
  listPeople(): Promise<Person[]>;
}

/**
 * The signed-in user and their app role.
 * In the Power Apps host: read from Dataverse (systemuser, its security roles and its teams' roles), see
 * src/data/dataverse/userDataverse.ts. Outside the host: a mock Admin, and Test tools may switch role.
 * `testTools` is true only outside the host. It must never be true for a user read from Dataverse.
 */
export interface CurrentUser {
  id: string;
  name: string;
  role: RoleKey;
  buId?: string;
  testTools: boolean;
  /** Insurance Limit Control roles found on the Dataverse user (highest first). Empty on mock data. */
  dataverseRoles?: string[];
  /** Whether the roles could be read. ok=false: role is "none" and `reason` says why. */
  roleCheck?: { ok: boolean; reason: string };
}
export interface UserRepository {
  currentUser(): Promise<CurrentUser>;
}

/** Collections in Setup that hold records with an `id`. */
export type SetupCollection = "accounts" | "buMappings" | "departmentMappings" | "careUnits" | "rules" | "subscriptions" | "actionTypes";
/** Single-value settings. */
export type SetupSingleton = "defaults" | "general";

/**
 * Insurance settings (tables being created). Feature map:
 *   accounts 01 · rules 02 · defaults/thresholds 03 · subscriptions 04 (ONE list: instant alerts and Start/End-of-day summaries) · actionTypes 05
 *   general (drill-down minimum, default view, summary times, C1). Every change is written to the Activity log (operations).
 *   buMappings / departmentMappings / careUnits: Dotcare code mapping (unique, exact)
 */
export interface SetupRepository {
  load(): Promise<Setup>;
  upsert<K extends SetupCollection>(collection: K, record: Setup[K][number]): Promise<void>;
  remove(collection: SetupCollection, id: string): Promise<void>;
  saveSingleton<K extends SetupSingleton>(name: K, value: Setup[K]): Promise<void>;
  appendDuplicateAttempt(entry: DuplicateCodeAttempt): Promise<void>;
}

/** Dotcare feed: patients, visits, charges (with unit code), night stays and appointments. Read only. */
export interface DotcareFeedRepository {
  loadMonth(): Promise<DotcareFeed>;
}

/**
 * Charge Per Unique Patient snapshots, loaded daily from SQL by a Dataflow. Read only.
 *   loadSummary  every summary row with a DataDate between `from` and `to` (yyyy-mm-dd, inclusive)
 *   loadDetails  the detail rows of one DataDate (about 3,000 rows a day, so they are read one date at a time)
 */
export interface ChargeSnapshotRepository {
  /** "dataverse" for the real tables, "test" for the stand-in built from the demo data. */
  readonly kind: "dataverse" | "test";
  loadSummary(from: string, to: string): Promise<SnapshotSummaryRow[]>;
  loadDetails(dataDate: string): Promise<SnapshotDetailRow[]>;
  /**
   * The detail rows of every DataDate from `from` to `to` for one specialty / doctor / service (the slice an alert
   * subscription watches). Filtered at the source, so only those rows are read.
   */
  loadDetailSlice(from: string, to: string, slice: DetailSliceFilter): Promise<SnapshotDetailRow[]>;
}

/** System-created and user-created operational records (feature 30-35, 50). */
export interface OperationsRepository {
  load(): Promise<Operations>;
  /** alert: the alert itself, so the real data set can store its date, severity and trigger. */
  acknowledge(alertId: string, ack: Acknowledgement, alert?: Alert): Promise<void>;
  /** Real data set: write alerts detected on the SQL data to the Alert table (only those not there yet). */
  recordAlerts?(alerts: Alert[]): Promise<void>;
  upsertAction(action: Action): Promise<void>;
  /** Activity log rows written by people (Setup changes, acknowledgements, actions). Read only once written. */
  appendActivity(entries: ActivityEntry[]): Promise<void>;
  saveReschedule(item: RescheduleItem): Promise<void>;
  /** Patient-level next-month (January) request after clinical-flexibility and patient-agreement confirmation. */
  saveNextMonthRequest(request: NextMonthRequest): Promise<void>;
  addNotification(note: Notification): Promise<void>;
  saveMonthClose(snapshot: MonthCloseSnapshot | null): Promise<void>;
}

/** Recovery planning: prospects per rule (synthetic CRM in Phase 1) and plan state. */
export interface PlanningRepository {
  loadProspects(ruleKey: string, specialties: string[]): Promise<Prospect[]>;
  loadPlans(): Promise<Record<string, PlanState>>;
  savePlan(plan: PlanState): Promise<void>;
}

export interface Repositories {
  reference: ReferenceDataRepository;
  user: UserRepository;
  setup: SetupRepository;
  feed: DotcareFeedRepository;
  snapshots: ChargeSnapshotRepository;
  operations: OperationsRepository;
  planning: PlanningRepository;
}
