// Quick starts (ADR 0023): ready-made meetings for the situations that come up most, so a meeting starts with its
// room rules and seats in one step. Fixed in code, like the intro templates (ADR 0013). The research behind each one,
// and the live trial that tuned it, is in docs/quick-starts.md.
//
// The chair can also save a meeting's room rules and seats as a quick start of their own (ADR 0025). Those live in the
// database, one list per person, and are made into meetings by the same code.

import { z } from "zod";
import type {
  AnswerLength,
  CodeAccess,
  ContextBudget,
  Meeting,
  ReasoningEffort,
  Seat,
  Source,
  WebAccess,
} from "./domain.js";
import { lineModels, MODEL_LINES, type ModelLine, modelLineOf } from "./model-lines.js";
import { prettyModelName, uniqueSeatName } from "./names.js";

export const PRESET_IDS = [
  "quick-take",
  "big-decision",
  "fact-check",
  "numbers",
  "stress-test",
  "brainstorm",
  "document-review",
  "saver",
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export interface PresetSeat {
  /**
   * Model lines, best first. When the meeting is made the seat gets the newest version of the first line that has
   * one on the current plans; after that it always uses exactly that model (ADR 0002). Lines, not model IDs, so a
   * new version is used the day llmgw lists it; more than one, because plans change and on a smaller ChatGPT plan
   * only some GPT models work. Empty only on a saved seat kept on one exact `model`.
   */
  lines: readonly ModelLine[];
  /** A saved seat's model: the one it uses, always, when it has no lines. */
  model?: string;
  /** The seat's name; omitted, the model's own ("Claude Sonnet 5.5"). */
  name?: string;
  persona?: string;
  reasoningEffort: ReasoningEffort;
  /** Omitted: follow the room rule. */
  answerLength?: AnswerLength;
  /** Omitted: Standard. */
  contextBudget?: ContextBudget;
  /** Omitted: follow the room rule. */
  webAccess?: WebAccess;
  /** Omitted: follow the room rule. */
  codeAccess?: CodeAccess;
  /** Sits out rounds: it writes the wrap-up, or answers when the Chair asks it alone. */
  muted?: boolean;
}

/** What every quick start has, built in or saved: enough to make the meeting. */
export interface QuickStart {
  id: string;
  name: string;
  /** When to pick it, in one line. Empty on a saved one without a note. */
  when: string;
  answerLength: AnswerLength;
  webAccess: WebAccess;
  codeAccess: CodeAccess;
  seats: readonly PresetSeat[];
}

/** A built-in quick start. */
export interface MeetingPreset extends QuickStart {
  id: PresetId;
  /** How fast a round is and how much allowance it takes, in a few words. */
  pace: string;
  /** A title for the New meeting dialog's placeholder. */
  titleExample: string;
  /** How to run the meeting, in the UI's words. Shown in the empty meeting. */
  steps: readonly string[];
}

// Model lines, best first. Each ends on a line that every plan so far has had. On the plans of 2026-12-17 the first
// line's newest versions are Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5, GPT-6.3 Astra, GPT-6.2 Sol, GPT-6 Luna,
// DeepSeek V4 Pro and DeepSeek Flash: the models the trial ran (docs/quick-starts.md).
const CLAUDE_TOP: ModelLine[] = ["claude-fable", "claude-opus", "claude-sonnet"];
const CLAUDE_STRONG: ModelLine[] = ["claude-opus", "claude-sonnet"];
const CLAUDE_FAST: ModelLine[] = ["claude-sonnet", "claude-haiku"];
const CLAUDE_LIGHT: ModelLine[] = ["claude-haiku"];
const GPT_TOP: ModelLine[] = ["gpt-astra", "gpt-sol", "gpt-luna"];
const GPT_STRONG: ModelLine[] = ["gpt-sol", "gpt-luna"];
const GPT_LIGHT: ModelLine[] = ["gpt-luna"];
// V4 Pro reads text only: a seat on it gets llmgw's description of each image (ADR 0016).
const DEEPSEEK_TOP: ModelLine[] = ["deepseek-pro", "deepseek-flash"];
const DEEPSEEK_LIGHT: ModelLine[] = ["deepseek-flash"];

// From the trial (docs/quick-starts.md): Claude Sonnet 5.5 searched "PostgreSQL 18 released latest major release",
// found what it expected, and missed 19; DeepSeek Flash named its source without a link.
const FACT_CHECKER =
  "Search for what is true now, not for what you remember: leave any version, date or price you expect out of your first search, so the results can prove you wrong. Read the page your answer rests on, prefer the primary source (the maker, the project, the official notice), and link every source you used.";

const SCRIBE =
  "You write the meeting's minutes and decisions, and you sit out the rounds. When the Chair asks you to wrap up, be exact: say which participant took which position, in their words where it matters, and don't count yourself as a participant or add views of your own.";

export const MEETING_PRESETS: readonly MeetingPreset[] = [
  {
    id: "quick-take",
    name: "Quick take",
    when: "An everyday question: three views from three model families in under a minute.",
    pace: "Fast · light on allowance",
    titleExample: "e.g. Replace the NAS drives now or wait for SMART warnings?",
    answerLength: "concise",
    webAccess: "on",
    codeAccess: "on",
    seats: [
      { lines: CLAUDE_FAST, reasoningEffort: "low" },
      { lines: GPT_STRONG, reasoningEffort: "low" },
      { lines: DEEPSEEK_TOP, reasoningEffort: "off" },
    ],
    steps: [
      "Ask your question with Everyone · blind: each seat answers without seeing the others.",
      "Follow up with one seat by @mentioning it, or Reply to… the answer you want challenged.",
      "If they split, take a Poll to see where each one lands and how sure it is.",
    ],
  },
  {
    id: "big-decision",
    name: "Big decision",
    when: "A choice that matters: the strongest models, a skeptic, several rounds, and a written decision.",
    pace: "Thorough · heavy on allowance",
    titleExample: "e.g. One shared Postgres for the cluster, or one per app?",
    answerLength: "concise",
    webAccess: "on",
    codeAccess: "on",
    seats: [
      { lines: CLAUDE_TOP, reasoningEffort: "medium", contextBudget: "full" },
      { lines: GPT_TOP, reasoningEffort: "medium", contextBudget: "full" },
      { lines: DEEPSEEK_TOP, reasoningEffort: "medium", contextBudget: "full" },
      {
        lines: GPT_STRONG,
        name: "Skeptic",
        persona:
          "Play the skeptic. Look for what could go wrong, what's being assumed without evidence, and what the choice costs later. Say plainly when you think the others are wrong; agree only when the case holds up.",
        reasoningEffort: "medium",
        contextBudget: "full",
      },
      {
        lines: CLAUDE_FAST,
        name: "Scribe",
        persona: SCRIBE,
        reasoningEffort: "low",
        contextBudget: "full",
        muted: true,
      },
    ],
    steps: [
      "Put the facts, constraints and options in the brief first: every seat always sees it.",
      "Ask for a recommendation with Everyone · blind, so no seat anchors on another.",
      "Then Everyone · in turn: each seat reacts to the answers above it. Repeat with new facts as you learn them.",
      "Take a Poll with the options to see where each seat stands and how sure it is.",
      "Wrap up → Decision, written by Scribe. Check it, then Post to the meeting.",
    ],
  },
  {
    id: "fact-check",
    name: "Fact check",
    when: "The answer depends on current facts: prices, versions, specs, news. Every seat searches first and cites.",
    pace: "Medium · light on allowance",
    titleExample: "e.g. What's the latest PostgreSQL release, and what changed?",
    answerLength: "concise",
    webAccess: "must",
    codeAccess: "on",
    seats: [
      { lines: CLAUDE_FAST, persona: FACT_CHECKER, reasoningEffort: "low" },
      { lines: GPT_STRONG, persona: FACT_CHECKER, reasoningEffort: "low" },
      { lines: DEEPSEEK_LIGHT, persona: FACT_CHECKER, reasoningEffort: "low" },
    ],
    steps: [
      "Ask with Everyone · blind: each seat searches, reads its sources and links them.",
      "Where they disagree, ask Everyone · in turn to check each other's sources and dates.",
      "Paste a link you trust into your message: seats may read any link you post.",
    ],
  },
  {
    id: "numbers",
    name: "Numbers & sizing",
    when: "Costs, capacity, timelines and comparisons where the sums must be right: seats run Python and look up prices.",
    pace: "Medium · moderate allowance",
    titleExample: "e.g. When does the NAS fill up, and what would off-site backup cost?",
    answerLength: "concise",
    webAccess: "must",
    codeAccess: "on",
    seats: [
      { lines: CLAUDE_STRONG, reasoningEffort: "medium" },
      { lines: GPT_STRONG, reasoningEffort: "medium" },
      { lines: DEEPSEEK_TOP, reasoningEffort: "medium" },
    ],
    steps: [
      "Put your numbers and assumptions in the brief, with units.",
      "Ask with Everyone · blind: each seat checks with a tool first, Python for sums and a search for prices.",
      "Compare the results. @mention a seat whose number is off and ask it to show its working.",
    ],
  },
  {
    id: "stress-test",
    name: "Stress test a plan",
    when: "You have a plan and want it attacked before you commit: an advocate, a skeptic, an operator and a judge.",
    pace: "Medium · moderate allowance",
    titleExample: "e.g. Move the family photos to self-hosted Immich",
    answerLength: "concise",
    webAccess: "on",
    codeAccess: "on",
    seats: [
      {
        lines: GPT_STRONG,
        name: "Advocate",
        persona:
          "Make the strongest honest case for the Chair's plan. When others find a weakness, fix it with a concrete change rather than defending the plan as it is, and concede what can't be fixed.",
        reasoningEffort: "medium",
      },
      {
        lines: CLAUDE_STRONG,
        name: "Skeptic",
        persona:
          "Find the ways this plan fails: wrong assumptions, hidden costs, single points of failure, and what breaks in a year. Rank the risks by how likely and how bad they are. Don't soften them, and don't invent problems either.",
        reasoningEffort: "medium",
      },
      {
        lines: DEEPSEEK_TOP,
        name: "Operator",
        persona:
          "You will run this plan day to day. Judge the setup effort, upkeep, monitoring, recovery when it breaks, and what the Chair will have to do by hand. Prefer boring, proven options.",
        reasoningEffort: "medium",
      },
      {
        lines: GPT_TOP,
        name: "Judge",
        persona:
          "Stay out of the debate. When the Chair asks you to wrap up, weigh each side's points on their merits, not on who argued hardest, and give a verdict: go, go with changes, or don't. List the changes that matter most.",
        reasoningEffort: "medium",
        contextBudget: "full",
        muted: true,
      },
    ],
    steps: [
      "Put the plan in the brief: what, why, when, and what you already have.",
      "Ask Everyone · blind to review the plan, so each role attacks or defends it on its own.",
      "Then Everyone · in turn, so the Advocate answers the objections and the others respond.",
      "Wrap up → Decision, written by the Judge, for a verdict and the changes that matter.",
    ],
  },
  {
    id: "brainstorm",
    name: "Brainstorm",
    when: "Many options fast: names, ideas, angles. Three different angles, no tools, quick turns.",
    pace: "Fast · light on allowance",
    titleExample: "e.g. A weekend project to teach the kids electronics",
    answerLength: "concise",
    webAccess: "off",
    codeAccess: "off",
    seats: [
      {
        lines: CLAUDE_FAST,
        name: "Bold ideas",
        persona:
          "Go for unusual, bold ideas, including ones that sound a little crazy. Give 5 to 8 distinct ideas as a short list, one line of at most 25 words each.",
        reasoningEffort: "low",
      },
      {
        lines: GPT_STRONG,
        name: "Practical",
        persona:
          "Give ideas the Chair could start this week with what they already have. 5 to 8 distinct ideas as a short list, one line of at most 25 words each.",
        reasoningEffort: "low",
      },
      {
        lines: DEEPSEEK_TOP,
        name: "Outsider",
        persona:
          "Bring ideas from other fields, other countries and other trades that people here wouldn't think of. 5 to 8 distinct ideas as a short list, one line of at most 25 words each.",
        reasoningEffort: "off",
      },
    ],
    steps: [
      "Ask for ideas with Everyone · blind, so the angles stay different.",
      "Then Everyone · in turn: build on, combine or improve the best ideas above.",
      "Take a Poll with your top few to see which ones the seats would pick.",
    ],
  },
  {
    id: "document-review",
    name: "Document review",
    when: "Review a document, proposal, contract or code: attach it to the brief, and three reviewers look at it from different sides.",
    pace: "Medium · moderate allowance",
    titleExample: "e.g. Review the roof quote",
    answerLength: "detailed",
    webAccess: "off",
    codeAccess: "on",
    seats: [
      {
        lines: CLAUDE_FAST,
        name: "Editor",
        persona:
          "Review clarity, structure and tone. Quote the exact passage before each suggestion, and give the rewrite.",
        reasoningEffort: "low",
        contextBudget: "full",
      },
      {
        lines: GPT_STRONG,
        name: "Critic",
        persona:
          "Check the substance: gaps, contradictions, unsupported claims, missing cases and risks. Quote the passage and say why it matters. Lead with the most serious problems.",
        reasoningEffort: "medium",
        contextBudget: "full",
      },
      {
        lines: DEEPSEEK_LIGHT,
        name: "Fact checker",
        persona:
          "Check the document's facts, numbers and dates. Redo every sum and total with Python, and look up claims that can be checked. Quote each claim and say whether it holds.",
        reasoningEffort: "low",
        contextBudget: "full",
        webAccess: "on",
      },
    ],
    steps: [
      "Attach the document to the brief: a PDF, Word or text file, or paste it in.",
      "Ask Everyone · blind to review it. Answers are Detailed here, so expect longer reviews.",
      "@mention a reviewer to dig into one point, or Wrap up → Open questions for what still needs an answer.",
    ],
  },
  {
    id: "saver",
    name: "Saver",
    when: "When allowance runs low, or for throwaway questions: the lightest model of each family, thinking off.",
    pace: "Fastest · lightest on allowance",
    titleExample: "e.g. RAID 5 or RAID 10 for four drives?",
    answerLength: "concise",
    webAccess: "off",
    codeAccess: "on",
    seats: [
      { lines: CLAUDE_LIGHT, reasoningEffort: "off", contextBudget: "small" },
      { lines: GPT_LIGHT, reasoningEffort: "off", contextBudget: "small" },
      { lines: DEEPSEEK_LIGHT, reasoningEffort: "off", contextBudget: "small" },
    ],
    steps: [
      "Ask with Everyone · blind.",
      "Need more depth on one answer? Edit seat… to raise its thinking effort, or start a Quick take.",
    ],
  },
];

export function findPreset(id: string | null | undefined): MeetingPreset | undefined {
  return MEETING_PRESETS.find((p) => p.id === id);
}

/** One preset seat as it will sit in the meeting. */
export interface ResolvedPresetSeat {
  /** Its place in the preset's list. */
  index: number;
  seat: PresetSeat;
  model: string;
  /** The display name, unique within the meeting. */
  displayName: string;
}

export interface ResolvedPreset {
  seats: ResolvedPresetSeat[];
  /** Seats none of whose lines has a model that can be used now. */
  unseated: { index: number; seat: PresetSeat; name: string }[];
}

/** The models a seat could get among `ids`, in the order it would take them: line by line, newest first. */
export function presetSeatCandidates(seat: PresetSeat, ids: Iterable<string>): string[] {
  const list = [...ids];
  if (!seat.lines.length) return list.filter((id) => id === seat.model);
  return seat.lines.flatMap((line) => lineModels(line, list));
}

/**
 * Picks each seat's model from `usable`, the IDs that can be used now: the newest of its first line that has one.
 * Seats in `leaveOut` (indexes) are skipped; a seat with no usable model is reported in `unseated`. Names are made
 * unique the way Add seat does it.
 */
export function resolvePreset(
  preset: Pick<QuickStart, "seats">,
  usable: Iterable<string>,
  leaveOut: readonly number[] = [],
): ResolvedPreset {
  const ids = [...usable];
  const skip = new Set(leaveOut);
  const seats: ResolvedPresetSeat[] = [];
  const unseated: ResolvedPreset["unseated"] = [];
  preset.seats.forEach((seat, index) => {
    if (skip.has(index)) return;
    const model = presetSeatCandidates(seat, ids)[0];
    if (!model) {
      unseated.push({ index, seat, name: presetSeatLabel(seat) });
      return;
    }
    const displayName = uniqueSeatName(
      seat.name ?? prettyModelName(model),
      seats.map((s) => s.displayName),
    );
    seats.push({ index, seat, model, displayName });
  });
  return { seats, unseated };
}

/** A preset seat's name before its model is known: its role, or its first line's name ("Claude Fable"). */
export function presetSeatLabel(seat: PresetSeat): string {
  return seat.name ?? presetSeatLines(seat)[0] ?? "";
}

/** A seat's lines by name: ["Claude Sonnet", "Claude Haiku"]. On one exact model, that model's name. */
export function presetSeatLines(seat: PresetSeat): string[] {
  if (!seat.lines.length) return seat.model ? [prettyModelName(seat.model)] : [];
  return seat.lines.map((line) => MODEL_LINES[line].name);
}

// ── The chair's own quick starts (ADR 0025) ─────────────────────────────────

export const QUICK_START_NAME_MAX = 60;
export const QUICK_START_WHEN_MAX = 140;
/** As many as New meeting can leave out, and a message can be sent to. */
export const QUICK_START_MAX_SEATS = 20;

export interface SavedSeat extends PresetSeat {
  /** The model the seat had when it was saved. */
  model: string;
  source: Source;
}

/** A meeting's room rules and seats, saved by the chair under a name. Only they see it. */
export interface SavedQuickStart extends QuickStart {
  seats: SavedSeat[];
  createdAt: string;
  updatedAt: string;
}

/** What "Save as quick start" sends; the API reads the seats and room rules from the meeting itself. */
export const SaveQuickStartInput = z.object({
  name: z.string().trim().min(1).max(QUICK_START_NAME_MAX),
  /** When to pick it, in one line. */
  when: z.string().trim().max(QUICK_START_WHEN_MAX).default(""),
  /** Replace the chair's quick start of the same name. Without it, a taken name is refused. */
  replace: z.boolean().default(false),
});
export type SaveQuickStartInput = z.input<typeof SaveQuickStartInput>;

const nameKey = (name: string) => name.trim().toLowerCase();

/** The quick start that already has this name, ignoring case. */
export function sameNameQuickStart<T extends { name: string }>(
  name: string,
  list: readonly T[],
): T | undefined {
  return list.find((q) => nameKey(q.name) === nameKey(name));
}

/**
 * A meeting's seat as a quick start keeps it. `usable` is llmgw's models on the plans now.
 *
 * - On the newest version of its line, it follows the line, so a newer version is used once there is one. On any
 *   other model the chair chose that one, so it stays on exactly it.
 * - Named after its model ("Claude Opus 5.5", "Claude Opus 5.5 (2)"), it's saved without a name and gets the new
 *   model's. A name the chair gave stays.
 */
export function toSavedSeat(seat: Seat, usable: Iterable<string>): SavedSeat {
  const line = modelLineOf(seat.model)?.line;
  const newest = line && lineModels(line, usable)[0] === seat.model;
  const ownName = seat.displayName.replace(/ \(\d+\)$/, "") !== prettyModelName(seat.model);
  return {
    lines: newest ? [line] : [],
    model: seat.model,
    source: seat.ownedBy,
    ...(ownName ? { name: seat.displayName } : {}),
    ...(seat.persona ? { persona: seat.persona } : {}),
    reasoningEffort: seat.reasoningEffort,
    ...(seat.answerLength ? { answerLength: seat.answerLength } : {}),
    ...(seat.contextBudget ? { contextBudget: seat.contextBudget } : {}),
    ...(seat.webAccess ? { webAccess: seat.webAccess } : {}),
    ...(seat.codeAccess ? { codeAccess: seat.codeAccess } : {}),
    ...(seat.muted ? { muted: true } : {}),
  };
}

/** A meeting's setup, ready to save: its room rules and the seats at the table, in their order. */
export function meetingSetup(
  meeting: Pick<Meeting, "answerLength" | "webAccess" | "codeAccess">,
  seats: readonly Seat[],
  usable: Iterable<string>,
): Pick<SavedQuickStart, "answerLength" | "webAccess" | "codeAccess" | "seats"> {
  const ids = [...usable];
  return {
    answerLength: meeting.answerLength,
    webAccess: meeting.webAccess,
    codeAccess: meeting.codeAccess,
    seats: seats
      .filter((s) => !s.removedAt)
      .sort((a, b) => a.position - b.position)
      .map((s) => toSavedSeat(s, ids)),
  };
}

/** What New meeting sends to start from a quick start. */
export const PresetChoice = z.object({
  /** A built-in one, or the ID of one the chair saved. */
  id: z.union([z.enum(PRESET_IDS), z.string().uuid()]),
  /** Indexes of the preset's seats to leave out. */
  leaveOut: z.array(z.number().int().min(0).max(19)).max(20).default([]),
});
export type PresetChoice = z.input<typeof PresetChoice>;
