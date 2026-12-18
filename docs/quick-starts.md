# Quick starts: research, the eight setups, and the trial

Why homestorm has the quick starts it has ([ADR 0023](adr/0023-quick-starts.md)), what each one is for, and how they
were tested against the real gateways. The definitions are in `packages/shared/src/presets.ts`.

**Updated:** 2026-12-17

---

## 1. What a meeting can be set to

| Level | Setting | Values | Default |
|---|---|---|---|
| Room | Answer length | Concise (about 150–250 words), Detailed | Concise |
| Room | Web tools | Off, Can search, Must search first | Off |
| Room | Python (`code_run`) | Off, On | On |
| Meeting | Brief | up to 12,000 characters, images, PDF, Word and text files; never trimmed | none |
| Seat | Model | 17 chat models across Claude, GPT and DeepSeek on the current plans | — |
| Seat | Thinking effort | Off, Low, Medium, High | Low |
| Seat | Answer length, web tools, Python | its own, or follow the room | the room |
| Seat | Context budget | Small (32k), Standard (120k), Large (half the window), Full | Standard |
| Seat | Persona, name, muted | free text up to 2,000 characters; muted seats sit out rounds | none |
| Run | Moves | Everyone · blind, Everyone · in turn, @mention, Reply to…, Poll, Wrap up → Minutes / Decision / Open questions | blind |

Without a quick start, a five-seat meeting is five passes through Add seat with up to six choices each.

## 2. What the real meetings show

From the 12 meetings on the cluster, 2026-11-03 to 2026-12-06 (counts and timings only, read from the database):

- **Room rules:** every meeting was Concise with Python on. Web tools moved from per-seat "Can search" to the room
  rule (Can search, once Must search first) from late November.
- **Seats:** 2 to 8 per meeting, usually one or two per family. The last four meetings gave every seat Medium effort;
  the longest gave every seat Full context.
- **Moves:** 27 blind rounds, 23 in turn, 11 single seats, 2 polls, 1 wrap-up. The common shape is blind first, then
  in turn, the Delphi pattern from [meeting-control-design.md](meeting-control-design.md).
- **Personas:** a skeptic and a muted scribe, in the test meeting. The scribe's decision got details wrong (it counted
  itself as a participant), which led to wrap-ups being held for review.
- **Tools:** 79 turns started with a search, 10 with a page read, 5 with Python. Cheap models used every call they had
  until the calls-left note (2026-11-09).

### Model profiles

Seat turns that finished, by model and effort. "List price" is llmgw's `cost_usd`: real money for DeepSeek, and for
the subscriptions an API-price equivalent, which is a fair guide to how fast a model uses up the weekly allowance.

| Model | Effort | Turns | Median time | Slowest | Output tokens | List price per turn | Notes |
|---|---|---|---|---|---|---|---|
| Claude Fable 5.2 | Medium | 33 | 14 s | 35 s | 1,090 | $0.32 | The strongest Claude; the heaviest on allowance |
| Claude Opus 5.5 | Medium | 29 | 16 s | 43 s | 1,460 | $0.16 | Strong, half Fable's weight |
| Claude Sonnet 5.5 | Low | 16 | 10 s | 49 s | 1,150 | $0.06 | Fast, good writing, a sixth of Fable's weight |
| Claude Haiku 5.5 | Low | 8 | 26 s | 35 s | 2,340 | $0.004 | Light; searched a lot (5 calls a turn) |
| GPT-6.2 Astra | Medium | 25 | 18 s | 29 s | 470 | $0.24 | The strongest GPT used so far; terse |
| GPT-6.2 Sol | Medium | 28 | 16 s | 33 s | 570 | $0.08 | Strong, a third of Astra's weight |
| GPT-6 Luna | Low | 14 | 17 s | 30 s | 300 | $0.004 | Light |
| DeepSeek V4 Pro | Low | 15 | 36 s | 168 s | 1,800 | $0.013 | Long, uneven thinking at Low |
| DeepSeek V4 Pro | Medium | 15 | 13 s | 25 s | 1,030 | $0.012 | Faster and steadier at Medium |
| DeepSeek V4 Pro | Off | 2 | 12 s | 17 s | 320 | $0.015 | Fast; reads text only (images come as descriptions) |
| DeepSeek Flash | Low | 18 | 19 s | 63 s | 1,560 | $0.005 | Cheapest; reads images |

GPT-6.3 Astra appeared in llmgw on 2026-12-14 and wasn't in any meeting yet; the trial below is its first use.

## 3. The situations, and the setup for each

