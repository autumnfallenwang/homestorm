import { describe, expect, it } from "vitest";
import { maxOutputTokens } from "./budget.js";
import { AddSeatInput, CreateMeetingInput } from "./domain.js";
import { lineModels, MODEL_LINES, type ModelLine } from "./model-lines.js";
import {
  findPreset,
  MEETING_PRESETS,
  type MeetingPreset,
  PRESET_IDS,
  presetSeatCandidates,
  presetSeatLabel,
  presetSeatLines,
  resolvePreset,
} from "./presets.js";
import { LLMGW } from "./testing/llmgw-models.js";

const sourceOf = (line: ModelLine) => MODEL_LINES[line].source;

describe("MEETING_PRESETS", () => {
  it("has one preset per id, in the id list's order", () => {
    expect(MEETING_PRESETS.map((p) => p.id)).toEqual([...PRESET_IDS]);
  });

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s: every seat is one Add seat would accept",
    (_, preset) => {
      for (const seat of preset.seats) {
        const parsed = AddSeatInput.safeParse({
          model: lineModels(seat.lines[0] as ModelLine, LLMGW)[0],
          displayName: seat.name,
          persona: seat.persona,
          reasoningEffort: seat.reasoningEffort,
          answerLength: seat.answerLength,
          contextBudget: seat.contextBudget,
          webAccess: seat.webAccess,
          codeAccess: seat.codeAccess,
        });
        expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      }
    },
  );

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s: each seat's lines from one source, each with a model on llmgw today",
    (_, preset) => {
      for (const seat of preset.seats) {
        expect(seat.lines.length).toBeGreaterThan(0);
        expect(new Set(seat.lines.map(sourceOf)).size).toBe(1);
        expect(new Set(seat.lines).size).toBe(seat.lines.length);
        for (const line of seat.lines) expect(lineModels(line, LLMGW), line).not.toEqual([]);
      }
    },
  );

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s: a meeting someone can start right away",
    (_, preset) => {
      const speaking = preset.seats.filter((s) => !s.muted);
      // Room to disagree: at least two seats answer a round, from at least two families.
      expect(speaking.length).toBeGreaterThanOrEqual(2);
      expect(new Set(speaking.map((s) => sourceOf(s.lines[0] as ModelLine))).size).toBeGreaterThan(
        1,
      );
      // Role names are unique, so two seats never read as one participant.
      const names = preset.seats.flatMap((s) => (s.name ? [s.name.toLowerCase()] : []));
      expect(new Set(names).size).toBe(names.length);
      expect(preset.steps.length).toBeGreaterThan(0);
      expect(preset.when.length).toBeLessThan(140);
    },
  );

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s: a muted seat is there to wrap up, and the steps say so",
    (_, preset) => {
      for (const seat of preset.seats.filter((s) => s.muted)) {
        expect(seat.name).toBeTruthy();
        expect(seat.persona).toMatch(/wrap up/i);
        expect(preset.steps.join(" ")).toContain(seat.name as string);
      }
    },
  );

  it.each(MEETING_PRESETS.map((p) => [p.name, p] as const))(
    "%s: the steps use the message box's and header's words",
    (_, preset) => {
      const text = preset.steps.join(" ");
      // A step that names a send mode or an action names it as the UI does.
      expect(text).not.toMatch(/blind round|in-turn round|everyone blind/i);
      if (/wrap/i.test(text)) expect(text).toMatch(/Wrap up → (Minutes|Decision|Open questions)/);
    },
  );

  it("asks a tool-first seat only where tools are on", () => {
    for (const preset of MEETING_PRESETS) {
      for (const seat of preset.seats) {
        const web = seat.webAccess ?? preset.webAccess;
        const code = seat.codeAccess ?? preset.codeAccess;
        if (seat.persona && /python/i.test(seat.persona)) expect(code).toBe("on");
        if (seat.persona && /look up|search/i.test(seat.persona)) expect(web).not.toBe("off");
      }
    }
  });

  it("keeps every seat's output cap within its first model's limit", () => {
    for (const preset of MEETING_PRESETS) {
      for (const seat of preset.seats) {
        const length = seat.answerLength ?? preset.answerLength;
        // 64,000 is the smallest max_tokens of any version of the lines (Claude 4.5).
        expect(maxOutputTokens(length, seat.reasoningEffort, null)).toBeLessThanOrEqual(64_000);
      }
    }
  });

  it("is a valid choice in New meeting", () => {
    expect(
      CreateMeetingInput.safeParse({ title: "T", preset: { id: "big-decision", leaveOut: [4] } })
        .success,
    ).toBe(true);
    expect(CreateMeetingInput.safeParse({ title: "T", preset: { id: "nope" } }).success).toBe(
      false,
    );
    expect(
      CreateMeetingInput.parse({ title: "T", preset: { id: "saver" } }).preset?.leaveOut,
    ).toEqual([]);
  });
});

