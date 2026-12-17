/**
 * Repository factory: picks mock or Dataverse per repository from src/config/dataSources.ts.
 * Insurance Limit Control tables are still being created, so only the reference repository has a
 * Dataverse implementation today. Others fall back to mock with a clear error if switched early.
 */
import { DATA_SOURCES } from "../config/dataSources";
import type { Repositories } from "./repositories";
import { DataverseReferenceRepository } from "./dataverse/referenceDataverse";
import { NotConnectedError } from "./dataverse/notConnected";
import { createMockRepositories } from "./mock/mockRepositories";
import type { ScenarioDef } from "./mock/scenarios";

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
        ? new DataverseReferenceRepository(() => mock.reference.listDepartments(), () => mock.reference.listPeople())
        : mock.reference,
  };
}

export type { Repositories } from "./repositories";
export { SCENARIOS } from "./mock/scenarios";
export type { ScenarioDef } from "./mock/scenarios";
