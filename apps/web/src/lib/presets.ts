// How New meeting shows a quick start (ADR 0023) before it's made: each seat with the model it will get and its
// settings in the seat card's words. Pure, so it's unit tested.

import {
  ANSWER_LENGTH_LABEL,
  CODE_ACCESS_LABEL,
  MODEL_LINES,
  type ModelInfo,
  type PresetSeat,
  presetSeatCandidates,
  presetSeatLabel,
  presetSeatLines,
  prettyModelName,
  type QuickStart,
  resolvePreset,
  type Source,
  WEB_ACCESS_LABEL,
} from "@homestorm/shared";

export interface PresetSeatRow {
  index: number;
  /** The name it will have in the meeting. */
  name: string;
  /** The model it will get; null while llmgw's list is unknown, or when none of its lines has a model on the plans. */
  model: string | null;
  /** Its model lines by name, best first: ["Claude Fable", "Claude Opus", "Claude Sonnet"]. */
  lines: string[];
  source: Source;
  /** Its own settings, in the seat card's words: "effort medium · Full context". */
  settings: string[];
  persona: string | null;
  muted: boolean;
  /** The chair unticked it. */
  leftOut: boolean;
}

/** The seat card's words for a seat's own settings (seats-panel.tsx `ownSettings`), plus "sits out rounds". */
export function presetSeatSettings(seat: PresetSeat): string[] {
  return [
    seat.reasoningEffort === "off"
      ? "thinking off"
      : seat.reasoningEffort !== "low"
        ? `effort ${seat.reasoningEffort}`
        : "",
    seat.answerLength ? `${ANSWER_LENGTH_LABEL[seat.answerLength]} answers` : "",
    seat.contextBudget && seat.contextBudget !== "standard"
      ? `${seat.contextBudget[0]?.toUpperCase()}${seat.contextBudget.slice(1)} context`
      : "",
    seat.webAccess
      ? { off: "no web tools", on: "web tools", must: "searches first" }[seat.webAccess]
      : "",
    seat.codeAccess ? (seat.codeAccess === "on" ? "Python" : "no Python") : "",
    seat.muted ? "sits out rounds" : "",
    // A saved seat kept on one exact model (ADR 0025); the others get the newest of their line.
    seat.lines.length ? "" : "always this model",
  ].filter(Boolean);
}

/** A seat on one exact model has no line to tell its source by; a saved seat keeps it. */
function seatSource(seat: PresetSeat & { source?: Source }): Source {
  const line = seat.lines[0];
  return line ? MODEL_LINES[line].source : (seat.source ?? "anthropic");
}

/**
 * The preset's seats as they would be made. With `models` (llmgw's list) each seat gets the model the API would
 * pick, the newest of its first line on the plans; without it (still loading, or llmgw down) no model yet, and the
 * seat is named by its role or first line.
 */
export function presetSeatRows(
  preset: Pick<QuickStart, "seats">,
  models: readonly ModelInfo[] | null,
  leaveOut: readonly number[] = [],
): PresetSeatRow[] {
  const usable = (models ?? []).filter((m) => m.available).map((m) => m.id);
  const { seats } = resolvePreset(preset, usable, leaveOut);
  return preset.seats.map((seat, index) => {
    const placed = seats.find((s) => s.index === index);
    const leftOut = leaveOut.includes(index);
    // A left-out seat still shows the model it would get, so ticking it back holds no surprise.
    const model = leftOut
      ? (presetSeatCandidates(seat, usable)[0] ?? null)
      : (placed?.model ?? null);
    return {
      index,
      name:
        placed?.displayName ??
        seat.name ??
        (model ? prettyModelName(model) : presetSeatLabel(seat)),
      model,
      lines: presetSeatLines(seat),
      source: seatSource(seat),
      settings: presetSeatSettings(seat),
      persona: seat.persona ?? null,
      muted: seat.muted ?? false,
      leftOut,
    };
  });
}

/** The preset's room rules in one line: "Concise answers · web tools: Must search first · Python: On". */
export function presetRoomRules(
  preset: Pick<QuickStart, "answerLength" | "webAccess" | "codeAccess">,
  offered = { web: true, code: true },
): string {
  return [
    `${ANSWER_LENGTH_LABEL[preset.answerLength]} answers`,
    offered.web ? `web tools: ${WEB_ACCESS_LABEL[preset.webAccess]}` : "",
    offered.code ? `Python: ${CODE_ACCESS_LABEL[preset.codeAccess]}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}
