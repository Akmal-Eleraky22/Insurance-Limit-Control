# Session handover: Insurance Limit Control (updated 18 Dec 2026)

Paste this file into a new session, or point the session at it, to continue the work. Then read `README.md`, `docs/DATAVERSE-READINESS.md` and `docs/IMPLEMENTATION-AUDIT.md`.

## What this is

A Power Apps **Code App** (React 18, Vite 5, TypeScript strict, single-file build) for the Power Platform solution **Insurance Limit Control**.

- **Environment:** "DT New", id `9ce6fb09-5b63-e9f4-9185-b707b4b3425e`, at `https://org319b4ea9.crm4.dynamics.com/`. All values are in `src/config/environment.ts`.
- **Path:** Code App first, then Dataverse integration, then a web resource later. Do not convert it to a web resource yet.
- **Data:** the app reads data through repository interfaces (`src/data/repositories.ts`). Dataverse replaces the mock data table by table (`src/config/dataSources.ts`, `src/config/dataverseTables.ts`).
- **Connected to Dataverse** (generated services in `src/generated`, repositories in `src/data/dataverse`):
  - Charge Per Unique Patient `ilc_chargeperuniquepatient` (summary) and Details `ilc_chargeperuniquepatientdetails`
  - Business Unit `businessunit`; User `systemuser` and Team `team` (for security roles)
  - Setup (18 Dec): `account`, `ilc_limitrule`, `ilc_alertsubscription`, `ilc_subscriptionrecipient`, `ilc_actiontype`, `ilc_generalsetting`, `ilc_departmentgroup`; the people picker reads enabled `systemuser` rows (read only)
  - Operations (18 Dec): `ilc_dailystatus`, `ilc_alert`, `ilc_action`, `ilc_changelog`
- **Live only in the host, only for the "SQL snapshots" data set.** Everywhere else (npm run dev, e2e, demo, teaching, V7) the mock is used (`liveSetup()` in `src/data/index.ts`).
- **Still mock or session only:** BU code mappings, care units, the default view, forecast method, patient reference and planning, reschedule items, next-month requests, notifications and month close. There is no table for them.
- **Subscription recipients (18 Dec):** `ilc_subscriptionrecipient` is connected (one row per person per subscription: lookups to Alert subscription and User). The many-to-many with users is not used. A save deletes only the rows of people the admin removed and creates only the people the admin added, comparing the people at open, the people chosen and the rows stored at that moment. Details in `docs/DATAVERSE-READINESS.md` › Subscription recipients.
- **No invented names:** do not invent logical names for tables that are still being created.

**GitHub:** https://github.com/MaryamEzat/Insurance-Limit-Control, branch `main`.

- Commits use the author "Maryam Ezat" `MaryamEzat@users.noreply.github.com`, set in this repository's git config only.
- Commit or push only when the product owner asks.
- `docs/DATAVERSE-SOLUTION-REVIEW.md` contains internal Dataflow ids. It stays on the product owner's machine only (`.gitignore`) and is not on GitHub.

## Confirmed business rules (override older documents)

- **OPD + ER share one limit.** Average = OPD + ER charges this month ÷ unique patients across OPD and ER. A patient seen in both, or seen many times, counts once.
- **INP and ICU have their own limits:** charges ÷ patient-nights for each unit. A charge belongs to the unit code on its line (from Dotcare), never to a unit chosen by amount.
  - A charge without a unit code goes to the unit where the patient spent that night on the same visit.
  - A charge on the discharge day goes to the last night's unit.
- **Limits are configuration** (Limit rules), never written into the code. The limit group decides whether a rule counts patients or patient-nights; there is no metric column.
- **Amounts are SAR** (confirmed 18 Dec).
- **Four alert types:** Warning and Over limit (month to date); Expected warning and Expected over limit (forecast).
  - Warning from 95%, Over limit from 100%, with at least 50 patients or nights.
  - Every alert stays open until someone acknowledges it.
- **Start-of-day and End-of-day summaries** are scheduled messages, not alerts. They are not counted, ranked or acknowledged.
- **Dotcare codes** match exactly, are unique across Setup and are never generated. A daily check lists incoming codes that match nothing.
- **Phase 1 limits:**
  - No Contact Center patient-account lookup.
  - Messages never carry patient details.
  - Doctor-level data is for the Insurance team and OPD Coordinators only.

## Decisions taken with the product owner

1. **UI follows the Talent Acquisition design family**, measured from the real TA build:
   - Urbanist font, primary colour `#126e5c`, glass panels;
   - 232 px side navigation with group rows and indented children; the burger button hides the panel; a horizontal strip at 1100 px and below;
   - TA dialogs with an 8 px brand-colour top edge.

   The old Synapse rail is not used. The Phase 1 guide's own tokens (Inter, `#2F6A52`) were not applied, because its Part A4 says "keep the current look".
