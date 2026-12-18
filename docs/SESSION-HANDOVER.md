# Session handover: Insurance Limit Control (updated 18 Dec 2026)

Paste this file into a new session, or point the session at it, to continue the work. Then read `README.md`, `docs/DATAVERSE-READINESS.md` and `docs/IMPLEMENTATION-AUDIT.md`.

## What this is

A Power Apps **Code App** (React 18, Vite 5, TypeScript strict, single-file build) for the Power Platform solution **Insurance Limit Control**.

- **Environment:** "DT New", id `9ce6fb09-5b63-e9f4-9185-b707b4b3425e`, at `https://org319b4ea9.crm4.dynamics.com/`. All values are in `src/config/environment.ts`.
- **Path:** Code App first, then Dataverse integration, then a web resource later. Do not convert it to a web resource yet.
- **Data:** the app reads data through repository interfaces (`src/data/repositories.ts`). Dataverse replaces the mock data table by table (`src/config/dataSources.ts`, `src/config/dataverseTables.ts`).
- **Connected to Dataverse:**
  - Charge Per Unique Patient `ilc_chargeperuniquepatient` (summary)
  - Charge Per Unique Patient Details `ilc_chargeperuniquepatientdetails`
  - Business Unit `businessunit`
  - User `systemuser` and Team `team` (for security roles)
- **Data sources added but not read yet** (18 Dec; generated services in `src/generated`, status "generated" in `dataverseTables.ts`):
  - Account `account`;
  - Limit Rule `ilc_limitrule`, Alert subscription `ilc_alertsubscription`, Subscription recipient `ilc_subscriptionrecipient`, Department group `ilc_departmentgroup`;
  - System settings `ilc_generalsetting`, Action type `ilc_actiontype`, Alert `ilc_alert`, Action `ilc_action`, Activity log `ilc_changelog`, Daily result `ilc_dailystatus`.

  After a column change in Dataverse, run `npx pa app refresh data-source`. `cr301_account` is not added: the choice between it and the standard Account is still open.
- **Action types read and written in Dataverse** (18 Dec). On the SQL snapshots data set inside the host, Settings › Action types lists, adds and edits rows of Action Type `ilc_actiontype` (`src/data/dataverse/actionTypesDataverse.ts`; column mapping in `actionTypeMapping.ts`). The demo data sets keep the prototype's 7 types.
  - The action owner teams are the Dataverse Owner Team choices (`TEAMS` reads them from the generated model).
  - Service can't be saved as a level yet, because Action Type › Levels has no Service choice. The SQL data drills by Service, so adding it is on the approval list. Once it is added and the data source refreshed, no code change is needed.
- **Snapshot numbers:** the generated schema types Decimal and Whole number columns as text, so the reader accepts numbers sent as text (`toNumber`, `snapshots.ts`). Before this, such values would have been read as 0.
- **Still mock in the screens:** accounts, limit rules, subscriptions and the other setup data.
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
   - Send when: Warning and/or Over limit (the expected types follow);
   - people, Teams link, send time, Active.
5. **Test tools menu** (data set, role, Reset, Run to close, show later phases).
6. **The Visits KPI card is removed** from the figures strip on Limit status and Drill-down.
7. **SQL snapshots are the data source** (18 Dec): see below.
8. **Security roles exist but enforcement is off** until go-live, because several developers share the app (18 Dec): see below.
9. **17 Dec data model applied to the app** (18 Dec). The Dataverse changes it implies wait for the product owner's approval: see the list below.
10. **Bupa is the only real account** (18 Dec): see below.
11. **INP and ICU have no data source yet.** On the SQL snapshots they show "No data source yet" (`noSource` in the store) on Overview, Limit status and Drill-down.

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
- **Drill-down patients on grouped rows are estimated** (`estimatePatients`, `snapshots.ts`). SQL counts patients per doctor × service row, so adding rows counts one visit many times: 6,375 against 795 real patients on 17 Dec. The estimate takes, per department, specialty and doctor, the row with the most patients (usually Examination) and adds the doctors up: 864 against 795. Grouped rows show ≈ patients, average, over/under and status; a line under the table compares the estimate with the summary. Exact counts per doctor or specialty would need SQL to send them (DB-team question).
- **Specialty, doctor and service alerts work on the SQL data** (`snapshotAlerts.ts`). For each active instant subscription with a specialty, doctor and/or service, the app reads only that slice of the details for every DataDate of the month (`loadDetailSlice`, filtered in Dataverse). It then judges each snapshot like the drill-down (estimated patients when several rows) and raises an alert when the slice gets worse than on the previous snapshot. A subscription with a diagnosis raises nothing on the SQL data (no diagnosis in the source); the Alerts screen says so. This needs every DataDate of the month to stay in Dataverse. Alerts are still worked out in the app, not saved or sent.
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
- **Kept as the Phase 1 guide decided, although the model differs:**
  - Send when shows two checkboxes, with the expected types following.
  - Every alert needs acknowledgement, not only Over limit.

## Bupa only (18 Dec)

