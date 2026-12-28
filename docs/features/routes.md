---
tags: [features, routes, api]
updated: 2026-12-28
---

# API Routes Overview

## Game Routes (`/src/routes/gameRoutes.js`)

*   `POST /updateWinner`: Updates the winner of a game (also releases any `manualHold`).
*   `POST /undoGame`: Undoes a game update. Clears the winner AND sets `manualHold: true` so the ESPN poll cannot immediately re-apply the result from its feed. For First Four games, also repicks affected entries back to the combined option.
*   `POST /releaseGameHold`: Clears the `manualHold` set by an undo, letting the poll resolve the game again on its next run. Body: `gameID`, `year`. Triggered by the "Release Hold" button on `/admin/tournament`.
*   `POST /admin/trigger-espn-poll`: Admin UI dry-run endpoint (protected by `requireSiteAdmin`). Same matching logic but **does not write to DB** — returns a preview. Called by the "Poll ESPN" button on the admin console.

## Index Routes (`/src/routes/indexRoutes.js`)

*   `GET /`: Renders the home page.
*   `GET /printable-bracket`: Redirects to NCAA's printable page for the newest announced bracket.
*   `GET /.well-known/security.txt`: Served with `Expires` 180 days out.
*   `GET /SECURITY.md`: Redirects to the public repo's security policy (the `Policy:` link in `security.txt`).

### Entry Page Architecture

The home page (`views/index.ejs`) is a single template with server-side conditionals. The controller (`src/controllers/indexController.js`) computes a `state` string via `resolveHomeState()`:

| `state` value | When set | What renders |
|---|---|---|
| `'comingsoon'` | Before bracket launch date | "Look up an old pool" form (past years) and when picks open |
| `'registration'` | Bracket live, tournament not started | "Enter your picks" form (POST `/newEntry`) |
| `'tournament'` | Tournament underway | "See your group's standings" form (POST `/gameView`) |
| `'test'` | `NODE_ENV` is `test` or `development` | Reads top to bottom and picks one layout via `?preview=` (defaults to `registration`); a dev banner renders. Production never reaches this branch. |

`buildHomeViewModel()` turns `state` into the full view model: `layout` (always one of `comingsoon` / `registration` / `tournament`), the `error`/`createError` query flags, `archiveYears` (`FIRST_ARCHIVE_YEAR` in `src/config/season.js` through `thisYear`, five at most — the page reads no Firestore), and `ladder` — the per-round scoring table derived from `TOURNAMENT_ROUNDS`, so the numbers on the page can't drift from what the points engine awards. `buildCompareModel()` derives the "one deep run vs. N early wins" sentence from that same ladder (by round number, not array position) rather than hardcoding the figures into copy.

**Tournament dates:** `thisYear`, `bracketLaunchDate` and `tourneyStartDate` are exported by `src/config/app.js`, computed by `src/config/season.js` and refreshed on each request. Do not hardcode years or dates, or copy these into a module-level constant. Also exported: `isRegistrationOpen()` — returns `true` during the registration window (or always in `development`/`test`).

**Participant sign-in entry point:** the top box renders a "Sign in with Google" link (→ `GET /auth/google/user/start`) — or a "My Brackets" link when `req.session.userEmail` is set (passed through by `indexController`). See § "My Brackets — Participant Sign-In" under View Routes.

**Styling.** Scoped `b2-` classes in a `<style>` block in the view (the same pattern as `views/scoring.ejs`), built from `tokens.css` variables only. The page is a set of single-level boxes (form and top bracket, "How it works" and scoring, footer) that stack on phones. Nothing in `public/*.css` changes, so `CACHE_NAME` in `public/service-worker.js` does not need a bump.

## Results Page Architecture & Mobile Layout

The results page (`views/results.ejs`) handles both a traditional desktop table and a responsive mobile card list (hidden/shown via CSS media queries in `public/table-styles.css`).

*   **Responsive Layout Matching:** Hybrid approach — `<table>` rows on large screens (`>768px`) and `<div class="mob-entry-card">` on small screens (`<=768px`).
*   **Dual Tap Targets (Mobile):** Mobile card header split into two flexbox areas:
    *   **Left Side (Rank, Name, Team):** Triggers the detailed picks modal summary.
    *   **Right Side (Points, Chevron):** Triggers a Bootstrap `collapse` animation to reveal the round-by-round point breakdown (`mob-round-detail`).
