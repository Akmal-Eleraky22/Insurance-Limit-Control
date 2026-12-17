/**
 * Power Platform environment and solution for Insurance Limit Control.
 * Single place to update these values. No credentials or secrets belong here:
 * the Code App host signs the user in, and the SDK carries the connection.
 */
export const ENVIRONMENT = {
  organizationId: "540fe41e-52da-f011-89f5-000d3ab6006e",
  uniqueName: "unq540fe41e52daf01189f5000d3ab60",
  instanceUrl: "https://org319b4ea9.crm4.dynamics.com/",
  environmentId: "9ce6fb09-5b63-e9f4-9185-b707b4b3425e",
} as const;

export const SOLUTION = {
  displayName: "Insurance Limit Control",
  uniqueName: "InsuranceLimitControl",
  /** Read from the environment with `pa solution list` on 17 Dec 2026. */
  solutionId: "656752be-04fa-f111-a2ce-00224882d001",
} as const;

export const APP = {
  displayName: "Insurance Limit Control",
  version: "0.1.0 · Phase 1 (mock data)",
} as const;
