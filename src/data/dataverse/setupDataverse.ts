/**
 * Setup of the real data set (SQL snapshots inside the Power Apps host), read from and saved to Dataverse:
 *   accounts            Account (only accounts with a Dotcare account code)       src/generated/services/AccountsService.ts
 *   rules               Limit Rule                                                 Ilc_limitrulesService.ts
 *   departmentMappings  Department group                                           Ilc_departmentgroupsService.ts
 *   actionTypes         Action Type                                                actionTypesDataverse.ts
 *   subscriptions       Alert Subscription + Subscription Recipient (→ User)       opsMapping.ts
 * Everything else (care units, BU code mappings, thresholds for new rules, System settings) has no connected table
 * yet: it starts EMPTY or at the app defaults and lives for the session only. No sample data.
 * Column mapping: setupMapping.ts, opsMapping.ts.
 */
import { AccountsService } from "../../generated/services/AccountsService";
import { Ilc_departmentgroupsService } from "../../generated/services/Ilc_departmentgroupsService";
import { Ilc_limitrulesService } from "../../generated/services/Ilc_limitrulesService";
import { Ilc_alertsubscriptionsService } from "../../generated/services/Ilc_alertsubscriptionsService";
import { Ilc_subscriptionrecipientsService } from "../../generated/services/Ilc_subscriptionrecipientsService";
import type { DepartmentMapping, LimitRule, Account, ActionType, AlertSubscription, Person, Setup } from "../../domain/types";
import { RECIPIENT_COLUMNS, recipientToDataverse, SUBSCRIPTION_COLUMNS, subscriptionFromDataverse, subscriptionToDataverse } from "./opsMapping";
import type { SetupRepository } from "../repositories";
import { DataverseActionTypeRepository } from "./actionTypesDataverse";
import { isGuid } from "./actionTypeMapping";
import {
  ACCOUNT_COLUMNS, accountFromDataverse, accountToDataverse, DEPARTMENT_GROUP_COLUMNS, departmentFromDataverse, departmentToDataverse,
  LIMIT_RULE_COLUMNS, limitRuleFromDataverse, limitRuleToDataverse,
} from "./setupMapping";

interface Result<T> { success: boolean; data?: T; skipToken?: string; error?: { message?: string } }
type GetAll = (o: never) => Promise<unknown>;
const fail = (what: string, r: Result<unknown>) => new Error(`${what}: ${r.error?.message || "Dataverse did not accept the request"}`);

async function readAll(what: string, getAll: GetAll, options: Record<string, unknown>): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  let skipToken: string | undefined;
  for (let page = 0; page < 50; page++) {
    const r = (await getAll({ ...options, maxPageSize: 5000, ...(skipToken ? { skipToken } : {}) } as never)) as Result<Record<string, unknown>[]>;
    if (!r.success) throw fail(`${what} could not be loaded from Dataverse`, r);
    out.push(...(r.data || []));
    skipToken = r.skipToken;
    if (!skipToken) break;
  }
  return out;
}
const check = (what: string) => (r: unknown) => { if (!(r as Result<unknown>).success) throw fail(what, r as Result<unknown>); };

