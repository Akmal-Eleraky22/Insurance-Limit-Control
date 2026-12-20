import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ENFORCE_DATAVERSE_ROLES } from "../../config/security";
import { APP } from "../../config/environment";
import { DIM, MONTH, fmtDay, iso, isoToDay, shortDay } from "../../domain/calendar";
import { GROUP_LABEL, LIMIT_GROUPS } from "../../domain/constants";
import { SCREENS, type ScreenId } from "../../domain/permissions";
import type { LimitGroup } from "../../domain/types";
import type { NavigationItem } from "../../navigation";
import { useData } from "../../state/AppStore";
import { Icon } from "../icons";
import { AlertTypeChip, Button, Crumbs, Field, HeadContext, Modal, Segmented, Select, type HeadInfo } from "../components/primitives";
import { DateInput } from "../components/pickers";

/**
 * Application shell in the Talent Acquisition layout: glass top bar with the section-menu button
 * beside the title, a side navigation panel (group rows with indented children), and the page.
 * The old Synapse system rail is not used.
 */
export function Shell({ children }: { children: ReactNode }) {
  const c = useData();
  const [navOpen, setNavOpen] = useState(true);
  // The page's title and parent page, handed over by its PageHead; until then the screen's own name.
  const [head, setHead] = useState<HeadInfo>(null);
  const initials = c.userName.replace(/\(.*\)/, "").split(/[ ·]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <HeadContext.Provider value={setHead}>
    <div className="stage">
      <header className="topbar">
        <div className="topbar-title">
          <button type="button" className="icon-btn" aria-controls="app-nav" aria-expanded={navOpen}
            aria-label={navOpen ? "Hide sections menu" : "Show sections menu"} title={navOpen ? "Hide sections menu" : "Show sections menu"}
            onClick={() => setNavOpen(!navOpen)}>
            <Icon name="menu" size={20} strokeWidth={1.5} />
          </button>
          {/* Back sits with the title it returns from, not on a row of its own above the page. */}
          {c.backLabel && <button type="button" className="icon-btn back-btn" aria-label={`Back to ${c.backLabel}`} title={`Back to ${c.backLabel}`} onClick={c.back}><Icon name="chevronLeft" size={20} /></button>}
          <div className="topbar-heading">
            <Crumbs title={head?.title ?? SCREENS[c.screen].title} eyebrow={head?.eyebrow} lead={<li className="app"><span title={`${APP.displayName} · ${APP.version}`}>Insurance Limit Control</span></li>} />
            <h1>{head?.title ?? SCREENS[c.screen].title}</h1>
          </div>
        </div>
        <div className="top-right">
          {c.perms.screens.includes("alerts") && <Notifications />}
          <div className="profile-chip" title={c.role.label}><span className="avatar">{initials}</span><div><b>{c.userName}</b><span>{c.role.buId ? c.names.bu(c.role.buId) : "All business units"}</span></div></div>
        </div>
      </header>
      <div className={"app-layout" + (navOpen ? "" : " is-nav-closed")}>
        {navOpen && <SideNav />}
        <main className="content" id="main">
          <ContextBar />

          {children}
        </main>
      </div>
    </div>
    </HeadContext.Provider>
  );
}

