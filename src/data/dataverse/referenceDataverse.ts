/**
 * Dataverse implementation for the existing shared table Business Unit.
 *
 * Business Unit: `businessunit`, generated service from `pa app add data-source --connector dataverse --table businessunit`.
 *   Columns used: businessunitid, name, isdisabled (standard columns, confirmed in the generated model).
 *   The Business Unit table has no Dotcare code column; BU → Dotcare code lives in the Insurance Limit
 *   Control mapping (SetupRepository.buMappings).
 *
 * There is no Department table (17 Dec data model): source department codes map straight to a limit group in
 * SetupRepository.departmentMappings.
 */
import { BusinessunitsService } from "../../generated/services/BusinessunitsService";
import type { BusinessUnit, Person } from "../../domain/types";
import type { ReferenceDataRepository } from "../repositories";

export class DataverseReferenceRepository implements ReferenceDataRepository {
  constructor(private readonly fallbackPeople: () => Promise<Person[]>) {}

  async listBusinessUnits(): Promise<BusinessUnit[]> {
    const r = await BusinessunitsService.getAll({ select: ["businessunitid", "name", "isdisabled"], orderBy: ["name asc"] });
    if (!r.success) throw new Error("Business Units could not be loaded from Dataverse: " + (r.error?.message || "unknown error"));
    return (r.data || []).map((b) => ({ id: b.businessunitid, name: b.name, active: !b.isdisabled }));
  }

  /** People come from systemuser and their security roles (Phase 2). Until that source is added, the mock directory is used. */
  async listPeople(): Promise<Person[]> {
    return this.fallbackPeople();
  }
}
