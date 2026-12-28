---
tags: [tournament, espn, setup, cloud-scheduler]
updated: 2026-12-28
---

# ESPN Setup: New Year Activation & Historical Import

## Activating ESPN Polling for a New Tournament Year

## What happens by itself each year

| What | When |
|------|------|
| Site and poll job move to the next tournament | November 1 (Eastern) |
| Entries open | Selection Sunday, 7PM ET |
| Entries lock | First-round Thursday, noon ET |
| "Full Bracket" link moves to the new NCAA page | With entries opening |
| Setup page fills in the game dates | 2027 on |
| Year the poll job uses | With the site |

The dates come from `src/config/season.js`: Selection Sunday is the first Sunday on or after March 11 and the first round starts four days later. If the NCAA breaks that pattern, add the year to `DATE_OVERRIDES` there and deploy the web app and the job image.

**The yearly tasks:** create the bracket on the ESPN setup page after Selection Sunday, and move the game-day timers in Cloud Scheduler to the new dates (Step 6). The timers are managed in Google Cloud only. Optional: update `HOME_SAMPLE` (the home page's sample lineup) after the tournament.

> **Polling architecture (as of 2026-04-20):** Polling runs as a Cloud Run Job (`espn-poll`), not via the web server HTTP endpoint. Cloud Scheduler triggers the job directly via the Cloud Run Jobs API using OAuth. The old `POST /admin/espn-poll` endpoint and `POLL_SECRET` secret have been removed.

The steps below are first-time setup and repair.

### Step 1 — Verify service account IAM for the Cloud Run Job

The job must run under a service account with Firestore read/write access:

```bash
# Check which SA the job uses
gcloud run jobs describe espn-poll --region us-central1 \
  --format="value(spec.template.spec.template.spec.serviceAccountName)"

# Confirm it has the Firestore role
gcloud projects get-iam-policy $PROJECT \
  --flatten="bindings[].members" \
  --filter="bindings.members:serviceAccount:<SA_EMAIL>" \
  --format="table(bindings.role)"
# Should include: roles/datastore.user (or roles/datastore.owner)
```

### Step 2 — Link any team ESPN names differently (only if needed)

The poll matches a team by `src/config/espnTeamMap.json`, then by the ESPN team id linked on its school. The ESPN setup page links ids for you, so this needs no edit or rebuild. `node scripts/buildEspnMap.js [YYYY]` still regenerates the map.

### Step 4b — Rebuild and redeploy the job image (when code changes)

If anything the job bundles changes, including `espnTeamMap.json` and the repositories (the season changing does not need a rebuild). A job image older than the site's cache-change publishing leaves the site up to an hour behind the scores, so rebuild it before the tournament:

```bash
# Run from an up-to-date main. Builds, pushes and points the job at the new image.
# A manual build has no commit id of its own, so pass one.
gcloud builds submit --config cloudbuild.poll.yaml --project=$PROJECT \
  --substitutions=COMMIT_SHA=$(git rev-parse HEAD) .
```

The build uses `Dockerfile.poll`, which runs esbuild to bundle the entire poll job (all `src/` imports + `node_modules`) into a single `dist/poll.mjs`. The final image contains only that file — no `node_modules` directory. See `docs/features/espn-polling.md` → "Cloud Run Job Artifact" for details.

### Step 5 — Test the job manually

```bash
# Execute the Cloud Run Job once and tail the logs
gcloud run jobs execute espn-poll --region us-central1 --wait
```

Expected output in Cloud Logging when no games have finished:
```json
{ "severity": "INFO", "message": "ESPN poll job complete", "data": { "updated": 0, "skipped": 0, "unmapped": [], "games": [] } }
```

If you see `unmapped` team names in the summary, add them to `espnTeamMap.json`, rebuild the job image, and update the job.

For a dry-run preview from the admin UI: log in at `/updates` and click **"Poll ESPN"** — this hits `/admin/trigger-espn-poll` (session-authenticated, no DB writes).

### Step 6 — Set up Cloud Scheduler jobs

Two timers cover the tournament: one for March and one for April. Cloud Scheduler gives each billing account [three jobs free](https://cloud.google.com/scheduler/pricing), and charges monthly for every further one, even while paused.

Each timer lists every game day and the day after it, from noon to 2AM ET (games run past midnight). The dates below are 2027's.

Both fire every 5 minutes. Cloud Run bills a job at least one minute per run, so March is about 121,000 vCPU-seconds at the job's default 1 CPU, half of the monthly [free tier for jobs](https://cloud.google.com/run/pricing) of 240,000 (checked 2026-12-28). Every 3 minutes would be about 202,000.

Scheduler triggers the Cloud Run Job via the Jobs API using OAuth — no shared secret needed.

```bash
# Helper variables
PROJECT=<your-project-id>
LOCATION=us-central1
SA_EMAIL=espn-poll-timer@$PROJECT.iam.gserviceaccount.com
JOB_URI=https://us-central1-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/$PROJECT/jobs/espn-poll:run

# First time only: an account that may start this job and nothing else.
# A new account can take a minute to be usable by the next command.
gcloud iam service-accounts create espn-poll-timer --project=$PROJECT
gcloud run jobs add-iam-policy-binding espn-poll \
  --project=$PROJECT --region=$LOCATION \
  --member=serviceAccount:$SA_EMAIL --role=roles/run.invoker

# Opening Round through Elite Eight
gcloud scheduler jobs create http espn-poll-march \
  --project=$PROJECT --location=$LOCATION \
  --schedule="*/5 0-1,12-23 16-22,25-29 3 *" --time-zone="America/New_York" \
  --uri=$JOB_URI --http-method=POST \
  --oauth-service-account-email=$SA_EMAIL

# Final Four and championship
gcloud scheduler jobs create http espn-poll-april \
  --project=$PROJECT --location=$LOCATION \
  --schedule="*/5 0-1,12-23 3-6 4 *" --time-zone="America/New_York" \
  --uri=$JOB_URI --http-method=POST \
  --oauth-service-account-email=$SA_EMAIL
```

Check that a timer can start the job (with no games on, the run changes nothing). The newest run should be a minute or so old, succeeded, and run by `espn-poll-timer@…`; a refused timer leaves an older run at the top:

```bash
gcloud scheduler jobs run espn-poll-march --project=$PROJECT --location=$LOCATION
sleep 60
gcloud run jobs executions list --job=espn-poll \
  --project=$PROJECT --region=$LOCATION --limit=1
```

Delete any older `espn-poll-*` timers, so they stop being billed:

```bash
gcloud scheduler jobs list --project=$PROJECT --location=$LOCATION \
  --format='value(name.basename())' |
  grep '^espn-poll' | grep -v -x -e espn-poll-march -e espn-poll-april |
  xargs -I{} gcloud scheduler jobs delete {} \
    --project=$PROJECT --location=$LOCATION --quiet
```

> **Next year:** the timers repeat on the same calendar days, so give each the new dates: `gcloud scheduler jobs update http espn-poll-march --location=us-central1 --schedule="..."`, and the same for April. If the Final Four starts in March, move those days to the March timer.

### Step 7 — Monitor during the tournament

From the admin UI: log in at `/updates`, click **"Poll ESPN"** for a preview of what games ESPN has marked finished (no DB writes). If the preview looks correct, the scheduler is handling actual updates.

From Cloud Run logs, filter by `ESPN poll`:
```
ESPN poll: recording winner sID=28 for game 5 (round 1)
ESPN poll complete — updated: 2, skipped: 0, unmapped teams: 0
```

### Troubleshooting

| Symptom | Likely cause | Fix |
|---------|-------------|-----|
| `"updated": 0` but games finished | Team not matched | Check the `unmapped` array in logs (next row) |
| `unmapped` teams in logs | ESPN name not in the map and no ESPN id on the school | Link the team on the ESPN setup page, or add it to `espnTeamMap.json` and rebuild |
| Job exits 1 / Firestore writes failing | SA missing `roles/datastore.user` | Grant IAM role to job's service account |
| Scheduler not firing | Job paused or wrong region | `gcloud scheduler jobs resume <job-name> --location=us-central1` |
| Games updated incorrectly | Wrong sID in map | Fix map, use admin Undo to roll back, rebuild job |

---

## Historical Tournament Import

To import a historical year, use a two-phase approach: build bracket structure first, then fill in winners.

### ESPN API Endpoint

```
https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?limit=200&dates=YYYYMMDD
```

Unofficial/undocumented public API. Data available from **2009 to present** (2008 and earlier return empty). 2020 was cancelled — skip it entirely.

### Phase 1 — Build the Bracket Structure

Call `createNewBracket(gamesData, year, regionArray)` with:

- `regionArray` — 4 region IDs in bracket order, e.g. `[1, 2, 3, 4]`
  - Region IDs are fixed: `1=East, 2=West, 3=South, 4=Midwest` (see `src/config/const.js`)
  - Order controls which game ID block each region gets (Region 1 → games 1–15, Region 2 → games 16–30, etc.)

- `gamesData` — 32 strings formatted as `"regionID-gameID-seed-sID"`, in pairs (team1, team2 per game)
  - Game IDs: Region 1 = games 1–8, Region 2 = 16–23, Region 3 = 31–38, Region 4 = 46–53
  - Seed pairing order: `1v16, 8v9, 5v12, 4v13, 6v11, 3v14, 7v10, 2v15`

The game tree (`nextGameID`/`nextGameSpot` wiring) is fully algorithmic — `createNewBracket` handles all of it.

**Best data source for historical bracket structure:** `https://www.sports-reference.com/cbb/postseason/men/{YEAR}-ncaa.html`

**sID mapping:** You need internal `sID`s, not display names. Build/maintain a lookup table in `src/config/espnTeamMap.json`. Handle known aliases (e.g. `"UConn"` vs `"Connecticut Huskies"`). Any team not in the `schools` collection must be added via the admin UI before the import.

### Phase 2 — Fill In Winners

Use `pollService.js` with the ESPN scoreboard dates from `docs/tournament/espn-tournament-dates.md` to walk through each round.

**Import order per year:**
1. Verify all 64 teams exist in `schools` collection
2. Build/verify the name map for that year's teams
3. Call `createNewBracket` with seed data and region array
4. Verify the bracket in the admin UI
5. Walk ESPN scoreboard dates chronologically, recording winners round by round
6. Run `updateTotalPoints` after all rounds are complete

### First Four Handling

Starting in 2026, First Four games are fully modeled as Round 0.
- **Auto-Poll Support:** `pollService` supports auto-polling Round 0 just like any other round.
- **Registration:** Users pick "Team A / Team B" slots during the First Four period.
- **Resolution:** `updateTeamRecords` (Round 0 handler) automatically promotes the winner and swaps picks.

For historical imports (2011–2025), the simplest approach remains to exclude the play-in games and build the bracket with the known winners as the 64 R1 participants.

### Year-Specific Notes

| Year | Notes |
|------|-------|
| 2009–2010 | 1 play-in game (not First Four). 65-team field. |
| 2011+ | First Four introduced — 68-team field. |
| 2020 | **Skip entirely.** Tournament cancelled. |
| 2021 | COVID bubble (all games in Indianapolis). ESPN groupings differ — verify game counts per date manually. |

## Related Files

- `docs/tournament/espn-api-notes.md` — API response structure, Phase 1 & 2 detailed strategy
- `docs/tournament/espn-tournament-dates.md` — Date schedules by year and round
- `docs/features/espn-polling.md` — Runtime polling architecture (pollService, espnTeamMap, dryRun)
