/**
 * What the Activity log says about a new action: where it was chosen (account, business unit, limit group, specialty, doctor,
 * diagnosis, service), what was decided (direction, segment, who, due date) and how the row stood (patients, charge, average,
 * over / under). Kept as one line of "Label: value" pairs in the Note column (one line is safe in any Dataverse text column),
 * and read back by the Activity log to show each pair on its own.
 */
import type { Action, ActionFigures, ScopeField } from "../types";
import { fmtISO } from "../calendar";
import { FIELD, GROUP_LABEL, valName } from "../constants";
import { avg, int, signed } from "../format";

/** Between two pairs. Not " · ": a value can hold that ("Emergency › Dr. Zeyad · 12"). */
const SEP = " | ";

type Described = Pick<Action, "alertId" | "accountId" | "buId" | "group" | "scope" | "direction" | "segment" | "assigned" | "due">;

export function actionLogNote(a: Described, figures: ActionFigures | undefined, names: { account: (id: string) => string; bu: (id: string) => string }, extra: [string, string][] = []): string {
  const pairs: [string, string][] = [
    ["Account", names.account(a.accountId)],
    ["Business unit", names.bu(a.buId)],
    ["Limit group", GROUP_LABEL[a.group]],
  ];
  (["spec", "doc", "dx", "svc"] as ScopeField[]).forEach((k) => {
    const v = a.scope[k];
    if (v !== undefined && v !== "") pairs.push([FIELD[k], valName(v)]);
  });
  if (a.direction) pairs.push(["Direction", a.direction]);
  if (a.segment) pairs.push(["Patient segment", a.segment]);
  pairs.push(["Assigned to", a.assigned || "Nobody yet"]);
  if (a.due) pairs.push(["Due", fmtISO(a.due)]);
  if (figures) {
    if (figures.patients != null) pairs.push(["Patients", int(figures.patients)]);
    if (figures.charge != null) pairs.push(["Charge (SAR)", int(figures.charge)]);
    if (figures.average != null) pairs.push(["Average", avg(figures.average)]);
    if (figures.overUnder != null) pairs.push(["Over / under (SAR)", signed(figures.overUnder)]);
  }
  if (a.alertId) pairs.push(["From alert", a.alertId]);
  return pairs.concat(extra).filter(([, v]) => v !== "").map(([k, v]) => `${k}: ${v}`).join(SEP);
}

/** The pairs of a note written by `actionLogNote`; null for any other note (it is then shown as plain text). */
export function parseActionNote(note: string): { label: string; value: string }[] | null {
  if (!note.startsWith("Account: ")) return null;
  const out = note.split(SEP).map((p) => { const i = p.indexOf(": "); return i > 0 ? { label: p.slice(0, i), value: p.slice(i + 2) } : null; });
  // "Sent in" (the batch name) was written on the first rows and is no longer shown.
  return out.every(Boolean) ? (out as { label: string; value: string }[]).filter((p) => p.label !== "Sent in") : null;
}
