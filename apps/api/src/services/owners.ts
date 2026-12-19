// The owner sweep (ADR 0022). A person's meetings and saved quick starts (ADR 0025) are theirs alone, and they go when
// the person does: once an owner has been missing from the portal's homestorm list for the grace period, both are
// deleted.
//
// "Missing" means the portal no longer gives them access to homestorm. A paused person is still on the list (the
// portal keeps them, marked inactive), so pausing keeps their meetings. The grace period is there for a mistake in
// Admin: give access back within it and nothing is lost.
//
// Nothing is deleted on an answer the sweep can't trust: when the portal can't be asked, `family()` throws and the
// sweep stops before changing anything.

import type { FamilyMember } from "@homeportal/client";
import { inArray, lte, notInArray } from "drizzle-orm";
import type { Database } from "../db/index.js";
import { missingOwners } from "../db/schema.js";
import { log } from "../lib/logger.js";
import type { Store } from "./store.js";

export interface SweepDeps {
  db: Database;
  store: Pick<Store, "owners" | "meetingIdsOf" | "deleteQuickStartsOf">;
  /** Everyone with access to homestorm, from the portal. Throws when the portal can't be asked. */
  family: () => Promise<FamilyMember[]>;
  /** Deletes one meeting, stopping a round that's running in it first. */
  deleteMeeting: (id: string) => Promise<void>;
  graceMs: number;
  now?: () => Date;
}

export interface SweepResult {
  /** Owners the portal doesn't list, the newly missing included. */
  missing: number;
  /** Owners whose meetings were deleted this time. */
  removed: number;
  /** Meetings deleted this time. */
  deletedMeetings: number;
}

export async function sweepOwners(deps: SweepDeps): Promise<SweepResult> {
  const { db, store } = deps;
  const now = deps.now?.() ?? new Date();

  const listed = new Set((await deps.family()).map((p) => p.id));
  const missing = (await store.owners()).filter((id) => !listed.has(id));

  // Back on the list, or nothing of theirs left: off the missing list.
  await db
    .delete(missingOwners)
    .where(missing.length ? notInArray(missingOwners.personId, missing) : undefined);

  if (missing.length) {
    const marked = await db
      .insert(missingOwners)
      .values(missing.map((personId) => ({ personId, missingSince: now })))
      .onConflictDoNothing()
      .returning({ personId: missingOwners.personId });
    const deleteAfter = new Date(now.getTime() + deps.graceMs).toISOString();
    for (const { personId } of marked) {
      log.warn(
        { event: "owner.missing", person_id: personId, delete_after: deleteAfter },
        "a meeting owner lost access to homestorm: their meetings will be deleted unless it comes back",
      );
    }
  }

  const due = await db
    .select({ personId: missingOwners.personId })
    .from(missingOwners)
    .where(lte(missingOwners.missingSince, new Date(now.getTime() - deps.graceMs)));

  let deletedMeetings = 0;
  for (const { personId } of due) {
    const ids = await store.meetingIdsOf(personId);
    for (const id of ids) await deps.deleteMeeting(id);
    deletedMeetings += ids.length;
    const quickStarts = await store.deleteQuickStartsOf(personId);
    await db.delete(missingOwners).where(inArray(missingOwners.personId, [personId]));
    log.info(
      {
        event: "owner.meetings_deleted",
        person_id: personId,
        meetings: ids.length,
        quick_starts: quickStarts,
      },
      "deleted the meetings and quick starts of someone who no longer has access",
    );
  }

  return { missing: missing.length, removed: due.length, deletedMeetings };
}
