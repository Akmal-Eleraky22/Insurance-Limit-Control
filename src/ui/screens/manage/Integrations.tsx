import { DATA_SOURCES } from "../../../config/dataSources";
import { DATAVERSE_TABLES } from "../../../config/dataverseTables";
import { ENVIRONMENT, SOLUTION } from "../../../config/environment";
import { Card, Chip, PageHead, Safety } from "../../components/primitives";

const FUTURE: [string, string, string][] = [
  ["Contact Center (Dynamics 365)", "Booking: when an account is Over limit, the booking screen suggests next month for clinically flexible visits. Rescheduling: a coordinator marks an appointment flexible; the agent gets a task and the result comes back. (The Phase 1 patient-account lookup was removed; in Phase 1 the Contact Center is an alert recipient.)", "Out: account flag, task · Back: new date or refused"],
  ["CRM Campaigns", "Average too high: reduce a campaign for a specialty above the limit. Room under the limit: increase a campaign for patients who did not come this month, only with a genuine care need.", "Out: increase or decrease request, specialty or diagnosis, patient group · Back: campaign status"],
  ["OPD Coordinators and HR system", "A doctor's average stays above the limit. The coordinator gets a review task, talks to the doctor and records the outcome.", "Out: review task · Back: outcome"],
  ["Networking Module", "A doctor review or a reschedule decision goes to the Service Inbox that OPD Coordinators already use. They confirm or reject with a reason.", "Out: review request · Back: confirmed or rejected, with the reason"],
  ["Dotcare doctor view", "A doctor sees their average per account against the limit, and which upcoming patients are new or returning this month.", "Out: average, limit, new or returning"],
  ["P&M targets", "P&M sets a target charge per doctor and account. The system compares the actual figure monthly and suggests a corrective action.", "In: targets · Out: actual against target"],
];
/** Synapse record section 9 (decisions 1-10) and the tables document "To confirm with IT" (11-12). Status as of 17 Dec 2026. */
const DECISIONS: [string, string, "Open" | "Partly answered" | "Answered", string][] = [
  ["1", "Confirm contract wording, the unique-patient definition, branch and company scope, reference month, eligible encounters, exclusions, adjustments, denials and late claims.", "Partly answered", "17 Dec: OPD + ER share one limit counted per unique patient (once across both); INP and ICU have their own limits per patient-night. Scope, exclusions, denials and late claims remain open."],
  ["2", "Establish whether an individual (patient) limit exists, its source, validity dates and who can change it, and distinguish it from the contract average and any alert threshold.", "Open", "The app keeps a separate, configurable patient reference (Patients screen) that is only a review trigger."],
  ["3", "Model branch distribution and resource transfer between departments; capacity currently assumes 35% of baseline volume, not rosters, rooms or hours.", "Open", "Capacity share and fixed weights are General settings."],
  ["4", "Define the balancing objective (fixed patient count or financial closure) and priorities when net benefit, probability and capacity conflict.", "Open", "Auto-balance closes the financial gap, as in V7."],
  ["5", "Connect reliable patient, appointment, coverage and contact-consent data, and deduplicate people across CRM and Dotcare.", "Open", "Prospects and coverage are stand-in data."],
  ["6", "Identify the source of outreach costs (per assignment, attempt or success) and distinguish net exposure reduction from collections and profit.", "Open", "Cost per assignment is a planning assumption."],
  ["7", "Provide a database, access control, an approval audit trail, notifications and external dispatch (V7 kept everything in the session).", "Partly answered", "Repository layer and change log are in place; Dataverse tables and the Teams flow are being built."],
  ["8", "Service allocation was synthetic; there was no weekly change analysis or causal diagnosis, and no LLM or trained forecasting model.", "Partly answered", "Drivers now use billed service lines; causal analysis and a trained model are still out of scope."],
  ["9", "Validate probabilities against historical data, align scenario and execution assumptions, and show sensitivity to conversion.", "Open", "Closure chance is an illustrative 400-trial sensitivity test."],
  ["10", "Support distinct contract types in the portfolio and an actual next-month cycle.", "Open", "One average rule per contract; the Portfolio what-if is session only."],
  ["11", "Does Dotcare have a visit type field for OPD examination and follow-up, and does it mark ER visits?", "Open", "Stand-in data carries a visit type on each visit."],
  ["12", "Can one visit have charges from several doctors? (The ERD assumes yes, so the doctor is on the charge line.)", "Open", "The app reads the doctor from each charge line."],
  ["13", "Which unit does each INP or ICU charge belong to?", "Answered", "17 Dec: IT provides the unit on each charge line; INP and ICU charges are attributed by that code."],
];
const PHASE2: [string, string, string][] = [["50", "Month close", "Built: Monitor › Month close (freeze and export)"], ["51", "Better projection", "Planned: take weekdays into account"], ["52", "Booked appointments", "Partly: count shown in Limit status; expected effect planned"]];

