// The chair's own quick starts (ADR 0025) through the API, with Postgres and a scripted llmgw: saved from a meeting,
// made into a new one, replaced, deleted, and never seen by anyone else.
import type { MeetingState, ModelInfo, SavedQuickStart, Source } from "@homestorm/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { closeDb, db } from "../db/index.js";
import { Engine } from "../engine/engine.js";
import { EventHub } from "../engine/hub.js";
import { LlmError } from "../services/llmgw.js";
import { createStore } from "../services/store.js";
import { hasTestDb, truncateAll } from "../test/db.js";
import { FakeLlm } from "../test/fake-llm.js";
import { ALEX, as, SAM } from "../test/people.js";
import { meetingRoutes } from "./meetings.js";

const model = (id: string, ownedBy: Source, available = true): ModelInfo => ({
  id,
  ownedBy,
  contextWindow: 1_000_000,
  maxTokens: 128_000,
  input: ["text", "image"],
  available,
  statusDetail: null,
});
const TODAY = [
  model("claude-opus-4-8", "anthropic"),
  model("claude-opus-5-5", "anthropic"),
  model("gpt-6-luna", "openai-codex"),
  model("gemini-4-hydrogen", "google"),
];

function setup(person = ALEX) {
  const store = createStore(db);
  const llm = new FakeLlm();
  llm.models = TODAY;
  const hub = new EventHub();
  const engine = new Engine({ store, llm, hub, viewTokenBudget: 120_000, flushIntervalMs: 0 });
  const app = createApp({
    check: as(person),
    mount: (a) => a.route("/api", meetingRoutes({ engine, store, llm, hub, heartbeatMs: 50 })),
  });
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: body !== undefined ? { "content-type": "application/json" } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };
  const state = async (id: string) =>
    (await call("GET", `/api/meetings/${id}`)).body as MeetingState;
  const list = async () => (await call("GET", "/api/quick-starts")).body as SavedQuickStart[];
  /** A tuned meeting: a role, a muted Gemini, and Opus 4.8 on purpose. */
  const tuned = async () => {
    const id = (await call("POST", "/api/meetings", { title: "Tuned", brief: "Secret plan." })).body
      .id as string;
    await call("PATCH", `/api/meetings/${id}`, { answerLength: "detailed", codeAccess: "off" });
    const seat = (input: object) => call("POST", `/api/meetings/${id}/seats`, input);
    await seat({ model: "claude-opus-5-5" });
    await seat({ model: "claude-opus-4-8", displayName: "Elder", persona: "Remember how it was." });
    const gemini = await seat({ model: "gemini-4-hydrogen", reasoningEffort: "high" });
    const gone = await seat({ model: "gpt-6-luna" });
    await call("PATCH", `/api/meetings/${id}/seats/${gemini.body.id}`, { muted: true });
    await call("DELETE", `/api/meetings/${id}/seats/${gone.body.id}`);
    return id;
  };
  return { call, llm, state, list, tuned };
}

