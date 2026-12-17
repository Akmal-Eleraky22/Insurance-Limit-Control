import { useState } from "react";
import { shortDay } from "../../../domain/calendar";
import { GROUP_LABEL, STATUS_LABEL } from "../../../domain/constants";
import { cut, filterLines } from "../../../domain/engine/drill";
import { learning } from "../../../domain/engine/learning";
import { assess, costOfDelay, mix, positiveOptions } from "../../../domain/engine/recovery";
import { ceilingSeries } from "../../../domain/engine/limits";
import { int, pct, sar } from "../../../domain/format";
import { useData } from "../../../state/AppStore";
import { Icon } from "../../icons";
import { Button, Card, Kpi, PageHead, Select, StatusChip } from "../../components/primitives";
import { CeilingChart } from "../../components/charts";
import { PlanGuard, usePlanning } from "./usePlanning";

export function Learning() {
  return <PlanGuard title="Learning" sub="Performance review"><LearningBody /></PlanGuard>;
}
function LearningBody() {
  const p = usePlanning(), c = p.c;
  const r = learning(p.exec!, p.prospects!, p.ps.versions, c.m!, c.x, c.rule!.limit, c.asof);
  return (
    <>
      <PageHead title="Learning" sub={`${r.closed ? "December · performance review." : "Performance so far."} Compare what was approved with what happened. ${c.title}`} />
      <div className="kpis">
        <Kpi label="Actual room left" value={sar(r.headroom)} icon="target" tone="ok" sub={`${int(r.attendees)} eligible unique arrivals`} />
        <Kpi label="Avoided exposure" value={sar(r.avoided)} icon="scale" tone="info" sub={`Gap without plan ${sar(r.baseGap)} → actual ${sar(r.actualGap)}`} />
        <Kpi label="Net benefit" value={sar(r.net)} icon="coins" tone={r.net >= 0 ? "ok" : "bad"} sub={`${sar(r.cost)} outreach spent`} />
        <Kpi label="Observed conversion" value={r.conversion == null ? "—" : pct(r.conversion)} icon="users" sub={`${int(r.contacted)} contacted`} />
      </div>
      <Card title="Approval versions" icon="doc" sub={r.closed ? "Claims error compares the charge forecast at approval with the final charge, excluding attendees of that and later versions." : "Claims error is measured at month close. Superseded plans are separate snapshots: do not add their targets."}>
        {!r.rows.length ? <p className="note">No plan approved yet.</p> : (
          <div className="tw"><table className="dt compact"><thead><tr><th>Version</th><th>Approved</th><th className="n">Suggested</th><th className="n">Target</th><th className="n">Assigned</th><th className="n">Achieved</th><th className="n">Planned room left</th><th className="n">Actual room left</th><th className="n">Claims error</th></tr></thead>
            <tbody>{r.rows.map((v) => <tr key={v.no}><td className="code">v{v.no}</td><td>{shortDay(v.day)} · {v.by}</td><td className="n">{int(v.suggested)}</td><td className="n">{int(v.target)}</td><td className="n">{int(v.assigned)}</td><td className="n">{int(v.achieved)}</td><td className="n">{sar(v.planned)}</td><td className="n">{sar(v.actual)}</td><td className="n">{v.claimsError == null ? "Pending" : pct(v.claimsError, 2)}</td></tr>)}</tbody></table></div>
        )}
        <p style={{ marginTop: 10 }}>{r.contacted ? `Next planning assumption based on observed conversion: ${pct(r.conversion)}. Review the sample size before reusing it.` : "No outreach processed yet."}</p>
        {r.contacted > 0 && !r.closed && c.perms.editPlan && <div style={{ marginTop: 10 }}><Button onClick={() => { p.update({ conversionPct: Math.max(1, Math.round(100 * (r.conversion || 0))) }); c.go("plan"); }}>Apply observed conversion to the draft</Button></div>}
      </Card>
      <Card title="Segment outcomes" icon="users" flush>
        <div className="tw"><table className="dt"><thead><tr><th>Segment</th><th className="n">Contacted</th><th className="n">Eligible unique</th><th className="n">Conversion</th><th className="n">Room left</th></tr></thead>
          <tbody>{r.segments.map((s) => <tr key={s.name}><td>{s.name}</td><td className="n">{int(s.contacted)}</td><td className="n">{int(s.eligible)}</td><td className="n">{s.conversion == null ? "—" : pct(s.conversion)}</td><td className="n">{sar(s.headroom)}</td></tr>)}</tbody></table></div>
      </Card>
    </>
  );
}