2. **The Phase 1 build guide is applied** (*Insurance Limit Control – Phase 1 changes: detailed UI & UX build guide*, 17 Dec 2026, on SharePoint as `power-app-changes-for-developer.md`). B1–B11 are done; **Part C (L1–L9) is not built yet**.
3. **Later-phase screens are hidden.** Their code is kept and shows only with Test tools: Patients, Drivers, Portfolio, Month close, Decision flow, Recovery scenarios, Action center, Opportunities, Execution, Learning, Advisor, Integrations, and Reschedule list / Contact Center tasks.
4. **Alert subscriptions model** (guide B4b): one list of Instant alert, Start-of-day and End-of-day subscriptions. Each subscription has:
   - a scope: account, BU, group, specialty, doctor, diagnosis;
   - Send when: ONE alert type (Warning, Over limit, Expected warning or Expected over limit). Several types need several subscriptions;
   - people, Teams link, send time, Active.
5. **Test tools menu** (data set, role, Reset, Run to close, show later phases).
6. **The Visits KPI card is removed** from the figures strip on Limit status and Drill-down.
7. **SQL snapshots are the data source** (18 Dec): see below.
8. **Security roles exist but enforcement is off** until go-live, because several developers share the app (18 Dec): see below.
9. **17 Dec data model applied to the app** (18 Dec). The Dataverse changes it implies wait for the product owner's approval: see the list below.
10. **Bupa is the only real account** (18 Dec): see below.
11. **INP and ICU have no data source yet.** On the SQL snapshots they show "No data source yet" (`noSource` in the store) on Overview, Limit status and Drill-down.
12. **Drill-down Alert popup** (18 Dec): the Alert button on a drill-down row opens a short popup, "Put an alert on <row>", not the full subscription form. It shows the safety note, the scope, and the row's month-to-date status ("Now: Above limit, average 1,607.50 against the limit of 1,000.00"). **Alert when the average is** offers only Warning and Over limit, because level alerts follow the month-to-date status. **Send to** is a group by app role (Insurance team = Admin and User roles; OPD Coordinators of the BU; Contact Center lead; Management; doctor-level rows offer the first two only), written as one recipient row per person when it is saved, so later role changes do not update it. A Teams link is optional. Individual people and the other two alert types stay in Settings › Alert subscriptions.

## Where things are

| Area | Files |
|---|---|
| Calculations (pure) | `src/domain/engine/`: `readModel.ts` (counting), `limits.ts` (figures, status, forecast), `alerts.ts` (alerts, subscription delivery), `summaries.ts`, `mapping.ts` (code mapping, `unitResolver`, unmapped check), `drill.ts`, `snapshots.ts` (SQL snapshots → read model, details cut) |
| Types, words, roles | `src/domain/types.ts`, `constants.ts` (`STATUS_LABEL` is the one status mapping), `permissions.ts` (what each role sees and does), `securityRoles.ts` (Dataverse role names → app role) |
| Monitored month | `src/domain/calendar.ts` (fixed to December 2026) |
| State and navigation | `src/state/AppStore.tsx` (history entries, Back, `go`, `deepen`, `useViewState`, permission guards on actions), `src/navigation.ts` |
| Shell | `src/ui/shell/Shell.tsx` (top bar, side navigation, filter bar, Test tools); `src/App.tsx` (No access page) |
| Phase 1 screens | `src/ui/screens/monitor/` (Overview, LimitStatus, DrillDown), `act/Alerts.tsx`, `manage/` (LimitRules, Subscriptions, SystemSettings, ActivityLog, Mapping, SetupForms) |
| Dataverse access | `src/data/dataverse/`: `chargeSnapshotsDataverse.ts`, `userDataverse.ts` (current user and roles), `referenceDataverse.ts` (business units); generated code in `src/generated/` and `.power/schemas/` |
| Configuration | `src/config/`: `environment.ts`, `dataSources.ts`, `dataverseTables.ts` (every table and its status), `host.ts` (Power Apps host detection), `security.ts` (role enforcement switch) |
| Mock data | `src/data/mock/`: demo, T1/T2 teaching, V7 replay, test snapshots (`testSnapshots.ts`); setup and people in `seedSetup.ts`; the SQL snapshots setup in `mockRepositories.ts` |
| Styles | `src/styles/app.css` |

