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
import { unitResolver } from "../src/domain/engine/mapping";
import { buildReadModel, ruleKey, staySummaries } from "../src/domain/engine/readModel";
import { assess, mix, planningModel, stockBySpecialty } from "../src/domain/engine/recovery";
import { simulateExecution } from "../src/domain/engine/execution";
import { ALERT_LABEL, GROUP_LABEL } from "../src/domain/constants";
import { ILC_ROLE_NAMES, roleFromDataverseRoles } from "../src/domain/securityRoles";
import { permsFor } from "../src/domain/permissions";
import { buildSnapshotModel, detailCut, detailTotals, estimatePatients, detailValues, filterDetails, latestLoad, normalizeDataDate, resolveDetails, roundingTolerance, snapshotDateOn, SOURCE_BU } from "../src/domain/engine/snapshots";
import { createTestSnapshots, TEST_SNAPSHOT_GAP_DAY, TEST_SNAPSHOT_STALE_DAY } from "../src/data/mock/testSnapshots";
import { snapshotSetup } from "../src/data/mock/mockRepositories";
import { diagnosisSubscriptions, sliceFilter, snapshotLevelAlerts, snapshotLevelSubscriptions } from "../src/domain/engine/snapshotAlerts";
import type { AlertSubscription } from "../src/domain/types";
import { actionTypeFromDataverse, actionTypeToDataverse, isGuid } from "../src/data/dataverse/actionTypeMapping";
import { toNumber } from "../src/domain/engine/snapshots";
import { Ilc_actiontypesilc_ownerteam } from "../src/generated/models/Ilc_actiontypesModel";
import { TEAMS } from "../src/domain/constants";
import { baseSetup as seedSetupForTypes } from "../src/data/mock/seedSetup";
import { alertFromDataverse, alertIdOf, alertToDataverse, acknowledgementFromDataverse, acknowledgementToDataverse, actionFromDataverse, actionToDataverse, activityFromDataverse, activityToDataverse, parseActionName, ruleForAction, subscriptionFromDataverse, subscriptionToDataverse } from "../src/data/dataverse/opsMapping";
import { accountFromDataverse, accountToDataverse, choiceOfGroup, departmentFromDataverse, departmentToDataverse, groupFromChoice, limitRuleFromDataverse, limitRuleToDataverse } from "../src/data/dataverse/setupMapping";
import { DIM, iso } from "../src/domain/calendar";

let failed = 0;
const check = (name: string, ok: boolean, detail = "") => {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  — " + detail : ""}`);
  if (!ok) failed++;
};
const near = (a: number | null | undefined, b: number, eps = 0.005) => a != null && Math.abs(a - b) < eps;

/* ---------- Pure formulas ---------- */
check("OPD+ER average = charges ÷ unique patients", near(calculateOpdErAverage(12000, 10), 1200));
check("Data model 17 Dec example: OPD & ER 1,586,245 ÷ 1,635 = 970.18", near(calculateOpdErAverage(1586245, 1635), 970.18, 0.005));
{
  // Data model 17 Dec, answer 1: a charge without a unit counts in the unit where the patient slept that night.
  const night = (id: string, unitCode: string, day: number) => ({ id, visitId: "V1", patientId: "P1", accountCode: "A", buCode: "B", unitCode, day });
  const unitOf = unitResolver([night("N1", "INP-W1", 3), night("N2", "ICU-01", 4), night("N3", "ICU-01", 5)]);
  check("Unit fallback: the unit on the charge line wins", unitOf({ unitCode: "INP-W2", visitId: "V1", day: 4 }) === "INP-W2");
  check("Unit fallback: no unit → night stay of the same visit and day", unitOf({ unitCode: "", visitId: "V1", day: 3 }) === "INP-W1" && unitOf({ unitCode: "", visitId: "V1", day: 4 }) === "ICU-01");
  check("Unit fallback: discharge day → unit of the last night", unitOf({ unitCode: "", visitId: "V1", day: 6 }) === "ICU-01");
  check("Unit fallback: no night that day, not the discharge day → no unit (left out)", unitOf({ unitCode: "", visitId: "V1", day: 8 }) === "" && unitOf({ unitCode: "", visitId: "V9", day: 3 }) === "");
}
check("INP average example: 10,000 ÷ 4 nights = 2,500", near(calculateInpAverage(10000, 4), 2500));
check("ICU average example: 1,020,000 ÷ 150 nights = 6,800", near(calculateIcuAverage(1020000, 150), 6800));

