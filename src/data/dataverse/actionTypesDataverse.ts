/**
 * Action types from the Dataverse table Action Type (ilc_actiontype): read, create and update.
 * Column mapping: ./actionTypeMapping.ts. Generated service: src/generated/services/Ilc_actiontypesService.ts.
 */
import { Ilc_actiontypesService } from "../../generated/services/Ilc_actiontypesService";
import type { ActionType } from "../../domain/types";
import { ACTION_TYPE_COLUMNS, actionTypeFromDataverse, actionTypeToDataverse, isGuid, type DataverseActionTypeRow } from "./actionTypeMapping";

interface Result<T> { success: boolean; data?: T; skipToken?: string; error?: { message?: string } }
const fail = (what: string, r: Result<unknown>) => new Error(`${what}: ${r.error?.message || "Dataverse did not accept the request"}`);

export class DataverseActionTypeRepository {
  async list(): Promise<ActionType[]> {
    const out: ActionType[] = [];
    let skipToken: string | undefined;
    for (let page = 0; page < 20; page++) {
      const r = (await Ilc_actiontypesService.getAll({ select: ACTION_TYPE_COLUMNS, filter: "statecode eq 0", orderBy: ["ilc_name asc"], maxPageSize: 5000, ...(skipToken ? { skipToken } : {}) } as never)) as Result<DataverseActionTypeRow[]>;
      if (!r.success) throw fail("Action types could not be loaded from Dataverse", r);
      (r.data || []).forEach((row) => out.push(actionTypeFromDataverse(row)));
      skipToken = r.skipToken;
      if (!skipToken) break;
    }
    return out;
  }

  /** Update an existing record (Dataverse id), otherwise create a new one; Dataverse gives it its id. */
  async save(t: ActionType): Promise<void> {
    const { record } = actionTypeToDataverse(t);
    const r = (isGuid(t.id)
      ? await Ilc_actiontypesService.update(t.id, record as never)
      : await Ilc_actiontypesService.create({ ...record, statecode: 0 } as never)) as Result<unknown>;
    if (!r.success) throw fail(`Action type "${t.name}" could not be saved`, r);
  }

  async remove(id: string): Promise<void> {
    if (!isGuid(id)) return;
    await Ilc_actiontypesService.delete(id);
  }
}