- **Dataverse (data only, no schema change):**
  - The only lookups to Account in the solution are Limit Rule › Account and Alert Recipient › Account. They were empty.
  - All 5 Limit Rules and all 5 Alert Recipients now point to the Bupa account. This was done with `pac data import` and checked afterwards by fetch.
  - The other sample accounts (Contoso Cafe, Cairo1–3 and the standard samples) are still in the Account table, untouched.
- **Code App:**
  - The "SQL snapshots" data set has Bupa as its only account, with rules for Bupa only (`SNAPSHOT_ACCOUNT_IDS` in `src/data/mock/mockRepositories.ts`).
  - Its test copy outside the host keeps Bupa rows only.
- **Still dummy:** the demo, teaching and V7 data sets still use Tawuniya, MedGulf and GIG. The calculation checks are tuned to those insurers, so removing them means rewriting those checks.

## Dataverse changes waiting for the product owner's approval

None of these have been made. Do not change the Dataverse schema until the product owner approves.

1. **Diagram 1 is out of date.** The seven Dotcare tables (Visit, Charge, Night stay and the rest) will not be built, because the data comes from the two SQL snapshot tables.
2. **Account.** Create an Insurance Limit Control Account table (name, code, active) with a unique code.
   - The standard Account table has no insurers.
   - The code must match the SQL contractor name (for example "Bupa") until SQL sends a code.
   - Open question: keep or drop the app's Owner team column?
3. **Limit rule.**
   - Add a Limit group choice: OPD & ER, INP, ICU.
   - Remove Metric type.
   - Make the limit a decimal with 2 places. It is a Money column in EGP now; the currency is SAR.
   - Store the percentage and minimum columns as whole numbers.
   - Make Valid from and Valid to date-only.
   - Make Business unit optional, with empty meaning all, because SQL has no BU.
4. **Alert subscription.** Create the table, then delete Level alert and Alert recipient. Columns:
   - Type: instant, start-of-day, end-of-day.
   - Optional Account, Business unit and Limit group.
   - Specialty, Doctor, Diagnosis and Service as text.
   - Send when: a multi-select of the four alert types.
   - People (link to users), Teams link, Send time, Active.
5. **General setting → System settings:** rows of Name, Value, Value type and Description. Remove any Contact Center message rows.
6. **Daily status → Daily result.**
   - Keep only the stored figures, including Limit of the day and the three Expected columns.
   - Link it to Limit rule.
   - Drop calculated columns if there are any.
7. **Alert.**
   - Event: a choice with the four alert types.
   - What triggered it, Acknowledged by, Acknowledged on.
   - Optional links to Daily result and Alert subscription.
   - Remove Needs acknowledgement.
8. **Action.**
   - Links to Limit rule and Action type, and an optional link to Alert.
   - Specialty, Doctor, Diagnosis and Service as text.
   - Remove the custom Created by / Created on columns and Average after.
9. **Change log → Activity log:** When, Who, Event type, Record type, Record ID, Field, Old value, New value, Note.
10. **Reschedule item:** keep it for Phase 3; do not build on it now.
11. **Departments:** remove `cr603_chklst_departments` from the Insurance Limit Control solution only. Never remove it from the environment, because other apps use it. **Decision needed:** where to store the department code → limit group mapping and the business unit codes, either as rows in System settings or as one small Code mapping table.
12. **Security roles at go-live:** see the go-live steps above.
13. **Questions for the database and IT teams:**
    - The INP and ICU source: patient-nights and a unit per charge.
    - A contractor code instead of the name.
    - Why the 16 and 17 Dec summaries are identical.

## No dummy data: real tables only (18 Dec, evening)

- **In Power Apps** the app opens on the real data set only ("SQL snapshots"). There is no data-set picker.
- **Outside Power Apps** (`npm run dev`) it shows only "Open Insurance Limit Control in Power Apps".
  - The test data sets (demo, teaching, V7, the snapshot test copy and "empty") only appear on the development server with `?fixtures` in the URL (`src/config/fixtures.ts`). The e2e test uses that.
  - **The published build contains no test data.** Every use is behind `import.meta.env.DEV`, and `vite.config.ts` marks `src/data/mock` as side-effect free, so the build leaves it out. After a build, `grep -c Tawuniya dist/index.html` gives 0.
  - The real data set starts from `src/data/session/sessionRepositories.ts` (empty, defaults only), not from the mock layer.
