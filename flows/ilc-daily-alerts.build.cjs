// "ILC - Daily alerts to Teams", short version. build(base): base = parsed clientdata of the actions flow (connections).
function build(base) {
  const dv = (op, parameters) => ({ type: "OpenApiConnection", inputs: { host: { connectionName: "shared_commondataserviceforapps-1", operationId: op, apiId: "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps" }, parameters, authentication: "@parameters('$authentication')" } });
  const list = (entityName, p, paged) => { const a = dv("ListRecords", Object.assign({ entityName }, p)); if (paged) a.runtimeConfiguration = { paginationPolicy: { minimumItemCount: 5000 } }; return a; };
  const compose = (inputs) => ({ type: "Compose", inputs });
  const query = (from, where) => ({ type: "Query", inputs: { from, where } });
  const select = (from, sel) => ({ type: "Select", inputs: { from, select: sel } });
  const append = (name, value) => ({ type: "AppendToArrayVariable", inputs: { name, value } });
  const setVar = (name, value) => ({ type: "SetVariable", inputs: { name, value } });
  const stop = () => ({ type: "Terminate", inputs: { runStatus: "Succeeded" } });
  const seq = (pairs) => { const o = {}; let prev = null; for (const [k, a] of pairs) { a.runAfter = prev ? { [prev]: ["Succeeded"] } : {}; o[k] = a; prev = k; } return o; };
  const iff = (expression, yes, no) => ({ type: "If", expression, actions: seq(yes), else: { actions: seq(no || []) } });
  const each = (foreach, pairs) => ({ type: "Foreach", foreach, actions: seq(pairs), runtimeConfiguration: { concurrency: { repetitions: 1 } } });
  const closeSub = (loop) => dv("UpdateOnlyRecord", { entityName: "ilc_alertsubscriptions", recordId: `@items('${loop}')?['ilc_alertsubscriptionid']`, "item/statecode": 1, "item/statuscode": 2 });

  const o = (n) => `outputs('${n}')`;
  const R = (f) => `items('Each_rule')?['${f}']`;
  const S = (f) => `items('Each_sub')?['${f}']`;
  const DDN = `int(replace(outputs('D'),'-',''))`;
  const L = `float(${R("ilc_limitamount")})`;
  const sumOf = (arr, f) => `float(xpath(xml(json(concat('{"r":{"v":',string(${arr}),'}}'))),'sum(/r/v/${f})'))`;
  // Status as the app: 100000000 Not enough data, 01 Within limit, 02 Warning, 03 Over limit.
  const st = (N, C, min) => `if(or(lessOrEquals(${N},0),less(${N},${min})),100000000,if(greaterOrEquals(mul(${C},100),mul(float(${R("ilc_redatpercent")}),mul(${N},${L}))),100000003,if(greaterOrEquals(mul(${C},100),mul(float(${R("ilc_amberatpercent")}),mul(${N},${L}))),100000002,100000001)))`;
  const rank = (x) => `max(0,sub(${x},100000001))`;
  const label = (x) => `if(equals(${x},100000003),'Over limit',if(equals(${x},100000002),'Warning',if(equals(${x},100000001),'Within limit','Not enough data')))`;
  const pct = (x) => `concat(formatNumber(mul(${x},100),'0.0'),'%')`;
  const dateOf = (x) => `formatDateTime(addHours(${x},12),'yyyy-MM-dd')`;
  const where = `@{${R("_ilc_account_value@OData.Community.Display.V1.FormattedValue")}} · @{if(${o("IsAll")},'All business units',${R("_ilc_businessunit_value@OData.Community.Display.V1.FormattedValue")})} · OPD & ER`;
  const row = (alert, level, N, C, sub) => ({
    Alert: alert, Where: where, Level: level,
    Average: `@{formatNumber(div(${C},${N}),'#,##0.00')}`, Limit: `@{formatNumber(${L},'#,##0')}`, Used: `@{${pct(`div(${C},mul(${N},${L}))`)}}`,
    Patients: `@{formatNumber(${N},'#,##0')}`, Charge: `@{formatNumber(${C},'#,##0')}`, Loss: `@{formatNumber(max(0,sub(${C},mul(${N},${L}))),'#,##0')}`,
    Subscription: sub,
  });
  const alertFields = (sev, trigger, subBind) => Object.assign({
    entityName: "ilc_alerts",
    "item/ilc_alertname": `@{if(equals(${sev},100000001),'Over limit','Warning')} · @{${o("D")}}`,
    "item/ilc_DailyStatusID@odata.bind": "ilc_dailystatuses(@{variables('DsId')})",
    "item/ilc_alertdate": `@${o("D")}`, "item/ilc_severity": `@${sev}`, "item/ilc_triggertext": `@${trigger}`,
  }, subBind ? { "item/ilc_AlertSubscriptionID@odata.bind": subBind } : {});
  const subMatch = `or(empty(item()?['_ilc_account_value']),equals(item()?['_ilc_account_value'],${R("_ilc_account_value")})),or(empty(item()?['_ilc_businessunit_value']),equals(item()?['_ilc_businessunit_value'],${R("_ilc_businessunit_value")})),or(equals(item()?['ilc_limitgroup'],null),equals(item()?['ilc_limitgroup'],100000000))`;

  /* One service of one doctor: the only level the snapshots give exact patients for (the app allows no other level alert). */
  const eachSub = each("@body('Level_subs')", [
    ["List_det", list("ilc_chargeperuniquepatientdetailses", {
      $select: "ilc_datadate,ilc_medicaldepartment,ilc_specialty,ilc_doctorname,ilc_servicename,_ilc_accountname_value,ilc_charge,ilc_uniquepatient",
      $filter: `(ilc_datadate eq @{${o("D")}} or ilc_datadate eq @{${o("Pdate")}}) and ilc_doctorkey eq @{replace(${S("ilc_doctorid")},'DR-','')} and ilc_serviceid eq @{replace(${S("ilc_serviceid")},'SV-','')}@{if(${o("IsAll")},'',concat(' and _ilc_businessunit_value eq ',${R("_ilc_businessunit_value")}))}`,
      $orderby: "createdon desc" })],
    // Rows of the rule's departments and account; newest load first, so first() is the latest copy of a DataDate.
    ["Det_ok", query(`@${o("List_det")}?['body/value']`, `@and(contains(body('Dept_codes'),item()?['ilc_medicaldepartment']),or(empty(item()?['_ilc_accountname_value']),equals(item()?['_ilc_accountname_value'],${R("_ilc_account_value")})))`)],
    ["Det_D", query("@body('Det_ok')", `@equals(${dateOf("item()?['ilc_datadate']")},${o("D")})`)],
    ["Det_P", query("@body('Det_ok')", `@equals(${dateOf("item()?['ilc_datadate']")},${o("Pdate")})`)],
    ["LN", compose("@float(coalesce(first(body('Det_D'))?['ilc_uniquepatient'],0))")],
    ["LC", compose("@float(coalesce(first(body('Det_D'))?['ilc_charge'],0))")],
    ["LSt", compose(`@${st(o("LN"), o("LC"), o("LevelMin"))}`)],
    ["LStP", compose(`@${st("float(coalesce(first(body('Det_P'))?['ilc_uniquepatient'],0))", "float(coalesce(first(body('Det_P'))?['ilc_charge'],0))", o("LevelMin"))}`)],
    // Fires when the service has just reached the subscription's level (Warning or Over limit).
    ["Level_fires", iff(`@and(greater(${rank(o("LSt"))},${rank(o("LStP"))}),equals(${o("LSt")},if(equals(${S("ilc_sendwhen")},100000001),100000003,100000002)))`, [
      // No duplicate check: the subscription is closed right after, so it cannot fire again.
      ["Path", compose("@concat(first(body('Det_D'))?['ilc_specialty'],' › ',first(body('Det_D'))?['ilc_doctorname'],' › ',first(body('Det_D'))?['ilc_servicename'])")],
      ["Create_level_alert", dv("CreateRecord", alertFields(S("ilc_sendwhen"), `concat(${o("Path")},': now ',${label(o("LSt"))},'. Average ',formatNumber(div(${o("LC")},${o("LN")}),'0.00'),' against the limit of ',string(${L}),'.')`, `ilc_alertsubscriptions(@{${S("ilc_alertsubscriptionid")}})`))],
      ["Add_level_row", append("Out", row(`@{if(equals(${S("ilc_sendwhen")},100000001),'Over limit','Warning')}`, `@{${o("Path")}}`, o("LN"), o("LC"), `@{${S("ilc_subscriptionid")}}`))],
      // The subscription has sent the alert it asked for: close it.
      ["Close_level_sub", closeSub("Each_sub")],
    ])],
  ]);

  const ruleBody = [
    ["N", compose(`@${sumOf("body('Rows_D')", "N")}`)],
    ["C", compose(`@${sumOf("body('Rows_D')", "C")}`)],
    // The previous snapshot of this rule in the month (0 = none): today's status is compared with it.
    ["Before_dns", select("@body('Rule_rows')", `@if(less(item()?['dn'],${DDN}),item()?['dn'],0)`)],
    ["Pdn", compose("@max(union(body('Before_dns'),createArray(0)))")],
    ["Pdate", compose(`@concat(substring(string(max(${o("Pdn")},19000101)),0,4),'-',substring(string(max(${o("Pdn")},19000101)),4,2),'-',substring(string(max(${o("Pdn")},19000101)),6,2))`)],
    ["Rows_P", query("@body('Rule_rows')", `@equals(item()?['dn'],${o("Pdn")})`)],
    ["St", compose(`@${st(o("N"), o("C"), `float(coalesce(${R("ilc_minimumsample")},0))`)}`)],
    ["StP", compose(`@${st(sumOf("body('Rows_P')", "N"), sumOf("body('Rows_P')", "C"), `float(coalesce(${R("ilc_minimumsample")},0))`)}`)],
    // Daily result: the row the app's Refresh now writes too; alerts point to it.
    ["Find_ds", list("ilc_dailystatuses", { $select: "ilc_dailystatusid", $filter: `_ilc_limitruleid_value eq @{${R("ilc_limitruleid")}} and ilc_statusdate eq @{${o("D")}}`, $top: 1 })],
  ];
  const ds = {
    "item/ilc_dailystatusname": `@{${R("ilc_limitrulename")}} · @{${o("D")}}`,
    "item/ilc_LimitRuleID@odata.bind": `ilc_limitrules(@{${R("ilc_limitruleid")}})`,
    "item/ilc_statusdate": `@${o("D")}`, "item/ilc_lastrefresh": "@utcNow()",
    "item/ilc_patientsornights": `@int(formatNumber(${o("N")},'0'))`, "item/ilc_charge": `@${o("C")}`, "item/ilc_limitamount": `@${L}`,
    "item/ilc_average": `@div(${o("C")},${o("N")})`, "item/ilc_headroom": `@sub(mul(${o("N")},${L}),${o("C")})`,
    "item/ilc_utilizationpercent": `@mul(div(${o("C")},mul(${o("N")},${L})),100)`, "item/ilc_loss": `@max(0,sub(${o("C")},mul(${o("N")},${L})))`,
    "item/ilc_statustodayst": `@${o("St")}`,
  };
  ruleBody.push(
    // Created once per rule and date (the app uses it only to know an alert's rule).
    ["Ds_exists", iff(`@not(empty(${o("Find_ds")}?['body/value']))`, [
      ["Set_ds_old", setVar("DsId", `@first(${o("Find_ds")}?['body/value'])?['ilc_dailystatusid']`)],
    ], [
      ["Create_ds", dv("CreateRecord", Object.assign({ entityName: "ilc_dailystatuses" }, ds))],
      ["Set_ds_new", setVar("DsId", `@${o("Create_ds")}?['body/ilc_dailystatusid']`)],
    ])],
    // Whole-limit subscriptions: the month-to-date status has just reached Warning or Over limit.
    ["Rule_worse", iff(`@greater(${rank(o("St"))},${rank(o("StP"))})`, [
      ["Sev", compose(`@if(equals(${o("St")},100000003),100000001,100000000)`)],
      ["Rule_subs", query(`@${o("List_subs")}?['body/value']`, `@and(equals(item()?['ilc_sendwhen'],${o("Sev")}),empty(item()?['ilc_specialtyid']),empty(item()?['ilc_doctorid']),empty(item()?['ilc_serviceid']),empty(item()?['ilc_diagnosiscode']),${subMatch})`)],
      ["Each_rule_sub", each("@body('Rule_subs')", [
        ["Create_rule_alert", dv("CreateRecord", alertFields(o("Sev"), `concat('Month to date: ',${label(o("StP"))},' → ',${label(o("St"))},'. Used ',${pct(`div(${o("C")},mul(${o("N")},${L}))`)},'.')`, "ilc_alertsubscriptions(@{items('Each_rule_sub')?['ilc_alertsubscriptionid']})"))],
        ["Add_rule_row", append("Out", row(`@{if(equals(${o("Sev")},100000001),'Over limit','Warning')}`, "Whole limit", o("N"), o("C"), "@{items('Each_rule_sub')?['ilc_subscriptionid']}"))],
        ["Close_rule_sub", closeSub("Each_rule_sub")],
      ])],
    ])],
    ["Level_subs", query(`@${o("List_subs")}?['body/value']`, `@and(not(empty(item()?['ilc_doctorid'])),not(empty(item()?['ilc_serviceid'])),${subMatch})`)],
    ["Each_sub", eachSub],
  );

  const actions = seq([
    ["Init_Snap", { type: "InitializeVariable", inputs: { variables: [{ name: "Snap", type: "array", value: [] }] } }],
    ["Init_Keys", { type: "InitializeVariable", inputs: { variables: [{ name: "Keys", type: "array", value: [] }] } }],
    ["Init_Out", { type: "InitializeVariable", inputs: { variables: [{ name: "Out", type: "array", value: [] }] } }],
    ["Init_DsId", { type: "InitializeVariable", inputs: { variables: [{ name: "DsId", type: "string", value: "" }] } }],
    // Minimum patients for a drill-down row status (System settings); 10 when not set.
    ["Get_levelmin", list("ilc_generalsettings", { $select: "ilc_value", $filter: "statecode eq 0 and ilc_name eq 'DrillDownMinimum'", $top: 1 })],
    ["LevelMin", compose("@int(coalesce(first(outputs('Get_levelmin')?['body/value'])?['ilc_value'],'10'))")],
    // The newest snapshot up to today (Egypt time). The Dataflow loads about 12:00.
    ["Get_latest", list("ilc_chargeperuniquepatients", { $select: "ilc_datadate", $filter: "ilc_datadate le @{formatDateTime(convertFromUtc(utcNow(),'Egypt Standard Time'),'yyyy-MM-dd')}", $orderby: "ilc_datadate desc", $top: 1 })],
    ["No_data", iff(`@empty(${o("Get_latest")}?['body/value'])`, [["Stop_no_data", stop()]])],
    ["D", compose(`@${dateOf(`first(${o("Get_latest")}?['body/value'])?['ilc_datadate']`)}`)],
    ["List_month", list("ilc_chargeperuniquepatients", { $select: "ilc_datadate,ilc_department,_ilc_accountname_value,_ilc_businessunit_value,ilc_charge,ilc_uniquepatient", $filter: `ilc_datadate ge @{substring(${o("D")},0,8)}01 and ilc_datadate le @{${o("D")}} and _ilc_accountname_value ne null`, $orderby: "createdon desc" }, true)],
    // One row per DataDate, account, business unit and department: rows come newest first, so the last load wins.
    ["Each_row", each(`@${o("List_month")}?['body/value']`, [
      ["Row_key", compose(`@concat(${dateOf("items('Each_row')?['ilc_datadate']")},'|',items('Each_row')?['_ilc_accountname_value'],'|',coalesce(items('Each_row')?['_ilc_businessunit_value'],''),'|',items('Each_row')?['ilc_department'])`)],
      ["Row_new", iff(`@not(contains(variables('Keys'),${o("Row_key")}))`, [
        ["Add_key", append("Keys", `@${o("Row_key")}`)],
        ["Add_snap", append("Snap", {
          dn: "@int(formatDateTime(addHours(items('Each_row')?['ilc_datadate'],12),'yyyyMMdd'))",
          acc: "@items('Each_row')?['_ilc_accountname_value']", bu: "@coalesce(items('Each_row')?['_ilc_businessunit_value'],'')", dept: "@items('Each_row')?['ilc_department']",
          N: "@float(coalesce(items('Each_row')?['ilc_uniquepatient'],0))", C: "@float(coalesce(items('Each_row')?['ilc_charge'],0))",
        })],
      ])],
    ])],
    // OPD & ER only: the snapshots have no patient-nights for INP and ICU.
    ["List_rules", list("ilc_limitrules", { $select: "ilc_limitruleid,ilc_limitrulename,_ilc_account_value,_ilc_businessunit_value,ilc_businessunitcode,ilc_limitamount,ilc_amberatpercent,ilc_redatpercent,ilc_minimumsample", $filter: `statecode eq 0 and ilc_limitgroup eq 100000000 and ilc_effectivefrom le @{${o("D")}} and (ilc_effectiveto eq null or ilc_effectiveto ge @{${o("D")}})` })],
    ["List_depts", list("ilc_departmentgroups", { $select: "ilc_dotcaredepartmentcode", $filter: "statecode eq 0 and ilc_limitgroup eq 100000000" })],
    ["Dept_codes", select(`@${o("List_depts")}?['body/value']`, "@item()?['ilc_dotcaredepartmentcode']")],
    ["List_subs", list("ilc_alertsubscriptions", { $select: "ilc_alertsubscriptionid,ilc_subscriptionid,_ilc_account_value,_ilc_businessunit_value,ilc_limitgroup,ilc_sendwhen,ilc_specialtyid,ilc_doctorid,ilc_serviceid,ilc_diagnosiscode", $filter: "statecode eq 0 and (ilc_sendwhen eq 100000000 or ilc_sendwhen eq 100000001)" })],
    ["Each_rule", each(`@${o("List_rules")}?['body/value']`, [
      ["IsAll", compose(`@or(empty(${R("_ilc_businessunit_value")}),equals(${R("ilc_businessunitcode")},'bu-source'))`)],
      // An "All business units" rule covers the units that have no rule of their own.
      ["Own_BUs", select(`@${o("List_rules")}?['body/value']`, `@if(equals(item()?['_ilc_account_value'],${R("_ilc_account_value")}),coalesce(item()?['_ilc_businessunit_value'],'-'),'-')`)],
      ["Rule_rows", query("@variables('Snap')", `@and(equals(item()?['acc'],${R("_ilc_account_value")}),contains(body('Dept_codes'),item()?['dept']),if(${o("IsAll")},not(contains(body('Own_BUs'),item()?['bu'])),equals(item()?['bu'],${R("_ilc_businessunit_value")})))`)],
      ["Rows_D", query("@body('Rule_rows')", `@equals(item()?['dn'],${DDN})`)],
      ["Has_rows", iff("@not(empty(body('Rows_D')))", ruleBody)],
    ])],
    // One message with every new alert; nothing on a day without one.
    ["Any_new", iff("@greater(length(variables('Out')),0)", [
      ["Create_HTML_table", { type: "Table", inputs: { from: "@variables('Out')", format: "HTML" } }],
      ["Post_message_in_a_chat_or_channel", { type: "OpenApiConnection", inputs: { host: { connectionName: "shared_teams", operationId: "PostMessageToConversation", apiId: "/providers/Microsoft.PowerApps/apis/shared_teams" }, parameters: { poster: "Flow bot", location: "Group chat", "body/recipient": "19:f5644b06915e46fb8e3e9a491096a082@thread.v2", "body/messageBody": `<h3>Insurance Limit Control - new alerts</h3>\n<p><b>@{length(variables('Out'))} new alert(s)</b> · month to date, data of @{formatDateTime(${o("D")},'d MMM yyyy')}</p>\n@{replace(replace(body('Create_HTML_table'),'<th>','<th><b>'),'</th>','</b></th>')}\n<p>Open Insurance Limit Control › Alerts to acknowledge them.</p>` }, authentication: "@parameters('$authentication')" } }],
    ])],
  ]);
  return { properties: { connectionReferences: base.properties.connectionReferences, definition: { $schema: base.properties.definition.$schema, contentVersion: "1.0.0.0", parameters: base.properties.definition.parameters, triggers: { Recurrence: { type: "Recurrence", recurrence: { frequency: "Day", interval: 1, timeZone: "Egypt Standard Time", schedule: { hours: ["13"], minutes: [0] } } } }, actions }, templateName: "" }, schemaVersion: base.schemaVersion || "1.0.0.0" };
}
if (typeof module !== "undefined") module.exports = build;
