import { describe, test, expect, vi, afterEach } from 'vitest';
import {
  seasonYear,
  seasonCalendar,
  bracketYear,
} from '../src/config/season.js';

describe('seasonYear', () => {
  test.each([
    ['2026-10-31T23:59:00-04:00', 2026],
    ['2026-11-01T00:00:00-04:00', 2027],
    ['2026-12-31T23:00:00-05:00', 2027],
    ['2027-04-05T23:00:00-04:00', 2027],
  ])('%s is the %i season', (at, year) => {
    expect(seasonYear(new Date(at))).toBe(year);
  });
});

describe('seasonCalendar', () => {
  // Real Selection Sundays, plus the announced 2028-2030 calendars.
  test.each([
    [2018, '2018-03-11'],
    [2019, '2019-03-17'],
    [2021, '2021-03-14'],
    [2022, '2022-03-13'],
    [2023, '2023-03-12'],
    [2024, '2024-03-17'],
    [2025, '2025-03-16'],
    [2026, '2026-03-15'],
    [2027, '2027-03-14'],
    [2028, '2028-03-12'],
    [2029, '2029-03-11'],
    [2030, '2030-03-17'],
  ])('%i selections are on %s', (year, date) => {
    expect(seasonCalendar(year).selectionSunday).toBe(date);
  });

  test('derives the entry window and game days', () => {
    const calendar = seasonCalendar(2027);
    expect(calendar.bracketLaunchDate.toISOString()).toBe(
      '2027-03-14T23:00:00.000Z',
    );
    expect(calendar.tourneyStartDate.toISOString()).toBe(
      '2027-03-18T16:00:00.000Z',
    );
    expect(calendar.playInDates).toEqual(['2027-03-16', '2027-03-17']);
    expect(calendar.r1Dates).toEqual(['2027-03-18', '2027-03-19']);
  });

  test('an override wins over the usual pattern', () => {
    const calendar = seasonCalendar(2027, { selectionSunday: '2027-03-21' });
    expect(calendar.r1Dates[0]).toBe('2027-03-25');
  });
});

describe('bracketYear', () => {
  test.each([
    ['2027-03-14T18:59:00-04:00', 2026],
    ['2027-03-14T19:01:00-04:00', 2027],
    ['2027-12-01T12:00:00-05:00', 2027],
  ])('at %s the newest bracket is %i', (at, year) => {
    expect(bracketYear(new Date(at))).toBe(year);
  });
});

describe('refreshSeason', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  test('moves the year and dates on a running instance', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.resetModules();
    const app = await import('../src/config/app.js');

    app.refreshSeason(new Date('2027-10-31T12:00:00-04:00'));
    expect(app.thisYear).toBe(2027);
    app.refreshSeason(new Date('2027-11-01T12:00:00-04:00'));
    expect(app.thisYear).toBe(2028);
    expect(app.APP_CONFIG.tournament.currentYear).toBe(2028);
    expect(app.tourneyStartDate.getUTCFullYear()).toBe(2028);
  });
});