const QUESTIONS = ["What drives the gap?", "Why this specialty?", "What if I remove 100 patients?", "Can we close the gap?", "Where is execution behind?"];
export function Advisor() {
  return <PlanGuard title="Advisor" sub="Rule-based explanations"><AdvisorBody /></PlanGuard>;
}
function AdvisorBody() {
  const p = usePlanning(), c = p.c, pm = p.pm!, opts = positiveOptions(pm);
  const [q, setQ] = useState(0), [focus, setFocus] = useState(opts[0]?.name || "");
  const o = opts.find((x) => x.name === focus) || opts[0];
  const drivers = cut(filterLines(c.x, {}, c.asof), "spec", c.rule!.limit), d = drivers[0];
  const z = p.z!, n = o ? Math.min(100, p.proposed(o.name)) : 0;
  const y = o ? assess(pm, { ...p.draft, [o.name]: p.proposed(o.name) - n }, p.stock, p.ps.conversionPct, p.ps.unitCost, p.g.trials) : null;
  const balanced = assess(pm, mix(pm, p.stock, p.ps.conversionPct), p.stock, p.ps.conversionPct, p.ps.unitCost, p.g.trials);
  const answers = [
    d ? `${d.v} contributes ${sar(d.contribution)} above the limit across ${int(d.n)} unique patients. Specialties below the limit offset part of it, so the combined gap is smaller. Source: Drivers, month to date.` : "No charges yet.",
    o ? `${o.name} averages ${sar(o.avg)} per patient, leaving ${sar(o.net)} room left per additional eligible unique patient. ${int(p.stock[o.name] || 0)} prospects are available and estimated capacity is ${int(o.capacity)}.` : "No specialty has positive room left.",
    pm.left && o && y ? `Removing ${n} from ${o.name} changes the uncovered risk from ${sar(z.remaining)} to ${sar(y.remaining)} and the closure chance from ${pct(z.prob)} to ${pct(y.prob)}.` : "Month closed.",
    pm.left ? `The balanced mix leaves ${sar(balanced.remaining)} uncovered. The current draft closes the gap in ${pct(z.prob)} of ${p.g.trials} trials, with ${int(z.missing)} contacts short and ${int(z.overCapacity)} patients above capacity.` : `Final risk ${sar(c.m!.loss)}.`,
    p.approved ? opts.map((x) => `${x.name}: ${int(p.committed[x.name] || 0)} remaining, ${int(p.prospects!.filter((r, i) => r.specialty === x.name && p.exec!.stage[i] === 1).length)} pending contacts`).join(" · ") : "No plan is approved.",
  ];
  return (
    <>
      <PageHead title="Advisor" sub={`Choose a question for a rule-based explanation from the current figures. No external AI service is connected. ${c.title}`} />
      <Card title="Plan advisor · local calculations" icon="bulb">
        <div className="toolbar"><Select label="Specialty" value={o?.name || ""} onChange={setFocus} options={opts.map((x) => x.name)} /></div>
        <div className="qchips" style={{ marginBottom: 14 }}>{QUESTIONS.map((s, i) => <button key={s} type="button" className="qchip" aria-pressed={q === i} onClick={() => setQ(i)}>{s}</button>)}</div>
        <p className="reply" data-answer>{answers[q]}</p>
        <div style={{ display: "flex", gap: 10, marginTop: 14 }}><Button onClick={() => c.go("plan")}>Action center</Button><Button onClick={() => c.go("drivers")}>Drivers</Button></div>
      </Card>
    </>
  );
}

