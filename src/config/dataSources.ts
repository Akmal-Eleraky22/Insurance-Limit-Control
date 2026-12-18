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
  "businessUnits" | "setup" | "dotcareFeed" | "chargeSnapshots" | "operations" | "planning",
  SourceKind
> = {
  /** Existing standard table `businessunit`. Generated service: src/generated/services/BusinessunitsService.ts */
  businessUnits: "mock",
  /**
   * Insurance Limit Control setup tables: account, limit rule, department group, action type, alert subscription and
   * system settings, with the recipients of a subscription (src/data/dataverse/setupDataverse.ts). Live only for the
   * "SQL snapshots" data set inside the host. BU codes and care units have no table yet. Keep this and `operations` the same.
   */
  setup: "dataverse",
  /** Read-only Dotcare feed (patients, visits, charges, night stays, appointments). */
  dotcareFeed: "mock",
  /**
   * SQL snapshots loaded daily by the Dataflow: ilc_chargeperuniquepatient and ilc_chargeperuniquepatientdetails.
   * "dataverse": the "SQL snapshots" data set reads the real tables when the app runs in the Power Apps host
   * and opens on it. Outside the host (npm run dev, e2e) that data set uses a test copy built from the demo data.
   */
  chargeSnapshots: "dataverse",
  /**
   * Daily results, alerts (and their acknowledgement), actions and Activity log rows (src/data/dataverse/operationsDataverse.ts).
   * Daily results and alerts are read; a Power Automate flow, or the Admin-only "Refresh now", writes them.
   * Reschedule items and later-phase records have no table and stay in the session.
   */
  operations: "dataverse",
  /** Recovery plans, saved scenarios, prospects and execution. */
  planning: "mock",
};
