/**
 * Which Subscription recipient rows to create and delete when an admin saves a subscription. Pure (no Dataverse access)
 * so it can be checked on its own.
 *
 * Three lists are compared, so that a save changes only what the admin changed and never someone else's edit:
 *   opened   the people the form showed when it was opened
 *   wanted   the people chosen when the admin saves
 *   stored   the rows in Dataverse at the moment of saving (read again just before)
 *
 *   delete   a stored row of a person who was there at open and that the admin removed
 *   create   a person the admin added (not there at open) who is not stored yet
 *   nothing  for everyone else: a person added or removed by someone else in the meantime keeps their row, or stays without
 *
 * Ids are compared without regard to case, and a person chosen twice counts once.
 */
export interface RecipientRow { id: string; user: string }

const key = (id: string) => id.toLowerCase();
const unique = (ids: string[]) => { const seen = new Set<string>(); return ids.filter((u) => { const k = key(u); if (seen.has(k)) return false; seen.add(k); return true; }); };

/** What the admin changed, before looking at what is stored: the people added and the people removed. */
export function recipientEdits(opened: string[], wanted: string[]): { added: string[]; removed: string[] } {
  const was = new Set(opened.map(key)), want = new Set(wanted.map(key));
  return { added: unique(wanted).filter((u) => !was.has(key(u))), removed: unique(opened).filter((u) => !want.has(key(u))) };
}

export function recipientChanges(opened: string[], wanted: string[], stored: RecipientRow[]): { add: string[]; remove: RecipientRow[] } {
  const { added, removed } = recipientEdits(opened, wanted);
  const have = new Set(stored.map((r) => key(r.user))), gone = new Set(removed.map(key));
  return { add: added.filter((u) => !have.has(key(u))), remove: stored.filter((r) => gone.has(key(r.user))) };
}
