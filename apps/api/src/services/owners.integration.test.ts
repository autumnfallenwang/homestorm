// The owner sweep (ADR 0022) against Postgres, with the portal's homestorm list stood in for.
import type { FamilyMember } from "@homeportal/client";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, db } from "../db/index.js";
import { missingOwners } from "../db/schema.js";
import { hasTestDb, truncateAll } from "../test/db.js";
import { ALEX, SAM } from "../test/people.js";
import { sweepOwners } from "./owners.js";
import { createStore } from "./store.js";

const DAY = 24 * 3_600_000;
const member = (p: typeof ALEX, active = true): FamilyMember => ({ ...p, active });

describe.skipIf(!hasTestDb)("owner sweep (integration)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  const store = createStore(db);
  let clock = new Date("2026-12-11T12:00:00Z");
  let listed: FamilyMember[] = [];
  const deleted: string[] = [];
  const sweep = (family: () => Promise<FamilyMember[]> = async () => listed) =>
    sweepOwners({
      db,
      store,
      family,
      deleteMeeting: async (id) => {
        deleted.push(id);
        await store.deleteMeeting(id);
      },
      graceMs: 7 * DAY,
      now: () => clock,
    });
  const later = (ms: number) => {
    clock = new Date(clock.getTime() + ms);
  };
  const owned = async () => ({
    alex: await store.meetingIdsOf(ALEX.id),
    sam: await store.meetingIdsOf(SAM.id),
  });

  beforeEach(() => {
    clock = new Date("2026-12-11T12:00:00Z");
    listed = [member(ALEX), member(SAM)];
    deleted.length = 0;
  });

  it("deletes a missing person's saved quick starts too, even with no meetings left", async () => {
    const setup = {
      when: "",
      answerLength: "concise",
      webAccess: "off",
      codeAccess: "on",
    } as const;
    await store.saveQuickStart(ALEX.id, { name: "Mine", ...setup, seats: [] }, false);
    await store.saveQuickStart(SAM.id, { name: "Sam's", ...setup, seats: [] }, false);
    listed = [member(ALEX)];
    expect((await sweep()).missing).toBe(1);
    later(7 * DAY);
    expect((await sweep()).removed).toBe(1);
    expect(await store.listQuickStarts(SAM.id)).toEqual([]);
    expect(await store.listQuickStarts(ALEX.id)).toHaveLength(1);
  });

  it("keeps everyone's meetings while they're on the portal's list", async () => {
    await store.createMeeting("A", ALEX.id);
    await store.createMeeting("S", SAM.id);
    expect(await sweep()).toEqual({ missing: 0, removed: 0, deletedMeetings: 0 });
    later(30 * DAY);
    await sweep();
    expect(deleted).toEqual([]);
  });

  it("deletes a person's meetings once they've been off the list for the grace period", async () => {
    await store.createMeeting("A", ALEX.id);
    const s1 = await store.createMeeting("S1", SAM.id);
    const s2 = await store.createMeeting("S2", SAM.id);
    listed = [member(ALEX)];

    expect(await sweep()).toEqual({ missing: 1, removed: 0, deletedMeetings: 0 });
    later(7 * DAY - 60_000);
    await sweep();
    expect((await owned()).sam).toHaveLength(2);

    later(60_000);
    expect(await sweep()).toEqual({ missing: 1, removed: 1, deletedMeetings: 2 });
    expect(deleted.sort()).toEqual([s1.id, s2.id].sort());
    expect(await owned()).toMatchObject({ sam: [] });
    expect((await owned()).alex).toHaveLength(1);
    expect(await db.select().from(missingOwners)).toEqual([]);
  });

  it("forgets the clock when someone gets access back within the grace period", async () => {
    await store.createMeeting("S", SAM.id);
    listed = [member(ALEX)];
    await sweep();
    later(5 * DAY);
    listed = [member(ALEX), member(SAM)];
    await sweep();
    expect(await db.select().from(missingOwners)).toEqual([]);

    // Off again: a fresh seven days, not the two left over.
    listed = [member(ALEX)];
    await sweep();
    later(3 * DAY);
    await sweep();
    expect((await owned()).sam).toHaveLength(1);
  });

  it("keeps the meetings of a paused person", async () => {
    await store.createMeeting("S", SAM.id);
    listed = [member(ALEX), member(SAM, false)];
    await sweep();
    later(30 * DAY);
    await sweep();
    expect((await owned()).sam).toHaveLength(1);
  });

  it("changes nothing when the portal can't be asked", async () => {
    await store.createMeeting("S", SAM.id);
    listed = [member(ALEX)];
    await sweep();
    later(8 * DAY);
    await expect(
      sweep(async () => {
        throw new Error("the portal didn't answer");
      }),
    ).rejects.toThrow();
    expect((await owned()).sam).toHaveLength(1);
    expect(await db.select().from(missingOwners)).toHaveLength(1);
  });
});
