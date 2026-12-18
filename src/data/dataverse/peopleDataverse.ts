/**
 * People who can receive alerts and summaries: the enabled, interactive Dataverse users (systemuser).
 *   1. systemusers?$filter=isdisabled eq false and accessmode eq 0  (all pages)
 *   2. the users holding an Insurance Limit Control security role directly, with those roles
 *      (systemuserroles_association/any(...)), which gives the app role: Admin, User or View Only.
 * Users without one of the three roles are listed as "No access": they can still be picked, but doctor-level
 * alerts only go to Admin and User (DOCTOR_LEVEL_ROLES). Roles held only through a team are not read here.
 */
import { getClient } from "@microsoft/power-apps/data";
import { dataSourcesInfo } from "../../../.power/schemas/appschemas/dataSourcesInfo";
import { roleFromDataverseRoles } from "../../domain/securityRoles";
import type { Person } from "../../domain/types";

interface UserRow { systemuserid: string; fullname?: string; systemuserroles_association?: { name?: string }[] }
interface Page<T> { success: boolean; data?: T[]; skipToken?: string; error?: { message?: string } }

export async function listDataversePeople(): Promise<{ people: Person[]; note: string }> {
  const client = getClient(dataSourcesInfo);
  const users: UserRow[] = [];
  let skipToken: string | undefined;
  for (let page = 0; page < 40; page++) {
    const r = (await client.retrieveMultipleRecordsAsync<UserRow>("systemusers", {
      filter: "isdisabled eq false and accessmode eq 0", select: ["systemuserid", "fullname"], orderBy: ["fullname asc"], maxPageSize: 5000, ...(skipToken ? { skipToken } : {}),
    } as never)) as Page<UserRow>;
    if (!r.success) throw new Error("Users could not be loaded from Dataverse: " + (r.error?.message || "unknown error"));
    users.push(...(r.data || []));
    skipToken = r.skipToken;
    if (!skipToken) break;
  }
  const roles = new Map<string, string[]>();
  let note = "";
  try {
    const r = (await client.retrieveMultipleRecordsAsync<UserRow>("systemusers", {
      filter: "isdisabled eq false and systemuserroles_association/any(x: startswith(x/name,'Insurance Limit Control'))",
      select: ["systemuserid"], expand: ["systemuserroles_association($select=name)"],
    } as never)) as Page<UserRow>;
    if (!r.success) note = "Security roles of other users could not be read: " + (r.error?.message || "unknown error");
    else (r.data || []).forEach((u) => roles.set(u.systemuserid, (u.systemuserroles_association || []).map((x) => x.name || "")));
  } catch (e) {
    note = "Security roles of other users could not be read: " + (e instanceof Error ? e.message : String(e));
  }
  const people = users
    .filter((u) => u.systemuserid && (u.fullname || "").trim())
    .map((u) => ({ id: u.systemuserid, name: (u.fullname || "").trim(), role: roleFromDataverseRoles(roles.get(u.systemuserid) || []) }));
  return { people, note };
}
