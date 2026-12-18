/**
 * The base of the real data set: what has no Dataverse table yet lives here for the session only, and starts EMPTY.
 * No sample data: no accounts, rules, people, patients or figures. The Dataverse repositories replace setup,
 * operations, reference data, snapshots and the user (src/data/index.ts).
 */
import { DIM } from "../../domain/calendar";
import type { DotcareFeed, Operations, PlanState, Setup } from "../../domain/types";
import type { ChargeSnapshotRepository, OperationsRepository, Repositories, SetupCollection, SetupRepository } from "../repositories";

const clone = <T,>(v: T): T => structuredClone(v);

/** The setup the real data set starts from: only the app defaults (thresholds for new rules, System settings). */
export function realStartSetup(): Setup {
  return {
    accounts: [], buMappings: [], departmentMappings: [], careUnits: [], rules: [], subscriptions: [], actionTypes: [], duplicateAttempts: [],
    defaults: { amber: 95, red: 100, min: 50, rush: 130 },
    general: {
      levelMin: 10, defaultGroup: "OPD_ER", startOfDayTime: "07:30", endOfDayTime: "20:00", chargeBasisConfirmed: false,
      planning: { conversionPct: 25, unitCost: 5, capacitySharePct: 35, trials: 400 }, forecastMethod: "trailing7", patientReference: 1000,
    },
  };
}

/** The real data set has no patient-level feed: its figures come from the SQL snapshots. */
export const NO_FEED: DotcareFeed = { visits: [], lines: [], nights: [], appointments: [], coverageReview: [], maxDay: DIM, backfill: null };
export const NO_SNAPSHOTS: ChargeSnapshotRepository = { kind: "test", loadSummary: async () => [], loadDetails: async () => [], loadDetailSlice: async () => [] };

export function createSessionRepositories(): Repositories {
  let setup = realStartSetup();
  let ops: Operations = { acks: {}, actions: [], activity: [], resched: {}, nextMonthRequests: {}, notes: [], monthClose: null };
  const plans: Record<string, PlanState> = {};
  const setupRepo: SetupRepository = {
    load: async () => clone(setup),
    async upsert(collection, record) {
      const list = setup[collection] as { id: string }[];
      const i = list.findIndex((x) => x.id === (record as { id: string }).id);
      setup = { ...setup, [collection]: i >= 0 ? list.map((x, j) => (j === i ? clone(record) : x)) : list.concat([clone(record)]) };
    },
    async remove(collection: SetupCollection, id: string) { setup = { ...setup, [collection]: (setup[collection] as { id: string }[]).filter((x) => x.id !== id) }; },
    async saveSingleton(name, value) { setup = { ...setup, [name]: clone(value) }; },
    async appendDuplicateAttempt(entry) { setup = { ...setup, duplicateAttempts: [clone(entry)].concat(setup.duplicateAttempts) }; },
  };
  const operations: OperationsRepository = {
    load: async () => clone(ops),
    async acknowledge(id, ack) { ops = { ...ops, acks: { ...ops.acks, [id]: ack } }; },
    async upsertAction(a) { ops = { ...ops, actions: ops.actions.some((x) => x.id === a.id) ? ops.actions.map((x) => (x.id === a.id ? clone(a) : x)) : [clone(a)].concat(ops.actions) }; },
    async appendActivity(entries) { ops = { ...ops, activity: clone(entries).concat(ops.activity) }; },
    async saveReschedule(item) { ops = { ...ops, resched: { ...ops.resched, [item.appointmentId]: clone(item) } }; },
    async saveNextMonthRequest(r) { ops = { ...ops, nextMonthRequests: { ...ops.nextMonthRequests, [r.patientId]: clone(r) } }; },
    async addNotification(n) { ops = { ...ops, notes: [clone(n)].concat(ops.notes) }; },
    async saveMonthClose(s) { ops = { ...ops, monthClose: clone(s) }; },
  };
  return {
    reference: { listBusinessUnits: async () => [], listPeople: async () => [] },
    user: { currentUser: async () => ({ id: "", name: "Signed-in user", role: "none", testTools: false }) },
    setup: setupRepo,
    feed: { loadMonth: async () => NO_FEED },
    snapshots: NO_SNAPSHOTS,
    operations,
    planning: { loadProspects: async () => [], loadPlans: async () => clone(plans), savePlan: async (p) => { plans[p.ruleKey] = clone(p); } },
  };
}
