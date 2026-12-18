import { MEETING_PRESETS, type MeetingState, type Message } from "@homestorm/shared";
import { describe, expect, it } from "vitest";
import { commonChecks, listItems, numbers, SCENARIOS } from "./scenarios.js";

describe("the trial's scenarios", () => {
  it("cover every quick start once, so a new one can't skip the trial", () => {
    expect(SCENARIOS.map((s) => s.preset).sort()).toEqual(MEETING_PRESETS.map((p) => p.id).sort());
  });

  it("wrap up only with seats their quick start has, muted for that job", () => {
    for (const s of SCENARIOS) {
      const preset = MEETING_PRESETS.find((p) => p.id === s.preset);
      for (const step of s.steps) {
        if (step.kind !== "wrap") continue;
        expect(preset?.seats.find((x) => x.name === step.seat)?.muted).toBe(true);
      }
    }
  });
});

describe("reading answers", () => {
  it("finds numbers with thousands separators and decimals", () => {
    expect(numbers("Subtotal $16,220, not $16,820; 7.43 months and ~88 days")).toEqual([
      16220, 16820, 7.43, 88,
    ]);
  });

  it("counts list items in the usual Markdown shapes", () => {
    expect(listItems("Ideas:\n- one\n* two\n1. three\n2) four\n• five\nnot a list\n-\n")).toBe(5);
  });
});

describe("commonChecks", () => {
  const seat = { id: "s1", displayName: "Claude", answerLength: null, muted: false };
  const msg = (patch: Partial<Message>): Message =>
    ({
      authorKind: "seat",
      seatId: "s1",
      roundId: "r1",
      status: "done",
      content: "word ".repeat(200),
      error: null,
      ...patch,
    }) as Message;
  const state = (messages: Message[], seconds = 30): MeetingState =>
    ({
      meeting: { answerLength: "concise" },
      seats: [seat],
      rounds: [
        {
          id: "r1",
          number: 1,
          mode: "blind",
          createdAt: "2026-12-17T10:00:00Z",
          finishedAt: new Date(Date.parse("2026-12-17T10:00:00Z") + seconds * 1000).toISOString(),
        },
      ],
      messages,
    }) as unknown as MeetingState;

  it("passes a finished, Concise, timely round", () => {
    expect(commonChecks(state([msg({})]), 60).every((c) => c.pass)).toBe(true);
  });

  it("flags an error, a long Concise answer and a slow round", () => {
    const checks = commonChecks(
      state(
        [
          msg({ status: "error", error: { code: "rate_limited", message: "" } }),
          msg({ content: "word ".repeat(400) }),
        ],
        90,
      ),
      60,
    );
    expect(checks.map((c) => [c.pass, c.detail])).toEqual([
      [false, "Claude: rate_limited"],
      [false, "Claude 400"],
      [false, "round 1"],
    ]);
  });
});
