/**
 * Repository contracts. Screens and the store only talk to these interfaces.
 * Phase 1: mock implementations (src/data/mock). Phase 2: Dataverse implementations (src/data/dataverse),
 * one table at a time, without changing screens.
 *
 * Every method is async so the mock behaves like the real data layer.
 */
import type {
  Acknowledgement, Action, ActivityEntry, BusinessUnit, NextMonthRequest, Department, DotcareFeed, DuplicateCodeAttempt, MonthCloseSnapshot,
  Notification, Operations, Person, PlanState, Prospect, RescheduleItem, RoleKey, Setup,
} from "../domain/types";

/** Existing Dataverse tables: Business Unit (`businessunit`) and Departments. Read only for this app. */
export interface ReferenceDataRepository {
  listBusinessUnits(): Promise<BusinessUnit[]>;
  listDepartments(): Promise<Department[]>;
  /** People who can receive alerts and summaries (Dataverse system users, with their security role). */
  listPeople(): Promise<Person[]>;
}

/**
 * The signed-in user and their security role. Phase 2: read from Dataverse (systemuser and its security roles).
 * `testTools` is true only on mock data, where the Test tools menu may switch role and data set.
 */
export interface UserRepository {
  currentUser(): Promise<{ id: string; name: string; role: RoleKey; buId?: string; testTools: boolean }>;
}

/** Collections in Setup that hold records with an `id`. */
export type SetupCollection = "accounts" | "buMappings" | "departmentMappings" | "careUnits" | "rules" | "subscriptions" | "actionTypes";
/** Single-value settings. */
export type SetupSingleton = "defaults" | "general" | "flagMessages";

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

/** System-created and user-created operational records (feature 30-35, 50). */
export interface OperationsRepository {
  load(): Promise<Operations>;
  acknowledge(alertId: string, ack: Acknowledgement): Promise<void>;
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
  operations: OperationsRepository;
  planning: PlanningRepository;
}
