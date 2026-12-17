/**
 * Calculation checks for the confirmed business rules. Run: npm run test:calc
 * Exits with code 1 if any check fails.
 */
import { generateDemoFeed } from "../src/data/mock/generator";
import { createMockRepositories } from "../src/data/mock/mockRepositories";
import { SCENARIOS } from "../src/data/mock/scenarios";
import { MOCK_BUSINESS_UNITS } from "../src/data/mock/seedSetup";
import { STATUS_LABEL } from "../src/domain/constants";
import { teachingInpIcu, teachingOpdEr } from "../src/data/mock/teaching";
import { operationalAlerts, peopleFor, subscriptionsFor } from "../src/domain/engine/alerts";
import { scheduledMessages } from "../src/domain/engine/summaries";
import { MOCK_PEOPLE } from "../src/data/mock/seedSetup";
import { mkRule } from "../src/data/mock/seedSetup";
import { filterLines, totals } from "../src/domain/engine/drill";
import { evaluate, ruleOnDay, calculateInpAverage, calculateIcuAverage, calculateOpdErAverage } from "../src/domain/engine/limits";
import { buildCodeRegistryForTest, validateDotcareCode, unmappedCheck } from "./testHelpers";
import { buildReadModel, ruleKey, staySummaries } from "../src/domain/engine/readModel";
import { assess, mix, planningModel, stockBySpecialty } from "../src/domain/engine/recovery";
import { simulateExecution } from "../src/domain/engine/execution";
import { ALERT_LABEL, GROUP_LABEL } from "../src/domain/constants";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failed++;
};
const near = (a: number | null | undefined, b: number, eps = 0.005) => a != null && Math.abs(a - b) < eps;

/* ---------- Pure formulas ---------- */
check("OPD+ER average = charges ÷ unique patients", near(calculateOpdErAverage(12000, 10), 1200));
check("INP average example: 10,000 ÷ 4 nights = 2,500", near(calculateInpAverage(10000, 4), 2500));
check("ICU average example: 1,020,000 ÷ 150 nights = 6,800", near(calculateIcuAverage(1020000, 150), 6800));

/* ---------- T1: OPD & ER shared limit ---------- */
{
  const { feed, setup } = teachingOpdEr();
  const rm = buildReadModel(feed, setup);
  const x = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "OPD_ER"))!;
  const r = ruleOnDay(setup, "acc-bupa", "bu-ahj", "OPD_ER", 5)!;
  const m = evaluate(x, r, 5);
  const t = totals(filterLines(x, {}, 5), r.limit);
  const p001 = x.lines.filter((l) => l.patientId === "P-001");
  check("T1: P-001 has OPD exam, follow-up and ER lines", new Set(p001.map((l) => l.vt)).size === 3);
  check("T1: P-001 counted once (15 unique patients, 17 visits)", m.N === 15 && t.visits === 17, `N=${m.N}, visits=${t.visits}`);
  check("T1: patients seen in both OPD and ER = 1", t.bothOpdEr === 1, `both=${t.bothOpdEr}`);
  const charge = feed.lines.filter((l) => l.accountCode === "ACC-BUPA").reduce((a, l) => a + l.amount, 0);
  check("T1: Bupa average = all OPD+ER charges ÷ unique patients", near(m.avg, charge / 15), `avg=${m.avg?.toFixed(2)}`);
  check("T1: Bupa above its 1,000 limit (Over limit)", m.status === "red", m.status);
  const tw = evaluate(rm.idx.get(ruleKey("acc-tawn", "bu-ahj", "OPD_ER")), ruleOnDay(setup, "acc-tawn", "bu-ahj", "OPD_ER", 5)!, 5);
  check("T1: Tawuniya below its 1,100 limit (Green)", tw.status === "green", `avg=${tw.avg?.toFixed(2)} status=${tw.status}`);
}

