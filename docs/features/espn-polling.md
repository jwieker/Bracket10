---
tags: [features, espn, polling, cloud-scheduler]
updated: 2026-12-28
---

# ESPN Game Score Auto-Polling

Game results are updated automatically via ESPN's unofficial scoreboard API (free, no auth required).

## Architecture

```
Cloud Scheduler (every 5 min, tournament windows)
  → Cloud Run Jobs API (OAuth, no shared secret)
    → Cloud Run Job: espn-poll  [jobs/espn-poll.js]
      → pollService.runEspnPoll(year)
        → espnService.fetchCompletedTournamentGames()  ← ESPN API
        → match ESPN team displayNames → internal sID via espnTeamMap.json
        → call updateTeamRecords() per new winner, then one
          updatePointsForAffectedEntries(year, affectedSIDs) — targeted recalc.
          The manual admin path (/updateWinner, /undoGame) uses the same
          targeted recalc per game (#369); POST /updateTotalPoints remains the
          explicit full-year repair action.
```

Admin console dry-run (no DB writes):
```
POST /admin/trigger-espn-poll  (session-authenticated)
  → gameController.triggerEspnPoll → pollService.runEspnPoll(year, { dryRun: true })
```

## Manual hold (undo vs. the poll)

An admin **undo** clears the game's `winner` AND sets `manualHold: true` in the
same document update (`clearWinnerWithHold`). The poll skips held games — this
matters because ESPN's today+yesterday feed still lists the game as completed
for ~48h, and without the hold the poll would re-resolve an undone game within
one 5-minute cycle. The hold is released two ways:

- recording any result for the game (`updateWinner` writes `manualHold: false`), or
- the **Release Hold** button on `/admin/tournament` (`POST /releaseGameHold`),
  which lets the poll re-apply the ESPN result on its next run.

Resolution and undo also order their writes so the `winner` field is the
*commit marker*: on resolution it is written last (a mid-resolution failure
leaves the game unresolved and the next poll run retries every idempotent
step); on undo it is cleared last (a mid-undo failure leaves the game resolved
so the admin can simply retry). For First Four games this includes the entry
pick swap/repick — see `gameService.js` round-0 paths.

## Key Files

| File | Purpose |
|------|---------|
| `src/services/espnService.js` | Fetches ESPN scoreboard for today's date. Returns completed games with winner/loser `displayName`. Also exposes the shared `loadTeamMap()` helper (loads `espnTeamMap.json` via `createRequire`). |
| `src/services/pollService.js` | `runEspnPoll(year, { dryRun })` — matches ESPN results to DB, writes if `dryRun: false` (default). |
| `src/config/espnTeamMap.json` | Static JSON mapping ESPN `displayName` → internal `sID`. A team it lacks is matched by `school.espn.espnID`. |
| `jobs/espn-poll.js` | Cloud Run Job entrypoint. Calls `runEspnPoll` for the current season (`src/config/season.js`), exits 0/1. |
| `jobs/package.json` | Minimal package manifest for the job: runtime dependency is `@google-cloud/firestore`; `esbuild` is build-only. |
| `Dockerfile.poll` | Multi-stage build: esbuild bundles everything into `dist/poll.mjs`; final image has no `node_modules`. |
| `cloudbuild.poll.yaml` | Cloud Build config — builds `Dockerfile.poll`, pushes to Artifact Registry, updates the Cloud Run Job. |
| `scripts/buildEspnMap.js` | One-time setup script. Run: `node scripts/buildEspnMap.js 2026` |
| `scripts/enrichEspnData.js` | Enriches `school` collection with ESPN branding data. |

## Cloud Run Job Artifact

The `espn-poll-job` Docker image is kept small via a two-stage build in `Dockerfile.poll`:

1. **Builder stage** — installs deps from `jobs/package.json`, runs esbuild to bundle `jobs/espn-poll.js` and the full `src/` import tree into a single `dist/poll.mjs` (~4.3 MB uncompressed).
2. **Production stage** — copies only `poll.mjs` into the distroless image. No `node_modules` directory.

The bundle uses an ESM banner polyfill to handle `require()` and `__dirname` calls inside CommonJS npm packages:
```
--banner:js="import {createRequire as __cjsRequire} from 'module'; ..."
```

`espnTeamMap.json` is loaded at runtime by the shared `loadTeamMap()` helper in `src/services/espnService.js`, which uses `createRequire` (both `pollService.js` and `tourneyController.js` call this helper instead of loading the map themselves). esbuild cannot statically inline it through that pattern, so it is resolved from the bundled `require` polyfill at runtime (the path resolves relative to the bundle file). This works correctly in the container.

## Keeping `jobs/` Dependencies in Sync

`jobs/package.json` is a completely separate manifest from the root — `npm install` at the repo root does **not** touch it. The Docker build uses `jobs/package-lock.json` exclusively.

`@google-cloud/firestore` appears in both `package.json` files and can drift. Whenever it is updated at the root, run the same command in `jobs/` too:

```bash
# example: upgrading Firestore
npm install @google-cloud/firestore@latest
cd jobs && npm install @google-cloud/firestore@latest
```

`esbuild` (devDep in `jobs/`) is only used at Docker build time — it doesn't need to stay in sync with anything in the root.

**If the bundle needs to be rebuilt** (e.g. after changing `pollService.js` or `espnTeamMap.json`):
```bash
gcloud builds submit --config cloudbuild.poll.yaml --project=$GCP_PROJECT_ID \
  --substitutions=COMMIT_SHA=$(git rev-parse HEAD) .
```

## Team Name Mapping

ESPN uses `displayName` = `nameNick + " " + mascot` (e.g. `"Duke Blue Devils"`). `buildEspnMap.js` auto-matches against the DB. Any `null` entries must be filled in manually before the tournament starts.

## Cloud Scheduler Setup

Two jobs, one for March and one for April, fire from noon to 2AM ET on game days and the day after, using the `day-of-month` and `month` cron fields. Two keeps them within Cloud Scheduler's three free jobs.

For the gcloud commands to create them, see `docs/tournament/espn-setup.md`.

## `dryRun` Option

`runEspnPoll(year, { dryRun: true })` skips all DB writes and returns:
```json
{ "updated": 2, "skipped": 1, "unmapped": [], "games": [
  { "gameID": 5, "round": 1, "winnerSID": 28, "winnerDisplayName": "Duke Blue Devils" }
]}
```

## ESPN School Data Enrichment

```bash
# Single team
GCP_PROJECT_ID=$GCP_PROJECT_ID node scripts/enrichEspnData.js "Arkansas Razorbacks"

# All teams in espnTeamMap.json (skips already enriched)
GCP_PROJECT_ID=$GCP_PROJECT_ID node scripts/enrichEspnData.js

# Preview without writing
node scripts/enrichEspnData.js "Arkansas Razorbacks" --dry-run

# Re-fetch and overwrite existing data
GCP_PROJECT_ID=$GCP_PROJECT_ID node scripts/enrichEspnData.js "Arkansas Razorbacks" --force
```

See `docs/architecture/database.md` for the full ESPN school data schema.

## Related Files

- `docs/tournament/espn-setup.md` — Annual activation checklist, Cloud Scheduler job creation
- `docs/tournament/espn-api-notes.md` — API response structure, historical import strategy
- `docs/tournament/espn-tournament-dates.md` — Date schedules by year and round