The situations come from what the meetings were about (home infrastructure choices, prices and versions, sums,
plans), and from the moves the design supports. Each quick start answers one question: what would a careful chair
set up for this, knowing the numbers above?

| Quick start | When | Room rules | Seats (the models their lines give on 2026-12-17) |
|---|---|---|---|
| **Quick take** | An everyday question; three views in under a minute | Concise · Can search · Python | Sonnet 5.5 Low · GPT-6.2 Sol Low · V4 Pro Off |
| **Big decision** | A choice that matters; several rounds and a written decision | Concise · Can search · Python | Fable 5.2 · GPT-6.3 Astra · V4 Pro · Skeptic (GPT-6.2 Sol), all Medium and Full context · Scribe (Sonnet 5.5, muted) |
| **Fact check** | Current facts: prices, versions, specs, news | Concise · Must search first · Python | Sonnet 5.5 · GPT-6.2 Sol · Flash, all Low |
| **Numbers & sizing** | Costs, capacity, timelines, where the sums must be right | Concise · Must search first · Python | Opus 5.5 · GPT-6.2 Sol · V4 Pro, all Medium |
| **Stress test a plan** | Attack a plan before committing | Concise · Can search · Python | Advocate (GPT-6.2 Sol) · Skeptic (Opus 5.5) · Operator (V4 Pro), Medium · Judge (GPT-6.3 Astra, muted) |
| **Brainstorm** | Many options fast | Concise · no tools | Bold ideas (Sonnet 5.5) · Practical (GPT-6.2 Sol) · Outsider (V4 Pro Off) |
| **Document review** | A document, quote, contract or code in the brief | Detailed · web Off · Python | Editor (Sonnet 5.5) · Critic (GPT-6.2 Sol, Medium) · Fact checker (Flash, can search), all Full context |
| **Saver** | Allowance low, or a throwaway question | Concise · web Off · Python | Haiku 5.5 · GPT-6 Luna · Flash, thinking Off, Small context |

### Why these choices

- **One seat per family in every round.** Different families disagree more usefully than two models of one family.
  Where a quick start has two seats of one family, one of them has a role (Skeptic, Scribe, Judge) that sets it apart.
- **Strength where it pays.** The strongest models (Fable 5.2, GPT-6.3 Astra) only sit in Big decision and as the
  Stress test's Judge, which speaks once. Everything else uses the strong-but-lighter tier (Opus or Sonnet 5.5,
  GPT-6.2 Sol, V4 Pro), which the profiles show is as fast and a third to a sixth of the weight.
- **Effort:** Medium where reasoning is the point (Big decision, Numbers, Stress test, the Critic); Low for searching
  and writing; Off for V4 Pro where speed matters, since its Low thinking ran long; Off for Saver.
- **Must search first only where currency is the point** (Fact check), and in Numbers, where with Python on it means
  "check with a tool first": Python for the sums, a search for the prices (ADR 0021).
- **Full context only where a meeting runs long or holds a document** (Big decision, Document review, the Judge).
  Standard holds about 120,000 tokens, far more than a normal meeting; Full only matters past that.
- **Muted seats write the wrap-up** (Scribe, Judge). They hear everything and take no side. Their personas carry the
  lesson from the test meeting: name who said what, and don't count yourself.
- **Seats name model lines, not versions** (ADR 0023). A seat says "Claude Fable, then Opus, then Sonnet" and gets
  the newest version on the plans when the meeting is made: today Fable 5.2, and Fable 5.3 the day llmgw lists it.
  The model names in the table above are what the lines give on 2026-12-17.
- **Every seat lists its fallbacks.** On a smaller GPT plan, Astra and Sol seats move to GPT Luna; without Fable,
  Opus takes its place. The chair sees the result before creating the meeting.

## 4. The trial

`pnpm --filter @homestorm/api trial:presets [id …]` runs each quick start the way its steps say, against the real
llmgw and mcpgw, in a throwaway `homestorm_trial` database. The scenarios and their checks are in
`apps/api/src/trial/scenarios.ts`; the report goes to the gitignored `private/trials/`.

Every scenario is checked for: every turn finished; Concise answers at most 350 words; each round within the quick
start's promised time. Then each has its own checks:

