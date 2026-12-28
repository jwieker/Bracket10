import { describe, it, expect, vi } from 'vitest';

vi.mock('../src/config/firestore.js', async () => {
  const { db } = await import('./helpers/fakeFirestore.js');
  return { db };
});

import {
  GROUP,
  YEAR,
  chalk,
  createTournament,
  picksOf,
  playGame,
  playRound,
  register,
  score,
  sid,
  unplayedGames,
} from './helpers/tournamentSim.js';
import {
  possibleRanking,
  updatePossiblePoints,
} from '../src/services/pointsService.js';
import { entryRepository } from '../src/repositories/index.js';

// Every expected number here was worked out by hand from the round values
// (2, 3, 5, 9, 17, 33). The working is in docs/development/scoring-tests.md.

// Every lineup follows the site's rule: pick number N is seeded N or lower on
// the bracket (register() enforces it).

// Ten picks that never have to eliminate each other early: 193.
const BEST = [
  'East 1',
  'East 2',
  'West 3',
  'West 4',
  'South 5',
  'South 6',
  'Midwest 7',
  'Midwest 8',
  'West 9',
  'West 10',
];
// Also 193, with two picks that are Opening Round slots in a 4, 8, 12 or 16
// game field.
const BEST_WITH_OPENING_PICKS = [...BEST.slice(0, 8), 'East 11', 'South 16'];
const ALL_EAST = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11].map((s) => `East ${s}`);
const LONG_SHOTS = [
  'East 16',
  'West 16',
  'South 16',
  'Midwest 16',
  'East 15',
  'West 15',
  'South 15',
  'Midwest 15',
  'East 14',
  'West 14',
];

const at = (current, remaining) => ({
  current,
  remaining,
  max: current + remaining,
});

describe('maximum possible score', () => {
  it.each([
    ['the best lineup', BEST, 193],
    ['all ten picks in one region', ALL_EAST, 88],
    ['ten long shots that never collide', LONG_SHOTS, 193],
    [
      'two picks that meet in the first game',
      [...BEST.slice(0, 9), 'East 15'],
      188,
    ],
  ])('%s', async (_name, picks, max) => {
    await createTournament();
    await register(1, picks);
    expect(await score(1)).toEqual(at(0, max));
  });

  it('is actually reachable if every pick keeps winning', async () => {
    await createTournament({ openingRoundGames: 12 });
    await register(1, BEST);
    const picked = BEST.map(sid);
    const picksWin = (a, b) => {
      const mine = [a, b].filter((team) => picked.includes(team));
      return mine.length === 1 ? mine[0] : chalk(a, b);
    };
    for (let round = 0; round <= 6; round++) await playRound(round, picksWin);
    expect(await score(1)).toEqual(at(193, 0));
  });
});

describe('picking an Opening Round slot', () => {
  const lineup = (team) => [
    ...BEST_WITH_OPENING_PICKS.slice(0, 8),
    team,
    'South 16',
  ];
  const secondWins = (_a, b) => b;

  it('stores either team as the same slot until the game is played', async () => {
    await createTournament({ openingRoundGames: 12 });
    await register(1, lineup('East 11 B'));
    expect(await picksOf(1)).toContain(sid('East 11'));
    await playRound(0, secondWins);
    expect(await picksOf(1)).toContain(sid('East 11 B'));
  });

  it('gives the winner to someone who picks the loser afterwards', async () => {
    await createTournament({ openingRoundGames: 12 });
    await playRound(0, secondWins);
    await register(1, lineup('East 11'));
    expect(await picksOf(1)).toContain(sid('East 11 B'));
    expect(await score(1)).toEqual(at(0, 193));
  });
});

describe.each([0, 4, 8, 12, 16])('%i Opening Round games', (count) => {
  const challengerWins = (_a, b) => b;
  const originalWins = (a) => a;

  it('does not change the maximum', async () => {
    await createTournament({ openingRoundGames: count });
    expect(await unplayedGames(0)).toHaveLength(count);
    await register(1, BEST_WITH_OPENING_PICKS);
    await register(2, ALL_EAST);
    expect(await score(1)).toEqual(at(0, 193));
    expect(await score(2)).toEqual(at(0, 88));
  });

  it.each([
    ['the second team', challengerWins],
    ['the first team', originalWins],
  ])('scores nothing when %s wins each one', async (_name, choose) => {
    await createTournament({ openingRoundGames: count });
    await register(1, BEST_WITH_OPENING_PICKS);
    await playRound(0, choose);
    expect(await score(1)).toEqual(at(0, 193));
  });

  it('gives the pick the winner, who then scores normally', async () => {
    await createTournament({ openingRoundGames: count });
    await register(1, BEST_WITH_OPENING_PICKS);
    await playRound(0, challengerWins);
    const winner = sid(count ? 'East 11 B' : 'East 11');
    expect(await picksOf(1)).toContain(winner);

    const game = (await unplayedGames(1)).find((g) => g.team2ID === winner);
    await playGame(game, winner);
    expect(await score(1)).toEqual(at(2, 191));
  });
});

// Better seed always wins. Rows: points scored, points still available.
describe.each([0, 12])('midway, %i Opening Round games', (count) => {
  it.each([
    [
      'best lineup',
      BEST,
      [at(16, 167), at(28, 88), at(38, 59), at(47, 50), at(64, 33), at(97, 0)],
    ],
    [
      'all East',
      ALL_EAST,
      [at(10, 78), at(16, 64), at(21, 59), at(30, 50), at(47, 33), at(80, 0)],
    ],
    ['long shots', LONG_SHOTS, Array(6).fill(at(0, 0))],
  ])('%s after each round', async (_name, picks, afterRound) => {
    await createTournament({ openingRoundGames: count });
    await register(1, picks);
    await playRound(0);
    for (const [i, expected] of afterRound.entries()) {
      await playRound(i + 1);
      expect(await score(1), `after round ${i + 1}`).toEqual(expected);
    }
  });
});

describe('midway with an upset', () => {
  it('lowers the maximum only by games no other pick can win', async () => {
    await createTournament({ openingRoundGames: 12 });
    await register(1, BEST);
    await playRound(0);
    await playRound(1, (a, b) => (a === sid('East 1') ? b : chalk(a, b)));
    expect(await score(1)).toEqual(at(14, 159));
  });
});

describe('the three ways of scoring agree', () => {
  it('live update, full recalculation and standings page', async () => {
    await createTournament({ openingRoundGames: 12 });
    await register(1, BEST);
    await register(2, ALL_EAST);
    for (let round = 0; round <= 3; round++) await playRound(round);
    const live = [await score(1), await score(2)];
    expect(live).toEqual([at(38, 59), at(21, 59)]);

    // Wipe the stored scores so the recalculation has to write them again.
    await entryRepository.updateMultipleEntryPoints(
      [1, 2].map((entryID) => ({ entryID, points: 0, possPoints: 0 })),
      YEAR,
    );
    await updatePossiblePoints(YEAR);
    expect([await score(1), await score(2)]).toEqual(live);

    const standings = await possibleRanking(YEAR, GROUP);
    expect(standings.map((e) => [e.points, e.maxPoints])).toEqual([
      [38, 97],
      [21, 80],
    ]);
  });
});
