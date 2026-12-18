// Quick starts (ADR 0023) through the API, with Postgres and a scripted llmgw: a meeting made with its room rules and
// seats in one step, each seat's model picked from what's on the plans.
import {
  lineModels,
  MEETING_PRESETS,
  type MeetingState,
  type MeetingSummary,
  type ModelInfo,
  type Source,
} from "@homestorm/shared";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import { closeDb, db } from "../db/index.js";
import { Engine } from "../engine/engine.js";
import { EventHub } from "../engine/hub.js";
import { LlmError } from "../services/llmgw.js";
import { createStore } from "../services/store.js";
import { hasTestDb, truncateAll } from "../test/db.js";
import { FakeLlm } from "../test/fake-llm.js";
import { ALEX, as } from "../test/people.js";
import { meetingRoutes } from "./meetings.js";

function setup() {
  const store = createStore(db);
  const llm = new FakeLlm();
  const hub = new EventHub();
  const engine = new Engine({ store, llm, hub, viewTokenBudget: 120_000, flushIntervalMs: 0 });
  const app = createApp({
    check: as(ALEX),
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
  return { call, engine, llm, state };
}

const sourceOf = (id: string): Source =>
  id.startsWith("claude-") ? "anthropic" : id.startsWith("gpt-") ? "openai-codex" : "deepseek";

/** llmgw's Claude, GPT and DeepSeek models on 2026-12-17, all on the plan. */
const TODAY = [
  "claude-fable-5-1",
  "claude-fable-5-2",
  "claude-haiku-4-5-20251001",
  "claude-haiku-5-5",
  "claude-opus-4-8",
  "claude-opus-5-5",
  "claude-sonnet-5",
  "claude-sonnet-5-5",
  "gpt-5.6-luna",
  "gpt-6-luna",
  "gpt-6.1-sol",
  "gpt-6.2-astra",
  "gpt-6.2-sol",
  "gpt-6.3-astra",
  "deepseek-flash",
  "deepseek-v4-pro",
];
const info = (id: string): ModelInfo => ({
  id,
  ownedBy: sourceOf(id),
  contextWindow: 1_000_000,
  maxTokens: 128_000,
  input: ["text", "image"],
  available: true,
  statusDetail: null,
});
const EVERY_MODEL = TODAY.map(info);

const events = (s: MeetingState) =>
  s.messages.filter((m) => m.authorKind === "event").map((m) => m.content);

describe.skipIf(!hasTestDb)("quick starts (integration)", () => {
  beforeEach(truncateAll);
  afterAll(closeDb);

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s makes the meeting it describes",
    async (_, preset) => {
      const { call, llm, state } = setup();
      llm.models = EVERY_MODEL;
      const res = await call("POST", "/api/meetings", { title: "T", preset: { id: preset.id } });
      expect(res.status).toBe(201);
      expect(res.body.unseated).toEqual([]);
      const s = await state(res.body.id);
      expect(s.meeting).toMatchObject({
        preset: preset.id,
        answerLength: preset.answerLength,
        webAccess: preset.webAccess,
        codeAccess: preset.codeAccess,
      });
      // Each seat on the newest model of its first line.
      expect(s.seats.map((x) => x.model)).toEqual(
        preset.seats.map((x) => lineModels(x.lines[0] ?? "claude-opus", TODAY)[0]),
      );
      s.seats.forEach((seat, i) => {
        const want = preset.seats[i];
        expect(seat).toMatchObject({
          position: i,
          persona: want?.persona ?? null,
          reasoningEffort: want?.reasoningEffort,
          answerLength: want?.answerLength ?? null,
          contextBudget: want?.contextBudget ?? null,
          webAccess: want?.webAccess ?? null,
          codeAccess: want?.codeAccess ?? null,
          muted: want?.muted ?? false,
        });
        if (want?.name) expect(seat.displayName).toBe(want.name);
      });
      expect(events(s)).toEqual([`You started from the quick start "${preset.name}"`]);
    },
  );

  it("leaves out the seats the chair unticked", async () => {
    const { call, llm, state } = setup();
    llm.models = EVERY_MODEL;
    const res = await call("POST", "/api/meetings", {
      title: "T",
      preset: { id: "big-decision", leaveOut: [3, 4] },
      brief: "Two options.",
    });
    expect(res.status).toBe(201);
    const s = await state(res.body.id);
    expect(s.seats.map((x) => x.displayName)).toEqual([
      "Claude Fable 5.2",
      "GPT-6.3 Astra",
      "DeepSeek V4 Pro",
    ]);
    expect(s.messages.some((m) => m.authorKind === "brief" && m.content === "Two options.")).toBe(
      true,
    );
  });

  it("takes a new version the day llmgw lists it, asking /v1/limits only as far as it needs", async () => {
    const { call, llm, state } = setup();
    llm.models = [...EVERY_MODEL, info("claude-fable-5-3"), info("gpt-6.4-astra")];
    const asked: string[] = [];
    const limits = llm.limits.bind(llm);
    llm.limits = async (model) => {
      asked.push(model);
      return limits(model);
    };
    const res = await call("POST", "/api/meetings", { title: "T", preset: { id: "big-decision" } });
    const s = await state(res.body.id);
    expect(s.seats.map((x) => [x.displayName, x.model])).toEqual([
      ["Claude Fable 5.3", "claude-fable-5-3"],
      ["GPT-6.4 Astra", "gpt-6.4-astra"],
      ["DeepSeek V4 Pro", "deepseek-v4-pro"],
      ["Skeptic", "gpt-6.2-sol"],
      ["Scribe", "claude-sonnet-5-5"],
    ]);
    // One question per seat's model, not one per version on llmgw.
    expect(asked.sort()).toEqual(
      [
        "claude-fable-5-3",
        "claude-sonnet-5-5",
        "deepseek-v4-pro",
        "gpt-6.2-sol",
        "gpt-6.4-astra",
      ].sort(),
    );
  });

  it("goes down a seat's lines for a model off the plan or refused by /v1/limits", async () => {
    const { call, llm, state } = setup();
    llm.models = EVERY_MODEL.map((m) => (m.id === "gpt-6.2-sol" ? { ...m, available: false } : m));
    llm.limitsByModel.set("deepseek-v4-pro", {
      status: "unavailable",
      available: { kind: "unavailable", reason: "not on the plan" },
    });
    const res = await call("POST", "/api/meetings", { title: "T", preset: { id: "quick-take" } });
    const s = await state(res.body.id);
    expect(s.seats.map((x) => x.model)).toEqual([
      "claude-sonnet-5-5",
      "gpt-6.1-sol",
      "deepseek-flash",
    ]);
  });

  it("seats what it can, and names the seat it couldn't", async () => {
    // The fake llmgw's own list: Opus 5.5, GPT-6 Luna and V4 Pro. Big decision's Scribe wants Sonnet or Haiku.
    const { call, state } = setup();
    const res = await call("POST", "/api/meetings", { title: "T", preset: { id: "big-decision" } });
    expect(res.status).toBe(201);
    expect(res.body.unseated).toEqual(["Scribe"]);
    const s = await state(res.body.id);
    expect(s.seats.map((x) => [x.displayName, x.model])).toEqual([
      ["Claude Opus 5.5", "claude-opus-5-5"],
      ["GPT-6 Luna", "gpt-6-luna"],
      ["DeepSeek V4 Pro", "deepseek-v4-pro"],
      ["Skeptic", "gpt-6-luna"],
    ]);
    expect(events(s)).toEqual([
      'You started from the quick start "Big decision"',
      "Scribe wasn't seated: no Claude Sonnet or Claude Haiku model is on your plans now",
    ]);
  });

  it("makes nothing when the choice is wrong, no model fits, or llmgw is down", async () => {
    const { call, llm } = setup();
    const post = (preset: unknown) => call("POST", "/api/meetings", { title: "T", preset });
    expect((await post({ id: "nope" })).status).toBe(400);
    expect((await post({ id: "saver", leaveOut: [3] })).body.error).toBe('"Saver" has 3 seats.');
    expect((await post({ id: "saver", leaveOut: [0, 1, 2] })).body.error).toMatch(/at least one/);
    llm.models = [];
    expect((await post({ id: "saver" })).body.error).toMatch(/None of the models "Saver" uses/);
    llm.listModels = async () => {
      throw new LlmError("gateway_error", "down");
    };
    expect((await post({ id: "saver" })).status).toBe(502);
    expect((await call("GET", "/api/meetings")).body as MeetingSummary[]).toEqual([]);
  });

  it("runs as set up: the muted Scribe sits out the round, then writes the decision in its role", async () => {
    const { call, engine, llm, state } = setup();
    llm.models = EVERY_MODEL;
    for (const m of EVERY_MODEL) llm.on(m.id, { chunks: [`${m.id} says hi`] });
    const id = (await call("POST", "/api/meetings", { title: "T", preset: { id: "big-decision" } }))
      .body.id as string;
    await call("POST", `/api/meetings/${id}/actions`, {
      text: "Which one?",
      mode: "blind",
      targets: "everyone",
    });
    await engine.waitIdle(id);
    expect(llm.calls.map((c) => c.model).sort()).toEqual(
      ["claude-fable-5-2", "deepseek-v4-pro", "gpt-6.2-sol", "gpt-6.3-astra"].sort(),
    );
    const first = llm.calls.find((c) => c.model === "claude-fable-5-2");
    expect(first?.reasoningEffort).toBe("medium");

    const scribe = (await state(id)).seats.find((x) => x.displayName === "Scribe");
    await call("POST", `/api/meetings/${id}/wrap-up`, {
      seatId: scribe?.id,
      kind: "decision",
    });
    await engine.waitIdle(id);
    const wrap = llm.calls.at(-1);
    expect(wrap?.model).toBe("claude-sonnet-5-5");
    const system = wrap?.messages[0]?.content as string;
    expect(system).toContain("Your role in this meeting:");
    expect(system).toContain("don't count yourself as a participant");
  });
});
