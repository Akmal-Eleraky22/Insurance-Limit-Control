/**
 * Is the app running inside the Power Apps host (the published app, or `pa app run`)?
 * The host loads a Code App in a frame of the Power Apps player; `npm run dev` opens it as the top window.
 * Dataverse calls through the SDK only work inside the host.
 */
export function inPowerAppsHost(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    // A cross-origin parent blocks access to window.top: that is the host.
    return true;
  }
}
