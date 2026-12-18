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
  "businessUnits" | "setup" | "actionTypes" | "dotcareFeed" | "chargeSnapshots" | "operations" | "planning",
  SourceKind
> = {
  /** Existing standard table `businessunit`. Generated service: src/generated/services/BusinessunitsService.ts */
  businessUnits: "mock",
  /** Insurance Limit Control tables still being created (limit rules, accounts, mappings, alert subscriptions, ...). */
  setup: "mock",
  /**
   * Action types: Dataverse table ilc_actiontype, read and written by Settings › Action types. Like the snapshots,
   * only for the "SQL snapshots" data set inside the Power Apps host; the demo data sets keep the prototype's types.
   */
  actionTypes: "dataverse",
  /** Read-only Dotcare feed (patients, visits, charges, night stays, appointments). */
  dotcareFeed: "mock",
  /**
   * SQL snapshots loaded daily by the Dataflow: ilc_chargeperuniquepatient and ilc_chargeperuniquepatientdetails.
   * "dataverse": the "SQL snapshots" data set reads the real tables when the app runs in the Power Apps host
   * and opens on it. Outside the host (npm run dev, e2e) that data set uses a test copy built from the demo data.
   */
  chargeSnapshots: "dataverse",
  /** System-created records: alert acknowledgements, actions, Activity log rows, reschedule items. */
  operations: "mock",
  /** Recovery plans, saved scenarios, prospects and execution. */
  planning: "mock",
};
