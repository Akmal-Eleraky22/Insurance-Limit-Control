import { useState } from "react";
import { ALERT_LABEL, AUDIENCES, DOCTOR_LEVEL_AUDIENCES, DOCTOR_LEVEL_ROLES, RANK, SUBSCRIPTION_TYPE_LABEL, unitLow } from "../../../domain/constants";
import { audiencePeople } from "../../../domain/engine/alerts";
import { SOURCE_BU } from "../../../domain/engine/snapshots";
import { avg } from "../../../domain/format";
import type { AlertSubscription, AlertType, LimitStatus, RowAlertDraft } from "../../../domain/types";
import { useData, type LogChange } from "../../../state/AppStore";
import { Button, Chip, LevelChip, Modal, Safety, Select, TextInput } from "../../components/primitives";
import { FormSummary, useFormErrors } from "../../components/validation";
import { levelText, nextSubscriptionId, useScopeText } from "../manage/Subscriptions";

const TEAMS_PREFIX = "https://teams.microsoft.com/";
/** Level alerts follow the month-to-date status of the row, so only these two alert types apply (the forecast is not calculated per level). */
const WHEN: [AlertType, string][] = [["warning", "Near the limit (Warning)"], ["overLimit", "Above the limit (Over limit)"]];
const WANT: Record<"warning" | "overLimit", LimitStatus> = { warning: "amber", overLimit: "red" };

/**
 * Drill-down › Alert on a row: "Put an alert on Neurology". A short popup that adds one instant subscription scoped to the
 * row: when to alert (Warning or Over limit), who gets it (a group of people by their app role) and an optional Teams link.
 * Settings › Alert subscriptions keeps the full form for choosing individual people and the other alert types.
 */
export function RowAlertForm({ draft, onClose }: { draft: RowAlertDraft; onClose: () => void }) {
  const c = useData(), s = c.data.setup, scopeText = useScopeText();
  const { now } = draft, doctorLevel = !!draft.scope.doc, nights = draft.group !== "OPD_ER";
  // The SQL source has no business unit: its rows belong to one pseudo unit ("All hospitals"). That is not a Dataverse business unit, so the subscription is saved for all business units.
  const buId = draft.buId === SOURCE_BU.id ? "All" : draft.buId;
  // Doctor-level alerts go only to the Insurance team and OPD Coordinators. A group with nobody in it is not offered.
  const audiences = AUDIENCES.filter((a) => (!doctorLevel || DOCTOR_LEVEL_AUDIENCES.includes(a)) && audiencePeople(a, c.people, buId).length > 0);
  const [when, setWhen] = useState<"warning" | "overLimit">(now.exact && now.status === "red" ? "overLimit" : "warning");
  const [audience, setAudience] = useState(audiences[0] || "");
  const [link, setLink] = useState("");
  const who = audience ? audiencePeople(audience, c.people, buId) : [];
  const names = who.map((p) => p.name), nameText = names.length > 3 ? names.slice(0, 3).join(", ") + ` +${names.length - 3} more` : names.join(", ");

  // What saving does today, in the words of the alert engine: a rise into the chosen level raises one alert.
  const want = WANT[when];
  const helper = !now.exact ? "This row has no status yet, so you are alerted when it reaches this level."
    : now.status === want ? "This is already the case, so the alert is raised as soon as you save."
    : now.status === "nodata" ? `This row has no status yet (it needs at least ${now.min} ${unitLow(draft.group)}). You are alerted when it reaches this level.`
    : RANK[now.status] > RANK[want] ? "The average is already above this level, so no alert is raised now."
    : "You are alerted when the average reaches this level.";

  // What is wrong with each field (shown under it, in red, once the person has left the field or pressed Save).
  const noRecipient = !who.length && !link.trim();
  const v = useFormErrors({
    audience: noRecipient ? "Please choose who the alert goes to, or add a Teams link below."
      // Cannot happen with the groups offered; kept so the rule holds if a group is ever added.
      : doctorLevel && who.some((p) => !DOCTOR_LEVEL_ROLES.includes(p.role)) && "Doctor-level alerts can only go to the Insurance team or OPD Coordinators.",
    teams: link.trim() && !link.trim().startsWith(TEAMS_PREFIX) ? `That doesn't look like a Teams link. Please paste a Teams chat or channel link: it starts with ${TEAMS_PREFIX}` : noRecipient,
  });
  const save = async () => {
    if (!v.check()) return;
    const record: AlertSubscription = {
      id: nextSubscriptionId(s.subscriptions), type: "instant", accountId: draft.accountId, buId, group: draft.group,
      scope: Object.fromEntries(Object.entries(draft.scope).filter(([, v]) => !!v)), sendWhen: when, people: who.map((p) => p.id),
      teamsLink: link.trim(), time: "", active: true, fromDay: c.asof,
    };
    const row: LogChange = {
      event: "Subscription added", recordType: "Alert subscription", record: record.id, field: "Subscription", old: "",
      new: [SUBSCRIPTION_TYPE_LABEL.instant, scopeText(record) + " · " + levelText(record.scope), ALERT_LABEL[when], names.join(", ") || "—"].join(" · "), note: record.teamsLink ? "With Teams link" : "",
    };
    if (await c.saveSetup([{ kind: "upsert", collection: "subscriptions", record }], [row], "Alert added")) onClose();
  };

  return (
    <Modal title={`Put an alert on ${draft.name}`} onClose={onClose} foot={<Button kind="primary" onClick={save}>Save alert</Button>}>
      <Safety />
      <FormSummary v={v} />
      <div data-row-alert>
        <p><b>{scopeText(draft)}</b>{draft.path && draft.path !== draft.name && <b> · {draft.path}</b>}</p>
        <p data-row-alert-now style={{ marginTop: 8 }}>Now: {!now.exact ? <><Chip tone="muted" sm>No status</Chip> a patient can be in several of this row's SQL rows, so its average is not exact.</>
          : now.status === "nodata" ? <><LevelChip s="nodata" nights={nights} /> too few {unitLow(draft.group)} for a status yet.</>
          : <><LevelChip s={now.status} nights={nights} /> average {avg(now.avg)} against the limit of {avg(now.limit)}, this month to date.</>}</p>
      </div>
      <div className="fg">
        <Select wide label="Alert when the average is" value={when} onChange={(v) => setWhen(v as "warning" | "overLimit")} options={WHEN} />
        <Select label="Send to" value={audience} onChange={setAudience} {...v.f("audience")} options={audiences.length ? audiences : [["", "No one yet"] as [string, string]]} disabled={!audiences.length}
          hint={audiences.length ? nameText : "Add a Teams link, or add people in Settings › Alert subscriptions."} />
        <TextInput label="Teams chat or channel (optional)" value={link} placeholder={TEAMS_PREFIX + "…"} onChange={setLink} {...v.f("teams", "audience")} />
      </div>
      <p className="note" data-row-alert-note>{helper}</p>
    </Modal>
  );
}
