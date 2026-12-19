import { useMemo, useState } from "react";
import { fmtDay, isoToDay as isoDay } from "../../../domain/calendar";
import { GROUP_LABEL, GROUP_UNIT, LIMIT_GROUPS } from "../../../domain/constants";
import { evaluate, ruleOnDay, type Evaluation } from "../../../domain/engine/limits";
import { ruleKey } from "../../../domain/engine/readModel";
import { int, pct, sar } from "../../../domain/format";
import type { LimitGroup, LimitRule } from "../../../domain/types";
import { useData } from "../../../state/AppStore";
import { CeilingChart, RankedShareBars } from "../../components/charts";
import { cut, filterLines } from "../../../domain/engine/drill";
import { detailCut } from "../../../domain/engine/snapshots";
import { ceilingSeries } from "../../../domain/engine/limits";
import { costOfDelay, planningModel } from "../../../domain/engine/recovery";
import { orderSpecialties } from "../../../domain/constants";
import { AlertTypeChip, Button, Card, Chip, Kpi, PageHead, StatusChip } from "../../components/primitives";
import { Icon } from "../../icons";
import { COLOR_OF } from "../../components/primitives";

interface Cell { accountId: string; buId: string; group: LimitGroup; rule: LimitRule | null; m: Evaluation | null }

export function Overview() {
  const c = useData();
  const is = (k: "accountId" | "buId" | "group", v: string) => c.ov[k] === "All" || c.ov[k] === v;
  const accts = c.data.setup.accounts.filter((a) => a.active && is("accountId", a.id));
  // "All": the units the data has. One unit chosen in the filter bar: that unit, even when the source has no figures for it (a note above says so).
  const bus = (c.ov.buId === "All" ? c.data.bus : c.buChoices).filter((b) => b.active && (c.role.buId ? b.id === c.role.buId : is("buId", b.id)));
  const groups = LIMIT_GROUPS.filter((g) => is("group", g));
  const cells: Cell[] = useMemo(() => {
    const out: Cell[] = [];
    accts.forEach((a) => bus.forEach((b) => groups.forEach((g) => {
      const rule = ruleOnDay(c.data.setup, a.id, b.id, g, c.asof);
      out.push({ accountId: a.id, buId: b.id, group: g, rule, m: rule ? evaluate(c.indexOf(ruleKey(a.id, b.id, g)), rule, c.asof, c.data.setup.general.forecastMethod) : null });
    })));
    return out;
  }, [accts.map((a) => a.id).join(), bus.map((b) => b.id).join(), groups.join(), c.indexOf, c.asof, c.data.setup]);
  const live = cells.filter((x) => x.m && !c.noSource(x.group));
  const n = (s: string) => live.filter((x) => x.m!.status === s).length;
  const exposure = live.reduce((a, x) => a + (x.m!.proj?.loss || 0), 0);
  const loss = live.reduce((a, x) => a + (x.m!.loss || 0), 0);
  const attention = live.filter((x) => x.m!.status === "red" || x.m!.projStatus === "red" || x.m!.status === "amber").sort((p, q) => (q.m!.proj?.loss || 0) - (p.m!.proj?.loss || 0)).slice(0, 6);
  const recent = c.alerts.filter((a) => (!c.role.buId || a.buId === c.role.buId) && a.day === c.asof).slice(0, 6);
  const open = (x: Cell) => { c.select(x.accountId, x.buId, x.group); c.go("status"); };
  const unmappedVisits = new Set(c.unmapped.hits.map((h) => h.visitId)).size;
  const unmappedRows = c.unmapped.codes.reduce((a, u) => a + u.visits, 0);

  return (
    <>
      <PageHead title="Overview">
        {c.perms.screens.includes("alerts") && <Button icon="bell" onClick={() => { c.setAlertTab("alerts"); c.go("alerts"); }}>Alerts · {c.openAlerts} open</Button>}
      </PageHead>
      <div className="kpis">
        <Kpi label="Over limit now" value={n("red")} tone="bad" icon="alert" sub={`${n("amber")} Warning · ${n("green")} Within limit · ${n("nodata")} not enough data`} />
        <Kpi label="Expected over limit" value={live.filter((x) => x.m!.projStatus === "red").length} tone="warn" icon="trend" sub="Forecast month-end, not a breach yet" />
        <Kpi label="Loss to date" value={sar(loss)} tone={loss > 0 ? "bad" : "ok"} icon="coins" sub="Charge above the limits so far" />
        <Kpi label="Forecast exposure" value={sar(exposure)} tone={exposure > 0 ? "warn" : "ok"} icon="target" sub="Sum of each rule's own forecast loss" />
      </div>
      {c.perms.editSetup && c.unmapped.codes.length > 0 && (
        <button type="button" className="slim-link" data-unmapped-link onClick={() => c.go("settings")}>
          <Icon name="link" size={16} />{c.source === "snapshot"
            ? <span><b>{c.unmapped.codes.length} source value{c.unmapped.codes.length === 1 ? "" : "s"} not mapped</b> · {int(unmappedRows)} snapshot rows left out · Map in Settings</span>
            : <span><b>{c.unmapped.codes.length} Dotcare code{c.unmapped.codes.length === 1 ? "" : "s"} not mapped</b> · {int(unmappedVisits)} visits left out · Map in Settings</span>}<Icon name="chevronRight" size={16} />
        </button>
      )}
      <LimitTable cells={cells} groups={groups} open={open} />
      <FocusRule />

      <div className="grid-2">
        <Card title="Needs attention" icon="alert" sub="Over the limit now, close to it, or expected to end over it">
          {!attention.length ? <p className="note">Nothing needs attention in this filter.</p> : (
            <div className="tw"><table className="dt compact"><thead><tr><th>Rule</th><th>Now</th><th>Forecast</th><th className="n">Forecast loss</th></tr></thead>
              <tbody>{attention.map((x) => <tr key={x.accountId + "|" + x.buId + "|" + x.group}><td><button className="link" onClick={() => open(x)}>{c.names.account(x.accountId)} · {c.names.bu(x.buId)} · {GROUP_LABEL[x.group]}</button></td><td><StatusChip s={x.m!.status} sm /></td><td><StatusChip s={x.m!.projStatus} sm /></td><td className="n">{sar(x.m!.proj?.loss)}</td></tr>)}</tbody></table></div>
          )}
        </Card>
        <Card title={`Alerts raised on ${fmtDay(c.asof)}`} icon="bell" sub="Warning and Over limit are month to date. Expected types are forecasts.">
          {!recent.length ? <p className="note">No alerts were raised on this day.</p> : (
            <div className="tw"><table className="dt compact"><thead><tr><th>Alert</th><th>Type</th><th>Where</th></tr></thead>
              <tbody>{recent.map((a) => <tr key={a.id}><td className="code">{a.id}</td><td><AlertTypeChip t={a.type} sm /></td><td>{c.names.account(a.accountId)} · {c.names.bu(a.buId)} · {GROUP_LABEL[a.group]}</td></tr>)}</tbody></table></div>
          )}
        </Card>
      </div>
    </>
  );
}

