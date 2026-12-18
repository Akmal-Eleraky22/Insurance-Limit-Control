/**
 * Repository factory: picks mock or Dataverse per repository from src/config/dataSources.ts.
 * Connected today: Business Unit (optional switch), and for the "SQL snapshots" data set inside the Power Apps host
 * the SQL snapshot tables (Charge Per Unique Patient and its details) and Action Type (Settings › Action types). Insurance Limit Control settings
 * and operational tables are still on mock; switching them early throws a clear error.
 *
 * The signed-in user and their role: with ENFORCE_DATAVERSE_ROLES (src/config/security.ts) on, inside the Power Apps
 * host ALWAYS from Dataverse (security roles), whatever the data set, so authorization never comes from mock data or
 * Test tools. While it is off (development), and always outside the host, a mock Admin with Test tools.
 */
import { DATA_SOURCES } from "../config/dataSources";
import { inPowerAppsHost } from "../config/host";
import { ENFORCE_DATAVERSE_ROLES } from "../config/security";
import type { ActionType } from "../domain/types";
import type { CurrentUser, Repositories, SetupRepository, UserRepository } from "./repositories";
import { DataverseActionTypeRepository } from "./dataverse/actionTypesDataverse";
import { DataverseChargeSnapshotRepository } from "./dataverse/chargeSnapshotsDataverse";
import { DataverseReferenceRepository } from "./dataverse/referenceDataverse";
import { DataverseUserRepository } from "./dataverse/userDataverse";
import { NotConnectedError } from "./dataverse/notConnected";
import { createMockRepositories } from "./mock/mockRepositories";
import { SCENARIOS, type ScenarioDef } from "./mock/scenarios";

/** True when the "SQL snapshots" data set reads the real Dataverse tables. */
export const liveSnapshots = () => DATA_SOURCES.chargeSnapshots === "dataverse" && inPowerAppsHost();

/** The data set the app opens on: the SQL snapshots when they are live, otherwise the demo month. */
export const defaultScenario = (): ScenarioDef => SCENARIOS.find((s) => s.id === (liveSnapshots() ? "snap" : "demo")) || SCENARIOS[0];

/** True when Settings › Action types reads and writes the Dataverse table (real data set, in the host). */
export const liveActionTypes = (scenarioId: string) => DATA_SOURCES.actionTypes === "dataverse" && scenarioId === "snap" && inPowerAppsHost();

/** The setup of a data set, with its action types from Dataverse instead of the prototype's. */
function withDataverseActionTypes(base: SetupRepository): SetupRepository {
  const types = new DataverseActionTypeRepository();
  return {
    ...base,
    load: async () => ({ ...(await base.load()), actionTypes: await types.list() }),
    upsert: (collection, record) => (collection === "actionTypes" ? types.save(record as ActionType) : base.upsert(collection, record)),
    remove: (collection, id) => (collection === "actionTypes" ? types.remove(id) : base.remove(collection, id)),
  };
}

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

export function createRepositories(scenario: ScenarioDef): Repositories {
  const mock = createMockRepositories(scenario);
  const pending = (name: string) => {
    throw new NotConnectedError(name, "Its table is still being created. Keep it on \"mock\" in src/config/dataSources.ts.");
  };
  if (DATA_SOURCES.setup === "dataverse") pending("Setup");
  if (DATA_SOURCES.dotcareFeed === "dataverse") pending("Dotcare feed");
  if (DATA_SOURCES.operations === "dataverse") pending("Operations");
  if (DATA_SOURCES.planning === "dataverse") pending("Planning");
  return {
    ...mock,
    reference:
      DATA_SOURCES.businessUnits === "dataverse"
        ? new DataverseReferenceRepository(() => mock.reference.listPeople())
        : mock.reference,
    setup: liveActionTypes(scenario.id) ? withDataverseActionTypes(mock.setup) : mock.setup,
    snapshots: scenario.id === "snap" && liveSnapshots() ? new DataverseChargeSnapshotRepository() : mock.snapshots,
    user: rolesEnforced() ? dataverseUser : mock.user,
  };
}

export type { Repositories } from "./repositories";
export { SCENARIOS } from "./mock/scenarios";
export type { ScenarioDef } from "./mock/scenarios";