**Limit status bars** (`LimitStatus.tsx`; the maths are in `limits.ts › forecastLimitStatus`). C is charge and N is patients so far; cf and nf are the forecast charge and patients for the rest of the month; L is the limit.

| Bar | Formula |
|---|---|
| So far | C ÷ N |
| Month end | (C + cf) ÷ (N + nf) |
| Next at this pace | cf ÷ nf |
| Next maximum | (L × (N + nf) − C) ÷ nf, shown as "Not possible" when ≤ 0 |

cf and nf come from the last 7 days (the default) or from the month-to-date run rate, chosen in System settings.

## SQL snapshots (connected 18 Dec)

- **Source:** SQL (DWH) feeds two Power Platform Dataflows, which fill the two Dataverse tables above.
- **Where they are used:** the "SQL snapshots" data set reads them and is the default inside the Power Apps host. Outside the host (npm run dev, e2e) it uses a test copy built from the demo data.
- **How they are read:** `docs/DATAVERSE-READINESS.md` › SQL snapshots explains the reading and what is exact versus estimated. In short:
  - The snapshots are cumulative month to date, so DataDates are never added together. The gap between two snapshots is spread across the days in between.
  - Details are never de-duplicated by value, because the real data has repeated rows. Only an older load of the same DataDate and contractor is dropped (more than 60 minutes older).
  - Details and summary may differ by rounding: up to half a unit per row is accepted.
  - The source has no business unit, so figures are for one pseudo BU, "All hospitals" (`bu-source`). Do not invent a BU mapping.
- **Real rows (read only, 18 Dec):**
  - 2 summary rows: Bupa · OPD & ER, 16 and 17 Dec. They are identical; this is still open with the DB team.
  - 2 × 2,971 detail rows; every value maps.
  - Details total 1,091,978 against a summary of 1,091,943; the difference is rounding.
- **Real data stays out of the repository.** Checks on it were done in a temporary folder only.

## Security roles (18 Dec)

- **The three roles** were created by the product owner in the admin center (one copy per business unit, matched by name):
  - `Insurance Limit Control - Admin`: everything.
  - `Insurance Limit Control - User`: monitoring, acknowledge alerts, actions; no Settings.
  - `Insurance Limit Control - View Only`: read only; buttons that change data are not shown.
- **How a role is decided:**
  - The app reads the signed-in user's roles, given directly or through teams.
  - Order: Admin > User > View Only.
  - No role, or a failed check, leads to a safe **No access** page and no data is loaded.
  - Details: `docs/DATAVERSE-READINESS.md` › Security roles.
- **Later-phase roles:** the earlier B7 roles (OPD Coordinator, Management, Contact Center) have no Dataverse role. They appear in Test tools only when later-phase screens are on.
- **Enforcement is off:** `src/config/security.ts` sets `ENFORCE_DATAVERSE_ROLES = false`. While it is off, everyone is Admin with Test tools, and developers switch roles in Test tools. No user held any of the three roles on 18 Dec.
- **At go-live:**
  1. Set `ENFORCE_DATAVERSE_ROLES = true`.
  2. Assign the roles to users or teams.
  3. Give all three roles Read on User, Team and Security Role, and on the two snapshot tables.
  4. Give View Only no Create or Write on any Insurance Limit Control table.

## 17 Dec data model (applied to the app 18 Dec)

- **Limit rules have no metric column.** The limit group decides patients or patient-nights.
- **There is no Department table.** Each source department code maps straight to a limit group (name, code, group, active). Care units name their limit group.
  - The app no longer reads `cr603_chklst_departments`.
  - The SQL departments map like this: "OPD & ER" (summary) and "Outpatient" / "ER" (details) go to OPD & ER.
- **Contact Center flag messages** are removed from Setup.
- **Charges without a unit code** follow the night-stay rule above (`unitResolver`, `mapping.ts`). If no unit can be found, the charge is listed as unmapped.
- **Send when is a single choice** of the four alert types (18 Dec, product owner). Specialty, doctor and service subscriptions raise Warning and Over limit alerts only, because the forecast is not calculated per level.
- **Kept as the Phase 1 guide decided:** every alert needs acknowledgement, not only Over limit.

## Bupa only (18 Dec)

- **Dataverse (data only, no schema change):**
  - The only lookups to Account in the solution are Limit Rule › Account and Alert Recipient › Account. They were empty.
  - All 5 Limit Rules and all 5 Alert Recipients now point to the Bupa account. This was done with `pac data import` and checked afterwards by fetch.
  - The other sample accounts (Contoso Cafe, Cairo1–3 and the standard samples) are still in the Account table, untouched.
