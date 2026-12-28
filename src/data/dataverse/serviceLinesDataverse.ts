/**
 * Service lines from Dataverse (ilc_serviceline, read only) of a range of days.
 * Only the columns the Drill-down needs are read: no insurance card, diagnosis or contract details.
 */
import { Ilc_servicelinesService } from "../../generated/services/Ilc_servicelinesService";
import type { InpatientLine } from "../../domain/engine/serviceLines";

const nextDay = (d: string) => new Date(Date.parse(d + "T00:00:00Z") + 864e5).toISOString().slice(0, 10);

/** `from` and `to` are yyyy-mm-dd, both included. `inpatient`: the Inpatient lines, else Outpatient and ER. */
export async function loadServiceLines(from: string, to: string, inpatient: boolean, forTargets = false): Promise<InpatientLine[]> {
  const out: InpatientLine[] = [];
  const type = inpatient ? "ilc_visitclassification eq 'Inpatient'" : "(ilc_visitclassification eq 'Outpatient' or ilc_visitclassification eq 'ER')";
  let skipToken: string | undefined;
  do {
    const r = await Ilc_servicelinesService.getAll({
      // The past months only feed the targets, which need no service, date or room.
      select: ["ilc_servicelineid", "ilc_patientcode", "ilc_visitclassification", "ilc_mainvisit", "ilc_visitdoctor", "ilc_companyshare", "ilc_productcode", ...(forTargets ? [] : ["ilc_servicename", "ilc_serviceid", "ilc_servicedate", "ilc_roomclass"])],
      filter: `statecode eq 0 and ${type} and ilc_servicedate ge ${from}T00:00:00Z and ilc_servicedate lt ${nextDay(to)}T00:00:00Z`,
      maxPageSize: 5000,
      ...(skipToken ? { skipToken } : {}),
    });
    if (!r.success) throw new Error(r.error?.message || "unknown error");
    (r.data || []).forEach((x) => out.push({
      patient: x.ilc_patientcode || "",
      er: x.ilc_visitclassification === "ER",
      spec: (x.ilc_mainvisit || "").trim(),
      doc: (x.ilc_visitdoctor || "").trim(),
      svc: (x.ilc_servicename || "").trim(),
      svcId: (x.ilc_serviceid || "").trim(),
      code: (x.ilc_productcode || "").trim(),
      charge: Number(x.ilc_companyshare) || 0,
      at: x.ilc_servicedate || "",
      room: x.ilc_roomclass || "",
    }));
    skipToken = r.skipToken;
  } while (skipToken);
  return out;
}

const pastMonths = new Map<string, Promise<InpatientLine[]>>();

/** The OPD and ER lines of a finished month, read once while the app is open (reload the app to read them again). */
export function loadPastMonth(from: string, to: string): Promise<InpatientLine[]> {
  let p = pastMonths.get(from);
  if (!p) {
    p = loadServiceLines(from, to, false, true);
    pastMonths.set(from, p);
    p.catch(() => pastMonths.delete(from));
  }
  return p;
}