/** The bell: a panel with the newest open alerts; one opens that alert, the footer opens the Alerts list. */
function Notifications() {
  const c = useData();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", out); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); };
  }, [open]);
  const list = c.alertsInScope.filter(c.isOpen), shown = list.slice(0, 6), n = c.openAlerts;
  const toList = () => { setOpen(false); c.setAlertTab("alerts"); c.go("alerts"); };
  const toAlert = (id: string) => {
    setOpen(false); c.setAlertTab("alerts");
    if (c.screen === "alerts") c.deepen("Alerts", true).set("alertId", id); else c.go("alerts")?.set("alertId", id);
  };
  return (
    <div className="notif" ref={ref}>
      <button type="button" className="round-btn" aria-haspopup="dialog" aria-expanded={open} aria-label={`Notifications${n ? `, ${n} open alerts` : ""}`} title="Notifications" onClick={() => setOpen(!open)}>
        <Icon name="bell" size={20} />{n > 0 && <span className="dot" data-open-count>{n > 99 ? "99+" : n}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="np-head"><b>Notifications</b><span>{n ? `${n} open alert${n === 1 ? "" : "s"}` : "All caught up"}</span></div>
          {!shown.length ? <p className="np-empty">No open alerts. New ones show here until someone acknowledges them.</p> : (
            <ul>{shown.map((a) => (
              <li key={a.id}><button type="button" onClick={() => toAlert(a.id)}>
                <span className="np-top"><AlertTypeChip t={a.type} sm /><span className="np-id">{a.id}</span><span className="np-day">{shortDay(a.day)}</span></span>
                <span className="np-where">{c.names.account(a.accountId)} · {c.names.bu(a.buId)} · {GROUP_LABEL[a.group]}</span>
                <span className="np-text">{a.trigger}</span>
              </button></li>
            ))}</ul>
          )}
          <button type="button" className="np-all" onClick={toList}>{list.length > shown.length ? `View all ${list.length} open alerts` : "Open Alerts"}<Icon name="chevronRight" size={16} /></button>
        </div>
      )}
    </div>
  );
}

/** Side navigation (Talent Acquisition `exp020-sidenav`): plain rows, and group rows that expand to indented children. */
function SideNav() {
  const c = useData();
  const current = c.navigation.find((i) => i.id === c.screen)?.group;
  const [open, setOpen] = useState<Set<string>>(() => new Set(current ? [current] : []));
  const [tools, setTools] = useState(false);
  useEffect(() => { if (current) setOpen((s) => (s.has(current) ? s : new Set([...s, current]))); }, [current]);
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    // Keep the current row in view when the panel scrolls (vertical) or becomes a strip (narrow screens).
    const nav = ref.current, active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const a = active.getBoundingClientRect(), n = nav.getBoundingClientRect();
    if (a.top < n.top || a.bottom > n.bottom) nav.scrollTop += a.top - n.top - n.height / 2;
    const strip = nav.querySelector("ul");
    if (strip && strip.scrollWidth > strip.clientWidth && (a.left < n.left || a.right > n.right)) strip.scrollLeft += a.left - n.left - 24;
  }, [c.screen, open]);
  const link = (item: NavigationItem, cls: string) => {
    const on = c.screen === item.id;
    return (
      <a href={item.href} className={cls + (on ? (cls === "sidenav-item" ? " is-active" : " is-current") : "")} aria-current={on ? "page" : undefined} title={item.title}
        aria-label={item.badge ? `${item.title}, ${item.badge.count} ${item.badge.tone === "danger" ? "to acknowledge" : "unmapped codes"}` : undefined}
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          c.go(item.id as ScreenId, true);
        }}>
        {cls === "sidenav-item" && <Icon name={item.icon} size={20} strokeWidth={1.5} />}
        <span>{item.title}</span>
        {item.badge && <b className={"sidenav-badge " + item.badge.tone}>{item.badge.count}</b>}
      </a>
    );
  };
  return (
    <>{tools && <TestTools onClose={() => setTools(false)} />}
    <nav ref={ref} className="sidenav" id="app-nav" aria-label="Insurance Limit Control sections">
      <ul>
        {c.navTree.map((e) => {
          if (e.kind === "item") return <li key={e.item.id}>{link(e.item, "sidenav-item")}</li>;
          const expanded = open.has(e.id), active = e.id === current;
          const hidden = expanded ? [] : e.children.filter((i) => i.badge);
          return (
            <li key={e.id} className="has-children">
              <button type="button" className={"sidenav-item is-group" + (active ? " is-active" : "")} aria-expanded={expanded}
                onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(e.id)) n.delete(e.id); else n.add(e.id); return n; })}>
                <Icon name={e.icon} size={20} strokeWidth={1.5} /><span>{e.label}</span>
                {hidden.map((i) => <b key={i.id} className={"sidenav-badge " + i.badge!.tone} title={`${i.title}: ${i.badge!.count}`}>{i.badge!.count}</b>)}
                <Icon name={expanded ? "chevronDown" : "chevronRight"} size={14} />
              </button>
              <ul className={"sidenav-children" + (expanded ? "" : " is-closed")}>
                {e.children.map((i) => <li key={i.id}>{link(i, "sidenav-child")}</li>)}
              </ul>
            </li>
          );
        })}
        {c.testTools && <li className="sidenav-foot"><button type="button" className="sidenav-item" onClick={() => setTools(true)}><Icon name="flow" size={20} strokeWidth={1.5} /><span>Test tools</span><b className="sidenav-badge count">{c.live ? "Live" : "Mock"}</b></button></li>}
      </ul>
    </nav></>
  );
}

