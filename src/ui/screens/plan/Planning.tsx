import { useState } from "react";
import { fmtDay, shortDay } from "../../../domain/calendar";
import { FUNNEL_STEPS, PROSPECT_SEGMENTS, SEGMENT_TASK } from "../../../domain/constants";
import { funnel } from "../../../domain/engine/execution";
import { assess, mix, positiveOptions, PRESETS, suggested } from "../../../domain/engine/recovery";
import { avg, int, pct, sar } from "../../../domain/format";
import { Button, Card, Chip, Empty, Field, Kpi, Modal, NumberInput, PageHead, Safety, Select } from "../../components/primitives";
import { HBar } from "../../components/charts";
import { PlanGuard, usePlanning } from "./usePlanning";

const SUB_SCEN = "Compare alternatives before deciding. Reviewing loads a draft into the Action center; only the Action center approves.";
const SUB_AC = "Edit, lock and balance the remaining targets, then approve once. Approval replaces pending outreach; completed outcomes stay.";

function Assumptions() {
  const p = usePlanning(), c = p.c;
  return (
    <div className="toolbar">
      <NumberInput label="Contact → eligible %" value={p.ps.conversionPct} min={1} max={100} onChange={(v) => p.update({ conversionPct: Math.min(100, Math.max(1, Math.round(+v || 1))) })} />
      <NumberInput label="SAR per assignment" value={p.ps.unitCost} min={0} onChange={(v) => p.update({ unitCost: Math.max(0, +v || 0) })} />
      <Field label="Prospect segment" float="fixed"><Button onClick={() => c.go("opportunities")}>{p.ps.segment < 0 ? "All segments" : PROSPECT_SEGMENTS[p.ps.segment]}</Button></Field>
      <details className="more grow" style={{ maxWidth: 520 }}><summary>How estimates work</summary><p className="note">{p.g.trials} seeded trials vary conversion by ±30% and capacity by ±20% per specialty. Success means covering the whole current forecast gap. This is a sensitivity test, not a calibrated probability. Net benefit caps planned room left at the gap and deducts available outreach assignments. Capacity assumes {p.g.capacitySharePct}% of baseline specialty volume (General settings), not rosters or rooms.</p></details>
    </div>
  );
}

