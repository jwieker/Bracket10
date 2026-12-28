---
tags: [features, email, gmail, workflow]
updated: 2026-12-25
---

# Email Workflow (Gmail via Claude/MCP)

The app can email a new entrant their picks, edit link and their group's join link itself, through the Gmail API (off by default). Anything it does not send stays on the admin unsent list, where the manual Gmail-draft flow below picks it up.

## Automatic Confirmation

`entryVerify` awaits `sendEntryConfirmation` (`src/services/confirmationEmailService.js`) after saving a new entry. It never fails the registration; the send is time-limited.

Only a new sign-up sends, while registration is open. Existing entries are never mailed, and neither are edits or admin actions.

Do not set `CONFIRMATION_EMAILS=on` in a local `.env`: `NODE_ENV=development` keeps registration open all year, so a local test sign-up would send real mail.

It sends for sign-ups in every group. All of these must be set, except the optional limit; a warning is logged if the switch is on and one is missing:

| Variable | Purpose |
|---|---|
| `CONFIRMATION_EMAILS` | `on` to send. Anything else is the kill switch. |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` | A **Desktop app** OAuth client |
| `GMAIL_REFRESH_TOKEN` | From the approval below (store as a secret) |
| `APP_HOST` | Public host used in the edit link |
| `CONFIRMATION_EMAIL_DAILY_LIMIT` | Optional, default 100; `0` pauses sending. Also capped at 5 a day per address and 10 per visitor IP. |

The entrant's name and team name are left out of the email when long or link-like, since a visitor types them and also chooses the recipient.

The admin unsent list below covers only `EMAIL_GROUP`, so a failed send in another group shows up only in the logs.

On success the entry is marked `emailSent`. Edits don't send again. There is no automatic retry. Cost: Gmail API standard use is free; each send adds a few Firestore operations.

### One-time setup

1. In Google Cloud, enable the **Gmail API**.
2. On the OAuth consent screen, set publishing status to **In production** (in Testing, the token expires after 7 days) and add the `gmail.send` scope. Personal use needs no verification.
3. Create an OAuth client of type **Desktop app** and put its ID and secret in `.env`.
4. Run `node --env-file=.env scripts/gmail-authorize.js` and approve **while signed in as the account the mail should come from**. Click past the unverified-app warning.
5. Add the printed token to `.env`, then run the script with `--test you@example.com`.
6. Set the variables on Cloud Run with `--update-env-vars` / `--update-secrets` (never `--set-env-vars`).

The token stops working after a password change on that account or six months without use. Run the `--test` send before each season; if it fails, repeat step 4. Failures log `Confirmation email failed`.

## Scoped Group

The email feature operates on a single group at a time. The active group name is read from `APP_CONFIG.tournament.emailGroup` in `src/config/app.js`, which is driven by the `EMAIL_GROUP` env var. Leave the env var empty to disable the workflow.

## Entry `emailSent` Field

Each entry in `tournaments/{year}/entries/{entryId}` can have `emailSent: true`. Absent or false means not yet emailed. Set via `POST /admin/mark-emails-sent`.

Can be toggled manually per-entry via the **Bracket Email Sent** checkbox in admin Edit Entry page (`/viewEntry`). Uncheck to reset an entry back to "unsent."

## Manual Email Flow

1. Admin opens **Entries** page and clicks **Check Unsent Bracket Emails**.
2. Calls `GET /admin/unsent-emails?year=<year>` — shows all entries in the configured `EMAIL_GROUP` where `emailSent` is not `true`.
3. Admin shares the list with their AI assistant of choice (via **Copy Entry Data** button).
4. The assistant uses a Gmail MCP tool (or any other email integration) to create one draft per entry with person's team name, 10 picks, and their editable bracket link (`/my-entry/edit?entryId=<id>&year=<year>`).
5. Admin reviews drafts in Gmail and sends.
6. Admin clicks **Mark All as Sent** — calls `POST /admin/mark-emails-sent`.

## Key Files

| File | Purpose |
|------|---------|
| `src/services/confirmationEmailService.js`, `src/utils/gmailClient.js` | Automatic confirmation on sign-up. |
| `scripts/gmail-authorize.js` | One-time Gmail approval and test send. |
| `src/services/emailService.js` | Reads `EMAIL_GROUP` from `APP_CONFIG.tournament.emailGroup`. `getUnsentEmailEntries(year)`. `markEmailsSent(entryIds, year)`. |
| `src/repositories/hierarchicalRepository.js` | `EntryRepository.getUnsentEmailEntries(groupName, year)`. `EntryRepository.markEmailsSent(entryIds, year)`. `GameRepository.updateEntry()` — also writes `emailSent` when present on payload. |
| `views/adminEntries.ejs` | Check Unsent Bracket Emails button, modal, Copy Entry Data button, Mark All as Sent button. |
| `views/editEntry.ejs` | **Bracket Email Sent** checkbox — visible when `fromAdmin` is true. |

## Related Files

- `docs/features/routes.md` — Email route definitions (`GET /admin/unsent-emails`, `POST /admin/mark-emails-sent`)
- `docs/architecture/database.md` — `emailSent` field on the entry document schema
