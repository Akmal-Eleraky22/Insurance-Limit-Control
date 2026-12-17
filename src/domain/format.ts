/** Display formatting. Every formatter returns "—" for null, undefined, NaN or Infinity. */
const ok = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const loc = (v: number, d: number) => Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = (v: number) => (v < 0 ? "−" : "");

export const int = (v: number | null | undefined) => (ok(v) ? sgn(Math.round(v)) + loc(Math.round(v), 0) : "—");
export const sar = (v: number | null | undefined) => (ok(v) ? sgn(Math.round(v)) + "SAR " + loc(Math.round(v), 0) : "—");
export const avg = (v: number | null | undefined) => (ok(v) ? sgn(v) + loc(v, 2) : "—");
export const pct = (v: number | null | undefined, d = 1) => (ok(v) ? (v * 100).toFixed(d) + "%" : "—");
export const signed = (v: number | null | undefined) => (ok(v) ? (Math.round(v) > 0 ? "+" : "") + int(v) : "—");
export const compact = (v: number | null | undefined) => {
  if (!ok(v)) return "—";
  const a = Math.abs(v);
  if (a >= 1e6) return sgn(v) + (a / 1e6).toFixed(2) + "M";
  if (a >= 1e4) return sgn(v) + (a / 1e3).toFixed(0) + "k";
  return int(v);
};
export const stamp = () =>
  new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const isFiniteNumber = ok;
