/**
 * Charge Per Unique Patient snapshots from Dataverse (read only).
 *
 *   ilc_chargeperuniquepatient         summary: ilc_datadate, ilc_contractorname, ilc_department, ilc_charge, ilc_uniquepatient
 *   ilc_chargeperuniquepatientdetails  details: + ilc_medicaldepartment, ilc_specialty, ilc_doctorkey, ilc_doctorname,
 *                                      ilc_serviceid, ilc_servicename
 * Generated services: src/generated/services/Ilc_chargeperuniquepatient*Service.ts
 * (pa app add data-source --connector dataverse --table <logical name>).
 *
 * DataDate is a "user local" date column, so the stored value can be midnight shifted by a time-zone offset.
 * Queries ask for a margin of 12 hours either side and normalizeDataDate() decides the date of each row.
 * The Charge Per Unique Patient column of the summary is ilc_chargeperuniquepatient1 (not read: the app divides
 * charge by patients itself so both tables are treated the same way).
 */
import { Ilc_chargeperuniquepatientdetailsesService } from "../../generated/services/Ilc_chargeperuniquepatientdetailsesService";
import { Ilc_chargeperuniquepatientsService } from "../../generated/services/Ilc_chargeperuniquepatientsService";
import type { IGetAllOptions } from "../../generated/models/CommonModels";
import { normalizeDataDate, toNumber } from "../../domain/engine/snapshots";
import type { SnapshotDetailRow, SnapshotSummaryRow } from "../../domain/types";
import type { ChargeSnapshotRepository } from "../repositories";
import type { DetailSliceFilter } from "../../domain/engine/snapshotAlerts";

interface Page<T> { success: boolean; data?: T[]; skipToken?: string; error?: { message?: string } }

/** Read every page of a query (Dataverse returns at most 5,000 rows per page). */
async function readAll<T>(what: string, get: (o: IGetAllOptions) => Promise<Page<T>>, options: IGetAllOptions): Promise<T[]> {
  const out: T[] = [];
  let skipToken: string | undefined;
  for (let page = 0; page < 200; page++) {
    const r = await get({ ...options, maxPageSize: 5000, ...(skipToken ? { skipToken } : {}) });
    if (!r.success) throw new Error(`${what} could not be loaded from Dataverse: ${r.error?.message || "unknown error"}`);
    out.push(...(r.data || []));
    skipToken = r.skipToken;
    if (!skipToken) return out;
  }
  throw new Error(`${what}: too many pages. Check the date filter.`);
}

/** yyyy-mm-dd shifted by whole days. */
const addDays = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
/** Rows whose DataDate falls on `from`..`to` once normalised (±12 h around UTC midnight). */
const dateFilter = (from: string, to: string) => `statecode eq 0 and ilc_datadate ge ${addDays(from, -1)}T12:00:00Z and ilc_datadate lt ${to}T12:00:00Z`;
/** Numbers can arrive as text from the host (see toNumber). */
const num = toNumber;
const text = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));

export class DataverseChargeSnapshotRepository implements ChargeSnapshotRepository {
  readonly kind = "dataverse" as const;

  async loadSummary(from: string, to: string): Promise<SnapshotSummaryRow[]> {
    const rows = await readAll("Charge Per Unique Patient", (o) => Ilc_chargeperuniquepatientsService.getAll(o), {
      select: ["ilc_chargeperuniquepatientid", "ilc_datadate", "ilc_contractorname", "ilc_department", "ilc_charge", "ilc_uniquepatient", "createdon"],
      filter: dateFilter(from, to),
    });
    const out: SnapshotSummaryRow[] = [];
    rows.forEach((r) => {
      const dataDate = normalizeDataDate(r.ilc_datadate);
      if (!dataDate || dataDate < from || dataDate > to) return;
      out.push({ id: r.ilc_chargeperuniquepatientid, dataDate, contractor: text(r.ilc_contractorname), department: text(r.ilc_department), charge: num(r.ilc_charge), uniquePatients: num(r.ilc_uniquepatient), createdOn: text(r.createdon) });
    });
    return out;
  }

  async loadDetails(dataDate: string): Promise<SnapshotDetailRow[]> {
    return this.readDetails(dataDate, dataDate, "");
  }

  async loadDetailSlice(from: string, to: string, slice: DetailSliceFilter): Promise<SnapshotDetailRow[]> {
    const parts: string[] = [];
    const whole = (v: string) => /^\d+$/.test(v);
    if (slice.specialty != null) parts.push(`ilc_specialty eq '${slice.specialty.replace(/'/g, "''")}'`);
    if (slice.doctorKey != null && whole(slice.doctorKey)) parts.push(`ilc_doctorkey eq ${slice.doctorKey}`);
    if (slice.serviceId != null && whole(slice.serviceId)) parts.push(`ilc_serviceid eq ${slice.serviceId}`);
    const rows = await this.readDetails(from, to, parts.map((p) => " and " + p).join(""));
    // A key that is not a whole number cannot go into the query: filter it here instead.
    return rows.filter((r) => (slice.doctorKey == null || r.doctorKey === slice.doctorKey) && (slice.serviceId == null || r.serviceId === slice.serviceId));
  }

  private async readDetails(from: string, to: string, extraFilter: string): Promise<SnapshotDetailRow[]> {
    const rows = await readAll("Charge Per Unique Patient Details", (o) => Ilc_chargeperuniquepatientdetailsesService.getAll(o), {
      select: ["ilc_chargeperuniquepatientdetailsid", "ilc_datadate", "ilc_contractorname", "ilc_medicaldepartment", "ilc_specialty", "ilc_doctorkey", "ilc_doctorname", "ilc_serviceid", "ilc_servicename", "ilc_charge", "ilc_uniquepatient", "createdon"],
      filter: dateFilter(from, to) + extraFilter,
    });
    const out: SnapshotDetailRow[] = [];
    rows.forEach((r) => {
      const d = normalizeDataDate(r.ilc_datadate);
      if (!d || d < from || d > to) return;
      out.push({
        id: r.ilc_chargeperuniquepatientdetailsid, dataDate: d as string, contractor: text(r.ilc_contractorname), medicalDepartment: text(r.ilc_medicaldepartment),
        specialty: text(r.ilc_specialty), doctorKey: r.ilc_doctorkey == null ? "" : String(r.ilc_doctorkey), doctorName: text(r.ilc_doctorname),
        serviceId: r.ilc_serviceid == null ? "" : String(r.ilc_serviceid), serviceName: text(r.ilc_servicename),
        charge: num(r.ilc_charge), uniquePatients: num(r.ilc_uniquepatient), createdOn: text(r.createdon),
      });
    });
    return out;
  }
}
