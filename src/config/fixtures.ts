/**
 * Test data (the demo month, the T1/T2 teaching sets, the V7 replay and the test copy of the SQL snapshots) is for
 * automated tests and development only. It is never shown in normal use:
 *   - inside the Power Apps host the app always shows the real data (SQL snapshots + Dataverse setup);
 *   - outside the host it shows test data only when opened with ?fixtures in the address (npm run e2e does this),
 *     otherwise it says to open the app in Power Apps.
 */
import { inPowerAppsHost } from "./host";

export function fixturesMode(): boolean {
  // The published build has no test data at all: only the development server can show it.
  if (!import.meta.env.DEV) return false;
  if (inPowerAppsHost() || typeof location === "undefined") return false;
  return new URLSearchParams(location.search).has("fixtures");
}
