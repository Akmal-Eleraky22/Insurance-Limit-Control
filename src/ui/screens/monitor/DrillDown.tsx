import { useMemo, useState } from "react";
import { hasLevel, levelScope } from "../../../domain/engine/alerts";
import { shortDay } from "../../../domain/calendar";
import { FIELD, RANK, unitLow, valName } from "../../../domain/constants";
import { cut, fieldValue, filterLines, pathText, rowStatus, sameScope, totals, type CutRow } from "../../../domain/engine/drill";
import { worse } from "../../../domain/engine/limits";
import { VT_LABEL, type ResolvedLine, type VT } from "../../../domain/engine/readModel";
import { avg, int, pct, sar, signed } from "../../../domain/format";
import type { LimitStatus, Scope, ScopeField } from "../../../domain/types";
import { useData } from "../../../state/AppStore";
import { Button, Card, Check, Chip, Empty, Field, LevelChip, PageHead, Safety, SearchBox, Segmented, Select } from "../../components/primitives";
import { KeyStrip, NoRule } from "./common";

interface Row { r: CutRow; k: ScopeField; kid?: ScopeField; depth: number; id: string; scope: Scope; s: LimitStatus; red: number; amber: number; kids: number }
const PLURAL: Record<string, [string, string]> = { doc: ["doctor", "doctors"], dx: ["diagnosis", "diagnoses"], spec: ["specialty", "specialties"] };

