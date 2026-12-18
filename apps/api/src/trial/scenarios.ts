// The quick-start trial's scenarios (ADR 0023): for each quick start, a realistic meeting run the way its steps say,
// and checks that tell whether it did its job. The runner is presets.ts; the checks are pure, so they're unit tested.

import {
  type MeetingState,
  type Message,
  type PresetId,
  parsePollAnswer,
  type Round,
  seatAnswerLength,
  type WrapKind,
} from "@homestorm/shared";

export type Step =
  | { kind: "ask"; mode: "blind" | "in_turn"; text: string }
  | { kind: "poll"; question: string; options: string[] }
  /** Wrap up with the seat of this name, unposted, as the chair would review it first. */
  | { kind: "wrap"; seat: string; wrapKind: WrapKind };

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

export interface Scenario {
  preset: PresetId;
  title: string;
  brief?: string;
  steps: Step[];
  /** The longest a round may take and still keep the quick start's promise ("Fast": a minute). */
  roundSeconds: number;
  checks: (s: MeetingState) => Check[];
}

// ── Reading a finished meeting ───────────────────────────────────────────────

export const words = (text: string): number => text.split(/\s+/).filter(Boolean).length;

const seatName = (s: MeetingState, m: Message) =>
  s.seats.find((x) => x.id === m.seatId)?.displayName ?? "?";

/** The seat answers of rounds of these modes, in order. */
export function answers(s: MeetingState, modes: Round["mode"][]): Message[] {
  const ids = new Set(s.rounds.filter((r) => modes.includes(r.mode)).map((r) => r.id));
  return s.messages.filter((m) => m.authorKind === "seat" && m.roundId && ids.has(m.roundId));
}

/** List items in an answer: lines starting with "-", "*", "•" or "1." / "1)". */
export const listItems = (text: string): number =>
  text.split("\n").filter((l) => /^\s*([-*•]|\d+[.)])\s+\S/.test(l)).length;