describe.skipIf(!hasTestDb)("the chair's own quick starts (integration)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it("saves a meeting's setup and makes the same one from it, on newer models where it can", async () => {
    const { call, llm, state, list, tuned } = setup();
    const id = await tuned();
    const saved = await call("POST", `/api/meetings/${id}/quick-start`, {
      name: " Contract review ",
      when: "Before signing",
    });
    expect(saved.status).toBe(201);
    expect(saved.body).toMatchObject({ name: "Contract review", when: "Before signing" });
    expect(await list()).toEqual([saved.body]);
    // The setup only: nothing said in the meeting.
    expect(JSON.stringify(saved.body)).not.toContain("Secret plan");

    llm.models = [...TODAY, model("claude-opus-5-6", "anthropic")];
    const made = await call("POST", "/api/meetings", {
      title: "Next",
      preset: { id: saved.body.id },
    });
    expect(made.status).toBe(201);
    const s = await state(made.body.id);
    expect(s.meeting).toMatchObject({
      preset: saved.body.id,
      answerLength: "detailed",
      webAccess: "off",
      codeAccess: "off",
    });
    expect(
      s.seats.map((x) => [x.displayName, x.model, x.persona, x.reasoningEffort, x.muted]),
    ).toEqual([
      ["Claude Opus 5.6", "claude-opus-5-6", null, "low", false],
      ["Elder", "claude-opus-4-8", "Remember how it was.", "low", false],
      ["Gemini 4 Hydrogen", "gemini-4-hydrogen", null, "high", true],
    ]);
    expect(s.messages.map((m) => m.content)).toEqual([
      'You started from the quick start "Contract review"',
    ]);
  });

  it("leaves seats out, and names one whose exact model is off the plans", async () => {
    const { call, llm, state, tuned } = setup();
    const q = (await call("POST", `/api/meetings/${await tuned()}/quick-start`, { name: "Mine" }))
      .body;
    llm.models = TODAY.map((m) => (m.id === "claude-opus-4-8" ? { ...m, available: false } : m));
    const made = await call("POST", "/api/meetings", {
      title: "T",
      preset: { id: q.id, leaveOut: [2] },
    });
    expect(made.body.unseated).toEqual(["Elder"]);
    const s = await state(made.body.id);
    expect(s.seats.map((x) => x.model)).toEqual(["claude-opus-5-5"]);
    expect(s.messages.at(-1)?.content).toBe(
      "Elder wasn't seated: no Claude Opus 4.8 model is on your plans now",
    );
  });

  it("replaces one of the same name only when asked, keeping its ID", async () => {
    const { call, list, tuned } = setup();
    const id = await tuned();
    const save = (input: object) => call("POST", `/api/meetings/${id}/quick-start`, input);
    const first = (await save({ name: "Mine" })).body;
    expect((await save({ name: "MINE" })).status).toBe(409);
    await call("PATCH", `/api/meetings/${id}`, { webAccess: "must" });
    const second = await save({ name: "MINE", when: "Now with search", replace: true });
    expect(second.body).toMatchObject({ id: first.id, name: "MINE", webAccess: "must" });
    expect(await list()).toEqual([second.body]);
    // Asked to replace one that isn't there: saved as new.
    expect((await save({ name: "Other", replace: true })).status).toBe(201);
    expect((await list()).map((q) => q.name)).toEqual(["MINE", "Other"]);
  });

  it("refuses a built-in's name, a blank one, an empty table, and llmgw being down", async () => {
    const { call, llm, list, tuned } = setup();
    const id = await tuned();
    const save = (meeting: string, name: string) =>
      call("POST", `/api/meetings/${meeting}/quick-start`, { name });
    expect((await save(id, "big decision")).body.error).toMatch(/"Big decision" is one of the/);
    expect((await save(id, "  ")).status).toBe(400);
    const empty = (await call("POST", "/api/meetings", { title: "Empty" })).body.id;
    expect((await save(empty, "Nothing")).body.error).toMatch(/Add a seat first/);
    llm.listModels = async () => {
      throw new LlmError("gateway_error", "down");
    };
    expect((await save(id, "Mine")).status).toBe(502);
    expect(await list()).toEqual([]);
  });

  it("is only its owner's: nobody else lists, uses or deletes it", async () => {
    const alex = setup();
    const sam = setup(SAM);
    const id = await alex.tuned();
    const q = (await alex.call("POST", `/api/meetings/${id}/quick-start`, { name: "Mine" })).body;
    expect(await sam.list()).toEqual([]);
    expect((await sam.call("POST", `/api/meetings/${id}/quick-start`, { name: "X" })).status).toBe(
      404,
    );
    const used = await sam.call("POST", "/api/meetings", { title: "T", preset: { id: q.id } });
    expect(used.status).toBe(404);
    expect((await sam.call("DELETE", `/api/quick-starts/${q.id}`)).status).toBe(404);
    // The same name is free for someone else.
    const samsMeeting = await sam.tuned();
    const same = await sam.call("POST", `/api/meetings/${samsMeeting}/quick-start`, {
      name: "Mine",
    });
    expect(same.status).toBe(201);
    expect(await alex.list()).toHaveLength(1);
  });

  it("deletes one, and leaves the meetings made from it", async () => {
    const { call, list, state, tuned } = setup();
    const q = (await call("POST", `/api/meetings/${await tuned()}/quick-start`, { name: "Mine" }))
      .body;
    const made = (await call("POST", "/api/meetings", { title: "T", preset: { id: q.id } })).body;
    expect((await call("DELETE", `/api/quick-starts/${q.id}`)).status).toBe(204);
    expect((await call("DELETE", `/api/quick-starts/${q.id}`)).status).toBe(404);
    expect((await call("DELETE", "/api/quick-starts/nope")).status).toBe(404);
    expect(await list()).toEqual([]);
    expect((await state(made.id)).seats).toHaveLength(3);
    const again = await call("POST", "/api/meetings", { title: "T", preset: { id: q.id } });
    expect(again.body.error).toMatch(/doesn't exist any more/);
  });
});
