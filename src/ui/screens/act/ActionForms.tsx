import { useState } from "react";
import { fmtDay, iso } from "../../../domain/calendar";
import { ACTION_STATUSES, CAMPAIGN_SEGMENTS, FIELD, GROUP_LABEL, valName } from "../../../domain/constants";
import { pathText } from "../../../domain/engine/drill";
import type { Action, ActionStatus, LimitGroup, Scope, ScopeField } from "../../../domain/types";
import { useData } from "../../../state/AppStore";
import { Button, Errors, Field, Modal, Safety, Select, TextInput } from "../../components/primitives";

export function ActionForm({ pre, onClose }: { pre: Partial<Action> & { level?: boolean }; onClose: () => void }) {
  const c = useData();
  const accountId = pre.accountId || c.sel.accountId, buId = pre.buId || c.sel.buId, group: LimitGroup = pre.group || c.sel.group;
  const keys = Object.keys(pre.scope || {}).filter((k) => (pre.scope as Scope)[k as ScopeField] !== undefined) as ScopeField[];
  const types = c.data.setup.actionTypes.filter((t) => t.active && keys.every((k) => t.scope.includes(k)));
  const guess = types.find((t) => (!keys.includes("doc") || t.owner === "OPD Coordinators") && (!pre.direction || t.direction === pre.direction || t.direction === "Both")) || types[0];
  const [f, setF] = useState(() => ({ type: guess ? guess.id : "", scope: (pre.scope || {}) as Scope, direction: (guess && guess.direction !== "Both" ? guess.direction : pre.direction || "") as Action["direction"], segment: CAMPAIGN_SEGMENTS[0], assigned: "", due: guess ? iso(c.asof + guess.dueDays) : iso(c.asof) }));
  const [errs, setErrs] = useState<string[]>([]);
  const t = types.find((q) => q.id === f.type);
  const setType = (id: string) => {
    const n = types.find((q) => q.id === id)!;
    setF({ ...f, type: id, direction: n.direction === "Both" ? f.direction : n.direction, due: iso(c.asof + n.dueDays), scope: Object.fromEntries(Object.entries(f.scope).filter(([k]) => n.scope.includes(k as ScopeField))) });
  };
  const opts = (k: ScopeField) => c.scopeOptions(k, {}, { accountId, group });
  const save = () => {
    const e: string[] = [];
    if (!t) e.push("No action type in Setup allows this level.");
    if (!f.direction) e.push("Choose a direction.");
    if (!f.due || f.due < iso(c.asof)) e.push(`Due date must be on or after ${fmtDay(c.asof)}.`);
    if (e.length) return setErrs(e);
    c.addAction({ alertId: pre.alertId || null, accountId, buId, group, type: t!.name, owner: t!.owner, scope: f.scope, direction: f.direction, segment: t!.segment ? f.segment : "", assigned: f.assigned.trim(), due: f.due });
    if (c.screen === "alerts") c.setAlertTab("actions");
    onClose();
  };
  return (
    <Modal title="Create action" icon="target" sub={<>{c.names.account(accountId)} · {c.names.bu(buId)} · {GROUP_LABEL[group]}{pre.level && <b> · {pathText(pre.scope, valName)}</b>}{pre.alertId && ` · from alert ${pre.alertId}`}</>} onClose={onClose} status="New action" foot={<Button kind="primary" onClick={save}>Create action</Button>}>
      <Safety />
      <Errors list={errs} />
      <div className="fg">
        <Select wide label="Action type" value={f.type} onChange={setType} options={types.map((q) => [q.id, q.name] as [string, string])} />
        <Select label="Direction" value={f.direction} disabled={!!t && t.direction !== "Both"} onChange={(v) => setF({ ...f, direction: v as Action["direction"] })} options={[["", "Choose"], ["Increase", "Increase"], ["Decrease", "Decrease"]]} />
        {t && t.segment && <Select label="Patient segment" value={f.segment} onChange={(v) => setF({ ...f, segment: v })} options={CAMPAIGN_SEGMENTS} />}
        {t && !pre.level && t.scope.filter((k) => c.perms.cuts.includes(k) || k === "svc").map((k) => <Select key={k} label={`${FIELD[k]} (optional)`} value={f.scope[k] || ""} onChange={(v) => setF({ ...f, scope: { ...f.scope, [k]: v || undefined } })} options={[["", "Any"] as [string, string]].concat(opts(k).map((o) => [o, valName(o)] as [string, string]))} />)}
        <TextInput label="Owner team" value={t ? t.owner : ""} onChange={() => undefined} disabled />
        <TextInput label="Assigned to (optional)" value={f.assigned} onChange={(v) => setF({ ...f, assigned: v })} hint={c.live ? "Full name of a Dataverse user, exactly as it appears there." : undefined} />
        <TextInput label="Due date" type="date" value={f.due} onChange={(v) => setF({ ...f, due: v })} />
      </div>
      {f.direction === "Increase" && <p className="note">Campaigns go only to patients with a genuine care need.</p>}
    </Modal>
  );
}

export function ActionUpdate({ a, onClose }: { a: Action; onClose: () => void }) {
  const c = useData();
  const [status, setS] = useState<ActionStatus>(a.status), [note, setN] = useState(a.note), [who, setW] = useState(a.assigned);
  return (
    <Modal title={`Update ${a.id}`} sub={a.type} onClose={onClose} foot={<Button kind="primary" onClick={() => { c.updateAction(a.id, { status, note: note.trim(), assigned: who.trim() }); onClose(); }}>Save</Button>}>
      <Safety />
      <Field label="Status"><div className="qchips">{ACTION_STATUSES.map((s) => <button key={s} type="button" className="qchip" aria-pressed={s === status} onClick={() => setS(s)}>{s}</button>)}</div></Field>
      {c.perms.createAction && <TextInput label="Assigned to" value={who} onChange={setW} hint={c.live ? "Full name of a Dataverse user, exactly as it appears there." : undefined} />}
      <Field label="Outcome note"><textarea className="textarea" aria-label="Outcome note" rows={3} value={note} onChange={(e) => setN(e.target.value)} /></Field>
      <div><b style={{ fontSize: 13.5 }}>Status history</b>{a.history.map((h, i) => <p className="note" key={i}>{h.at}: {h.status} ({h.by})</p>)}</div>
    </Modal>
  );
}