describe("resolvePreset", () => {
  const preset: MeetingPreset = {
    id: "quick-take",
    name: "Test",
    when: "",
    pace: "",
    titleExample: "",
    answerLength: "concise",
    webAccess: "off",
    codeAccess: "on",
    steps: ["Ask."],
    seats: [
      { lines: ["claude-fable", "claude-sonnet"], reasoningEffort: "low" },
      { lines: ["gpt-astra", "gpt-luna"], name: "Skeptic", reasoningEffort: "low" },
      { lines: ["deepseek-pro"], reasoningEffort: "off" },
      { lines: ["claude-sonnet"], reasoningEffort: "low" },
    ],
  };

  it("takes the newest model of each seat's first line, in the preset's order", () => {
    const { seats, unseated } = resolvePreset(preset, LLMGW);
    expect(seats.map((s) => [s.index, s.model, s.displayName])).toEqual([
      [0, "claude-fable-5-2", "Claude Fable 5.2"],
      [1, "gpt-6.3-astra", "Skeptic"],
      [2, "deepseek-v4-pro", "DeepSeek V4 Pro"],
      [3, "claude-sonnet-5-5", "Claude Sonnet 5.5"],
    ]);
    expect(unseated).toEqual([]);
  });

  it("takes a new version the day llmgw lists it", () => {
    const { seats } = resolvePreset(preset, [...LLMGW, "claude-fable-5-3", "gpt-6.4-astra"]);
    expect(seats.map((s) => s.displayName).slice(0, 2)).toEqual(["Claude Fable 5.3", "Skeptic"]);
    expect(seats[1]?.model).toBe("gpt-6.4-astra");
  });

  it("takes an older version, then the next line, when a model isn't on the plan", () => {
    const off = new Set([
      "gpt-6.3-astra",
      "claude-fable-5-2",
      "claude-fable-5-1",
      "claude-fable-5",
    ]);
    const { seats } = resolvePreset(
      preset,
      LLMGW.filter((m) => !off.has(m)),
    );
    expect(seats.map((s) => s.model)).toEqual([
      "claude-sonnet-5-5",
      "gpt-6.2-astra",
      "deepseek-v4-pro",
      "claude-sonnet-5-5",
    ]);
    // Two seats ended up on one model: the second gets "(2)", as Add seat does.
    expect(seats.map((s) => s.displayName)).toEqual([
      "Claude Sonnet 5.5",
      "Skeptic",
      "DeepSeek V4 Pro",
      "Claude Sonnet 5.5 (2)",
    ]);
  });

  it("reports a seat with no usable model, and seats the rest", () => {
    const { seats, unseated } = resolvePreset(
      preset,
      LLMGW.filter((m) => !m.startsWith("deepseek-")),
    );
    expect(seats.map((s) => s.index)).toEqual([0, 1, 3]);
    expect(unseated.map((u) => [u.index, u.name])).toEqual([[2, "DeepSeek Pro"]]);
  });

  it("leaves out the seats the chair unticked, without reporting them", () => {
    const { seats, unseated } = resolvePreset(preset, LLMGW, [0, 2]);
    expect(seats.map((s) => s.index)).toEqual([1, 3]);
    expect(unseated).toEqual([]);
  });

  it("lists a seat's candidates line by line, newest first", () => {
    expect(
      presetSeatCandidates({ lines: ["gpt-astra", "gpt-luna"], reasoningEffort: "low" }, LLMGW),
    ).toEqual(["gpt-6.3-astra", "gpt-6.2-astra", "gpt-6-astra", "gpt-6-luna", "gpt-5.6-luna"]);
  });
});

describe("findPreset and presetSeatLabel", () => {
  it("finds a preset by id, and nothing for an unknown or empty one", () => {
    expect(findPreset("fact-check")?.webAccess).toBe("must");
    expect(findPreset("gone")).toBeUndefined();
    expect(findPreset(null)).toBeUndefined();
  });

  it("names a seat by its role, or else its first line", () => {
    expect(presetSeatLabel({ lines: ["gpt-luna"], name: "Judge", reasoningEffort: "low" })).toBe(
      "Judge",
    );
    const fast = { lines: ["claude-sonnet", "claude-haiku"], reasoningEffort: "off" } as const;
    expect(presetSeatLabel(fast)).toBe("Claude Sonnet");
    expect(presetSeatLines(fast)).toEqual(["Claude Sonnet", "Claude Haiku"]);
  });
});
