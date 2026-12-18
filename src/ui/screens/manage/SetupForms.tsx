/**
 * Setup forms. One shell for every edit: validation, Dotcare code checks, and a change-log entry
 * per changed field (who, when, old value, new value; no reason asked).
 */
import { useMemo, useState, type ReactNode } from "react";
import { FIELD, GROUP_LABEL, GROUP_UNIT, LIMIT_GROUPS, TEAMS } from "../../../domain/constants";
import { SERVICE_LEVEL_MISSING } from "../../../data/dataverse/actionTypeMapping";
import { overlap } from "../../../domain/engine/limits";
import { codeRegistry, validateDotcareCode } from "../../../domain/engine/mapping";
import type { Account, ActionType, ActivityEvent, BuMapping, CareUnit, DepartmentMapping, DotcareCodeType, GeneralSettings, LimitGroup, LimitRule, ScopeField, ThresholdDefaults } from "../../../domain/types";
import { useData, type LogChange, type SetupOp } from "../../../state/AppStore";
import { Button, Errors, Field, Modal, NumberInput, Select, TextInput } from "../../components/primitives";

const yn = (v: boolean) => (v ? "Yes" : "No");
const SHOW = (v: unknown): string => (v === "" || v == null ? "—" : Array.isArray(v) ? v.join(", ") || "—" : typeof v === "boolean" ? yn(v) : typeof v === "object" ? JSON.stringify(v) : String(v));
function diff(labels: Record<string, string>, o: Record<string, unknown> | null | undefined, n: Record<string, unknown>) {
  return Object.keys(labels).filter((k) => JSON.stringify(o ? o[k] : undefined) !== JSON.stringify(n[k])).map((k) => ({ field: labels[k], old: o ? SHOW(o[k]) : "—", new: SHOW(n[k]) }));
}
const nextId = (list: { id: string }[], pre: string) => pre + String(Math.max(0, ...list.map((x) => +x.id.split("-")[1] || 0)) + 1).padStart(2, "0");

interface ShellProps {
  /** Activity log event. Default: "Rule changed" for limit rules, otherwise "Setting changed". */
  event?: ActivityEvent;
  title: string; table: string; record: string; labels: Record<string, string>; old: object | null | undefined; next: object;
  validate?: () => (string | false | null | undefined)[]; ops: () => SetupOp[]; onClose: () => void; children: ReactNode; warn?: ReactNode; okMsg?: string;
  codeCheck?: { code: string; type: DotcareCodeType; recordId: string | null; label: string };
  saveLabel?: string;
}
export function SetupForm(p: ShellProps) {
  const c = useData();
  const [errs, setErrs] = useState<string[]>([]);
  const registry = useMemo(() => codeRegistry(c.data.setup, { bu: c.names.bu }), [c.data.setup, c.names]);
  const check = p.codeCheck ? validateDotcareCode(p.codeCheck.code, p.codeCheck.type, registry, p.codeCheck.recordId) : null;
  const save = async () => {
    const e = (p.validate ? p.validate() : []).filter(Boolean) as string[];
    if (check) e.push(...check.errors);
    const ch = diff(p.labels, p.old as Record<string, unknown>, p.next as Record<string, unknown>);
    if (!ch.length) e.push("Nothing has changed.");
    if (check?.duplicateOf) await c.recordDuplicate({ code: p.codeCheck!.code, attemptedFor: p.codeCheck!.label, existingOwner: `${check.duplicateOf.target} (${check.duplicateOf.type})` });
    if (e.length) return setErrs(e);
    const event: ActivityEvent = p.event ?? (p.table === "Limit rule" ? "Rule changed" : "Setting changed");
    const changes: LogChange[] = ch.map((x) => ({ event, recordType: p.table, record: p.record, field: x.field, old: x.old, new: x.new }));
    try {
      if (await c.saveSetup(p.ops(), changes, p.okMsg)) p.onClose();
    } catch (err) {
      setErrs([err instanceof Error ? err.message : String(err)]);
    }
  };
  return (
    <Modal title={p.title} icon="settings" onClose={p.onClose} status="Changes go to the Activity log" foot={<Button kind="primary" onClick={save}>{p.saveLabel || "Save"}</Button>}>
      <Errors list={errs} />
      <div className="fg">{p.children}</div>
      {check && p.codeCheck!.code && !check.errors.length && <div className="okbox">Dotcare code <b>{p.codeCheck!.code}</b> is free. It is saved exactly as typed and must match Dotcare.</div>}
      {check?.warnings.map((w) => <div className="warnbox" key={w}>{w}</div>)}
      {p.warn && <div className="warnbox">{p.warn}</div>}
    </Modal>
  );
}
const codeHint = "Exactly as Dotcare sends it. Not trimmed or changed. Must be unique in Setup.";

