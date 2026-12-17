import type { ComponentType } from "react";
import type { ScreenId } from "./domain/permissions";
import { AppProvider, useApp } from "./state/AppStore";
import { Icon } from "./ui/icons";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Shell } from "./ui/shell/Shell";
import { Card, Empty } from "./ui/components/primitives";
import { Overview } from "./ui/screens/monitor/Overview";
import { LimitStatus } from "./ui/screens/monitor/LimitStatus";
import { DrillDown } from "./ui/screens/monitor/DrillDown";
import { Patients } from "./ui/screens/monitor/Patients";
import { Drivers } from "./ui/screens/monitor/Drivers";
import { Portfolio } from "./ui/screens/monitor/Portfolio";
import { MonthClose } from "./ui/screens/monitor/MonthClose";
import { Alerts } from "./ui/screens/act/Alerts";
import { ActionForm } from "./ui/screens/act/ActionForms";
import { ActionCenter, Execution, Opportunities, Scenarios } from "./ui/screens/plan/Planning";
import { Advisor, DecisionFlow, Learning } from "./ui/screens/plan/Insight";
import { LimitRules } from "./ui/screens/manage/LimitRules";
import { Subscriptions, SubscriptionForm } from "./ui/screens/manage/Subscriptions";
import { SystemSettings } from "./ui/screens/manage/SystemSettings";
import { ActivityLog } from "./ui/screens/manage/ActivityLog";
import { Mapping } from "./ui/screens/manage/Mapping";
import { Integrations } from "./ui/screens/manage/Integrations";

const SCREEN: Record<ScreenId, ComponentType> = {
  overview: Overview, status: LimitStatus, drill: DrillDown, alerts: Alerts,
  rules: LimitRules, subscriptions: Subscriptions, settings: SystemSettings, activity: ActivityLog, mapping: Mapping,
  patients: Patients, drivers: Drivers, portfolio: Portfolio, close: MonthClose,
  flow: DecisionFlow, scenarios: Scenarios, plan: ActionCenter, opportunities: Opportunities, execution: Execution, learning: Learning, advisor: Advisor,
  integrations: Integrations,
};

/** A role with no screens (Contact Center in Phase 1) receives alerts in Teams only. */
function NoScreens() {
  const c = useApp();
  return <Card><Empty title="Nothing to open here yet" icon="bell">As {c.role.label}, you receive alerts in Teams through Alert subscriptions. There are no screens for your role in Phase 1.</Empty></Card>;
}

function Root() {
  const c = useApp();
  if (c.error) return <div className="loading"><div className="card" style={{ maxWidth: 560 }}><h2>Insurance Limit Control could not load</h2><p className="note" style={{ marginTop: 8 }}>{c.error}</p></div></div>;
  if (c.loading || !c.data || !c.base) return <div className="loading"><div><div className="spinner" /><p>Loading Insurance Limit Control…</p></div></div>;
  const screen = c.perms.screens.includes(c.screen) ? c.screen : c.perms.screens[0];
  const V = screen ? SCREEN[screen] : NoScreens;
  return (
    <>
      <Shell><ErrorBoundary key={c.entry}><V key={`${c.scenario.id}-${screen}`} /></ErrorBoundary></Shell>
      {c.actionDraft && <ActionForm pre={c.actionDraft} onClose={() => c.setActionDraft(null)} />}
      {c.subscriptionDraft && <SubscriptionForm pre={c.subscriptionDraft} onClose={() => c.setSubscriptionDraft(null)} />}
      <div aria-live="polite">{c.toast && <div className="toast" role="status"><Icon name="checkCircle" size={18} /><span>{c.toast}</span></div>}</div>
    </>
  );
}

export default function App() {
  return <ErrorBoundary><AppProvider><Root /></AppProvider></ErrorBoundary>;
}
