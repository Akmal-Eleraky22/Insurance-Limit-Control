/**
 * The data set the app runs on: the real one. Test data sets (demo, teaching, V7, snapshot test copy) live in
 * src/data/mock and are only loaded by the development server with ?fixtures. They are not in the published build.
 */
import type { LimitGroup, WhatIfContract } from "../domain/types";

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

/** The real data set: the SQL snapshots and the Dataverse tables. The account is chosen from the real setup. */
export const REAL_SCENARIO: ScenarioDef = {
  id: "snap", label: "SQL snapshots · Charge per unique patient", startDay: 1,
  sel: { accountId: "", buId: "bu-source", group: "OPD_ER" }, screen: "overview", portfolioExtras: [],
};
