import { findPreset, type MeetingPreset, type ModelInfo } from "@homestorm/shared";
import { describe, expect, it } from "vitest";
import { presetRoomRules, presetSeatRows, presetSeatSettings } from "./presets";

const bigDecision = findPreset("big-decision") as MeetingPreset;

const model = (id: string, available = true): ModelInfo => ({
  id,
  ownedBy: id.startsWith("claude-")
    ? "anthropic"
    : id.startsWith("gpt-")
      ? "openai-codex"
      : "deepseek",
  contextWindow: 1_000_000,
  maxTokens: 128_000,
  input: ["text"],
  available,
  statusDetail: null,
});

describe("presetSeatRows", () => {
  it("names each seat by its role or first line while llmgw's list is loading", () => {
    const rows = presetSeatRows(bigDecision, null);
    expect(rows.map((r) => [r.name, r.model, r.lines[0]])).toEqual([
      ["Claude Fable", null, "Claude Fable"],
      ["GPT Astra", null, "GPT Astra"],
      ["DeepSeek Pro", null, "DeepSeek Pro"],
      ["Skeptic", null, "GPT Sol"],
      ["Scribe", null, "Claude Sonnet"],
    ]);
    expect(rows[4]).toMatchObject({
      muted: true,
      source: "anthropic",
      lines: ["Claude Sonnet", "Claude Haiku"],
    });
  });

  it("shows the newest model of each seat's line, as the API will pick it", () => {
    const models = [
      model("claude-fable-5-1"),
      model("claude-fable-5-2"),
      model("claude-fable-5-3"),
      model("gpt-6.3-astra"),
      model("gpt-6.4-astra", false),
      model("gpt-6.2-sol"),
      model("deepseek-v4-pro"),
      model("claude-sonnet-5-5"),
    ];
    const rows = presetSeatRows(bigDecision, models);
    expect(rows.map((r) => r.model)).toEqual([
      "claude-fable-5-3",
      "gpt-6.3-astra",
      "deepseek-v4-pro",
      "gpt-6.2-sol",
      "claude-sonnet-5-5",
    ]);
    expect(rows[0]?.name).toBe("Claude Fable 5.3");
  });

  it("shows the model the API will pick, and no model for a seat it can't seat", () => {
    // A smaller plan: Luna only for GPT. No Fable; Sonnet but not Haiku.
    const models = [
      model("claude-opus-5-5"),
      model("claude-sonnet-5-5"),
      model("gpt-6-luna"),
      model("gpt-6.3-astra", false),
    ];
    const rows = presetSeatRows(bigDecision, models);
    expect(rows.map((r) => [r.name, r.model])).toEqual([
      ["Claude Opus 5.5", "claude-opus-5-5"],
      ["GPT-6 Luna", "gpt-6-luna"],
      ["DeepSeek Pro", null],
      ["Skeptic", "gpt-6-luna"],
      ["Scribe", "claude-sonnet-5-5"],
    ]);
  });

  it("keeps a left-out seat's model on show, and its name out of the clash check", () => {
    const models = [model("claude-sonnet-5-5"), model("gpt-6.2-sol"), model("deepseek-v4-pro")];
    const quick = findPreset("quick-take") as MeetingPreset;
    const rows = presetSeatRows(quick, models, [1]);
    expect(rows.map((r) => [r.name, r.model, r.leftOut])).toEqual([
      ["Claude Sonnet 5.5", "claude-sonnet-5-5", false],
      ["GPT-6.2 Sol", "gpt-6.2-sol", true],
      ["DeepSeek V4 Pro", "deepseek-v4-pro", false],
    ]);
  });
});

describe("a saved quick start's rows", () => {
  it("keeps a pinned seat on its own model, and says so", () => {
    const seats = [
      {
        lines: [],
        model: "gemini-3.1-pro-preview",
        source: "google" as const,
        name: "Elder",
        reasoningEffort: "low" as const,
      },
    ];
    const [row] = presetSeatRows({ seats }, [model("gemini-3.1-pro-preview")]);
    expect(row).toMatchObject({
      name: "Elder",
      model: "gemini-3.1-pro-preview",
      source: "google",
      settings: ["always this model"],
    });
    expect(presetSeatRows({ seats }, [model("claude-opus-5-5")])[0]).toMatchObject({
      model: null,
      lines: ["Gemini 3.1 Pro Preview"],
    });
  });
});

describe("presetSeatSettings", () => {
  it("says what differs from the defaults, in the seat card's words", () => {
    expect(
      presetSeatSettings({
        lines: ["claude-opus"],
        reasoningEffort: "medium",
        contextBudget: "full",
        webAccess: "must",
        muted: true,
      }),
    ).toEqual(["effort medium", "Full context", "searches first", "sits out rounds"]);
    expect(presetSeatSettings({ lines: ["claude-opus"], reasoningEffort: "low" })).toEqual([]);
    expect(
      presetSeatSettings({
        lines: ["claude-opus"],
        reasoningEffort: "off",
        answerLength: "detailed",
        codeAccess: "off",
      }),
    ).toEqual(["thinking off", "Detailed answers", "no Python"]);
  });
});

describe("presetRoomRules", () => {
  it("names the room rules, leaving out the tools this server doesn't offer", () => {
    const fact = findPreset("fact-check") as MeetingPreset;
    expect(presetRoomRules(fact)).toBe(
      "Concise answers · web tools: Must search first · Python: On",
    );
    expect(presetRoomRules(fact, { web: false, code: false })).toBe("Concise answers");
  });
});