- **Code App:**
  - The "SQL snapshots" data set has Bupa as its only account, with rules for Bupa only (`SNAPSHOT_ACCOUNT_IDS` in `src/data/mock/mockRepositories.ts`).
  - Its test copy outside the host keeps Bupa rows only.
- **Still dummy:** the demo, teaching and V7 data sets still use Tawuniya, MedGulf and GIG. The calculation checks are tuned to those insurers, so removing them means rewriting those checks.

## Dataverse tables connected (18 Dec) and what is left

The product owner built the setup and operations tables (17 Dec data model). The app was connected on 18 Dec with `pac code add-data-source`; the three deleted tables (`ilc_rescheduleitem`, `ilc_alertrecipient`, `ilc_levelalert`) were never registered. Schema changes still wait for the product owner's approval, and nothing is created, deleted or published in Dataverse from the code.

**How the app reads and writes**

- **Read:** Account (only those with `ilc_dotcareaccountcode`), Limit rule, Department group, Action type, System settings, Alert subscription, Subscription recipient, Daily result, Alert, Action, Activity log. Users are read to show names.
- **Written by the app:** setup (accounts, rules, department groups, action types, subscriptions with their recipient rows, settings), Actions, the acknowledgement on an Alert, Activity log rows. Lookups are written with `@odata.bind`. Choices come from named constants built from the generated models (`src/data/dataverse/choices.ts`).
- **No dummy data inside Power Apps** (18 Dec). Only the SQL snapshots data set is offered there: Test tools has no Data set list, no Reset demo, no Run to close and no later-phase screens (they run on the dummy feed and plans); it has Reload from Dataverse instead. The people of a subscription are the enabled Dataverse users. The demo, teaching and V7 data sets, and the test copy of the snapshots, exist only outside the host (`npm run dev`, e2e), and the live data set builds none of them. `npm run dev` always shows dummy data, because the Dataverse calls only work inside the host: to develop against the real tables run `npm start`, which opens the local code in Power Apps. Still dummy until `ENFORCE_DATAVERSE_ROLES` is on: the signed-in name shows "Insurance Admin (test)" (rows written to Dataverse carry the real user).
- **Daily result and Alert** are written by a Power Automate flow. The app reads them. An Admin-only **Refresh now** on Alerts and actions calculates today's results from the loaded data and writes them, for use until the flow exists.
- **Limit rule:** one rule per limit group (OPD & ER, INP, ICU). **Business unit is a lookup to the Dataverse business unit table** (column `ilc_BusinessUnit`, added 18 Dec by the product owner; same on Alert subscription). An empty lookup means all business units; an all-business-units rule may not overlap a rule for one business unit (same account, group, dates). The old text column `ilc_businessunitcode` is no longer written; it is read only so that a rule holding the old code "ALL" still counts as all business units (a rule holding any other old code is skipped and named). A rule with no limit group, valid-from, limit or account is skipped and listed on the Limit rules screen.
- **Business units in the forms:** inside the Power Apps host the Business unit lists come from the business unit table (41 units). The SQL source has no business unit (its rows belong to the pseudo unit "All hospitals", `bu-source`), so a rule or subscription for one business unit matches no row yet, and the forms say so. A popup or Add button opened on the pseudo unit saves for all business units.
- **System settings** are key and value rows: DrillDownMinimum, DefaultWarningFrom, DefaultOverLimitFrom, DefaultMinimumSample, DefaultBusyDay, ChargeBasisConfirmed. Start/End-of-day times are not stored: a Daily summary sent before 12:00 is start-of-day.
- **Action:** "Assigned to" must be the full name of one Dataverse user. Outcome is the action's note; it is separate from the Activity log note.

**Data fix: approved with conditions on 18 Dec. Nothing is written until the product owner confirms the exact rows shown (nothing changed yet)**

Conditions: add only departments that exist in the feed; the 5 template rows and the sample rows are deleted by the product owner, not by the app or by code; the group of each old rule and the Action type list come from the product owner; role privileges follow the product owner's table (not yet received) and `ENFORCE_DATAVERSE_ROLES` stays false until they say so.

