import React, { useEffect, useRef, useState, type ReactNode } from "react";
import { ALERT_LABEL, ALERT_SEVERITY, isExpected, SAFETY, STATUS_LABEL } from "../../domain/constants";
import { int } from "../../domain/format";
import { useApp } from "../../state/AppStore";
import type { AlertType, LimitStatus } from "../../domain/types";
import { Icon, type IconName } from "../icons";

type Tone = "ok" | "warn" | "bad" | "info" | "muted" | "brand";
export const TONE_OF: Record<LimitStatus, Tone> = { green: "ok", amber: "warn", red: "bad", nodata: "muted" };
export const COLOR_OF: Record<LimitStatus, string> = { green: "#059669", amber: "#d97706", red: "#dc2626", nodata: "#94a3b8" };
const GLYPH: Record<LimitStatus, IconName> = { green: "checkCircle", amber: "alert", red: "alert", nodata: "clock" };

export function Chip({ tone = "muted", children, icon, sm, expected, title }: { tone?: Tone; children: ReactNode; icon?: IconName; sm?: boolean; expected?: boolean; title?: string }) {
  return <span className={`chip ${tone}${sm ? " sm" : ""}${expected ? " expected" : ""}`} title={title}>{icon && <Icon name={icon} size={13} />}{children}</span>;
}
export function StatusChip({ s, pre, label, sm }: { s: LimitStatus; pre?: string; label?: string; sm?: boolean }) {
  return <Chip tone={TONE_OF[s]} icon={GLYPH[s]} sm={sm}>{pre ? pre + " " : ""}{label || STATUS_LABEL[s]}</Chip>;
}
/** The four alert types look different: forecast types use a dashed outline. */
export function AlertTypeChip({ t, sm }: { t: AlertType; sm?: boolean }) {
  return <Chip tone={TONE_OF[ALERT_SEVERITY[t]]} icon={isExpected(t) ? "trend" : "alert"} expected={isExpected(t)} sm={sm}>{ALERT_LABEL[t]}</Chip>;
}
export function LevelChip({ s, nights }: { s: LimitStatus; nights: boolean }) {
  const label = { green: "Within limit", amber: "Warning", red: "Above limit", nodata: nights ? "Few nights" : "Few patients" }[s];
  return <StatusChip s={s} label={label} sm />;
}

export function Button({ kind, size, icon, children, ...rest }: { kind?: "primary" | "danger" | "ghost"; size?: "sm" | "xs"; icon?: IconName; children?: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={["btn", kind, size].filter(Boolean).join(" ")} {...rest}>{icon && <Icon name={icon} size={size ? 15 : 17} />}{children}</button>;
}

export function Field({ label, hint, wide, children, htmlFor }: { label: ReactNode; hint?: ReactNode; wide?: boolean; children: ReactNode; htmlFor?: string }) {
  return <div className={"field" + (wide ? " wide" : "")}><label htmlFor={htmlFor}>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>;
}
type Opt = string | [string, string] | [string, string, boolean];
export function Select({ label, value, onChange, options, disabled, wide, hint, style, ariaLabel }: { label?: string; value: string; onChange: (v: string) => void; options: Opt[]; disabled?: boolean; wide?: boolean; hint?: string; style?: React.CSSProperties; ariaLabel?: string }) {
  const sel = (
    <select className="select" aria-label={label || ariaLabel} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} style={style}>
      {options.map((o) => { const a = Array.isArray(o) ? o : [o, o]; return <option key={a[0]} value={a[0]} disabled={!!a[2]}>{a[1]}</option>; })}
    </select>
  );
  return label ? <Field label={label} wide={wide} hint={hint}>{sel}</Field> : sel;
}
export function TextInput({ label, value, onChange, disabled, wide, type = "text", hint, placeholder, error }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean; wide?: boolean; type?: string; hint?: ReactNode; placeholder?: string; error?: boolean }) {
  return <Field label={label} wide={wide} hint={hint}><input className={"input" + (error ? " err" : "")} type={type} aria-label={label} value={value} disabled={disabled} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></Field>;
}
export function NumberInput({ label, value, onChange, hint, min, max, step }: { label: string; value: number | ""; onChange: (v: number | "") => void; hint?: string; min?: number; max?: number; step?: number }) {
  return <Field label={label} hint={hint}><input className="input" type="number" aria-label={label} value={value} min={min} max={max} step={step} onChange={(e) => onChange(e.target.value === "" ? "" : +e.target.value)} /></Field>;
}
export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string }) {
  return <div className="seg" role="group" aria-label={label}>{options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>;
}
export function Tabs<T extends string>({ items, value, onChange }: { items: [T, string, number?, boolean?][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {items.map(([k, l, n, hot]) => <button key={k} type="button" role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{l}{n != null && <span className={"cnt" + (hot ? " bad" : "")}>{n}</span>}</button>)}
    </div>
  );
}
export function QuickChips<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string, number?][] }) {
  return <div className="qchips">{items.map(([k, l, n]) => <button key={k} type="button" className="qchip" aria-pressed={value === k} onClick={() => onChange(k)}>{l}{n != null && <span className="c">{n}</span>}</button>)}</div>;
}
export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="search"><Icon name="search" size={17} /><input aria-label={placeholder} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />{value && <button type="button" className="link" aria-label="Clear search" onClick={() => onChange("")}><Icon name="x" size={14} /></button>}</label>;
}

