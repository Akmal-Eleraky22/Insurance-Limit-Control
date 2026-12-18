/**
 * Operations of the real data set (SQL snapshots inside the Power Apps host), read from and saved to Dataverse:
 *   actions          Action (ilc_action)         needs the limit rule and the action type (both Dataverse rows)
 *   acknowledgements Alert (ilc_alert)           one row per acknowledged alert
 *   activity         Change Log (ilc_changelog)  one row per Activity log entry
 * Rows not written by the app (placeholder rows, other events) are not read. Column mapping: opsMapping.ts.
 * Reschedule items, next-month requests, notifications and month close belong to later phases: session only.
 */
import { getContext } from "@microsoft/power-apps/app";
import { Ilc_actionsService } from "../../generated/services/Ilc_actionsService";
import { Ilc_alertsService } from "../../generated/services/Ilc_alertsService";
import { Ilc_changelogsService } from "../../generated/services/Ilc_changelogsService";
import { iso } from "../../domain/calendar";
import type { Acknowledgement, Action, ActivityEntry, Person, Setup } from "../../domain/types";
import type { OperationsRepository } from "../repositories";
import { isGuid } from "./actionTypeMapping";
import {
  ACTION_COLUMNS, actionFromDataverse, actionHistory, actionToDataverse, ALERT_COLUMNS, acknowledgementFromDataverse, acknowledgementToDataverse,
  activityFromDataverse, activityToDataverse, CHANGELOG_COLUMNS, ruleForAction, stampOf,
} from "./opsMapping";

interface Result<T> { success: boolean; data?: T; skipToken?: string; error?: { message?: string } }
type Row = Record<string, unknown>;
const fail = (what: string, r: Result<unknown>) => new Error(`${what}: ${r.error?.message || "Dataverse did not accept the request"}`);
const check = (what: string) => (r: unknown) => { if (!(r as Result<unknown>).success) throw fail(what, r as Result<unknown>); };

async function readAll(what: string, getAll: (o: never) => Promise<unknown>, options: Record<string, unknown>, maxPages = 20): Promise<Row[]> {
  const out: Row[] = [];
  let skipToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const r = (await getAll({ ...options, maxPageSize: 5000, ...(skipToken ? { skipToken } : {}) } as never)) as Result<Row[]>;
    if (!r.success) throw fail(`${what} could not be loaded from Dataverse`, r);
    out.push(...(r.data || []));
    skipToken = r.skipToken;
    if (!skipToken) break;
  }
  return out;
}

/** The signed-in user's systemuser id, for the "by" lookups (null when the host does not give it). */
let meP: Promise<string | null> | null = null;
const me = () => (meP ||= getContext().then((c) => { const id = (c.user.systemUserId || "").trim(); return isGuid(id) ? id : null; }).catch(() => null));

export function createDataverseOperationsRepository(
  base: OperationsRepository,
  ctx: { setup: () => Promise<Setup>; people: () => Promise<Person[]> },
): OperationsRepository {
  /** Action number (AC-…) → row id. */
  let actionRows = new Map<string, string>();

  return {
    ...base,
    async load() {
      const [ops, setup, people, actionRowsRead, alertRows, logRows] = await Promise.all([
        base.load(), ctx.setup(), ctx.people(),
        readAll("Actions", (o) => Ilc_actionsService.getAll(o), { select: ACTION_COLUMNS, orderBy: ["createdon desc"] }),
        readAll("Acknowledged alerts", (o) => Ilc_alertsService.getAll(o), { select: ALERT_COLUMNS, filter: "ilc_ackon ne null" }),
        // The newest 5,000 Activity log rows.
        readAll("Activity log", (o) => Ilc_changelogsService.getAll(o), { select: CHANGELOG_COLUMNS, orderBy: ["createdon desc"] }, 1),
      ]);
      const names = new Map(people.map((p) => [p.id, p.name]));
      const nameOf = (id: string) => names.get(id) || (id ? "Unknown user" : "System");
      const activity = logRows.map((r) => activityFromDataverse(r, nameOf)).filter((e): e is ActivityEntry => !!e);
      const acks: Record<string, Acknowledgement> = {};
      alertRows.forEach((r) => { const a = acknowledgementFromDataverse(r, nameOf); if (a && !acks[a.alertId]) acks[a.alertId] = a.ack; });
      actionRows = new Map();
      const actions: Action[] = [];
      actionRowsRead.forEach((r) => {
        const read = actionFromDataverse(r, setup.rules, setup.actionTypes);
        if (!read || actionRows.has(read.action.id)) return;
        actionRows.set(read.action.id, read.rowId);
        actions.push({ ...read.action, history: actionHistory(read.action, nameOf(String(r._createdby_value || "")), stampOf(r.createdon).at, activity) });
      });
      return { ...ops, acks, actions, activity };
    },

    async acknowledge(alertId, ack, alert) {
      const day = alert?.day ?? ack.day;
      const fields = acknowledgementToDataverse({ id: alertId, type: alert?.type || "warning", trigger: alert?.trigger || "" }, iso(day), new Date().toISOString(), await me());
      await Ilc_alertsService.create(fields as never).then(check("The acknowledgement could not be saved"));
    },

    async upsertAction(a) {
      const setup = await ctx.setup();
      const type = setup.actionTypes.find((t) => t.name === a.type && isGuid(t.id));
      if (!type) throw new Error(`The action type "${a.type}" is not in Settings › Action types.`);
      const rule = ruleForAction(setup.rules, a, iso(a.createdDay));
      if (!rule || !isGuid(rule.id)) throw new Error("There is no limit rule for this account and limit group, so the action cannot be saved.");
      const fields = actionToDataverse(a, rule.id, type.id);
      const rowId = actionRows.get(a.id);
      if (rowId) await Ilc_actionsService.update(rowId, fields as never).then(check(`Action ${a.id} could not be saved`));
      else {
        const made = (await Ilc_actionsService.create(Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null)) as never)) as Result<{ ilc_actionid?: string }>;
        check(`Action ${a.id} could not be saved`)(made);
        if (made.data?.ilc_actionid) actionRows.set(a.id, made.data.ilc_actionid);
      }
    },

    async appendActivity(entries) {
      const userId = await me(), now = new Date().toISOString();
      for (const e of entries) await Ilc_changelogsService.create(activityToDataverse(e, now, userId) as never).then(check("The Activity log row could not be saved"));
    },
  };
}
