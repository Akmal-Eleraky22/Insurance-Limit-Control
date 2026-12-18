# Brief: review the Insurance Limit Control Dataverse tables (18 Dec 2026)

This brief is for the Claude Code session that has Dataverse access. Read `docs/SESSION-HANDOVER.md` first for the app context, then this file.

## Rules for this task

- **Read only.** Do not create, change or delete any table, column, relationship, key, view, form, flow or record. Do not remove anything from the solution. The owner reviews the plan first and will ask for changes later.
- **Inspect the real environment, don't guess.** Every statement about a table must come from what you actually read in Dataverse. If something cannot be read, say so and say why.
- Environment: `https://org319b4ea9.crm4.dynamics.com/`. Environment ID `9ce6fb09-5b63-e9f4-9185-b707b4b3425e`. Org ID `540fe41e-52da-f011-89f5-000d3ab6006e`. Solution: **Insurance Limit Control**.
- Do not change the Code App in this task.
- Write the results to `docs/DATAVERSE-SOLUTION-REVIEW.md` (sections listed at the end). A separate session will continue from that file, so put facts in it, not only in the chat.

## What changed

The original design had Dataverse source tables for the operational data: **Patient, Visit, Charge, Night Stay, Appointment, Specialty, Doctor, Diagnosis**. That is no longer how the source data arrives. It now comes from SQL/DWH through **Power Platform Dataflows**, into two Dataverse tables loaded once a day. The owner does not want to recreate the SQL operational model in Dataverse.

### Table 1: Charge Per Unique Patient (summary / KPI)

- SQL source `dbo.ChargePerUniquePatient`.
- Columns: DateMonth, ContractorEnName, Charge, UniquePatient, ChargePerUniquePatient, Department, plus **DataDate**, added in Power Query.
- The Dataflow runs at about 12:00. The SQL data is ready at about 11:00. So **DataDate = run date − 1 day**.
- This is the **authoritative** Charge Per Unique Patient KPI, with the true distinct-patient count already applied in SQL. Example: Bupa, OPD & ER, Charge 1,091,943.29, Unique Patient 795, CPUP 1,373.51.
- The app must never rebuild the denominator by adding up the details table.

### Table 2: Charge Per Unique Patient Details (drill-down)

- SQL source `dbo.ChargePerUniquePatientDetails`.
- Columns: DateMonth, ContractorEnName, MedicalDepartment, SpecialtyDesc, DoctorKey, DoctorName, ServiceID, ServiceEnName, Charge, UniquePatient, ChargePerUniquePatient, DataDate.
- Supports analysis Contractor → Medical Department → Specialty → Doctor → Service.
- UniquePatient is unique only **within its row's grouping**. It must not be added up across rows. Example: the summary says 795, but adding the detail rows could give 3,000+.

### Cumulative daily snapshots

- The SQL data is cumulative month to date. Each day's load is kept as a separate snapshot. For example, Doctor A shows 1 patient on 16 Dec and 3 on 17 Dec, and the app reads 3 for 17 Dec, never 1 + 3.
- **DataDate is an as-of (snapshot) date, not a transaction date.** The month-to-date position on 30 Dec is the 30 Dec snapshot.
- History is kept on purpose, for trends. Roughly **3 months** of snapshots are retained, with an automated clean-up later.
- **No snapshot key / alternate key was added, on purpose.** Do not recommend one unless there is a concrete reason.

### Shared tables: use them, do not duplicate them

- **Account**: the standard table.
- **Business Unit** (`businessunit`).
- **Department**: logical name given as `cr603_chklist_departments`. That name and `cr603_chklist_department` both returned "not found" from the metadata endpoint on 17 Dec, so **find the real table**.
- These are shared. Never recommend deleting them. Do not recommend Insurance Limit Control duplicates without a very strong technical reason.

## What to inspect

1. **Every table in the Insurance Limit Control solution:** columns (type, required, length, precision, behaviour of date columns), primary name column, relationships and lookups, alternate keys, views, forms. Also note which tables are shared or standard, and which were made for this solution.
2. **The old source tables:** Patient, Visit, Charge, Night Stay, Appointment, Specialty, Doctor, Diagnosis. For each: relationships, columns, **dependencies** (what uses it, including outside this solution), flows, views, forms, and whether the Code App references it. Explain whether it still adds real value now that the snapshot tables exist. Example: does Doctor add anything when the details table already has DoctorKey and DoctorName?
3. **Configuration and runtime tables, whatever exists:** Limit Rule, Alert, Alert Recipient / alert configuration, Level Alert, General / System Setting, Daily Status, Change Log / Activity Log, Action, Action Type, Reschedule Item, any Subscription table, any Dotcare Mapping table, Care Unit, Unmapped Code, Month Close, Recovery Plan, and anything else in the solution. Compare each with what the current Phase 1 app uses (see "Current app" below).
4. **The two new snapshot tables themselves:**
   - column types, required fields, primary name, DataDate (should be Date only, behaviour "Date only"), decimal precision of the money and average columns, whole-number columns, text lengths;
   - columns created that aren't needed;
   - whether any relationship or key is needed;
   - whether the schema supports fast filtering by DataDate + contractor + department.
5. **Cloud flows and dataflows** in the solution that read or write these tables.

## Current app (Phase 1) — what the tables must support

