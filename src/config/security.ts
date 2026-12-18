/**
 * Dataverse security roles: on or off.
 *
 * false (now, while several developers share the app): roles are NOT enforced. Everyone who opens the app, also in
 *   the Power Apps host, is Admin and has Test tools, so any role can be tried without assigning Dataverse roles.
 * true (go-live): the role comes from the signed-in user's Dataverse security roles
 *   ("Insurance Limit Control - Admin" / "- User" / "- View Only", see src/domain/securityRoles.ts and
 *   src/data/dataverse/userDataverse.ts). No matching role → No access. Test tools are never shown in the host.
 *
 * Before go-live: set this to true, assign the roles in the Power Platform admin center, and grant the three roles
 * Read on User, Team and Security Role (docs/DATAVERSE-READINESS.md › Security roles).
 */
export const ENFORCE_DATAVERSE_ROLES = false;
