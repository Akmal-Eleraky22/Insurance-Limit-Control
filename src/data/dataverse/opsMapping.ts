/**
 * Alert subscriptions, actions, acknowledgements and the Activity log ↔ Dataverse rows.
 * Pure: no SDK import, so the calculation checks test it.
 *
 * Alert Subscription (ilc_alertsubscription)
 *   id ← ilc_subscriptionid (auto number, e.g. AS-1000; the row id is kept by the repository)
 *   type ← ilc_type: Alert = instant · Daily summary = start of day (send time before 12:00) or end of day
 *   accountId ← _ilc_account_value (empty = All) · buId ← ilc_businessunitcode ("All") · group ← ilc_limitgroup (empty = All)
 *   scope: spec ← ilc_specialtyid · doc ← ilc_doctorid · dx ← ilc_diagnosiscode
 *          svc ← ilc_diagnosiscode written as "service:<id>" (the table has no Service column yet)
 *   sendWhen ← ilc_sendwhen (one choice): Warning = Warning and Over limit · Over limit = Over limit only
 *   time ← ilc_sendtime · teamsLink ← ilc_teamschatorchannellink · active ← statecode · fromDay ← createdon
 *   A subscription whose account takes no part in Insurance Limit Control (no Dotcare code) is skipped.
 * Subscription Recipient (ilc_subscriptionrecipient): one row per person, ilc_Recipient → User (systemuser).
 *
 * Action (ilc_action)
 *   ilc_actionname "AC-001 | <type> | alert=… | bu=… | segment=… | service=… | assigned=…" keeps what has no column;
 *   rows not written by the app (no "AC-" number) are skipped. type ← ilc_ActionTypeID (required lookup),
 *   account and group ← ilc_LimitRuleID (required lookup), owner ← ilc_ownerteam, direction ← ilc_direction
 *   (Either = none), status ← ilc_status, due ← ilc_duedate, scope ← specialty / doctor / diagnosis,
 *   before ← ilc_averagebefore, note ← ilc_outcome, createdDay ← createdon. History comes from the Activity log.
 *
 * Alert (ilc_alert): one row per alert the app detects on the SQL data; the Alerts screen lists these rows.
 *   ilc_alertname "AL-… | rule=… | account=… | bu=… | group=… | sub=… | spec=… | doc=… | dx=… | svc=… | util=… | proj=…"
 *   (the alert id first, then what has no column), ilc_alertdate = the day, ilc_severity = the type,
 *   ilc_triggertext = what happened, ilc_ackon + ilc_AckBy → User when someone acknowledges it.
 *   Rows not written by the app (no "AL-" id) are skipped.
 *
 * Change Log (ilc_changelog): one row per Activity log entry. ilc_changelogname "<event> · <record>",
 *   ilc_eventtype = the event, ilc_tablename, ilc_recordid, ilc_fieldname, ilc_oldvalue, ilc_newvalue, ilc_note,
 *   ilc_changedon, ilc_ChangedBy → User. Rows whose event is not one of the app's events are skipped.
 */
import { DIM, MONTH } from "../../domain/calendar";
import type { Acknowledgement, Action, ActionStatus, ActivityEntry, ActivityEvent, Alert, AlertSubscription, LimitGroup, LimitRule, Scope, ActionType } from "../../domain/types";
import { choiceOfGroup, groupFromChoice } from "./setupMapping";
import { toNumber } from "../../domain/engine/snapshots";

