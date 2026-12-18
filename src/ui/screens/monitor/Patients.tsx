/**
 * Patients (Synapse V3-V7 "Doctors & patients" + V5-V7 repeat-booking flag).
 * A review view: financial flags never block, delay or reduce care. A next-month request needs
 * confirmed clinical flexibility AND patient agreement, and is refused when a January booking already
 * exists (duplicate) or coverage needs review.
 */
import { useMemo, useState } from "react";
import { DIM, fmtDay, shortDay } from "../../../domain/calendar";
import { GROUP_LABEL, valName } from "../../../domain/constants";
import { filterLines, type DrillFilter } from "../../../domain/engine/drill";
import { avg, int, sar } from "../../../domain/format";
import { useData, useViewState } from "../../../state/AppStore";
import { Button, Card, Chip, Empty, Kpi, Modal, PageHead, QuickChips, Safety, SearchBox, Select } from "../../components/primitives";
import { isNum, numberError } from "../../components/validation";
import { NoRule } from "./common";

interface Pt { id: string; spec: string; doc: string; visits: number; nights: number; first: number; last: number; charge: number; perNight: number | null }
const PAGE = 20;

export function Patients() {
  const c = useData();
  const g = c.sel.group, nights = g !== "OPD_ER", ref = c.data.setup.general.patientReference, L = c.rule?.limit || 0;
  const [spec, setSpec] = useViewState("spec1", "all"), [doc, setDoc] = useViewState("doc2", "all"), [q, setQ] = useViewState("q3", ""), [view, setView] = useViewState<"all" | "flag" | "req">("view4", "all");
  const [sort, setSort] = useViewState<"charge" | "id">("sort5", "charge"), [page, setPage] = useViewState("page6", 0), [open, setOpen] = useViewState<string | null>("patientId", null);
  const lines = useMemo(() => filterLines(c.x, {}, c.asof), [c.x, c.asof]);
  const [origin, setOrigin] = useViewState<{ key: string; name: string; filter: DrillFilter } | null>("origin", null);
  const matched = useMemo(() => origin && origin.key === c.key
    ? new Set(filterLines(c.x, origin.filter, c.asof).map(l => l.patientId)) : null, [origin, c.key, c.x, c.asof]);
  const pts: Pt[] = useMemo(() => {
    const by = new Map<string, { v: Set<string>; n: Set<number>; first: number; last: number; charge: number; spec: Record<string, number>; doc: Record<string, number> }>();
    lines.forEach((l) => {
      if (matched && !matched.has(l.patientId)) return;
      const p = by.get(l.patientId) || { v: new Set(), n: new Set(), first: l.day, last: l.day, charge: 0, spec: {}, doc: {} };
      p.v.add(l.visitId); p.n.add(l.day); p.first = Math.min(p.first, l.day); p.last = Math.max(p.last, l.day); p.charge += l.amount;
      p.spec[l.specialty] = (p.spec[l.specialty] || 0) + l.amount; if (l.doctor) p.doc[l.doctor] = (p.doc[l.doctor] || 0) + l.amount;
      by.set(l.patientId, p);
    });
    const top = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    return [...by.entries()].map(([id, p]) => ({ id, spec: top(p.spec), doc: top(p.doc), visits: p.v.size, nights: p.n.size, first: p.first, last: p.last, charge: p.charge, perNight: p.n.size ? p.charge / p.n.size : null }));
  }, [lines, matched]);
  const flagged = (p: Pt) => (nights ? (p.perNight || 0) > L : p.charge > ref);
  const reqs = c.data.ops.nextMonthRequests;
  const specs = useMemo(() => [...new Set(pts.map((p) => p.spec))].filter(Boolean).sort(), [pts]);
  const docs = useMemo(() => [...new Set(pts.filter((p) => spec === "all" || p.spec === spec).map((p) => p.doc))].filter(Boolean).sort(), [pts, spec]);
  const shown = pts
    .filter((p) => (spec === "all" || p.spec === spec) && (doc === "all" || p.doc === doc) && (!q || p.id.toLowerCase().includes(q.trim().toLowerCase())) && (view === "all" || (view === "flag" ? flagged(p) : !!reqs[p.id])))
    .sort((a, b) => (sort === "charge" ? b.charge - a.charge : a.id < b.id ? -1 : 1));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE)), pg = Math.min(page, pages - 1), vis = shown.slice(pg * PAGE, pg * PAGE + PAGE);
  const sel = open ? pts.find((p) => p.id === open) : null;
  const head = <PageHead title="Patients" sub={`Patient-level review for ${c.title}. Patient IDs only. ${nights ? "Average per patient-night is compared with the limit for information." : `A patient whose month-to-date charge exceeds the patient reference of SAR ${int(ref)} is flagged for rebooking review.`}`} />;
  if (!c.rule || !c.m) return <>{head}<NoRule /></>;
  const reset = (f: () => void) => { f(); setPage(0); };
  return (
    <>
      {head}
      {matched && <div className="toolbar"><b>Patients seen under {origin?.name} · full month-to-date charges</b>
        <Button size="sm" onClick={() => reset(() => setOrigin(null))}>Clear drill-down</Button></div>}
      <Safety text="Financial flags never block care. Keep medically indicated dates. A next-month date is only offered for a clinically flexible visit when the patient agrees." />
      <div className="kpis">
        <Kpi label={nights ? "Patients with nights" : "Unique patients"} value={int(pts.length)} icon="users" sub={`${GROUP_LABEL[g]} · month to date`} />
        <Kpi label={nights ? "Above the limit per night" : "Above patient reference"} value={int(pts.filter(flagged).length)} icon="alert" tone="warn" sub={nights ? `Average per night above SAR ${int(L)}` : `Month charge above SAR ${int(ref)}`} />
        <Kpi label="January requests" value={int(Object.values(reqs).filter((r) => r.ruleKey === c.key).length)} icon="calendar" tone="info" sub="Clinically flexible, patient agreed" />
        <ReferenceKpi />
      </div>
      <div className="grid-32">
        <Card title="Patient list" icon="users" sub={`${int(shown.length)} patients · ${PAGE} per page`}>
          <div className="toolbar">
            <Select label="Specialty" value={spec} onChange={(v) => reset(() => { setSpec(v); setDoc("all"); })} options={[["all", "All specialties"] as [string, string]].concat(specs.map((s) => [s, s] as [string, string]))} />
            {c.perms.cuts.includes("doc") && <Select label="Doctor" value={doc} onChange={(v) => reset(() => setDoc(v))} options={[["all", "All doctors"] as [string, string]].concat(docs.map((d) => [d, d] as [string, string]))} />}
            <Select label="Sort" value={sort} onChange={(v) => setSort(v as "charge" | "id")} options={[["charge", "Highest charge first"], ["id", "Patient ID"]]} />
            <SearchBox value={q} onChange={(v) => reset(() => setQ(v))} placeholder="Patient ID, e.g. P-00001" />
          </div>
          <div style={{ marginBottom: 10 }}><QuickChips value={view} onChange={(v) => reset(() => setView(v))} items={[["all", "All", pts.length], ["flag", nights ? "Above limit per night" : "Above reference", pts.filter(flagged).length], ["req", "January requested", pts.filter((p) => reqs[p.id]).length]]} /></div>
          {!vis.length ? <Empty title="No patients match" icon="search" /> : (
            <div className="tw"><table className="dt compact" data-patients><thead><tr><th>Patient ID</th><th>Specialty</th>{c.perms.cuts.includes("doc") && <th>Doctor</th>}<th className="n">{nights ? "Nights" : "Visits"}</th><th>Last day</th><th className="n">Charge (SAR)</th><th>Review</th><th></th></tr></thead>
              <tbody>{vis.map((p) => (
                <tr key={p.id} className={open === p.id ? "sel" : ""} data-patient={p.id}>
                  <td className="code">{p.id}</td><td>{p.spec}</td>{c.perms.cuts.includes("doc") && <td>{p.doc || "Not recorded"}</td>}
                  <td className="n">{nights ? p.nights : p.visits}</td><td className="nw">{shortDay(p.last)}</td><td className="n">{int(p.charge)}</td>
                  <td>{reqs[p.id] ? <Chip tone="info" sm>January {reqs[p.id].status.toLowerCase()}</Chip> : flagged(p) ? <Chip tone="warn" sm icon="alert">{nights ? `${avg(p.perNight)} / night` : `+${int(p.charge - ref)} above`}</Chip> : <span className="t-muted">Within</span>}</td>
                  <td className="n"><Button size="xs" onClick={() => { if (!open) c.deepen("Patients").set("patientId", p.id); else setOpen(p.id); }}>Open</Button></td>
                </tr>
              ))}</tbody></table></div>
          )}
          <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}>
            <Button size="sm" icon="chevronLeft" disabled={pg === 0} onClick={() => setPage(pg - 1)}>Previous</Button>
            <Button size="sm" disabled={pg >= pages - 1} onClick={() => setPage(pg + 1)}>Next records</Button>
            <span className="note">{shown.length ? `${int(pg * PAGE + 1)}–${int(Math.min(shown.length, pg * PAGE + PAGE))} of ${int(shown.length)}` : "0 records"} · page {pg + 1} of {pages}</span>
          </div>
        </Card>
        {sel ? <PatientDetail p={sel} flagged={flagged(sel)} onClose={() => c.backLabel === "Patients" ? history.back() : setOpen(null)} /> : <Card title="Patient detail" icon="doc"><Empty title="Select a patient" icon="users">Open a patient to see visits, services and the rebooking review.</Empty></Card>}
      </div>
    </>
  );
}

