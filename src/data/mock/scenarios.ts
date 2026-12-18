/** Stand-in scenarios. Only the mock data layer knows about them. */
import type { LimitGroup, WhatIfContract } from "../../domain/types";
import { V7_PORTFOLIO_EXTRAS } from "./v7Replay";

export interface ScenarioDef {
  id: "snap" | "empty" | "demo" | "t1" | "t2" | "v7";
  label: string;
  startDay: number;
  sel: { accountId: string; buId: string; group: LimitGroup };
  screen: "overview" | "status";
  /** What-if contracts pre-filled on the Portfolio screen (session only, never saved to Setup). */
  portfolioExtras: WhatIfContract[];
}

/** Data sets judged on the SQL snapshots (no patient-level feed). */
export const isSnapshotScenario = (id: ScenarioDef["id"]) => id === "snap" || id === "empty";

export const SCENARIOS: ScenarioDef[] = [
  { id: "demo", label: "Full month demo", startDay: 17, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  // Figures from the SQL snapshots (Charge Per Unique Patient). In the Power Apps host: the Dataverse tables; elsewhere a test copy.
  { id: "snap", label: "SQL snapshots · Charge per unique patient", startDay: 17, sel: { accountId: "acc-bupa", buId: "bu-source", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  // Tests only: the snapshots test copy with an EMPTY setup, as the real data set starts before anything is entered in Settings.
  { id: "empty", label: "SQL snapshots · empty setup (test)", startDay: 17, sel: { accountId: "", buId: "bu-source", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  { id: "t1", label: "T1 · OPD & ER teaching", startDay: 5, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "status", portfolioExtras: [] },
  { id: "t2", label: "T2 · INP & ICU teaching", startDay: 10, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "ICU" }, screen: "status", portfolioExtras: [] },
  { id: "v7", label: "V7 · Bupa OPD replay (Synapse)", startDay: 14, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: V7_PORTFOLIO_EXTRAS },
];