/* ---------- Dataverse security roles → app role and permissions ---------- */
{
  const A = ILC_ROLE_NAMES.admin, U = ILC_ROLE_NAMES.analyst, V = ILC_ROLE_NAMES.viewer;
  check("Roles: exact names", A === "Insurance Limit Control - Admin" && U === "Insurance Limit Control - User" && V === "Insurance Limit Control - View Only");
  check("Roles: Admin + User → Admin", roleFromDataverseRoles([U, A]) === "admin");
  check("Roles: User + View Only → User", roleFromDataverseRoles([V, U]) === "analyst");
  check("Roles: View Only alone → View only", roleFromDataverseRoles([V, "Basic User"]) === "viewer");
  check("Roles: no Insurance Limit Control role → none", roleFromDataverseRoles(["System Administrator", "Basic User"]) === "none" && roleFromDataverseRoles([]) === "none");
  check("Roles: similar names do not match", roleFromDataverseRoles(["Insurance Limit Control - Admins", "Insurance Limit Control Admin", "ILC - Admin"]) === "none");
  check("Roles: spaces and case tolerated", roleFromDataverseRoles(["  insurance limit control -  view only "]) === "viewer");
  const pa = permsFor("admin"), pu = permsFor("analyst"), pv = permsFor("viewer"), pn = permsFor("none");
  const settings = ["rules", "subscriptions", "settings", "activity", "mapping"];
  check("Perms Admin: Monitor + Settings, every change", ["overview", "status", "drill", "alerts", ...settings].every((x) => pa.screens.includes(x as never)) && pa.editSetup && pa.ack && pa.createAction);
  check("Perms User: Monitor, acknowledge and actions, no Settings", ["overview", "status", "drill", "alerts"].every((x) => pu.screens.includes(x as never)) && !settings.some((x) => pu.screens.includes(x as never)) && !pu.editSetup && pu.ack && pu.createAction);
  check("Perms View only: Monitor read only, doctor rows", ["overview", "status", "drill", "alerts"].every((x) => pv.screens.includes(x as never)) && !settings.some((x) => pv.screens.includes(x as never)) && !pv.editSetup && !pv.ack && !pv.createAction && !pv.team && !pv.editPlan && !pv.approvePlan && !pv.closeMonth && !pv.doneTasks && !pv.requestNextMonth && !pv.flex && pv.cuts.includes("doc"));
  check("Perms View only: later-phase screens never", permsFor("viewer", true).screens.length === 4);
  check("Perms none: nothing", pn.screens.length === 0 && permsFor("none", true).screens.length === 0 && !pn.editSetup && !pn.ack && !pn.createAction && pn.tabs.length === 0);
  check("Perms: unknown role id is nothing", permsFor("someone").screens.length === 0 && !permsFor("someone").ack);
}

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

    /* ---------- SQL snapshots (Charge Per Unique Patient) ---------- */
    {
      check("DataDate: plain date kept", normalizeDataDate("2026-12-16") === "2026-12-16");
      check("DataDate: KSA midnight (21:00Z the day before) → intended date", normalizeDataDate("2026-12-15T21:00:00Z") === "2026-12-16");
      check("DataDate: UTC midnight kept", normalizeDataDate("2026-12-16T00:00:00Z") === "2026-12-16");
      check("DataDate: empty or invalid → null", normalizeDataDate("") === null && normalizeDataDate("not a date") === null);

      const snapRepo = createTestSnapshots(feed, s, ["Bupa"]);
      const summary = await snapRepo.loadSummary(iso(1), iso(DIM));
      const sset = snapshotSetup();
      const { model, info } = buildSnapshotModel(summary, sset);
      check("Snapshots: the older copy of the reloaded day is ignored", info.duplicates === 1, `${info.duplicates}`);
      check("Snapshot setup: Bupa is the only account, with rules for Bupa only", sset.accounts.map((a) => a.name).join() === "Bupa" && sset.rules.every((r) => r.accountId === "acc-bupa"));
      // Numbers from the host: Dataverse decimal and whole-number columns may arrive as text.
      check("Snapshots: numbers read whether Dataverse sends them as numbers or as text",
        toNumber(1091943) === 1091943 && toNumber("1091943.00") === 1091943 && toNumber("1,091,943") === 1091943 && toNumber(" 795 ") === 795 &&
        toNumber(null) === 0 && toNumber("abc") === 0 && toNumber("") === 0 && toNumber(NaN) === 0);

      // Action types: the prototype's types survive a round trip through the Dataverse columns.
      {
        const proto = seedSetupForTypes().actionTypes;
        const back = proto.map((t, i) => {
          const { record, dropped } = actionTypeToDataverse(t);
          const row = { ilc_actiontypeid: "00000000-0000-0000-0000-00000000000" + i, ...record, ilc_levels: record.ilc_levels.join(",") };
          return { t, r: actionTypeFromDataverse(row), dropped };
        });
        const same = back.every(({ t, r, dropped }) => r.name === t.name && r.owner === t.owner && r.direction === t.direction && r.dueDays === t.dueDays && r.active === t.active && r.segment === t.segment &&
          [...r.scope].sort().join() === t.scope.filter((k) => !dropped.includes(k)).sort().join());
        check("Action types: the 7 prototype types map to Dataverse and back (name, owner, direction, levels, due days, active, segment)", proto.length === 7 && same,
          JSON.stringify(back.filter(({ t, r }) => r.name !== t.name || r.owner !== t.owner).map(({ t }) => t.name)));
        check("Action types: Service is the only level Dataverse cannot hold yet", back.every(({ t, dropped }) => dropped.every((k) => k === "svc") && (t.scope.includes("svc") ? dropped.length === 1 : dropped.length === 0)));
        check("Action owners = the Dataverse Owner Team choices", TEAMS.join("|") === Object.values(Ilc_actiontypesilc_ownerteam).join("|") && proto.every((t) => TEAMS.includes(t.owner)), TEAMS.join("|"));
        let threw = false;
        try { actionTypeToDataverse({ ...proto[0], owner: "Nobody" }); } catch { threw = true; }
        check("Action types: an owner team that is not a Dataverse choice is refused", threw);
        const read = actionTypeFromDataverse({ ilc_actiontypeid: "x", ilc_name: " Review ", ilc_ownerteam: "100000005", ilc_direction: 100000002, ilc_levels: [100000000, 100000002], ilc_defaultduedays: "4", ilc_active: false });
        check("Action types: Dataverse values read as numbers or text", read.name === "Review" && read.owner === "Management" && read.direction === "Both" && read.scope.join() === "doc" && read.dueDays === 4 && read.active === false);
        check("Action types: a new type is created, an existing one updated", !isGuid("AT-08") && isGuid("f92cce14-87fa-f111-a2cd-00224882d001"));
      }
      check("Snapshots test copy: only Bupa rows", summary.every((r) => r.contractor === "Bupa") && summary.length > 0);
      check("Snapshots: no snapshot on the gap day", !info.snapshotDays.includes(TEST_SNAPSHOT_GAP_DAY) && info.maxDay === feed.maxDay, `max ${info.maxDay}`);
      check("Snapshots: every contractor and department mapped", info.unmapped.length === 0 && info.unsupported.length === 0, JSON.stringify(info.unmapped.map((u) => u.code)));
      check("Snapshots: data date for the gap day = the day before", snapshotDateOn(info, TEST_SNAPSHOT_GAP_DAY) === iso(TEST_SNAPSHOT_GAP_DAY - 1));

      // Independent count from the patient-level lines: Bupa OPD & ER, all business units together.
      const bupaLines = [...rm.idx.values()].filter((x) => x.accountId === "acc-bupa" && x.group === "OPD_ER").flatMap((x) => x.lines.filter((l) => !l.plan));
      const truth = (d: number) => {
        const ls = bupaLines.filter((l) => l.day <= d);
        return { N: new Set(ls.filter((l) => l.status === "active").map((l) => l.patientId)).size, C: ls.reduce((a, l) => a + l.amount, 0) };
      };
      const bx = model.idx.get(ruleKey("acc-bupa", SOURCE_BU.id, "OPD_ER"));
      const brule = ruleOnDay(sset, "acc-bupa", SOURCE_BU.id, "OPD_ER", 17)!;
      check("Snapshots: Bupa OPD & ER rule found for All business units", !!bx && !!brule);
      let bad: string[] = [];
      info.snapshotDays.forEach((d) => {
        const e = evaluate(bx, brule, d), t = truth(d);
        if (e.N !== t.N || Math.abs(e.C - t.C) > 0.01) bad.push(`day ${d}: ${e.N}/${e.C.toFixed(0)} vs ${t.N}/${t.C.toFixed(0)}`);
      });
      check("Snapshots: N and C equal the patient-level distinct count on every snapshot day", bad.length === 0, bad.slice(0, 3).join("; "));
      const st = evaluate(bx, brule, TEST_SNAPSHOT_STALE_DAY), stT = truth(TEST_SNAPSHOT_STALE_DAY);
      check("Snapshots: the reloaded day uses the latest load, not the older half copy", st.N === stT.N && near(st.C, stT.C, 0.01));
      const g0 = evaluate(bx, brule, TEST_SNAPSHOT_GAP_DAY - 1), g1 = evaluate(bx, brule, TEST_SNAPSHOT_GAP_DAY), g2 = evaluate(bx, brule, TEST_SNAPSHOT_GAP_DAY + 1);
      check("Snapshots: gap day lies between its neighbours (whole patients)", g1.N >= g0.N && g1.N <= g2.N && Number.isInteger(g1.N) && g1.C >= g0.C - 0.01 && g1.C <= g2.C + 0.01,
        `${g0.N}→${g1.N}→${g2.N}`);
      check("Snapshots: daily patient steps are whole numbers", bx!.newN.every((n) => Number.isInteger(n)));

      // Details: charges add up to the summary; averages only for a single source row.
      const det = await snapRepo.loadDetails(iso(17));
      const resolved = resolveDetails(det, sset);
      const bl = resolved.lines.filter((l) => l.accountId === "acc-bupa" && l.group === "OPD_ER");
      const dt = detailTotals(bl), e17 = evaluate(bx, brule, 17);
      check("Details: Bupa charges add up to the summary charge", Math.abs(dt.charge - e17.C) < 0.01, `${dt.charge.toFixed(0)} vs ${e17.C.toFixed(0)}`);
      check("Details: OPD + ER split adds up", Math.abs(dt.byVt.E + dt.byVt.R - dt.charge) < 0.01 && dt.byVt.R > 0 && dt.byVt.E > 0);
      check("Details: nothing unmapped", resolved.unmapped.length === 0, resolved.unmapped.map((u) => u.code).join(", "));
      check("Details: no snapshot on the gap day → no detail rows", (await snapRepo.loadDetails(iso(TEST_SNAPSHOT_GAP_DAY))).length === 0);
      const bySpec = detailCut(bl, "spec", brule.limit);
      check("Details: specialty cut charges sum to the total", Math.abs(bySpec.reduce((a, r) => a + r.charge, 0) - dt.charge) < 0.01);
      check("Details: multi-row groups use the estimated patients for average and over/under", bySpec.filter((r) => r.rows > 1).every((r) => !r.exact && r.est > 0 && r.est <= r.n && near(r.avg, r.charge / r.est) && near(r.contribution, r.charge - brule.limit * r.est, 0.01)));
      {
        const ln = (vt: "E" | "R", doc: string, svc: string, n: number) => ({ ...bl[0], vt, spec: "S", doc, svc, n, charge: 10 });
        const x = [ln("E", "A", "Examination", 10), ln("E", "A", "Blood count", 4), ln("E", "B", "Examination", 6), ln("E", "B", "Cannula", 6), ln("R", "A", "Examination", 3)];
        check("Details: patients estimated per doctor (most-patients service), doctors and departments added up", estimatePatients(x) === 19 && detailCut(x, "spec", 100)[0].est === 19 && detailCut(x, "spec", 100)[0].n === 29);
      }
      const bySvc = detailCut(filterDetails(bl, { spec: bySpec[0].v, doc: detailValues(filterDetails(bl, { spec: bySpec[0].v }), "doc")[0] }), "svc", brule.limit);
      const one = bySvc.find((r) => r.exact && r.n > 0);
      check("Details: single-row group average = charge ÷ unique patients", !!one && near(one.avg, one.charge / one.n) && near(one.contribution, one.charge - brule.limit * one.n, 0.01));

      // Specialty / doctor / service subscriptions on the snapshots (snapshotAlerts.ts).
      {
        const lset = { ...sset, general: { ...sset.general, levelMin: 10 } };
        const sub = (o: Partial<AlertSubscription>): AlertSubscription => ({ id: "SUB-T", type: "instant", accountId: "All", buId: "All", group: "All", scope: { doc: "DR-77" }, sendWhen: ["warning", "overLimit"], people: [], teamsLink: "", time: "", active: true, fromDay: 1, ...o });
        const line = (charge: number, n: number, svc = "SV-1") => ({ id: svc + charge, accountId: "acc-bupa", group: "OPD_ER" as const, vt: "E" as const, medicalDepartment: "Outpatient", spec: "Emergency", doc: "DR-77", svc, charge, n });
        // Limit 1,000: 900 Within → 960 Warning → 970 Warning → 1,050 Over limit → 980 Warning → 1,020 Over limit
        const days: [number, number][] = [[3, 9000], [5, 9600], [6, 9700], [9, 10500], [11, 9800], [14, 10200]];
        const dates = days.map(([d]) => iso(d));
        const byDate = new Map(days.map(([d, c]) => [iso(d), [line(c, 10)]]));
        const both = snapshotLevelAlerts(lset, [sub({})], new Map([["SUB-T", byDate]]), dates, 31, (v) => v);
        check("Level alerts on snapshots: one alert each time the doctor gets worse (Warning d5, Over limit d9, Over limit again d14)",
          both.map((a) => a.type + "@" + a.day).join() === "warning@5,overLimit@9,overLimit@14", both.map((a) => a.type + "@" + a.day).join());
        const overOnly = snapshotLevelAlerts(lset, [sub({ sendWhen: ["overLimit"] })], new Map([["SUB-T", byDate]]), dates, 31, (v) => v);
        check("Level alerts on snapshots: Send when Over limit only → no Warning alerts", overOnly.map((a) => a.type + "@" + a.day).join() === "overLimit@9,overLimit@14");
        check("Level alerts on snapshots: only up to the as-of day", snapshotLevelAlerts(lset, [sub({})], new Map([["SUB-T", byDate]]), dates, 8, (v) => v).length === 1);
        check("Level alerts on snapshots: from the day the subscription was added (its first status counts as getting worse)", snapshotLevelAlerts(lset, [sub({ fromDay: 10 })], new Map([["SUB-T", byDate]]), dates, 31, (v) => v).map((a) => a.type + "@" + a.day).join() === "warning@11,overLimit@14");
        // Several rows: patients estimated per doctor (most-patients service), the alert says so.
        const grouped = new Map([[iso(3), [line(6000, 10, "SV-1"), line(5000, 4, "SV-2")]]]);
        const g1 = snapshotLevelAlerts(lset, [sub({ scope: { spec: "Emergency" } })], new Map([["SUB-T", grouped]]), [iso(3)], 31, (v) => v);
        check("Level alerts on snapshots: several rows use the estimated patients (11,000 ÷ 10 → Over limit, marked ≈)", g1.length === 1 && g1[0].type === "overLimit" && g1[0].trigger.includes("≈ 1100.00") && g1[0].trigger.includes("estimated"), g1.map((a) => a.trigger).join());
        check("Level alerts on snapshots: fewer patients than the minimum → no status, no alert", snapshotLevelAlerts(lset, [sub({})], new Map([["SUB-T", new Map([[iso(3), [line(50000, 9)]]])]]), [iso(3)], 31, (v) => v).length === 0);
        const dx = sub({ id: "SUB-DX", scope: { dx: "J18" } });
        check("Level alerts on snapshots: a diagnosis subscription is not judged (no diagnosis in the source)", snapshotLevelSubscriptions([dx]).length === 0 && diagnosisSubscriptions([dx]).length === 1);
        check("Level alerts on snapshots: scope values become the source filter", JSON.stringify(sliceFilter({ spec: "Emergency", doc: "DR-123", svc: "SV-9" })) === JSON.stringify({ specialty: "Emergency", doctorKey: "123", serviceId: "9" }));
        // The test copy reads a slice for every snapshot date, the same rows as reading each date in full.
        const spec0 = det.find((r) => r.specialty)!.specialty;
        const slice = await snapRepo.loadDetailSlice(iso(1), iso(17), { specialty: spec0 });
        let full = 0;
        for (const d of [...new Set(summary.map((r) => r.dataDate))].filter((d) => d <= iso(17))) full += (await snapRepo.loadDetails(d)).filter((r) => r.specialty === spec0).length;
        check("Level alerts on snapshots: a slice holds every date's rows for that specialty", slice.length > 0 && slice.length === full && slice.every((r) => r.specialty === spec0) && new Set(slice.map((r) => r.dataDate)).size > 1, `${slice.length} vs ${full}`);
      }

      // Details are not unique on their values (seen in the real data): keep such rows; drop only an older load.
      const twin = (id: string, charge: number, createdOn: string) => ({ ...det[0], id, charge, createdOn });
      const loads = latestLoad([twin("a", 136, "2026-12-18T01:46:00Z"), twin("b", 340, "2026-12-18T01:47:00Z"), twin("old", 999, "2026-12-17T22:00:00Z")]);
      check("Details: rows with the same values in one load are all kept", loads.kept.map((r) => r.id).sort().join(",") === "a,b" && loads.duplicates === 1, loads.kept.map((r) => r.id).join(","));
      check("Details: rounding tolerance is half a unit per row", roundingTolerance(2971) === 1485.5 && roundingTolerance(0) === 1);

      // Unmapped contractor and a night-unit department are reported, not counted.
      const extra = [
        { ...summary[0], id: "X1", contractor: "Unknown Insurer", createdOn: "2026-12-30T10:00:00Z" },
        { ...summary[0], id: "X2", department: "ICU", createdOn: "2026-12-30T10:00:00Z" },
      ];
      const sset2 = snapshotSetup();
      sset2.departmentMappings = sset2.departmentMappings.concat([{ id: "DM-ICU", name: "ICU", dotcareCode: "ICU", limitGroup: "ICU", active: true }]);
      const m2 = buildSnapshotModel(summary.concat(extra), sset2).info;
      check("Snapshots: unmapped contractor is listed", m2.unmapped.some((u) => u.codeType === "Account" && u.code === "Unknown Insurer"));
      check("Snapshots: patient-night groups are left out and reported", m2.unsupported.some((u) => u.group === "ICU" && u.rows === 1));
    }

    // ---------- Real setup tables (Dataverse) ↔ app records ----------
    {
      check("Setup: limit group choices map both ways", groupFromChoice(100000000) === "OPD_ER" && groupFromChoice("100000001") === "INP" && groupFromChoice(100000002) === "ICU" && groupFromChoice(5) === null
        && (["OPD_ER", "INP", "ICU"] as const).every((g) => groupFromChoice(choiceOfGroup(g)) === g));
      const acc = accountFromDataverse({ accountid: "f92cce14-0000-0000-0000-000000000001", name: " Bupa ", ilc_dotcareaccountcode: " Bupa ", statecode: 0 });
      check("Setup: account reads name and Dotcare code", acc.name === "Bupa" && acc.dotcareCode === "Bupa" && acc.active);
      const accOut = accountToDataverse({ ...acc, dotcareCode: "  " });
      check("Setup: only the Dotcare code is written to the shared Account table; empty clears it", Object.keys(accOut).join() === "ilc_dotcareaccountcode" && accOut.ilc_dotcareaccountcode === null);
      const rule = { id: "r1", accountId: acc.id, buId: "All", group: "OPD_ER" as const, limit: 2500, amber: 80, red: 100, min: 10, rush: 30, from: "2026-12-01", to: "", status: "Active" as const };
      const out = limitRuleToDataverse(rule, "Bupa");
      check("Setup: limit rule writes the account lookup, group choice, All business units and a name", out["ilc_Account@odata.bind"] === `/accounts(${acc.id})` && out.ilc_limitgroup === 100000000 && out.ilc_businessunitcode === "All" && out.ilc_limitrulename === "Bupa · All business units · " + GROUP_LABEL.OPD_ER && out.ilc_effectiveto === null && out.statecode === 0);
      const back = limitRuleFromDataverse({ ilc_limitruleid: "r1", _ilc_account_value: acc.id, ilc_limitgroup: "100000000", ilc_businessunitcode: "all", ilc_limitamount: "2500.00", ilc_amberatpercent: "80", ilc_redatpercent: "100", ilc_minimumsample: "10", ilc_rushdaythresholdpercent: "30", ilc_effectivefrom: "2026-12-01T00:00:00Z", ilc_effectiveto: null, statecode: 0 });
      check("Setup: limit rule reads back the same (numbers sent as text, dates with a time)", !!back && JSON.stringify(back) === JSON.stringify(rule), JSON.stringify(back));
      check("Setup: an inactive rule and a rule with an unknown group", limitRuleFromDataverse({ ilc_limitgroup: 100000001, statecode: 1 })?.status === "Inactive" && limitRuleFromDataverse({ ilc_limitgroup: 7 }) === null);
      const dep = departmentFromDataverse({ ilc_departmentgroupid: "d1", ilc_dotcaredepartmentcode: " OPD & ER ", ilc_limitgroup: 100000000, statecode: 0 });
      check("Setup: department group reads the SQL department text as its code and name", !!dep && dep.dotcareCode === "OPD & ER" && dep.name === "OPD & ER" && dep.limitGroup === "OPD_ER" && dep.active);
      const depOut = departmentToDataverse({ ...dep!, active: false });
      check("Setup: department group writes code, group and Inactive", depOut.ilc_dotcaredepartmentcode === "OPD & ER" && depOut.ilc_limitgroup === 100000000 && depOut.statecode === 1 && depOut.statuscode === 2);
      check("Setup: a department group without a code is skipped", departmentFromDataverse({ ilc_limitgroup: 100000000 }) === null);
    }

    // ---------- Subscriptions, actions, acknowledgements, Activity log (Dataverse) ↔ app records ----------
    {
      const ACC = "1295b4c0-0ffb-f111-a2cd-00224882d001", U1 = "11111111-1111-1111-1111-111111111111";
      const sub = { id: "AS-1001", type: "instant" as const, accountId: ACC, buId: "All", group: "OPD_ER" as const, scope: { spec: "Orthopedics", svc: "s:123" }, sendWhen: ["overLimit" as const], people: [U1], teamsLink: "", time: "", active: true, fromDay: 18 };
      const out = subscriptionToDataverse(sub);
      check("Subscription: written with the account lookup, group, one Send when choice, service in the diagnosis column", out["ilc_Account@odata.bind"] === `/accounts(${ACC})` && out.ilc_limitgroup === 100000000 && out.ilc_sendwhen === 100000001 && out.ilc_diagnosiscode === "service:s:123" && out.ilc_type === 100000000 && out.ilc_sendtime === null);
      const back = subscriptionFromDataverse({ ...out, ilc_alertsubscriptionid: "row1", ilc_subscriptionid: "AS-1001", _ilc_account_value: ACC, statecode: 0, createdon: "2026-12-18T10:00:00Z" }, [U1], new Set([ACC]));
      check("Subscription: reads back the same", "sub" in back && JSON.stringify(back.sub) === JSON.stringify(sub), JSON.stringify(back));
      const all = subscriptionFromDataverse({ ilc_subscriptionid: "AS-2", ilc_type: 100000000, ilc_sendwhen: 100000000, statecode: 0 }, [], new Set());
      check("Subscription: empty account and group mean All; Warning means Warning and Over limit", "sub" in all && all.sub.accountId === "All" && all.sub.group === "All" && all.sub.buId === "All" && all.sub.sendWhen.join() === "warning,overLimit");
      const junk = subscriptionFromDataverse({ ilc_subscriptionid: "AS-1000", ilc_type: 100000000, _ilc_account_value: "acc-sample", ilc_businessunitcode: "asdasdasd" }, [], new Set([ACC]));
      check("Subscription: a row whose account has no Dotcare code is skipped with the reason", "skipped" in junk && junk.skipped.includes("AS-1000"));
      const sum = (t: string) => { const r = subscriptionFromDataverse({ ilc_subscriptionid: "AS-3", ilc_type: 100000001, ilc_sendtime: t, statecode: 1 }, [], new Set()); return "sub" in r ? r.sub : null; };
      check("Subscription: Daily summary before 12:00 is start of day, later is end of day", sum("07:30")?.type === "startOfDay" && sum("18:00")?.type === "endOfDay" && sum("18:00")?.active === false);

      const RULE = "efff4816-13fb-f111-a2cd-00224882d001", TYPE = "22222222-2222-2222-2222-222222222222";
      const rules = [{ id: RULE, accountId: ACC, buId: "All", group: "OPD_ER" as const, limit: 1500, amber: 80, red: 100, min: 10, rush: 30, from: "2026-12-01", to: "", status: "Active" as const }];
      const types = [{ ...seedSetupForTypes().actionTypes[0], id: TYPE, name: "Review high-charge doctors" }];
      const act = { id: "AC-007", alertId: "AL-x-W-17", accountId: ACC, buId: "bu-source", group: "OPD_ER" as const, type: "Review high-charge doctors", owner: "OPD Coordinators", scope: { spec: "Emergency", svc: "s:9" }, direction: "Decrease" as const, segment: "", assigned: "Dr. A | B", due: "2026-12-20", status: "In progress" as const, note: "Called", createdDay: 17, before: 2959, history: [] };
      check("Action: the rule is found by account and group (All business units)", ruleForAction(rules, act, "2026-12-17")?.id === RULE);
      const aw = actionToDataverse(act, RULE, TYPE);
      check("Action: written with both required lookups and the choices", aw["ilc_LimitRuleID@odata.bind"] === `/ilc_limitrules(${RULE})` && aw["ilc_ActionTypeID@odata.bind"] === `/ilc_actiontypes(${TYPE})` && aw.ilc_ownerteam === 100000002 && aw.ilc_direction === 100000001 && aw.ilc_status === 100000002 && aw.ilc_duedate === "2026-12-20");
      const ar = actionFromDataverse({ ...aw, ilc_actionid: "row9", _ilc_limitruleid_value: RULE, _ilc_actiontypeid_value: TYPE, createdon: "2026-12-17T09:00:00Z", ilc_duedate: "2026-12-20T00:00:00Z" }, rules, types as never);
      check("Action: reads back the same (alert, business unit, service and assigned kept in the name)", !!ar && JSON.stringify(ar.action) === JSON.stringify({ ...act, assigned: "Dr. A / B" }), JSON.stringify(ar?.action));
      check("Action: placeholder rows (no AC- number) are not read", parseActionName("Action 1") === null && actionFromDataverse({ ilc_actionname: "Action 1", _ilc_limitruleid_value: RULE }, rules, types as never) === null);

      const alert = { id: "AL-efff4816-13fb-f111-a2cd-00224882d001-O-17", type: "overLimit" as const, ruleId: RULE, accountId: ACC, buId: "bu-source", group: "OPD_ER" as const, day: 17, trigger: "Month to date: Warning → Over limit", util: 1.0234567, projUtil: null };
      const alw = alertToDataverse(alert, "2026-12-17");
      check("Alert: written with the alert id first, severity, date and trigger", alw.ilc_alertname.startsWith(alert.id + " | rule=" + RULE) && alw.ilc_severity === 100000001 && alw.ilc_alertdate === "2026-12-17" && alw.ilc_triggertext === alert.trigger);
      const ab = alertFromDataverse({ ...alw, ilc_alertdate: "2026-12-17T00:00:00Z" });
      check("Alert: reads back the same", JSON.stringify(ab) === JSON.stringify(alert), JSON.stringify(ab));
      const lvl = { ...alert, id: "AL-AS-1001-X-SOURCE-OE-12", type: "warning" as const, day: 12, subscriptionId: "AS-1001", scope: { spec: "Orthopedics", doc: "d:42" }, util: null };
      const lb = alertFromDataverse(alertToDataverse(lvl, "2026-12-12"));
      check("Alert: a level alert keeps its subscription and scope", JSON.stringify(lb) === JSON.stringify(lvl), JSON.stringify(lb));
      check("Alert: placeholder rows are not read", alertFromDataverse({ ilc_alertname: "Alert 1", ilc_severity: 100000000 }) === null && alertIdOf("Alert 1") === "");
      const ack = acknowledgementToDataverse("2026-12-18T08:00:00Z", U1);
      check("Acknowledgement: fills who and when on the alert's row", ack.ilc_ackon === "2026-12-18T08:00:00Z" && ack["ilc_AckBy@odata.bind"] === `/systemusers(${U1})`);
      const ackBack = acknowledgementFromDataverse({ ...alw, ...ack, _ilc_ackby_value: U1 }, (id) => (id === U1 ? "Mona" : "?"));
      check("Acknowledgement: read back by alert id with the person's name", ackBack?.alertId === alert.id && ackBack.ack.by === "Mona" && ackBack.ack.day === 18);
      check("Acknowledgement: rows that are not app alerts are skipped", acknowledgementFromDataverse({ ilc_alertname: "Alert 1", ilc_ackon: "2026-12-17T08:00:00Z" }, () => "") === null);

      const entry = { at: "18 Dec 20:44", day: 18, time: "20:44", user: "Mona", event: "Rule changed" as const, recordType: "Limit rule", record: "LR-01", field: "Limit", old: "15", new: "1500", note: "" };
      const lw = activityToDataverse(entry, "2026-12-18T20:44:00", U1);
      check("Activity log: a Change Log row named '<event> · <record>'", lw.ilc_changelogname === "Rule changed · LR-01" && lw.ilc_eventtype === "Rule changed" && lw.ilc_note === null);
      const lr = activityFromDataverse({ ...lw, _ilc_changedby_value: U1 }, (id) => (id === U1 ? "Mona" : "?"));
      check("Activity log: read back the same", !!lr && lr.event === "Rule changed" && lr.record === "LR-01" && lr.old === "15" && lr.new === "1500" && lr.user === "Mona" && lr.day === 18 && lr.time === "20:44", JSON.stringify(lr));
      check("Activity log: placeholder rows (not an app event) are skipped", activityFromDataverse({ ilc_changelogname: "Change 1", ilc_tablename: "Account" }, () => "") === null);
    }

    // ---------- The "empty" data set (what the real one starts with): no sample data ----------
    {
      const emptyDef = SCENARIOS.find((x) => x.id === "empty")!;
      const er = createMockRepositories(emptyDef);
      const es = await er.setup.load();
      const ppl = await er.reference.listPeople();
      check("Empty data set: no sample accounts, rules, mappings, subscriptions, action types or people",
        !!emptyDef && [es.accounts, es.rules, es.departmentMappings, es.buMappings, es.careUnits, es.subscriptions, es.actionTypes].every((x) => x.length === 0) && ppl.length === 0);
    }

    console.log(failed ? `\n${failed} check(s) failed` : "\nAll checks passed");
    process.exit(failed ? 1 : 0);
  });
}
