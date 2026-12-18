/**
 * Specialty, doctor and service alerts on the SQL snapshots.
 *
 * An instant subscription with a level scope (specialty, doctor and/or service) raises an alert when that slice of the
 * details gets worse than on the previous snapshot, the same rule as for a whole limit. The details are cumulative
 * month-to-date snapshots, so each DataDate is judged on its own; a day without a snapshot changes nothing.
 *
 *   charge    adds up exactly
 *   patients  exact for one source row; for several rows estimated with estimatePatients() (per doctor the service with
 *             the most patients, doctors added up), and the alert text says so
 *   status    rowStatus(charge, patients, rule, System settings › minimum patients for a drill-down row status)
 *
 * The source has no diagnosis: a subscription with a diagnosis cannot be judged on the snapshots (see levelScopeOnSnapshots).
 */
import { isoToDay, pad } from "../calendar";
import { LIMIT_GROUPS, RANK, STATUS_LABEL } from "../constants";
import type { Alert, AlertSubscription, LimitStatus, Scope, Setup } from "../types";
import { hasLevel, levelScope } from "./alerts";
import { rowStatus } from "./drill";
import { ruleOn } from "./limits";
import { doctorValue, estimatePatients, filterDetails, serviceValue, SOURCE_BU, type DetailLine } from "./snapshots";

/** The level subscriptions the snapshots can judge: active, instant, with a specialty, doctor or service and no diagnosis. */
export function snapshotLevelSubscriptions(subs: AlertSubscription[]): AlertSubscription[] {
  return subs.filter((s) => s.active && s.type === "instant" && hasLevel(s) && !levelScope(s).dx);
}

/** Subscriptions with a diagnosis: the SQL snapshots have no diagnosis, so they raise nothing there. */
export const diagnosisSubscriptions = (subs: AlertSubscription[]) => subs.filter((s) => s.active && s.type === "instant" && !!levelScope(s).dx);

/**
 * The source filter for one subscription: specialty text, doctor key and service id (from the doctorValue /
 * serviceValue scope values). Used to read only the rows the subscription needs.
 */
export interface DetailSliceFilter { specialty?: string; doctorKey?: string; serviceId?: string }
export function sliceFilter(scope: Scope): DetailSliceFilter {
  const f: DetailSliceFilter = {};
  if (scope.spec) f.specialty = scope.spec;
  if (scope.doc) f.doctorKey = scope.doc.startsWith(doctorValue("")) ? scope.doc.slice(doctorValue("").length) : scope.doc;
  if (scope.svc) f.serviceId = scope.svc.startsWith(serviceValue("")) ? scope.svc.slice(serviceValue("").length) : scope.svc;
  return f;
}

/**
 * @param bySubscription subscription id → DataDate → resolved detail lines of that subscription's slice
 * @param dates          the DataDates of the month that have a summary snapshot, ascending
 */
export function snapshotLevelAlerts(setup: Setup, subs: AlertSubscription[], bySubscription: Map<string, Map<string, DetailLine[]>>, dates: string[], asof: number, name: (v: string) => string): Alert[] {
  const out: Alert[] = [];
  const min = setup.general.levelMin;
  snapshotLevelSubscriptions(subs).forEach((s) => {
    const byDate = bySubscription.get(s.id);
    if (!byDate) return;
    const scope = levelScope(s), need = s.sendWhen.includes("warning") ? 1 : 2;
    const path = (["spec", "doc", "svc"] as const).filter((k) => scope[k]).map((k) => name(scope[k]!)).join(" › ");
    if (s.buId !== "All" && s.buId !== SOURCE_BU.id) return;
    setup.accounts.forEach((a) => LIMIT_GROUPS.forEach((g) => {
      if ((s.accountId !== "All" && s.accountId !== a.id) || (s.group !== "All" && s.group !== g)) return;
      let prev: LimitStatus = "nodata";
      dates.forEach((d) => {
        const day = isoToDay(d);
        if (day > asof || day < Math.max(1, s.fromDay)) return;
        const r = ruleOn(setup, a.id, SOURCE_BU.id, g, d);
        if (!r) { prev = "nodata"; return; }
        const ls = filterDetails((byDate.get(d) || []).filter((l) => l.accountId === a.id && l.group === g), scope);
        const charge = ls.reduce((t, l) => t + l.charge, 0);
        const exact = ls.length === 1, n = exact ? ls[0].n : estimatePatients(ls);
        const status = ls.length ? rowStatus(charge, n, r, min) : "nodata";
        if (RANK[status] > RANK[prev] && RANK[status] >= need) {
          const avg = n > 0 ? charge / n : null;
          out.push({
            id: `AL-${s.id}-${a.id.replace("acc-", "").toUpperCase()}-${SOURCE_BU.id.replace("bu-", "").toUpperCase()}-${g === "OPD_ER" ? "OE" : g}-${pad(day)}`,
            type: status === "red" ? "overLimit" : "warning", ruleId: r.id, accountId: a.id, buId: SOURCE_BU.id, group: g, day,
            trigger: `${path}: now ${STATUS_LABEL[status]}. Average ${avg == null ? "—" : (exact ? "" : "≈ ") + avg.toFixed(2)} against the limit of ${r.limit}.${exact ? "" : ` Patients estimated (≈ ${n}) from ${ls.length} SQL rows.`}`,
            util: avg == null || !r.limit ? null : avg / r.limit, projUtil: null, subscriptionId: s.id, scope,
          });
        }
        prev = status;
      });
    }));
  });
  return out;
}