/** Account, BU, department group and as-of day. The Overview can show "All"; other screens need one rule. */
function ContextBar() {
  const c = useData();
  const s = c.screen, wide = s === "overview" || s === "portfolio";
  // Settings screens have no filter bar.
  if (s === "rules" || s === "subscriptions" || s === "settings" || s === "activity" || s === "mapping") return null;
  if (s === "integrations") return <AsOfOnly />;
  const accts = c.data.setup.accounts.filter((a) => a.active);
  const pick = (k: "accountId" | "buId" | "group", v: string) => {
    if (wide) c.setOv({ ...c.ov, [k]: v });
    if (v !== "All") { const n = { ...c.sel, [k]: v }; c.select(n.accountId, n.buId, n.group as LimitGroup); }
  };
  const shownBu = c.role.buId || (wide ? c.ov.buId : c.sel.buId);
  return (
    <>
    <div className="ctx">
      {s !== "alerts" || c.perms.insurance ? (
        <Select label="Account" value={wide ? c.ov.accountId : c.sel.accountId} onChange={(v) => pick("accountId", v)} options={(wide ? [["All", "All accounts"] as [string, string]] : []).concat(accts.map((a) => [a.id, a.name] as [string, string]))} />
      ) : null}
      <Select label="Business unit" value={c.role.buId || (wide ? c.ov.buId : c.sel.buId)} disabled={!!c.role.buId} onChange={(v) => pick("buId", v)} options={(wide ? [["All", "All business units"] as [string, string]] : []).concat(c.buChoices.map((b) => [b.id, b.name] as [string, string]))} />
      <Field label="Department" float="fixed">
        <Segmented label="Department" value={wide ? c.ov.group : c.sel.group} onChange={(v) => pick("group", v)} options={((wide ? [["All", "All"]] : []) as [LimitGroup | "All", string][]).concat(LIMIT_GROUPS.map((g) => [g, GROUP_LABEL[g]] as [LimitGroup | "All", string]))} />
      </Field>
      <AsOf />
      {c.source === "snapshot"
        ? null
        : <div className="refresh">Last data refresh<b>{fmtDay(c.asof)}, 23:00</b></div>}
    </div>
    {c.noUnitData(shownBu) && <div className="banner" data-no-unit-data style={{ marginBottom: 12 }}><Icon name="info" size={17} /><span><b>No figures for {c.names.bu(shownBu)} yet.</b> The SQL snapshots have no rows for this business unit. Choose All hospitals for the total, or a unit that has figures.</span></div>}
    </>
  );
}
function AsOf() {
  const c = useData();
  const bf = c.data.feed.backfill;
  // Days the data needs a word about get a dot in the calendar (the tooltip says why).
  const note = (d: string) => {
    const n = isoToDay(d), why = [bf && n <= bf[1] ? "Backfill" : "", c.snap && !c.snap.snapshotDays.includes(n) ? "No snapshot" : ""].filter(Boolean);
    return why.length ? why.join(" · ") : undefined;
  };
  const legend = [bf ? "backfilled" : "", c.snap ? "no snapshot" : ""].filter(Boolean).join(" or ");
  // SQL snapshots: As of can move to another month (earlier months, or a newer one that has a snapshot). Never past the newest snapshot.
  const months = !!c.snap && !!c.newest;
  const pick = (d: string) => (months && (isoToDay(d) < 1 || isoToDay(d) > DIM) ? c.openMonth(d) : c.moveTo(isoToDay(d)));
  return (
    <div className="stepper">
        <Button aria-label="Previous day" icon="chevronLeft" disabled={c.asof <= 1 && !months} onClick={() => (c.asof <= 1 ? c.openMonth(iso(0)) : c.moveTo(c.asof - 1))} />
        <DateInput label="As of" value={iso(c.asof)} onChange={pick} min={months ? undefined : iso(1)} max={months ? c.newest! : iso(c.maxDay)} today={iso(c.today)} dayNote={note}
          noteLegend={legend ? `Dotted days: ${legend}.` : undefined} />
        <Button aria-label="Next day" icon="chevronRight" disabled={c.asof >= c.maxDay && !(months && iso(c.asof) < c.newest!)} onClick={() => (c.asof >= c.maxDay ? c.openMonth(iso(c.asof + 1)) : c.moveTo(c.asof + 1))} />
    </div>
  );
}