*   **Ranking & Trophy Logic:** A gold trophy renders next to the participant's name *only* after the tournament concludes. The completion boolean checks if the rank 1 entry's `totalPoints === possPoints` directly in EJS (`isTourneyOver`) and in the client-side sorting script (`finalReached`).
*   **Advanced Teams Logic:** The `"X adv"` metric displays *only* while a phase is actively in progress. Completely hidden between rounds by the backend forcing `teamsAdvanced = 0` until the next round tips off.
*   **Tablesort Synchronization:** The desktop table uses `Tablesort`. An `afterSort` event listener synchronously re-orders `.mobile-card-list` DOM elements to match the sorted table rows' `data-group-id` attribute.

## Email Routes (`/src/routes/viewRoutes.js` — admin-only)

*   `GET /admin/unsent-emails?year=<year>`: Returns all entries where `emailSent` is not `true`. Protected by `requireSiteAdmin`.
*   `POST /admin/mark-emails-sent`: Accepts `{ year, entryIds[] }` and batch-updates entries with `emailSent: true`. Protected by `requireSiteAdmin`.

## Admin Routes (`/src/routes/adminRoutes.js`)

*   `GET /admin`: Redirects to `GET /admin/tournament`.
*   `GET /admin/tournament`: Game results page. Landing page after login. Games render unresolved-first in `gameID` order, except unresolved First Four (round 0) games, which are pinned to the top; once a First Four game has a winner it sorts with the other completed games at the bottom. Each team's logo + name is itself the winner button; clicking it posts `POST /updateWinner` immediately, with no confirm dialog. Once decided, the winner gets a green outline, the loser is greyed, and an Undo button appears. A toast offers Undo (`POST /undoGame`, using the stored winner id) and, after an undo, Redo; the page reloads about 8s after the last change. Desktop has a Show less/Show more toggle (persisted in `localStorage`) that hides the ID and Next Game columns and narrows the card.
*   `GET /admin/entries`: Entry management (find, view, unpaid, bracket emails, new group).
*   `GET /admin/teams`: Team management plus link to Conferences.
*   `GET /admin/system`: System tools (recalculate points, clear cache, change year).
*   `GET /admin/cloud`: Cloud/ops dashboard — GCP budget summary, deep links to the GCP console (Firestore, Cloud Run, Cloud Build, logs, Secret Manager, IAM, etc.), and a link to the Cloud Build triggers page, where deploys are started.
*   `GET /admin/cloud/budget`: JSON endpoint that force-refreshes the in-process budget cache. Used by the dashboard's "Refresh" button.

All admin GET routes protected by `requireSiteAdmin`. `POST /admin/logout` destroys session and redirects to `/updates`.

**Cloud dashboard implementation:** view `views/adminCloud.ejs`, controller actions `adminCloudPage` / `adminCloudBudgetRefresh` in `src/controllers/adminController.js`, GCP integration in `src/services/cloudService.js`. See `docs/architecture/deployment.md` § "Admin Cloud Dashboard" for the production setup runbook (env vars, IAM grants, optional BigQuery billing export for live spend).

**Controllers:** `src/controllers/adminController.js` handles all `GET /admin/*` routes. `POST /changeYear` uses `changeYear` from `adminController.js`.

## Points Routes (`/src/routes/pointsRoutes.js`)

*   `GET /updates`: Renders the admin login page (Google Sign-In button/form).
*   `GET /auth/google/start`: Starts **admin** Google OAuth. Tags `req.session.oauthRole = "admin"`, generates and saves a random session-backed `oauthState`, preserves remember-me preference, then redirects to Google with `state`.
*   `GET /auth/google/user/start`: Starts **participant** Google OAuth ("My Brackets"). Mirrors the admin start but tags `req.session.oauthRole = "user"`. Reuses the same OAuth client and registered redirect URI. Login-rate-limited.
*   `GET /auth/google/callback`: **Shared** Google OAuth callback. Consumes and validates session-backed `state` before token exchange, verifies the ID token (audience-pinned), then **branches on `req.session.oauthRole`** (defaults to `admin`): admin → email allowlist check → `siteAdmin` session → `/admin/tournament`; user → any verified email → `userEmail` session (never `siteAdmin`) → `/my-brackets`. Both branches regenerate the session first. See `docs/architecture/security.md`.
*   `POST /user/logout`: Participant sign-out. `requireUser`-guarded; destroys the session and redirects to `/`.
*   `POST /updateTotalPoints`: Updates total points for all groups.
*   `POST /possibleRank`: Gets possible ranking for current year.
*   `POST /changeYear`: Admin-only; redirects to `GET /admin/tournament?year=<year>`.

## View Routes (`/src/routes/viewRoutes.js`)

