import { useState } from "react";
import { fmtDay, fmtISO, iso, shortDay } from "../../../domain/calendar";
import { ALERT_EXPLAIN, ALERT_LABEL, ALERT_TYPES, FIELD, GROUP_LABEL, GROUP_UNIT, isExpected, ownedBy, CC_TEAM, SUBSCRIPTION_TYPE_LABEL, valName } from "../../../domain/constants";
import { pathText } from "../../../domain/engine/drill";
import { peopleFor, subscriptionsFor } from "../../../domain/engine/alerts";
import { avg, int, pct } from "../../../domain/format";
import type { AlertTab } from "../../../domain/permissions";
import type { Action, Alert, AlertType } from "../../../domain/types";
import { useData, useViewState } from "../../../state/AppStore";
import { AlertTypeChip, Button, Card, Chip, Empty, PageHead, Paged, QuickChips, Safety, SearchBox } from "../../components/primitives";
import { ActionUpdate } from "./ActionForms";
import { RescheduleList } from "./Reschedule";

/** Phase 1 has two tabs: Alerts and Actions. Reschedule list and Contact Center tasks return in Phase 3 (Test tools only). */
const TAB_NAME: Record<AlertTab, string> = { alerts: "Alerts", actions: "Actions", resched: "Reschedule list (Phase 3)", tasks: "Contact Center tasks (Phase 3)" };

/** Who received an alert: people and Teams channels from the matching subscriptions. */
function useDelivery() {
  const c = useData();
  return (a: Alert) => {
    const subs = subscriptionsFor(c.data.setup.subscriptions, a);
    const people = [...new Map(subs.flatMap((s) => peopleFor(s, c.people, !!a.scope?.doc)).map((p) => [p.id, p])).values()];
    const channels = subs.filter((s) => s.teamsLink).length;
    return { subs, people, channels, text: `${people.length} ${people.length === 1 ? "person" : "people"}${channels ? ` + ${channels === 1 ? "channel" : channels + " channels"}` : ""}` };
  };
}

export function Alerts() {
  const c = useData();
  const tab: AlertTab = c.perms.tabs.includes(c.alertTab) ? c.alertTab : c.perms.tabs[0];
  const [all, setAll] = useViewState("all1", true);
  const [alertId] = useViewState<string | null>("alertId", null);
  const detail = alertId ? c.alerts.find((a) => a.id === alertId) : undefined;
  if (detail) return <AlertDetail a={detail} />;
  const inScope = (o: { buId?: string }) => !c.role.buId || o.buId === c.role.buId;
  const mine = (o: { accountId: string; buId: string; group: string }) => o.accountId === c.sel.accountId && o.buId === c.sel.buId && o.group === c.sel.group;
  const actionsIn = c.data.ops.actions.filter((a) => inScope(a) && (!c.perms.team || c.perms.insurance || ownedBy(a.owner, c.perms.team!)));
  const toggle = (
    <div className="seg" role="group" aria-label="Scope">
      <button type="button" aria-pressed={!all} onClick={() => setAll(false)}>This selection</button>
      <button type="button" aria-pressed={all} onClick={() => setAll(true)}>All rules</button>
    </div>
  );
  const label = (t: AlertTab): [AlertTab, string, number?, boolean?] =>
    t === "alerts" ? [t, `Alerts ${c.openAlerts} open`] : t === "actions" ? [t, "Actions", actionsIn.length] : t === "tasks" ? [t, TAB_NAME[t], c.tasks.filter((x) => x.status === "Open").length] : [t, TAB_NAME[t]];
  return (
    <>
      <PageHead title="Alerts and actions" sub={`Operational alerts and actions up to ${fmtDay(c.asof)}. ${c.title}`}>
        {c.perms.createAction && c.rule && <Button kind="primary" icon="plus" onClick={() => c.setActionDraft({})}>Create action</Button>}
      </PageHead>
      <Safety />
      <Card>
        {c.perms.tabs.length > 1 && <div className="tabs" role="tablist">{c.perms.tabs.map(label).map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={k === tab} onClick={() => c.setAlertTab(k)}>{l}{n != null && <span className="cnt">{n}</span>}</button>)}</div>}
        {tab === "alerts" && <AlertsTab all={all} toggle={toggle} mine={mine} list={c.alertsInScope} />}
        {tab === "actions" && <ActionsTab all={all} toggle={toggle} mine={mine} list={actionsIn} />}
        {tab === "resched" && <RescheduleList />}
        {tab === "tasks" && <TasksTab />}
      </Card>
    </>
  );
}

