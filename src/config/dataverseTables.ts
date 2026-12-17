/**
 * Dataverse table registry.
 *
 * ONLY names that have been confirmed are filled in. Everything else is `null` on purpose:
 * the Insurance Limit Control tables are still being created and their logical names, column
 * names, lookups and choice values must come from the real schema, not be guessed here.
 *
 * When a table is ready: fill in its entry, add it with
 *   pa app add data-source --connector dataverse --table <logicalName>
 * then implement the matching repository in src/data/dataverse and flip src/config/dataSources.ts.
 */
export interface TableRef {
  /** What the app uses the table for. */
  purpose: string;
  /** Logical name, or null while unknown. */
  logicalName: string | null;
  /** Feature numbers from the tables-and-features document that read or write it. */
  features: string[];
  status: "connected" | "existing" | "being-created" | "dotcare-feed";
}

export const DATAVERSE_TABLES: Record<string, TableRef> = {
  businessUnit: {
    purpose: "Business units (AHJ and the other hospitals). Shared list.",
    logicalName: "businessunit",
    features: ["01-07 Setup", "10 Overview", "all filters"],
    status: "connected",
  },
  department: {
    purpose:
      "Departments. Shared list. Verify columns and access before connecting.",
    logicalName: "cr603_chklist_departments",
    features: ["02 Limit rules", "10 Overview", "Dotcare mapping"],
    status: "existing",
  },
  account: { purpose: "Insurance account with its Dotcare code", logicalName: null, features: ["01"], status: "being-created" },
  limitRule: { purpose: "Limit per account, BU (or all) and limit group, with Warning from, Over limit from, patients or nights needed, Busy day above and validity dates", logicalName: null, features: ["02", "03"], status: "being-created" },
  alertSubscription: { purpose: "Alert subscriptions: instant alerts (Send when Warning / Over limit, expected types follow) and Start-of-day / End-of-day summaries, with scope (account, BU, group, specialty, doctor, diagnosis), people, Teams link, send time and Active", logicalName: null, features: ["B4b"], status: "being-created" },
  actionType: { purpose: "List of actions people can choose from", logicalName: null, features: ["05"], status: "being-created" },
  generalSetting: { purpose: "System settings: drill-down minimum, default view, summary default times, forecast method, charge basis (C1)", logicalName: null, features: ["B4c"], status: "being-created" },
  activityLog: { purpose: "Activity log: rule, setting and subscription changes (old and new value), alerts raised and acknowledged, actions, messages sent. Read only.", logicalName: null, features: ["B4d"], status: "being-created" },
  dotcareCodeMapping: { purpose: "Dotcare code for BUs, departments and care units, with the record each maps to", logicalName: null, features: ["Mapping", "Daily unmapped check"], status: "being-created" },
  careUnit: { purpose: "Care unit (clinic, ER, ward, ICU) with its Dotcare unit code and department", logicalName: null, features: ["INP/ICU attribution"], status: "being-created" },
  dailyStatus: { purpose: "Result per limit rule per day", logicalName: null, features: ["10", "11", "12"], status: "being-created" },
  alert: { purpose: "Alert created when a status gets worse; AcknowledgedBy / AcknowledgedOn (open until acknowledged, no Needs acknowledgement field)", logicalName: null, features: ["30", "B8"], status: "being-created" },
  action: { purpose: "Task for a team with due date, progress and average before and after", logicalName: null, features: ["31", "32"], status: "being-created" },
  rescheduleItem: { purpose: "Coordinator decision on one appointment with the clinical reason", logicalName: null, features: ["33"], status: "being-created" },
  unmappedCode: { purpose: "Daily list of incoming Dotcare codes not found in Setup", logicalName: null, features: ["Daily unmapped check"], status: "being-created" },
  monthClose: { purpose: "Frozen month figures (Phase 2)", logicalName: null, features: ["50"], status: "being-created" },
  recoveryPlan: { purpose: "Approved recovery plan versions and saved scenarios", logicalName: null, features: ["Recovery planning"], status: "being-created" },
  patient: { purpose: "Dotcare patient (ID only)", logicalName: null, features: ["read only"], status: "dotcare-feed" },
  visit: { purpose: "Dotcare visit with type, account, BU, department and unit codes", logicalName: null, features: ["read only"], status: "dotcare-feed" },
  charge: { purpose: "Dotcare billed line with unit code, specialty and doctor", logicalName: null, features: ["read only"], status: "dotcare-feed" },
  nightStay: { purpose: "Dotcare night in INP or ICU, one per patient per night", logicalName: null, features: ["26"], status: "dotcare-feed" },
  appointment: { purpose: "Dotcare booking", logicalName: null, features: ["33", "52"], status: "dotcare-feed" },
};