export function Scenarios() {
  return <PlanGuard title="Recovery scenarios" sub={SUB_SCEN}><ScenariosBody /></PlanGuard>;
}
function ScenariosBody() {
  const p = usePlanning(), c = p.c, pm = p.pm!;
  const set = PRESETS.map((x) => ({ name: x.name, t: mix(pm, p.stock, p.ps.conversionPct, x.f), saved: false })).concat(p.ps.scenarios.map((s) => ({ name: s.name, t: s.targets, saved: true })));
  const load = (t: Record<string, number>) => { p.update({ overrides: t, locks: {} }); c.go("plan"); };
  return (
    <>
      <PageHead title="Recovery scenarios" sub={`${SUB_SCEN} ${c.title}`} />
      <Card title="Compare recovery scenarios" icon="scale" sub={`Forecast gap ${sar(pm.gap)} · ${pm.left} days left · presets aim for 75%, 100% and 118% of the gap within supply and capacity.`}>
        <Assumptions />
        {pm.left === 0 ? <Empty title="Month closed">No days remain for outreach.</Empty> : (
          <div className="tw"><table className="dt" data-scenarios><thead><tr><th>Scenario</th><th className="n">Patients</th><th className="n">Gross room left</th><th className="n">Cost</th><th className="n">Net benefit</th><th className="n">Gap left</th><th className="n">Over capacity</th><th className="n">Contacts short</th><th className="n">Closure chance</th><th></th></tr></thead>
            <tbody>{set.map(({ name, t, saved }) => { const z = assess(pm, t, p.stock, p.ps.conversionPct, p.ps.unitCost, p.g.trials); return (
              <tr key={name}><td><b>{name}</b>{saved && <span className="sub">Saved custom mix</span>}</td><td className="n">{int(z.n)}</td><td className="n">{sar(z.gross)}</td><td className="n">{sar(z.cost)}</td><td className="n">{sar(z.net)}</td><td className={"n " + (z.remaining > 0 ? "t-red" : "t-green")}>{sar(z.remaining)}</td><td className="n">{int(z.overCapacity)}</td><td className="n">{int(z.missing)}</td><td className="n"><b>{pct(z.prob)}</b></td>
                <td className="n"><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}><Button size="xs" onClick={() => load(t)}>Review</Button>{saved && p.c.perms.editPlan && <Button size="xs" kind="ghost" aria-label={"Delete " + name} onClick={() => p.update({ scenarios: p.ps.scenarios.filter((s) => s.name !== name) })}>Delete</Button>}</div></td></tr>
            ); })}</tbody></table></div>
        )}
        <p className="note" style={{ marginTop: 10 }}>Closing the financial gap and meeting a patient target are different outcomes. A plan can cover the gap on paper and still be hard to execute: compare closure chance, contact shortage and capacity together.</p>
      </Card>
      <div className="grid-2">
        <Card title="Specialty opportunities" icon="pie" sub="Room left per additional eligible unique patient = limit − specialty average.">
          <div className="tw"><table className="dt compact"><thead><tr><th>Specialty</th><th className="n">Average</th><th className="n">Room left / patient</th><th className="n">Needed alone</th><th className="n">Capacity</th></tr></thead>
            <tbody>{pm.options.map((o) => <tr key={o.name}><td>{o.name}</td><td className="n">{avg(o.avg)}</td><td className={"n " + (o.net > 0 ? "t-green" : "t-red")}>{int(o.net)}</td><td className="n">{o.need == null ? <span className="t-muted">No positive room left</span> : int(o.need)}</td><td className="n">{int(o.capacity)}</td></tr>)}</tbody></table></div>
        </Card>
        <Card title="Recommended feasible mix" icon="target" sub="Highest room left first, limited by capacity. Does not check contact supply.">
          {!pm.plan.length ? <p className="note">{pm.gap > 0 ? "No specialty has positive room left and capacity." : "No recovery is needed at the current forecast."}</p> : (
            <div className="tw"><table className="dt compact"><thead><tr><th>Specialty</th><th className="n">Target</th><th className="n">Per day</th><th className="n">Expected room left</th></tr></thead>
              <tbody>{pm.plan.map((x) => <tr key={x.name}><td>{x.name}</td><td className="n">{int(x.n)}</td><td className="n">{pm.left ? int(Math.ceil(x.n / pm.left)) : "—"}</td><td className="n">{sar(x.impact)}</td></tr>)}</tbody></table></div>
          )}
          <p style={{ marginTop: 10 }}>Remaining uncovered risk: <b className={pm.remaining ? "t-red" : "t-green"}>{sar(pm.remaining)}</b></p>
          <div style={{ marginTop: 10 }}><Button kind="primary" icon="arrowRight" onClick={() => c.go("plan")}>Review and edit in Action center</Button></div>
        </Card>
      </div>
    </>
  );
}