function AlertsTab({ all, toggle, mine, list }: { all: boolean; toggle: React.ReactNode; mine: (o: Alert) => boolean; list: Alert[] }) {
  const c = useData(), delivery = useDelivery();
  const [type, setType] = useViewState<AlertType | "all" | "open">("type2", "open");
  const [q, setQ] = useViewState("q3", "");
  const scoped = list.filter((a) => all || mine(a));
  const where = (a: Alert) => `${c.names.account(a.accountId)} · ${c.names.bu(a.buId)} · ${GROUP_LABEL[a.group]}`;
  const shown = scoped.filter((a) => (type === "all" ? true : type === "open" ? c.isOpen(a) : a.type === type) && (!q || (a.id + " " + where(a) + " " + a.trigger).toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <p className="note" style={{ marginBottom: 10 }}>One alert is raised each time a status gets worse. Warning and Over limit describe the month to date. Expected warning and Expected over limit are forecasts of month-end: nothing has happened yet. Every alert stays open until someone acknowledges it. Who receives which alert is set in Alert subscriptions.</p>
      {c.alertsFromTable && (
        <p className="note" data-alerts-source style={{ marginBottom: 10 }}>
          Alerts are read from the Dataverse Alert table. The app checks the SQL data and adds each new alert to that table.
          {c.alertWriteError && <span className="t-red"> {c.alertWriteError}</span>}
        </p>
      )}
      {c.source === "snapshot" && (c.levelAlerts.loading || c.levelAlerts.errors.length > 0 || c.levelAlerts.diagnosis > 0) && (
        <div className="note" data-level-alerts style={{ marginBottom: 10 }}>
          {c.levelAlerts.loading && <p>Reading the details watched by specialty, doctor and service subscriptions…</p>}
          {c.levelAlerts.errors.length > 0 && <p className="t-red">Specialty, doctor and service alerts could not be worked out: {c.levelAlerts.errors[0]}</p>}
          {c.levelAlerts.diagnosis > 0 && <p>{c.levelAlerts.diagnosis} subscription{c.levelAlerts.diagnosis === 1 ? " has" : "s have"} a diagnosis. The SQL data has no diagnosis, so {c.levelAlerts.diagnosis === 1 ? "it raises" : "they raise"} no alerts here.</p>}
        </div>
      )}
      <div className="toolbar">
        <QuickChips value={type} onChange={setType} items={[["open", "Open", scoped.filter(c.isOpen).length] as [AlertType | "all" | "open", string, number], ["all", "All", scoped.length], ...ALERT_TYPES.map((t) => [t, ALERT_LABEL[t], scoped.filter((a) => a.type === t).length] as [AlertType, string, number])]} />
        <div className="grow" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><SearchBox value={q} onChange={setQ} placeholder="Search alert, rule or trigger" />{toggle}</div>
      </div>
      {!shown.length ? <Empty title={type === "open" ? "No open alerts" : "No alerts match"} icon="bell">{type === "open" ? "Every alert in this view has been acknowledged." : `No alerts for this filter up to ${fmtDay(c.asof)}.`}</Empty> : (
        <Paged rows={shown} size={25}>{(vis) => (
          <div className="tw"><table className="dt" data-alerts><thead><tr><th>Alert</th><th>Date</th><th>Type</th><th>Where</th><th>Trigger</th><th>Sent to</th><th>Acknowledge</th><th></th></tr></thead>
            <tbody>{vis.map((a) => {
              const k = c.data.ops.acks[a.id], d = delivery(a);
              return (
                <tr key={a.id} data-alert={a.id}>
                  <td className="code"><button type="button" className="link code" aria-label={"Open alert " + a.id} onClick={() => c.deepen("Alerts", true).set("alertId", a.id)}>{a.id}</button></td><td className="nw">{shortDay(a.day)}</td>
                  <td><AlertTypeChip t={a.type} sm /><span className="sub" title={ALERT_EXPLAIN[a.type]}>{a.subscriptionId ? "Month to date · level" : isExpected(a.type) ? "Forecast" : "Month to date"}</span></td>
                  <td>{where(a)}{a.scope && <b style={{ display: "block" }}>{pathText(a.scope, valName)}</b>}</td>
                  <td style={{ maxWidth: 360 }}>{a.trigger}</td>
                  <td><span title={d.people.map((p) => p.name).join("\n")}>{d.text}</span></td>
                  <td>{k ? <span className="ack-done">✓ {k.by} · {shortDay(k.day)}</span> : c.perms.ack ? <Button size="xs" kind="primary" onClick={() => c.ack(a)}>Acknowledge</Button> : <Chip tone="info" sm>Open</Chip>}</td>
                  <td className="n">{c.perms.createAction && <Button size="xs" onClick={() => { c.select(a.accountId, a.buId, a.group); c.setActionDraft({ alertId: a.id, accountId: a.accountId, buId: a.buId, group: a.group, scope: a.scope || {}, level: !!a.scope, direction: a.scope ? "Decrease" : "" }); }}>Create action</Button>}</td>
                </tr>
              );
            })}</tbody></table></div>
        )}</Paged>
      )}
    </div>
  );
}

function ActionsTab({ all, toggle, mine, list }: { all: boolean; toggle: React.ReactNode; mine: (o: Action) => boolean; list: Action[] }) {
  const c = useData();
  const [edit, setEdit] = useState<string | null>(null);
  const [st, setSt] = useViewState<"open" | "all" | "done" | "late">("st4", "open");
  const [q, setQ] = useViewState("q5", "");
  const today = iso(c.asof);
  const scoped = list.filter((a) => all || mine(a));
  const isOpen = (a: Action) => a.status !== "Done" && a.status !== "Not feasible";
  const shown = scoped.filter((a) => (st === "all" ? true : st === "open" ? isOpen(a) : st === "done" ? !isOpen(a) : isOpen(a) && a.due < today) && (!q || (a.id + a.type + a.owner + pathText(a.scope, valName)).toLowerCase().includes(q.toLowerCase())));
  const canWork = (a: Action) => c.perms.insurance || (c.perms.team === a.owner && (!c.role.buId || a.buId === c.role.buId));
  return (
    <div>
      <p className="note" style={{ marginBottom: 10 }}>Average before and after are for the level the action was taken on. After appears from the next day.</p>
      <div className="toolbar">
        <QuickChips value={st} onChange={setSt} items={[["open", "Open", scoped.filter(isOpen).length], ["late", "Past due", scoped.filter((a) => isOpen(a) && a.due < today).length], ["done", "Closed", scoped.filter((a) => !isOpen(a)).length], ["all", "All", scoped.length]]} />
        <div className="grow" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}><SearchBox value={q} onChange={setQ} placeholder="Search action, owner or level" />{toggle}</div>
      </div>
      {!shown.length ? <Empty title="No actions match" icon="target">{c.perms.createAction ? "Create an action from an alert, a drill-down row or the button above." : "Actions assigned to your team appear here."}</Empty> : (
        <div className="tw"><table className="dt" data-actions><thead><tr><th>Action</th><th>Action and where</th><th>Rule</th><th>Owner</th><th>Due</th><th>Status</th><th className="n">Average before</th><th className="n">Average after</th><th></th></tr></thead>
          <tbody>{shown.map((a) => {
            const aft = c.asof > a.createdDay ? c.avgAt(a, c.asof) : null, late = isOpen(a) && a.due < today;
            return (
              <tr key={a.id}>
                <td className="nw"><span className="code">{a.id}</span>{a.alertId && <span className="sub">from {a.alertId}</span>}</td>
                <td>{a.type}{pathText(a.scope, valName) && <b style={{ display: "block" }}>{c.perms.cuts.includes("doc") || !a.scope.doc ? pathText(a.scope, valName) : (["spec", "dx"] as const).filter((k) => a.scope[k]).map((k) => FIELD[k] + ": " + a.scope[k]).join(" · ")}</b>}<span className="sub">{[a.direction, a.segment && "segment: " + a.segment].filter(Boolean).join(" · ")}</span>{a.note && <span className="sub">Outcome: {a.note}</span>}</td>
                <td>{c.names.account(a.accountId)} · {c.names.bu(a.buId)} · {GROUP_LABEL[a.group]}</td>
                <td>{a.owner}{a.assigned && <span className="sub">{a.assigned}</span>}</td>
                <td className="nw">{fmtISO(a.due)}{late && <span className="sub t-red">Past due</span>}</td>
                <td><Chip tone={a.status === "Done" ? "ok" : a.status === "Not feasible" ? "muted" : a.status === "Open" ? "info" : "warn"} sm>{a.status}</Chip></td>
                <td className="n">{avg(a.before)}</td><td className="n">{avg(aft)}</td>
                <td className="n">{canWork(a) && <Button size="xs" onClick={() => setEdit(a.id)}>Update</Button>}</td>
              </tr>
            );
          })}</tbody></table></div>
      )}
      {edit && <ActionUpdate a={c.data.ops.actions.find((a) => a.id === edit)!} onClose={() => setEdit(null)} />}
    </div>
  );
}