/** Overview panels for the selected rule (Synapse V7 record): charge against the limit, charges by specialty, early warning. */
function FocusRule() {
  const c = useData();
  const lines = useMemo(() => filterLines(c.x, {}, c.asof), [c.x, c.asof]);
  const snap = c.source === "snapshot";
  // On snapshot data the specialties come from the details: charge adds up, patients per specialty do not (one patient can be in several rows).
  const spec = useMemo(() => {
    if (!c.rule) return [];
    if (snap) return detailCut(c.detail.lines, "spec", c.rule.limit).map((r) => ({ v: r.v, charge: r.charge, n: r.n, contribution: 0, sub: `${int(new Set(c.detail.lines.filter((l) => l.spec === r.v).map((l) => l.doc)).size)} doctors` }));
    return cut(lines, "spec", c.rule.limit).sort((a, b) => b.charge - a.charge).map((r) => ({ ...r, sub: `${int(r.n)} ${c.sel.group === "OPD_ER" ? "patients" : "nights"}` }));
  }, [lines, c.rule, snap, c.detail.lines, c.sel.group]);
  const series = useMemo(() => (c.rule && c.m ? ceilingSeries(c.x, c.rule.limit, c.asof, c.m.proj) : null), [c.x, c.rule, c.m, c.asof]);
  const pm = useMemo(() => {
    if (!c.rule || !c.m || c.sel.group !== "OPD_ER" || snap) return null;
    const g = c.data.setup.general.planning;
    return planningModel(c.x, c.rule, c.asof, c.m, g.capacitySharePct, orderSpecialties(lines.filter((l) => !l.plan).map((l) => l.specialty)), g.capacityWeights);
  }, [c.x, c.rule, c.m, c.asof, c.sel.group, c.data.setup.general.planning, lines, snap]);
  const name = `${c.names.account(c.sel.accountId)} · ${c.names.bu(c.sel.buId)} · ${GROUP_LABEL[c.sel.group]}`;
  if (!c.rule || !c.m || !series) return <Card title={`Focus: ${name}`} icon="target"><p className="note">No limit rule is in force for this selection. Choose one account, business unit and department above, or open a box.</p></Card>;
  const total = spec.reduce((a, r) => a + r.charge, 0), m = c.m, delay = pm ? costOfDelay(pm, c.data.setup.general.planning.capacitySharePct) : null;
  const top = spec.slice().sort((a, b) => b.contribution - a.contribution)[0];
  return (
    <>
      <div className="grid-32">
        <Card title={`Monthly charge against the limit · ${name}`} icon="trend" sub="Limit total = count to date × limit. Dashed lines continue the forecast to month-end.">
          <CeilingChart actual={series.actual} forecast={series.forecast} day={c.asof} />
        </Card>
        <Card title="Charges by specialty" icon="pie" sub={snap ? (c.detail.loading ? "Loading the details…" : c.detail.date ? `Share of SAR ${int(total)} in the details of ${fmtDay(isoDay(c.detail.date))}, largest first` : "No details for this day") : `Share of SAR ${int(total)} month to date, largest first`}>
          <RankedShareBars rows={spec.map((r) => ({ label: r.v || "Not recorded", value: r.charge, sub: r.sub }))} total={total} onPick={c.perms.screens.includes("drill") ? (v) => { c.resetDrill({ view: "spec", open: { ["/spec:" + v]: 1 } }); c.go("drill"); } : undefined} />
        </Card>
      </div>
      <Card title={pm && pm.left ? (pm.gap ? "Early warning · forecast above the limit" : "Forecast within the limit") : m.proj && m.proj.rem > 0 ? "Forecast" : "December closed"} icon="alert"
        actions={c.perms.screens.includes("drivers") && <Button size="sm" onClick={() => c.go("drivers")}>Drivers</Button>}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 8 }}><StatusChip s={m.status} pre="Now" /><StatusChip s={m.projStatus} pre="Forecast" /></div>
        <p>{pm && pm.left && pm.gap ? <>Forecast gap <b>{sar(pm.gap)}</b>. The current mix calls for <b>{int(delay!.total)} additional patients</b>. Waiting one day changes the required pace from {delay!.paceNow ?? "—"} to {delay!.paceAfter == null ? "no days available" : `${delay!.paceAfter} per day`}; estimated extra exposure from lost capacity <b>{sar(delay!.extraExposure)}</b> (fixed forecast, before contact constraints).</>
          : m.proj && m.proj.rem > 0 ? <>Forecast month-end used {pct(m.proj.util)}, loss {sar(m.proj.loss)}.{c.sel.group !== "OPD_ER" && " Recovery planning applies to OPD & ER; use actions such as a service mix review."}</>
          : <>Final exposure {sar(m.loss)}.</>}
          {top && top.contribution > 0 && <> Largest positive contribution: <b>{top.v}</b> · {sar(top.contribution)}.</>}</p>
      </Card>
    </>
  );
}