const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const inactive = (v: unknown) => v === 1 || v === "1" || v === "Inactive";
const state = (active: boolean) => (active ? { statecode: 0, statuscode: 1 } : { statecode: 1, statuscode: 2 });
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => String(n).padStart(2, "0");
/** Choice values come back as numbers or as text. */
const choice = (v: unknown) => toNumber(v);
const isGuidLike = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** Day of the app month for a Dataverse date/time (clamped to the month). */
export function dayOfMonth(value: unknown): number {
  const d = new Date(text(value));
  if (isNaN(d.getTime())) return 1;
  if (d.getFullYear() < MONTH.year || (d.getFullYear() === MONTH.year && d.getMonth() < MONTH.monthIndex)) return 1;
  if (d.getFullYear() > MONTH.year || d.getMonth() > MONTH.monthIndex) return DIM;
  return d.getDate();
}
/** "18 Dec 20:41" and "20:41" in local time. */
export function stampOf(value: unknown): { at: string; time: string } {
  const d = new Date(text(value));
  if (isNaN(d.getTime())) return { at: "—", time: "00:00" };
  const time = `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  return { at: `${d.getDate()} ${MON[d.getMonth()]} ${time}`, time };
}
const dateOnly = (v: unknown) => { const m = text(v).match(/^(\d{4}-\d{2}-\d{2})/); return m ? m[1] : ""; };

/* ---------------- Alert subscriptions ---------------- */
const TYPE_ALERT = 100000000, TYPE_SUMMARY = 100000001;
const SEND_WARNING = 100000000, SEND_OVER = 100000001;
const SERVICE_PREFIX = "service:";

export const SUBSCRIPTION_COLUMNS = ["ilc_alertsubscriptionid", "ilc_subscriptionid", "ilc_type", "_ilc_account_value", "ilc_businessunitcode", "ilc_limitgroup", "ilc_specialtyid", "ilc_doctorid", "ilc_diagnosiscode", "ilc_sendwhen", "ilc_sendtime", "ilc_teamschatorchannellink", "statecode", "createdon"];
export const RECIPIENT_COLUMNS = ["ilc_subscriptionrecipientid", "_ilc_alertsubscription_value", "_ilc_recipient_value", "statecode"];

export type SubscriptionRead = { sub: AlertSubscription; rowId: string } | { skipped: string };

/**
 * accounts: ids of the accounts that take part (with a Dotcare code). people: recipient user ids of this subscription.
 */
export function subscriptionFromDataverse(r: Record<string, unknown>, people: string[], accounts: Set<string>): SubscriptionRead {
  const rowId = text(r.ilc_alertsubscriptionid), name = text(r.ilc_subscriptionid).trim() || rowId;
  const t = choice(r.ilc_type);
  if (t !== TYPE_ALERT && t !== TYPE_SUMMARY) return { skipped: `${name}: no type` };
  const account = text(r._ilc_account_value);
  if (account && !accounts.has(account)) return { skipped: `${name}: its account has no Dotcare account code` };
  const bu = text(r.ilc_businessunitcode).trim();
  const g = r.ilc_limitgroup == null || r.ilc_limitgroup === "" ? null : groupFromChoice(r.ilc_limitgroup);
  const dx = text(r.ilc_diagnosiscode).trim();
  const scope: Scope = {};
  if (text(r.ilc_specialtyid).trim()) scope.spec = text(r.ilc_specialtyid).trim();
  if (text(r.ilc_doctorid).trim()) scope.doc = text(r.ilc_doctorid).trim();
  if (dx.startsWith(SERVICE_PREFIX)) scope.svc = dx.slice(SERVICE_PREFIX.length);
  else if (dx) scope.dx = dx;
  const time = text(r.ilc_sendtime).trim();
  const type = t === TYPE_ALERT ? "instant" : time && time < "12:00" ? "startOfDay" : "endOfDay";
  return {
    rowId,
    sub: {
      id: name, type, accountId: account || "All", buId: !bu || bu.toLowerCase() === "all" ? "All" : bu, group: (g || "All") as LimitGroup | "All",
      scope: type === "instant" ? scope : {}, sendWhen: choice(r.ilc_sendwhen) === SEND_OVER ? ["overLimit"] : ["warning", "overLimit"],
      people, teamsLink: text(r.ilc_teamschatorchannellink).trim(), time: type === "instant" ? "" : time,
      active: !inactive(r.statecode), fromDay: dayOfMonth(r.createdon),
    },
  };
}

export function subscriptionToDataverse(s: AlertSubscription) {
  const instant = s.type === "instant";
  return {
    ilc_type: instant ? TYPE_ALERT : TYPE_SUMMARY,
    "ilc_Account@odata.bind": s.accountId === "All" ? null : `/accounts(${s.accountId})`,
    ilc_businessunitcode: s.buId === "All" ? "All" : clip(s.buId, 50),
    ilc_limitgroup: s.group === "All" ? null : choiceOfGroup(s.group),
    ilc_specialtyid: instant && s.scope.spec ? clip(s.scope.spec, 100) : null,
    ilc_doctorid: instant && s.scope.doc ? clip(s.scope.doc, 100) : null,
    ilc_diagnosiscode: instant && s.scope.svc ? clip(SERVICE_PREFIX + s.scope.svc, 100) : instant && s.scope.dx ? clip(s.scope.dx, 100) : null,
    ilc_sendwhen: s.sendWhen.includes("warning") ? SEND_WARNING : SEND_OVER,
    ilc_sendtime: instant ? null : s.time || null,
    ilc_teamschatorchannellink: s.teamsLink.trim() ? clip(s.teamsLink.trim(), 500) : null,
    ...state(s.active),
  };
}

export const recipientToDataverse = (subscriptionRowId: string, userId: string, userName: string) => ({
  ilc_recipientid: clip(userName || userId, 850),
  "ilc_Alertsubscription@odata.bind": `/ilc_alertsubscriptions(${subscriptionRowId})`,
  "ilc_Recipient@odata.bind": `/systemusers(${userId})`,
});

/* ---------------- Actions ---------------- */
const DIRECTIONS: Record<number, Action["direction"]> = { 100000000: "Increase", 100000001: "Decrease", 100000002: "" };
const STATUSES: Record<number, ActionStatus> = { 100000000: "Open", 100000001: "Acknowledged", 100000002: "In progress", 100000003: "Done", 100000004: "Not feasible" };
const OWNER_TEAMS: Record<number, string> = { 100000000: "Insurance team", 100000001: "OPD Coordinators of the BU", 100000002: "OPD Coordinators", 100000003: "Contact Center lead", 100000004: "CRM Campaign Manager", 100000005: "Management" };
const keyOf = <T,>(m: Record<number, T>, v: T, fallback: number) => Number(Object.entries(m).find(([, x]) => x === v)?.[0] ?? fallback);

export const ACTION_COLUMNS = ["ilc_actionid", "ilc_actionname", "_ilc_actiontypeid_value", "_ilc_limitruleid_value", "ilc_ownerteam", "ilc_direction", "ilc_status", "ilc_duedate", "ilc_specialtyid", "ilc_doctorid", "ilc_diagnosiscode", "ilc_averagebefore", "ilc_outcome", "createdon", "_createdby_value"];
const ACTION_REF = /^AC-\d+$/;
const safe = (s: string) => s.replace(/\|/g, "/").trim();

export function actionName(a: Action): string {
  const parts = [a.id, safe(a.type), `alert=${safe(a.alertId || "")}`, `bu=${safe(a.buId)}`, `segment=${safe(a.segment)}`, `service=${safe(a.scope.svc || "")}`, `assigned=${safe(a.assigned)}`];
  return clip(parts.join(" | "), 850);
}
export function parseActionName(name: string): { ref: string; type: string; extra: Record<string, string> } | null {
  const parts = text(name).split(" | ");
  if (!ACTION_REF.test(parts[0] || "")) return null;
  const extra: Record<string, string> = {};
  parts.slice(2).forEach((p) => { const i = p.indexOf("="); if (i > 0) extra[p.slice(0, i)] = p.slice(i + 1); });
  return { ref: parts[0], type: parts[1] || "", extra };
}

/** null when the row was not written by the app or its limit rule is unknown. */
export function actionFromDataverse(r: Record<string, unknown>, rules: LimitRule[], types: ActionType[]): { action: Action; rowId: string } | null {
  const n = parseActionName(text(r.ilc_actionname));
  if (!n) return null;
  const rule = rules.find((x) => x.id === text(r._ilc_limitruleid_value));
  if (!rule) return null;
  const type = types.find((t) => t.id === text(r._ilc_actiontypeid_value));
  const scope: Scope = {};
  if (text(r.ilc_specialtyid)) scope.spec = text(r.ilc_specialtyid);
  if (text(r.ilc_doctorid)) scope.doc = text(r.ilc_doctorid);
  if (text(r.ilc_diagnosiscode)) scope.dx = text(r.ilc_diagnosiscode);
  if (n.extra.service) scope.svc = n.extra.service;
  const status = STATUSES[choice(r.ilc_status)] || "Open";
  const before = r.ilc_averagebefore == null || r.ilc_averagebefore === "" ? null : toNumber(r.ilc_averagebefore);
  return {
    rowId: text(r.ilc_actionid),
    action: {
      id: n.ref, alertId: n.extra.alert || null, accountId: rule.accountId, buId: n.extra.bu || rule.buId, group: rule.group,
      type: type?.name || n.type, owner: OWNER_TEAMS[choice(r.ilc_ownerteam)] || type?.owner || "Insurance team", scope,
      direction: DIRECTIONS[choice(r.ilc_direction)] ?? "", segment: n.extra.segment || "", assigned: n.extra.assigned || "",
      due: dateOnly(r.ilc_duedate), status, note: text(r.ilc_outcome), createdDay: dayOfMonth(r.createdon), before, history: [],
    },
  };
}

export function actionToDataverse(a: Action, ruleId: string, typeId: string) {
  return {
    ilc_actionname: actionName(a),
    "ilc_ActionTypeID@odata.bind": `/ilc_actiontypes(${typeId})`,
    "ilc_LimitRuleID@odata.bind": `/ilc_limitrules(${ruleId})`,
    ilc_ownerteam: keyOf(OWNER_TEAMS, a.owner, 100000000),
    ilc_direction: keyOf(DIRECTIONS, a.direction, 100000002),
    ilc_status: keyOf(STATUSES, a.status, 100000000),
    ilc_duedate: a.due,
    ilc_specialtyid: a.scope.spec ? clip(a.scope.spec, 100) : null,
    ilc_doctorid: a.scope.doc ? clip(a.scope.doc, 100) : null,
    ilc_diagnosiscode: a.scope.dx ? clip(a.scope.dx, 100) : null,
    ilc_averagebefore: a.before,
    ilc_outcome: a.note ? clip(a.note, 4000) : null,
  };
}
/** The rule an action belongs to: its account and group, its business unit or All, valid on the day. */
export function ruleForAction(rules: LimitRule[], a: Pick<Action, "accountId" | "buId" | "group" | "due">, isoDay: string): LimitRule | null {
  const fits = rules.filter((r) => r.accountId === a.accountId && r.group === a.group && (r.buId === a.buId || r.buId === "All"));
  const valid = fits.filter((r) => r.status === "Active" && (!r.from || r.from <= isoDay) && (!r.to || r.to >= isoDay));
  return valid.find((r) => r.buId === a.buId) || valid[0] || fits[0] || null;
}

/* ---------------- Alerts and acknowledgements (Alert) ---------------- */
const SEVERITY: Record<Alert["type"], number> = { warning: 100000000, overLimit: 100000001, expectedWarning: 100000002, expectedOverLimit: 100000003 };
const TYPE_OF: Record<number, Alert["type"]> = { 100000000: "warning", 100000001: "overLimit", 100000002: "expectedWarning", 100000003: "expectedOverLimit" };
export const ALERT_COLUMNS = ["ilc_alertid", "ilc_alertname", "ilc_alertdate", "ilc_severity", "ilc_triggertext", "ilc_ackon", "_ilc_ackby_value"];
const GROUPS: LimitGroup[] = ["OPD_ER", "INP", "ICU"];
const SCOPE_KEYS = ["spec", "doc", "dx", "svc"] as const;
const num = (v: number | null) => (v == null || !isFinite(v) ? "" : String(v));

/** The Alert name: the alert id, then the parts that have no column. */
export function alertName(a: Alert): string {
  const parts = [a.id, `rule=${safe(a.ruleId)}`, `account=${safe(a.accountId)}`, `bu=${safe(a.buId)}`, `group=${a.group}`];
  if (a.subscriptionId) parts.push(`sub=${safe(a.subscriptionId)}`);
  SCOPE_KEYS.forEach((k) => { if (a.scope?.[k]) parts.push(`${k}=${safe(a.scope[k]!)}`); });
  parts.push(`util=${num(a.util)}`, `proj=${num(a.projUtil)}`);
  return clip(parts.join(" | "), 850);
}
/** The alert id of an Alert row ("" when the row was not written by the app). */
export const alertIdOf = (name: unknown) => { const id = text(name).split(" | ")[0].trim(); return id.startsWith("AL-") ? id : ""; };
const dayOfDate = (v: unknown) => { const d = dateOnly(v); if (!d) return dayOfMonth(v); const [y, m, dd] = d.split("-").map(Number); return y === MONTH.year && m - 1 === MONTH.monthIndex ? dd : dayOfMonth(v); };

export function alertToDataverse(a: Alert, alertDay: string) {
  return { ilc_alertname: alertName(a), ilc_alertdate: alertDay, ilc_severity: SEVERITY[a.type], ilc_triggertext: clip(a.trigger || "", 4000) };
}
/** null for rows not written by the app, or without the rule and group. */
export function alertFromDataverse(r: Record<string, unknown>): Alert | null {
  const parts = text(r.ilc_alertname).split(" | "), id = alertIdOf(parts[0]);
  if (!id) return null;
  const x: Record<string, string> = {};
  parts.slice(1).forEach((p) => { const i = p.indexOf("="); if (i > 0) x[p.slice(0, i)] = p.slice(i + 1); });
  const type = TYPE_OF[choice(r.ilc_severity)], group = x.group as LimitGroup;
  if (!type || !x.rule || !GROUPS.includes(group)) return null;
  const scope: Scope = {};
  SCOPE_KEYS.forEach((k) => { if (x[k]) scope[k] = x[k]; });
  const val = (s: string | undefined) => (s ? Number(s) : null);
  return {
    id, type, ruleId: x.rule, accountId: x.account || "", buId: x.bu || "", group, day: dayOfDate(r.ilc_alertdate), trigger: text(r.ilc_triggertext),
    util: val(x.util), projUtil: val(x.proj), ...(x.sub ? { subscriptionId: x.sub, scope } : {}),
  };
}

/** Acknowledging: the "by" and "on" written to the alert's row. */
export const acknowledgementToDataverse = (ackOn: string, userId: string | null) => ({ ilc_ackon: ackOn, ...(userId ? { "ilc_AckBy@odata.bind": `/systemusers(${userId})` } : {}) });
/** null for rows that are not acknowledged alerts written by the app. */
export function acknowledgementFromDataverse(r: Record<string, unknown>, nameOf: (userId: string) => string): { alertId: string; ack: Acknowledgement } | null {
  const id = alertIdOf(r.ilc_alertname);
  if (!id || !r.ilc_ackon) return null;
  return { alertId: id, ack: { by: nameOf(text(r._ilc_ackby_value)), at: stampOf(r.ilc_ackon).at, day: dayOfMonth(r.ilc_ackon) } };
}

/* ---------------- Activity log (Change Log) ---------------- */
export const ACTIVITY_EVENTS: ActivityEvent[] = ["Rule changed", "Setting changed", "Subscription added", "Subscription changed", "Subscription removed", "Alert raised", "Alert acknowledged", "Action created", "Action status changed", "Action reassigned", "Message sent"];
export const CHANGELOG_COLUMNS = ["ilc_changelogid", "ilc_eventtype", "ilc_tablename", "ilc_recordid", "ilc_fieldname", "ilc_oldvalue", "ilc_newvalue", "ilc_note", "ilc_changedon", "_ilc_changedby_value", "_createdby_value", "createdon"];

export function activityToDataverse(e: ActivityEntry, changedOn: string, userId: string | null) {
  return {
    ilc_changelogname: clip(`${e.event} · ${e.record}`, 850), ilc_eventtype: e.event, ilc_tablename: clip(e.recordType, 100), ilc_recordid: clip(e.record, 100),
    ilc_fieldname: clip(e.field, 100), ilc_oldvalue: clip(e.old, 4000), ilc_newvalue: clip(e.new, 4000), ilc_note: e.note ? clip(e.note, 4000) : null,
    ilc_changedon: changedOn, ...(userId ? { "ilc_ChangedBy@odata.bind": `/systemusers(${userId})` } : {}),
  };
}
/** null for rows that are not app events (for example placeholder rows). */
export function activityFromDataverse(r: Record<string, unknown>, nameOf: (userId: string) => string): ActivityEntry | null {
  const event = text(r.ilc_eventtype).trim() as ActivityEvent;
  if (!ACTIVITY_EVENTS.includes(event)) return null;
  const when = r.ilc_changedon || r.createdon;
  const { at, time } = stampOf(when);
  const who = text(r._ilc_changedby_value) || text(r._createdby_value);
  return {
    at, day: dayOfMonth(when), time, user: nameOf(who), event, recordType: text(r.ilc_tablename), record: text(r.ilc_recordid), field: text(r.ilc_fieldname),
    old: text(r.ilc_oldvalue), new: text(r.ilc_newvalue), note: text(r.ilc_note),
  };
}

/** Action history from the Activity log (created, then each status change), oldest first. */
export function actionHistory(a: Action, createdBy: string, createdAt: string, log: ActivityEntry[]): Action["history"] {
  const changes = log.filter((e) => e.record === a.id && e.event === "Action status changed").sort((x, y) => x.day - y.day || x.time.localeCompare(y.time));
  return [{ status: "Open" as ActionStatus, by: createdBy, at: createdAt }].concat(changes.map((e) => ({ status: (e.new as ActionStatus) || a.status, by: e.user, at: e.at })));
}

export { isGuidLike };