1. Bupa account: set Dotcare account code to the exact contractor value in the feed. Read-only check on 18 Dec of every row (8,913 detail rows and 3 summary rows): the only Contractor Name is `Bupa` (capital B, no leading, trailing or double spaces, no non-breaking spaces).
2. Department groups: only the departments that exist in the feed, with these exact strings (same check as above): `OPD & ER` (the 3 summary rows), `Outpatient` (5,880 detail rows) and `ER` (3,033 detail rows). Each maps to the limit group OPD & ER and is active. No other department is added.
3. The 5 existing Bupa rules ("Rule 1" to "Rule 5", limits 1,000 to 5,000 SAR) have no limit group or business unit code, so the app skips them. They were per department; rules are now per limit group, so OPD and ER merge into one OPD & ER rule. The product owner chooses the group of each.
4. System settings rows for the 6 keys above, with the Value type set as follows: DrillDownMinimum and DefaultMinimumSample are Whole number; DefaultWarningFrom, DefaultOverLimitFrom and DefaultBusyDay are Percent; ChargeBasisConfirmed is Text. **DrillDownMinimum = 10 and DefaultBusyDay = 130 are placeholders** (not business decisions); the others are 95, 100, 50 and false. The 5 template rows (Theme, PageSize, Alerts, StartDate, Language) are not used and are deleted by the product owner (`pac` has no row-delete command).
5. Do not touch the 5 sample rows in Daily result, Alert, Action and Activity log until the product owner confirms.
6. **What the tables held on 18 Dec (read-only counts), which is all the live app can show:** Account 15, none with a Dotcare account code (the app uses only those that have one, so it shows no account). Limit rule 5, none with a limit group or business unit code (all skipped). Department group 0 (every SQL department is unmapped). System settings 5 template rows (defaults are used). Action type 0 (the Create action form has no type to choose). Alert subscription 0. Subscription recipient 0. Daily result, Alert, Action and Activity log 5 sample rows each (read and shown as they are). Snapshot summary 3 rows, details 8,913 rows. Users 335 enabled interactive.

**Still to decide or build**

- Where BU codes and care units are stored (no table yet).
- Forecast method and patient reference (kept in the session only).
- Account owner team, and the Action type Service scope and Segment (no columns; hidden in the live forms).
- The subscription "from day" uses the row's created date.
- Questions for the database and IT teams: the INP and ICU source (patient-nights and a unit per charge), a contractor code instead of the name, and why the 16 and 17 Dec summaries are identical.
- Security roles at go-live: see the go-live steps above. Give User Create/Write on Alert and Action, Admin Create/Write on the setup tables, and everyone Read on all Insurance Limit Control tables and on User.

## Run and check

```bash
npm install
npm run dev                      # http://localhost:3000 (if taken: npx vite --port 3100 --strictPort)
npm run build                    # typecheck + single-file build into dist/
npm run test:calc                # calculation checks (SQL snapshots, roles, data model, Bupa only) + 20 V7 replay checks
ILC_URL=http://localhost:3100/ npm run e2e   # 174 browser checks (Part D checklist, TA shell, SQL snapshots, roles, departments)
```

- Build and calculation checks pass. E2E: 173 of 174 on 18 Dec with Chrome 160; the one failure is "No console or page errors", caused by the dev server's missing `/favicon.ico` (index.html has no icon link). It is not caused by the app code.
- The live Dataverse code only runs inside the Power Apps host, so it is not covered by these checks. Test it in the host (`npm run build`, then push).
- There is no lint script.
- On Windows, stopping a background `vite` task can leave its node process running and holding the port. Find it by its command line (`vite --port 3100`) and stop that process.

## Tools for Dataverse (read and data only)

- **Power Platform CLI:** `pac` v2.12.1 is on PATH (dotnet tool, the only copy on this machine as checked on 18 Dec) and has `pac code add-data-source`. It has **no `pac data` command** (an earlier note mentioned v2.17.1 with `pac data` at `%LOCALAPPDATA%\PacCLI\pkg\tools\pac.exe`; that folder does not exist here). It cannot write rows. `pac org fetch` takes `--xml` or `--xmlFile` only (paging goes in the `<fetch count page>` attributes) and crashes with a stack overflow when more than about 6,000 rows come back, so read big tables in slices (for example by date). The active auth profile must be the "DT New" environment above (`pac auth list`); never create or change auth profiles. XML arguments break in Git Bash; with `pac org fetch` leave out `top` (it conflicts with paging).
- **Commands used:**
  - `pac org fetch --xml` to read data;
  - `pac solution export --name InsuranceLimitControl` to review the solution;
  - Data writes are not possible with `pac` 2.12.1. Rows are created or changed from the app's own Settings screens (System settings, Department groups), the maker portal, or another method the product owner approves. Where `pac data export` / `pac data import` (CMT format) exists, leave out the `etc` attribute in the schema file, or the export fails.
- **Adding or refreshing a table as a data source:** `pac code add-data-source -a dataverse -t <logical name>`. This generates the service, model, schema and `power.config.json` entry. Never edit `src/generated` by hand. Remove one with `pac code delete-data-source`.
- **Rule:** schema changes always wait for the product owner's approval.

## QA round in the Power Apps player (18 Dec)

