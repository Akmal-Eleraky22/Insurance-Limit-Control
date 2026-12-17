/**
 * Which implementation each repository uses.
 *
 *   "mock"      in-memory stand-in data (src/data/mock). Works anywhere, including `npm run dev`.
 *   "dataverse" the real table through the Power Apps SDK. Only works inside the Code App host
 *               (`pa app run` / published app), and only for tables that exist.
 *
 * Phase 1 runs on mock data. Switch a repository to "dataverse" once its table, columns and
 * mapping rows are in place. Screens do not change: they only see the repository interfaces.
 */
export type SourceKind = "mock" | "dataverse";

export const DATA_SOURCES: Record<
  "businessUnits" | "departments" | "setup" | "dotcareFeed" | "operations" | "planning",
  SourceKind
> = {
  /** Existing standard table `businessunit`. Generated service: src/generated/services/BusinessunitsService.ts */
  businessUnits: "mock",
  /** Existing custom table cr603_chklist_departments. Columns pending verification. */
  departments: "mock",
  /** Insurance Limit Control tables still being created (limit rules, accounts, mappings, alert subscriptions, ...). */
  setup: "mock",
  /** Read-only Dotcare feed (patients, visits, charges, night stays, appointments). */
  dotcareFeed: "mock",
  /** System-created records: alert acknowledgements, actions, Activity log rows, reschedule items. */
  operations: "mock",
  /** Recovery plans, saved scenarios, prospects and execution. */
  planning: "mock",
};
