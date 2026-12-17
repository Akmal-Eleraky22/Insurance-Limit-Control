/**
 * Learning and reconciliation (Synapse V7 "Learning"):
 *   Actual headroom   = Σ (L − attendee charge)
 *   Avoided exposure  = month-to-date gap without plan attendees − actual month-to-date gap
 *   Net benefit       = avoided exposure − outreach cost (cost = price of each contacted prospect)
 *   Conversion        = eligible unique attendees ÷ contacted
 *   Claims error      = |forecast at approval − final charge excluding attendees of that and later versions| ÷ that final charge (at close)
 */
import { DIM } from "../calendar";
import { PROSPECT_SEGMENTS } from "../constants";
import type { PlanVersion, Prospect } from "../types";
import type { ExecutionResult } from "./execution";
import type { Evaluation } from "./limits";
import type { RuleIndex } from "./readModel";

export function learning(exec: ExecutionResult, prospects: Prospect[], versions: PlanVersion[], ev: Evaluation, x: RuleIndex | undefined, L: number, asof: number) {
  const att = exec.attendees;
  const headroom = att.reduce((a, r) => a + (L - r.amount), 0);
  let contacted = 0, cost = 0;
  for (let i = 0; i < exec.stage.length; i++) if (exec.stage[i] >= 2) { contacted++; cost += exec.priceOf[i]; }
  let baseN = 0, baseC = 0;
  if (x) {
    for (let d = 1; d <= asof; d++) baseN += x.newNB[d];
    x.lines.forEach((l) => { if (!l.plan && l.day <= asof) baseC += l.amount; });
  }
  const baseGap = Math.max(0, baseC - baseN * L);
  const actualGap = ev.loss || 0;
  const avoided = baseGap - actualGap;
  const closed = asof >= DIM;
  const rows = versions.filter((v) => v.day <= asof).map((v) => {
    const mine = att.filter((a) => a.version === v.no);
    const later = att.filter((a) => a.version >= v.no).reduce((a, r) => a + r.amount, 0);
    const adj = ev.C - later;
    return {
      no: v.no, day: v.day, by: v.by, suggested: v.suggested, target: v.count, assigned: exec.assignedByVersion[v.no] || 0, achieved: mine.length,
      planned: v.gross, actual: mine.reduce((a, r) => a + (L - r.amount), 0), claimsError: closed && adj > 0 ? Math.abs(v.forecastCharge - adj) / adj : null,
    };
  });
  const segments = PROSPECT_SEGMENTS.map((name, g) => {
    let c = 0;
    for (let i = 0; i < exec.stage.length; i++) if (prospects[i].segment === g && exec.stage[i] >= 2) c++;
    const e = att.filter((a) => prospects[a.index].segment === g);
    return { name, contacted: c, eligible: e.length, conversion: c ? e.length / c : null, headroom: e.reduce((a, r) => a + (L - r.amount), 0) };
  });
  return { attendees: att.length, headroom, contacted, cost, avoided, net: avoided - cost, conversion: contacted ? att.length / contacted : null, rows, segments, closed, baseGap, actualGap };
}