export function ActionCenter() {
  return <PlanGuard title="Action center" sub={SUB_AC}><ActionCenterBody /></PlanGuard>;
}
function ActionCenterBody() {
  const p = usePlanning(), c = p.c, pm = p.pm!, z = p.z!, ex = p.exec!;
  const [confirm, setConfirm] = useState(false);
  const [err, setErr] = useState("");
  const editable = c.perms.editPlan && !p.closed && !p.futureVersions.length;
  const opts = positiveOptions(pm);
  const setTarget = (name: string, v: string) => p.update({ overrides: { ...p.draft, ...p.ps.overrides, [name]: Math.min(1000000, Math.max(0, Math.floor(+v || 0))) } });
  const onApprove = () => { setErr(""); if (p.approveBlock) return setErr(p.approveBlock); if (p.approved) setConfirm(true); else p.approve(); };
  if (p.closed) {
    const unmet = Object.values(ex.committed).reduce((a, b) => a + b, 0);
    return (
      <>
        <PageHead title="Action center" sub={`December closed · final results. ${c.title}`} />
        <div className="kpis"><Kpi label="Approved but unmet" value={int(unmet)} icon="target" tone={unmet ? "warn" : "ok"} sub="Patients at month-end" /><Kpi label="Final revenue at risk" value={sar(c.m!.loss)} icon="alert" tone={(c.m!.loss || 0) > 0 ? "bad" : "ok"} sub="Based on actual charges" /></div>
        <Card title="Last approved plan" icon="lock" sub="No days remain for outreach. Capacity checks have ended. Unapproved edits are excluded.">
          {!p.approved ? <p className="note">No plan was approved this month.</p> : (
            <div className="tw"><table className="dt compact"><thead><tr><th>Specialty</th><th className="n">Last approved target</th><th className="n">Attended since approval</th><th className="n">Unmet at close</th></tr></thead>
              <tbody>{Object.keys(ex.baseline).filter((k) => ex.baseline[k] > 0).map((k) => <tr key={k}><td>{k}</td><td className="n">{int(ex.baseline[k])}</td><td className="n">{int(ex.baseline[k] - (ex.committed[k] || 0))}</td><td className="n">{int(ex.committed[k] || 0)}</td></tr>)}</tbody></table></div>
          )}
        </Card>
        <ExecutionLog />
      </>
    );
  }
  return (
    <>
      <PageHead title="Action center" sub={`${SUB_AC} ${c.title}`}>
        <Button onClick={() => c.go("scenarios")} icon="scale">Compare scenarios</Button>
        <Button kind="primary" icon="checkCircle" onClick={onApprove} disabled={!c.perms.approvePlan} title={c.perms.approvePlan ? undefined : "Only the Insurance Admin approves plans"}>{p.approved ? "Reapprove and reassign" : "Approve and assign outreach"}</Button>
      </PageHead>
      {err && <div className="errors" role="alert">{err}</div>}
      {p.futureVersions.length > 0 && <div className="banner warn">Plan v{p.futureVersions[0].no} was approved on {fmtDay(p.futureVersions[0].day)}, after the selected day. Move As of to that day or later to edit or reapprove.</div>}
      <Safety text="Outreach goes only to eligible patients with coverage, contact consent and a genuine care need. Financial targets never delay or reduce clinically necessary care." />
      <div className="kpis" data-plan-kpis>
        <Kpi label="Remaining gap" value={sar(z.remaining)} tone={z.remaining > 0 ? "bad" : "ok"} icon="target" sub={`If all ${int(z.n)} targets attend · forecast gap ${sar(pm.gap)}`} />
        <Kpi label="Planned used %" value={pct(z.util, 2)} tone={(z.util || 0) > 1 ? "warn" : "ok"} icon="gauge" sub={`${int(z.n)} additional patients`} />
        <Kpi label="Net benefit" value={sar(z.net)} icon="coins" tone="info" sub={`${sar(z.cost)} outreach cost`} />
        <Kpi label="Gap closure chance" value={pct(z.prob)} icon="scale" tone={z.prob >= 0.8 ? "ok" : z.prob >= 0.4 ? "warn" : "bad"} sub={`Illustrative · ${p.g.trials} trials`} />
      </div>
      <Card title="Recovery simulator · remaining patients" icon="target" sub={`${int(z.calls)} contacts available for this plan · ${int(z.missing)} contacts short · ${int(z.overCapacity)} patients above estimated capacity · ${pm.left ? int(Math.ceil(z.n / pm.left)) : 0} patients per day`}
        actions={editable && <><Button size="sm" onClick={p.autoBalance}>Auto balance unlocked rows</Button><Button size="sm" onClick={() => p.update({ overrides: {}, locks: {} })}>System mix</Button><Button size="sm" onClick={() => { p.update({ scenarios: p.ps.scenarios.concat([{ name: `Custom ${p.ps.scenarios.length + 1} · ${shortDay(c.asof)}`, targets: p.draft }]) }); c.go("scenarios"); }}>Save and compare</Button></>}>
        <Assumptions />
        <div className="tw"><table className="dt" data-planner><thead><tr><th>Lock</th><th>Specialty</th><th className="n">Suggested</th><th className="n">Your target</th><th className="n">Capacity</th><th>Daily pace · room left</th><th className="n">Contacts needed / usable</th><th className="n">Approved left</th></tr></thead>
          <tbody>{opts.map((o) => {
            const n = p.proposed(o.name), row = z.rows.find((r) => r.name === o.name)!, over = n - o.capacity;
            return (
              <tr key={o.name} className={over > 0 ? "hl" : ""}>
                <td><label className="check"><input type="checkbox" aria-label={`Lock ${o.name}`} disabled={!editable} checked={!!p.ps.locks[o.name]} onChange={(e) => p.update({ locks: { ...p.ps.locks, [o.name]: e.target.checked }, overrides: { ...p.draft, ...p.ps.overrides } })} /></label></td>
                <td><b>{o.name}</b><span className="sub">avg {avg(o.avg)} · room left {int(o.net)}</span></td>
                <td className="n">{int(suggested(pm, o.name))}</td>
                <td className="n"><input className="input num" type="number" min={0} max={1000000} aria-label={`${o.name} target`} disabled={!editable} value={n} onChange={(e) => setTarget(o.name, e.target.value)} /></td>
                <td className="n">{int(o.capacity)}</td>
                <td className="nw">{pm.left ? int(Math.ceil(n / pm.left)) : 0} / day · {sar(n * o.net)} {over > 0 && <span className="chip bad sm" title={`Target ${int(n)} exceeds estimated capacity ${int(o.capacity)} by ${int(over)} patients over ${pm.left} days. Capacity assumes ${p.g.capacitySharePct}% of baseline specialty volume.`}>+{int(over)} over capacity</span>}</td>
                <td className="n">{int(row.contacts)} / {int(row.usable)}{row.short > 0 && <span className="sub t-red">{int(row.short)} short</span>}</td>
                <td className="n">{int(p.committed[o.name] || 0)}</td>
              </tr>
            );
          })}</tbody></table></div>
        <p className="note" style={{ marginTop: 10 }}>Lock a manual target before balancing. Capacity warnings are advisory: reducing one specialty does not free capacity or contacts in another. Simulated slots vary by ±20% a day. Approval replaces pending outreach; completed assignments stay in the log.</p>
      </Card>
      <ExecutionLog />
      {confirm && <Modal title="Replace remaining assignments?" icon="refresh" onClose={() => setConfirm(false)} foot={<Button kind="primary" onClick={() => { setConfirm(false); p.approve(); }}>Reapprove</Button>}><p>Unprocessed prospects return to the pool and a new plan version is recorded. Outcomes already processed stay. Versions are alternatives: their targets are never added together.</p></Modal>}
    </>
  );
}

