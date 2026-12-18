/**
 * Action Type (ilc_actiontype) ↔ the app's ActionType. Pure: no SDK import, so the calculation checks test it.
 *
 *   App                Dataverse
 *   name               ilc_name (required, 100 characters); also the primary name ilc_actiontypename, so Dataverse views show it
 *   owner              ilc_ownerteam (choice; the app shows the same labels, see TEAMS)
 *   direction          ilc_direction: Increase / Decrease / Either (the app says "Both" for Either)
 *   scope              ilc_levels (multi-select): Specialty, Doctor, Diagnosis. "Account" is always saved, because an
 *                      action for the whole account is always allowed. Service has no choice in Dataverse yet,
 *                      so it is not saved (see SERVICE_LEVEL_MISSING); once a "Service" choice is added and the data
 *                      source refreshed, it is saved and read with no code change.
 *   dueDays            ilc_defaultduedays (required)
 *   active             ilc_active (Yes/No)
 *   segment            no column: true for an "Increase" type owned by the CRM Campaign Manager (asks for a patient segment)
 *
 * Only active records (statecode 0) are read.
 */
import { Ilc_actiontypesilc_direction, Ilc_actiontypesilc_levels, Ilc_actiontypesilc_ownerteam } from "../../generated/models/Ilc_actiontypesModel";
import { CRM_TEAM } from "../../domain/constants";
import { toNumber } from "../../domain/engine/snapshots";
import type { ActionType, ScopeField } from "../../domain/types";

/** Columns read from Dataverse. */
export const ACTION_TYPE_COLUMNS = ["ilc_actiontypeid", "ilc_name", "ilc_ownerteam", "ilc_direction", "ilc_levels", "ilc_defaultduedays", "ilc_active"];

export interface DataverseActionTypeRow {
  ilc_actiontypeid: string;
  ilc_name?: unknown;
  ilc_ownerteam?: unknown;
  ilc_direction?: unknown;
  ilc_levels?: unknown;
  ilc_defaultduedays?: unknown;
  ilc_active?: unknown;
}

/** What is written on create or update. */
export interface DataverseActionTypeRecord {
  ilc_actiontypename: string;
  ilc_name: string;
  ilc_ownerteam: number;
  ilc_direction: number;
  ilc_levels: number[];
  ilc_defaultduedays: number;
  ilc_active: boolean;
}

const LEVEL_SCOPE: Record<string, ScopeField> = { Specialty: "spec", Doctor: "doc", Diagnosis: "dx", Service: "svc" };
const SCOPE_ORDER: ScopeField[] = ["spec", "dx", "doc", "svc"];

/** True while Action Type › Levels has no "Service" choice: Service as a scope field cannot be saved. */
export const SERVICE_LEVEL_MISSING = !Object.values(Ilc_actiontypesilc_levels).includes("Service" as never);

const labelOf = (choices: Record<number, string>, v: unknown): string | undefined => (v == null || v === "" ? undefined : choices[toNumber(v)]);
const valueOf = (choices: Record<number, string>, label: string): number | undefined => {
  const hit = Object.entries(choices).find(([, l]) => l === label);
  return hit ? Number(hit[0]) : undefined;
};
const listOf = (v: unknown): number[] =>
  Array.isArray(v) ? v.map(toNumber) : typeof v === "string" ? v.split(",").filter((x) => x.trim()).map(toNumber) : typeof v === "number" ? [v] : [];
const yes = (v: unknown) => v === true || v === 1 || v === "1" || v === "true" || v === "Yes";
const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

/** Is this id a Dataverse GUID (an existing record), or an app id for a new one? */
export const isGuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

export function actionTypeFromDataverse(r: DataverseActionTypeRow): ActionType {
  const owner = labelOf(Ilc_actiontypesilc_ownerteam, r.ilc_ownerteam) || "";
  const d = labelOf(Ilc_actiontypesilc_direction, r.ilc_direction);
  const direction: ActionType["direction"] = d === "Increase" || d === "Decrease" ? d : "Both";
  const levels = new Set(listOf(r.ilc_levels).map((k) => LEVEL_SCOPE[Ilc_actiontypesilc_levels[k as keyof typeof Ilc_actiontypesilc_levels]]).filter(Boolean));
  return {
    id: r.ilc_actiontypeid,
    name: text(r.ilc_name).trim(),
    owner,
    scope: SCOPE_ORDER.filter((k) => levels.has(k)),
    direction,
    dueDays: Math.max(0, Math.round(toNumber(r.ilc_defaultduedays))),
    segment: direction === "Increase" && owner === CRM_TEAM,
    active: r.ilc_active == null ? true : yes(r.ilc_active),
  };
}

/** The record to write, and the scope fields Dataverse cannot hold yet. Throws when a choice is not in Dataverse. */
export function actionTypeToDataverse(t: ActionType): { record: DataverseActionTypeRecord; dropped: ScopeField[] } {
  const owner = valueOf(Ilc_actiontypesilc_ownerteam, t.owner);
  if (owner == null) throw new Error(`Owner team "${t.owner}" is not a choice of Action Type › Owner Team in Dataverse.`);
  const direction = valueOf(Ilc_actiontypesilc_direction, t.direction === "Both" ? "Either" : t.direction);
  if (direction == null) throw new Error(`Direction "${t.direction}" is not a choice of Action Type › Direction in Dataverse.`);
  const levelLabel: Record<ScopeField, string> = { spec: "Specialty", doc: "Doctor", dx: "Diagnosis", svc: "Service" };
  const levels: number[] = [];
  const account = valueOf(Ilc_actiontypesilc_levels, "Account");
  if (account != null) levels.push(account);
  const dropped: ScopeField[] = [];
  SCOPE_ORDER.filter((k) => t.scope.includes(k)).forEach((k) => {
    const v = valueOf(Ilc_actiontypesilc_levels, levelLabel[k]);
    if (v == null) dropped.push(k);
    else levels.push(v);
  });
  return {
    record: { ilc_actiontypename: t.name.trim(), ilc_name: t.name.trim(), ilc_ownerteam: owner, ilc_direction: direction, ilc_levels: levels, ilc_defaultduedays: Math.max(0, Math.round(t.dueDays)), ilc_active: t.active },
    dropped,
  };
}
