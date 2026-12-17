import { fmtDay } from "../../../domain/calendar";
import { avgWord, denominatorNote, GROUP_LABEL, unitWord } from "../../../domain/constants";
import { filterLines, totals } from "../../../domain/engine/drill";
import { avg, int, sar } from "../../../domain/format";
import { useData } from "../../../state/AppStore";
import { Button, Card, Empty, Kpi, StatusChip, TONE_OF } from "../../components/primitives";

/** Key figures shown on every monitoring screen for the selected rule. */
export function KeyStrip() {
  const c = useData();
  const m = c.m!, g = c.sel.group, over = (m.headroom || 0) < 0;
  const er = g === "OPD_ER" ? totals(filterLines(c.x, { vt: "R" }, c.asof), 0).C : 0;
  const all = totals(filterLines(c.x, {}, c.asof), 0), both = g === "OPD_ER" ? all.bothOpdEr : 0;
  const people = g === "OPD_ER" ? m.N : new Set(filterLines(c.x, {}, c.asof).map((l) => l.patientId)).size;
  return (
    <div className="kpis">
      <Kpi label={avgWord(g)} value={avg(m.avg)} tone={TONE_OF[m.status] === "muted" ? "muted" : TONE_OF[m.status] as "ok"} icon="gauge" sub={`Limit ${avg(c.rule!.limit)} · ${denominatorNote(g)}`} extra={<StatusChip s={m.status} sm />} />
      <Kpi label={unitWord(g)} value={int(m.N)} icon={g === "OPD_ER" ? "users" : "bed"} sub={g === "OPD_ER" ? `Each patient counted once · ${int(both)} seen in both OPD and ER` : "One patient spending one night in the unit"} />
      {g !== "OPD_ER" && <Kpi label="Patients" value={int(people)} icon="users" sub={`${people ? (m.N / people).toFixed(2) : "—"} nights per patient`} />}
      <Kpi label="Charge" value={sar(m.C)} icon="coins" sub={g === "OPD_ER" ? `OPD ${int(m.C - er)} + ER ${int(er)}` : `Charges attributed to ${GROUP_LABEL[g]} units`} />
      <Kpi label="Limit total" value={sar(m.ceiling)} icon="target" sub={`${int(m.N)} × ${avg(c.rule!.limit)}`} />
      <Kpi label={over ? "Loss to date" : "Room left"} value={sar(over ? m.loss : m.headroom)} tone={over ? "bad" : "ok"} icon={over ? "alert" : "checkCircle"} sub={over ? "Above the limit total, not claimable" : "Left before the limit total"} />
    </div>
  );
}

export function NoRule() {
  const c = useData();
  return (
    <Card>
      <Empty title="No limit configured" icon="settings">
        {c.names.account(c.sel.accountId)} · {c.names.bu(c.sel.buId)} · {GROUP_LABEL[c.sel.group]} has no limit rule in force on {fmtDay(c.asof)}.
        {c.perms.editSetup && <div style={{ marginTop: 10 }}><Button onClick={() => c.go("rules")}>Open Limit rules</Button></div>}
      </Empty>
    </Card>
  );
}

export function NotEnough() {
  return <Card><Empty title="Not enough data">No charge has been billed for this limit yet.</Empty></Card>;
}