function TasksTab() {
  const c = useData();
  const cc = c.data.ops.actions.filter((a) => a.owner === CC_TEAM);
  const jr = Object.values(c.data.ops.nextMonthRequests).sort((a, b) => (a.id < b.id ? -1 : 1));
  return (
    <div>
      <p className="note" style={{ marginBottom: 10 }}>Tasks arrive when an OPD Coordinator marks an appointment clinically flexible. Offer a date next month only if the patient agrees. Urgent and time-sensitive cases are never deferred. In Phase 1 the Contact Center is an alert recipient; booking integration comes in Phase 3.</p>
      {!c.tasks.length ? <Empty title="No reschedule tasks" icon="calendar" /> : (
        <div className="tw"><table className="dt" data-tasks><thead><tr><th>Task</th><th>Appointment</th><th>Patient ID</th><th>Specialty</th><th>Current date</th><th>Clinical reason</th><th>Status</th>{c.perms.doneTasks && <th></th>}</tr></thead>
          <tbody>{c.tasks.map((t) => <tr key={t.id}><td className="code">{t.id}</td><td>{t.appointmentId}</td><td>{t.patientId}</td><td>{t.specialty}</td><td className="nw">{fmtDay(t.day)}</td><td>{t.reason}</td><td><Chip tone={t.status === "Done" ? "ok" : "info"} sm>{t.status}</Chip></td>{c.perms.doneTasks && <td className="n">{t.status === "Open" && <Button size="xs" kind="primary" onClick={() => c.taskDone(t.appointmentId)}>Mark done</Button>}</td>}</tr>)}</tbody></table></div>
      )}
      <h3 style={{ margin: "18px 0 8px", fontSize: 15 }}>January requests (patient level)</h3>
      {!jr.length ? <p className="note">None yet. Insurance or the OPD Coordinator records them on the Patients screen after confirming clinical flexibility and patient agreement.</p> : (
        <div className="tw"><table className="dt compact" data-january><thead><tr><th>Request</th><th>Patient ID</th><th>Requested</th><th>By</th><th className="n">Charge / reference</th><th>Status</th>{c.perms.doneTasks && <th></th>}</tr></thead>
          <tbody>{jr.map((r) => <tr key={r.id}><td className="code">{r.id}</td><td>{r.patientId}</td><td className="nw">{fmtDay(r.day)}</td><td>{r.by}</td><td className="n">{int(r.charge)} / {int(r.reference)}</td><td><Chip tone={r.status === "Booked" ? "ok" : r.status === "Declined" ? "muted" : "info"} sm>{r.status}</Chip></td>{c.perms.doneTasks && <td className="n">{r.status === "Requested" && <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}><Button size="xs" kind="primary" onClick={() => c.setNextMonthStatus(r.patientId, "Booked")}>Booked</Button><Button size="xs" onClick={() => c.setNextMonthStatus(r.patientId, "Declined")}>Patient declined</Button></div>}</td>}</tr>)}</tbody></table></div>
      )}
      {cc.length > 0 && <><h3 style={{ margin: "18px 0 8px", fontSize: 15 }}>Actions owned by Contact Center</h3><div className="tw"><table className="dt compact"><thead><tr><th>Action</th><th>Type</th><th>Due</th><th>Status</th></tr></thead><tbody>{cc.map((a) => <tr key={a.id}><td className="code">{a.id}</td><td>{a.type}</td><td>{fmtISO(a.due)}</td><td>{a.status}</td></tr>)}</tbody></table></div></>}
    </div>
  );
}


