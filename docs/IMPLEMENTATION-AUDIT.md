# Insurance Limit Control implementation audit

17 December 2026 · Power Apps Code App · Local mock configuration

## What was already working

The original TypeScript build, calculation suites and Playwright smoke test passed. The original smoke test required a full-width layout without a sidebar. The earlier Synapse panel was absent. The app exposed a role-filtered navigation contract and hash links, but browser history tracked only the destination screen.

| Area | Screens retained |
| --- | --- |
| Monitor | Overview, Limit status, Drill-down, Patients, Drivers, Portfolio, Month close |
| Act | Alerts and actions, including tasks, rescheduling, messages and summaries |
| Manage | Setup, Dotcare mapping, Integrations and roadmap |
| Plan | Decision flow, Recovery scenarios, Action center, Opportunities, Execution, Learning, Advisor |

Setup already had 11 tabs covering accounts, business units, departments and care units, limit rules, thresholds, recipients, scheduled summaries, action types, general settings, data feed and change log. Insurance Admin can edit. Insurance Analyst can review. Other roles cannot open Setup. The role picker simulates access locally. Production access still needs server-side security.

## Rules checked

- The read model groups charges by account, business unit and limit group. OPD and ER share one monthly denominator of distinct patient IDs. Repeated visits count once. INP and ICU use separate patient-night totals. Charge attribution uses mapped unit codes. The limit amount comes from the effective rule.
- Warning and Over Limit track actual results. Expected Warning and Expected Over Limit track forecasts. All four use the same scoped recipients. Existing doctor-level privacy restrictions still apply.
- Start-of-Day and End-of-Day use separate schedule settings and summary generation. They appear in message history but do not create operational alerts or acknowledgements.
- Daily validation checks incoming mock records against Setup. The Contact Center receives permitted messages and tasks without a patient-account search.

## Changes made

The single sidebar consumes the existing navigation contract. Sidebar selections open top-level screens. In-app links, expanded drill levels and patient details support contextual Back. The browser stores a numeric history identifier. Up to 150 recent views retain in-memory context within the current role and scenario. Reloading loses that context. Dialog Back dismisses the dialog without saving.

Setup lists gained search and status filters. Configured codes can be edited directly in Dotcare mapping. The previous setting that allowed code reuse across types was removed. Matching remains exact and case-sensitive. Inactive codes remain reserved and incoming records without active mappings appear in validation. Recipient removal requires confirmation.

## Integration status

All six data sources remain in mock mode. React uses AppStore and repository interfaces. Setup changes, acknowledgements, operational work and planning data are session-only. The generated Business Unit service targets `businessunit`. The handover identifies Departments as `cr603_chklist_departments`. Earlier metadata checks reported a 404. Verify access, columns and the generated service before enabling that source. The remaining schema, live Dotcare feed, scheduled checks and message delivery are pending. No publication or live writes were performed.

## Local checks

Run `npm.cmd run build` and `npm.cmd run test:calc`. With the app running on port 3000, run `npm.cmd run e2e`. These checks cover the mock application. Embedded Power Apps hosting and live Dataverse behavior require separate validation.

## Consolidation review (17 December 2026, after the Codex changes)

The Talent Acquisition build was rendered and its computed styles were measured, then compared with this app screen by screen.

**Shell and sidebar.** The Codex sidebar used approximate colours, a black-ringed menu button, uppercase section labels and an icon-only compact rail. It now uses Talent Acquisition's measured values: a 232 px glass panel (16 px radius, #cbd5e1 border), 46 px rows at 15 px, 20 px icons with a 1.5 stroke, a soft green active state (#d9f3ea / #126e5c), and group rows with indented children and a left rule. The menu button is the translucent 40 px circle beside the title, and it hides the panel completely. At 1100 px and below the panel becomes a scrolling row. Badged links have accessible labels. The top bar uses Talent Acquisition's pill controls and profile chip.

**Back.** The separate "Back to …" row became Talent Acquisition's 40 px Back icon button beside the page title. Drill levels now name their parent, for example "Back to Cardiology". An alert detail page was added (Alerts › Alert › Back to Alerts). Choosing the screen that is already open in the sidebar returns to its home.

**Setup.** The 11 wrapping tabs became a grouped landing page of section cards, like Talent Acquisition Admin. Each section opens its own page with Back. Codex's search and status filters, forms and validation are kept. The limits section adds a matrix of the limits in force: one OPD & ER shared limit per unique patient, and separate INP and ICU limits per patient-night, with Add or Edit for each. Rule forms show the fixed denominator. Recipient removal uses a confirmation dialog, not `window.confirm`. The recipient and scheduled-summary pages state that they are separate and link to each other.

**Components.** Tabs use the Talent Acquisition sub-navigation rail (white, soft green selection). Dialogs use the Talent Acquisition dialog: an 8 px brand top edge, 12 px radius and no footer band. The redundant in-dialog Back button was removed. Page headings support an eyebrow. Table rules use #e2e8f0. Dead CSS for the old rail, drawer and layout was removed, and the shared what-if type moved to the domain model.

**Checks.** `npm run build`, `npm run test:calc` (44 checks) and `npm run e2e` (114 checks) pass. The e2e suite now covers the Talent Acquisition sidebar sizes, hiding the menu, the Setup landing page with Back and browser Forward, the limits matrix, the shared recipients, separate summaries, the alert detail, the full Overview › Specialty › Doctor › Patient path back and forward, and the narrow layouts at 900 px and 390 px.

## Phase 1 changes from the build guide (17 December 2026)

Source: *Insurance Limit Control – Phase 1 changes: detailed UI & UX build guide* (Digital Transformation). Decisions taken with the product owner: keep the Talent Acquisition design tokens; hide the later-phase screens (code kept, shown only through Test tools); follow the guide's Alert subscriptions model (one list for instant alerts and summaries, with one Send when alert type per subscription); move the demo controls into a mock-only Test tools menu item.

Applied: B1 menu (Monitor; Settings admin only), B2 agreed words everywhere (one status mapping in `STATUS_LABEL`), B3 Overview compact table, B4a Limit rules, B4b Alert subscriptions (replaces level alerts, recipients and the scheduled-summary setup), B4c System settings with Unmapped Dotcare codes, B4d Activity log, B5 two tabs in Alerts and actions, B6 Phase 3 items and the Unmapped KPI removed, B7 demo controls hidden and roles from the current-user service, B8 acknowledge on every alert, B9 one open-alert count, B10 clinical safety note on Limit status, B11 Drill-down fits at 1440 px. Part C (later) was not built.

Checks: `npm run build`, `npm run test:calc` (35 + 20 checks) and `npm run e2e` (Part D checklist and the Talent Acquisition shell) pass.
