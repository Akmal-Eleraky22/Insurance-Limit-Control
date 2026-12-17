import { useMemo, useState, type ReactNode } from "react";
import { fmtDay, shortDay } from "../../../domain/calendar";
import { codeRegistry, unmappedCheck, type UnmappedCode } from "../../../domain/engine/mapping";
import { int, sar } from "../../../domain/format";
import type { DotcareCodeType } from "../../../domain/types";
import { useData, useViewState } from "../../../state/AppStore";
import { Button, Card, Chip, Empty, Kpi, PageHead, Paged, QuickChips, SearchBox, Select, Tabs } from "../../components/primitives";
import { AccountForm, BuMappingForm, CareUnitForm, DepartmentMappingForm } from "./SetupForms";

const TYPES: DotcareCodeType[] = ["Account", "Business unit", "Department", "Care unit"];

/**
 * Dotcare code mapping (confirmed requirements 8-10):
 *  - daily check: incoming visits whose code is not in Setup
 *  - configured codes and the record each maps to
 *  - rejected duplicate attempts
 */
export function Mapping() {
  const c = useData();
  const [form, setForm] = useState<ReactNode>(null);
  const close = () => setForm(null);
  const tab = c.mappingTab;
  const registry = useMemo(() => codeRegistry(c.data.setup, { bu: c.names.bu, dept: c.names.dept }), [c.data.setup, c.names]);
  // Against the Setup as loaded, so codes mapped during the session show as "Mapped".
  const original = useMemo(() => unmappedCheck(c.data.feed, c.data.initialSetup, c.asof), [c.data.feed, c.data.initialSetup, c.asof]);
  // Include newly unresolved mappings as well as resolved items from the initial feed.
  const codes = [...new Map([...original.codes, ...c.unmapped.codes].map(u => [u.codeType + "|" + u.code, u])).values()];
  const hits = codes.flatMap(u => u.hits);
  const nowCodes = new Set(c.unmapped.codes.map((u) => u.codeType + "|" + u.code));
  const statusOf = (type: string, code: string) => (nowCodes.has(type + "|" + code) ? "Unmapped" : "Mapped");
  const editCode = (id: string, type: DotcareCodeType) => {
    if (!c.perms.editSetup) return;
    const s = c.data.setup;
    switch (type) {
      case "Account": return setForm(<AccountForm rec={s.accounts.find(a => a.id === id)} onClose={close}/>);
      case "Business unit": return setForm(<BuMappingForm rec={s.buMappings.find(a => a.id === id)} onClose={close}/>);
      case "Department": return setForm(<DepartmentMappingForm rec={s.departmentMappings.find(a => a.id === id)} onClose={close}/>);
      case "Care unit": return setForm(<CareUnitForm rec={s.careUnits.find(a => a.id === id)} onClose={close}/>);
    }
  };
  const openMap = (u: Pick<UnmappedCode, "codeType" | "code">) => {
    if (!c.perms.editSetup) return;
    const existing = registry.find(r => r.type === u.codeType && r.code === u.code);
    if (existing) return editCode(existing.recordId, existing.type);
    setForm(u.codeType === "Account" ? <AccountForm preCode={u.code} onClose={close} /> : u.codeType === "Business unit" ? <BuMappingForm preCode={u.code} onClose={close} /> : u.codeType === "Department" ? <DepartmentMappingForm preCode={u.code} onClose={close} /> : <CareUnitForm preCode={u.code} onClose={close} />);
  };
  const todayNew = c.unmapped.codes.filter((u) => u.firstDay === c.asof).length;
  return (
    <>
      <PageHead eyebrow="System settings" title="Dotcare mapping" sub="Every code in Setup must match the Dotcare code exactly and be unique. Each day, incoming visits whose codes are not found are listed here and left out of every limit until mapped.">
        {c.perms.editSetup && <Button icon="settings" onClick={() => c.go("settings")}>Open System settings</Button>}
      </PageHead>
      <div className="kpis">
        <Kpi label="Unmapped codes" value={c.unmapped.codes.length} icon="link" tone={c.unmapped.codes.length ? "warn" : "ok"} sub={`${todayNew} first seen on ${shortDay(c.asof)}`} />
        <Kpi label="Visit references left out" value={int(c.unmapped.hits.length)} icon="doc" tone={c.unmapped.hits.length ? "warn" : "ok"} sub={`SAR ${int(c.base.quality.unmappedCharge)} of charges not counted (whole feed)`} />
        <Kpi label="Configured codes" value={registry.length} icon="checkCircle" sub={`${registry.filter((r) => r.active).length} active`} />
        <Kpi label="Duplicate attempts" value={c.data.setup.duplicateAttempts.length} icon="alert" tone={c.data.setup.duplicateAttempts.length ? "bad" : "ok"} sub="Rejected in Setup this session" />
      </div>
      <Card>
        <Tabs items={[["unmapped", "Unmapped codes", c.unmapped.codes.length, c.unmapped.codes.length > 0], ["daily", "Daily check"], ["mapped", "Configured codes", registry.length], ["dupes", "Duplicate attempts", c.data.setup.duplicateAttempts.length]]} value={tab} onChange={c.setMappingTab} />
        {tab === "unmapped" && <UnmappedTab codes={codes} statusOf={statusOf} onMap={openMap} />}
        {tab === "daily" && <DailyTab hits={hits} statusOf={statusOf} />}
        {tab === "mapped" && <MappedTab registry={registry} onEdit={editCode} />}
        {tab === "dupes" && (!c.data.setup.duplicateAttempts.length ? <Empty title="No duplicate attempts" icon="checkCircle">When someone enters a Dotcare code that is already used, the save is refused and the attempt is listed here.</Empty> : (
          <div className="tw"><table className="dt" data-dupes><thead><tr><th>When</th><th>User</th><th>Dotcare code</th><th>Attempted for</th><th>Already used by</th><th>Result</th></tr></thead>
            <tbody>{c.data.setup.duplicateAttempts.map((d, i) => <tr key={i}><td className="nw">{d.at}</td><td>{d.user}</td><td className="code">{d.code}</td><td>{d.attemptedFor}</td><td>{d.existingOwner}</td><td><Chip tone="bad" sm>Refused</Chip></td></tr>)}</tbody></table></div>
        ))}
      </Card>
      {form}
    </>
  );
}