/**
 * Limits by account and business unit (change 7): one compact table, worst first, instead of a card per rule.
 * Each cell: Used % and status, a bar with a marker at 100% of the limit, and the month-end forecast.
 */
function LimitTable({ cells, groups, open }: { cells: Cell[]; groups: LimitGroup[]; open: (x: Cell) => void }) {
  const c = useData();
  const rowsAll = useMemo(() => {
    const by = new Map<string, Cell[]>();
    cells.forEach((x) => { const k = x.accountId + "|" + x.buId; by.set(k, (by.get(k) || []).concat([x])); });
    const top = (r: Cell[], f: (m: Evaluation) => number | null | undefined) => Math.max(-1, ...r.map((x) => (x.m ? f(x.m) ?? -1 : -1)));
    return [...by.values()].sort((p, q) => top(q, (m) => m.util) - top(p, (m) => m.util) || top(q, (m) => m.proj?.util) - top(p, (m) => m.proj?.util));
  }, [cells]);
  const many = rowsAll.length > 25;
  const [onlyRisk, setOnlyRisk] = useState<boolean | null>(null);
  const risky = onlyRisk ?? many;
  const rows = risky ? rowsAll.filter((r) => r.some((x) => x.m && (x.m.status === "amber" || x.m.status === "red"))) : rowsAll;
  const rules = cells.map((x) => x.rule).filter((r): r is LimitRule => !!r);
  const same = rules.length > 0 && rules.every((r) => r.amber === rules[0].amber && r.red === rules[0].red);
  const hint = same ? `Within limit below ${rules[0].amber}% · Warning ${rules[0].amber}–${(rules[0].red - 0.1).toFixed(1)}% · Over limit ${rules[0].red}% and above.` : "Thresholds per rule.";
  const per = (g: LimitGroup) => (GROUP_UNIT[g] === "night" ? "per patient-night" : "per unique patient");
  return (
    <Card title="Limits by account and business unit" icon="grid" sub={`Worst first. Select a cell to open its Limit status. Marker = 100% of the limit. ${hint}`}
      actions={(many || onlyRisk) && <label className="check"><input type="checkbox" role="switch" aria-label="Show only Warning and Over limit" checked={risky} onChange={(e) => setOnlyRisk(e.target.checked)} />Show only Warning and Over limit</label>}>
      {!rows.length ? <p className="note">No limit is at Warning or Over limit in this filter.</p> : (
        <div className={"tw" + (many ? " sticky-head" : "")}><table className="dt ov-table" data-overview>
          <thead><tr><th className="ov-name">Account · Business unit</th>{groups.map((g) => <th key={g}>{GROUP_LABEL[g]} · {per(g)}</th>)}</tr></thead>
          <tbody>{rows.map((r) => {
            const a = r[0];
            return (
              <tr key={a.accountId + a.buId} data-row={`${a.accountId}|${a.buId}`}>
                <td className="ov-name"><b>{c.names.account(a.accountId)}</b><span className="sub">{c.names.bu(a.buId)}</span></td>
                {groups.map((g) => {
                  const x = r.find((q) => q.group === g)!;
                  if (c.noSource(g)) return <td key={g} className="ov-cell" data-no-source><span className="ov-top"><b>—</b><Chip sm>No data source yet</Chip></span></td>;
                  if (!x.rule || !x.m) return <td key={g} className="ov-cell">{c.perms.editSetup ? <button type="button" className="link t-muted" onClick={() => c.go("rules")?.set("add", { accountId: x.accountId, buId: x.buId, group: g })}>No rule</button> : <span className="t-muted">No rule</span>}</td>;
                  const m = x.m;
                  if (m.status === "nodata") return <td key={g} className="ov-cell"><button type="button" className="ov-btn" data-cell={`${x.accountId}|${x.buId}|${g}`} aria-label={`Open ${c.names.account(x.accountId)} ${c.names.bu(x.buId)} ${GROUP_LABEL[g]}`} onClick={() => open(x)}><span className="ov-top"><b>—</b><Chip sm>Not enough data</Chip></span></button></td>;
                  const w = Math.min(m.util || 0, 1.1) / 1.1 * 100;
                  return (
                    <td key={g} className="ov-cell">
                      <button type="button" className="ov-btn" data-cell={`${x.accountId}|${x.buId}|${g}`} aria-label={`Open ${c.names.account(x.accountId)} ${c.names.bu(x.buId)} ${GROUP_LABEL[g]}`} onClick={() => open(x)}>
                        <span className="ov-top"><b>{pct(m.util)}</b><StatusChip s={m.status} sm /></span>
                        <span className="ov-bar"><i style={{ width: w + "%", background: COLOR_OF[m.status] }} /><em /></span>
                        <span className="ov-fc">Month-end forecast <b style={{ color: COLOR_OF[m.projStatus] }}>{m.projStatus === "nodata" ? "—" : pct(m.proj?.util)}</b></span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}</tbody>
        </table></div>
      )}
    </Card>
  );
}
