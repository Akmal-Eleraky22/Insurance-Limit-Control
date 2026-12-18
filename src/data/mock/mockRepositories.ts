/**
 * In-memory repositories. State lives for the session; "Reset demo" rebuilds it.
 * Each method copies data in and out so callers cannot mutate the store by accident,
 * which is how the Dataverse versions will behave too.
 */
import { DIM } from "../../domain/calendar";
import type { DotcareFeed, Operations, PlanState, Prospect, Setup } from "../../domain/types";
import { rnd } from "../../domain/random";
import type { ChargeSnapshotRepository, DotcareFeedRepository, OperationsRepository, PlanningRepository, ReferenceDataRepository, Repositories, SetupCollection, SetupRepository, UserRepository } from "../repositories";
import { generateDemoFeed } from "./generator";
import { isSnapshotScenario, type ScenarioDef } from "./scenarios";
import { baseSetup, MOCK_BUSINESS_UNITS, MOCK_PEOPLE, mkRule } from "./seedSetup";
import { teachingInpIcu, teachingOpdEr } from "./teaching";
import { createTestSnapshots, noSnapshots } from "./testSnapshots";
import { generateV7Feed, v7Prospects, v7Setup } from "./v7Replay";

const clone = <T,>(v: T): T => structuredClone(v);
const later = <T,>(v: T) => Promise.resolve(v);

let demoFeedCache: ReturnType<typeof generateDemoFeed> | null = null;
let v7FeedCache: ReturnType<typeof generateV7Feed> | null = null;

function demoSetup(): Setup {
  const s = baseSetup();
  let n = 0;
  const lim: Record<string, [number, number, number]> = { "acc-bupa": [1000, 5000, 6500] };
  Object.entries(lim).forEach(([acc, [o, i, c]]) =>
    ["bu-ahj", "bu-2"].forEach((bu) => {
      s.rules.push(mkRule(++n, acc, bu, "OPD_ER", o));
      s.rules.push(mkRule(++n, acc, bu, "INP", i));
      s.rules.push(mkRule(++n, acc, bu, "ICU", c));
    }),
  );
  // An expired rule shows that rules have validity dates and must not overlap.
  s.rules.push(mkRule(++n, "acc-medg", "bu-2", "OPD_ER", 900, { from: "2026-11-01", to: "2026-11-30", status: "Active" }));
  return s;
}

/**
 * Setup for the SQL snapshot data set. The source names contractors and departments, so:
 *   - each account's code is the contractor name as SQL writes it (until SQL provides a contractor code),
 *   - the source's department values are mapped to OPD & ER ("OPD & ER" in the summary, "Outpatient" and "ER" in the details),
 *   - rules are for "All business units", because the source has no business unit.
 * Only Bupa, as in Dataverse (18 Dec 2026: Bupa is the only insurer in the Account table and every Limit rule and
 * Alert recipient points to it). The other demo insurers stay in the demo and teaching data sets only.
 * Limits are the example values of the confirmed rules; change them in Settings › Limit rules.
 */
export const SNAPSHOT_ACCOUNT_IDS = ["acc-bupa"];
export function snapshotSetup(): Setup {
  const s = baseSetup();
  s.accounts = s.accounts.filter((a) => SNAPSHOT_ACCOUNT_IDS.includes(a.id)).map((a) => ({ ...a, dotcareCode: a.name }));
  s.departmentMappings = s.departmentMappings.concat([
    { id: "DM-05", name: "OPD & ER (SQL summary)", dotcareCode: "OPD & ER", limitGroup: "OPD_ER", active: true },
    { id: "DM-06", name: "Outpatient (SQL details)", dotcareCode: "Outpatient", limitGroup: "OPD_ER", active: true },
  ]);
  let n = 0;
  const lim: Record<string, [number, number, number]> = { "acc-bupa": [1000, 5000, 6500] };
  Object.entries(lim).forEach(([acc, [o, i, c]]) => {
    s.rules.push(mkRule(++n, acc, "All", "OPD_ER", o));
    s.rules.push(mkRule(++n, acc, "All", "INP", i));
    s.rules.push(mkRule(++n, acc, "All", "ICU", c));
  });
  return s;
}
/**
 * The setup the real data set starts from: no accounts, rules, subscriptions, mappings, care units or action types,
 * only the app defaults (thresholds for new rules, System settings). Everything else comes from Dataverse or Settings.
 */
export function emptySetup(): Setup {
  return { ...baseSetup(), accounts: [], buMappings: [], departmentMappings: [], careUnits: [], rules: [], subscriptions: [], actionTypes: [], duplicateAttempts: [] };
}
/** The snapshot data set has no patient-level feed: its figures come from the snapshots. */
const NO_FEED: DotcareFeed = { visits: [], lines: [], nights: [], appointments: [], coverageReview: [], maxDay: DIM, backfill: null };

