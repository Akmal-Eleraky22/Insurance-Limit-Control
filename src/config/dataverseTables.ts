/**
 * Dataverse table registry.
 *
 * ONLY names that have been confirmed are filled in. Everything else is `null` on purpose.
 * The ilc_ names below were read from the Insurance Limit Control solution in "DT New" on 18 Dec 2026.
 *
 * Status:
 *   connected     the app reads the table (generated service + repository in src/data/dataverse)
 *   generated     added as a data source (generated service in src/generated) but not read yet: the screens
 *                 still use the mock setup. Columns may still change per the approval list in docs/SESSION-HANDOVER.md;
 *                 after a change run  npx pa app refresh data-source
 *   existing      in the solution, no data source yet
 *   being-created not in the solution yet
 *
 * To connect a table: add it with  npx pa app add data-source --connector dataverse --table <logicalName>
 * (if not added yet), implement the matching repository in src/data/dataverse and flip src/config/dataSources.ts.
 */
export interface TableRef {
  /** What the app uses the table for. */
  purpose: string;
  /** Logical name, or null while unknown. */
  logicalName: string | null;
  /** Feature numbers from the tables-and-features document that read or write it. */
  features: string[];
  status: "connected" | "generated" | "existing" | "being-created" | "dotcare-feed" | "superseded";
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
  account: { purpose: "Standard Account table: the insurer, with Dotcare account code (ilc_dotcareaccountcode, unique key) = the contractor text SQL sends. Limit Rule and Alert subscription look up to it. Choice between this table and cr301_account still open.", logicalName: "account", features: ["01"], status: "connected" },
  limitRule: { purpose: "Limit per account, BU (or all) and limit group, with Warning from, Over limit from, patients or nights needed, Busy day above and validity dates", logicalName: "ilc_limitrule", features: ["02", "03"], status: "connected" },
  alertSubscription: { purpose: "Alert subscriptions: instant alerts (Send when Warning / Over limit, expected types follow) and Start-of-day / End-of-day summaries, with scope (account, BU, group, specialty, doctor, diagnosis), people, Teams link, send time and Active. People are in Subscription recipient.", logicalName: "ilc_alertsubscription", features: ["B4b"], status: "connected" },
  subscriptionRecipient: { purpose: "People who receive an alert subscription (subscription → user)", logicalName: "ilc_subscriptionrecipient", features: ["B4b"], status: "connected" },
  departmentGroup: { purpose: "Department group: source department code (unique key) → limit group (OPD & ER, INP, ICU)", logicalName: "ilc_departmentgroup", features: ["Mapping", "Daily unmapped check"], status: "connected" },
  actionType: { purpose: "List of actions people can choose from, with owner team (Owner Team choice = the app's owner teams). Read and written by Settings › Action types for the SQL snapshots data set (src/data/dataverse/actionTypesDataverse.ts).", logicalName: "ilc_actiontype", features: ["05"], status: "connected" },
  generalSetting: { purpose: "System settings: drill-down minimum, default view, summary default times, forecast method, charge basis (C1)", logicalName: "ilc_generalsetting", features: ["B4c"], status: "generated" },
  activityLog: { purpose: "Activity log: rule, setting and subscription changes (old and new value), alerts raised and acknowledged, actions, messages sent. Read only.", logicalName: "ilc_changelog", features: ["B4d"], status: "connected" },
  dotcareCodeMapping: { purpose: "Dotcare code for BUs and care units, with the record each maps to (department codes: see departmentGroup)", logicalName: null, features: ["Mapping", "Daily unmapped check"], status: "being-created" },
  careUnit: { purpose: "Care unit (clinic, ER, ward, ICU) with its Dotcare unit code and department", logicalName: null, features: ["INP/ICU attribution"], status: "being-created" },
  dailyStatus: { purpose: "Result per limit rule per day", logicalName: "ilc_dailystatus", features: ["10", "11", "12"], status: "generated" },
  alert: { purpose: "Alert created when a status gets worse (written by the app; the Alerts screen lists these rows); AcknowledgedBy / AcknowledgedOn (open until acknowledged)", logicalName: "ilc_alert", features: ["30", "B8"], status: "connected" },
  action: { purpose: "Task for a team with due date, progress and average before and after", logicalName: "ilc_action", features: ["31", "32"], status: "connected" },
  rescheduleItem: { purpose: "Coordinator decision on one appointment with the clinical reason (Phase 3; no longer in the solution on 18 Dec)", logicalName: null, features: ["33"], status: "being-created" },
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