*   `POST /getFullGrid`, `POST /gameView`, `POST /newEntry`, `POST /entryVerify`
*   `POST /calculateMaxPoints`: Calculates maximum possible points for a given set of picks.
*   `GET /viewEntry`, `POST /entryUpdate`, `GET /find-entry`
*   `POST /newGroup`, `GET /viewTeam`, `POST /updateTeam`, `GET /find-team`
*   `GET /addTeamPage`, `POST /addTeam`, `POST /deleteTeam`, `POST /deleteEntry`
*   `GET /entryConfirm?token=<nonce>` — reads the confirmation payload from `req.session.pendingConfirmations[token]`, deletes the entry (single-use), and renders `confirm.ejs`. Returns 404 / renders `confirmExpired.ejs` if the token is missing, unknown, or older than 10 minutes. The token is set by `entryVerify` after a successful entry creation — picks and personal data are never passed in query params.
*   `GET /my-entry` — renders the email-gate lookup form (`myEntryLookup.ejs`). Accepts optional `?entryId=&year=` query params to pre-fill the Entry ID field (used when redirecting from `myEntryView`).
*   `POST /my-entry/verify` — ownership verification step. Checks submitted `email` case-insensitively against the entry's stored email; calls `req.session.regenerate()` then sets `req.session.verifiedEntries["${year}:${entryId}"] = true` and `req.session.save()` before redirecting to `/my-entry/edit`. Redirects back with `?error=invalid` on failure (same message whether entryId is unknown or email is wrong, to avoid enumeration). Rate-limited by `publicLimiter`.
*   `GET /my-entry/edit` — renders `myEditEntry.ejs`. Requires `req.session.verifiedEntries["${year}:${entryId}"]`; redirects to `/my-entry` if absent.
*   `POST /my-entry/update` — updates the entry. Requires exact `year:entryId` session verification and `isRegistrationOpen()`; redirects to `/my-entry` if either fails. Re-reads the stored entry before writing and preserves server-owned fields (`email`, `groups`, payment metadata, email-sent metadata) instead of trusting hidden form fields.
*   **Hidden until the first round:** for the current year, `POST /gameView`, `POST /getFullGrid`, `GET /getFullGridCSV` and `GET /playground` show a notice instead of entrants and picks until the first round starts (`src/utils/entryVisibility.js`). Past years, development and test environments are unaffected.
*   **Group links:** `GET /g/:code/join` opens the group's sign-up form while registration is open, else redirects to `GET /g/:code`, which shows the standings for the newest announced tournament (or the hidden notice with a join button). The 8-character code is stored on the group doc and created when the admin page `GET /admin/group-links`, a welcome email or a standings page first needs it. The standings page has a share button for the view link, and both links send Open Graph tags so a texted link previews with the group name. It keeps the name out of the URL; it is not access control, since typing the name still works.
*   `GET /playground`: Ephemeral "what-if" simulation. Accepts `?group=<name>&year=<year>`. No DB writes — all simulation runs client-side.

### My Brackets — Participant Sign-In (`requireUser`)

Google-authenticated alternative to the Entry-ID lookup above; coexists with it. Identity is `req.session.userEmail` (set by the participant OAuth flow — see Points Routes). All three routes use `publicLimiter` + `requireUser`.

*   `GET /my-brackets` — dashboard listing every entry whose `email` matches the signed-in Google email, **across all tournament years**, grouped by year with groups/points (`views/myBrackets.ejs`). Built by `getEntriesForUser` → `gameRepository.getEntriesByEmail` (mirrors the cross-year `getAllYearsForGroup` pattern). Current-year entries show an **Edit** button during the window; others show a read-only **View bracket** link (POST `/gameView`).
*   `GET /my-brackets/edit?entryId=&year=` — renders the shared `myEditEntry.ejs` editor (form posts to `/my-brackets/update`). Authorized by **email ownership** (`storedEntry.email === session userEmail`, case-insensitive) instead of the `/my-entry` verification token; 403s on mismatch. Gated by `isRegistrationOpen()` **and** current-year (`canEditYear`).
*   `POST /my-brackets/update` — same ownership + window/year gate, then reuses the exact pick-parsing/write of `myEntryUpdate` (preserving server-owned fields). 403 on mismatch, redirect to `/my-brackets` if the entry is gone.

## Tourney Routes (`/src/routes/tourneyRoutes.js` — admin-only)

All routes guarded by `requireSiteAdmin`.