export function AccountForm(p: { rec?: Account; preCode?: string; onClose: () => void }) {
  const c = useData();
  return c.setupLive ? <DataverseAccountForm {...p} /> : <TestAccountForm {...p} />;
}

/** Real data: an account is a row of the Dataverse Account table; Insurance Limit Control only sets its Dotcare account code. */
function DataverseAccountForm({ rec, preCode, onClose }: { rec?: Account; preCode?: string; onClose: () => void }) {
  const c = useData();
  const choices = c.data.setup.accountChoices || [];
  const [f, setF] = useState<Account>(rec || { id: choices[0]?.id || "", name: choices[0]?.name || "", dotcareCode: preCode || "", active: true, ownerTeam: "Insurance team" });
  const t = { ...f, dotcareCode: f.dotcareCode.trim() };
  return (
    <SetupForm title={rec ? `Edit account ${rec.name}` : "Add account"} table="Account" record={t.name || "New account"} labels={{ name: "Account", dotcareCode: "Dotcare account code" }} old={rec} next={t} onClose={onClose}
      codeCheck={t.dotcareCode ? { code: t.dotcareCode, type: "Account", recordId: rec?.id || null, label: `Account ${t.name}` } : undefined}
      validate={() => [!t.id && "Choose an account from the Dataverse Account table.", !rec && !t.dotcareCode && "Enter the Dotcare account code: the account name exactly as SQL sends it (for example Bupa)."]}
      ops={() => [{ kind: "upsert", collection: "accounts", record: t }]}
      warn={rec && !t.dotcareCode ? "Without a Dotcare account code the account leaves Insurance Limit Control: its SQL figures are no longer matched." : "Saved to the Dataverse Account table (Dotcare account code only)."}>
      {rec ? <TextInput label="Account" value={f.name} disabled onChange={() => undefined} />
        : <Select label="Account (Dataverse Account table)" value={f.id} onChange={(v) => setF({ ...f, id: v, name: choices.find((a) => a.id === v)?.name || "" })} options={choices.length ? choices.map((a) => [a.id, a.name] as [string, string]) : [["", "No account without a code"]]} />}
      <TextInput label="Dotcare account code" value={f.dotcareCode} hint="Exactly as SQL writes the contractor, for example Bupa" onChange={(v) => setF({ ...f, dotcareCode: v })} />
    </SetupForm>
  );
}

