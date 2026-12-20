import { useEffect, useMemo, type ReactNode } from "react";
import { MONTH } from "../../../domain/calendar";
import { DIM } from "../../../domain/calendar";
import { orderSpecialties } from "../../../domain/constants";
import { simulateExecution } from "../../../domain/engine/execution";
import { assess, mix, planningModel, positiveOptions, suggested, type PlanningModel } from "../../../domain/engine/recovery";
import type { PlanState, PlanVersion } from "../../../domain/types";
import { useData } from "../../../state/AppStore";
import { Button, Card, Empty, PageHead } from "../../components/primitives";
import { NoRule } from "../monitor/common";

/** Everything the recovery screens need for the selected OPD & ER rule, derived from the engine. */
export function usePlanning() {
  const c = useData();
  const ok = c.sel.group === "OPD_ER" && !!c.rule && !!c.m && !!c.m.proj;
  const specialties = useMemo(() => orderSpecialties((c.x?.lines || []).filter((l) => !l.plan).map((l) => l.specialty).filter(Boolean)), [c.x]);
  useEffect(() => { if (ok && specialties.length) c.ensureProspects(c.key, specialties); }, [ok, c.key, specialties.join("|")]);
  const prospects = c.prospects[c.key];
  const ps: PlanState = c.planOf(c.key);
  const g = c.data.setup.general.planning;
  const pm: PlanningModel | null = useMemo(() => (ok ? planningModel(c.x, c.rule!, c.asof, c.m!, g.capacitySharePct, specialties, g.capacityWeights) : null), [ok, c.x, c.rule, c.asof, c.m, g.capacitySharePct, g.capacityWeights, specialties]);
  const exec = useMemo(() => c.execs[c.key] || (prospects ? simulateExecution([], prospects, c.asof) : null), [c.execs, c.key, prospects, c.asof]);
  const approved = !!exec && exec.activeVersions.length > 0;
  const committed = exec?.committed || {};
  const stock = useMemo(() => {
    const a: Record<string, number> = {};
    if (!prospects || !exec) return a;
    prospects.forEach((p, i) => {
      if (ps.segment >= 0 && p.segment !== ps.segment) return;
      if ((exec.stage[i] === 0 && p.coverage && p.consent && p.careDue) || exec.stage[i] === 1) a[p.specialty] = (a[p.specialty] || 0) + 1;
    });
    return a;
  }, [prospects, exec, ps.segment]);
  const proposed = (name: string) => (Object.prototype.hasOwnProperty.call(ps.overrides, name) ? ps.overrides[name] : approved ? committed[name] || 0 : pm ? suggested(pm, name) : 0);
  const draft: Record<string, number> = pm ? Object.fromEntries(positiveOptions(pm).map((o) => [o.name, proposed(o.name)])) : {};
  const z = pm ? assess(pm, draft, stock, ps.conversionPct, ps.unitCost, g.trials) : null;
  const futureVersions = ps.versions.filter((v) => v.day > c.asof);
  const closed = c.asof >= DIM;
  const update = (patch: Partial<PlanState>) => c.savePlan({ ...ps, ...patch });
  const autoBalance = () => pm && update({ overrides: mix(pm, stock, ps.conversionPct, 1, { locks: ps.locks, current: draft }) });
  const approveBlock = !c.perms.approvePlan ? "Only the Insurance Admin approves plans." : closed ? "No days remain this month." : futureVersions.length ? `Plan v${futureVersions[0].no} was approved on day ${futureVersions[0].day}. Move As of to that day or later.` : !z || (!z.n && !approved) ? "Enter a target before approving." : null;
  const approve = () => {
    if (!pm || !z || approveBlock) return;
    const v: Omit<PlanVersion, "no" | "by" | "day"> = {
      targets: draft, gap: pm.gap, forecastCharge: pm.forecastC, suggested: pm.plan.reduce((a, p) => a + p.n, 0), count: z.n, price: ps.unitCost, rate: ps.conversionPct, gross: z.gross, segment: ps.segment,
      specs: Object.fromEntries(positiveOptions(pm).map((o) => [o.name, { net: o.net, slotRate: pm.left > 0 ? o.capacity / pm.left : 0, avg: o.avg }])),
    };
    c.approvePlan(ps, v, c.title.split(` · ${MONTH.name}`)[0]);
  };
  return { c, ok, ps, pm, prospects, exec, approved, committed, stock, proposed, draft, z, closed, futureVersions, update, autoBalance, approve, approveBlock, specialties, g };
}

/** Shown instead of a planning screen when planning does not apply to the selection. */
export function PlanGuard({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  const p = usePlanning(), c = p.c;
  if (c.sel.group !== "OPD_ER")
    return <><PageHead title={title} sub={sub} /><Card><Empty title="Recovery planning applies to OPD & ER" icon="target">INP and ICU limits count patient-nights, so adding patients does not change them. Use actions such as a service mix review for INP and ICU.<div style={{ marginTop: 12 }}><Button kind="primary" onClick={() => c.select(c.sel.accountId, c.sel.buId, "OPD_ER")}>Switch to OPD & ER</Button></div></Empty></Card></>;
  if (!c.rule || !c.m) return <><PageHead title={title} sub={sub} /><NoRule /></>;
  if (!p.pm || !p.prospects || !p.exec) return <><PageHead title={title} sub={sub} /><Card><div className="empty"><div className="spinner" />Loading prospects and plan state…</div></Card></>;
  return <>{children}</>;
}
