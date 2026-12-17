/**
 * Synapse V7 replay checks against Bupa_Synapse_Full_Record_V1-V7 (sections 6 and 7).
 * Run: npx vite-node scripts/verify-v7.ts
 */
import { generateV7Feed, v7Prospects, v7Setup } from "../src/data/mock/v7Replay";
import { orderSpecialties } from "../src/domain/constants";
import { evaluate, ruleOnDay } from "../src/domain/engine/limits";
import { buildReadModel, ruleKey } from "../src/domain/engine/readModel";
import { assess, mix, planningModel, PRESETS, stockBySpecialty } from "../src/domain/engine/recovery";
import { filterLines, totals } from "../src/domain/engine/drill";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => { console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`); if (!ok) failed++; };
const near = (a: number | null | undefined, b: number, eps = 0.01) => a != null && Math.abs(a - b) <= eps;

const feed = generateV7Feed(), setup = v7Setup(), rm = buildReadModel(feed, setup);
const x = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "OPD_ER"))!;
const r = ruleOnDay(setup, "acc-bupa", "bu-ahj", "OPD_ER", 14)!;
const m = evaluate(x, r, 14, setup.general.forecastMethod);
const t = totals(filterLines(x, {}, 14), r.limit);
check("Day 14: 4,890 unique patients", m.N === 4890, String(m.N));
check("Day 14: 9,850 visits", t.visits === 9850, String(t.visits));
check("Day 14: charges 5,047,430", m.C === 5047430, String(m.C));
check("Day 14: current gap 157,430", near(m.loss, 157430), String(m.loss));
check("Forecast 10,828 patients", m.proj?.N === 10828, String(m.proj?.N));
check("Forecast charges 11,176,599.60", near(m.proj?.C, 11176599.6), m.proj?.C.toFixed(2));
check("Forecast gap 348,599.60", near((m.proj?.C || 0) - (m.proj?.N || 0) * 1000, 348599.6), ((m.proj?.C || 0) - (m.proj?.N || 0) * 1000).toFixed(2));

const specs = orderSpecialties(x.lines.map((l) => l.specialty));
const pm = planningModel(x, r, 14, m, 35, specs, setup.general.planning.capacityWeights);
const want: Record<string, [number, number, number | null]> = { ENT: [424.5, 249, 606], Dermatology: [512.87, 249, 716], Pediatrics: [570.04, 249, 811], Ophthalmology: [645.35, 228, 983], "Internal Medicine": [945.84, 311, 6437], Orthopedics: [1471.11, 311, null], Cardiology: [1663.67, 270, null], Neurology: [1930.12, 207, null] };
Object.entries(want).forEach(([sp, [avg, cap, need]]) => {
  const o = pm.options.find((q) => q.name === sp)!;
  check(`Specialty ${sp}: average ${avg}, capacity ${cap}, needed alone ${need ?? "none"}`, near(o.avg, avg, 0.006) && o.capacity === cap && o.need === need, `${o.avg.toFixed(2)} / ${o.capacity} / ${o.need}`);
});

const pros = v7Prospects(specs), stock = stockBySpecialty(pros, new Uint8Array(pros.length), -1);
const plans: [string, Record<string, number>, number, number, number, string][] = [
  ["System", Object.fromEntries(pm.plan.map((p) => [p.name, p.n])), 694, 2636, 140, "1.25"],
  ...PRESETS.map((p, i) => [p.name, mix(pm, stock, 25, p.f), [500, 706, 883][i], [2000, 2824, 3532][i], 0, ["0.00", "1.75", "91.75"][i]] as [string, Record<string, number>, number, number, number, string]),
];
plans.forEach(([name, tg, n, calls, short, prob]) => {
  const z = assess(pm, tg, stock, 25, 5, 400);
  check(`${name}: ${n} patients, ${calls} contacts, ${short} short, closure ${prob}%`, z.n === n && z.calls === calls && z.missing === short && (z.prob * 100).toFixed(2) === prob, `${z.n} / ${z.calls} / ${z.missing} / ${(z.prob * 100).toFixed(2)}%`);
});
const pinned = mix(pm, stock, 25, 1, { locks: { ENT: true }, current: { ENT: 400 } }), zl = assess(pm, pinned, stock, 25, 5, 400);
check("Lock ENT 400: 645 patients, 687 contacts short, 151 above capacity", zl.n === 645 && zl.missing === 687 && zl.overCapacity === 151, `${zl.n} / ${zl.missing} / ${zl.overCapacity}`);

console.log(failed ? `\n${failed} V7 check(s) failed` : "\nAll V7 checks passed");
process.exit(failed ? 1 : 0);
