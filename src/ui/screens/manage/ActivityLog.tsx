import { useState } from "react";
import { shortDay } from "../../../domain/calendar";
import type { ActivityEvent } from "../../../domain/types";
import { useData, useViewState } from "../../../state/AppStore";
import { Button, Card, Empty, Field, PageHead, QuickChips, SearchBox, Select } from "../../components/primitives";

const EVENTS: ActivityEvent[] = ["Rule changed", "Setting changed", "Subscription added", "Subscription changed", "Subscription removed", "Alert raised", "Alert acknowledged", "Action created", "Action status changed", "Action reassigned", "Message sent"];

/**
 * Settings › Activity log (admin only). Read only for everyone: no edit, no delete.
 * People's changes (rules, settings, subscriptions, acknowledgements, actions) and the system's rows (alerts raised, messages sent).
 */
export function ActivityLog() {
  const c = useData();
  const [ev, setEv] = useViewState<ActivityEvent | "All">("event", "All");
  const [q, setQ] = useViewState("q", "");
  const [from, setFrom] = useViewState("from", 1);
  const [to, setTo] = useViewState<number | null>("to", null);
  const [sub, setSub] = useViewState<string | null>("subscription", null);
  const [n, setN] = useState(50);
  const end = Math.min(to ?? c.asof, c.asof);
  const rows = c.activity.filter((a) => (ev === "All" || a.event === ev) && a.day >= from && a.day <= end && (!sub || a.subscriptionId === sub)
    && (!q || `${a.record} ${a.user} ${a.recordType} ${a.note}`.toLowerCase().includes(q.trim().toLowerCase())));
  const days = Array.from({ length: c.asof }, (_, i) => [String(i + 1), shortDay(i + 1)] as [string, string]);
  return (
    <>
      <PageHead title="Settings · Activity log" sub="Admin only" />
      <Card title="Activity log" icon="doc" sub="Every change, alert, acknowledgement, action and message, newest first. Read only: nobody can edit or delete a row.">
        <div className="toolbar">
          <QuickChips value={ev} onChange={(v) => { setEv(v); setN(50); }} items={[["All", "All"] as [ActivityEvent | "All", string]].concat(EVENTS.map((e) => [e, e] as [ActivityEvent, string]))} />
        </div>
        <div className="toolbar">
          <Select label="From" value={String(Math.min(from, end))} onChange={(v) => setFrom(+v)} options={days} />
          <Select label="To" value={String(end)} onChange={(v) => setTo(+v === c.asof ? null : +v)} options={days} />
          <Field label="Search"><SearchBox value={q} onChange={setQ} placeholder="Record or person" /></Field>
          {sub && <Field label="Subscription"><Button icon="x" onClick={() => setSub(null)}>{sub} · show all</Button></Field>}
          <span className="note grow" role="status">{rows.length.toLocaleString("en-GB")} rows</span>
        </div>
        {!rows.length ? <Empty title="Nothing in the Activity log for this filter" icon="doc">Change the event type, dates or search.</Empty> : (
          <div className="tw sticky-head"><table className="dt compact" data-activity>
            <thead><tr><th>When</th><th>Who</th><th>Event type</th><th>Record type</th><th>Record</th><th>Field</th><th>Old</th><th>New</th><th>Note</th></tr></thead>
            <tbody>{rows.slice(0, n).map((a, i) => (
              <tr key={i}><td className="nw">{a.at}</td><td>{a.user}</td><td className="nw"><b>{a.event}</b></td><td>{a.recordType}</td><td className="nw">{a.record}</td><td>{a.field || "—"}</td><td>{a.old || "—"}</td><td className="wrap">{a.new || "—"}</td><td className="wrap">{a.note || "—"}</td></tr>
            ))}</tbody>
          </table></div>
        )}
        {rows.length > n && <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}><Button onClick={() => setN(n + 50)}>Load more</Button><span className="note">{n} of {rows.length.toLocaleString("en-GB")}</span></div>}
      </Card>
    </>
  );
}
