/** Raised when a repository is switched to Dataverse before its table is available and mapped. */
export class NotConnectedError extends Error {
  constructor(public readonly table: string, hint: string) {
    super(`${table} is not connected to Dataverse yet. ${hint}`);
    this.name = "NotConnectedError";
  }
}