/**
 * One alert: what was raised and why, whether it is actual (month to date) or expected (forecast),
 * who received it through Alert subscriptions, acknowledgement and the actions taken on it.
 */
function AlertDetail({ a }: { a: Alert }) {
  const c = useData(), d = useDelivery()(a);
  const k = c.data.ops.acks[a.id], exp = isExpected(a.type);
  const where = `${c.names.account(a.accountId)} · ${c.names.bu(a.buId)} · ${GROUP_LABEL[a.group]}`;
  const rule = c.data.setup.rules.find((r) => r.id === a.ruleId);
  const acts = c.data.ops.actions.filter((x) => x.alertId === a.id);
  return (
    <>
      <PageHead eyebrow="Alerts and actions" title={`${ALERT_LABEL[a.type]} · ${a.id}`} sub={`${where}${a.scope ? " · " + pathText(a.scope, valName) : ""}. Raised on ${fmtDay(a.day)}.`}>
        {!k && c.perms.ack && <Button kind="primary" icon="check" onClick={() => c.ack(a)}>Acknowledge</Button>}
        {c.perms.createAction && <Button icon="plus" onClick={() => { c.select(a.accountId, a.buId, a.group); c.setActionDraft({ alertId: a.id, accountId: a.accountId, buId: a.buId, group: a.group, scope: a.scope || {}, level: !!a.scope, direction: a.scope ? "Decrease" : "" }); }}>Create action</Button>}
        {c.perms.screens.includes("status") && <Button icon="gauge" onClick={() => { c.select(a.accountId, a.buId, a.group); c.go("status"); }}>Open limit status</Button>}
      </PageHead>
      <Safety />
      <div className="grid-2">
        <Card title="What happened" icon={exp ? "trend" : "alert"} sub={ALERT_EXPLAIN[a.type]}>
          <dl className="list-kv" data-alert-detail>
            <dt>Type</dt><dd><AlertTypeChip t={a.type} /></dd>
            <dt>Basis</dt><dd>{exp ? "Expected · forecast of month-end. Nothing has happened yet." : a.subscriptionId ? "Actual · level alert on month-to-date figures" : "Actual · month to date"}</dd>
            <dt>Where</dt><dd>{where}{a.scope && <span className="sub">{pathText(a.scope, valName)}</span>}</dd>
            <dt>Trigger</dt><dd>{a.trigger}</dd>
            <dt>Used %</dt><dd>{pct(a.util)}</dd>
            {exp && <><dt>Forecast used %</dt><dd>{pct(a.projUtil)}</dd></>}
            <dt>Limit rule</dt><dd>{rule ? `${rule.id} · SAR ${avg(rule.limit)} ${GROUP_UNIT[rule.group] === "night" ? "per patient-night" : "per unique patient"}` : a.ruleId}</dd>
            <dt>Acknowledge</dt><dd>{k ? <span className="ack-done">✓ {k.by} · {shortDay(k.day)}</span> : <Chip tone="info" sm>Open</Chip>}</dd>
          </dl>
        </Card>
        <Card title="Sent to" icon="send" sub={`${d.text}, through Alert subscriptions. Messages carry no patient details.`}>
          {!d.subs.length ? <Empty title="No subscription covers this alert" icon="users">{c.perms.editSetup ? "Add one in Settings › Alert subscriptions." : "An Admin sets this up in Alert subscriptions."}</Empty> : (
            <div className="tw"><table className="dt compact" data-alert-recipients><thead><tr><th>People</th><th>Subscription</th></tr></thead>
              <tbody>{d.subs.map((s) => <tr key={s.id}><td>{peopleFor(s, c.people, !!a.scope?.doc).map((p) => <div key={p.id}><b>{p.name}</b></div>)}{s.teamsLink && <span className="sub">+ Teams chat or channel</span>}</td><td>{SUBSCRIPTION_TYPE_LABEL[s.type]}<span className="sub">{s.id} · {s.sendWhen.map((w) => (w === "warning" ? "Warning" : "Over limit")).join(", ")}</span></td></tr>)}</tbody></table></div>
          )}
          {a.scope?.doc && <p className="note" style={{ marginTop: 8 }}>Doctor-level alert: sent only to the Insurance team and OPD Coordinators.</p>}
          {c.perms.editSetup && <div style={{ marginTop: 10 }}><Button size="sm" icon="settings" onClick={() => c.go("subscriptions")}>Manage in Alert subscriptions</Button></div>}
        </Card>
      </div>
      <Card title="Actions on this alert" icon="target">
        {!acts.length ? <Empty title="No actions yet" icon="target">{c.perms.createAction ? "Create an action to assign follow-up to a team." : "Actions created from this alert appear here."}</Empty> : (
          <div className="tw"><table className="dt compact" data-alert-actions><thead><tr><th>Action</th><th>Type</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead>
            <tbody>{acts.map((x) => <tr key={x.id}><td className="code">{x.id}</td><td>{x.type}</td><td>{x.owner}</td><td className="nw">{fmtISO(x.due)}</td><td><Chip tone={x.status === "Done" ? "ok" : x.status === "Not feasible" ? "muted" : x.status === "Open" ? "info" : "warn"} sm>{x.status}</Chip></td></tr>)}</tbody></table></div>
        )}
      </Card>
    </>
  );
}