function ExecutionLog() {
  const p = usePlanning();
  const log = p.exec ? p.exec.log.slice().reverse() : [];
  return (
    <Card title="Execution log" icon="doc" sub="Newest first. No messages are sent; this is a simulation.">
      {!log.length ? <p className="note">No actions executed yet. Approve a plan and move the As of day forward.</p> : (
        <div className="tw" style={{ maxHeight: 320, overflowY: "auto" }}><table className="dt compact"><thead><tr><th>Day</th><th>Event</th></tr></thead><tbody>{log.map((l, i) => <tr key={i}><td className="nw">{shortDay(l.day)}</td><td>{l.text}</td></tr>)}</tbody></table></div>
      )}
    </Card>
  );
}

export function Opportunities() {
  return <PlanGuard title="Opportunities" sub="Synthetic CRM candidate pool"><OpportunitiesBody /></PlanGuard>;
}
function OpportunitiesBody() {
  const p = usePlanning(), c = p.c, ex = p.exec!, pros = p.prospects!;
  const [spec, setSpec] = useState("all");
  const avail = pros.filter((q, i) => ex.stage[i] === 0 && q.coverage && q.consent && q.careDue && (p.ps.segment < 0 || q.segment === p.ps.segment) && (spec === "all" || q.specialty === spec));
  return (
    <>
      <PageHead title="Opportunities" sub={`Eligible prospects that are not this month's patients. Only records with coverage, contact consent and a care indication pass. ${c.title}`}>
        <Button kind="primary" icon="arrowRight" onClick={() => c.go("plan")}>Review targets</Button>
      </PageHead>
      <Card title="Candidate pool · synthetic CRM" icon="users" sub="The segment applies to the next approval. The specialty filter only changes this preview.">
        <div className="toolbar">
          <Select label="Segment for next approval" value={String(p.ps.segment)} onChange={(v) => c.perms.editPlan && p.update({ segment: +v })} options={[["-1", "All segments"] as [string, string]].concat(PROSPECT_SEGMENTS.map((g, i) => [String(i), g] as [string, string]))} />
          <Select label="Preview specialty" value={spec} onChange={setSpec} options={[["all", "All specialties"] as [string, string]].concat(p.specialties.map((s) => [s, s] as [string, string]))} />
        </div>
        <div className="tw"><table className="dt compact"><thead><tr><th>Segment</th><th className="n">Available</th><th className="n">Expected eligible unique</th><th>Suggested task</th></tr></thead>
          <tbody>{PROSPECT_SEGMENTS.map((g, i) => { const n = avail.filter((q) => q.segment === i).length; return <tr key={g}><td>{g}</td><td className="n">{int(n)}</td><td className="n">{int(Math.floor((n * p.ps.conversionPct) / 100))}</td><td>{SEGMENT_TASK[i]}</td></tr>; })}</tbody></table></div>
        <p className="note" style={{ margin: "10px 0" }}>{int(avail.length)} available · first 15 records shown</p>
        <div className="tw"><table className="dt compact"><thead><tr><th>Prospect</th><th>Specialty</th><th>Segment</th><th>Checks</th></tr></thead>
          <tbody>{avail.slice(0, 15).map((q) => <tr key={q.id}><td className="code">C-{q.id}</td><td>{q.specialty}</td><td>{PROSPECT_SEGMENTS[q.segment]}</td><td><Chip tone="ok" sm>Coverage · consent · care due</Chip></td></tr>)}</tbody></table></div>
      </Card>
    </>
  );
}

