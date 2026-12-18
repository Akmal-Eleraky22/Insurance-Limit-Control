/**
 * Repository factory.
 *
 * REAL DATA (inside the Power Apps host): the "SQL snapshots" data set, and nothing else.
 *   figures        Charge Per Unique Patient and its details (Dataverse, loaded daily from SQL)
 *   setup          Account (with a Dotcare account code), Limit Rule, Department group, Action Type (Dataverse),
 *                  Alert Subscription + Subscription Recipient (Dataverse), read and saved by Settings; the rest starts
 *                  empty (no sample data) — see setupDataverse.ts
 *   alerts         Alert: every alert the app detects on the SQL data is written there, and the Alerts screen lists
 *                  the Alert rows (acknowledgement = the row's Acknowledged by / on)
 *   operations     Action, Change Log (Activity log) — see operationsDataverse.ts
 *   the rest       session only, starting EMPTY (src/data/session/sessionRepositories.ts)
 *   business units Business Unit (Dataverse); people: the enabled Dataverse users (peopleDataverse.ts)
 *   user           the signed-in user (name from the host; role from the Dataverse security roles when
 *                  ENFORCE_DATAVERSE_ROLES is on, otherwise Admin with Test tools for development)
 *
 * TEST DATA (demo, teaching, V7, snapshot test copy): only on the development server, outside the host, with ?fixtures
 * (src/config/fixtures.ts). Every use is behind import.meta.env.DEV, so the published build does not contain it.
 */
import { DATA_SOURCES } from "../config/dataSources";
import { fixturesMode } from "../config/fixtures";
import { inPowerAppsHost } from "../config/host";
import { ENFORCE_DATAVERSE_ROLES } from "../config/security";
import type { CurrentUser, Repositories, UserRepository } from "./repositories";
import { DataverseChargeSnapshotRepository } from "./dataverse/chargeSnapshotsDataverse";
import { DataverseReferenceRepository } from "./dataverse/referenceDataverse";
import { createDataverseSetupRepository } from "./dataverse/setupDataverse";
import { createDataverseOperationsRepository } from "./dataverse/operationsDataverse";
import { listDataversePeople } from "./dataverse/peopleDataverse";
import type { Person, Setup } from "../domain/types";
import { DataverseUserRepository, hostUserName } from "./dataverse/userDataverse";
import { NotConnectedError } from "./dataverse/notConnected";
import { createMockRepositories } from "./mock/mockRepositories";
import { SCENARIOS as TEST_SCENARIOS } from "./mock/scenarios";
import { isSnapshotScenario, REAL_SCENARIO, type ScenarioDef } from "./scenarios";
import { createSessionRepositories } from "./session/sessionRepositories";

export { fixturesMode } from "../config/fixtures";

/** True when the "SQL snapshots" data set reads the real Dataverse tables. */
export const liveSnapshots = () => DATA_SOURCES.chargeSnapshots === "dataverse" && inPowerAppsHost();

/** The data set the app opens on: the real one; on the development server with ?fixtures (tests) the demo month. */
export const defaultScenario = (): ScenarioDef => (import.meta.env.DEV && fixturesMode() ? TEST_SCENARIOS.find((s) => s.id === "demo") || TEST_SCENARIOS[0] : REAL_SCENARIO);

/** The data sets that may be chosen: only the real one, except in test mode on the development server. */
export const availableScenarios = (): ScenarioDef[] => (import.meta.env.DEV && fixturesMode() ? TEST_SCENARIOS : [REAL_SCENARIO]);

/** True when Settings reads and saves the Dataverse setup tables (the real data set, in the host). */
export const liveSetup = (scenarioId: string) => DATA_SOURCES.setup === "dataverse" && scenarioId === "snap" && inPowerAppsHost();

/** True when the app role comes from the signed-in user's Dataverse security roles. */
export const rolesEnforced = () => ENFORCE_DATAVERSE_ROLES && inPowerAppsHost();

/** The Dataverse user is read once per app session (changing the data set does not read it again). */
let hostUser: Promise<CurrentUser> | null = null;
const dataverseUser: UserRepository = {
  currentUser: () => {
    if (!hostUser) hostUser = new DataverseUserRepository().currentUser();
    return hostUser;
  },
};
/** In the host while roles are not enforced: the real signed-in name, Admin with Test tools (role switch only). */
const hostDevUser: UserRepository = {
  currentUser: async () => ({ id: "host-user", name: await hostUserName(), role: "admin", testTools: true }),
};

/** Dataverse users, read once per app session. */
let peopleP: Promise<Person[]> | null = null;
const dataversePeople = () => (peopleP ||= listDataversePeople().then((r) => { if (r.note) console.warn(r.note); return r.people; }).catch((e) => { peopleP = null; throw e; }));

export function createRepositories(scenario: ScenarioDef): Repositories {
  if (liveSetup(scenario.id)) {
    const base = createSessionRepositories();
    const setupRepo = createDataverseSetupRepository(base.setup, dataversePeople);
    // Operations use the setup that was read last (rules and action types), so it is not read twice.
    let lastSetup: Promise<Setup> | null = null;
    const setup = { ...setupRepo, load: () => (lastSetup = setupRepo.load()) };
    return {
      ...base,
      reference: new DataverseReferenceRepository(dataversePeople),
      setup,
      operations: DATA_SOURCES.operations === "dataverse"
        ? createDataverseOperationsRepository(base.operations, { setup: () => lastSetup || setup.load(), people: dataversePeople })
        : base.operations,
      snapshots: liveSnapshots() ? new DataverseChargeSnapshotRepository() : base.snapshots,
      user: rolesEnforced() ? dataverseUser : hostDevUser,
    };
  }
  // Published build outside the host: nothing to show (App shows how to open the app in Power Apps).
  if (!import.meta.env.DEV) return createSessionRepositories();
  const mock = createMockRepositories(scenario);
  const pending = (name: string) => {
    throw new NotConnectedError(name, "Its table is still being created. Keep it on \"mock\" in src/config/dataSources.ts.");
  };
  if (DATA_SOURCES.dotcareFeed === "dataverse") pending("Dotcare feed");
  if (DATA_SOURCES.planning === "dataverse") pending("Planning");
  return {
    ...mock,
    reference: DATA_SOURCES.businessUnits === "dataverse" && inPowerAppsHost()
      ? new DataverseReferenceRepository(() => mock.reference.listPeople())
      : mock.reference,
    setup: mock.setup,
    snapshots: isSnapshotScenario(scenario.id) && liveSnapshots() ? new DataverseChargeSnapshotRepository() : mock.snapshots,
    user: rolesEnforced() ? dataverseUser : inPowerAppsHost() ? hostDevUser : mock.user,
  };
}

export type { Repositories } from "./repositories";
export type { ScenarioDef } from "./scenarios";
