// Gives every meeting without an owner to one person (ADR 0022). Run once, when homestorm moves to the portal: the
// meetings made under the old single login become that person's.
//
//   kubectl -n homestorm exec deploy/homestorm-api -- node --import tsx src/scripts/claim-meetings.ts <who>
//
// <who> is the person's ID in the portal, or their email. An email is looked up in the portal's homestorm list, so it
// needs HOMEPORTAL_APP_SECRET, and the person must have access already (or the owner sweep would delete what they get).

import { isNull } from "drizzle-orm";
import { portal } from "../app.js";
import { closeDb, db } from "../db/index.js";
import { meetings } from "../db/schema.js";
import { log } from "../lib/logger.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function ownerFor(who: string): Promise<string | null> {
  if (UUID.test(who)) return who.toLowerCase();
  const email = who.toLowerCase();
  const person = (await portal.family()).find((p) => p.email.toLowerCase() === email);
  return person?.id ?? null;
}

const who = process.argv[2]?.trim();
if (!who) {
  process.stderr.write("usage: claim-meetings.ts <portal person ID or email>\n");
  process.exit(2);
}

const ownerId = await ownerFor(who);
if (!ownerId) {
  process.stderr.write(`Nobody with access to homestorm in the portal has the email ${who}.\n`);
  await closeDb();
  process.exit(1);
}

const claimed = await db
  .update(meetings)
  .set({ ownerId })
  .where(isNull(meetings.ownerId))
  .returning({ id: meetings.id });
log.info(
  { event: "meetings.claimed", person_id: ownerId, meetings: claimed.length },
  "meetings without an owner given to one person",
);
process.stdout.write(`${claimed.length} meeting(s) now belong to ${ownerId}.\n`);
await closeDb();