function ReferenceKpi() {
  const c = useData(), ref = c.data.setup.general.patientReference;
  const [v, setV] = useState<number | "">(ref), [msg, setMsg] = useState("");
  if (c.sel.group !== "OPD_ER") return <Kpi label="Limit per patient-night" value={sar(c.rule?.limit)} icon="target" sub="Contract limit of this rule" />;
  const save = () => {
    const bad = numberError(v, { what: "the patient reference in SAR", lo: 1 });
    if (bad || !isNum(v)) return setMsg(bad || "Please enter the patient reference in SAR.");
    setMsg("");
    if (v === ref) return;
    c.saveSetup([{ kind: "singleton", name: "general", value: { ...c.data.setup.general, patientReference: v } }], [{ event: "Setting changed", recordType: "System settings", record: "Patient reference", field: "Patient reference (SAR)", old: String(ref), new: String(v) }], "Saved");
  };
  return (
    <article className="kpi tone-info"><span className="kic">SAR</span><div className="kb"><small>Patient reference (SAR / month)</small>
      {c.perms.editSetup ? <><div style={{ display: "flex", gap: 6, alignItems: "center" }}><input className={"input num" + (msg ? " err" : "")} aria-invalid={msg ? true : undefined} style={{ height: 32 }} type="number" min={1} aria-label="Patient reference" value={v} onChange={(e) => { setMsg(""); setV(e.target.value === "" ? "" : +e.target.value); }} /><Button size="xs" onClick={save}>Save</Button></div>{msg && <span className="hint err" role="alert" style={{ display: "block", marginTop: 4 }}>{msg}</span>}</> : <div className="kv">{int(ref)}</div>}
      <span className="ks">Separate from the contract limit · equality is not flagged</span></div></article>
  );
}