function UnmappedTab({ codes, statusOf, onMap }: { codes: UnmappedCode[]; statusOf: (t: string, c: string) => string; onMap: (u: UnmappedCode) => void }) {
  const c = useData();
  const [t, setT] = useViewState<"all" | "open" | DotcareCodeType>("t1", "open");
  const [q, setQ] = useViewState("q2", "");
  const shown = codes.filter((u) => (t === "all" ? true : t === "open" ? statusOf(u.codeType, u.code) === "Unmapped" : u.codeType === t) && (!q || u.code.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <div className="toolbar">
        <QuickChips value={t} onChange={setT} items={[["open", "Still unmapped", codes.filter((u) => statusOf(u.codeType, u.code) === "Unmapped").length], ["all", "All found this month", codes.length], ...TYPES.map((x) => [x, x, codes.filter((u) => u.codeType === x).length] as [DotcareCodeType, string, number])]} />
        <div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Search Dotcare code" /></div>
      </div>
      {!shown.length ? <Empty title="No unmapped codes" icon="checkCircle">{q || t !== "open" ? "Change the filter or clear your search." : "All incoming codes have active mappings."}</Empty> : (
        <div className="tw"><table className="dt" data-unmapped><thead><tr><th>Dotcare code</th><th>Code type</th><th>Where it appears</th><th>Seen</th><th className="n">Visits</th><th className="n">Charge left out</th><th>Example visits</th><th>Status</th>{c.perms.editSetup && <th></th>}</tr></thead>
          <tbody>{shown.map((u) => { const st = statusOf(u.codeType, u.code); return (
            <tr key={u.codeType + u.code} data-code={u.code}><td className="code">{u.code}</td><td>{u.codeType}</td><td>{u.context}</td><td className="nw">{u.firstDay === u.lastDay ? shortDay(u.firstDay) : shortDay(u.firstDay) + " – " + shortDay(u.lastDay)}</td><td className="n">{int(u.visits)}<span className="sub">{int(u.lines)} lines</span></td><td className="n">{sar(u.charge)}</td><td className="note">{u.sampleVisits.join(", ")}</td>
              <td>{st === "Unmapped" ? <Chip tone="warn" sm>Unmapped</Chip> : <Chip tone="ok" sm>Mapped</Chip>}</td>
              {c.perms.editSetup && <td className="n">{st === "Unmapped" && <Button size="xs" kind="primary" icon="link" onClick={() => onMap(u)}>Map code</Button>}</td>}</tr>
          ); })}</tbody></table></div>
      )}
      <p className="note" style={{ marginTop: 10 }}>Mapping a code adds the Setup record it belongs to (account, BU, department or care unit). From the next refresh, the visits with that code are counted in the right limit. Mock codes are illustrative, not production codes.</p>
    </div>
  );
}

function DailyTab({ hits, statusOf }: { hits: ReturnType<typeof unmappedCheck>["hits"]; statusOf: (t: string, c: string) => string }) {
  const c = useData();
  const [day, setDay] = useViewState("day3", c.asof);
  const d = Math.min(day, c.asof);
  const list = hits.filter((h) => h.day === d);
  return (
    <div>
      <div className="toolbar"><Select label="Check of" value={String(d)} onChange={(v) => setDay(+v)} options={Array.from({ length: c.asof }, (_, i) => [String(i + 1), fmtDay(i + 1)] as [string, string]).reverse()} /><p className="note grow" style={{ maxWidth: 520 }}>Visits received on this day whose account, BU, department or unit code was not found in Setup. A visit appears once per missing code.</p></div>
      {!list.length ? <Empty title="Nothing unmapped on this day" icon="checkCircle" /> : (
        <Paged rows={list} size={30}>{(vis) => (
          <div className="tw"><table className="dt compact" data-daily><thead><tr><th>Visit ID</th><th>Dotcare code</th><th>Code type</th><th>Type / unit</th><th>Account · BU code</th><th>Date</th><th className="n">Charge</th><th>Status</th></tr></thead>
            <tbody>{vis.map((h, i) => <tr key={h.visitId + h.code + i}><td className="code">{h.visitId}</td><td><b>{h.code}</b></td><td>{h.codeType}</td><td>{h.visitType} · {h.unitCode}</td><td>{h.accountCode} · {h.buCode}</td><td className="nw">{shortDay(h.day)}</td><td className="n">{int(h.charge)}</td><td>{statusOf(h.codeType, h.code) === "Unmapped" ? <Chip tone="warn" sm>Unmapped</Chip> : <Chip tone="ok" sm>Mapped</Chip>}</td></tr>)}</tbody></table></div>
        )}</Paged>
      )}
    </div>
  );
}

function MappedTab({ registry, onEdit }: { onEdit: (id: string, type: DotcareCodeType) => void; registry: ReturnType<typeof codeRegistry> }) {
  const c = useData();
  const [t, setT] = useViewState<"all" | DotcareCodeType>("t4", "all");
  const [q, setQ] = useViewState("q5", "");
  const shown = registry.filter((r) => (t === "all" || r.type === t) && (!q || (r.code + " " + r.target).toLowerCase().includes(q.toLowerCase())));
  const dupCodes = new Set(registry.map((r) => r.code).filter((code, i, a) => a.indexOf(code) !== i));
  return (
    <div>
      <div className="toolbar"><QuickChips value={t} onChange={setT} items={[["all", "All", registry.length], ...TYPES.map((x) => [x, x, registry.filter((r) => r.type === x).length] as [DotcareCodeType, string, number])]} /><div className="grow"><SearchBox value={q} onChange={setQ} placeholder="Search code or record" /></div></div>
      {!shown.length && <Empty title="No matching codes"/>}
      <div className="tw"><table className="dt" data-mapped><thead><tr><th>Dotcare code</th><th>Code type</th><th>Maps to</th><th>Setup record</th><th>Active</th><th>Check</th>{c.perms.editSetup && <th/>}</tr></thead>
        <tbody>{shown.map((r) => <tr key={r.type + r.recordId}><td className="code">{r.code}</td><td>{r.type}</td><td>{r.target}</td><td className="note">{r.recordId}</td><td>{r.active ? "Yes" : "No"}</td><td>{dupCodes.has(r.code) ? <Chip tone="bad" sm>Duplicate</Chip> : <Chip tone="ok" sm>Unique</Chip>}</td>{c.perms.editSetup && <td><Button size="xs" icon="edit" onClick={() => onEdit(r.recordId, r.type)}>Edit</Button></td>}</tr>)}</tbody></table></div>
      {c.perms.editSetup && <p className="note" style={{ marginTop: 10 }}>Duplicates are refused when saving and listed under Duplicate attempts.</p>}
    </div>
  );
}