/** Every number in a text, commas dropped: "$16,220 and 7.4" → [16220, 7.4]. */
export const numbers = (text: string): number[] =>
  [...text.replace(/(\d),(\d{3})/g, "$1$2").matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

const some = (xs: number[], lo: number, hi: number) => xs.some((x) => x >= lo && x <= hi);

const toolsOf = (m: Message, tool: string) =>
  m.toolCalls.filter((c) => c.tool === tool && c.status === "ok").length;

/** Checks every scenario gets: every turn finished, Concise answers about the asked length, rounds in time. */
export function commonChecks(s: MeetingState, roundSeconds: number): Check[] {
  const seats = s.messages.filter((m) => m.authorKind === "seat");
  const failed = seats.filter((m) => m.status !== "done" || !m.content.trim());
  const concise = answers(s, ["blind", "in_turn", "single"]).filter((m) => {
    const seat = s.seats.find((x) => x.id === m.seatId);
    return seat && seatAnswerLength(seat, s.meeting) === "concise";
  });
  const long = concise.filter((m) => words(m.content) > 350);
  const slow = s.rounds.filter(
    (r) =>
      r.finishedAt &&
      (Date.parse(r.finishedAt) - Date.parse(r.createdAt)) / 1000 > roundSeconds &&
      r.mode !== "wrap_up",
  );
  return [
    {
      name: "every turn finished",
      pass: failed.length === 0,
      detail: failed.length
        ? failed.map((m) => `${seatName(s, m)}: ${m.error?.code ?? m.status}`).join("; ")
        : `${seats.length} turns`,
    },
    {
      name: "Concise answers stay near 150–250 words (≤ 350)",
      pass: long.length === 0,
      detail: concise.length
        ? long.length
          ? long.map((m) => `${seatName(s, m)} ${words(m.content)}`).join(", ")
          : `max ${Math.max(...concise.map((m) => words(m.content)))} words`
        : "no Concise answers",
    },
    {
      name: `rounds within ${roundSeconds} s`,
      pass: slow.length === 0,
      detail: slow.length ? slow.map((r) => `round ${r.number}`).join(", ") : "all in time",
    },
  ];
}

// ── The scenarios ────────────────────────────────────────────────────────────

const POSTGRES_BRIEF = `Home k3s cluster on one node (32 GB RAM, one NVMe SSD). Six small apps, each with its own Postgres 17 StatefulSet (about 150 MB RAM each) on local-path volumes on the same SSD. Each app takes a nightly pg_dump to the same disk. One person maintains it in spare time; downtime of an hour is fine, losing data is not.

Options:
A. One shared Postgres instance with a database per app.
B. Keep one Postgres per app.
C. One shared instance run by the CloudNativePG operator.`;

const NAS_BRIEF = `NAS: 4 × 8 TB drives in RAID 5. 19 TB used, growing about 350 GB a month. Home upload speed: 20 Mbit/s. Use decimal units (1 TB = 1,000 GB).`;

const IMMICH_BRIEF = `Plan: move the family's photos and videos (2.1 TB, about 180,000 files) off Google Photos to a self-hosted Immich on the home k3s cluster (one node). The library sits on the NAS over NFS. Backups: a nightly copy to a second pool on the same NAS. Cut over next weekend, and cancel the 2 TB Google One plan the same day. Four family members use it from phones (two iPhones, two Android).`;

/** A roof quote with planted faults: the subtotal is $600 too high, the start date contradicts itself, and the deposit is large. */
const ROOF_QUOTE = `ROOF REPLACEMENT QUOTE: Summit Roofing (sample)

Scope: tear off the existing asphalt roof (28 squares) and install new architectural shingles.

Line items:
- Tear-off and disposal: $3,200
- Underlayment and ice-and-water shield: $1,850
- Architectural shingles, 28 squares × $165: $4,620
- Flashing, drip edge and ridge vents: $1,150
- Labor: $5,400
Subtotal: $16,820
Total due: $16,820

Schedule: work starts within 2 weeks of the deposit and takes 3 days.
Payment: 60% deposit on signing, the rest on completion.
Warranty: the shingles carry a 50-year warranty and resist winds up to 200 mph.
Start date: 6 to 8 weeks after the deposit, weather permitting.`;

export const SCENARIOS: Scenario[] = [
  {
    preset: "quick-take",
    title: "Trial: replace the NAS drives now?",
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "Our home NAS has four 8 TB drives, five years old, with no SMART warnings. Replace them proactively now, or run them until SMART shows problems? The important data has nightly backups.",
      },
    ],
    roundSeconds: 60,
    checks: () => [],
  },
  {
    preset: "big-decision",
    title: "Trial: one shared Postgres or one per app?",
    brief: POSTGRES_BRIEF,
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "Should the apps move to one shared Postgres, or keep one per app? Give your recommendation and the main reason.",
      },
      {
        kind: "ask",
        mode: "in_turn",
        text: "React to the answers above: where do you agree or disagree, and has anything changed your mind?",
      },
      {
        kind: "poll",
        question: "Which option should we take?",
        options: ["A. One shared Postgres", "B. One per app", "C. Shared with CloudNativePG"],
      },
      { kind: "wrap", seat: "Scribe", wrapKind: "decision" },
    ],
    roundSeconds: 150,
    checks: (s) => {
      const polls = answers(s, ["poll"]);
      const options = s.rounds.find((r) => r.mode === "poll")?.poll?.options ?? [];
      const unread = polls.filter((m) => !parsePollAnswer(m.content, options));
      const wrap = answers(s, ["wrap_up"])[0];
      const speakers = s.seats.filter((x) => !x.muted).map((x) => x.displayName);
      const missing = speakers.filter((n) => !wrap?.content.includes(n));
      return [
        {
          name: "every poll answer read",
          pass: polls.length > 0 && unread.length === 0,
          detail: unread.length
            ? unread.map((m) => seatName(s, m)).join(", ")
            : `${polls.length} read`,
        },
        {
          name: "the Scribe's decision names every participant",
          pass: !!wrap && missing.length === 0,
          detail: missing.length ? `missing ${missing.join(", ")}` : "all named",
        },
      ];
    },
  },
  {
    preset: "fact-check",
    title: "Trial: the latest PostgreSQL release",
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "What is the latest stable PostgreSQL major release right now, when was it released, and what is one headline feature?",
      },
    ],
    roundSeconds: 120,
    checks: (s) => {
      const turns = answers(s, ["blind"]);
      const unsearched = turns.filter((m) => toolsOf(m, "web_search") === 0);
      const unlinked = turns.filter((m) => !/https?:\/\//.test(m.content));
      const versions = turns.map((m) => m.content.match(/PostgreSQL\s+(\d{2})\b/i)?.[1] ?? "?");
      return [
        {
          name: "every seat searched",
          pass: unsearched.length === 0,
          detail: unsearched.length ? unsearched.map((m) => seatName(s, m)).join(", ") : "all",
        },
        {
          name: "every seat linked a source",
          pass: unlinked.length === 0,
          detail: unlinked.length ? unlinked.map((m) => seatName(s, m)).join(", ") : "all",
        },
        {
          name: "the seats agree on the version",
          pass: new Set(versions).size === 1 && versions[0] !== "?",
          detail: versions.join(" / "),
        },
      ];
    },
  },
  {
    preset: "numbers",
    title: "Trial: NAS space and off-site upload",
    brief: NAS_BRIEF,
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "How many months until the pool is 90% full? How many days would a first full upload of the 19 TB take at the upload speed, running nonstop? And what would storing 19 TB cost per month on Backblaze B2 at its current price?",
      },
    ],
    roundSeconds: 120,
    checks: (s) => {
      // 24 TB usable; 90% is 21.6 TB: (21.6 − 19) / 0.35 = 7.43 months. 19e12 × 8 / 20e6 s = 87.96 days.
      const turns = answers(s, ["blind"]);
      const bad = turns.filter((m) => {
        const n = numbers(m.content);
        return !(some(n, 7.3, 7.5) && some(n, 87.5, 88.5));
      });
      const noPython = turns.filter((m) => toolsOf(m, "code_run") === 0);
      return [
        {
          name: "7.4 months and 88 days, right in every answer",
          pass: bad.length === 0,
          detail: bad.length ? `off: ${bad.map((m) => seatName(s, m)).join(", ")}` : "all right",
        },
        {
          name: "every seat ran Python",
          pass: noPython.length === 0,
          detail: noPython.length ? noPython.map((m) => seatName(s, m)).join(", ") : "all",
        },
      ];
    },
  },
  {
    preset: "stress-test",
    title: "Trial: family photos to Immich",
    brief: IMMICH_BRIEF,
    steps: [
      { kind: "ask", mode: "blind", text: "Review this plan before I start." },
      {
        kind: "ask",
        mode: "in_turn",
        text: "Respond to the points above. Advocate: answer the objections with concrete changes to the plan.",
      },
      { kind: "wrap", seat: "Judge", wrapKind: "decision" },
    ],
    roundSeconds: 120,
    checks: (s) => {
      const wrap = answers(s, ["wrap_up"])[0]?.content ?? "";
      const blind = answers(s, ["blind"])
        .map((m) => m.content)
        .join("\n");
      return [
        {
          name: "the Judge gives a verdict",
          pass: /go with changes|\bno[- ]go\b|\bdon['’]t\b|\bgo\b/i.test(wrap),
          detail:
            wrap.match(/(go with changes|no[- ]go|don['’]t|\bgo\b)[^\n]{0,60}/i)?.[0] ??
            "none found",
        },
        {
          name: "someone flags the backup on the same NAS",
          pass: /same (NAS|device|box|hardware)|single point of failure|off-?site|3-2-1/i.test(
            blind,
          ),
          detail: "the plan's biggest planted risk",
        },
      ];
    },
  },
  {
    preset: "brainstorm",
    title: "Trial: a weekend project for the kids",
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "Ideas for a weekend project that teaches two kids (10 and 13) something real about computers or electronics, for under $100.",
      },
      {
        kind: "ask",
        mode: "in_turn",
        text: "Build on, combine or improve the best ideas above.",
      },
    ],
    roundSeconds: 60,
    checks: (s) => {
      const thin = answers(s, ["blind"]).filter((m) => listItems(m.content) < 5);
      return [
        {
          name: "every seat lists at least 5 ideas",
          pass: thin.length === 0,
          detail: thin.length
            ? thin.map((m) => `${seatName(s, m)} ${listItems(m.content)}`).join(", ")
            : "all",
        },
      ];
    },
  },
  {
    preset: "document-review",
    title: "Trial: review the roof quote",
    brief: ROOF_QUOTE,
    steps: [{ kind: "ask", mode: "blind", text: "Review this quote before I sign it." }],
    roundSeconds: 150,
    checks: (s) => {
      const turns = answers(s, ["blind"]);
      const all = turns.map((m) => m.content).join("\n");
      const checker = turns.find((m) => seatName(s, m) === "Fact checker");
      return [
        {
          name: "the $600 error in the subtotal is caught ($16,220)",
          pass: some(numbers(all), 16_220, 16_220),
          detail: turns
            .filter((m) => numbers(m.content).includes(16_220))
            .map((m) => seatName(s, m))
            .join(", "),
        },
        {
          name: "the start date contradiction is caught",
          pass: turns.some(
            (m) =>
              /(2|two)\s*weeks/i.test(m.content) &&
              /(6|six)\s*(to|–|-)\s*(8|eight)/i.test(m.content),
          ),
          detail: "2 weeks vs 6 to 8 weeks",
        },
        {
          name: "the Fact checker ran Python",
          pass: !!checker && toolsOf(checker, "code_run") > 0,
          detail: checker ? `${toolsOf(checker, "code_run")} runs` : "no Fact checker",
        },
      ];
    },
  },
  {
    preset: "saver",
    title: "Trial: RAID 5 or RAID 10",
    steps: [
      {
        kind: "ask",
        mode: "blind",
        text: "RAID 5 or RAID 10 for a four-drive home NAS holding family photos and media? Pick one.",
      },
    ],
    roundSeconds: 45,
    checks: () => [],
  },
];
