# 0025: The chair's own quick starts, saved from a meeting

- **Status:** accepted, built 2026-12-18
- **Date:** 2026-12-18
- **Builds on:** [0023](0023-quick-starts.md), which left "Save as quick start" for later

## Context

- **The eight built-in quick starts are general.** Once the chair has tuned a meeting (roles, efforts, a muted judge),
  that setup lived only in that meeting, and the next one started from scratch.

## Decision

**"Save setup" in the meeting's header saves its setup as a quick start, under a name. New meeting lists it under
"Yours", above the built-in ones.**

- **What's saved:** the room rules, and each seat's model, name, role, thinking effort, own settings, mute and order.
  Not the brief, the messages, or removed seats: they belong to the meeting.
- **Models, as the chair meant them.** A seat on the newest version of its line (ADR 0023) follows the line, so a
  saved Opus 5.5 seat becomes Opus 5.6 once llmgw lists it. A seat on an older version, or on a model with no line (a
  preview), was chosen on purpose: it stays on exactly that model, and isn't seated if it's gone from the plans. The
  save dialog and New meeting say which is which. Gemini's lines were added for this: Carbon, Neon, Hydrogen, Flash
  and Flash Lite.
- **Names.** A seat named after its model is saved without a name, so it takes the new model's. A name the chair gave
  stays.
- **Changing one** is saving over it: the same name (ignoring case) replaces it, and the dialog says so first. A
  meeting made from one offers its name. A built-in's name is refused.
- **One list per person,** as with meetings (ADR 0022). When someone loses access to homestorm, theirs go with their
  meetings.
- **Storage:** `quick_starts` (migration 0015), the seats as one JSON value since they're only read and replaced whole.
  `meetings.preset` holds its ID.
- **The API:** `GET /api/quick-starts`, `POST /api/meetings/:id/quick-start` `{ name, when?, replace? }`,
  `DELETE /api/quick-starts/:id`. `POST /api/meetings` takes its ID as `preset.id`. The API reads the setup from the
  meeting itself, so what's saved is what's there. Making the meeting is the same code as for the built-in ones.

## Alternatives considered

- **An editor for quick starts.** A meeting already is one, with every setting in place.
- **Always the exact models.** Simpler, but a saved setup would fall behind with every release, which ADR 0023 was
  changed to avoid.
- **Always the newest.** Would quietly swap a model the chair picked because it's older.
- **Saving the brief too.** It's usually about one question, and may be private to it.
- **Sharing with the family.** Nobody has asked; it would need a choice of who sees what.

## Consequences

- **A saved one has no steps:** its empty meeting shows the general welcome, and the chair's note in New meeting.
- **It's a copy.** Changing the meeting later doesn't change it, and deleting it leaves the meetings made from it.
