# 0023: Quick starts: ready-made meetings for the common situations

- **Status:** accepted, built 2026-12-17
- **Date:** 2026-12-17

## Context

- **A meeting has many settings now.** Room rules (answer length, web tools, Python), and per seat: one of 17 models
  on the plans, thinking effort (4 levels), answer length, context budget (4 presets), web tools, Python, a persona,
  and muting. Each choice is sound on its own; together they make a new meeting slow to set up.
- **Real meetings show the cost.** The 12 meetings on the cluster (2026-11-03 to 2026-12-06) all used Concise with
  Python on. The recent ones gave every seat Medium effort and, in the longest, Full context: about six choices per
  seat in the Add seat dialog before the first question, for 4 or 5 seats. The same few shapes repeat: a blind round
  then in-turn discussion, a skeptic persona, a muted scribe for the wrap-up.
- **Some lessons only show after a few meetings.** A scribe counted itself as a participant until its persona said
  not to. DeepSeek V4 Pro thought for a minute at Low effort. Cheap models used every web call they had. And a Fable
  5.2 turn uses about 90 times the allowance of a Haiku 5.5 turn (llmgw's list prices).
- **Plans change.** The GPT plan has changed before, and on a smaller plan only some GPT models are offered. A
  ready-made setup that names one model per seat would break then.

## Decision

**Eight quick starts, fixed in code, picked in New meeting. Each one makes its meeting in one step: room rules,
seats, and the steps for running it.** The research and the trial behind them are in
[quick-starts.md](../quick-starts.md).

- **The list** (`packages/shared/src/presets.ts`): Quick take, Big decision, Fact check, Numbers & sizing, Stress test
  a plan, Brainstorm, Document review, Saver. Each has a one-line "when to use it", its pace and allowance in a few
  words, room rules, 3 to 5 seats, and 2 to 5 steps in the UI's own words.
- **A seat names model lines, best first, not model IDs.** A line is one family's tier: Claude Fable, Opus, Sonnet
  or Haiku; GPT Astra, Sol, Terra or Luna; DeepSeek Pro or Flash (`packages/shared/src/model-lines.ts`). When the
  meeting is made, each seat gets the newest version of its first line that llmgw lists as available and
  `/v1/limits` doesn't refuse, then an older version, then the next line. So Claude Fable 5.3 or GPT-6.4 Astra is
  used the day llmgw lists it, with no code change. llmgw gives no release dates, so "newest" is the version in the
  ID; only IDs of the exact shapes count (`claude-opus-5-5`, `gpt-6.3-astra`, `deepseek-v4-pro`), so a dated
  snapshot or a `-preview` is never taken for the newest. The pick happens once, and the chair sees it before
  creating. After that the seat always uses exactly that model, so ADR 0002 still holds: no model is ever swapped
  at call time. A seat with no usable model isn't seated, and an event line says why.
- **New meeting** shows "Start from": Blank (the default, as before) and the eight. Picking one shows its room rules
  and its seats, each with the model it will get and its settings in the seat card's words. A tick box leaves a seat
  out. The title and brief placeholders follow the quick start.
- **The API:** `POST /api/meetings` takes `preset: { id, leaveOut }`. Models are checked before anything is made;
  llmgw down is a 502 and nothing is made. A failure while seating removes the meeting, as a bad brief file already
  does. The meeting stores `preset` (migration 0013), and one event line records it.
- **The empty meeting** shows the quick start's steps until the first question, with event lines below them. The
  general welcome now also stays until the first question, not only until the first seat is added.
- **A trial keeps them honest:** `pnpm --filter @homestorm/api trial:presets` runs each quick start's scenario
  against the real llmgw and mcpgw in a throwaway `homestorm_trial` database. It reports time, length, tool use and
  cost per turn, and checks that each quick start did its job: right sums, sources linked, the planted error found,
  poll answers read, a scribe naming every participant. A fast test fails if a quick start has no scenario.

## Alternatives considered

- **Templates the chair saves from a meeting** ("Save as quick start"). A good next step, but it needs a table and a
  manage screen, and it doesn't help until someone has built a good meeting by hand. The built-in eight carry what the
  real meetings taught; saving your own can follow. *Built 2026-12-18: [ADR 0025](0025-the-chairs-own-quick-starts.md).*
- **One model per seat, no list.** Rejected: a plan change would leave quick starts that can't be made.
- **Fixed model IDs, best first.** The first version did this. Rejected on review: each new version (Fable 5.3,
  GPT-6.4) would need a code change and a deploy before any quick start used it, and a retired ID would quietly drop
  to the next one on the list.
- **Newest by llmgw's `created` date.** It is 0 for every model, so the version in the ID is the only signal.
- **Falling back to another model when a call fails.** Rejected by ADR 0002: the model is chosen once, in the open.
- **A "lighter" switch on any quick start instead of Saver.** Simpler to show as its own quick start; a switch can
  come later if Saver isn't enough.
- **Choosing the quick start from the question with a model call.** Adds a call and a guess before the meeting
  starts. Picking from eight named cards is quick enough.
- **Quick starts in the database, edited in the app.** homestorm has no admin role (ADR 0022), and the code is where
  the intro and floor notes already live (ADR 0013).

## Consequences

- **A new meeting is one dialog** for the common cases; every setting can still be changed afterwards, as before.
- **New versions arrive untested.** A quick start uses a new version the day llmgw lists it, before the trial has
  seen it. The trial is how to check: run it when llmgw adds a version or a plan changes, then tune `presets.ts`.
  A new tier name (a line that doesn't exist yet) still needs a code change, which is right: where a new tier fits
  is a judgment.
- **The lines encode a judgment** (Fable over Opus for a big decision, and so on). The trial's numbers and the
  rationale in quick-starts.md are the record of why.
