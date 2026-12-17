# Dataverse readiness

Screens never touch data directly. They read `useApp()` (src/state/AppStore.tsx), which calls the repository interfaces in `src/data/repositories.ts`. Phase 2 replaces the mock implementations one repository at a time and flips the switch in `src/config/dataSources.ts`.

No Insurance Limit Control logical names have been invented. Unknown names are `null` in `src/config/dataverseTables.ts`.

## Connected or existing

| Table | Status | Where |
|---|---|---|
| Business Unit (`businessunit`) | Data source added; typed service generated (`src/generated/services/BusinessunitsService.ts`). Repository implemented: `DataverseReferenceRepository.listBusinessUnits()` (businessunitid, name, isdisabled). Switch `businessUnits: "dataverse"` when running in the Code App host. | `src/data/dataverse/referenceDataverse.ts` |
| Departments | **Handover logical name is `cr603_chklist_departments`.** Verify access and columns before enabling the connection. `cr603_chklist_departments` and `cr603_chklist_department` both returned 404 from the metadata endpoint on 17 Dec 2026. Fill `DEPARTMENT_TABLE`, run `pa app add data-source --connector dataverse --table cr603_chklist_departments`, implement `listDepartments()`. | same file |

The Business Unit table has no Dotcare code column. BU, department and care-unit Dotcare codes are held in the Insurance Limit Control mapping (`buMappings`, `departmentMappings`, `careUnits`), keyed by the Dataverse record id. When switching BUs to Dataverse, the mapping rows must reference real `businessunitid` values (the mock uses `bu-ahj`, `bu-2`).

## Methods to implement per table (being created)

| Repository method | Table(s) | Read / write | Used by |
|---|---|---|---|
| `ReferenceDataRepository.listPeople()` | System user + security roles | read | Alert subscriptions › People |
| `UserRepository.currentUser()` | System user + security roles of the signed-in user | read | role and menu (B7) |
| `SetupRepository.load()` | Account, Limit rule, Alert subscription, Action type, General setting, Dotcare code mapping, Care unit | read | every screen |
| `upsert("accounts" \| "rules" \| "subscriptions" \| "actionTypes" \| "buMappings" \| "departmentMappings" \| "careUnits", record)` | the matching table | create / update | Settings forms, Unmapped Dotcare codes › Save |
| `remove("subscriptions", id)` | Alert subscription | delete | Settings › Alert subscriptions › Remove |
| `saveSingleton("defaults" \| "general", value)` | General setting | update | Settings › System settings |
| `appendDuplicateAttempt(entry)` | Change log or a duplicate-attempt table (to decide) | create | Dotcare mapping › Duplicate attempts |
| `DotcareFeedRepository.loadMonth()` | Patient, Visit, Charge (with unit code), Night stay, Appointment | read | engine read model |
| `OperationsRepository.load()` | Alert (acknowledgements), Action, Activity log, Reschedule item, notifications, Month close | read | Alerts and actions, Activity log |
| `appendActivity(entries)` | Activity log | create | every Settings save, Acknowledge, Create / update action |
| `acknowledge(alertId, ack)` | Alert | update | Acknowledge button |
| `upsertAction(action)` | Action | create / update | Create action, Update action |
| `saveReschedule(item)` | Reschedule item | create / update | Reschedule list |
| `saveNextMonthRequest(request)` | next-month request table (to decide) | create / update | Patients › Request January alternative, Contact Center › Booked / declined |
| `addNotification(note)` | notification log or Teams flow (to decide) | create | action tasks, reschedule tasks, plan approvals |
| `saveMonthClose(snapshot)` | Month close (Phase 2) | create / delete | Month close |
| `PlanningRepository.loadProspects / loadPlans / savePlan` | CRM audience source + recovery plan tables (to decide) | read / write | Plan screens |

## Notes for the real data

- **Alerts** are calculated by the engine from daily status (replayed per day). In production the "Daily status" and "Alert" tables can be written by a scheduled job; the UI only needs alert ids and acknowledgement records.
- **Alert subscriptions** drive delivery. Instant alerts: when an Alert row is created, a flow finds active subscriptions whose scope matches and whose Send when covers the alert (expected types follow Warning / Over limit), posts to the Teams link and/or chats the people, and writes an Activity log row "Message sent". A subscription with a specialty, doctor or diagnosis also raises alerts for that level; doctor-level subscriptions only reach the Insurance team and OPD Coordinators.
- **Summaries** (Start-of-day, End-of-day) are content builders in `domain/engine/summaries.ts`, one per summary subscription at its send time. They are not alerts.
- **Activity log** rows written by the system (Alert raised, Message sent) are derived in the mock; in production the flows write them.
- **Daily unmapped check** (`domain/engine/mapping.ts › unmappedCheck`) needs, per visit: visit id, day, account code, BU code, department code, unit code, visit type; and per charge line: unit code.
- **Dotcare codes** are compared exactly (case-sensitive, never trimmed). Codes are unique across all of Setup.
- **Patient-nights** come from night stays (one patient, one night, one unit group). INP and ICU charges are attributed by the unit code on each charge line.
- **Coverage review** (`DotcareFeed.coverageReview`) and next-month appointments (appointments after the month end) are used by the Patients rebooking check; the real source of coverage/eligibility is still to be decided.
- **Forecast method** is a General setting: last-7-days pace (default) or month-to-date run rate (Synapse V7).
- **Planning assumptions** (conversion 25%, SAR 5 per assignment, capacity share 35%, 400 trials) are General settings, not confirmed rules.

## Web resource (Phase 3)

The UI has no router library and no direct SDK calls outside `src/generated` and `src/data/dataverse`. The web-resource build can alias `@microsoft/power-apps/data` to a Web API shim, as in the Networking Module project.