/** people: the users who can receive messages (for the recipient names). */
export function createDataverseSetupRepository(base: SetupRepository, people: () => Promise<Person[]>): SetupRepository {
  const types = new DataverseActionTypeRepository();
  let accountNames = new Map<string, string>();
  /** Subscription id (AS-…) → row id, and its recipient rows (user id → recipient row id). */
  let subRows = new Map<string, string>();
  let recipients = new Map<string, Map<string, string>>();

  const saveRecipients = async (rowId: string, s: AlertSubscription) => {
    const have = recipients.get(rowId) || new Map<string, string>();
    const want = new Set(s.people.filter(isGuid));
    const names = new Map((await people()).map((p) => [p.id, p.name]));
    for (const [userId, recipientRow] of have) if (!want.has(userId)) await Ilc_subscriptionrecipientsService.delete(recipientRow);
    for (const userId of want) if (!have.has(userId)) {
      await Ilc_subscriptionrecipientsService.create(recipientToDataverse(rowId, userId, names.get(userId) || userId) as never).then(check("A recipient could not be saved"));
    }
  };
  return {
    ...base,
    async load(): Promise<Setup> {
      const [setup, accounts, rules, departments, actionTypes, subs, recips] = await Promise.all([
        base.load(),
        readAll("Accounts", (o) => AccountsService.getAll(o), { select: ACCOUNT_COLUMNS, filter: "statecode eq 0", orderBy: ["name asc"] }),
        readAll("Limit rules", (o) => Ilc_limitrulesService.getAll(o), { select: LIMIT_RULE_COLUMNS }),
        readAll("Department groups", (o) => Ilc_departmentgroupsService.getAll(o), { select: DEPARTMENT_GROUP_COLUMNS, orderBy: ["ilc_dotcaredepartmentcode asc"] }),
        types.list(),
        readAll("Alert subscriptions", (o) => Ilc_alertsubscriptionsService.getAll(o), { select: SUBSCRIPTION_COLUMNS, orderBy: ["ilc_subscriptionid asc"] }),
        readAll("Subscription recipients", (o) => Ilc_subscriptionrecipientsService.getAll(o), { select: RECIPIENT_COLUMNS, filter: "statecode eq 0" }),
      ]);
      recipients = new Map();
      recips.forEach((r) => {
        const sub = String(r._ilc_alertsubscription_value || ""), user = String(r._ilc_recipient_value || ""), row = String(r.ilc_subscriptionrecipientid || "");
        if (!sub || !user) return;
        if (!recipients.has(sub)) recipients.set(sub, new Map());
        recipients.get(sub)!.set(user, row);
      });
      const all = accounts.map(accountFromDataverse);
      accountNames = new Map(all.map((a) => [a.id, a.name]));
      const taking = new Set(all.filter((a) => a.dotcareCode).map((a) => a.id));
      subRows = new Map();
      const subscriptions: AlertSubscription[] = [], subscriptionNotes: string[] = [];
      subs.forEach((r) => {
        const rowId = String(r.ilc_alertsubscriptionid || "");
        const read = subscriptionFromDataverse(r, [...(recipients.get(rowId)?.keys() || [])], taking);
        if ("skipped" in read) { subscriptionNotes.push(read.skipped); return; }
        subRows.set(read.sub.id, read.rowId);
        subscriptions.push(read.sub);
      });
      return {
        ...setup,
        accounts: all.filter((a) => a.dotcareCode),
        accountChoices: all.filter((a) => !a.dotcareCode).map((a) => ({ id: a.id, name: a.name })),
        rules: rules.map(limitRuleFromDataverse).filter((r): r is LimitRule => !!r),
        departmentMappings: departments.map(departmentFromDataverse).filter((d): d is DepartmentMapping => !!d),
        actionTypes,
        subscriptions,
        subscriptionNotes,
      };
    },
    async upsert(collection, record) {
      if (collection === "accounts") {
        const a = record as Account;
        if (!isGuid(a.id)) throw new Error("Choose an account from the Dataverse Account table.");
        await AccountsService.update(a.id, accountToDataverse(a) as never).then(check(`Account "${a.name}" could not be saved`));
        return;
      }
      if (collection === "rules") {
        const r = record as LimitRule, fields = limitRuleToDataverse(r, accountNames.get(r.accountId) || "Account");
        // An existing rule keeps its name in Dataverse (for example "LR-01").
        if (isGuid(r.id)) { const { ilc_limitrulename: _keep, ...update } = fields; void _keep; await Ilc_limitrulesService.update(r.id, update as never).then(check("The limit rule could not be saved")); }
        else {
          const { statecode, statuscode, ...create } = fields;
          const made = (await Ilc_limitrulesService.create(create as never)) as Result<{ ilc_limitruleid?: string }>;
          check("The limit rule could not be saved")(made);
          if (statecode !== 0 && made.data?.ilc_limitruleid) await Ilc_limitrulesService.update(made.data.ilc_limitruleid, { statecode, statuscode } as never).then(check("The limit rule status could not be saved"));
        }
        return;
      }
      if (collection === "departmentMappings") {
        const d = record as DepartmentMapping, fields = departmentToDataverse(d);
        if (isGuid(d.id)) await Ilc_departmentgroupsService.update(d.id, fields as never).then(check(`Department "${d.dotcareCode}" could not be saved`));
        else {
          const { statecode, statuscode, ...create } = fields;
          const made = (await Ilc_departmentgroupsService.create(create as never)) as Result<{ ilc_departmentgroupid?: string }>;
          check(`Department "${d.dotcareCode}" could not be saved`)(made);
          if (statecode !== 0 && made.data?.ilc_departmentgroupid) await Ilc_departmentgroupsService.update(made.data.ilc_departmentgroupid, { statecode, statuscode } as never).then(check("The department status could not be saved"));
        }
        return;
      }
      if (collection === "actionTypes") return types.save(record as ActionType);
      if (collection === "subscriptions") {
        const sub = record as AlertSubscription, fields = subscriptionToDataverse(sub);
        let rowId = subRows.get(sub.id);
        if (rowId) await Ilc_alertsubscriptionsService.update(rowId, fields as never).then(check(`Subscription ${sub.id} could not be saved`));
        else {
          const { statecode, statuscode, ...create } = fields;
          // Empty lookups are left out when creating; the subscription id is numbered by Dataverse (AS-…).
          const made = (await Ilc_alertsubscriptionsService.create(Object.fromEntries(Object.entries(create).filter(([, v]) => v !== null)) as never)) as Result<{ ilc_alertsubscriptionid?: string }>;
          check("The subscription could not be saved")(made);
          rowId = made.data?.ilc_alertsubscriptionid;
          if (!rowId) throw new Error("The subscription was saved, but Dataverse did not return its id. Reload the app.");
          if (statecode !== 0) await Ilc_alertsubscriptionsService.update(rowId, { statecode, statuscode } as never).then(check("The subscription status could not be saved"));
        }
        await saveRecipients(rowId, sub);
        return;
      }
      return base.upsert(collection, record);
    },
    async remove(collection, id) {
      if (collection === "actionTypes") return types.remove(id);
      if (collection === "subscriptions") {
        const rowId = subRows.get(id);
        if (!rowId) return;
        for (const row of (recipients.get(rowId) || new Map()).values()) await Ilc_subscriptionrecipientsService.delete(row);
        await Ilc_alertsubscriptionsService.delete(rowId);
        return;
      }
      if (collection === "departmentMappings" && isGuid(id)) { await Ilc_departmentgroupsService.delete(id); return; }
      if (collection === "accounts" || collection === "rules") throw new Error("Accounts and limit rules are not deleted from here: clear the account's Dotcare code, or set the rule's Valid to.");
      return base.remove(collection, id);
    },
  };
}
