// The season calendar. Nothing here needs a yearly edit: the year and dates are
// worked out from the NCAA's usual pattern.

// Only for a year when the NCAA breaks that pattern.
export const DATE_OVERRIDES = {
  // 2031: { selectionSunday: '2031-03-16', firstRound: '2031-03-20' },
};

// Oldest year the home page's past-bracket dropdown offers. Later seasons are
// added on their own, so this never needs a yearly edit.
export const FIRST_ARCHIVE_YEAR = 2025;

// The one optional yearly edit: the sample lineup on the home page.
export const HOME_SAMPLE = {
  year: 2026,
  points: 153,
  // In seed-slot order, 1 to 10.
  teams: [
    'Michigan',
    'UConn',
    'Illinois',
    'Arkansas',
    'Vandy',
    'Tennessee',
    'The U (Miami)',
    'Ohio State',
    'Iowa',
    'Santa Clara',
  ],
};

/** The site moves to the next tournament on November 1 (Eastern). */
export function seasonYear(now = new Date()) {
  const year = now.getUTCFullYear();
  return now >= new Date(`${year}-11-01T00:00:00-04:00`) ? year + 1 : year;
}

function addDays(isoDate, days) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The first Sunday on or after March 11. */
function usualSelectionSunday(year) {
  const weekday = new Date(`${year}-03-11T00:00:00Z`).getUTCDay();
  return addDays(`${year}-03-11`, (7 - weekday) % 7);
}

export function seasonCalendar(year, overrides = DATE_OVERRIDES[year] ?? {}) {
  const selectionSunday =
    overrides.selectionSunday ?? usualSelectionSunday(year);
  const firstRound = overrides.firstRound ?? addDays(selectionSunday, 4);
  return {
    selectionSunday,
    // US daylight time has always started by Selection Sunday, hence -04:00.
    bracketLaunchDate: new Date(`${selectionSunday}T19:00:00-04:00`),
    tourneyStartDate: new Date(`${firstRound}T12:00:00-04:00`),
    playInDates: [addDays(firstRound, -2), addDays(firstRound, -1)],
    r1Dates: [firstRound, addDays(firstRound, 1)],
  };
}

/** The newest year whose bracket has been announced. */
export function bracketYear(now = new Date()) {
  const year = seasonYear(now);
  return now > seasonCalendar(year).bracketLaunchDate ? year : year - 1;
}
