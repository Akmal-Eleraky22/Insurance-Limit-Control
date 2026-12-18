/**
 * Dataverse implementation for the existing shared table Business Unit.
 *
 * Business Unit: `businessunit`, generated service from `pa app add data-source --connector dataverse --table businessunit`.
 *   Columns used: businessunitid, name, isdisabled (standard columns, confirmed in the generated model).
 *   The Business Unit table has no Dotcare code column; BU → Dotcare code lives in the Insurance Limit
 *   Control mapping (SetupRepository.buMappings).
 *
 * People: the enabled systemusers (peopleDataverse.ts), when the setup is live (their ids are what a subscription's
 * recipients point at). Otherwise the mock directory is used, because the other data sets have their own mock people.
 * Business units and people are switched on separately: the live "SQL snapshots" data set has no business unit (one
 * pseudo unit), so it reads the people but not the Business Unit table.
 *
 * There is no Department table (17 Dec data model): source department codes map straight to a limit group in
 * SetupRepository.departmentMappings.
 */
import { BusinessunitsService } from "../../generated/services/BusinessunitsService";
import type { BusinessUnit, Person } from "../../domain/types";
import type { ReferenceDataRepository } from "../repositories";
import { listEnabledUsers } from "./peopleDataverse";

export class DataverseReferenceRepository implements ReferenceDataRepository {
  /** `fallback` answers for whatever is not live. */
  constructor(private readonly fallback: ReferenceDataRepository, private readonly live: { units: boolean; people: boolean }) {}

  async listBusinessUnits(): Promise<BusinessUnit[]> {
    if (!this.live.units) return this.fallback.listBusinessUnits();
    const r = await BusinessunitsService.getAll({ select: ["businessunitid", "name", "isdisabled"], orderBy: ["name asc"] });
    if (!r.success) throw new Error("Business Units could not be loaded from Dataverse: " + (r.error?.message || "unknown error"));
    return (r.data || []).map((b) => ({ id: b.businessunitid, name: b.name, active: !b.isdisabled }));
  }

  /** People are the enabled Dataverse users (read only) when the setup is live, otherwise the mock directory. */
  async listPeople(): Promise<Person[]> {
    return this.live.people ? listEnabledUsers() : this.fallback.listPeople();
  }
}
