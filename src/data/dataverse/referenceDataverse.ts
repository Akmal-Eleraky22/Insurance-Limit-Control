/**
 * Dataverse implementation for the EXISTING shared tables.
 *
 * Business Unit: `businessunit`, generated service from `pa app add data-source --connector dataverse --table businessunit`.
 *   Columns used: businessunitid, name, isdisabled (standard columns, confirmed in the generated model).
 *   The Business Unit table has no Dotcare code column; BU → Dotcare code lives in the Insurance Limit
 *   Control mapping table (still being created), see SetupRepository.buMappings.
 *
 * Departments: verify access and columns before enabling.
 *   Fill DEPARTMENT_TABLE once confirmed, add the data source, and map the columns below.
 */
import { DATAVERSE_TABLES } from "../../config/dataverseTables";
import { BusinessunitsService } from "../../generated/services/BusinessunitsService";
import type { BusinessUnit, Department, Person } from "../../domain/types";
import type { ReferenceDataRepository } from "../repositories";
import { NotConnectedError } from "./notConnected";

export const DEPARTMENT_TABLE: { logicalName: string | null; idColumn: string | null; nameColumn: string | null; activeFilter: string | null } = {
  logicalName: DATAVERSE_TABLES.department.logicalName,
  idColumn: null,
  nameColumn: null,
  activeFilter: null,
};

export class DataverseReferenceRepository implements ReferenceDataRepository {
  constructor(private readonly fallbackDepartments: () => Promise<Department[]>, private readonly fallbackPeople: () => Promise<Person[]>) {}

  async listBusinessUnits(): Promise<BusinessUnit[]> {
    const r = await BusinessunitsService.getAll({ select: ["businessunitid", "name", "isdisabled"], orderBy: ["name asc"] });
    if (!r.success) throw new Error("Business Units could not be loaded from Dataverse: " + (r.error?.message || "unknown error"));
    return (r.data || []).map((b) => ({ id: b.businessunitid, name: b.name, active: !b.isdisabled }));
  }

  async listDepartments(): Promise<Department[]> {
    if (!DEPARTMENT_TABLE.idColumn || !DEPARTMENT_TABLE.nameColumn) return this.fallbackDepartments();
    throw new NotConnectedError("Departments", "Add the Departments data source and map its columns in src/data/dataverse/referenceDataverse.ts.");
  }

  /** People come from systemuser and their security roles (Phase 2). Until that source is added, the mock directory is used. */
  async listPeople(): Promise<Person[]> {
    return this.fallbackPeople();
  }
}
