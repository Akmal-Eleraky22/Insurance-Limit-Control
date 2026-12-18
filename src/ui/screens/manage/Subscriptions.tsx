import { useState, type ReactNode } from "react";
import { shortDay } from "../../../domain/calendar";
import { ALERT_LABEL, ALERT_TYPES, DEFAULT_SEND_TIME, DOCTOR_LEVEL_ROLES, FIELD, GROUP_LABEL, LIMIT_GROUPS, ROLE_LABEL, SUBSCRIPTION_TYPE_LABEL, summaryTypeAt, valName } from "../../../domain/constants";
import { hasLevel, isDoctorLevel } from "../../../domain/engine/alerts";
import type { AlertSubscription, AlertType, Scope, ScopeField, SubscriptionType } from "../../../domain/types";
import { useData, type LogChange } from "../../../state/AppStore";
import { Button, Card, Empty, Errors, Field, Modal, PageHead, Select, TextInput } from "../../components/primitives";

const TEAMS_PREFIX = "https://teams.microsoft.com/";
const LEVELS: ScopeField[] = ["spec", "doc", "dx", "svc"];

/** "All accounts · All BUs · All groups" or "Bupa · AHJ · OPD & ER". */
export function useScopeText() {
  const c = useData();
  return (s: Pick<AlertSubscription, "accountId" | "buId" | "group">) =>
    `${s.accountId === "All" ? "All accounts" : c.names.account(s.accountId)} · ${s.buId === "All" ? "All BUs" : c.names.bu(s.buId)} · ${s.group === "All" ? "All groups" : GROUP_LABEL[s.group]}`;
}
/** The next free subscription id ("SB-05"). */
export const nextSubscriptionId = (subs: AlertSubscription[]) => "SB-" + String(Math.max(0, ...subs.map((x) => +x.id.split("-")[1] || 0)) + 1).padStart(2, "0");
export const levelText = (scope: Scope) => LEVELS.filter((k) => scope[k]).map((k) => `${FIELD[k]}: ${valName(scope[k]!)}`).join(" · ");