/* ---------- T2: INP and ICU, patient-nights ---------- */
{
  const { feed, setup } = teachingInpIcu();
  const rm = buildReadModel(feed, setup);
  const inp = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "INP"))!, icu = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "ICU"))!;
  const mi = evaluate(inp, ruleOnDay(setup, "acc-bupa", "bu-ahj", "INP", 10)!, 10);
  const mc = evaluate(icu, ruleOnDay(setup, "acc-bupa", "bu-ahj", "ICU", 10)!, 10);
  const pa = staySummaries(inp, 10).find((s) => s.patientId === "P-A")!;
  check("T2: P-A 10,000 over 4 nights = 2,500 per night", pa.nights === 4 && pa.charge === 10000 && near(pa.charge / pa.nights, 2500));
  check("T2: INP = 34,000 ÷ 9 patient-nights, below 5,000 (Green)", mi.N === 9 && mi.C === 34000 && mi.status === "green", `N=${mi.N} C=${mi.C} avg=${mi.avg?.toFixed(2)}`);
  check("T2: ICU = 1,020,000 ÷ 150 patient-nights = 6,800, above 6,500 (Over limit)", mc.N === 150 && mc.C === 1020000 && near(mc.avg, 6800) && mc.status === "red", `N=${mc.N} C=${mc.C}`);
  const mi12 = evaluate(inp, ruleOnDay(setup, "acc-bupa", "bu-ahj", "INP", 12)!, 12), mc12 = evaluate(icu, ruleOnDay(setup, "acc-bupa", "bu-ahj", "ICU", 12)!, 12);
  check("T2: P-D's INP nights count in INP only (unit on the line)", mi12.N === 11 && mi12.C === 38000 && mc12.N === 150 && mc12.C === 1020000);
}

