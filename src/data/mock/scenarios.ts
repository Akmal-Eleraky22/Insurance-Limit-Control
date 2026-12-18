/** TEST data sets (development server with ?fixtures, automated tests). Never in the published build. */
import { V7_PORTFOLIO_EXTRAS } from "./v7Replay";
import { isSnapshotScenario, REAL_SCENARIO, type ScenarioDef } from "../scenarios";

export { isSnapshotScenario, type ScenarioDef };

export const SCENARIOS: ScenarioDef[] = [
  { id: "demo", label: "Full month demo", startDay: 17, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  // Figures from the SQL snapshots (Charge Per Unique Patient). In the Power Apps host: the Dataverse tables; elsewhere a test copy.
  { ...REAL_SCENARIO, startDay: 17, sel: { ...REAL_SCENARIO.sel, accountId: "acc-bupa" } },
  // Tests only: the snapshots test copy with an EMPTY setup, as the real data set starts before anything is entered in Settings.
  { id: "empty", label: "SQL snapshots · empty setup (test)", startDay: 17, sel: { accountId: "", buId: "bu-source", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  { id: "t1", label: "T1 · OPD & ER teaching", startDay: 5, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "status", portfolioExtras: [] },
  { id: "t2", label: "T2 · INP & ICU teaching", startDay: 10, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "ICU" }, screen: "status", portfolioExtras: [] },
  { id: "v7", label: "V7 · Bupa OPD replay (Synapse)", startDay: 14, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: V7_PORTFOLIO_EXTRAS },
];