- **Read and saved in Dataverse** (real data set, in the host):

  | App | Dataverse table | Code |
  |---|---|---|
  | Settings › Accounts | Account: only accounts with a Dotcare account code; the app writes only that code | `setupDataverse.ts` |
  | Settings › Limit rules | Limit Rule (existing rules keep their name, e.g. LR-01) | `setupDataverse.ts` |
  | Settings › Department groups | Department group | `setupDataverse.ts` |
  | Settings › Action types | Action Type | `actionTypesDataverse.ts` |
  | Settings › Alert subscriptions | Alert Subscription + Subscription Recipient (→ User) | `setupDataverse.ts` |
  | People to pick | enabled interactive Users; role from the 3 ILC security roles held directly | `peopleDataverse.ts` |
  | Actions | Action (needs the limit rule and the action type) | `operationsDataverse.ts` |
  | Alerts screen | Alert: the app writes each alert it detects on the SQL data (once), and the screen lists only the Alert rows. Acknowledge fills that row's Acknowledged by / on | `operationsDataverse.ts`, `AppStore.tsx` |
  | Activity log | Change Log (one row per entry) | `operationsDataverse.ts` |

  The column mapping and its compromises are in `setupMapping.ts` and `opsMapping.ts`. The calculation checks test every mapping both ways.
- **Compromises until the schema is approved:**
  - Alert Subscription has no Service column, so the service is stored in Diagnosis code as `service:<id>`.
  - Send when is a single choice: "Warning" means Warning and Over limit.
  - "Daily summary" is one type: the send time tells start of day (before 12:00) from end of day.
  - Action has no columns for the alert id, business unit, campaign segment, service or free-text "Assigned to", so these go into the action name: `AC-001 | type | alert=… | bu=… | segment=… | service=… | assigned=…`.
  - Alert has no columns for the rule, account, business unit, group, subscription, scope or utilization, so these go into the alert name: `AL-… | rule=… | account=… | bu=… | group=… | sub=… | spec=… | util=… | proj=…`.
  - Alerts are written by the app when someone opens it, which is a stopgap. A scheduled flow that writes them daily would do this without anyone opening the app.
- **Rows the app does not show:**
  - placeholder rows ("Action 1–5", "Change 1–5");
  - Change Log rows whose event is not an app event;
  - subscriptions whose account has no Dotcare code. The Subscriptions screen says which rows were skipped (AS-1000 is a test row on "Adventure Works (sample)").
- **Still session only:** care units, BU code mappings, System settings, and later-phase records (reschedules, next-month requests, notifications, month close).
- **Not yet tried in the host:**
  - the lookup writes (`…@odata.bind`), and clearing a lookup with `null`;
  - the money column, which is in EGP on LR-01;
  - the users query with the role filter.

  A save that Dataverse refuses shows its message on screen.
- **18 Dec Dataverse state** (read only):
  - Bupa account 1295b4c0… with code "Bupa".
  - Department groups: OPD & ER, Outpatient, ER.
  - Limit rule LR-01: All business units, OPD & ER, limit 15, currency Egyptian Pound.
  - Action types: the 7 from the prototype, imported on 18 Dec with the same mapping as Settings (Service is not saved yet: Levels has no Service choice). Each row also fills the primary name `ilc_actiontypename`.
  - No user holds an ILC security role yet, so doctor-level alerts have no allowed recipients.

## Run and check

```bash
npm install
npm run dev                      # http://localhost:3000 (if taken: npx vite --port 3100 --strictPort)
npm run build                    # typecheck + single-file build into dist/
npm run test:calc                # calculation checks (SQL snapshots, roles, data model, Bupa only) + 20 V7 replay checks
ILC_URL=http://localhost:3100/ npm run e2e   # browser checks (opens ?fixtures; also checks the no-sample-data page and the empty setup)
```

- All of the above passed on 18 Dec. There is no lint script.
- On Windows, stopping a background `vite` task can leave its node process running and holding the port. Find it by its command line (`vite --port 3100`) and stop that process.

## Tools for Dataverse (read and data only)

- **Power Platform CLI:** `%LOCALAPPDATA%\PacCLI\pkg\tools\pac.exe` (v2.17.1), with an auth profile named `ILC` for the environment above. Run it from PowerShell; XML arguments break in Git Bash.
- **Commands used:**
  - `pac org fetch --xml` to read data;
  - `pac solution export --name InsuranceLimitControl` to review the solution;
  - `pac data export` / `pac data import` (CMT format) for data updates the product owner asked for. Leave out the `etc` attribute in the schema file, or the export fails.
- **Adding a table as a data source:** `npx pa app add data-source --connector dataverse --table <logical name>`. This generates the service, model, schema and `power.config.json` entry.
- **Rule:** schema changes always wait for the product owner's approval.

## Open items

- The Dataverse approval list above.
- Try every Settings save, Acknowledge and New action once in the host (`pa app run`), then check the rows in Dataverse.
- Approve a Service column on Alert Subscription and a multi-select Send when, and give Action columns for the alert, business unit, segment and assignee. Then drop the compromises above.
- Connect System settings (General Setting) and the BU and care-unit code mappings.
- Make the monitored month follow the latest DataDate instead of the fixed December 2026 (`src/domain/calendar.ts`).
- Remove the dummy insurers from the demo, teaching and V7 data sets if the product owner wants this, rewriting the checks around Bupa.
- Part C "later" changes (L1–L9) of the build guide.
- Power Automate flows for Teams delivery, the scheduled summaries and the system rows of the Activity log. These are simulated in the mock.
- Reload keeps the screen but not the in-memory context (filters, open sections).
