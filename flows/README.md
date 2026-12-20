# Flows

## ILC - Daily alerts to Teams

Cloud flow in the **InsuranceLimitControl** solution (DT New). It is not part of the app.

- Runs every day at 13:00 Egypt time.
- Checks only active Alert subscriptions with Send when = Warning or Over limit:
  - **whole limit**: the month-to-date status of the rule;
  - **one service of one doctor**: the only level the snapshots give exact unique patients for.
- When a subscription has just reached its level (worse than the previous snapshot), the flow:
  1. writes an `ilc_alert` that points to the subscription and the rule's Daily result;
  2. closes the subscription;
  3. posts all new alerts as one table to the Teams group chat "BUPA AHJ CPM Alerts".
- Posts nothing on a day without a new alert.

Files:

- `ilc-daily-alerts.build.cjs`: builds the definition, and is the source to edit.
- `ilc-daily-alerts.definition.json`: the generated definition, with connections left empty.

To change the flow, edit the builder and rebuild with `build(base)`. `base` is the clientdata of any flow that has the Dataverse and Teams connection references, so the new definition keeps its connections. Then write the result to the workflow's `clientdata`: turn the flow off, PATCH, and turn it on again.
