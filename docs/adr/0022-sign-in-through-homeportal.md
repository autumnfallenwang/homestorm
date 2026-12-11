# 0022: Sign in through homeportal; each person sees only their own meetings

- **Status:** accepted, built 2026-12-11
- **Date:** 2026-12-11
- **Replaces:** [0011](0011-one-admin-login.md), and the Profile half of [0018](0018-settings-profile-and-appearance.md)

## Context

- **homeportal now signs people in for every home app.** A person signs in once there, and an app asks the portal
  whether that person may use it (`@homeportal/client`). homenews moved first; homestorm is second in the portal's
  order.
- **homestorm had one login.** Better Auth, one admin created at first-run setup, sign-up closed after that. Meetings
  have no owner: whoever is signed in sees and controls all of them. That was fine for one person.
- **With the portal, others can be given access.** A homestorm meeting is like a chat history: people put their own
  questions, files and drafts in it, and can stop or delete a running round. Sharing one list would let anyone read and
  control everyone else's meetings.

## Decision

- **Sign-in is homeportal's.** `portalAuth({ app: "homestorm" })` guards every `/api/*` route, the live stream
  included; `/health` stays open. The portal's cookie, set for `.arch.internal`, reaches homestorm's API host. A
  refusal is the portal's: 401 `signed_out` (the web goes to the portal's sign-in and comes back), 403 `no_access`
  (a "No access" screen), 503 `portal_unavailable` (the page waits and asks again).
- **No roles.** homestorm access is on or off in the portal. There is no admin in homestorm: a portal admin decides who
  has access, and has no more rights inside homestorm than anyone else.
- **Each person sees only their own meetings.** `meetings.owner_id` is the portal person who made it. The list shows
  only yours, and every route under `/api/meetings/:id` answers 404 for anyone else's meeting, the same as for one that
  doesn't exist. Nobody can see another person's meetings, a portal admin included. No sharing for now.
- **Meetings go when their owner's access does.** Once an hour the API asks the portal (with homestorm's app secret)
  who has access. An owner who isn't listed is marked missing; after 7 days missing, their meetings are deleted the way
  the Delete button does it. Getting access back within the 7 days clears the mark. A paused person is still listed,
  so pausing keeps their meetings. When the portal can't be asked, nothing changes. Without the secret the sweep is
  off and nothing is ever deleted.
- **Spending stays shared.** Every meeting uses the same llmgw allowance and balance, whoever runs it.
- **The old login goes:** Better Auth and its four tables, first-run setup, the sign-in page (an old link goes to the
  home page), `PATCH /api/me`, the reset-password script, the sign-in rate limit, `BETTER_AUTH_SECRET` and
  `COOKIE_DOMAIN`.
- **Settings → Profile only shows the account** (name and email from the portal) with a link to change them, or the
  password, in the portal. Sign out is in the portal too. Appearance stays as it was.
- **Moving the existing meetings:** they had no owner, so `owner_id` started out nullable. A one-off script
  (`src/scripts/claim-meetings.ts`, removed after use) gave them all to the one person who had used homestorm; a second
  migration then made `owner_id` required and dropped the Better Auth tables.

## Alternatives considered

- **Keep one shared list, as homenews does.** Rejected: homenews shares articles everyone reads; homestorm meetings are
  personal, and anyone could stop or delete another person's running round.
- **Let a portal admin see everyone's meetings.** Rejected: the portal decides who may use an app, not what's inside it.
  Kids get privacy, and an admin view can still be added later if it's wanted.
- **Delete at once when access goes.** Rejected: a slip in Admin would lose someone's meetings with no way back. The 7
  days cost one small table.
- **Delete when a person is deleted from the portal.** The portal has no "delete person", only pause and access, and
  pausing is meant to be temporary.
- **A foreign key from `owner_id` to a people table.** There is no people table any more: people live in the portal.

## Consequences

- Local development needs the portal running (its `deploy/compose.yaml`), with homestorm registered at
  `http://localhost:3000` and access given. See the README.
- The owner sweep needs `HOMEPORTAL_APP_SECRET` in `homestorm-secrets`. If the portal's secret for homestorm is made
  anew, this one must be updated, or the sweep logs `owners.sweep_failed` every hour and deletes nothing.
- Logs carry `person_id` (the portal's ID) instead of `user_id`.
