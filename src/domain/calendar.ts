const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (year: number, monthIndex: number) => ({ year, monthIndex, name: `${MONTH_NAMES[monthIndex]} ${year}` });
const daysIn = (m: { year: number; monthIndex: number }) => new Date(Date.UTC(m.year, m.monthIndex + 1, 0)).getUTCDate();

/**
 * The monitored month. Days are 1..DIM. Day DIM+1 is the first day of the next month.
 * The demo data sets are December 2026. On the SQL snapshots the month follows the data: the month of the newest snapshot,
 * or the month of the date picked in As of (setMonth, called before the data is loaded). Both are live bindings.
 */
export let MONTH = monthOf(2026, 11);
export let DIM = daysIn(MONTH);
export function setMonth(year: number, monthIndex: number) {
  MONTH = monthOf(year, monthIndex);
  DIM = daysIn(MONTH);
}
/** The month of a yyyy-mm-dd date: [year, monthIndex]. */
export const monthOfIso = (s: string): [number, number] => [+s.slice(0, 4), +s.slice(5, 7) - 1];
/** Today (local date) as yyyy-mm-dd. */
export function todayIso(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const p2 = (n: number) => (n < 10 ? "0" : "") + n;

export function iso(day: number): string {
  const d = new Date(Date.UTC(MONTH.year, MONTH.monthIndex, day));
  return `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`;
}
export function fmtISO(s: string | null | undefined): string {
  if (!s) return "—";
  const a = s.split("-");
  return `${+a[2]} ${MON[+a[1] - 1]} ${a[0]}`;
}
export const fmtDay = (day: number) => fmtISO(iso(day));
export function shortDay(day: number): string {
  const a = iso(day).split("-");
  return `${+a[2]} ${MON[+a[1] - 1]}`;
}
/** Today (the user's local date) as a day number of the monitored month: 1 is the 1st; above DIM is a later month (iso() rolls over). */
export function todayDay(now: Date = new Date()): number {
  return Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(MONTH.year, MONTH.monthIndex, 1)) / 864e5) + 1;
}
export function isoToDay(s: string): number {
  const a = s.split("-");
  return Math.round((Date.UTC(+a[0], +a[1] - 1, +a[2]) - Date.UTC(MONTH.year, MONTH.monthIndex, 1)) / 864e5) + 1;
}
/** 0 = Sunday. */
export const weekday = (day: number) => new Date(Date.UTC(MONTH.year, MONTH.monthIndex, day)).getUTCDay();
export const pad = p2;
