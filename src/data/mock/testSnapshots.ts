/**
 * Test copy of the Charge Per Unique Patient snapshots, built from the demo patient-level data.
 * It lets the snapshot path run outside the Power Apps host (npm run dev, e2e) and gives a cross-check:
 * on every snapshot day the snapshot figures must equal the figures counted from the patient-level lines.
 *
 * Like the real SQL source today: OPD & ER only, no business unit (all hospitals together), one snapshot per day.
 * To exercise the edge cases it also has
 *   - no snapshot on day 7 (a day the Dataflow did not run), and
 *   - an older, wrong copy of day 3 that a later load replaced (the later copy must win).
 */
import { iso, isoToDay } from "../../domain/calendar";
import { buildReadModel, type ResolvedLine } from "../../domain/engine/readModel";
import type { DotcareFeed, Setup, SnapshotDetailRow, SnapshotSummaryRow } from "../../domain/types";
import type { ChargeSnapshotRepository } from "../repositories";

export const TEST_SNAPSHOT_GAP_DAY = 7;
export const TEST_SNAPSHOT_STALE_DAY = 3;

const loadedOn = (day: number, hour = 10) => `${iso(day + 1)}T${String(hour).padStart(2, "0")}:00:00Z`;
const medicalDepartment = (l: ResolvedLine) => (l.vt === "R" ? "ER" : "Outpatient");

/** `contractors`: only these contractor names (account names) are written; all when omitted. */
export function createTestSnapshots(feed: DotcareFeed, setup: Setup, contractors?: string[]): ChargeSnapshotRepository {
  let cache: { summary: SnapshotSummaryRow[]; lines: Map<string, ResolvedLine[]>; doctorKey: Map<string, string>; serviceId: Map<string, string>; days: Set<number> } | null = null;
  const build = () => {
    if (cache) return cache;
    const model = buildReadModel(feed, setup);
    const name = new Map(setup.accounts.map((a) => [a.id, a.name] as const));
    // OPD & ER lines of each contractor, all business units together (the source has no business unit).
    const lines = new Map<string, ResolvedLine[]>();
    model.idx.forEach((x) => {
      if (x.group !== "OPD_ER") return;
      const contractor = name.get(x.accountId) || x.accountId;
      if (contractors && !contractors.includes(contractor)) return;
      lines.set(contractor, (lines.get(contractor) || []).concat(x.lines.filter((l) => !l.plan)));
    });
    const all = [...lines.values()].flat();
    const doctorKey = new Map([...new Set(all.map((l) => l.doctor).filter(Boolean))].sort().map((d, i) => [d, String(10001 + i)] as const));
    const serviceId = new Map([...new Set(all.map((l) => l.service).filter(Boolean))].sort().map((s, i) => [s, String(501 + i)] as const));
    const days = new Set<number>();
    for (let d = 1; d <= feed.maxDay; d++) if (d !== TEST_SNAPSHOT_GAP_DAY) days.add(d);
    const summary: SnapshotSummaryRow[] = [];
    lines.forEach((ls, contractor) => {
      const sorted = ls.slice().sort((a, b) => a.day - b.day);
      const seen = new Set<string>();
      let i = 0, charge = 0;
      for (let d = 1; d <= feed.maxDay; d++) {
        while (i < sorted.length && sorted[i].day <= d) {
          const l = sorted[i++];
          charge += l.amount;
          if (l.status === "active") seen.add(l.patientId);
        }
        if (!days.has(d)) continue;
        const row = { dataDate: iso(d), contractor, department: "OPD & ER", charge, uniquePatients: seen.size };
        summary.push({ ...row, id: `SNAP-${contractor}-${d}`, createdOn: loadedOn(d) });
        if (d === TEST_SNAPSHOT_STALE_DAY) summary.push({ ...row, id: `SNAP-${contractor}-${d}-old`, charge: Math.round(charge / 2), uniquePatients: Math.round(seen.size / 2), createdOn: loadedOn(d, 8) });
      }
    });
    cache = { summary, lines, doctorKey, serviceId, days };
    return cache;
  };
  return {
    kind: "test",
    loadSummary: async (from, to) => structuredClone(build().summary.filter((s) => s.dataDate >= from && s.dataDate <= to)),
    async loadDetails(dataDate) {
      const b = build(), day = isoToDay(dataDate);
      if (!b.days.has(day)) return [];
      const out: SnapshotDetailRow[] = [];
      b.lines.forEach((ls, contractor) => {
        const g = new Map<string, { l: ResolvedLine; patients: Set<string>; charge: number }>();
        ls.forEach((l) => {
          if (l.day > day) return;
          const k = [medicalDepartment(l), l.specialty, l.doctor, l.service].join("|");
          const r = g.get(k) || { l, patients: new Set<string>(), charge: 0 };
          r.charge += l.amount;
          if (l.status === "active") r.patients.add(l.patientId);
          g.set(k, r);
        });
        g.forEach((r, k) => out.push({
          id: `DET-${contractor}-${day}-${k}`, dataDate, contractor, medicalDepartment: medicalDepartment(r.l), specialty: r.l.specialty,
          doctorKey: b.doctorKey.get(r.l.doctor) || "", doctorName: r.l.doctor, serviceId: b.serviceId.get(r.l.service) || "", serviceName: r.l.service,
          charge: r.charge, uniquePatients: r.patients.size, createdOn: loadedOn(day),
        }));
      });
      return out;
    },
    async loadDetailSlice(from, to, slice) {
      const b = build(), out: SnapshotDetailRow[] = [];
      for (const day of [...b.days].sort((x, y) => x - y)) {
        const d = iso(day);
        if (d < from || d > to) continue;
        (await this.loadDetails(d)).forEach((r) => {
          if ((slice.specialty == null || r.specialty === slice.specialty) && (slice.doctorKey == null || r.doctorKey === slice.doctorKey) && (slice.serviceId == null || r.serviceId === slice.serviceId)) out.push(r);
        });
      }
      return out;
    },
  };
}

/** For data sets without snapshots. */
export const noSnapshots: ChargeSnapshotRepository = { kind: "test", loadSummary: async () => [], loadDetails: async () => [], loadDetailSlice: async () => [] };