/** Settings › Alert subscriptions (admin only). Who gets which alert or daily summary, where and when. */
export function Subscriptions() {
  const c = useData(), s = c.data.setup, scopeText = useScopeText();
  const [form, setForm] = useState<ReactNode>(null);
  const [confirm, setConfirm] = useState<{ sub: AlertSubscription; remove: boolean } | null>(null);
  const close = () => setForm(null);
  const person = (id: string) => c.people.find((p) => p.id === id);
  const lastSent = (id: string) => c.activity.find((a) => a.event === "Message sent" && a.subscriptionId === id);
  const last = (["startOfDay", "endOfDay"] as const).map((t) => c.summaries.filter((m) => m.type === t).sort((a, b) => b.day - a.day)[0]);
  const toggle = async (sub: AlertSubscription, remove: boolean) => {
    setConfirm(null);
    const change: LogChange = remove
      ? { event: "Subscription removed", recordType: "Alert subscription", record: sub.id, field: "Subscription", old: `${SUBSCRIPTION_TYPE_LABEL[sub.type]} · ${scopeText(sub)}`, new: "Removed" }
      : { event: "Subscription changed", recordType: "Alert subscription", record: sub.id, field: "Active", old: sub.active ? "On" : "Off", new: sub.active ? "Off" : "On" };
    await c.saveSetup([remove ? { kind: "remove", collection: "subscriptions", id: sub.id } : { kind: "upsert", collection: "subscriptions", record: { ...sub, active: !sub.active } }], [change], remove ? "Subscription removed" : "Saved");
  };
  return (
    <>
      <PageHead title="Settings · Alert subscriptions" sub="Admin only" />
      <Card title="Alert subscriptions" icon="bell" sub="Who gets which alert or daily summary, where and when. Empty account, BU or group means all. Doctor-level subscriptions go only to the Insurance team or OPD Coordinators. Messages carry no patient details."
        actions={<Button kind="primary" icon="plus" onClick={() => setForm(<SubscriptionForm onClose={close} />)}>Add subscription</Button>}>
        {!s.subscriptions.length ? <Empty title="No subscriptions yet" icon="bell">Add one so alerts and summaries reach the right people.</Empty> : (
          <div className="tw"><table className="dt" data-subscriptions>
            <thead><tr><th>Type</th><th>Scope</th><th>Send when</th><th>People</th><th>Teams chat or channel</th><th>Send time</th><th>Active</th><th>Last sent</th><th></th></tr></thead>
            <tbody>{s.subscriptions.map((sub) => {
              const names = sub.people.map((id) => { const p = person(id); return p ? p.name + (p.inactive ? " (disabled)" : "") : id; }), ls = lastSent(sub.id);
              return (
                <tr key={sub.id} data-subscription={sub.id}>
                  <td><b>{SUBSCRIPTION_TYPE_LABEL[sub.type]}</b><span className="sub">{sub.id}</span></td>
                  <td>{scopeText(sub)}{hasLevel(sub) && <span className="sub">{levelText(sub.scope)}{isDoctorLevel(sub) ? " · doctor level" : ""}</span>}</td>
                  <td>{sub.type === "instant" ? (sub.sendWhen ? ALERT_LABEL[sub.sendWhen] : <span className="t-muted">—</span>) : <span className="t-muted">Summary</span>}</td>
                  <td>{names.slice(0, 3).map((n) => <div key={n}>{n}</div>)}{names.length > 3 && <span className="sub">+{names.length - 3} more</span>}{!names.length && <span className="t-muted">—</span>}</td>
                  <td>{sub.teamsLink ? <a className="link" href={sub.teamsLink} target="_blank" rel="noreferrer">Teams link</a> : <span className="t-muted">—</span>}</td>
                  <td>{sub.type === "instant" ? <span className="t-muted">—</span> : sub.time}</td>
                  <td><button type="button" className={"chip sm " + (sub.active ? "ok" : "")} aria-label={`Turn ${sub.active ? "off" : "on"} ${sub.id}`} onClick={() => setConfirm({ sub, remove: false })}>{sub.active ? "On" : "Off"}</button></td>
                  <td className="nw">{ls ? <button type="button" className="link" onClick={() => c.go("activity")?.set("subscription", sub.id)}>{ls.at}</button> : <span className="t-muted">Not yet</span>}</td>
                  <td className="n"><div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}><Button size="xs" icon="edit" onClick={() => setForm(<SubscriptionForm rec={sub} onClose={close} />)}>Edit</Button><Button size="xs" kind="danger" aria-label={"Remove " + sub.id} onClick={() => setConfirm({ sub, remove: true })}>Remove</Button></div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </Card>
      <Card title="Last summaries sent" icon="clock" sub="Read only. Start-of-day and end-of-day summaries are scheduled messages, not alerts: they are never counted or acknowledged.">
        <div className="grid-2" data-last-summaries>
          {last.map((m, i) => (
            <div key={i} className="msg">
              {m ? <>
                <div className="meta"><b>{m.title}</b><span>{m.time}</span><span>{m.subscriptionId}</span></div>
                {m.lines.map((l) => <p key={l}>{l}</p>)}
              </> : <Empty title={`No ${i ? "end-of-day" : "start-of-day"} summary sent yet`} icon="clock" />}
            </div>
          ))}
        </div>
      </Card>
      {confirm && (
        <Modal danger={confirm.remove} title={confirm.remove ? "Remove subscription?" : confirm.sub.active ? "Turn this subscription off?" : "Turn this subscription on?"} onClose={() => setConfirm(null)}
          foot={<Button kind="primary" onClick={() => toggle(confirm.sub, confirm.remove)}>{confirm.remove ? "Remove" : confirm.sub.active ? "Turn off" : "Turn on"}</Button>}>
          <p><b>{SUBSCRIPTION_TYPE_LABEL[confirm.sub.type]}</b> · {scopeText(confirm.sub)}{hasLevel(confirm.sub) ? ` · ${levelText(confirm.sub.scope)}` : ""}. The change goes to the Activity log.</p>
        </Modal>
      )}
      {form}
    </>
  );
}

/** Add or edit a subscription (Settings). The drill-down Alert button opens the shorter RowAlertForm instead. */
export function SubscriptionForm({ rec, onClose }: { rec?: AlertSubscription; onClose: () => void }) {
  const c = useData(), s = c.data.setup, scopeText = useScopeText();
  const [find, setFind] = useState("");
  const blank: AlertSubscription = { id: nextSubscriptionId(s.subscriptions), type: "instant", accountId: "All", buId: "All", group: "All", scope: {}, sendWhen: "warning", people: [], teamsLink: "", time: "", active: true, fromDay: c.asof };
  const [f, setF] = useState<AlertSubscription>(rec || blank);
  const [errs, setErrs] = useState<string[]>([]);
  // The people the form was opened with (none for a new subscription): a Dataverse save changes only what is different from this.
  const [opened] = useState<string[]>(() => (rec ? [...rec.people] : []));
  const instant = f.type === "instant", docLevel = instant && !!f.scope.doc;
  // Specialty, doctor and diagnosis values seen in the Dotcare data (doctor filtered by specialty).
  const values = (k: ScopeField, filter: Scope = {}) => c.scopeOptions(k, filter);
  const setType = (t: SubscriptionType) => setF({ ...f, type: t, time: t === "instant" ? "" : f.time && summaryTypeAt(f.time) === t ? f.time : DEFAULT_SEND_TIME[t], sendWhen: t === "instant" ? f.sendWhen || "warning" : "", scope: t === "instant" ? f.scope : {} });
  const show = (x: AlertSubscription) => ({
    type: SUBSCRIPTION_TYPE_LABEL[x.type], scope: scopeText(x) + (hasLevel(x) ? " · " + levelText(x.scope) : ""), sendWhen: x.type === "instant" && x.sendWhen ? ALERT_LABEL[x.sendWhen] : "—",
    people: x.people.map((id) => c.people.find((p) => p.id === id)?.name || id).join(", ") || "—", teamsLink: x.teamsLink || "—", time: x.time || "—", active: x.active ? "On" : "Off",
  });
  const LABELS = { type: "Type", scope: "Scope", sendWhen: "Send when", people: "People", teamsLink: "Teams chat or channel", time: "Send time", active: "Active" } as const;
  const save = async () => {
    const e: string[] = [];
    if (instant && !f.sendWhen) e.push("Choose what to send under Send when.");
    if (!f.people.length && !f.teamsLink.trim()) e.push("Choose at least one person, or add a Teams chat or channel link.");
    if (f.teamsLink.trim() && !f.teamsLink.trim().startsWith(TEAMS_PREFIX)) e.push(`The Teams link must start with ${TEAMS_PREFIX}`);
    if (!instant && !/^\d{2}:\d{2}$/.test(f.time)) e.push("Enter the send time.");
    // Dataverse has one "Daily summary" type: the send time says which one it is.
    if (!instant && c.live && /^\d{2}:\d{2}$/.test(f.time) && summaryTypeAt(f.time) !== f.type) e.push(f.type === "startOfDay" ? "A start-of-day summary is sent before 12:00." : "An end-of-day summary is sent at 12:00 or later.");
    if (docLevel && f.people.some((id) => !DOCTOR_LEVEL_ROLES.includes(c.people.find((p) => p.id === id)?.role || "cc"))) e.push("Doctor-level alerts can only go to the Insurance team or OPD Coordinators.");
    const o = rec ? show(rec) : null, n = show(f);
    const changed = (Object.keys(LABELS) as (keyof typeof LABELS)[]).filter((k) => !o || o[k] !== n[k]);
    if (rec && !changed.length) e.push("Nothing has changed.");
    if (e.length) return setErrs(e);
    const rows: LogChange[] = rec
      ? changed.map((k) => ({ event: "Subscription changed" as const, recordType: "Alert subscription", record: f.id, field: LABELS[k], old: o![k], new: n[k] }))
      : [{ event: "Subscription added", recordType: "Alert subscription", record: f.id, field: "Subscription", old: "", new: `${n.type} · ${n.scope} · ${n.people}`, note: n.teamsLink !== "—" ? "With Teams link" : "" }];
    const record: AlertSubscription = { ...f, peopleAtOpen: opened, teamsLink: f.teamsLink.trim(), scope: instant ? Object.fromEntries(Object.entries(f.scope).filter(([, v]) => !!v)) : {} };
    if (await c.saveSetup([{ kind: "upsert", collection: "subscriptions", record }], rows, rec ? "Saved" : "Subscription added")) onClose();
  };
  const allowed = (role: string) => !docLevel || DOCTOR_LEVEL_ROLES.includes(role as never);
  // The picker offers enabled people only; a disabled recipient stays listed while it is chosen, so it can be removed.
  const listed = c.people.filter((p) => !p.inactive || f.people.includes(p.id));
  const shown = listed.filter((p) => f.people.includes(p.id) || !find.trim() || p.name.toLowerCase().includes(find.trim().toLowerCase()));
  return (
    <Modal wide title={rec ? `Edit subscription ${rec.id}` : "Add subscription"} icon="bell" onClose={onClose} status="Changes go to the Activity log" foot={<Button kind="primary" onClick={save}>Save subscription</Button>}>
      <Errors list={errs} />
      <div className="fg">
        <Field wide label="Type"><div className="checks" role="radiogroup" aria-label="Type">{(["instant", "startOfDay", "endOfDay"] as SubscriptionType[]).map((t) => <label key={t} className="check"><input type="radio" name="sub-type" checked={f.type === t} onChange={() => setType(t)} />{SUBSCRIPTION_TYPE_LABEL[t]}</label>)}</div></Field>
        <Select label="Account" value={f.accountId} onChange={(v) => setF({ ...f, accountId: v })} options={[["All", "All accounts"] as [string, string]].concat(s.accounts.map((a) => [a.id, a.name] as [string, string]))} />
        <Select label="Business unit" value={f.buId} onChange={(v) => setF({ ...f, buId: v })} options={[["All", "All business units"] as [string, string]].concat(c.live ? [] : c.data.bus.map((b) => [b.id, b.name] as [string, string]))} hint={c.live ? "The SQL source has no business unit." : undefined} />
        <Select label="Limit group" value={f.group} onChange={(v) => setF({ ...f, group: v as AlertSubscription["group"] })} options={[["All", "All groups"] as [string, string]].concat(LIMIT_GROUPS.map((g) => [g, GROUP_LABEL[g]] as [string, string]))} />
        {instant && <>
          <Select label="Specialty (optional)" value={f.scope.spec || ""} onChange={(v) => setF({ ...f, scope: { ...f.scope, spec: v || undefined, doc: undefined } })} options={[["", "Any specialty"] as [string, string]].concat(values("spec").map((v) => [v, v] as [string, string]))} />
          <Select label="Doctor (optional)" value={f.scope.doc || ""} onChange={(v) => setF({ ...f, scope: { ...f.scope, doc: v || undefined } })} options={[["", "Any doctor"] as [string, string]].concat(values("doc", { spec: f.scope.spec }).map((v) => [v, valName(v)] as [string, string]))} hint="Setting a doctor makes this a doctor-level subscription." />
          {c.live ? null : c.source === "snapshot"
            ? <Select label="Service (optional)" value={f.scope.svc || ""} onChange={(v) => setF({ ...f, scope: { ...f.scope, svc: v || undefined } })} options={[["", "Any service"] as [string, string]].concat(values("svc", { spec: f.scope.spec, doc: f.scope.doc }).map((v) => [v, valName(v)] as [string, string]))} />
            : <Select label="Diagnosis (optional)" value={f.scope.dx || ""} onChange={(v) => setF({ ...f, scope: { ...f.scope, dx: v || undefined } })} options={[["", "Any diagnosis"] as [string, string]].concat(values("dx", { spec: f.scope.spec, doc: f.scope.doc }).map((v) => [v, valName(v)] as [string, string]))} />}
          <Select wide label="Send when" value={f.sendWhen} onChange={(v) => setF({ ...f, sendWhen: v as AlertType })} options={ALERT_TYPES.map((t) => [t, ALERT_LABEL[t]] as [string, string])}
            hint={hasLevel(f) && (f.sendWhen === "expectedWarning" || f.sendWhen === "expectedOverLimit") ? "Specialty, doctor and service alerts are raised for Warning and Over limit only: the forecast is not calculated per level." : "One alert type for each subscription. Add another subscription to get more types."} />
        </>}
        <Field wide label={`People${docLevel ? " (Insurance team and OPD Coordinators only)" : ""}`}>
          {listed.length > 10 && <TextInput label="Find a person" value={find} onChange={setFind} />}
          <div className="people-pick" role="group" aria-label="People">{shown.map((p) => (
            <label key={p.id} className={"check" + (allowed(p.role) ? "" : " t-muted")}><input type="checkbox" checked={f.people.includes(p.id)} onChange={(e) => setF({ ...f, people: e.target.checked ? [...f.people, p.id] : f.people.filter((id) => id !== p.id) })} />{p.name}<span className="note">{p.inactive ? "Disabled user" : p.role === "none" ? "No app role" : ROLE_LABEL[p.role]}{p.buId ? " · " + c.names.bu(p.buId) : ""}</span></label>
          ))}{!shown.length && <span className="note">No one matches.</span>}</div>
        </Field>
        <TextInput wide label="Teams chat or channel link (optional)" value={f.teamsLink} placeholder={TEAMS_PREFIX + "…"} onChange={(v) => setF({ ...f, teamsLink: v })} />
        {!instant && <TextInput type="time" label="Send time" value={f.time} onChange={(v) => setF({ ...f, time: v })} hint={c.live ? "Before 12:00 is a start-of-day summary; 12:00 or later is an end-of-day summary." : `Usual time ${DEFAULT_SEND_TIME[f.type as "startOfDay" | "endOfDay"]}`} />}
        <Select label="Active" value={f.active ? "On" : "Off"} onChange={(v) => setF({ ...f, active: v === "On" })} options={["On", "Off"]} />
      </div>
      {!instant && <p className="note">A summary is a scheduled message, not an alert: it is never counted, ranked or acknowledged.</p>}
      {rec && rec.type === "instant" && hasLevel(f) && <p className="note">Level alerts are checked from {shortDay(Math.max(1, f.fromDay))} on.</p>}
    </Modal>
  );
}
