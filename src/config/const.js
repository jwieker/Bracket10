// The play-in games were the First Four through 2026.
export const openingRoundName = (year) =>
  Number(year) >= 2027 ? 'Opening Round' : 'First Four';

export const TOURNAMENT_ROUNDS = {
  0: {
    roundPoints: 0,
    points: 0,
    loserPoints: 0,
    wins: 0,
    name: 'Opening Round',
  },
  1: {
    roundPoints: 2,
    points: 2,
    loserPoints: 0,
    wins: 1,
    name: 'First Round',
  },
  2: {
    roundPoints: 3,
    points: 5,
    loserPoints: 2,
    wins: 2,
    name: 'Second Round',
  },
  3: { roundPoints: 5, points: 10, loserPoints: 5, wins: 3, name: 'Sweet 16' },
  4: { roundPoints: 9, points: 19, loserPoints: 10, wins: 4, name: 'Elite 8' },
  5: {
    roundPoints: 17,
    points: 36,
    loserPoints: 19,
    wins: 5,
    name: 'Final Four',
  },
  6: {
    roundPoints: 33,
    points: 69,
    loserPoints: 36,
    wins: 6,
    name: 'Championship',
  },
};

/**
 * Per-round win values indexed by round-1 (index 0 = Round 1 points, etc.).
 * Round 0 (First Four) is excluded: team gameStatus arrays never record FF
 * games, so gameStatus[i] always corresponds to the round-(i+1) result.
 */
export function getRoundPointsArray() {
  return Object.entries(TOURNAMENT_ROUNDS)
    .filter(([round]) => Number(round) > 0)
    .map(([, r]) => r.roundPoints);
}

// How long live tournament data stays cached. A change drops it sooner (see the
// cache section of hierarchicalRepository.js).
export const LIVE_CACHE_SECONDS = 3600;
