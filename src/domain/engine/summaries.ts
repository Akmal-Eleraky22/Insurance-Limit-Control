/**
 * Scheduled messages: Start-of-day and End-of-day summaries, one per active summary subscription.
 * These are NOT alerts. They are not counted, ranked or acknowledged as alerts.
 * The real scheduling (a Power Automate flow at each subscription's send time) is connected later;
 * this builds the content. Messages never carry patient details.
 */
import { iso, shortDay } from "../calendar";
import { ALERT_LABEL, ALERT_TYPES, GROUP_LABEL, LIMIT_GROUPS, SUBSCRIPTION_TYPE_LABEL } from "../constants";
import type { Action, ActivityEntry, Alert, AlertSubscription, BusinessUnit, LimitGroup, Person, Setup } from "../types";
import { deliveryText, type IndexOf } from "./alerts";
import { evaluate, ruleOn } from "./limits";
import { ruleKey } from "./readModel";

export interface SummaryContent {
  id: string;
  subscriptionId: string;
  type: "startOfDay" | "endOfDay";
  day: number;
  time: string;
  title: string;
  lines: string[];
}

interface Ctx {
  setup: Setup;
  bus: BusinessUnit[];
  people: Person[];
  indexOf: IndexOf;
  alerts: Alert[];
  actions: Action[];
  acks: Record<string, unknown>;
  unmappedFirstSeen: { code: string; codeType: string; firstDay: number; visits: number }[];
  accountName: (id: string) => string;
  buName: (id: string) => string;
}

type Scoped = Pick<AlertSubscription, "accountId" | "buId" | "group">;
const inScope = (s: Scoped, accountId: string, buId: string, group: LimitGroup) =>
  (s.accountId === "All" || s.accountId === accountId) && (s.buId === "All" || s.buId === buId) && (s.group === "All" || s.group === group);

function statusCounts(c: Ctx, day: number, s: Scoped) {
  const n = { red: 0, amber: 0, green: 0, nodata: 0 }, p = { red: 0, amber: 0, green: 0, nodata: 0 }, red: string[] = [], expRed: string[] = [];
  c.setup.accounts.forEach((a) =>
    c.bus.forEach((b) =>
      LIMIT_GROUPS.forEach((g) => {
        if (!inScope(s, a.id, b.id, g)) return;
        const r = ruleOn(c.setup, a.id, b.id, g, iso(day));
        if (!r) return;
        const e = evaluate(c.indexOf(ruleKey(a.id, b.id, g)), r, day, c.setup.general.forecastMethod);
        n[e.status]++;
        p[e.projStatus]++;
        const nm = `${a.name} · ${b.name} · ${GROUP_LABEL[g]}`;
        if (e.status === "red") red.push(nm);
        else if (e.projStatus === "red") expRed.push(nm);
      }),
    ),
  );
  return { n, p, red, expRed };
}

const counts = (x: { red: number; amber: number; green: number }) => `${x.red} Over limit, ${x.amber} Warning, ${x.green} Within limit`;

export function startOfDay(c: Ctx, day: number, s: AlertSubscription): SummaryContent {
  const base = { id: `SOD-${s.id}-${day}`, subscriptionId: s.id, type: "startOfDay" as const, day, time: s.time, title: `Start-of-day summary, ${shortDay(day)}` };
  if (day <= 1) return { ...base, lines: ["First day of the month. No month-to-date figures yet."] };
  const prev = day - 1, st = statusCounts(c, prev, s);
  const open = c.alerts.filter((a) => a.day <= prev && inScope(s, a.accountId, a.buId, a.group) && !c.acks[a.id]).length;
  return {
    ...base,
    lines: [
      `Month to date at close of ${shortDay(prev)}: ${counts(st.n)}, ${st.n.nodata} not enough data.`,
      `Forecast month-end: ${counts(st.p)}.`,
      st.red.length ? `Over limit now: ${st.red.join("; ")}.` : "No limit is over limit.",
      st.expRed.length ? `Expected to end over limit: ${st.expRed.join("; ")}.` : "No other limit is expected to end over limit.",
      `${open} alert${open === 1 ? "" : "s"} open.`,
    ],
  };
}

export function endOfDay(c: Ctx, day: number, s: AlertSubscription): SummaryContent {
  const today = c.alerts.filter((a) => a.day === day && inScope(s, a.accountId, a.buId, a.group));
  const byType = ALERT_TYPES.map((t) => `${today.filter((a) => a.type === t).length} ${ALERT_LABEL[t]}`).join(", ");
  const created = c.actions.filter((a) => a.createdDay === day && inScope(s, a.accountId, a.buId, a.group)).length;
  const due = c.actions.filter((a) => a.due <= iso(day) && a.status !== "Done" && a.status !== "Not feasible" && inScope(s, a.accountId, a.buId, a.group)).length;
  const newCodes = c.unmappedFirstSeen.filter((u) => u.firstDay === day);
  return {
    id: `EOD-${s.id}-${day}`, subscriptionId: s.id, type: "endOfDay", day, time: s.time, title: `End-of-day summary, ${shortDay(day)}`,
    lines: [
      `Alerts raised today: ${byType}.`,
      `Actions created today: ${created}. Open actions due by today: ${due}.`,
      newCodes.length
        ? `Daily mapping check: ${newCodes.length} new unmapped Dotcare code${newCodes.length === 1 ? "" : "s"} (${newCodes.map((u) => `${u.codeType} ${u.code}`).join(", ")}). Their visits are left out until mapped.`
        : "Daily mapping check: no new unmapped Dotcare codes.",
    ],
  };
}

/** Every summary sent up to the as-of day, and its "Message sent" Activity log row. */
export function scheduledMessages(c: Ctx, asof: number): { activity: ActivityEntry[]; contents: SummaryContent[] } {
  const activity: ActivityEntry[] = [], contents: SummaryContent[] = [];
  c.setup.subscriptions.filter((s) => s.active && s.type !== "instant").forEach((s) => {
    for (let d = 1; d <= asof; d++) {
      const m = s.type === "startOfDay" ? startOfDay(c, d, s) : endOfDay(c, d, s);
      contents.push(m);
      activity.push({ at: `${shortDay(d)} ${s.time}`, day: d, time: s.time, user: "System", event: "Message sent", recordType: "Alert subscription", record: s.id, field: "", old: "", new: `${SUBSCRIPTION_TYPE_LABEL[s.type]}: ${m.lines.join(" ")}`, note: deliveryText(s, c.people), subscriptionId: s.id });
    }
  });
  return { activity, contents };
}

export type SummaryCtx = Ctx;