/**
 * Test tools (mock data only, change 5): the demo controls that used to sit in the header and filter bar.
 * In production the role comes from the user's Dataverse security role and this item is not shown.
 */
export function TestTools({ onClose }: { onClose: () => void }) {
  const c = useData();
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal title="Test tools" sub={c.live ? "Live data: the app reads the Dataverse tables, and the dummy data sets are not available here. Dataverse security roles are not enforced yet: everyone starts as Admin." : ENFORCE_DATAVERSE_ROLES ? "Outside the Power Apps host only. In the host the role comes from the signed-in user's Dataverse security roles and this menu is not shown." : "For development. Dataverse security roles are not enforced yet: everyone starts as Admin. Once they are (src/config/security.ts), the role comes from the signed-in user and this menu is not shown in Power Apps."} icon="flow" onClose={onClose}>
      <div className="fg">
        {c.scenarios.length > 1 && <Select label="Data set" value={c.scenario.id} onChange={(v) => c.changeScenario(v)} options={c.scenarios.map((s) => [s.id, s.label] as [string, string])} />}
        <Select label="Act as (security role)" value={c.roleId} onChange={(v) => c.pickRole(v)} options={c.roles.map((r) => [r.id, r.hint ? `${r.label} · ${r.hint}` : r.label] as [string, string])} />
        {!c.live && <label className="check wide"><input type="checkbox" aria-label="Show later-phase screens" checked={c.laterPhases} onChange={(e) => c.showLaterPhases(e.target.checked)} />Show later-phase screens (Patients, Drivers, Portfolio, Month close, Recovery planning, Integrations, Reschedule list)</label>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {c.live
          ? <Button icon="refresh" onClick={() => { c.reload(); onClose(); }}>Reload from Dataverse</Button>
          : <>
            <Button icon="refresh" onClick={() => { c.reset(); onClose(); }}>Reset demo</Button>
            <Button icon="next" disabled={c.asof >= c.maxDay} onClick={() => setConfirm(true)}>Run to close</Button>
          </>}
      </div>
      {confirm && <div className="warnbox" role="alert" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span style={{ flex: 1 }}>Process every remaining day up to {fmtDay(c.maxDay)}{c.maxDay === DIM ? ` and close ${MONTH.name}` : " (last day in this data set)"}. You can move the As-of day back afterwards.</span>
        <Button kind="primary" onClick={() => { setConfirm(false); c.moveTo(c.maxDay); onClose(); }}>Run to {shortDay(c.maxDay)}</Button>
      </div>}
    </Modal>
  );
}
function AsOfOnly() {
  const c = useData();
  return <div className="ctx"><AsOf /><div className="refresh">Last data refresh<b>{fmtDay(c.asof)}, 23:00</b></div></div>;
}
