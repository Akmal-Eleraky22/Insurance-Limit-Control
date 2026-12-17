/** Stand-in scenarios. Only the mock data layer knows about them. */
import type { LimitGroup, WhatIfContract } from "../../domain/types";
import { V7_PORTFOLIO_EXTRAS } from "./v7Replay";

export interface ScenarioDef {
  id: "demo" | "t1" | "t2" | "v7";
  label: string;
  startDay: number;
  sel: { accountId: string; buId: string; group: LimitGroup };
  screen: "overview" | "status";
  /** What-if contracts pre-filled on the Portfolio screen (session only, never saved to Setup). */
  portfolioExtras: WhatIfContract[];
}

export const SCENARIOS: ScenarioDef[] = [
  { id: "demo", label: "Full month demo", startDay: 17, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: [] },
  { id: "t1", label: "T1 · OPD & ER teaching", startDay: 5, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "status", portfolioExtras: [] },
  { id: "t2", label: "T2 · INP & ICU teaching", startDay: 10, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "ICU" }, screen: "status", portfolioExtras: [] },
  { id: "v7", label: "V7 · Bupa OPD replay (Synapse)", startDay: 14, sel: { accountId: "acc-bupa", buId: "bu-ahj", group: "OPD_ER" }, screen: "overview", portfolioExtras: V7_PORTFOLIO_EXTRAS },
];
