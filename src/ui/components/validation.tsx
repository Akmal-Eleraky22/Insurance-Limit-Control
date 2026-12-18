/**
 * Field-level validation for forms.
 *
 * A form lists what is wrong with each of its fields (`rules`: field key -> friendly message, or nothing when the field is fine).
 * `useFormErrors` decides when a message may be shown: once the person has been through the field (left it, or chose a value), or
 * once they pressed Save. A form that has just opened is therefore never red. The message goes under its input and the input turns red
 * (`error` on TextInput, NumberInput, Select, DateInput, TimeInput in primitives.tsx and pickers.tsx).
 *
 *   const v = useFormErrors({ name: !name.trim() && "Please enter a name.", to: to < from && "..." });
 *   <TextInput label="Name" value={name} onChange={setName} {...v.f("name")} />
 *   <DateInput label="Valid to" ... {...v.f("to", "from")} />      // "to" also shows once "from" was edited
 *   const save = () => { if (!v.check()) return; ... }
 *
 * This file imports nothing from primitives.tsx or pickers.tsx.
 */
import { useEffect, useRef, useState } from "react";

/** What is wrong with each field of a form: a message, `true` (the field is red, no message of its own) or a falsy value when the field is fine. */
export type Rules = Record<string, string | boolean | null | undefined>;

export interface FormErrors {
  /** The message to show under field `key`, or undefined. `also` lists other fields whose visit reveals this message too. */
  err(key: string, ...also: string[]): string | true | undefined;
  /** What an input needs: its message (`error`) and the handler that marks it as visited (`onBlur`). */
  f(key: string, ...also: string[]): { error: string | true | undefined; onBlur: () => void };
  /** Mark a field as visited. */
  touch(key: string): void;
  /** Press Save: reveal every message. Returns true when the form is fine; otherwise moves focus to the first field with a message. */
  check(): boolean;
  /** How many fields have a message right now (shown or not). */
  count: number;
  /** Save was pressed at least once. */
  submitted: boolean;
}

export function useFormErrors(rules: Rules): FormErrors {
  const [seen, setSeen] = useState<Record<string, true>>({}), [submitted, setSubmitted] = useState(false);
  // Focus that moves while the form is opening (a dialog takes focus, and in development React re-runs that once) is not a visit.
  const ready = useRef(false);
  useEffect(() => { const t = window.setTimeout(() => { ready.current = true; }, 0); return () => window.clearTimeout(t); }, []);
  const count = Object.values(rules).filter(Boolean).length;
  const touch = (key: string) => { if (ready.current) setSeen((s) => (s[key] ? s : { ...s, [key]: true })); };
  const err = (key: string, ...also: string[]) => (rules[key] && (submitted || seen[key] || also.some((k) => seen[k])) ? (rules[key] as string | true) : undefined);
  const check = () => {
    setSubmitted(true);
    if (!count) return true;
    // After the messages are drawn, take the person to the first red field.
    window.setTimeout(() => {
      const field = document.querySelector<HTMLElement>(".field.bad");
      if (!field) return;
      field.scrollIntoView({ block: "center", behavior: "smooth" });
      field.querySelector<HTMLElement>("input:not([disabled]),button:not([disabled]),textarea,select")?.focus({ preventScroll: true });
    }, 0);
    return false;
  };
  return { err, f: (key, ...also) => ({ error: err(key, ...also), onBlur: () => touch(key) }), touch, check, count, submitted };
}

/** The line at the top of a form after a failed Save: how many fields still need attention. It goes away once they are fixed. */
export function FormSummary({ v }: { v: FormErrors }) {
  if (!v.submitted || !v.count) return null;
  return <div className="errors" role="alert"><p>{v.count === 1 ? "One field needs your attention. It is marked in red." : `${v.count} fields need your attention. They are marked in red.`}</p></div>;
}

/* ------------------------------------------------------------ Friendly checks */

export const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const num = (n: number) => n.toLocaleString("en-US");
/**
 * Number boxes hold a number, or "" while they are empty. The forms keep their model types (a number) and let the box's "" through
 * with `asNum`, so that an emptied box stays empty and is reported as missing, instead of silently turning into 0.
 */
export const asNum = (v: number | ""): number => v as number;
/** A number that has not been typed yet (a new record): the box shows empty. */
export const NOT_TYPED = "" as unknown as number;

/**
 * A number box: "" (empty) or not a number -> "Please enter ...". Pass what the number is (`what`: "a limit", "a percentage") and the
 * allowed range; `whole` asks for a whole number, `above` for a value above (not at) `lo`, `decimals` for at most so many decimals.
 */
export function numberError(v: unknown, o: { what: string; lo?: number; hi?: number; whole?: boolean; above?: number; decimals?: number; unit?: string }): string | false {
  const u = !o.unit ? "" : o.unit === "%" ? "%" : ` ${o.unit}`;
  if (v === "" || v == null) return `Please enter ${o.what}.`;
  if (!isNum(v)) return `Please enter ${o.what} as a number.`;
  if (o.whole && !Number.isInteger(v)) return `Please enter a whole number, without decimals.`;
  if (o.decimals != null && Math.round(v * 10 ** o.decimals) !== v * 10 ** o.decimals) return `Please use at most ${o.decimals} decimal${o.decimals === 1 ? "" : "s"}.`;
  if (o.above != null && !(v > o.above)) return `Please enter a number above ${num(o.above)}${u}.`;
  if (o.lo != null && o.hi != null && (v < o.lo || v > o.hi)) return `Please enter a number between ${num(o.lo)}${u} and ${num(o.hi)}${u}.`;
  if (o.lo != null && v < o.lo) return `Please enter ${num(o.lo)}${u} or more.`;
  if (o.hi != null && v > o.hi) return `Please enter ${num(o.hi)}${u} or less.`;
  return false;
}
