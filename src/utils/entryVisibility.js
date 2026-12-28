import { thisYear, tourneyStartDate } from '../config/app.js';

/**
 * Who entered, and what they picked, stays private until the first round starts
 * — the same moment sign-up closes. Past years are always visible, and
 * development and test environments show everything.
 */
export function entriesHidden(year, now = new Date()) {
  const env = process.env.NODE_ENV;
  if (env === 'development' || env === 'test') return false;
  return year >= thisYear && now <= tourneyStartDate;
}