The whole app was exercised against DT New by a tester working only through the app's screens (reads checked by GET). Limit rules, subscriptions with recipients, drill-down, the View-only role and the clinical safety note all behaved. Test data was removed through the app; `LR-01` was edited (busy day 131) and restored to its original values. What the round found, and what was done:

- **Activity log To filter** stopped at the last snapshot day, so changes made on a later day were stored but not shown. Live, the filter now runs up to today (`today` in the app context, `todayDay()` in `src/domain/calendar.ts`).
- **Number limits** now match the Dataverse columns: Warning from 1 to 199, Busy day above 101 to 500 (the app used to accept 200 and 100, and Dataverse refused the save). Dataverse was not changed.
- **Action number.** The Action name column is a Dataverse autonumber (AC-001…). The app no longer sends it; after a create it reads the number back and shows and logs that one. The same applies to a new rule or subscription in the Activity log (it used to log the guessed `SB-1002` while Dataverse named it `AS-1002`).
- **Create action:** the default due date is today plus the type's due days (live: the real date, not the snapshot day); Assigned to is a picker of enabled users; the Action button on a drill-down row is disabled, with a reason, when no active action type allows that level.
- **People picker** (Settings › Alert subscriptions): people with an app role come first, the "No app role" tag is shown only on doctor-level subscriptions, and a name and its tag no longer wrap separately.
- **Business unit filter bar** lists every unit of the Business Unit table next to "All hospitals" (`buChoices` in the app context). The SQL source has no business unit, so choosing a real unit shows a note and no figures (Limit status shows no data, Drill-down has no rows); "All hospitals" shows them.
- **Dropdowns, date picker and time picker are the app's own** (`src/ui/components/pickers.tsx`), not the browser's: `Select` is a themed combobox with a list (keyboard, typeahead, Escape closes only the list), `DateInput` is a calendar (Monday first, `min`, `clearable`), `TimeInput` is two lists (hour, minute in 5s). `TextInput type="date|time"` uses them too, so never put a native `<select>` or `<input type="date">` in a screen. In the e2e test a dropdown is driven with the `choose`, `valueOf` and `optionsOf` helpers (the control carries `data-value`; the open list is a `role="listbox"` on `<body>`).
- **Date pickers.** The Activity log filters by **one day**: a `DateInput` "Day" (clearable; empty shows "All days", `emptyText`). It has no From / To and no range. The patient drill-down (demo mode only) keeps `DateRangeInput` (same file): one calendar, two clicks (first day, last day; the days between are shaded while the pointer moves; the later day may be clicked first), with shortcuts under it. `data-value` on its trigger is `from..to`.
- **Floating labels on every input** (`Field` / the pickers' `Shell`, `.field.float` in `app.css`): the label sits inside the box and moves onto the top border when the box has focus, a value or an open list (`filled` says it has one). `float="fixed"` keeps the label on the border for segmented controls, buttons and the two-part time box; `SearchBox` has its own label (default "Search"). Radio and checkbox groups and the status chips keep a plain label above. Small editors inside table cells (Reschedule reason, Patients / Portfolio / Planning targets) are not labelled fields and stay as they were.
- **Activity log filters** are all boxes in one row: Event type (a dropdown, "All events" plus the 11 events; it replaced the row of chips), Day, Search. The Overview page no longer has its description line under the title; only the "Alerts · N open" button remains there.
- **As of is a calendar** (`AsOf` in `Shell.tsx`, a `DateInput` between the Previous and Next day buttons; `data-value` is the date, `isoToDay` gives the day number). Days from 1 to the last day of data can be picked. A day with a note (a backfill day; live snapshots: a day without a snapshot) has a dot and a tooltip (`dayNote` / `noteLegend` on `DateInput`). **People of a subscription is a dropdown** (`MultiSelect` in `pickers.tsx`): a themed box showing the names (or "3 people selected") that opens a list of tick options; the list stays open while ticking, has a search box above 8 people, a "N selected · Clear · Done" footer, and the same keyboard as `Dropdown`. It replaced the always-visible list of tick boxes (`.people-pick`, removed); app-role people still come first and the doctor-level rule still applies.
- **Form validation, field by field** (`src/ui/components/validation.tsx`). Each form gives a friendly message for every wrong field (`rules`); the input turns red (`.input.err`, `.select.err`, red label) and the message replaces its hint under it (`error` on `TextInput`, `NumberInput`, `Select`, `DateInput`, `TimeInput`). A message shows once the person has left the field or chosen a value, or pressed Save; a form that has just opened is never red (focus moves while it opens are ignored). Save shows every message, a line "N fields need your attention" at the top (`FormSummary`) and focuses the first red field. `useFormErrors(rules)` gives `v.f("key")` (spread on an input), `v.touch`, `v.check()`. Covered: every form in `SetupForms` (`SetupForm` takes `rules` and its children as `(v) => …`; the Dotcare code check is the message of the code box), the subscription form (people, Teams link, send time), the row alert popup, Create action (direction, due date), the unmapped-code rows in Settings, the Reschedule row, the January request checkboxes and the patient reference. Number boxes keep "" when emptied (`asNum`, `NOT_TYPED`) so an empty box is reported as missing, not as 0. **Valid to cannot be before Valid from** (limit rule): the message sits under Valid to, both date boxes turn red, and the Valid to calendar greys out the days before Valid from; the range calendar (drill-down, demo mode) greys out the days before the first pick. Dialog footer buttons do not take focus on mouse down, so leaving a field and pressing Save in one click does not lose the click when a message moves the button. The list-style `Errors` box is kept only for form-level messages ("Nothing has changed yet"). The e2e has checks for all of this.
- **Charges by specialty** (Overview and snapshot Limit status, `RankedShareBars` in `charts.tsx`) shows the 8 largest rows, one "N more" line with the rest (value and share, no bar) and a "Show all N" link; with live data there are about 30 specialties, which made the card far taller than the chart beside it. The demo data has only 8, so the cap shows only on live data (checked with the limit temporarily lowered).
- **Service is a level in Dataverse (19 Dec).** Until then the Action button on a drill-down service row was disabled ("No action type allows this level") and an Alert on a service row was saved without its service (the subscription table had no Service column, so it became a broader alert). Added in DT New (by the browser Claude from the prompt in this session, nothing by code): option **Service (100000004)** in Action type › Levels, column **Service ID** (`ilc_serviceid`, text 100) on Alert subscription and on Action. The Action table also has **Service code** (`ilc_servicecode`) and **Service name** (`ilc_servicename`), which were there before. The app stores the service (value `SV-<service id>`, like `DR-<key>` for doctors) in **Alert subscription › Service ID** and **Action › Service code**, and ignores Action › Service ID (a duplicate: delete it in Dataverse, or switch `operationsDataverse.ts` to it, whichever the owner prefers). Models were refreshed with `pac code add-data-source` (Action type, Action, Alert subscription; the same refresh brought in the new Action columns: batch, charge, patients, over/under, specialty / doctor / diagnosis / service names, currency, which the app does not use yet). Action types in Dataverse still have no Service ticked: tick it in Settings › Action types for each type that may act on a service (for example Service mix review). Not verified live: the Action and Alert saves with a service, and a Power Automate flow that raises alerts per level must read `ilc_serviceid` as well.
- **Business unit and Account Name on the SQL snapshots (19 Dec).** Both snapshot tables got two lookups: **Business Unit** (the standard Business Unit table, checked by a join) and **Account Name** (a lookup to a table that is NOT Account: no join to Account matches, and no `ilc_` table of that name exists; the target is still unknown, the app reads it by name). The newer loads (DataDate 18 Dec) leave **Contractor Name** (text) empty, so the account must come from the lookup. In the app: rows carry `buId` (`_ilc_businessunit_value`) and `accountName` / `accountRef` (`ilc_accountnamename` is not in `$select`, it is read only if the service returns it: **not verified live**). `accountResolver` (`snapshots.ts`) matches Contractor text exactly, else the lookup name ignoring letter case against the account's Dotcare code or name; a row with neither is "unmapped" with the code `(empty)`. The model has one series per business unit and "All hospitals" (`SOURCE_BU`) = the units added together (latest snapshot of each unit on or before the day; rows without a unit count only until the first unit row; a patient in two units counts in both). Duplicate and "latest load" rules now key on DataDate + unit + account. `data.bus` on snapshots is the units that have rows (just "All hospitals" while none has); "All hospitals" is first in the filter bar (`buChoices`) and is not evaluated again in Overview / Refresh now / alerts. A unit with no rows shows "No figures for X yet". Overview and Portfolio rows are keyed by account + unit (an "All" rule applies to every unit, so the rule id alone repeated). Checks in `verify-calculations.ts`. Open in Dataverse: **the Account lookup on Limit rule and Alert subscription was changed on 19 Dec** (now optional, name column 500 long, no Yomi column, like the new Account Name lookup) **and every existing value was cleared** (0 of 3 rules and 0 of 2 subscriptions have an account), so rules show "No limit configured" until they get their account back; saving still writes `accounts(...)`, which fails if the lookup no longer points to Account. Also: a new inactive account "buba" (Dotcare code 1) exists, the 18 Dec data was loaded twice (the first load has no Account Name), and 16 / 17 Dec have no business unit. Before this change the dev server had to be restarted after `pac code add-data-source` (it kept serving the old generated model).
- **App header = breadcrumb + bold title** (`.topbar` in `Shell`): "Insurance Limit Control › group › page" above the page title in bold (the last crumb is green; the earlier ones are links). Each screen's `PageHead` hands its title (and `eyebrow`, a parent crumb such as Settings › System settings › Dotcare mapping) to the header through `HeadContext`; the page body keeps only the Back button, the description and the page's actions. The header's `h1` is the page title (e2e `heading()` reads `.topbar h1`). The four Settings titles lost the "Settings · " prefix. On phones only the last two crumbs show. The side menu has no visible scrollbar (it still scrolls).
- **Accounts come from the Account table (cr301_account), Bupa only (19 Dec).** The Account lookup of the two snapshot tables points at `cr301_account` (custom table "Account", shared with other apps, about 11,900 rows; name column `cr301_acccountname` with three c, optional `cr301_accountcode`, state `statecode`), not at the standard Account table. The app now reads its accounts from there (`Cr301_accountsService`, added with `pac code add-data-source -a dataverse -t cr301_account`) and loads only the names listed in `src/config/accounts.ts` (`bupa` for now; add a name to bring another account in). Accounts are read only in the app (Settings › Insurance accounts has no Add or Edit when live; `saveAccount` throws a clear message). Limit rules and Alert subscriptions write the lookup with `/cr301_accounts(id)`. A snapshot row is matched to its account by the id of the Account Name lookup first, then by the Contractor text (code, then name, any letter case), then by the lookup name. An account without a code is skipped by the Dotcare code mapping. **Pitfall:** `pac code add-data-source` for this table REPLACES the `accounts` entry of `power.config.json`, `.power/schemas/appschemas/dataSourcesInfo.ts` and `accounts.Schema.json` (both tables are called "Account"), so the standard Account table is no longer a data source; `AccountsService` and `AccountsModel` stay in `src/generated` unused. After this change stop and start `npm run dev` (the dev server and the Power Apps config server keep the old data sources until restarted). **Dataverse to do:** the Account lookup of Limit rule and Alert subscription was changed on 19 Dec and its values were cleared; it must point at `cr301_account` and the 3 rules (LR-01 to LR-03) need Account = "bupa" (the record the 18 Dec details point at; not "BUPA", "Bupa Aramco" or "Bupa Global"). A subscription with an empty Account means all accounts. The ILC security roles need Read on `cr301_account`.
- **UI review (18 Dec)** at 1280, 1024, 768 and 390 px, demo and snapshot data: the Overview "Charges by specialty" rows no longer push the page sideways; the Limit rules, Alert subscriptions and Activity log tables fit the card at 1280 (column minimums in `app.css`); the filter bar keeps "Last data refresh" on the same row; Status cards no longer clip "SAR 1,673,000"; the row counter sits level with the controls; the Valid to field on the rule form says why it is red (the overlap message).
- **Drill-down** no longer jumps to the top when a row is opened; the Business unit hint on the rule form follows the choice; the Test tools badge says Live or Mock.
- **Not changed, to decide:** doctor names are visible to the View-only role (`cuts` in `src/domain/permissions.ts`); the specification says only the Insurance team and OPD Coordinators. The 35 SAR gap between the total and the OPD/ER split is in the source data. `AS-1000` (a test row for an account without a Dotcare code) shows an id instead of a name until it is deleted. The team names in the app (CRM Campaigns, Contact Center) differ from the Dataverse choice labels.

## Open items

- The Dataverse approval list above.
- The data fix (see above). A rule without a limit group, valid-from, limit or account is listed as skipped on the live Limit rules screen.
- **Currency (18 Dec):** the app treats every amount as SAR and never reads or writes the currency column of Limit rule and Daily result. Rows it creates get the organization base currency (Egyptian Pound). Decision pending: the app (and the flow that writes Daily result) sets Saudi Riyal on create. `LR-01` was switched to Saudi Riyal by the product owner. The base currency cannot be changed.
- Make the monitored month follow the latest DataDate instead of the fixed December 2026 (`src/domain/calendar.ts`).
- Remove the dummy insurers from the demo, teaching and V7 data sets if the product owner wants this, rewriting the checks around Bupa.
- Part C "later" changes (L1–L9) of the build guide.
- Power Automate flows for Teams delivery, the scheduled summaries and the system rows of the Activity log. These are simulated in the mock.
- Reload keeps the screen but not the in-memory context (filters, open sections).