function TestAccountForm({ rec, preCode, onClose }: { rec?: Account; preCode?: string; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<Account>(rec || { id: nextId(c.data.setup.accounts.map((a) => ({ id: a.id.replace("acc-", "AC-") })), "acc-"), name: "", dotcareCode: preCode || "", active: true, ownerTeam: "Insurance" });
  const t = { ...f, name: f.name.trim() };
  return (
    <SetupForm title={rec ? `Edit account ${rec.name}` : "Add account"} table="Account" record={t.name || "New account"} labels={{ name: "Account name", dotcareCode: "Dotcare account code", active: "Active", ownerTeam: "Owner team" }} old={rec} next={t} onClose={onClose}
      codeCheck={{ code: f.dotcareCode, type: "Account", recordId: rec?.id || null, label: `Account ${t.name || "(new)"}` }}
      validate={() => [!t.name && "Enter an account name.", !rec && c.data.setup.accounts.some((a) => a.name.toLowerCase() === t.name.toLowerCase()) && "An account with this name already exists."]}
      ops={() => [{ kind: "upsert", collection: "accounts", record: t }]} warn={rec && rec.active && !f.active ? "Deactivating the account stops all its rules and alerts." : null}>
      <TextInput label="Account name" value={f.name} disabled={!!rec} onChange={(v) => setF({ ...f, name: v })} />
      <TextInput label="Dotcare account code" value={f.dotcareCode} hint={codeHint} onChange={(v) => setF({ ...f, dotcareCode: v })} />
      <Select label="Owner team" value={f.ownerTeam} onChange={(v) => setF({ ...f, ownerTeam: v })} options={["Insurance"]} />
      <Select label="Active" value={yn(f.active)} onChange={(v) => setF({ ...f, active: v === "Yes" })} options={["Yes", "No"]} />
    </SetupForm>
  );
}

export function BuMappingForm({ rec, preCode, onClose }: { rec?: BuMapping; preCode?: string; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<BuMapping>(rec || { id: nextId(c.data.setup.buMappings, "BM-"), businessUnitId: c.data.bus[0]?.id || "", dotcareCode: preCode || "", active: true });
  return (
    <SetupForm title={rec ? `Edit Dotcare code for ${c.names.bu(rec.businessUnitId)}` : "Map a Dotcare BU code"} table="Dotcare code mapping" record={`${f.id} BU ${c.names.bu(f.businessUnitId)}`} labels={{ businessUnitId: "Business unit", dotcareCode: "Dotcare BU code", active: "Active" }} old={rec} next={f} onClose={onClose}
      codeCheck={{ code: f.dotcareCode, type: "Business unit", recordId: rec?.id || null, label: `BU ${c.names.bu(f.businessUnitId)}` }}
      validate={() => [!f.businessUnitId && "Choose a business unit."]} ops={() => [{ kind: "upsert", collection: "buMappings", record: f }]}>
      <Select label="Business unit (Dataverse)" value={f.businessUnitId} onChange={(v) => setF({ ...f, businessUnitId: v })} options={c.data.bus.map((b) => [b.id, b.name] as [string, string])} hint="From the existing Business Unit table" />
      <TextInput label="Dotcare BU code" value={f.dotcareCode} hint={codeHint} onChange={(v) => setF({ ...f, dotcareCode: v })} />
      <Select label="Active" value={yn(f.active)} onChange={(v) => setF({ ...f, active: v === "Yes" })} options={["Yes", "No"]} />
    </SetupForm>
  );
}

/**
 * A source department code and its limit group. There is no Department table (17 Dec data model): each Dotcare or
 * SQL department value maps straight to one limit group. The name is for display only.
 */
export function DepartmentMappingForm({ rec, preCode, onClose }: { rec?: DepartmentMapping; preCode?: string; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<DepartmentMapping>(rec || { id: nextId(c.data.setup.departmentMappings, "DM-"), name: preCode || "", dotcareCode: preCode || "", limitGroup: "OPD_ER", active: true });
  return (
    <SetupForm title={rec ? `Edit department mapping ${rec.name}` : "Map a department code"} table="Dotcare code mapping" record={`${f.id} Department ${f.name || f.dotcareCode}`} labels={{ name: "Department name", dotcareCode: "Department code", limitGroup: "Limit group", active: "Active" }} old={rec} next={f} onClose={onClose}
      codeCheck={{ code: f.dotcareCode, type: "Department", recordId: rec?.id || null, label: `Department ${f.name || "(new)"}` }}
      validate={() => [!c.setupLive && !f.name.trim() && "Enter a department name.", !f.dotcareCode.trim() && "Enter the department code."]} ops={() => [{ kind: "upsert", collection: "departmentMappings", record: { ...f, name: c.setupLive ? f.dotcareCode.trim() : f.name.trim() } }]}
      warn={rec && rec.limitGroup !== f.limitGroup ? "Changing the limit group moves this department's charges to another limit from the next refresh." : null}>
      {!c.setupLive && <TextInput label="Department name" value={f.name} onChange={(v) => setF({ ...f, name: v })} hint="Shown in Settings only" />}
      <TextInput label="Department code" value={f.dotcareCode} hint={c.setupLive ? "Exactly as SQL writes it: OPD & ER (summary), Outpatient or ER (details)" : codeHint} onChange={(v) => setF({ ...f, dotcareCode: v })} />
      <Select label="Limit group" value={f.limitGroup} onChange={(v) => setF({ ...f, limitGroup: v as LimitGroup })} options={LIMIT_GROUPS.map((g) => [g, `${GROUP_LABEL[g]} · per ${GROUP_UNIT[g] === "night" ? "patient-night" : "unique patient"}`] as [string, string])} hint="OPD and ER share one limit. INP and ICU each have their own." />
      <Select label="Active" value={yn(f.active)} onChange={(v) => setF({ ...f, active: v === "Yes" })} options={["Yes", "No"]} />
    </SetupForm>
  );
}

export function CareUnitForm({ rec, preCode, onClose }: { rec?: CareUnit; preCode?: string; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<CareUnit>(rec || { id: nextId(c.data.setup.careUnits, "CU-"), name: "", dotcareCode: preCode || "", limitGroup: "INP", active: true });
  return (
    <SetupForm title={rec ? `Edit care unit ${rec.name}` : "Add a care unit"} table="Dotcare code mapping" record={`${f.id} Unit ${f.name || f.dotcareCode}`} labels={{ name: "Unit name", dotcareCode: "Dotcare unit code", limitGroup: "Limit group", active: "Active" }} old={rec} next={f} onClose={onClose}
      codeCheck={{ code: f.dotcareCode, type: "Care unit", recordId: rec?.id || null, label: `Unit ${f.name || "(new)"}` }}
      validate={() => [!f.name.trim() && "Enter a unit name."]} ops={() => [{ kind: "upsert", collection: "careUnits", record: { ...f, name: f.name.trim() } }]}
      okMsg="Care unit saved. Charges with this unit code are now counted.">
      <TextInput label="Unit name" value={f.name} onChange={(v) => setF({ ...f, name: v })} />
      <TextInput label="Dotcare unit code" value={f.dotcareCode} hint={codeHint} onChange={(v) => setF({ ...f, dotcareCode: v })} />
      <Select label="Limit group" value={f.limitGroup} onChange={(v) => setF({ ...f, limitGroup: v as LimitGroup })} options={LIMIT_GROUPS.map((g) => [g, `${GROUP_LABEL[g]} · per ${GROUP_UNIT[g] === "night" ? "patient-night" : "unique patient"}`] as [string, string])} hint="A charge counts in the unit where the patient was on its service date." />
      <Select label="Active" value={yn(f.active)} onChange={(v) => setF({ ...f, active: v === "Yes" })} options={["Yes", "No"]} />
    </SetupForm>
  );
}

const thresholdErrors = (f: ThresholdDefaults) => [
  !(f.amber >= 1 && f.amber <= 200) && "Warning from must be between 1 and 200%.",
  !(f.red >= 1 && f.red <= 200) && "Over limit from must be between 1 and 200%.",
  f.amber >= f.red && "Warning from must be less than Over limit from.",
  !(Number.isInteger(f.min) && f.min >= 1) && "Patients or nights needed for a status must be a whole number of 1 or more.",
  !(f.rush >= 100) && "Busy day above must be 100% or more.",
];
const n0 = (v: number | "") => (v === "" ? 0 : v);

/**
 * Limit rule (Settings › Limit rules). One rule per account, business unit (or all) and limit group.
 * The counting unit follows the group: OPD & ER per unique patient, INP and ICU per patient-night.
 * Rules are never deleted: to end one, set Valid to. No reason field: the Activity log keeps old and new values.
 */
export function RuleForm({ rec, preset, onClose }: { rec?: LimitRule; preset?: { accountId: string; buId: string; group: LimitGroup }; onClose: () => void }) {
  const c = useData(), s = c.data.setup;
  const [f, setF] = useState<LimitRule>(rec || { id: nextId(s.rules, "LR-"), accountId: preset?.accountId ?? s.accounts[0]?.id ?? "", buId: preset?.buId ?? "All", group: preset?.group ?? "OPD_ER", limit: 0, ...s.defaults, from: "2026-12-01", to: "", status: "Active" });
  const ov = f.from ? overlap(s, f, rec?.id) : null;
  const name = `${c.names.account(f.accountId)} · ${f.buId === "All" ? "All business units" : c.names.bu(f.buId)} · ${GROUP_LABEL[f.group]}`;
  const decimals = (v: number) => Math.round(v * 100) === v * 100;
  return (
    <SetupForm title={rec ? `Edit limit rule ${rec.id}` : "Add rule"} saveLabel="Save rule" table="Limit rule" record={`${f.id} ${name}`} old={rec} next={f} onClose={onClose}
      labels={{ accountId: "Account", buId: "Business unit", group: "Limit group", limit: "Limit per patient or night (SAR)", amber: "Warning from (% of limit)", red: "Over limit from (% of limit)", min: "Patients or nights needed for a status", rush: "Busy day above (% of a normal day)", from: "Valid from", to: "Valid to" }}
      validate={() => [!f.accountId && "Choose an account.", !(f.limit > 0) && "Limit per patient or night must be above 0.", f.limit > 0 && !decimals(f.limit) && "Limit per patient or night has at most 2 decimals.", ...thresholdErrors(f), !f.from && "Enter Valid from.", !!f.to && f.to < f.from && "Valid to must be on or after Valid from.", ov && "Another rule already covers these dates. Set its Valid to first."]}
      ops={() => [{ kind: "upsert", collection: "rules", record: f }]}>
      <Select label="Account" value={f.accountId} onChange={(v) => setF({ ...f, accountId: v })} options={s.accounts.length ? s.accounts.map((a) => [a.id, a.name] as [string, string]) : [["", "Add an account in Settings › Accounts first"]]} />
      <Select label="Business unit" value={f.buId} onChange={(v) => setF({ ...f, buId: v })} options={[["All", "All business units"] as [string, string]].concat(c.data.bus.map((b) => [b.id, b.name] as [string, string]))} />
      <Field wide label="Limit group"><div className="checks" role="radiogroup" aria-label="Limit group">{LIMIT_GROUPS.map((g) => <label key={g} className="check"><input type="radio" name="limit-group" checked={f.group === g} onChange={() => setF({ ...f, group: g })} />{g === "OPD_ER" ? "OPD & ER (one shared limit, per unique patient)" : `${GROUP_LABEL[g]} (own limit, per patient-night)`}</label>)}</div></Field>
      <NumberInput label="Limit per patient or night (SAR)" hint={GROUP_UNIT[f.group] === "night" ? `Per ${GROUP_LABEL[f.group]} patient-night` : "Per unique patient across OPD and ER"} value={f.limit || ""} step={0.01} onChange={(v) => setF({ ...f, limit: n0(v) })} />
      <NumberInput label="Patients or nights needed for a status" hint="Below this, the status shows Not enough data." value={f.min} onChange={(v) => setF({ ...f, min: n0(v) })} />
      <NumberInput label="Warning from (% of limit)" value={f.amber} onChange={(v) => setF({ ...f, amber: n0(v) })} />
      <NumberInput label="Over limit from (% of limit)" value={f.red} onChange={(v) => setF({ ...f, red: n0(v) })} />
      <NumberInput label="Busy day above (% of a normal day)" value={f.rush} onChange={(v) => setF({ ...f, rush: n0(v) })} />
      <span />
      <TextInput type="date" label="Valid from" value={f.from} onChange={(v) => setF({ ...f, from: v })} />
      <TextInput type="date" label="Valid to (optional)" value={f.to} onChange={(v) => setF({ ...f, to: v })} hint="To end a rule, set Valid to. Rules are never deleted." error={!!ov} />
    </SetupForm>
  );
}

export function ThresholdForm({ rec, onClose }: { rec?: LimitRule; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<ThresholdDefaults>(rec ? { amber: rec.amber, red: rec.red, min: rec.min, rush: rec.rush } : c.data.setup.defaults);
  return (
    <SetupForm title={rec ? `Edit thresholds for ${rec.id}` : "Edit defaults for new rules"} table={rec ? "Limit rule" : "Threshold defaults"} record={rec ? rec.id : "Defaults"} labels={{ amber: "Warning from (% of limit)", red: "Over limit from (% of limit)", min: "Patients or nights needed for a status", rush: "Busy day above (% of a normal day)" }}
      old={rec ? { amber: rec.amber, red: rec.red, min: rec.min, rush: rec.rush } : c.data.setup.defaults} next={f} onClose={onClose} validate={() => thresholdErrors(f)}
      ops={() => (rec ? [{ kind: "upsert", collection: "rules", record: { ...rec, ...f } }] : [{ kind: "singleton", name: "defaults", value: f }])}>
      <NumberInput label="Warning from (% of limit)" value={f.amber} onChange={(v) => setF({ ...f, amber: n0(v) })} />
      <NumberInput label="Over limit from (% of limit)" value={f.red} onChange={(v) => setF({ ...f, red: n0(v) })} />
      <NumberInput label="Patients or nights needed for a status" value={f.min} onChange={(v) => setF({ ...f, min: n0(v) })} />
      <NumberInput label="Busy day above (% of a normal day)" value={f.rush} onChange={(v) => setF({ ...f, rush: n0(v) })} />
    </SetupForm>
  );
}

export function TypeForm({ rec, onClose }: { rec?: ActionType; onClose: () => void }) {
  const c = useData();
  const [f, setF] = useState<ActionType>(rec || { id: nextId(c.data.setup.actionTypes, "AT-"), name: "", owner: TEAMS[0], scope: ["spec"], direction: "Both", dueDays: 3, segment: false, active: true });
  return (
    <SetupForm title={rec ? "Edit action type" : "Add action type"} table="Action type" warn={c.actionTypesLive && SERVICE_LEVEL_MISSING ? "Saved to Dataverse (Action Type). Service cannot be chosen yet: the Levels column in Dataverse has no Service choice." : undefined} record={f.name || "New type"} labels={{ name: "Name", owner: "Owner team", scope: "Scope fields", direction: "Direction", dueDays: "Default due days", active: "Active" }} old={rec} next={f} onClose={onClose}
      validate={() => [!f.name.trim() && "Enter a name.", !(Number.isInteger(f.dueDays) && f.dueDays >= 0) && "Default due days must be a whole number of 0 or more."]} ops={() => [{ kind: "upsert", collection: "actionTypes", record: { ...f, name: f.name.trim() } }]}>
      <TextInput wide label="Name" value={f.name} onChange={(v) => setF({ ...f, name: v })} />
      <Select label="Owner team" value={f.owner} onChange={(v) => setF({ ...f, owner: v })} options={TEAMS} />
      <Select label="Direction allowed" value={f.direction} onChange={(v) => setF({ ...f, direction: v as ActionType["direction"] })} options={["Both", "Increase", "Decrease"]} />
      <NumberInput label="Default due days" value={f.dueDays} onChange={(v) => setF({ ...f, dueDays: n0(v) })} />
      <Select label="Active" value={yn(f.active)} onChange={(v) => setF({ ...f, active: v === "Yes" })} options={["Yes", "No"]} />
      <Field wide label="Scope fields allowed"><div className="checks">{(["spec", "dx", "doc", "svc"] as ScopeField[]).filter((k) => !(k === "svc" && c.actionTypesLive && SERVICE_LEVEL_MISSING)).map((k) => <label key={k} className="check"><input type="checkbox" checked={f.scope.includes(k)} onChange={(e) => setF({ ...f, scope: (["spec", "dx", "doc", "svc"] as ScopeField[]).filter((q) => (q === k ? e.target.checked : f.scope.includes(q))) })} />{FIELD[k]}</label>)}</div></Field>
    </SetupForm>
  );
}

/** One row of System settings, edited on its own (label, value, Edit). */
export type SettingKey = "levelMin" | "defaultGroup" | "startOfDayTime" | "endOfDayTime" | "forecastMethod";
export const SETTING_LABEL: Record<SettingKey, string> = {
  levelMin: "Minimum patients for a drill-down row status", defaultGroup: "Default view", startOfDayTime: "Start-of-day summary default time",
  endOfDayTime: "End-of-day summary default time", forecastMethod: "Month-end forecast method",
};
export function SettingForm({ k, onClose }: { k: SettingKey; onClose: () => void }) {
  const c = useData(), o = c.data.setup.general;
  const [f, setF] = useState<GeneralSettings>(o);
  return (
    <SetupForm title={`Edit ${SETTING_LABEL[k].toLowerCase()}`} table="System settings" record={SETTING_LABEL[k]} labels={{ [k]: SETTING_LABEL[k] }} old={o} next={f} onClose={onClose}
      validate={() => [k === "levelMin" && !(Number.isInteger(f.levelMin) && f.levelMin >= 1) && "Enter a whole number of 1 or more.", (k === "startOfDayTime" || k === "endOfDayTime") && !f[k] && "Enter a time."]}
      ops={() => [{ kind: "singleton", name: "general", value: f }]}>
      {k === "levelMin" && <NumberInput label={SETTING_LABEL[k]} value={f.levelMin} onChange={(v) => setF({ ...f, levelMin: n0(v) })} />}
      {k === "defaultGroup" && <Select label={SETTING_LABEL[k]} value={f.defaultGroup} onChange={(v) => setF({ ...f, defaultGroup: v as LimitGroup })} options={LIMIT_GROUPS.map((g) => [g, `${GROUP_LABEL[g]} · month to date`] as [string, string])} />}
      {(k === "startOfDayTime" || k === "endOfDayTime") && <TextInput type="time" label={SETTING_LABEL[k]} value={f[k]} onChange={(v) => setF({ ...f, [k]: v })} hint="Offered when a summary subscription is added." />}
      {k === "forecastMethod" && <Select label={SETTING_LABEL[k]} value={f.forecastMethod} onChange={(v) => setF({ ...f, forecastMethod: v as GeneralSettings["forecastMethod"] })} options={[["trailing7", "Pace of the last 7 days"], ["monthToDate", "Month-to-date run rate"]]} />}
    </SetupForm>
  );
}

/** Settings of the later-phase screens (patient reference and recovery planning). Shown only when Test tools shows later phases. */
export function PlanningForm({ onClose }: { onClose: () => void }) {
  const c = useData(), o = c.data.setup.general;
  const [f, setF] = useState<GeneralSettings>(o);
  const pl = f.planning;
  return (
    <SetupForm title="Edit later-phase settings" table="System settings" record="Later-phase settings" old={{ ...o, ...o.planning }} next={{ ...f, ...f.planning }} onClose={onClose}
      labels={{ patientReference: "Patient reference (SAR)", conversionPct: "Planning conversion %", unitCost: "Planning SAR per assignment", capacitySharePct: "Planning capacity share %", trials: "Planning trials" }}
      validate={() => [!(f.patientReference >= 1) && "The patient reference must be 1 or more.", !(pl.conversionPct >= 1 && pl.conversionPct <= 100) && "Conversion must be 1 to 100%.", !(pl.unitCost >= 0) && "Price cannot be negative.", !(pl.capacitySharePct > 0 && pl.capacitySharePct <= 100) && "Capacity share must be above 0 and at most 100%.", !(Number.isInteger(pl.trials) && pl.trials >= 50 && pl.trials <= 2000) && "Trials must be a whole number from 50 to 2,000."]}
      ops={() => [{ kind: "singleton", name: "general", value: f }]}>
      <NumberInput label="Patient reference (SAR per month)" hint="Rebooking review trigger, separate from the contract limit" value={f.patientReference} onChange={(v) => setF({ ...f, patientReference: n0(v) })} />
      <NumberInput label="Planning: contact → eligible %" value={pl.conversionPct} onChange={(v) => setF({ ...f, planning: { ...pl, conversionPct: n0(v) } })} />
      <NumberInput label="Planning: SAR per assignment" value={pl.unitCost} onChange={(v) => setF({ ...f, planning: { ...pl, unitCost: n0(v) } })} />
      <NumberInput label="Planning: capacity share of baseline (%)" value={pl.capacitySharePct} onChange={(v) => setF({ ...f, planning: { ...pl, capacitySharePct: n0(v) } })} />
      <NumberInput label="Planning: probability trials" value={pl.trials} onChange={(v) => setF({ ...f, planning: { ...pl, trials: n0(v) } })} />
      <p className="note wide">Planning values are assumptions for the simulator, not confirmed business rules.</p>
    </SetupForm>
  );
}

export function C1Form({ onClose }: { onClose: () => void }) {
  const c = useData(), g = c.data.setup.general, n = !g.chargeBasisConfirmed;
  return (
    <SetupForm title="Charge basis (C1)" table="System settings" record="Charge basis (C1)" labels={{ chargeBasisConfirmed: "Confirmed" }} old={g} next={{ ...g, chargeBasisConfirmed: n }} onClose={onClose}
      ops={() => [{ kind: "singleton", name: "general", value: { ...g, chargeBasisConfirmed: n } }]}>
      <Select label="Charge basis" value="billed" onChange={() => undefined} options={[["billed", "Services done as billed"]]} />
      <label className="check" style={{ alignSelf: "end", minHeight: 40 }}><input type="checkbox" checked={n} readOnly />Confirmed</label>
      <p className="wide note">{n ? "Confirming removes the charge-basis note from every screen." : "Marking it not confirmed shows the note on every screen again."}</p>
    </SetupForm>
  );
}