/**
 * Page heading (Talent Acquisition `exp020-heading`): a Back button beside the title whenever the page was
 * opened from another view, an optional eyebrow naming the parent area, the title, a short description and actions.
 * Back steps through history, so the previous view comes back with its filters, selection and scroll position.
 */
export function PageHead({ title, sub, children, eyebrow }: { title: string; sub?: ReactNode; children?: ReactNode; eyebrow?: string }) {
  const c = useApp();
  return (
    <header className="page-head">
      {c.backLabel && <button type="button" className="btn icon-only" aria-label={`Back to ${c.backLabel}`} title={`Back to ${c.backLabel}`} onClick={c.back}><Icon name="chevronLeft" size={20} /></button>}
      <div className="ph-copy">{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="acts">{children}</div>}
    </header>
  );
}
export function Card({ title, sub, icon, actions, children, flush, className, id }: { title?: ReactNode; sub?: ReactNode; icon?: IconName; actions?: ReactNode; children?: ReactNode; flush?: boolean; className?: string; id?: string }) {
  return (
    <section className={["card", flush && "flush", className].filter(Boolean).join(" ")} id={id}>
      {title && <div className="card-head">{icon && <span className="ic"><Icon name={icon} size={18} /></span>}<div className="tt"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>{actions && <div className="ca">{actions}</div>}</div>}
      {children}
    </section>
  );
}
export function Kpi({ label, value, sub, icon = "gauge", tone = "brand", extra }: { label: string; value: ReactNode; sub?: ReactNode; icon?: IconName; tone?: Tone; extra?: ReactNode }) {
  const cls = tone === "brand" ? "" : "tone-" + tone;
  return <article className={"kpi " + cls}><span className="kic"><Icon name={icon} size={19} /></span><div className="kb"><small>{label}</small><div className="kv">{value}{extra}</div>{sub && <span className="ks">{sub}</span>}</div></article>;
}
export const Safety = ({ text = SAFETY }: { text?: string }) => <div className="safety"><Icon name="shield" size={17} /><div><b>Clinical safety: </b>{text}</div></div>;
export function Empty({ title, children, icon = "info" }: { title: string; children?: ReactNode; icon?: IconName }) {
  return <div className="empty"><span className="eic"><Icon name={icon} size={22} /></span><b>{title}</b>{children && <div className="note">{children}</div>}</div>;
}
export const Errors = ({ list }: { list: string[] }) => (list.length ? <div className="errors" role="alert">{list.map((e) => <p key={e}>{e}</p>)}</div> : null);
export const Check = ({ ok, children }: { ok: boolean; children: ReactNode }) => <div><span className={ok ? "ok-t" : "bad-t"}>{ok ? "✓ Reconciled" : "✕ Does not reconcile"}</span> · {children}</div>;

/** Dialog in the Talent Acquisition style. `icon` is kept for callers but not drawn: the dialog shows a brand edge instead. */
export function Modal({ title, sub, onClose, children, foot, wide, status, danger }: { title: string; sub?: ReactNode; icon?: IconName; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean; status?: string; danger?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const q = () => [...(ref.current?.querySelectorAll<HTMLElement>("button,select,input,textarea") || [])].filter((e) => !(e as HTMLButtonElement).disabled);
    const first = q().find((e) => !e.classList.contains("x-close"));
    (first || ref.current)?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const l = q();
        if (!l.length) return;
        if (e.shiftKey && document.activeElement === l[0]) { e.preventDefault(); l[l.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === l[l.length - 1]) { e.preventDefault(); l[0].focus(); }
      }
    };
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("keydown", k); prev?.focus?.(); };
  }, []);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={"modal" + (wide ? " wide" : "") + (danger ? " danger" : "")} role="dialog" aria-modal="true" aria-label={title} ref={ref} tabIndex={-1}>
        <div className="modal-head"><div><h2>{title}</h2>{sub && <p>{sub}</p>}</div><button type="button" className="btn ghost x x-close" aria-label="Close" onClick={onClose}><Icon name="x" size={18} /></button></div>
        <div className="modal-body">{children}</div>
        <div className="modal-foot">{status && <span className="status"><i />{status}</span>}<button type="button" className="btn ghost" onClick={onClose}>Cancel</button>{foot}</div>
      </div>
    </div>
  );
}

export function Paged<T>({ rows, size = 50, children }: { rows: T[]; size?: number; children: (vis: T[]) => ReactNode }) {
  const [n, setN] = useState(size);
  useEffect(() => setN(size), [rows.length, size]);
  return <>{children(rows.slice(0, n))}{rows.length > n && <div className="toolbar" style={{ marginTop: 10, marginBottom: 0 }}><Button size="sm" onClick={() => setN(n + size)}>Show {Math.min(size, rows.length - n)} more</Button><span className="note">{int(n)} of {int(rows.length)} rows</span></div>}</>;
}

/** Small helper for "x of y" figures that must never show NaN. */
export const ratio = (a: number, b: number) => (b > 0 ? a / b : null);
