---
tags: [architecture, caching, performance]
updated: 2026-12-28
---

# Caching

## Browser offline cache

Both `public/service-worker.js` and `public/admin-service-worker.js` cache only
explicit public files in their `STATIC_ASSETS` lists. The homepage is not a static
asset: it can render a signed-in email. Dynamic HTML and API requests use
`fetch` with `cache: 'no-store'` and never enter Cache Storage. Failed navigation
requests show `/offline.html`; failed API requests remain network errors. This
also prevents replaying old CSRF tokens or another user's pages after logout,
without depending on a list of authenticated routes or a logout message.

Static cache misses are stored only for successful, non-redirected responses
without `private`, `no-store`, or `no-cache` directives. Cached assets are served
from the worker's own named cache. Cache names contain a SHA-256 digest of the
precached paths and file bytes, including `/offline.html`. After changing these
files or the asset lists, run `node scripts/update-service-worker-caches.mjs`
and commit the updated workers. The command updates both workers so shared
assets invalidate both caches. `tests/serviceWorkerAssets.pure.test.js` fails
when a worker's name no longer matches its content; there is no separate digest
snapshot to update. Worker-only behavior changes still trigger the browser's
service-worker update check without discarding unchanged public assets.
Activation removes older caches belonging to that PWA, including legacy runtime
pages, while preserving the other PWA's cache. Both workers must update to retire
both legacy caches. Offline browsing of previously visited dynamic pages is
intentionally unavailable; the public offline page and listed assets remain usable.

## `cacheUtils.js` — Cache Layer

Provides a tiny local in-memory TTL cache with helpers: `cacheGet`, `cacheSet`, `cacheDel`, `invalidateCache`, and `clearAllCache`.

