# Session handover: Insurance Limit Control (17 Dec 2026)

Paste this file (or point a new session at it) to continue the work. Read `README.md`, `docs/IMPLEMENTATION-AUDIT.md` and `docs/DATAVERSE-READINESS.md` next.

## What this is

Power Apps **Code App** (React + Vite + TypeScript) for the Power Platform solution **Insurance Limit Control**.
Environment `9ce6fb09-5b63-e9f4-9185-b707b4b3425e`, instance `https://org319b4ea9.crm4.dynamics.com/` (all values in `src/config/environment.ts`).
Path: **Code App → Dataverse integration → web resource later**. Do not convert to a web resource yet.
Runs on **mock data behind repository interfaces** (`src/data/repositories.ts`); Dataverse replaces the mock table by table (`src/config/dataSources.ts`). Existing tables: Business Unit `businessunit`, Departments `cr603_chklist_departments`. Do not invent logical names for tables still being created.

GitHub: https://github.com/MaryamEzat/Insurance-Limit-Control (branch `main`). Commits in this repo use the author "Maryam Ezat" `MaryamEzat@users.noreply.github.com` (set locally for this repository only).

## Confirmed business rules (override older documents)

- **OPD + ER: one shared limit.** Average = OPD + ER charges this month ÷ unique patients across OPD and ER (a patient in both, or seen many times, counts once).
- **INP** own limit: INP charges ÷ INP patient-nights. **ICU** own limit: ICU charges ÷ ICU patient-nights. Charges are attributed by the unit code on each charge line (from Dotcare), never by amount.
- Limits are configuration (Limit rules), never hard-coded. Example values: 1,000 / 5,000 / 6,500 SAR.
- Four alert types: Warning, Over limit (month to date) and Expected warning, Expected over limit (forecast). Every alert is open until acknowledged.
- Start-of-day and End-of-day summaries are scheduled messages, not alerts (not counted, ranked or acknowledged).
- Dotcare codes match exactly, are unique across Setup, are never generated; a daily check lists unmapped incoming codes.
- No Contact Center patient-account lookup in Phase 1. Messages never carry patient details. Doctor-level data only for the Insurance team and OPD Coordinators.

## Decisions taken with the product owner in this session

1. **UI = Talent Acquisition design family** (Urbanist, primary `#126e5c`, glass panels, 232 px side navigation with group rows and indented children, burger hides the panel, horizontal strip ≤ 1100 px, TA dialogs with an 8 px brand top edge). Measured from the real TA build. The old Synapse rail is not used. The Phase 1 build guide's own tokens (Inter, `#2F6A52`) were **not** applied: its Part A4 says "keep the current look".
2. Applied the **Phase 1 build guide** (*Insurance Limit Control – Phase 1 changes: detailed UI & UX build guide*, Digital Transformation, 17 Dec 2026, saved on SharePoint as `power-app-changes-for-developer.md`): B1–B11 done; **Part C (L1–L9) not built yet**.
3. **Later-phase screens hidden** (code kept, shown only with Test tools): Patients, Drivers, Portfolio, Month close, Decision flow, Recovery scenarios, Action center, Opportunities, Execution, Learning, Advisor, Integrations, Reschedule list / Contact Center tasks.
4. **Alert subscriptions model** (guide B4b) replaces the earlier "one shared recipient list for all four types": one list of Instant alert / Start-of-day / End-of-day subscriptions, with scope (account, BU, group, specialty, doctor, diagnosis), Send when (Warning and/or Over limit; expected types follow), people, Teams link, send time, active. Level alerts became subscriptions with a level scope.
5. **Demo controls** (data set, role, Reset, Run to close, show later phases) live in a **Test tools** menu item shown only on mock data. Role comes from `UserRepository.currentUser()` (Dataverse security role later).
6. Removed the **Visits** KPI card from the figures strip (Limit status, Drill-down).

## Where things are

| Area | Files |
|---|---|
| Calculations (pure) | `src/domain/engine/` — `readModel.ts` (counting), `limits.ts` (figures, status, forecast), `alerts.ts` (alerts, subscriptions delivery), `summaries.ts`, `mapping.ts`, `drill.ts` |
| Types, words, roles | `src/domain/types.ts`, `constants.ts` (`STATUS_LABEL` = the one status mapping), `permissions.ts` |
| State and navigation | `src/state/AppStore.tsx` (history entries, Back, `go`, `deepen`, `useViewState`), `src/navigation.ts` |
| Shell | `src/ui/shell/Shell.tsx` (top bar, side navigation, filter bar, Test tools) |
| Phase 1 screens | `src/ui/screens/monitor/` (Overview, LimitStatus, DrillDown), `act/Alerts.tsx`, `manage/` (LimitRules, Subscriptions, SystemSettings, ActivityLog, Mapping, SetupForms) |
| Styles | `src/styles/app.css` |
| Mock data | `src/data/mock/` (demo, T1/T2 teaching, V7 replay, test snapshots; people directory in `seedSetup.ts`) |
| SQL snapshots | `src/domain/engine/snapshots.ts` (snapshots → read model, details cut), `src/data/dataverse/chargeSnapshotsDataverse.ts` (Dataverse read), `src/data/mock/testSnapshots.ts` (test copy), `src/config/host.ts` (host detection) |