export function Execution() {
  return <PlanGuard title="Execution" sub="Outreach funnel"><ExecutionBody /></PlanGuard>;
}
function ExecutionBody() {
  const p = usePlanning(), c = p.c, ex = p.exec!, pros = p.prospects!;
  const counts = funnel(ex.stage), top = counts[0] || 1;
  return (
    <>
      <PageHead title="Execution" sub={`${p.approved ? "Move the As of day forward to process each day's assignments." : "Approve a plan in the Action center to start."} No messages are sent. Daily eligible arrivals are capped by simulated slots and the outstanding target. ${c.title}`}>
        <Button onClick={() => c.go("plan")} icon="target">Action center</Button>
        <Button kind="primary" icon="next" disabled={c.asof >= c.maxDay} onClick={() => c.moveTo(c.asof + 1)}>Next day</Button>
      </PageHead>
      <Card title="Outreach funnel · cumulative" icon="send">
        {FUNNEL_STEPS.map((s, i) => <div className="funnel-row" key={s}><span>{s}</span><HBar v={counts[i]} max={top} /><b className="n" style={{ textAlign: "right" }}>{int(counts[i])}</b><small className="note">{pct(counts[i] / top)}</small></div>)}
        <p className="note">Each later stage also counts toward the earlier ones. Conversion is measured from contacted to eligible unique attendance.</p>
      </Card>
      <Card title="Specialty performance" icon="pie" flush>
        <div className="tw"><table className="dt"><thead><tr><th>Specialty</th>{FUNNEL_STEPS.map((s) => <th key={s} className="n">{s}</th>)}<th className="n">Target left</th></tr></thead>
          <tbody>{p.specialties.map((s) => { const f = funnel(ex.stage, (i) => pros[i].specialty === s); return <tr key={s}><td>{s}</td>{f.map((n, i) => <td key={i} className="n">{int(n)}</td>)}<td className="n"><b>{int(ex.committed[s] || 0)}</b></td></tr>; })}</tbody></table></div>
      </Card>
      <ExecutionLog />
    </>
  );
}