/* ---------- Demo: Dotcare mapping ---------- */
{
  const feed = generateDemoFeed();
  const setup = createMockRepositories(SCENARIOS[0]);
  setup.setup.load().then(async (s) => {
    const reg = buildCodeRegistryForTest(s);
    const dup = validateDotcareCode("ACC-BUPA", "Account", reg, null);
    check("Mapping: duplicate Dotcare code is rejected", dup.errors.length > 0 && !!dup.duplicateOf, dup.errors[0]);
    const dupCross = validateDotcareCode("OPD", "Care unit", reg, null);
    check("Mapping: code used by another type is rejected (global uniqueness)", dupCross.errors.length > 0);
    const space = validateDotcareCode("ICU-03 ", "Care unit", reg, null);
    check("Mapping: code is never trimmed (trailing space rejected)", space.errors.length > 0);
    const fresh = validateDotcareCode("ICU-03", "Care unit", reg, null);
    check("Mapping: new code accepted", fresh.errors.length === 0);
    const um = unmappedCheck(feed, s, 17);
    const disabled = unmappedCheck(feed, { ...s, accounts: s.accounts.map(a => a.dotcareCode === "ACC-BUPA" ? { ...a, active: false } : a) }, 17);
    check("Disabled account codes surface in daily validation", disabled.codes.some(u => u.code === "ACC-BUPA"));
    const codes = um.codes.map((c) => c.codeType + ":" + c.code);
    check("Unmapped check day 17 includes CARD-OPD-17 and ICU-03", codes.includes("Care unit:CARD-OPD-17") && codes.includes("Care unit:ICU-03"), codes.join(", "));

    /* ---------- Demo: calibration table ---------- */
    const rm = buildReadModel(feed, s);
    const name = (id: string) => s.accounts.find((a) => a.id === id)?.name;
    for (const day of [17, 31]) {
      console.log(`\nDay ${day}`);
      s.rules.filter((r) => r.to === "").forEach((r) => {
        const m = evaluate(rm.idx.get(ruleKey(r.accountId, r.buId, r.group)), r, day);
        console.log(`  ${(name(r.accountId) + " " + r.buId + " " + GROUP_LABEL[r.group]).padEnd(28)} N=${String(m.N).padStart(6)} avg=${(m.avg ?? 0).toFixed(1).padStart(8)} util=${((m.util ?? 0) * 100).toFixed(1).padStart(6)}% ${m.status.padEnd(6)} proj=${m.projStatus.padEnd(6)} projUtil=${((m.proj?.util ?? 0) * 100).toFixed(1)}%`);
      });
    }
    const x = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "OPD_ER"))!;
    const both = totals(filterLines(x, {}, 17), 1000).bothOpdEr;
    check("Demo: some patients visit both OPD and ER (counted once)", both > 0, `${both} patients`);
    check("Demo: P-20001 counted once in Bupa AHJ OPD & ER", Object.keys(x.first).filter((u) => u === "P-20001").length === 1 && x.lines.filter((l) => l.patientId === "P-20001").length === 5);
    const inp = rm.idx.get(ruleKey("acc-bupa", "bu-ahj", "INP"))!;
    const p2 = staySummaries(inp, 31).find((q) => q.patientId === "P-20002")!;
    check("Demo: P-20002 INP 10,000 over 4 nights", p2.nights === 4 && p2.charge === 10000, `${p2.nights} nights, ${p2.charge}`);
    const al = operationalAlerts(s, MOCK_BUSINESS_UNITS, (k) => rm.idx.get(k), 17);
    const types = new Set(al.map((a) => a.type));
    check("Demo: all four alert types occur by day 17", types.size === 4, [...types].map((t) => ALERT_LABEL[t]).join(", "));

    /* ---------- Alert subscriptions (Phase 1 changes B4b) ---------- */
    const eo = al.find((a) => a.type === "expectedOverLimit")!, ew = al.find((a) => a.type === "expectedWarning")!;
    const to = (a: typeof eo) => subscriptionsFor(s.subscriptions, a).map((q) => q.id).sort().join(",");
    check("Subscriptions: Over limit only (SB-04) also gets Expected over limit", to(eo).includes("SB-04"), to(eo));
    check("Subscriptions: Over limit only (SB-04) does not get Expected warning", !to(ew).includes("SB-04"), to(ew));
    check("Subscriptions: BU-scoped subscription only gets its BU", subscriptionsFor(s.subscriptions, { ...eo, buId: "bu-2" }).every((q) => q.id !== "SB-02"));
    check("Subscriptions: summaries never receive alerts", al.every((a) => subscriptionsFor(s.subscriptions, a).every((q) => q.type === "instant")));
    const doc = { ...s.subscriptions[0], people: MOCK_PEOPLE.map((q) => q.id) };
    check("Doctor level: only Insurance team and OPD Coordinators receive it", peopleFor(doc, MOCK_PEOPLE, true).every((q) => q.role === "admin" || q.role === "analyst" || q.role === "coord") && peopleFor(doc, MOCK_PEOPLE, false).length === MOCK_PEOPLE.length);
    const sm = scheduledMessages({ setup: s, bus: MOCK_BUSINESS_UNITS, people: MOCK_PEOPLE, indexOf: (k) => rm.idx.get(k), alerts: al, actions: [], acks: {}, unmappedFirstSeen: [], accountName: (q) => q, buName: (q) => q }, 17);
    check("Summaries: one Start-of-day and one End-of-day message per day (messages, not alerts)", sm.activity.length === 34 && sm.activity.every((q) => q.event === "Message sent"), String(sm.activity.length));
    check("Summaries and alerts use the agreed words", sm.contents.every((q) => !/\b(Green|Amber|Red|Utilization|Headroom|Ceiling)\b/.test(q.lines.join(" "))) && al.every((a) => !/\b(Green|Amber|Red|Utilization)\b/.test(a.trigger)));
    check("Status words: Within limit / Warning / Over limit", STATUS_LABEL.green === "Within limit" && STATUS_LABEL.amber === "Warning" && STATUS_LABEL.red === "Over limit");

    /* ---------- Rule for all business units ---------- */
    const s2 = { ...s, rules: [mkRule(90, "acc-bupa", "All", "INP", 4000), mkRule(91, "acc-bupa", "bu-ahj", "INP", 5000)] };
    check("All-BU rule applies where no BU rule exists", ruleOnDay(s2, "acc-bupa", "bu-2", "INP", 17)?.id === "LR-90");
    check("A BU rule wins over an All-BU rule", ruleOnDay(s2, "acc-bupa", "bu-ahj", "INP", 17)?.id === "LR-91");

    /* ---------- Recovery planning on Bupa AHJ ---------- */
    const r = ruleOnDay(s, "acc-bupa", "bu-ahj", "OPD_ER", 17)!;
    const ev = evaluate(x, r, 17);
    const specs = [...new Set(x.lines.map((l) => l.specialty))].sort();
    const pm = planningModel(x, r, 17, ev, 35, specs);
    const pros = await setup.planning.loadProspects(x.key, specs);
    const stock = stockBySpecialty(pros, new Uint8Array(pros.length), -1);
    const t = mix(pm, stock, 25, 1);
    const z = assess(pm, t, stock, 25, 5, 400);
    console.log(`\nPlanning Bupa AHJ day 17: gap=${pm.gap.toFixed(0)} plan=${pm.plan.map((p) => p.name + ":" + p.n).join(", ")} balanced n=${z.n} remaining=${z.remaining.toFixed(0)} prob=${(z.prob * 100).toFixed(1)}% cost=${z.cost}`);
    check("Planning: forecast gap is positive for the Over limit rule", pm.gap > 0);
    const ex = simulateExecution([{ no: 1, day: 17, by: "test", targets: t, gap: pm.gap, forecastCharge: pm.forecastC, suggested: 0, count: z.n, price: 5, rate: 25, gross: z.gross, segment: -1,
      specs: Object.fromEntries(pm.options.map((o) => [o.name, { net: o.net, slotRate: o.capacity / pm.left, avg: o.avg }])) }], pros, 31);
    console.log(`Execution to day 31: attendees=${ex.attendees.length} committed left=${JSON.stringify(ex.committed)}`);
    check("Execution: attendees never exceed approved targets", ex.attendees.length <= z.n);

    console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
    process.exit(failed ? 1 : 0);
  });
}
