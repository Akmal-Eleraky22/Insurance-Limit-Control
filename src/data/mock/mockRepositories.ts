/**
 * In-memory repositories. State lives for the session; "Reset demo" rebuilds it.
 * Each method copies data in and out so callers cannot mutate the store by accident,
 * which is how the Dataverse versions will behave too.
 */
import type { Operations, PlanState, Prospect, Setup } from "../../domain/types";
import { rnd } from "../../domain/random";
import type { DotcareFeedRepository, OperationsRepository, PlanningRepository, ReferenceDataRepository, Repositories, SetupCollection, SetupRepository, UserRepository } from "../repositories";
import { generateDemoFeed } from "./generator";
import type { ScenarioDef } from "./scenarios";
import { baseSetup, MOCK_BUSINESS_UNITS, MOCK_DEPARTMENTS, MOCK_PEOPLE, mkRule } from "./seedSetup";
import { teachingInpIcu, teachingOpdEr } from "./teaching";
import { generateV7Feed, v7Prospects, v7Setup } from "./v7Replay";

const clone = <T,>(v: T): T => structuredClone(v);
const later = <T,>(v: T) => Promise.resolve(v);

let demoFeedCache: ReturnType<typeof generateDemoFeed> | null = null;
let v7FeedCache: ReturnType<typeof generateV7Feed> | null = null;

function demoSetup(): Setup {
  const s = baseSetup();
  let n = 0;
  const lim: Record<string, [number, number, number]> = { "acc-bupa": [1000, 5000, 6500], "acc-tawn": [1100, 5200, 7400], "acc-medg": [950, 4800, 6800] };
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

function scenarioData(id: ScenarioDef["id"]) {
  if (id === "t1") return teachingOpdEr();
  if (id === "t2") return teachingInpIcu();
  if (id === "v7") {
    if (!v7FeedCache) v7FeedCache = generateV7Feed();
    return { feed: v7FeedCache, setup: v7Setup() };
  }
  if (!demoFeedCache) demoFeedCache = generateDemoFeed();
  return { feed: demoFeedCache, setup: demoSetup() };
}

export function createMockRepositories(scenario: ScenarioDef): Repositories {
  const data = scenarioData(scenario.id);
  let setup: Setup = clone(data.setup);
  let ops: Operations = { acks: {}, actions: [], activity: [], resched: {}, nextMonthRequests: {}, notes: [], monthClose: null };
  const plans: Record<string, PlanState> = {};

  const reference: ReferenceDataRepository = {
    listBusinessUnits: () => later(clone(MOCK_BUSINESS_UNITS)),
    listDepartments: () => later(clone(MOCK_DEPARTMENTS)),
    listPeople: () => later(clone(MOCK_PEOPLE)),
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
  return { reference, user, setup: setupRepo, feed, operations, planning };
}