/** The closed loop: data → analytics → rules → forecast → root cause → scenarios → approval → execution → impact → learning. */
export function DecisionFlow() {
  const c = useData();
  const opd = c.sel.group === "OPD_ER";
  return opd && c.rule ? <PlanGuard title="Decision flow" sub=""><FlowBody /></PlanGuard> : <FlowBasic />;
}
function FlowBasic() {
  const c = useData();
  return (
    <>
      <PageHead title="Decision flow" sub={c.title} />
      <Card title="Closed-loop decision engine" icon="flow">
        <p className="note">{c.rule ? `${GROUP_LABEL[c.sel.group]} limits count patient-nights. The loop runs through alerts and actions (for example a service mix review) rather than patient recovery planning.` : "No limit rule is in force for this selection."}</p>
        <div className="flow" style={{ marginTop: 12 }}>
          {[["Dotcare data", "drill"], ["Limit rules", "rules"], ["Forecast and alerts", "status"], ["Root cause", "drivers"], ["Actions", "alerts"]].map(([t, s], i, a) => <span key={t} style={{ display: "contents" }}><button type="button" className="step" onClick={() => c.go(s as never)}><b>{t}</b></button>{i < a.length - 1 && <span className="arrow"><Icon name="arrowRight" /></span>}</span>)}
        </div>
      </Card>
    </>
  );
}
function FlowBody() {
  const p = usePlanning(), c = p.c, pm = p.pm!, m = c.m!;
  const r = learning(p.exec!, p.prospects!, p.ps.versions, m, c.x, c.rule!.limit, c.asof);
  const delay = costOfDelay(pm, p.g.capacitySharePct);
  const top = cut(filterLines(c.x, {}, c.asof), "spec", c.rule!.limit)[0];
  const { actual, forecast: fc } = ceilingSeries(c.x, c.rule!.limit, c.asof, m.proj);
  const steps: { t: string; s: string; screen: Parameters<typeof c.go>[0]; hot?: boolean; done?: boolean }[] = [
    { t: "Dotcare data", s: `${int(c.base.quality.total)} charge lines · ${c.unmapped.codes.length} unmapped codes`, screen: "mapping", hot: c.unmapped.codes.length > 0 },
    { t: "Contract rules", s: `Limit ${int(c.rule!.limit)} per unique patient · Warning from ${c.rule!.amber}% · Over limit from ${c.rule!.red}%`, screen: "rules" },
    { t: "Forecast and early warning", s: `Now ${STATUS_LABEL[m.status]} · forecast ${STATUS_LABEL[m.projStatus]} · gap ${sar(pm.gap)}`, screen: "status", hot: m.projStatus === "red" },
    { t: "Root cause", s: top ? `${top.v} ${top.contribution > 0 ? "+" : ""}${int(top.contribution)} SAR` : "—", screen: "drivers" },
    { t: "Scenarios", s: `${pm.plan.length} specialties recommended · ${sar(pm.remaining)} uncovered`, screen: "scenarios" },
    { t: "Management approval", s: p.approved ? `Plan v${p.exec!.activeVersions.length} approved` : "Not approved yet", screen: "plan", done: p.approved },
    { t: "Execution", s: `${int(r.contacted)} contacted · ${int(r.attendees)} eligible arrivals`, screen: "execution", done: r.attendees > 0 },
    { t: "Actual impact", s: `Avoided exposure ${sar(r.avoided)}`, screen: "learning" },
    { t: "Learning", s: r.conversion == null ? "Conversion measured after contacts" : `Observed conversion ${pct(r.conversion)}`, screen: "learning" },
  ];
  return (
    <>
      <PageHead title="Decision flow" sub={`Follow the decision from data through forecasting, review, execution and recalculation. ${c.title}`}>
        <Button kind="primary" icon="next" disabled={c.asof >= c.maxDay} onClick={() => c.moveTo(c.asof + 1)}>Next data day</Button>
      </PageHead>
      <Card title="Closed-loop decision engine" icon="flow" sub="Each step is live for the selected rule. Select a step to open it. Recalculation happens every day.">
        <div className="flow">{steps.map((s, i) => <span key={s.t} style={{ display: "contents" }}><button type="button" className={"step" + (s.hot ? " hot" : s.done ? " done" : "")} onClick={() => c.go(s.screen)}><b>{s.t}</b><span>{s.s}</span></button>{i < steps.length - 1 && <span className="arrow"><Icon name="arrowRight" size={16} /></span>}</span>)}<span className="arrow"><Icon name="refresh" size={16} /></span></div>
      </Card>
      <div className="grid-32">
        <Card title="Charge against the limit total" icon="trend"><CeilingChart actual={actual} forecast={fc} day={c.asof} /></Card>
        <Card title={pm.left ? (pm.gap ? "Early warning · forecast above limit total" : "Forecast within limit total") : "December closed"} icon="alert">
          <div style={{ marginBottom: 10 }}><StatusChip s={m.projStatus} pre="Forecast" /></div>
          <p>{pm.left && pm.gap ? <>The current mix calls for <b>{int(delay.total)} additional patients</b>. Waiting one day changes the required pace from {delay.paceNow ?? "—"} to {delay.paceAfter == null ? "no days available" : `${delay.paceAfter} per day`}. Estimated extra exposure from lost capacity: <b>{sar(delay.extraExposure)}</b> (fixed forecast, before contact constraints).</> : pm.left ? "No additional recovery is needed at the current forecast." : `Final exposure: ${sar(m.loss)}.`}</p>
          {top && <p className="note" style={{ marginTop: 8 }}>Largest positive contribution: {top.v} · {sar(top.contribution)}.</p>}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}><Button onClick={() => c.go("drivers")}>Drivers</Button><Button onClick={() => c.go(pm.left ? "scenarios" : "learning")}>{pm.left ? "Recovery scenarios" : "Learning"}</Button></div>
        </Card>
      </div>
    </>
  );
}
