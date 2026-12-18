/**
 * Insurance Limit Control setup tables ↔ the app's records. Pure: no SDK import, so the calculation checks test it.
 *
 * Account (standard table `account`)
 *   id ← accountid · name ← name · dotcareCode ← ilc_dotcareaccountcode (unique key; = the contractor text SQL sends)
 *   Only accounts with a Dotcare account code take part in Insurance Limit Control. The app writes only that code.
 *
 * Limit Rule (ilc_limitrule)
 *   accountId ← _ilc_account_value (lookup, written as ilc_Account@odata.bind) · group ← ilc_limitgroup
 *   buId ← ilc_businessunitcode ("All" = all business units) · limit ← ilc_limitamount
 *   amber ← ilc_amberatpercent · red ← ilc_redatpercent · min ← ilc_minimumsample · rush ← ilc_rushdaythresholdpercent
 *   from ← ilc_effectivefrom · to ← ilc_effectiveto · status ← statecode (0 Active, 1 Inactive)
 *   ilc_limitrulename (required) is written as "Account · Business units · Group".
 *
 * Department group (ilc_departmentgroup)
 *   dotcareCode and name ← ilc_dotcaredepartmentcode (the department text SQL sends) · limitGroup ← ilc_limitgroup
 *   active ← statecode
 */
import { Ilc_limitrulesilc_limitgroup } from "../../generated/models/Ilc_limitrulesModel";
import { GROUP_LABEL } from "../../domain/constants";
import { normalizeDataDate, toNumber } from "../../domain/engine/snapshots";
import type { Account, DepartmentMapping, LimitGroup, LimitRule } from "../../domain/types";

const GROUP_OF: Record<string, LimitGroup> = { "OPD & ER": "OPD_ER", INP: "INP", ICU: "ICU" };
const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
/** Choice value → app limit group (the three tables use the same labels). */
export const groupFromChoice = (v: unknown): LimitGroup | null => GROUP_OF[Ilc_limitrulesilc_limitgroup[toNumber(v) as keyof typeof Ilc_limitrulesilc_limitgroup]] || null;
export const choiceOfGroup = (g: LimitGroup): number => Number(Object.entries(Ilc_limitrulesilc_limitgroup).find(([, l]) => GROUP_OF[l] === g)![0]);
const inactive = (v: unknown) => v === 1 || v === "1" || v === "Inactive";
const state = (active: boolean) => (active ? { statecode: 0, statuscode: 1 } : { statecode: 1, statuscode: 2 });
const day = (v: unknown) => (v ? normalizeDataDate(text(v)) || "" : "");

export const ACCOUNT_COLUMNS = ["accountid", "name", "ilc_dotcareaccountcode", "statecode"];
export const LIMIT_RULE_COLUMNS = ["ilc_limitruleid", "_ilc_account_value", "ilc_limitgroup", "ilc_businessunitcode", "ilc_limitamount", "ilc_amberatpercent", "ilc_redatpercent", "ilc_minimumsample", "ilc_rushdaythresholdpercent", "ilc_effectivefrom", "ilc_effectiveto", "statecode"];
export const DEPARTMENT_GROUP_COLUMNS = ["ilc_departmentgroupid", "ilc_dotcaredepartmentcode", "ilc_limitgroup", "statecode"];

export function accountFromDataverse(r: Record<string, unknown>): Account {
  return { id: text(r.accountid), name: text(r.name).trim(), dotcareCode: text(r.ilc_dotcareaccountcode).trim(), active: !inactive(r.statecode), ownerTeam: "Insurance team" };
}
/** Only the Dotcare account code is written: the Account table is shared with other apps. Empty takes the account out. */
export const accountToDataverse = (a: Account) => ({ ilc_dotcareaccountcode: a.dotcareCode.trim() || null });

export function limitRuleFromDataverse(r: Record<string, unknown>): LimitRule | null {
  const group = groupFromChoice(r.ilc_limitgroup);
  const bu = text(r.ilc_businessunitcode).trim();
  if (!group) return null;
  return {
    id: text(r.ilc_limitruleid), accountId: text(r._ilc_account_value), buId: !bu || bu.toLowerCase() === "all" ? "All" : bu, group,
    limit: toNumber(r.ilc_limitamount), amber: toNumber(r.ilc_amberatpercent), red: toNumber(r.ilc_redatpercent), min: toNumber(r.ilc_minimumsample),
    rush: toNumber(r.ilc_rushdaythresholdpercent), from: day(r.ilc_effectivefrom), to: day(r.ilc_effectiveto), status: inactive(r.statecode) ? "Inactive" : "Active",
  };
}
export function limitRuleToDataverse(r: LimitRule, accountName: string) {
  return {
    ilc_limitrulename: `${accountName} · ${r.buId === "All" ? "All business units" : r.buId} · ${GROUP_LABEL[r.group]}`.slice(0, 850),
    "ilc_Account@odata.bind": `/accounts(${r.accountId})`,
    ilc_businessunitcode: r.buId === "All" ? "All" : r.buId,
    ilc_limitgroup: choiceOfGroup(r.group),
    ilc_limitamount: r.limit, ilc_amberatpercent: r.amber, ilc_redatpercent: r.red, ilc_minimumsample: r.min, ilc_rushdaythresholdpercent: r.rush,
    ilc_effectivefrom: r.from, ilc_effectiveto: r.to || null,
    ...state(r.status === "Active"),
  };
}

export function departmentFromDataverse(r: Record<string, unknown>): DepartmentMapping | null {
  const g = groupFromChoice(r.ilc_limitgroup), code = text(r.ilc_dotcaredepartmentcode).trim();
  if (!g || !code) return null;
  return { id: text(r.ilc_departmentgroupid), name: code, dotcareCode: code, limitGroup: g, active: !inactive(r.statecode) };
}
export const departmentToDataverse = (d: DepartmentMapping) => ({ ilc_dotcaredepartmentcode: d.dotcareCode.trim(), ilc_limitgroup: choiceOfGroup(d.limitGroup), ...state(d.active) });
