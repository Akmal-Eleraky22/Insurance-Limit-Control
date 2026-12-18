/**
 * Dataverse table registry.
 *
 * ONLY names that have been confirmed are filled in. Everything else is `null` on purpose.
 * The ilc_ names below were read from the Insurance Limit Control solution in "DT New" on 18 Dec 2026
 * (see docs/DATAVERSE-SOLUTION-REVIEW.md). "existing" means the table is there but the app does not use it
 * yet: its columns still change per the review, so its service is generated only after that.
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
  status: "connected" | "existing" | "being-created" | "dotcare-feed" | "superseded";
}

export const DATAVERSE_TABLES: Record<string, TableRef> = {
  chargeSummary: {
    purpose: "Charge Per Unique Patient: daily cumulative SQL snapshot per DataDate, contractor and department (charge, distinct patients). Authoritative month-to-date figures. Loaded by Dataflow.",
    logicalName: "ilc_chargeperuniquepatient",
    features: ["10 Overview", "11 Limit status", "Alerts"],
    status: "connected",
  },
  chargeDetails: {
    purpose: "Charge Per Unique Patient Details: same snapshot by medical department, specialty, doctor and service. Patients are distinct within a row only. Drill-down.",
    logicalName: "ilc_chargeperuniquepatientdetails",
    features: ["12 Drill-down", "Limit status by specialty"],
    status: "connected",
  },
  systemUser: {
    purpose: "Signed-in user: its security roles (systemuserroles_association) and teams (teammembership_association). Decides the app role.",
    logicalName: "systemuser",
    features: ["Security roles", "B7"],
    status: "connected",
  },
  team: {
    purpose: "Teams of the signed-in user: roles held through a team (teamroles_association).",
    logicalName: "team",
    features: ["Security roles"],
    status: "connected",
  },
  businessUnit: {
    purpose: "Business units (AHJ and the other hospitals). Shared list.",
    logicalName: "businessunit",
    features: ["01-07 Setup", "10 Overview", "all filters"],
    status: "connected",
  },
  department: {
    purpose:
      "Shared Departments table. NOT used: the 17 Dec data model removed the Department table; department codes map straight to a limit group in the ILC setup.",
    logicalName: "cr603_chklst_departments",
    features: [],
    status: "superseded",
  },
  account: { purpose: "Insurance account with its Dotcare code", logicalName: null, features: ["01"], status: "being-created" },
  limitRule: { purpose: "Limit per account, BU (or all) and limit group, with Warning from, Over limit from, patients or nights needed, Busy day above and validity dates", logicalName: "ilc_limitrule", features: ["02", "03"], status: "existing" },
  alertSubscription: { purpose: "Alert subscriptions: instant alerts (Send when Warning / Over limit, expected types follow) and Start-of-day / End-of-day summaries, with scope (account, BU, group, specialty, doctor, diagnosis), people, Teams link, send time and Active", logicalName: null, features: ["B4b"], status: "being-created" },
  actionType: { purpose: "List of actions people can choose from", logicalName: "ilc_actiontype", features: ["05"], status: "existing" },
  generalSetting: { purpose: "System settings: drill-down minimum, default view, summary default times, forecast method, charge basis (C1)", logicalName: "ilc_generalsetting", features: ["B4c"], status: "existing" },
  activityLog: { purpose: "Activity log: rule, setting and subscription changes (old and new value), alerts raised and acknowledged, actions, messages sent. Read only.", logicalName: "ilc_changelog", features: ["B4d"], status: "existing" },
  dotcareCodeMapping: { purpose: "Dotcare code for BUs, departments and care units, with the record each maps to", logicalName: null, features: ["Mapping", "Daily unmapped check"], status: "being-created" },
  careUnit: { purpose: "Care unit (clinic, ER, ward, ICU) with its Dotcare unit code and department", logicalName: null, features: ["INP/ICU attribution"], status: "being-created" },
  dailyStatus: { purpose: "Result per limit rule per day", logicalName: "ilc_dailystatus", features: ["10", "11", "12"], status: "existing" },
  alert: { purpose: "Alert created when a status gets worse; AcknowledgedBy / AcknowledgedOn (open until acknowledged, no Needs acknowledgement field)", logicalName: "ilc_alert", features: ["30", "B8"], status: "existing" },
  action: { purpose: "Task for a team with due date, progress and average before and after", logicalName: "ilc_action", features: ["31", "32"], status: "existing" },
  rescheduleItem: { purpose: "Coordinator decision on one appointment with the clinical reason", logicalName: "ilc_rescheduleitem", features: ["33"], status: "existing" },
  unmappedCode: { purpose: "Daily list of incoming Dotcare codes not found in Setup", logicalName: null, features: ["Daily unmapped check"], status: "being-created" },
  monthClose: { purpose: "Frozen month figures (Phase 2)", logicalName: null, features: ["50"], status: "being-created" },
  recoveryPlan: { purpose: "Approved recovery plan versions and saved scenarios", logicalName: null, features: ["Recovery planning"], status: "being-created" },
  // Patient-level Dotcare tables: replaced by the SQL snapshots above (no such tables exist in the solution).
  patient: { purpose: "Dotcare patient (ID only). Replaced by the SQL snapshots.", logicalName: null, features: ["read only"], status: "superseded" },
  visit: { purpose: "Dotcare visit with type, account, BU, department and unit codes. Replaced by the SQL snapshots.", logicalName: null, features: ["read only"], status: "superseded" },
  charge: { purpose: "Dotcare billed line with unit code, specialty and doctor. Replaced by the SQL snapshots.", logicalName: null, features: ["read only"], status: "superseded" },
  nightStay: { purpose: "Dotcare night in INP or ICU, one per patient per night", logicalName: null, features: ["26"], status: "dotcare-feed" },
  appointment: { purpose: "Dotcare booking", logicalName: null, features: ["33", "52"], status: "dotcare-feed" },
};