*   `POST /createTournament`: Creates a new tournament bracket, including optional First Four games. Single-page creation flow.
*   `POST /setupNewTourney`: Renders the single-page creation form (`newTourneyComplete.ejs`).
*   `POST /admin/poll-espn-scheduled`: Fetches *scheduled* ESPN games for given date(s) to auto-populate the creation form. Read-only helper — does not poll scores and is unrelated to the Cloud Run poll job.
*   `POST /regionVerify` → `POST /gamesVerify`: Legacy two-step creation flow (no First Four support).
*   `POST /tournamentGames` / `POST /editTournament`: Both render the edit-tournament page (`editTourneyGames.ejs`) via the same `viewTournament` controller — one is a legacy alias.
*   `POST /tournamentGamesUpdate`: Applies bracket edits; school changes are propagated into entry picks via `updateEntrywithNewSchools`.
*   `POST /deleteTournament`: Deletes a tournament year.
*   `GET /admin/tournament/espn-setup`: Renders the ESPN-driven creation page (`espnTournamentSetup.ejs`), linked from the "Create from ESPN" button on `/admin/tournament`. Accepts `?year=`. Four steps on one page: get the bracket, link unmatched ESPN teams, check the bracket and Final Four pairings, go-live checklist. The play-in total is editable, 12 by default and up to 16.
*   `POST /admin/tournament/espn-link`: Saves an ESPN team id (`espnId`) on a school (`sid`), keeping its other ESPN fields. Refuses an id another school holds. `verifyCsrf`, no ESPN limiter.
*   `POST /admin/tournament/espn-plan`: Fetches ESPN's play-in and first-round games for the given dates and returns a JSON preview plus diagnostics. Never returns `gamesData`/`firstFourData`.
*   `POST /createTournamentFromEspn`: Creates the bracket in one atomic batch. Requires `confirmPairings: true` and a `ready` plan. Re-fetches and re-assembles the plan server-side from the same inputs — a client-held copy of the previewed plan is never trusted.

The two ESPN POSTs also carry `verifyCsrf` and a per-IP limiter (`espnPlanLimiter`, 30/min), mounted in that order after `requireSiteAdmin`.

See `docs/architecture/request-flows.md` for the end-to-end creation/edit traces.

## Conference Routes (`/src/routes/conferenceRoutes.js`)

*   `GET /conferences`, `GET /viewConference`, `POST /updateConference`
*   `GET /addConferencePage`, `POST /addConference`

## Admin Destructive Action Confirmation

Destructive admin forms must include a `data-confirm` attribute. `public/js/admin/confirmDestructive.js` intercepts `submit` events on any `form[data-confirm]` and calls `window.confirm(msg)` before allowing the POST.

- **Reversible actions** (e.g. `updateWinner`, which has `undoGame`): use plain wording — `"Set winner for game X?"`
- **Irreversible actions** (`deleteEntry`, `deleteTeam`): use stronger language — `"PERMANENTLY delete...? This cannot be undone."`
- Include `confirmDestructive.js` at the bottom of any admin page that has destructive forms.

For admin tournament's Submit/Undo buttons (which use JS `fetch()` rather than form POST), `window.confirm()` is called directly inside the click handler.

## Admin Console Architecture

| Page | URL | Views file |
|---|---|---|
| Game Results | `/admin/tournament` | `views/adminTournament.ejs` |
| Entries | `/admin/entries` | `views/adminEntries.ejs` |
| Teams & Conferences | `/admin/teams` | `views/adminTeams.ejs` |
| System | `/admin/system` | `views/adminSystem.ejs` |
| Conferences | `/conferences` | `views/manageConferences.ejs` |

All section pages share `views/partials/admin-nav.ejs`.

## Analytics

Google Analytics 4 (GA4) is integrated via the shared user-facing header partial.

- **Tag location:** `views/partials/header.ejs` (top of file)
- **Measurement ID:** read from the `GA_MEASUREMENT_ID` env var and exposed to templates as `app.locals.gaMeasurementId`. Leave the env var unset to omit the GA snippet entirely (the default for forks).
- **Coverage:** All user-facing pages (admin header intentionally excludes the tag).

GA4 auto-tracks page views, sessions, and form interactions. No custom `gtag('event', ...)` calls exist yet.

## Data Maintenance Scripts

The `scripts/` directory contains one-off and recurring data maintenance utilities. These connect directly to Firestore using the same project ID as production.

## Related Files

- `docs/features/espn-polling.md` — ESPN polling runtime architecture
- `docs/features/email-workflow.md` — Email draft workflow via Gmail MCP
- `docs/features/complex-features.md` — Max possible points, Playground, Game Advancement
- `docs/architecture/security.md` — Admin route protection, rate limiting, CSP
