/**
 * Dataverse security roles of Insurance Limit Control → the app's role.
 *
 * The three roles are created in the Power Platform admin center (not by this app). Dataverse keeps one copy of a
 * role per business unit, each with its own id, so roles are matched by NAME, never by id.
 * A user can hold several roles (assigned directly or through a team). The highest one wins:
 *   Admin > User > View Only.
 * A user with none of them gets "none": no screens and no actions (a No access page), never a default role.
 */
import type { RoleKey } from "./types";

export const ILC_ROLE_NAMES = {
  admin: "Insurance Limit Control - Admin",
  analyst: "Insurance Limit Control - User",
  viewer: "Insurance Limit Control - View Only",
} as const;

/** The app roles that come from Dataverse, highest first. */
export const DATAVERSE_ROLE_ORDER = ["admin", "analyst", "viewer"] as const;
export type DataverseRoleKey = (typeof DATAVERSE_ROLE_ORDER)[number];

/** Spaces trimmed and collapsed, case ignored. Hyphens are not normalised: the name must use the plain hyphen. */
const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Which of the three roles a set of Dataverse role names contains (ignores every other role). */
export function matchedIlcRoles(roleNames: string[]): DataverseRoleKey[] {
  const have = new Set(roleNames.map(norm));
  return DATAVERSE_ROLE_ORDER.filter((k) => have.has(norm(ILC_ROLE_NAMES[k])));
}

/** The app role for a user's Dataverse role names: the highest matching role, or "none". */
export function roleFromDataverseRoles(roleNames: string[]): RoleKey {
  return matchedIlcRoles(roleNames)[0] ?? "none";
}