function PatientDetail({ p, flagged, onClose }: { p: Pt; flagged: boolean; onClose: () => void }) {
  const c = useData(), nights = c.sel.group !== "OPD_ER", ref = c.data.setup.general.patientReference;
  const [confirm, setConfirm] = useState(false), [flex, setFlex] = useState(false), [agree, setAgree] = useState(false), [tried, setTried] = useState(false);
  const lines = useMemo(() => filterLines(c.x, {}, c.asof).filter((l) => l.patientId === p.id), [c.x, c.asof, p.id]);
  const visits = useMemo(() => {
    const m = new Map<string, { day: number; type: string; unit: string; doc: string; svc: [string, number][] }>();
    lines.forEach((l) => { const v = m.get(l.visitId) || { day: l.day, type: c.base.visits.get(l.visitId)?.type || (l.plan ? "Plan visit" : ""), unit: l.unitCode, doc: l.doctor, svc: [] }; v.svc.push([l.service, l.amount]); m.set(l.visitId, v); });
    return [...m.entries()].sort((a, b) => a[1].day - b[1].day);
  }, [lines]);
  const jan = c.data.feed.appointments.filter((a) => a.patientId === p.id && a.day > DIM);
  const upcoming = c.data.feed.appointments.filter((a) => a.patientId === p.id && a.day > c.asof && a.day <= DIM);
  const coverageOk = !c.data.feed.coverageReview.includes(p.id);
  const req = c.data.ops.nextMonthRequests[p.id];
  const block = nights ? "Next-month requests apply to clinically flexible OPD visits." : req ? null : jan.length ? "An appointment already exists next month. Check it before creating another request (duplicate)." : !coverageOk ? "Coverage requires review before a new booking." : !c.perms.requestNextMonth ? "Insurance or the OPD Coordinator records requests." : null;
  return (
    <Card title={p.id} icon="users" sub={`${p.spec} · ${p.doc || "doctor not recorded"} · last recorded ${fmtDay(p.last)}`} actions={<Button size="xs" kind="ghost" icon="chevronLeft" aria-label="Close patient" onClick={onClose}>Back to list</Button>}>
      <dl className="list-kv" data-patient-detail>
        <dt>Charge this month</dt><dd>{sar(p.charge)}</dd>
        <dt>{nights ? "Nights" : "Visits"}</dt><dd>{nights ? `${p.nights} · ${avg(p.perNight)} per night` : p.visits}</dd>
        <dt>Coverage</dt><dd>{coverageOk ? <Chip tone="ok" sm>Verified</Chip> : <Chip tone="warn" sm>Requires review</Chip>}</dd>
        <dt>Next month</dt><dd>{jan.length ? `Existing appointment ${jan[0].id} on ${fmtDay(jan[0].day)} — check duplicate` : "No appointment"}</dd>
        <dt>Rest of this month</dt><dd>{upcoming.length ? `${upcoming.length} booked (${upcoming.map((a) => shortDay(a.day)).join(", ")})` : "None booked"}</dd>
      </dl>
      <div className={flagged ? "warnbox" : "okbox"} style={{ marginTop: 12 }}>
        {nights ? (flagged ? `Average per patient-night ${avg(p.perNight)} is above the limit of ${int(c.rule?.limit)}. For information only: the limit applies to the whole account.` : "Average per patient-night is within the limit.")
          : flagged ? `⚑ Above the patient reference by ${sar(p.charge - ref)}. Review scheduling with the patient.` : "Within the patient reference."} Financial flags never block care.
      </div>
      <div style={{ marginTop: 12, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        {req ? <><Chip tone="info">January request {req.id} · {req.status}</Chip><span className="note">by {req.by}, {shortDay(req.day)}</span></> : !nights && <Button kind="primary" icon="calendar" disabled={!!block} title={block || undefined} onClick={() => { setFlex(false); setAgree(false); setTried(false); setConfirm(true); }}>Request January alternative</Button>}
        {block && !req && <span className="note">{block}</span>}
      </div>
      <h3 style={{ margin: "16px 0 8px", fontSize: 14 }}>Visits and services</h3>
      <div className="tw"><table className="dt compact"><thead><tr><th>Date</th><th>Visit</th><th>Unit</th><th>Services</th><th className="n">Total</th></tr></thead>
        <tbody>{visits.map(([id, v]) => <tr key={id}><td className="nw">{shortDay(v.day)}</td><td>{v.type}<span className="sub">{id}</span></td><td>{v.unit}</td><td>{v.svc.map(([s, a]) => `${valName(s)} ${int(a)}`).join(" · ")}</td><td className="n"><b>{int(v.svc.reduce((t, x) => t + x[1], 0))}</b></td></tr>)}</tbody>
        <tfoot><tr><td colSpan={4}>Total</td><td className="n">{int(p.charge)}</td></tr></tfoot></table></div>
      {confirm && (
        <Modal title={`Request a January date for ${p.id}`} icon="calendar" onClose={() => setConfirm(false)}
          foot={<Button kind="primary" onClick={() => { setTried(true); if (!flex || !agree) return; c.requestNextMonth(p.id, c.key, p.charge, ref); setConfirm(false); }}>Record request</Button>}>
          <Safety text="Only a clinically flexible visit can move. Urgent and time-sensitive care keeps its medically indicated date." />
          <div className={"field" + (tried && !flex ? " bad" : "")}><label className="check"><input type="checkbox" aria-invalid={tried && !flex ? true : undefined} checked={flex} onChange={(e) => setFlex(e.target.checked)} />The next visit is clinically flexible (confirmed by the treating clinician)</label>{tried && !flex && <span className="hint err" role="alert">Please tick this once the treating clinician has confirmed that the visit can move.</span>}</div>
          <div className={"field" + (tried && !agree ? " bad" : "")}><label className="check"><input type="checkbox" aria-invalid={tried && !agree ? true : undefined} checked={agree} onChange={(e) => setAgree(e.target.checked)} />The patient agreed to a January date</label>{tried && !agree && <span className="hint err" role="alert">Please tick this once the patient has agreed to a January date.</span>}</div>
          <p className="note">The request goes to the Contact Center as a task without patient details in the message. No appointment is created automatically.</p>
        </Modal>
      )}
    </Card>
  );
}