export function Integrations() {
  return (
    <>
      <PageHead eyebrow="Later phases" title="Integrations and roadmap" sub="Phase 1 needs two connections: reading from Dotcare and sending to Teams. Everything else is Phase 2 or 3." />
      <Card title="Data layer status" icon="database" sub="Screens use repository interfaces. Each table is switched from mock to Dataverse when it exists, without changing screens.">
        <div className="tw"><table className="dt compact"><thead><tr><th>Table</th><th>Purpose</th><th>Logical name</th><th>Status</th><th>Used by features</th></tr></thead>
          <tbody>{Object.entries(DATAVERSE_TABLES).map(([k, t]) => <tr key={k}><td><b>{k}</b></td><td>{t.purpose}</td><td className={t.logicalName ? "code" : "note"}>{t.logicalName || "To be confirmed"}</td><td><Chip tone={t.status === "connected" ? "ok" : t.status === "generated" || t.status === "dotcare-feed" ? "info" : t.status === "existing" ? "warn" : "muted"} sm>{{ connected: "Read by the app", generated: "Data source added · not read yet", "existing": "Exists · connection pending", "being-created": "Being created", "dotcare-feed": "Dotcare feed", superseded: "Not used" }[t.status]}</Chip></td><td className="note">{t.features.join(", ")}</td></tr>)}</tbody></table></div>
        <p className="note" style={{ marginTop: 10 }}>Current sources: {Object.entries(DATA_SOURCES).map(([k, v]) => `${k} = ${v}`).join(" · ")}.</p>
      </Card>
      <Card title="Environment" icon="settings">
        <dl className="list-kv"><dt>Solution</dt><dd>{SOLUTION.displayName} ({SOLUTION.uniqueName})</dd><dt>Solution ID</dt><dd>{SOLUTION.solutionId}</dd><dt>Environment ID</dt><dd>{ENVIRONMENT.environmentId}</dd><dt>Instance URL</dt><dd>{ENVIRONMENT.instanceUrl}</dd><dt>Organization ID</dt><dd>{ENVIRONMENT.organizationId}</dd><dt>Unique name</dt><dd>{ENVIRONMENT.uniqueName}</dd></dl>
      </Card>
      <Card title="Decisions needed before production data" icon="alert" sub="Review findings and questions from the Synapse record (section 9) and the tables document. They are not approved requirements." flush>
        <div className="tw"><table className="dt" data-decisions><thead><tr><th>#</th><th>Decision</th><th>Status</th><th>Where the app stands</th></tr></thead><tbody>{DECISIONS.map((d) => <tr key={d[0]}><td>{d[0]}</td><td>{d[1]}</td><td><Chip tone={d[2] === "Answered" ? "ok" : d[2] === "Open" ? "warn" : "info"} sm>{d[2]}</Chip></td><td className="note">{d[3]}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="Phase 2" icon="calendar" flush>
        <div className="tw"><table className="dt"><thead><tr><th>No.</th><th>Feature</th><th>Status</th></tr></thead><tbody>{PHASE2.map((r) => <tr key={r[0]}><td>{r[0]}</td><td><b>{r[1]}</b></td><td>{r[2]}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="Phase 3 · future integrations" icon="link" sub="The order is a suggestion. None is connected in Phase 1." flush>
        <div className="tw"><table className="dt"><thead><tr><th>#</th><th>System</th><th>Scenario</th><th>What is exchanged</th></tr></thead><tbody>{FUTURE.map((r, i) => <tr key={r[0]}><td>{i + 1}</td><td><b>{r[0]}</b></td><td>{r[1]}</td><td className="note">{r[2]}</td></tr>)}</tbody></table></div>
      </Card>
      <Card title="Rules for every integration" icon="shield">
        <Safety text="Urgent and clinically necessary care is never delayed or reduced for financial reasons." />
        <ul className="plain"><li>Teams messages never carry patient details.</li><li>Clinical Governance approves the wording before any doctor-level alert or view is used.</li></ul>
      </Card>
    </>
  );
}
