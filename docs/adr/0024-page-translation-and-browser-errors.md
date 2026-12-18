# 0024: Page translation can't take the page down, and the browser reports what broke

- **Status:** accepted, built 2026-12-17
- **Date:** 2026-12-17

## Context

- **The page died during rounds on the cluster.** "Application error: a client-side exception has occurred", three
  times in one meeting on 2026-12-17, each a few seconds into a seat's turn. The API's log had nothing: every turn
  finished, no 4xx or 5xx.
- **The cause was Chrome's Translate.** A HAR of the third crash shows `translate-pa.googleapis.com/v1/translateHtml`
  calls at 03:24:44, while the last seat was answering, and the page's 30-second refresh stopping right after.
  Translate swaps each text node it translates for `<font><font>…</font></font>`. React still holds the original
  nodes, so its next `insertBefore` or `removeChild` beside one throws `NotFoundError`, and with no error boundary the
  whole page fails. A local replay of the round with a script doing what Translate does reproduced it on the first
  send: the Send button's icon swap beside the translated word "Send". Without the script, the same replay never
  crashed.
- **Any part of the page that changes can hit it,** not only streaming answers: buttons, status words, the message
  box's hint, the seat cards.
- **The error only ever exists in the browser.** Next.js's error page says to look at the console, which is gone once
  the page is reloaded, so finding this took a replay and a HAR.

## Decision

- **A guard on `Node.prototype`** (`apps/web/src/lib/dom-guard.ts`), installed when the root layout loads, before
  React changes anything. `removeChild` of a node that isn't a child is skipped; `insertBefore` a node that isn't a
  child appends instead. Either way the page carries on, and the browser reports it once (below). Nothing changes
  when nodes are where React left them.
- **Live parts are kept out of translation** with `translate="no"` and `class="notranslate"`, which Translate
  respects: a seat's answer and tool lines while it is queued or streaming, the status words ("Thinking…",
  "Answering…", "Next"), and the message box's hint while a round runs. A moved text node can show stale words even
  with the guard, so these stay exact. When an answer finishes its block is drawn anew (a new `key`), so Translate
  sees new text and translates it then. "Send" sits in its own element, so the icon swap beside it never touches a
  word.
- **An error screen** instead of Next.js's bare one: `app/(app)/error.tsx` keeps the meetings list and shows the
  error, Try again and Reload; `app/global-error.tsx` is the last resort. When the browser is translating, it says
  that translation can break a page that changes while you read it.
- **The browser reports what broke:** `POST /api/client-errors` (behind the portal check) takes `{ kind, message,
  stack?, digest?, url, translated }` and writes one `client.error` line to the API's log. `kind` is `render` (the
  error screen showed) or `dom_guard` (the guard caught one). Never page content; the path without the query; 20 a
  minute per person, then 429. The browser sends each kind and message once per page load, at most ten.

## Alternatives considered

- **Tell people not to translate.** It's how they read the answers; the app should survive it.
- **Only `translate="no"`, no guard.** Covers the parts we know change, but anything else that changes beside a
  translated word still takes the page down (the Send button did).
- **`translate="no"` on the whole app.** Stops the crash and stops the translation the chair wanted.
- **Translate answers in homestorm** (a seat answering in the chair's language, or a translate button). Worth
  considering on its own; it doesn't make the page safe from the browser's Translate or from extensions that rewrite
  pages the same way.
- **An error-reporting service.** One log line in the API is enough for a home app, and keeps reports in the house.

## Consequences

- **Translating while seats answer works:** the streaming answer stays in its own language until it finishes, then
  translates.
- **A moved node can leave stale words** where the guard skipped an update outside the live parts. A reload fixes it;
  `dom_guard` lines in the log say when and where it happened.
- **Patching `Node.prototype` is global.** It only changes what happens in a case that would otherwise throw, and the
  unit tests check that nothing changes when nodes are where React left them.
- **Every page break now leaves a line:** `kubectl logs deploy/homestorm-api | grep client.error`.