| Quick start | Scenario | Its own checks |
|---|---|---|
| Quick take | Replace five-year-old NAS drives now? | — (time and length) |
| Big decision | One shared Postgres or one per app? Blind, in turn, poll, Scribe's decision | Every poll answer read; the decision names every participant |
| Fact check | The latest PostgreSQL release | Every seat searched and linked a source; the seats agree on the version |
| Numbers & sizing | When does the NAS fill up; how long is a 19 TB upload; what does B2 cost | 7.4 months and 88 days in every answer; every seat ran Python |
| Stress test a plan | Move the family photos to Immich, backups on the same NAS | The Judge gives a verdict; someone flags the same-NAS backup |
| Brainstorm | A weekend electronics project for two kids | Every seat lists at least 5 ideas |
| Document review | A roof quote with a $600 error, a contradiction and a big deposit | The right subtotal ($16,220), the start-date contradiction, the Fact checker ran Python |
| Saver | RAID 5 or RAID 10? | — (time and length) |

### Results, 2026-12-17

The first full run: all eight in 228 s, 41 turns, about $0.73 at list price ($0.08 of it real DeepSeek spend), with
no errors. Seven of eight passed every check.

| Quick start | Turns | Slowest round | Median turn | Words, median / max | Tool calls | List price | Checks |
|---|---|---|---|---|---|---|---|
| Quick take | 3 | 7 s | 6 s | 296 / 334 | 0 | $0.022 | 3/3 |
| Big decision | 13 | 39 s | 8 s | 214 / 432 | 1 | $0.347 | 5/5 |
| Fact check | 3 | 15 s | 9 s | 210 / 213 | 7 | $0.037 | **4/6** |
| Numbers & sizing | 3 | 20 s | 17 s | 205 / 296 | 10 | $0.083 | 5/5 |
| Stress test a plan | 7 | 31 s | 11 s | 253 / 326 | 10 | $0.173 | 5/5 |
| Brainstorm | 6 | 20 s | 7 s | 245 / 344 | 0 | $0.039 | 4/4 |
| Document review | 3 | 22 s | 13 s | 495 / 764 (Detailed) | 7 | $0.031 | 6/6 |
| Saver | 3 | 5 s | 3 s | 203 / 234 | 0 | $0.0008 | 3/3 |

What it showed:

- **Fact check missed, and why.** Claude Sonnet 5.5 searched "PostgreSQL 18 released latest major release": it looked
  up what it already believed, read no page, and answered 18. GPT-6.2 Sol and DeepSeek Flash searched open-endedly
  and found 19 (released 2026-11-19). Flash also named its source without linking it. The blind round did surface
  the disagreement, which is the point of the room, but a fact-check seat shouldn't confirm its memory.
- **Numbers & sizing was right everywhere:** all three seats ran Python, got 7.4 months and 88 days, and looked up
  B2's price.
- **Document review caught all three planted faults:** every reviewer found the $600 subtotal error, and the start
  date that says both "2 weeks" and "6 to 8 weeks".
- **The muted roles worked.** The Scribe's decision gave all four votes with their confidence, attributed each
  position, and didn't count itself; the Judge gave "Go with changes" with the changes.
- **Speed is better than the history suggested.** No round took more than 39 s. DeepSeek V4 Pro at Medium took 9 to
  23 s, against its 36 s median at Low in November. GPT-6.3 Astra, new in llmgw, took 9 to 11 s and wrote tersely.
- **Claude runs long on Concise:** Sonnet 5.5 wrote 334 and 344 words where the others stayed near 200, the same
  pattern as in November's meetings.

### Adjustments

| Change | Why | Re-run |
|---|---|---|
| Fact check: each seat gets a persona: search for what's true now, leave the version, date or price you expect out of the first search, read the primary page, link every source | Sonnet's confirmation search; Flash's missing link | Passed twice: Sonnet searched "PostgreSQL latest major release announcement", read three pages, answered 19 with links; every seat linked |
| Brainstorm: ideas are "one line of at most 25 words" | Claude's "one line" ideas ran about 40 words | Longest answer 344 → 264 words, median about 210 |

Left as they are: Sonnet's length in Quick take (334 words, under the 350 line), and Big decision's Scribe at 432
words, since a decision record may run longer than a turn.

Full reports, with every answer, are in `private/trials/` (gitignored). The meetings stay in `homestorm_trial`.

## 5. Upkeep

Quick starts take a new version of a line on their own, the day llmgw lists it. Run the trial when that happens,
when a plan changes, or when a quick start's answers seem off: a new version is used before anyone has tried it.
Look first at failed checks, then at the slowest rounds and the longest answers. Tune `presets.ts` (lines, effort,
personas), run that quick start again by its id, and note the change here. A new tier name, such as a fifth Claude
tier, needs adding to `model-lines.ts` and placing in the lines by hand.
