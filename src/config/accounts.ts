/**
 * The accounts the app loads from Dataverse.
 *
 * The custom Account table (cr301_account) is shared with other apps and holds about 11,900 accounts, so the app does not
 * load them all. It loads only the accounts whose name is in this list (one Account row each, name written as in Dataverse).
 * To bring another insurance company in, add its name here.
 */
export const LIVE_ACCOUNT_NAMES: readonly string[] = ["bupa"];