- Repository pattern: UI → logic → repository → mock now → Dataverse later. The table registry is in `src/config/dataverseTables.ts`. Only `businessunit` is connected, through a generated service.
- **Business rules:**
  - OPD + ER share one limit: charges ÷ unique patients across OPD and ER.
  - **INP and ICU** each have their own limit: charges ÷ **patient-nights**.
  - Limits are configuration: **Limit Rule** per Account + Business Unit (or "All") + limit group (OPD & ER / INP / ICU). Each rule holds the limit, Warning from %, Over limit from %, patients or nights needed, Busy day above, and Valid from / to.
- **Alerts:** four types, Warning, Over limit, Expected warning and Expected over limit. Every alert is open until acknowledged (AcknowledgedBy / AcknowledgedOn).
- **Alert subscriptions** replaced the old one-recipient-list and Level Alert design.
  - One table holds subscriptions of type Instant alert, Start-of-day summary and End-of-day summary.
  - Each has a scope (Account, BU, group, specialty, doctor, diagnosis), Send when (one alert type: Warning, Over limit, Expected warning or Expected over limit), people, Teams link, send time and Active.
  - Summaries are not alerts.
- **System settings:** drill-down minimum, default group, start- and end-of-day times, forecast method (last 7 days or month-to-date run rate), charge basis.
- **Activity log:** read only. Records rule, setting and subscription changes (old and new value), alerts raised and acknowledged, actions, and messages sent.
- **Dotcare code mapping:** exact, unique codes, plus a daily check for unmapped incoming codes.
- **Hidden later-phase features** (code kept): Patients, Drivers, Portfolio, Month Close, Decision Flow, Recovery Scenarios, Action Center, Opportunities, Execution, Learning, Advisor, Integrations, Reschedule list, Contact Center tasks. Tables only for these features → **KEEP FOR LATER** if they still fit the plan. Say separately if the new architecture makes them obsolete.

## Gaps already found from the app's code (check them against the real tables)

1. **Patient-nights:** INP/ICU need patient-nights, but the summary table only has UniquePatient. Ask the DB team whether the INP/ICU rows use nights; if not, add a PatientNights column.
2. **Business Unit:** rules and alerts work on Account + BU + group. Neither table shows a BU. Find out whether the source or the dataflow provides BU anywhere, whether the SQL source is for one BU only, or whether the DB team must add it. **Do not invent a BU mapping.** Flag it for the DB team.
3. **Account by name:** the source has ContractorEnName, while the app matches accounts by exact Dotcare code. A contractor code from SQL would be safer.
4. **Department → limit group:** the Department and MedicalDepartment values must map to OPD & ER / INP / ICU. List the actual values if they can be read.
5. **Drill-down grain:** detail rows are exact only at doctor × service. Specialty and doctor averages would need SQL subtotal rows, for example with a level column. Date-range drill-down can't be derived from cumulative snapshots.
6. **No diagnosis column:** this affects the diagnosis scope of subscriptions and the diagnosis drill level.
7. **No visit type:** the drill-down's OPD / ER split has no source.
8. **No alternate key:** a Dataflow re-run on the same day inserts duplicate snapshot rows. This is a concrete risk, and the owner decides whether it justifies a key (DataDate + contractor + department [+ BU]) or the app keeps only the latest row.

Already reasoned as fine; confirm:

- reading one DataDate for month to date;
- forecast pace = snapshot(d) − snapshot(d−7) for charge and unique patients;
- snapshot tables keeping SQL values as plain text, without lookups.

## Relationships: owner's view to verify

- The **snapshot tables are analytical read models**. SQL values (ContractorEnName, MedicalDepartment, SpecialtyDesc, DoctorKey, DoctorName, ServiceID, ServiceEnName) are probably better kept as plain values than turned into lookups. Verify for Account, BU, Department, Specialty, Doctor, Service and Diagnosis.
- **Configuration tables are different.** For example, Limit Rule may legitimately look up Account, Business Unit and Department / limit group, because those are controlled entities.
- Keep **analytical** and **configuration** relationships clearly separate. Add a lookup only when it gives real value.

## Output: `docs/DATAVERSE-SOLUTION-REVIEW.md`

Write it so the owner can understand and act on it, not only as an architecture report.

1. **What was inspected and how** (tool and date), and anything that couldn't be read.
2. **Raw inventory:** every table in the solution with its logical name, its columns (type, required, length or precision), relationships, keys, views, forms, flows, and the dependencies found.
3. **Decision table:** `| Table | Current purpose | Decision | Why | Changes required | Relationships |`. Decisions: KEEP, KEEP BUT MODIFY, KEEP FOR LATER, SUPERSEDED, REMOVE IF SAFE. Always separate "remove from solution" from "delete from the environment". Shared tables are never deleted.
4. **Final target table list,** in groups:
   - A. shared tables;
   - B. SQL/Dataflow snapshot tables;
   - C. configuration tables;
   - D. runtime tables;
   - E. later-phase tables;
   - F. tables to remove or supersede.
5. **Relationship map** (simple text diagram). For every recommended lookup, say why it must exist. For every major lookup not recommended, say why not, especially for the two snapshot tables.
6. **Business Unit finding** (point 2 above), with the evidence.
7. **Ordered checklist** the owner can follow in Power Apps, with exact steps:
   - "Table.Column → lookup to Table" for each relationship;
   - exact columns to add or remove;
   - what replaced each table proposed for removal;
   - questions for the DB team;
   - Dataflow mapping changes;
   - Code App repository changes;
   - deletes only after dependency checks.
8. **Open questions for the DB team.**