export function DrillDown() {
  const c = useData();
  const f = c.drill, g = c.sel.group, opd = g === "OPD_ER", nights = !opd, w = unitLow(g), cuts = c.perms.cuts;
  const view: ScopeField = cuts.includes(f.view) ? f.view : "spec";
  const vt = opd && f.vt ? f.vt : null, open = f.open || {};
  const levels = ({ spec: ["spec", "doc", "dx"], doc: ["doc", "dx"], dx: ["dx", "doc"], svc: ["svc"] } as Record<ScopeField, ScopeField[]>)[view].filter((k) => cuts.includes(k));
  const L = c.rule ? c.rule.limit : 0, min = c.data.setup.general.levelMin;
  const base = useMemo(() => filterLines(c.x, { from: f.from, to: f.to }, c.asof), [c.x, f.from, f.to, c.asof]);
  const lines = useMemo(() => (vt ? base.filter((l) => l.vt === vt) : base), [base, vt]);
  const all = useMemo(() => totals(base, L), [base, L]), tot = useMemo(() => totals(lines, L), [lines, L]);
  const q = f.q.trim().toLowerCase();
  const rows: Row[] = useMemo(() => {
    if (!c.rule) return [];
    const out: Row[] = [];
    const walk = (ls: ResolvedLine[], depth: number, scope: Scope, id: string) => {
      const k = levels[depth], kid = levels[depth + 1];
      let rs = cut(ls, k, L);
      if (vt) rs = rs.slice().sort((a, b) => b.charge - a.charge);
      if (depth === 0 && q) rs = rs.filter((r) => valName(r.v).toLowerCase().includes(q) || (kid && ls.some((l) => fieldValue(l, k) === r.v && valName(fieldValue(l, kid)).toLowerCase().includes(q))));
      rs.forEach((r) => {
        const me = id + "/" + k + ":" + r.v, mine = kid ? ls.filter((l) => fieldValue(l, k) === r.v) : [], sc = { ...scope, [k]: r.v };
        const st = kid && !vt ? cut(mine, kid, L).map((x) => rowStatus(x.charge, x.n, c.rule!, min)) : [];
        out.push({ r, k, kid, depth, id: me, scope: sc, s: rowStatus(r.charge, r.n, c.rule!, min), red: st.filter((x) => x === "red").length, amber: st.filter((x) => x === "amber").length, kids: st.length });
        if (kid && (open[me] || (q && depth === 0))) walk(mine, depth + 1, sc, me);
      });
    };
    walk(lines, 0, {}, "");
    return out;
  }, [lines, view, open, L, vt, c.rule, min, q, cuts.join()]);
  const head = <PageHead title="Drill-down" sub={c.title} />;
  if (!c.rule || !c.m) return <>{head}<NoRule /></>;
  const dayOpts = Array.from({ length: c.asof }, (_, i) => [String(i + 1), shortDay(i + 1)] as [string, string]);
  const top = rows.filter((r) => r.depth === 0), sumC = top.reduce((a, r) => a + r.r.charge, 0);
  const hot = RANK[worse(c.m.status, c.m.projStatus)] > 0;
  const mine = (o: { accountId: string; buId: string; group: string }) => o.accountId === c.sel.accountId && o.buId === c.sel.buId && o.group === g;
  const acts = c.data.ops.actions.filter(mine);
  // Level subscriptions (Settings › Alert subscriptions) that watch this rule.
  const wat = c.data.setup.subscriptions.filter((s) => s.active && s.type === "instant" && hasLevel(s) && (s.accountId === "All" || s.accountId === c.sel.accountId) && (s.buId === "All" || s.buId === c.sel.buId) && (s.group === "All" || s.group === g)).map((s) => ({ scope: levelScope(s) }));
  const [split, setSplitState] = useState(() => localStorage.getItem("ilc.drill.split") === "1");
  const setSplit = (on: boolean) => { localStorage.setItem("ilc.drill.split", on ? "1" : "0"); setSplitState(on); };
  const showSplit = opd && !vt && split;
  const vtCards: [VT | null, string, number, number][] = [[null, "All visits", all.N, all.C], ["E", VT_LABEL.E, all.byVt.E.n, all.byVt.E.c], ["F", VT_LABEL.F, all.byVt.F.n, all.byVt.F.c], ["R", VT_LABEL.R, all.byVt.R.n, all.byVt.R.c]];
  // Opening a level is a step Back can undo: Back returns to the parent level (for example the specialty above a doctor).
  const toggle = (x: Row) => { const id = x.id, o = { ...open }; if (o[id]) Object.keys(o).forEach((k) => k.indexOf(id) === 0 && delete o[k]); else { c.deepen(x.depth ? valName(x.scope[levels[x.depth - 1]] ?? "") : "Drill-down"); o[id] = 1; } c.setDrill({ open: o }); };
  return (
    <>
      {head}
      <KeyStrip />
      {opd && (
        <div className="vts" role="group" aria-label="Visit type">
          {vtCards.map(([k, l, n, ch]) => <button key={l} type="button" data-vt={k || "all"} aria-pressed={vt === k} onClick={() => c.setDrill({ vt: k })}><b>{l}</b><span className="vc">{sar(ch)}</span><small>{int(n)} patients · {all.C ? pct(ch / all.C) : "—"} of charge</small></button>)}
        </div>
      )}
      <Card>
        <div className="toolbar">
          <Field label="Start from"><Segmented label="Start from" value={view} onChange={(v) => c.setDrill({ view: v, open: {} })} options={cuts.map((k) => [k, FIELD[k]] as [ScopeField, string])} /></Field>
          <Select label="From day" value={String(f.from || 1)} onChange={(v) => c.setDrill({ from: +v === 1 ? null : +v, to: f.to && f.to < +v ? +v : f.to })} options={dayOpts} />
          <Select label="To day" value={String(Math.min(f.to || c.asof, c.asof))} onChange={(v) => c.setDrill({ to: +v === c.asof ? null : +v, from: f.from && f.from > +v ? +v : f.from })} options={dayOpts} />
          <Field label="Search"><SearchBox value={f.q} onChange={(v) => c.setDrill({ q: v })} placeholder={`Search ${levels.map((k) => FIELD[k].toLowerCase()).join(", ")}`} /></Field>
          <div className="grow" style={{ display: "flex", gap: 8 }}>
            {(f.from || f.to) && <Button onClick={() => c.setDrill({ from: null, to: null })}>Whole month to date</Button>}
            {Object.keys(open).length > 0 && <Button onClick={() => c.setDrill({ open: {} })}>Close all</Button>}
          </div>
        </div>
        <Safety />
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12, margin: "10px 0", flexWrap: "wrap" }}><p className="note" style={{ flex: "1 1 420px" }}>{vt ? `Charge for ${VT_LABEL[vt]} visits only. One limit covers OPD and ER together, so no status is shown here.` : "Open a row to see the level below it. Status compares the row's average with the limit. A row above the limit is a place to look, not a breach: the limit applies to the whole account."}</p>
          {opd && !vt && <label className="check" style={{ marginLeft: "auto" }}><input type="checkbox" role="switch" aria-label="Show split by visit type" checked={split} onChange={(e) => setSplit(e.target.checked)} />Show split by visit type (OPD examination, follow-up, ER)</label>}</div>
        {!rows.length ? <Empty title={q ? "No rows match the search" : "No charges for these days"} /> : (
          <div className={"tw sticky-first" + (showSplit ? " split" : "")}><table className="dt" data-drill={view} data-split={showSplit ? "on" : "off"}><thead>
            {showSplit && <tr className="grp"><th colSpan={3}></th><th colSpan={2} className="gl">{VT_LABEL.E}</th><th colSpan={2} className="gl">{VT_LABEL.F}</th><th colSpan={2} className="gl">{VT_LABEL.R}</th><th colSpan={c.perms.createAction ? 4 : 3} className="gl">Total</th></tr>}
            <tr><th>{levels.map((k) => FIELD[k]).join(" › ")}</th>{!vt && <th>Status</th>}<th className="n">{nights ? "Patient-nights" : "Patients"}</th>{showSplit && <><th className="n gl">Patients</th><th className="n">Charge</th><th className="n gl">Patients</th><th className="n">Charge</th><th className="n gl">Patients</th><th className="n">Charge</th></>}<th className={"n" + (showSplit ? " gl" : "")}>Charge (SAR)</th><th className="n">Average</th>{!vt && <th className="n">Over / under (SAR)</th>}{c.perms.createAction && <th></th>}</tr>
          </thead>
            <tbody>{rows.map((x) => {
              const r = x.r, na = acts.filter((a) => sameScope(a.scope, x.scope)).length, nw = wat.filter((a) => sameScope(a.scope, x.scope)).length, miss = Object.values(x.scope).includes(""), nm = pathText(x.scope, valName) || valName(r.v);
              return (
                <tr key={x.id} className={"d" + x.depth} data-level={x.k} data-name={r.v}>
                  <td><div className="tn" style={{ paddingLeft: x.depth * 26 }}>
                    {x.kid ? <button type="button" className="tog" aria-expanded={!!open[x.id]} aria-label={(open[x.id] ? "Close " : "Open ") + valName(r.v)} onClick={() => toggle(x)}>{open[x.id] || (q && x.depth === 0) ? "−" : "+"}</button> : <span className="tog off" />}
                    <div><b>{valName(r.v)}</b>{x.kids > 0 && <small>{x.kids} {PLURAL[x.kid!][x.kids === 1 ? 0 : 1]}{x.red ? ` · ${x.red} above` : ""}{x.amber ? ` · ${x.amber} near` : ""}</small>}
                      {c.perms.screens.includes("patients") && (x.k === "spec" || x.k === "doc") &&
                        <button type="button" className="link" onClick={() => c.go("patients")?.set("origin", {
                          key: c.key, name: nm, filter: { scope: x.scope, from: f.from, to: f.to, vt }
                        })}>Patients</button>}
                      {(na > 0 || nw > 0) && <span className="marks">{na > 0 && <button type="button" className="chip brand sm" onClick={() => { c.setAlertTab("actions"); c.go("alerts"); }}>{na} {na === 1 ? "action" : "actions"}</button>}{nw > 0 && <button type="button" className="chip brand sm" onClick={() => c.perms.editSetup ? c.go("subscriptions") : (c.setAlertTab("alerts"), c.go("alerts"))}>Subscription on</button>}</span>}
                    </div></div></td>
                  {!vt && <td><LevelChip s={x.s} nights={nights} /></td>}
                  <td className="n">{int(r.n)}</td>
                  {showSplit && <><td className="n gl">{int(r.byVt.E.n)}</td><td className="n">{int(r.byVt.E.c)}</td><td className="n gl">{int(r.byVt.F.n)}</td><td className="n">{int(r.byVt.F.c)}</td><td className="n gl">{int(r.byVt.R.n)}</td><td className="n">{int(r.byVt.R.c)}</td></>}
                  <td className={"n" + (showSplit ? " gl" : "")}><b>{int(r.charge)}</b></td><td className="n">{avg(r.avg)}</td>
                  {!vt && <td className={"n " + (r.contribution > 0 ? "t-red" : "")}><b>{signed(r.contribution)}</b></td>}
                  {c.perms.createAction && <td><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
                    <Button size="xs" disabled={miss} title={miss ? "The value is missing in the feed" : undefined} aria-label={"Create action for " + nm} onClick={() => c.setActionDraft({ scope: x.scope, level: true, direction: vt ? "" : r.contribution > 0 && hot ? "Decrease" : "" })}>Action</Button>
                    {c.perms.editSetup && <Button size="xs" disabled={miss} title={miss ? "The value is missing in the feed" : "Add an alert subscription for this row"} aria-label={"Subscribe to alerts for " + nm} onClick={() => c.setSubscriptionDraft({ accountId: c.sel.accountId, buId: c.sel.buId, group: g, scope: x.scope, type: "instant" })}>Alert</Button>}
                  </div></td>}
                </tr>
              );
            })}</tbody>
            <tfoot><tr><td>Total</td>{!vt && <td></td>}<td className="n">{int(tot.N)}</td>{showSplit && <><td className="n gl">{int(tot.byVt.E.n)}</td><td className="n">{int(tot.byVt.E.c)}</td><td className="n gl">{int(tot.byVt.F.n)}</td><td className="n">{int(tot.byVt.F.c)}</td><td className="n gl">{int(tot.byVt.R.n)}</td><td className="n">{int(tot.byVt.R.c)}</td></>}<td className={"n" + (showSplit ? " gl" : "")}>{int(tot.C)}</td><td className="n">{avg(tot.avg)}</td>{!vt && <td className="n">{signed(tot.contribution)}</td>}{c.perms.createAction && <td></td>}</tr></tfoot>
          </table></div>
        )}
        <div className="recon">
          {!q && <Check ok={Math.round(sumC) === Math.round(tot.C) && (!opd || Math.round(tot.byVt.E.c + tot.byVt.F.c + tot.byVt.R.c) === Math.round(tot.C))}>the rows add up to the total charge</Check>}
          {opd && !vt && <span><Chip tone="brand" sm>Counted once</Chip> {int(tot.bothOpdEr)} patients visited both OPD and ER in these days. Each counts once in the total of {int(tot.N)} unique patients, so the visit-type columns add up to more than the total.</span>}
          <span className="note">Patients can add up to more than the total, because one patient can appear in several rows. {!vt && `A row needs at least ${min} ${w} to get a status.`}</span>
        </div>
      </Card>
    </>
  );
}
