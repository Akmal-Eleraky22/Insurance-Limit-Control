import { useMemo } from "react";
import { fmtDay } from "../../../domain/calendar";
import { GROUP_LABEL, GROUP_UNIT, LIMIT_GROUPS } from "../../../domain/constants";
import { evaluate, ruleOnDay } from "../../../domain/engine/limits";
import { ruleKey } from "../../../domain/engine/readModel";
import { avg, int, sar } from "../../../domain/format";
import { useData } from "../../../state/AppStore";
import { Button, Card, Empty, PageHead, StatusChip } from "../../components/primitives";

/** Phase 2 · feature 50: freeze the final month figures and export them. */
export function MonthClose() {
  const c = useData();
  const snap = c.data.ops.monthClose, last = c.asof >= c.maxDay;
  const live = useMemo(() => {
    const rows: { name: string; unit: string; count: number; charge: number; average: number | null; limit: number; ceiling: number | null; loss: number | null; status: ReturnType<typeof evaluate>["status"] }[] = [];
    c.data.setup.accounts.forEach((a) => c.data.bus.forEach((b) => LIMIT_GROUPS.forEach((g) => {
      const r = ruleOnDay(c.data.setup, a.id, b.id, g, c.asof);
      if (!r) return;
      const e = evaluate(c.indexOf(ruleKey(a.id, b.id, g)), r, c.asof, c.data.setup.general.forecastMethod);
      rows.push({ name: `${a.name} · ${b.name} · ${GROUP_LABEL[g]}`, unit: GROUP_UNIT[r.group], count: e.N, charge: e.C, average: e.avg, limit: r.limit, ceiling: e.ceiling, loss: e.loss, status: e.status });
    })));
    return rows;
  }, [c.data.setup, c.data.bus, c.indexOf, c.asof]);
  const rows = snap ? snap.rows : live;
  const exportCsv = () => {
    const head = ["Rule", "Counted per", "Count", "Charge SAR", "Average", "Limit", "Limit total", "Loss", "Status"];
    const body = rows.map((r) => [r.name, r.unit === "night" ? "patient-night" : "unique patient", r.count, Math.round(r.charge), r.average == null ? "" : r.average.toFixed(2), r.limit, r.ceiling ?? "", r.loss == null ? "" : Math.round(r.loss), r.status]);
    const csv = [head, ...body].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `insurance-limit-control-${snap ? "closed" : "preview"}-${c.asof}-dec-2026.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    c.say("Export downloaded.");
  };
  return (
    <>
      <PageHead title="Month close" sub="Phase 2 · feature 50. Freeze the final month figures and export them to compare with the insurer's statement.">
        <Button icon="download" onClick={exportCsv}>Export CSV</Button>
        {c.perms.closeMonth && (snap ? <Button kind="danger" onClick={c.reopenMonth}>Remove month close</Button> : <Button kind="primary" icon="lock" disabled={!last} title={last ? undefined : "Available on the last day of the month"} onClick={c.closeMonth}>Freeze month figures</Button>)}
      </PageHead>
      {snap ? <div className="banner"><b>Month closed.</b> Frozen on {snap.at} by {snap.by} with data as of {fmtDay(snap.day)}. The figures below no longer change.</div>
        : <div className="banner warn"><b>Preview.</b> {last ? "This is the last day of the month. Freeze the figures when the feed is complete." : `The month can be frozen on ${fmtDay(c.maxDay)}. These are month-to-date figures as of ${fmtDay(c.asof)}.`}</div>}
      <Card flush title={snap ? "Frozen figures" : "Month-to-date figures"} icon="lock">
        {!rows.length ? <Empty title="No rules in force" /> : (
          <div className="tw"><table className="dt"><thead><tr><th>Rule</th><th>Counted per</th><th className="n">Count</th><th className="n">Charge</th><th className="n">Average</th><th className="n">Limit</th><th className="n">Limit total</th><th className="n">Loss</th><th>Status</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.unit === "night" ? "Patient-night" : "Unique patient"}</td><td className="n">{int(r.count)}</td><td className="n">{sar(r.charge)}</td><td className="n">{avg(r.average)}</td><td className="n">{int(r.limit)}</td><td className="n">{sar(r.ceiling)}</td><td className={"n " + ((r.loss || 0) > 0 ? "t-red" : "")}>{sar(r.loss)}</td><td><StatusChip s={r.status} sm /></td></tr>)}</tbody>
            <tfoot><tr><td>Total loss</td><td colSpan={6}></td><td className="n">{sar(rows.reduce((s, r) => s + (r.loss || 0), 0))}</td><td></td></tr></tfoot></table></div>
        )}
      </Card>
    </>
  );
}
