import { useMemo, useState } from "react";
import { DIM, shortDay } from "../../../domain/calendar";
import { RANK } from "../../../domain/constants";
import { buildResolver } from "../../../domain/engine/mapping";
import type { Appointment, RescheduleItem } from "../../../domain/types";
import { useData } from "../../../state/AppStore";
import { Button, Empty, Paged, Select } from "../../components/primitives";

/** Feature 33: appointments in the rest of the month for this rule. Coordinators mark clinical flexibility. */
export function RescheduleList() {
  const c = useData();
  const st = c.m ? c.m.status : "nodata", open = RANK[st] > 0 && c.sel.group === "OPD_ER";
  const appts = useMemo(() => {
    if (!open) return [];
    const r = buildResolver(c.data.setup);
    return c.data.feed.appointments
      .filter((a) => a.day > c.asof && a.day <= DIM && a.bookedDay <= c.asof && r.account.get(a.accountCode)?.id === c.sel.accountId && r.bu.get(a.buCode) === c.sel.buId && r.unit.get(a.unitCode)?.group === "OPD_ER")
      .map((a) => ({ ...a, counted: !!(c.x && c.x.first[a.patientId] && c.x.first[a.patientId] <= c.asof) }))
      .sort((p, q) => p.day - q.day || (p.id < q.id ? -1 : 1));
  }, [open, c.data.feed, c.data.setup, c.sel, c.asof, c.x]);
  return (
    <div>
      <p className="note" style={{ marginBottom: 10 }}>Appointments in the rest of December for patients of this rule. A returning patient adds charge without adding a patient. An OPD Coordinator records whether a visit is clinically flexible, with the clinical reason. Only Yes rows create a Contact Center task. Urgent and time-sensitive cases are never deferred.</p>
      {c.sel.group !== "OPD_ER" ? <Empty title="Reschedule list is for OPD & ER">Choose OPD & ER in the header.</Empty>
        : !open ? <Empty title="List not open">This list opens when the rule is Warning or Over limit month to date.</Empty>
        : !appts.length ? <Empty title="No booked appointments left this month for this rule" />
        : <Paged rows={appts}>{(vis) => (
          <div className="tw"><table className="dt" data-resched><thead><tr><th>Appointment</th><th>Patient ID</th><th>Specialty</th><th>Date</th><th>Already counted</th><th>Clinically flexible</th><th>Clinical reason</th><th>Reviewed by</th><th>Task</th>{c.perms.flex && <th></th>}</tr></thead>
            <tbody>{vis.map((a) => { const r = c.data.ops.resched[a.id]; return <Row key={a.id + (r ? r.rev : 0) + c.roleId} a={a} r={r} />; })}</tbody></table></div>
        )}</Paged>}
      {open && !c.perms.flex && <p className="note" style={{ marginTop: 8 }}>Read-only. Act as the OPD Coordinator of this BU to review rows.</p>}
    </div>
  );
}

function Row({ a, r }: { a: Appointment & { counted: boolean }; r?: RescheduleItem }) {
  const c = useData();
  const [flex, setFlex] = useState<string>(r ? r.flexible : ""), [reason, setReason] = useState(r ? r.reason : ""), [tried, setTried] = useState(false);
  const dirty = flex !== (r ? r.flexible : "") || reason !== (r ? r.reason : "");
  // Shown under the box, in red, once Save was pressed and until the box is filled in.
  const flexErr = tried && !flex ? "Please choose Yes or No." : "", reasonErr = tried && !reason.trim() ? "Please enter the clinical reason." : "";
  const save = () => {
    setTried(true);
    if (!flex || !reason.trim()) return;
    c.saveFlex({ id: a.id, patientId: a.patientId, specialty: a.specialty, day: a.day }, flex as "Yes" | "No", reason.trim(), c.key);
  };
  return (
    <tr data-appt={a.id}>
      <td className="code">{a.id}</td><td>{a.patientId}</td><td>{a.specialty}</td><td className="nw">{shortDay(a.day)}</td><td>{a.counted ? "Yes, adds charge only" : "No"}</td>
      <td>{c.perms.flex ? <><Select style={{ height: 34 }} ariaLabel={"Clinically flexible, " + a.id} value={flex} onChange={setFlex} error={flexErr || undefined} options={[["", "Not reviewed"] as [string, string], "Yes", "No"]} />{flexErr && <div className="hint err" role="alert">{flexErr}</div>}</> : r ? r.flexible : "Not reviewed"}</td>
      <td>{c.perms.flex ? <input className={"input" + (reasonErr ? " err" : "")} aria-invalid={reasonErr ? true : undefined} style={{ height: 34 }} aria-label={"Reason, " + a.id} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Clinical reason" /> : r ? r.reason : "—"}{reasonErr && <div className="hint err" role="alert">{reasonErr}</div>}</td>
      <td>{r ? r.by : "—"}</td><td className="nw">{r && r.task ? `${r.task.id} · ${r.task.status}` : "—"}</td>
      {c.perms.flex && <td className="n"><Button size="xs" kind="primary" disabled={!dirty} onClick={save}>Save</Button></td>}
    </tr>
  );
}