Limit status bars (`LimitStatus.tsx`, maths in `limits.ts › forecastLimitStatus`): so far = C ÷ N; month end = (C + cf) ÷ (N + nf); next at this pace = cf ÷ nf; next maximum = (L × (N + nf) − C) ÷ nf ("Not possible" when ≤ 0). nf/cf come from the last 7 days (default) or the month-to-date run rate (System settings).

## Run and check

```bash
npm install
npm run dev                      # http://localhost:3000 (port 3000 may be taken: use npx vite --port 3100)
npm run build                    # typecheck + single-file build into dist/
npm run test:calc                # 77 calculation checks (24 on SQL snapshots, 13 on roles, 5 on the data model) + 20 V7 replay checks
ILC_URL=http://localhost:3100/ npm run e2e   # 173 browser checks (Part D checklist + TA shell + SQL snapshots + roles + departments)
```

All of the above passed at the end of the session. There is no lint script.

## 18 Dec 2026: SQL snapshots connected

- Source data now comes from SQL (DWH) through two Dataflows into `ilc_chargeperuniquepatient` (summary) and `ilc_chargeperuniquepatientdetails` (drill-down). Both tables are added as data sources and read by the "SQL snapshots" data set (default inside the Power Apps host). How they are read, and what is exact and what is estimated: `docs/DATAVERSE-READINESS.md` › SQL snapshots.
- Dataverse solution reviewed (read only, pac CLI): `docs/DATAVERSE-SOLUTION-REVIEW.md` (contains internal Dataflow ids: check before sharing). Schema changes it recommends wait for the product owner's approval.
- Departments' real logical name is `cr603_chklst_departments`.

## 18 Dec 2026: Dataverse security roles

- Three roles created in the admin center: `Insurance Limit Control - Admin`, `- User`, `- View Only`. The app reads the signed-in user's roles (direct and through teams) in the host and maps them Admin > User > View Only; none → No access page. Details and the privileges the roles need: `docs/DATAVERSE-READINESS.md` › Security roles.
- The earlier B7 roles (OPD Coordinator, Management, Contact Center) have no Dataverse role: they are offered in Test tools only with the later-phase screens on.
- On 18 Dec no user held any of the three roles yet. **Enforcement is off** (`src/config/security.ts`, `ENFORCE_DATAVERSE_ROLES = false`) while developers share the app: everyone is Admin with Test tools. Turn it on at go-live.

## 18 Dec 2026: data model in Chen notation (17 Dec update) applied

- Limit rule has no metric column: the limit group decides patients or patient-nights.
- No Department table: department codes map straight to a limit group (name, code, group); care units name their limit group. The Departments reference list is gone from the app.
- Contact Center flag messages removed from Setup.
- A charge without a unit code counts in the unit of the night stay of the same visit and day; a discharge-day charge goes to the last night's unit (`unitResolver`, mapping.ts).
- Dataverse changes from the model are listed for approval, not made.

## 18 Dec 2026: Bupa only

- Dataverse (data only, no schema change): the only lookups to Account in the solution are Limit Rule › Account and Alert Recipient › Account. All 5 Limit Rules and 5 Alert Recipients now point to the Bupa account (they were empty). Done with `pac data import`; checked afterwards by fetch.
- Code App: the "SQL snapshots" data set has Bupa as its only account, with rules for Bupa only (`SNAPSHOT_ACCOUNT_IDS` in `src/data/mock/mockRepositories.ts`). Its test copy outside the host keeps Bupa rows only (`createTestSnapshots(..., contractors)`).
- The demo, teaching and V7 data sets still have Tawuniya, MedGulf and GIG as test fixtures: the calculation checks are tuned to them.

## Open items

- Confirmed 18 Dec: **amounts are SAR** (the Dataverse Limit Rule column is still Money in EGP: change pending approval). **INP and ICU have no data source yet**: on the SQL snapshots they show "No data source yet" (`noSource` in the store).
- SQL snapshots: no business unit (figures are "All hospitals", rules must be for All BUs); a contractor code instead of the name; confirm why the 16 and 17 Dec summaries are identical.
- The monitored month is fixed to December 2026 (`src/domain/calendar.ts`): make it follow the latest DataDate before January.
- Setup (accounts, limit rules, mappings) is still mock: Bupa's limit and the "OPD & ER" / "Outpatient" / "ER" department mappings live only in the test setup until the setup tables are connected.

- Part C "later" changes (L1–L9) of the build guide.
- Dataverse: connect tables as they are created; Departments columns to verify; people and current user from systemuser + security roles.
- Power Automate flows for Teams delivery, scheduled summaries and the system rows of the Activity log (simulated in the mock).
- Reload keeps the screen but not in-memory context (filters, open sections).