- **Default TTL:** 30 minutes. Static reference data uses 24-hour TTL. Pass an explicit TTL as the third arg to `cacheSet` when overriding.
- **Important:** Cache is instance-local. [Across instances](#across-instances) covers how a write elsewhere reaches it.
- **Loads that straddle a drop are not cached** on the four one-hour keys ([below](#across-instances)): they take `cacheMark()` before loading and pass it to `cacheSet`.
- **In development mode**, every `cacheGet` logs `[DEBUG] CACHE HIT: <key>` or `[DEBUG] CACHE MISS: <key>`. A miss is always followed by a `[DEBUG] DB CALL:` line from the repository.
- **Implementation note:** This used to depend on `node-cache`. It is now a local `Map`-based cache that stores `{ value, expiresAt }`, lazily prunes expired keys, and tracks hit/miss stats for `cacheDebugMiddleware`.

## Across instances

The poll job and other web instances cannot reach this instance's cache. So every repository write to entries, games, school records or regions also counts up `year_{year}` in the `cacheVersions/current` document (`cacheVersionRepository.publish`); the admin **Clear cache** button counts up `all`.

`middleware/freshData.js` reads that one document at most every 30 seconds, and drops the years whose counter moved. A request waits at most a second for that read. It is mounted after the home and info pages, so they never read Firestore. That keeps the long TTL (`LIVE_CACHE_SECONDS`, one hour) on the four keys public pages load: `tournamentDetails_`, `groupTeams_`, `gameViewData_` and `fullGridData_`.

A write made outside the repositories (a script, the Firestore console) or by an out-of-date poll job image publishes nothing, so it shows only when the hour ends or after **Clear cache**.

## Cache Invalidation Rules

Follow these precisely:

- **After game writes** (`updateWinner`, `updateNextGameTeam`): the repository layer automatically invalidates `activeGames_`, `activeFutureGames_`, `tournamentDetails_`, `gameViewData_{year}_*`, and `fullGridData_{year}_*`. No manual cache clearing needed.
- **After entry points are recalculated**: `/updateWinner` and `/undoGame` use the targeted `updatePointsForAffectedEntries` (#369), which relies on `updateMultipleEntryPoints`'s own standings-cache invalidation (next bullet) — no `clearAllCache()` involved. A recalc failure rejects through `controllerWrapper`, so those routes return a 500 instead of falsely reporting success. The explicit full-year repair, `POST /updateTotalPoints`, still wraps `updatePossiblePoints` in `clearAllCache()` calls.
- **After entry writes** (`createEntry`, `deleteEntry`, `updateEntry`, `updateEntryPicks`): the repository automatically invalidates `groupTeams_`, `entriesForGroup_`, `allEntries_`, `entriesByNameRaw_`, `entriesByEmail_`, `gameViewData_{year}_*`, and `fullGridData_{year}_*` for the affected year/group. No manual clearing needed. `entriesByEmail_` is cleared in full (not per-email) since a write only has the entry's id, not necessarily every email that could be affected (`updateEntry` can change `email` itself).
- **After soft-delete/restore/purge** (`deleteEntry`, `restoreEntry`, `purgeEntry`): everything in the bullet above, plus `deletedEntries_{year}` — these change which entries belong in the admin "Recently Deleted" list. `updateEntry` busts it too, since an admin can edit an entry while it sits soft-deleted and that list renders `person`/`teamName`/`email`/`groups`. Pick- and points-write paths deliberately do **not** bust it: none of those fields appear in the cached shape, so busting there would discard a warm cache for no freshness gain (#478).
- **After batch points writes** (`updateMultipleEntryPoints`): the repository automatically invalidates `groupTeams_`, `entriesForGroup_`, `gameViewData_{year}_*`, `fullGridData_{year}_*`, `allEntries_`, `entriesByNameRaw_`, and `entriesByEmail_`. This is what keeps standings fresh on the ESPN poll path, which uses the targeted `updatePointsForAffectedEntries` and never calls `clearAllCache()`.
- **`clearAllCache()`** is a broad nuke — only use it after bulk write operations (point recalculation, tournament reset). Do not call it before reads.

## Cached Methods Reference

| Method / Layer | Cache key pattern | TTL | Invalidated by |
|---|---|---|---|
| `getActiveGames` (repo) | `activeGames_{year}` | 5 min | game write |
| `getActiveAndFutureGames` (repo) | `activeFutureGames_{year}` | 5 min | game write |
| `getAllTournamentDetails` (repo) | `tournamentDetails_{year}` | 1 hour | game write |
| `getTournamentTeams` (repo) | `allTeamNames_{year}` | 24 hours | schoolRecord write |
| `getAllEntries` (repo) | `allEntries_{year}` | 30 min | entry write |
| `getEntriesForGroup` (repo) | `entriesForGroup_{group}_{year}` | 30 min | entry write |
| `getGroupTeams` (repo) | `groupTeams_{group}_{year}` | 1 hour | entry or points write |
| `buildGameViewData` (service) | `gameViewData_{year}_{group}` | 1 hour | game, entry, or points write |
| `buildFullGridData` (service) | `fullGridData_{year}_{group}` | 1 hour | game, entry, or points write |
| `findGroupByName` (repo) | `groupByName_{name}` | 24 hours | group add |
| `getAllYearsForGroup` (repo) | `yearsForGroup_{group}` | 24 hours | never (static) |
| `getAllGroups` (repo) | `allGroups` | 24 hours | group add |
| `getAllSchools` (repo) | `allSchools` | 24 hours | school write |
| `getAllConferences` (repo) | `allConferences` | 24 hours | conference write |
| `findEntriesByName` (repo) | `entriesByNameRaw_{year}` | 5 min | entry write |
| `getDeletedEntries` (repo) | `deletedEntries_{year}` | 5 min | soft-delete/restore/purge, `updateEntry` |
| `getEntriesByEmail` (repo) | `entriesByEmail_{email}_{year\|all}` | 5 min | entry write (full-prefix clear) |

**Cross-class cache sharing:** `hierarchicalRepository.js` has private helpers `_getCachedSchools`, `_getCachedConferences`, `_getCachedRegions`, `_getCachedGroupNames`. These share the same cache keys as the public `getAll*` methods. `TourneyRepository` batch methods and admin-typeahead reads reuse already-warmed reference data instead of re-fetching. When joining on reference data, use `_getCached*` helpers — not a direct `db.collection(...).get()`.

**Service-level caches (`gameViewData_{year}_{group}`, `fullGridData_{year}_{group}`):** Set in `buildGameViewData` and `buildFullGridData` in `viewService.js`. They cache the fully assembled game-view / full-grid payloads (group standings, enriched games, grid columns with pick counts). Key order is `year_group` so `invalidateCache('...Data_{year}_')` busts all groups for a given year after a game score change. Both are invalidated by the same repository write paths (#399).

**Intentionally uncached** (need real-time data): `getUnpaidEntriesForGroup`, `getUnsentEmailEntries`, `getEntriesContainingTeams`.

**`getEntriesByEmail`** (backs `/my-brackets`, the highest-traffic self-service page during tournament weekend) is cached per `(email, year)` for 5 minutes rather than being on the "intentionally uncached" list above — unlike the routes there, its result isn't needed real-time and it previously re-scanned every tournament year on every request (#370).
