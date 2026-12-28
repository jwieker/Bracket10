import { seasonCalendar, seasonYear } from './season.js';

// The site year and entry window, worked out from the clock. Live bindings:
// refreshSeason() moves them without a deploy.
export let thisYear;
export let bracketLaunchDate;
export let tourneyStartDate;

export function refreshSeason(now = new Date()) {
  // Tests stay on one fixed season.
  const year = process.env.NODE_ENV === 'test' ? 2028 : seasonYear(now);
  if (year === thisYear) return;
  thisYear = year;
  ({ bracketLaunchDate, tourneyStartDate } = seasonCalendar(year));
}
refreshSeason();

// Centralized application configuration
export const APP_CONFIG = {
  // Database
  database: {
    engine: 'firestore',
  },

  // Tournament
  tournament: {
    get currentYear() {
      return thisYear;
    },
    maxEntriesPerGroup: 100,
    maxPicksPerEntry: 10,
    defaultGroup: process.env.DEFAULT_GROUP || 'Default',
    chunkSize: 100,
    // Group whose unsent entries get drafted into emails by emailService.getUnsentEmailEntries.
    // Leave empty to disable the email-drafting helper.
    emailGroup: process.env.EMAIL_GROUP || '',
    // Group names that are filtered out of standard listings (legacy / sandbox).
    // Defaults to ["Bad"] — a conventional sandbox-group name used by this app.
    excludedGroups: process.env.EXCLUDED_GROUPS
      ? process.env.EXCLUDED_GROUPS.split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : ['Bad'],
    // Groups that get pinned to the top of group pickers.
    priorityGroups: (process.env.PRIORITY_GROUPS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    // Group whose confirmation page renders a payment-collector block.
    // Leave empty to never render the collector block.
    paymentCollectorGroup: process.env.PAYMENT_COLLECTOR_GROUP || '',
  },

  // Payment-collector contact details rendered on the confirmation page
  // when an entry joins `tournament.paymentCollectorGroup`. All fields
  // optional — empty values hide their row in the UI.
  payments: {
    collectorName: process.env.PAYMENT_COLLECTOR_NAME || '',
    collectorEmail: process.env.PAYMENT_COLLECTOR_EMAIL || '',
    collectorPhone: process.env.PAYMENT_COLLECTOR_PHONE || '',
  },

  // HTTP request handling
  http: {
    // Global cap for `express.json()` in server.js, replacing Express's 100kb
    // default. Sized from the two largest JSON bodies the app actually posts,
    // measured rather than guessed (#573): a full 32-game bracket plus 8 First
    // Four games through /createTournament is ~1.6kb (the payload is 64 short
    // "regionID-gameID-seed-teamSID" strings, not whole game objects — #551
    // assumed the latter and put it at 25-30kb), and /admin/mark-emails-sent
    // runs ~16 bytes per 13-digit entry id, so 32kb holds ~2,000 entries against
    // a repository that already chunks at 500. Exported here rather than
    // inlined so tests can assert the real number.
    jsonBodyLimit: '32kb',

    // Same cap for `express.urlencoded()`, which #573 left at Express's 100kb
    // default (#584). Named separately rather than reusing jsonBodyLimit
    // because the two parsers carry different traffic — the bulk tournament
    // forms (/gamesVerify, /tournamentGamesUpdate) post urlencoded, and only
    // /createTournament posts JSON — so a future tuning of one should not
    // silently move the other. They happen to agree today: the largest real
    // urlencoded body is the /tournamentGamesUpdate form at ~1.2kb (67 fields:
    // 64 "regionID-gameID-seed-teamSID" slots plus _csrf/year/region), so 32kb
    // is ~27x headroom on a once-a-year admin path where a tight limit would
    // 413 during the only week anyone would notice.
    urlencodedBodyLimit: '32kb',

    // The urlencoded-specific knob, never set deliberately before. Express's
    // default is 1000, and body-parser answers 413 above it. 200 is ~3x the
    // largest real form (67 fields above); the count is bounded by form shape,
    // not by user data, so it does not grow with entries or tournament size.
    // The body limit alone would not do this job: 32kb of "a=1&" is ~8,000
    // parameters, so parameterLimit is the binding constraint on qs work.
    urlencodedParameterLimit: 200,
  },

  // Performance
  performance: {
    batchSize: 100,
    maxRetries: 5,
    retryDelay: 1000,
  },

  // Validation
  validation: {
    minTeamId: 1,
    maxTeamId: 9999999999,
    minPoints: 0,
    maxPoints: 1000,
  },

  // Logging
  logging: {
    enabled: process.env.NODE_ENV === 'development',
    level: process.env.LOG_LEVEL || 'info',
  },
};

// Re-export TOURNAMENT_ROUNDS for backward compatibility
export { TOURNAMENT_ROUNDS } from './const.js';

// Returns true if registration is currently open (or we're in a dev/test environment)
export function isRegistrationOpen() {
  if (process.env.NODE_ENV === 'test' || process.env.NODE_ENV === 'development')
    return true;
  const now = new Date();
  return now > bracketLaunchDate && now <= tourneyStartDate;
}
