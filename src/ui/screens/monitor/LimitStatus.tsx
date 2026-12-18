import { useMemo } from "react";
import { fmtDay, iso, isoToDay, shortDay } from "../../../domain/calendar";
import { avgWord, GROUP_FORMULA, GROUP_LABEL, unitLow, unitWord } from "../../../domain/constants";
import { cut, filterLines, totals } from "../../../domain/engine/drill";
import { dayRows, ruleOnDay, worse } from "../../../domain/engine/limits";
import { staySummaries } from "../../../domain/engine/readModel";
import { detailCut } from "../../../domain/engine/snapshots";
import { avg, int, pct, sar } from "../../../domain/format";
import { useData, useViewState } from "../../../state/AppStore";
import { DayBars, LimitBars, PushBars, RankedShareBars, TrendChart } from "../../components/charts";
import { Button, Card, Check, Paged, PageHead, Safety, Segmented, StatusChip } from "../../components/primitives";
import { Icon } from "../../icons";
import { KeyStrip, NoRule, NoSource, NotEnough } from "./common";

export function LimitStatus() {
  const c = useData();
  const [mode, setMode] = useViewState<"charge" | "n" | "cum">("mode1", "charge");
  const g = c.sel.group, w = unitLow(g), nights = g !== "OPD_ER";
  const head = <PageHead title="Limit status" sub={c.title}>{c.perms.createAction && c.rule && <Button kind="primary" icon="plus" onClick={() => c.setActionDraft({})}>Create action</Button>}</PageHead>;
  const rows = useMemo(() => dayRows(c.x, c.rule, c.asof), [c.x, c.rule, c.asof]);
  const limits = useMemo(() => Array.from({ length: c.asof }, (_, i) => ruleOnDay(c.data.setup, c.sel.accountId, c.sel.buId, g, i + 1)?.limit ?? null), [c.data.setup, c.sel, c.asof]);
  const specRows = useMemo(() => (c.rule ? cut(filterLines(c.x, {}, c.asof), "spec", c.rule.limit) : []), [c.x, c.rule, c.asof]);
  const stays = useMemo(() => staySummaries(c.x, c.asof), [c.x, c.asof]);
  const tot = useMemo(() => totals(filterLines(c.x, {}, c.asof), c.rule?.limit || 0), [c.x, c.rule, c.asof]);
  const snap = c.source === "snapshot";
  const snapSpec = useMemo(() => (snap && c.rule ? detailCut(c.detail.lines, "spec", c.rule.limit) : []), [snap, c.detail.lines, c.rule]);
  const snapDay = snap && c.snap ? c.snap.snapshotDays.includes(c.asof) : true;
  if (c.noSource(c.sel.group)) return <>{head}<NoSource /></>;
  if (!c.rule || !c.m) return <>{head}<NoRule /></>;
  const m = c.m, p = m.proj, r = c.rule;
  if (!p) return <>{head}<KeyStrip /><NotEnough /></>;
  const what = nights ? "each patient-night" : "each unique patient";
  const title = m.status === "nodata" ? "Too early to judge this limit" : m.status === "red" ? "This limit is exceeded" : m.status === "amber" ? (m.projStatus === "red" ? "Close to the limit, and expected to go over it" : "Close to the limit") : m.projStatus === "red" ? "Within the limit now, but expected to go over it" : m.projStatus === "amber" ? "Within the limit now, but expected to get close" : "Within the limit";
  const now = m.status === "nodata" ? `Only ${int(m.N)} ${w} so far. A status needs at least ${r.min}.` : `On average ${what} cost SAR ${avg(m.avg)}${g === "OPD_ER" ? " in OPD and ER together" : ` in ${GROUP_LABEL[g]}`} this month. The limit is SAR ${avg(r.limit)}. The charge is ${sar(Math.abs(m.headroom || 0))} ${(m.headroom || 0) < 0 ? "above the limit total. That amount cannot be claimed." : "below the limit total."}`;
  const next = p.required == null ? `No more ${w} are expected this month.` : p.required < 0 ? "The charge is already above the limit total expected for the whole month, so the limit cannot be met at the current pace." : p.expected != null && p.expected <= p.required ? "If the current pace continues, the month ends within the limit." : `To end within the limit, the next ${int(p.nFuture)} ${w} must average SAR ${avg(p.required)} or less. At the current pace they will average SAR ${avg(p.expected)}, and the month ends with a loss of ${sar(p.loss)}.`;
  const tbl: [string, string, string][] = [[unitWord(g), int(m.N), int(p.N)], ["Charge", sar(m.C), sar(p.C)], [avgWord(g), avg(m.avg), avg(p.avg)], ["Limit total", sar(m.ceiling), sar(p.ceiling)], ["Used %", pct(m.util), pct(p.util)], ["Room left", sar(m.headroom), sar(p.headroom)], ["Loss (not claimable)", sar(m.loss), sar(p.loss)]];
  const total = rows.reduce((a, q) => a + q.charge, 0), canDay = c.perms.screens.includes("drill");
  const sev = m.status === "nodata" ? "nodata" : worse(m.status, m.projStatus);
  const openDay = (d: number) => { c.resetDrill({ from: d, to: d }); c.go("drill"); };
  return (
    <>
      {head}
      <Safety />
      <div className={"say " + sev}><span className="ic"><Icon name={sev === "green" ? "checkCircle" : sev === "nodata" ? "clock" : "alert"} size={22} /></span><div><h2>{title}</h2><p>{now}</p>{m.status !== "nodata" && <p>{next}</p>}</div></div>
      <KeyStrip />
      <div className="grid-2">
        <Card title={`${avgWord(g)} against the limit`} icon="gauge" sub={GROUP_FORMULA[g]}>
          <LimitBars limit={r.limit} rows={[
            { label: "This month so far", v: m.avg, sub: `Average of the ${int(m.N)} ${w} already billed` },
            { label: "Expected at month end", v: p.avg, sub: `If the pace of the last ${p.window} days continues` },
            { label: `Next ${nights ? "nights" : "patients"}, at this pace`, v: p.expected, sub: p.nFuture ? `${int(p.nFuture)} more expected by 31 Dec` : "No more expected this month" },
            { label: `Next ${nights ? "nights" : "patients"}, maximum`, v: p.required, sub: "The highest average that still ends within the limit", goal: true },
          ]} />
        </Card>
        {snap ? (
          <Card title="Charges by specialty" icon="pie" sub={c.detail.date ? `From the details of ${fmtDay(isoToDay(c.detail.date))}. Patients per specialty are not shown: one patient can be in several rows, so only the SQL summary counts them once.` : "No details for this day."}>
            <RankedShareBars rows={snapSpec.map((q) => ({ label: q.v || "Not recorded", value: q.charge, sub: `${int(q.rows)} rows` }))} total={snapSpec.reduce((a, q) => a + q.charge, 0)} onPick={canDay ? (v) => { c.resetDrill({ view: "spec", open: { ["/spec:" + v]: 1 } }); c.go("drill"); } : undefined} />
          </Card>
        ) : (
        <Card title="Which specialties move the average" icon="pie" sub={`Charge above (+) or below (−) what the limit allows for that specialty's ${w}, in SAR.`}>
          <PushBars rows={specRows.map((q) => ({ v: q.v, label: q.v || "Not recorded", contribution: q.contribution }))} onPick={canDay && c.perms.cuts.includes("doc") ? (v) => { c.resetDrill({ view: "spec", open: { ["/spec:" + v]: 1 } }); c.go("drill"); } : undefined} />
        </Card>
        )}
      </div>
      <Card title="Day by day" icon="calendar" actions={<Segmented label="Daily chart" value={mode} onChange={setMode} options={[["charge", "Charge"], ["n", unitWord(g)], ["cum", "Running average"]]} />}>
        {mode === "cum" ? <TrendChart rows={rows} limits={limits} unitLabel={avgWord(g).toLowerCase()} /> : <DayBars rows={rows} mode={mode} unitLabel={unitWord(g)} onDay={canDay && !snap ? openDay : undefined} />}
        {mode !== "cum" && <p className="note">Busy day: more than {r.rush}% of the average volume of the 7 days before.{snap ? " Volume here is new unique patients per day: the change between two daily snapshots." : canDay && " Select a bar to see that day in Drill-down."}</p>}
      </Card>
      {nights && (
        <Card title={`${GROUP_LABEL[g]} stays: charges ÷ patient-nights`} icon="bed" sub={`Each row is one patient: nights spent in ${GROUP_LABEL[g]} units and the charges attributed to those units by the unit code on each line. For information only: the limit applies to the whole account.`}>
          <Paged rows={stays} size={15}>{(vis) => (
            <div className="tw"><table className="dt compact" data-stays><thead><tr><th>Patient ID</th><th>Units</th><th>Nights</th><th className="n">Patient-nights</th><th className="n">Charge (SAR)</th><th className="n">Average per patient-night</th><th>Against limit</th></tr></thead>
              <tbody>{vis.map((s) => { const a = s.nights ? s.charge / s.nights : null; return <tr key={s.patientId} data-patient={s.patientId}><td className="nw"><b>{s.patientId}</b></td><td>{s.unitCodes.join(", ")}</td><td className="nw">{shortDay(s.firstNight)} – {shortDay(s.lastNight)}</td><td className="n">{s.nights}</td><td className="n">{int(s.charge)}</td><td className="n"><b>{avg(a)}</b></td><td>{a != null && a > r.limit ? <span className="t-red">Above {int(r.limit)}</span> : <span className="t-green">Below {int(r.limit)}</span>}</td></tr>; })}</tbody></table></div>
          )}</Paged>
          <div className="recon"><span>{int(stays.filter((s) => s.nights && s.charge / s.nights > r.limit).length)} of {int(stays.length)} patients average above the limit per night. Rule total: {sar(m.C)} ÷ {int(m.N)} patient-nights = <b>{avg(m.avg)}</b>.</span></div>
        </Card>
      )}
      <details className="card more">
        <summary><Icon name="chevronDown" size={16} />All figures and how they are calculated</summary>
        <div className="tw"><table className="dt compact" data-figures><thead><tr><th></th><th className="n">To date</th><th className="n">Forecast month-end</th></tr></thead>
          <tbody>{tbl.map((q) => <tr key={q[0]}><td>{q[0]}</td><td className="n">{q[1]}</td><td className="n"><b>{q[2]}</b></td></tr>)}<tr><td>Status</td><td className="n"><StatusChip s={m.status} sm /></td><td className="n"><StatusChip s={m.projStatus} sm /></td></tr></tbody></table></div>
        <ul className="plain">
          {snap && <li>Figures come from the SQL snapshots (Charge Per Unique Patient), {c.snapKind === "dataverse" ? "loaded daily into Dataverse by the Dataflow" : "a test copy built from the demo data"}. Each snapshot is the month to date on its DataDate; snapshots are never added together.{snapDay ? "" : " There is no snapshot for this day: the figures are spread evenly between the snapshots before and after it."}</li>}
          {snap && <li>Daily figures are the change between two daily snapshots: new unique patients and charge added that day.</li>}
          {g === "OPD_ER" && snap ? <li>One limit covers OPD and ER. SQL counts each patient once across OPD and ER.</li> : g === "OPD_ER" ? <li>One limit covers OPD and ER. A patient seen in both counts once ({int(tot.bothOpdEr)} such patients so far), and the charges of both are added.</li> : <li>{GROUP_LABEL[g]} has its own limit. The denominator is patient-nights from night stays. Charges are attributed to {GROUP_LABEL[g]} by the unit code on each charge line.</li>}
          <li>Average = charge ÷ {w}. Limit total = {w} × limit. Used % = average ÷ limit. Loss = charge above the limit total.</li>
          <li>Warning from {r.amber}% of the limit, Over limit from {r.red}%. A status needs at least {r.min} {w}.</li>
          <li>The forecast uses the last {p.window} days: {avg(p.newPerDay)} new {w} and SAR {avg(p.chargePerDay)} per day, for the {p.rem} days left. Recovery-plan attendees are left out of this pace.</li>
        </ul>
        <h3 style={{ margin: "14px 0 8px", fontSize: 14 }}>Daily table</h3>
        <div className="tw"><table className="dt compact" data-days><thead><tr><th>Day</th><th className="n">{unitWord(g)}</th><th className="n">Charge (SAR)</th><th className="n">Daily average</th><th className="n">Running average</th><th className="n">Volume against usual</th>{canDay && <th></th>}</tr></thead>
          <tbody>{rows.map((q) => <tr key={q.day}><td className="nw"><b>{shortDay(q.day)}</b></td><td className="n">{int(q.n)}</td><td className="n">{int(q.charge)}</td><td className="n">{avg(q.avg)}</td><td className="n">{avg(q.cum)}</td><td className="n">{q.ratio == null ? "—" : Math.round(q.ratio * 100) + "%"}{q.rush ? " Busy day" : ""}</td>{canDay && <td className="n">{snap ? "" : <button className="link" onClick={() => openDay(q.day)}>See day</button>}</td>}</tr>)}</tbody></table></div>
        <div className="recon"><Check ok={Math.round(total) === Math.round(m.C)}>daily charges add up to {sar(m.C)}</Check><span className="note">Rule {r.id} in force on {iso(c.asof)}.</span></div>
      </details>
    </>
  );
}