function scenarioData(id: ScenarioDef["id"]) {
  if (id === "snap") return { feed: NO_FEED, setup: snapshotSetup() };
  if (id === "empty") return { feed: NO_FEED, setup: emptySetup() };
  if (id === "t1") return teachingOpdEr();
  if (id === "t2") return teachingInpIcu();
  if (id === "v7") {
    if (!v7FeedCache) v7FeedCache = generateV7Feed();
    return { feed: v7FeedCache, setup: v7Setup() };
  }
  if (!demoFeedCache) demoFeedCache = generateDemoFeed();
  return { feed: demoFeedCache, setup: demoSetup() };
}

export function createMockRepositories(scenario: ScenarioDef, opts: { emptySetup?: boolean } = {}): Repositories {
  if (isSnapshotScenario(scenario.id) && !demoFeedCache) demoFeedCache = generateDemoFeed();
  const snapshots: ChargeSnapshotRepository = isSnapshotScenario(scenario.id) ? createTestSnapshots(demoFeedCache!, demoSetup(), snapshotSetup().accounts.map((a) => a.name)) : noSnapshots;
  const data = scenarioData(scenario.id);
  let setup: Setup = clone(opts.emptySetup ? emptySetup() : data.setup);
  let ops: Operations = { acks: {}, actions: [], activity: [], resched: {}, nextMonthRequests: {}, notes: [], monthClose: null };
  const plans: Record<string, PlanState> = {};

  const reference: ReferenceDataRepository = {
    listBusinessUnits: () => later(clone(MOCK_BUSINESS_UNITS)),
    // The "empty" data set copies the real one: no sample people.
    listPeople: () => later(scenario.id === "empty" ? [] : clone(MOCK_PEOPLE)),
  };
  // Mock signed-in user: Insurance Admin, with Test tools (switch role, data set, reset, run to close).
  const user: UserRepository = { currentUser: () => later({ id: "u-admin", name: "Insurance Admin (test)", role: "admin" as const, testTools: true }) };
  const setupRepo: SetupRepository = {
    load: () => later(clone(setup)),
    async upsert(collection, record) {
      const list = setup[collection] as { id: string }[];
      const i = list.findIndex((x) => x.id === (record as { id: string }).id);
      const next = i >= 0 ? list.map((x, j) => (j === i ? clone(record) : x)) : list.concat([clone(record)]);
      setup = { ...setup, [collection]: next };
    },
    async remove(collection: SetupCollection, id: string) {
      setup = { ...setup, [collection]: (setup[collection] as { id: string }[]).filter((x) => x.id !== id) };
    },
    async saveSingleton(name, value) {
      setup = { ...setup, [name]: clone(value) };
    },
    async appendDuplicateAttempt(entry) {
      setup = { ...setup, duplicateAttempts: [clone(entry)].concat(setup.duplicateAttempts) };
    },
  };
  const feed: DotcareFeedRepository = { loadMonth: () => later(data.feed) };
  const operations: OperationsRepository = {
    load: () => later(clone(ops)),
    async acknowledge(id, ack) { ops = { ...ops, acks: { ...ops.acks, [id]: ack } }; },
    async upsertAction(a) { ops = { ...ops, actions: ops.actions.some((x) => x.id === a.id) ? ops.actions.map((x) => (x.id === a.id ? clone(a) : x)) : [clone(a)].concat(ops.actions) }; },
    async appendActivity(entries) { ops = { ...ops, activity: clone(entries).concat(ops.activity) }; },
    async saveReschedule(item) { ops = { ...ops, resched: { ...ops.resched, [item.appointmentId]: clone(item) } }; },
    async saveNextMonthRequest(r) { ops = { ...ops, nextMonthRequests: { ...ops.nextMonthRequests, [r.patientId]: clone(r) } }; },
    async addNotification(n) { ops = { ...ops, notes: [clone(n)].concat(ops.notes) }; },
    async saveMonthClose(s) { ops = { ...ops, monthClose: clone(s) }; },
  };
  const planning: PlanningRepository = {
    async loadProspects(key, specialties) {
      if (scenario.id === "v7") return v7Prospects(specialties);
      // Synthetic CRM candidate pool, separate from this month's patients (Synapse V7: coverage 0.12, consent 0.18, care need 0.16).
      let h = 0;
      for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
      const n = specialties.length || 1, size = 4000, out: Prospect[] = [];
      for (let i = 0; i < size; i++) {
        const s = Math.abs(h % 9973) * 7 + i;
        out.push({ id: i + 1, specialty: specialties[i % n], segment: Math.floor(i / n) % 5, coverage: rnd(s + 27) > 0.12, consent: rnd(s + 75) > 0.18, careDue: rnd(s + 97) > 0.16 });
      }
      return out;
    },
    loadPlans: () => later(clone(plans)),
    async savePlan(p) { plans[p.ruleKey] = clone(p); },
  };
  return { reference, user, setup: setupRepo, feed, snapshots, operations, planning };
}
