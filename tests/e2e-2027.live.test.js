// A whole 2027-format tournament in a real Firestore (emulator by default):
// 12 Opening Round games through the title game. The second team wins each
// Opening Round game, so picks have to be moved to the winner. After that the
// better seed wins and equal seeds go by region order, except that East's
// Opening Round 11 seed upsets the 6 seed in Round 1 and then loses.
//
// Every expected score was worked out by hand from the round values
// (2, 3, 5, 9, 17, 33). Every lineup follows the entry rule: pick N is seeded
// N or lower on the bracket.
//
// Year 9994 belongs to this file. Schools and regions are only read.

import {
  entryRepository,
  gameRepository,
  tourneyRepository,
} from '../src/repositories/index.js';
import { createNewBracket } from '../src/services/tourneyService.js';
import { updateTeamRecords } from '../src/services/gameService.js';
import {
  possibleRanking,
  updatePointsForAffectedEntries,
  updatePossiblePoints,
} from '../src/services/pointsService.js';
import {
  calculateMaxPossiblePoints,
  normalizeAndValidateEntryPicks,
} from '../src/services/viewService.js';
import { seedEmulatorReferenceData } from './helpers/seedEmulator.js';

const RUN_E2E =
  !!process.env.FIRESTORE_EMULATOR_HOST || process.env.LIVE_E2E === 'true';

const YEAR = 9994;
const GROUP = 'E2E-2027';

const SEEDS = [1, 16, 8, 9, 5, 12, 4, 13, 6, 11, 3, 14, 7, 10, 2, 15];
const R1_FIRST_GAME = [1, 16, 31, 46];
// Real school ids, one row per region, in SEEDS order.
const FIELD = [
  [67, 307, 33, 6, 121, 14, 58, 103, 78, 39, 23, 213, 157, 123, 46, 223],
  [116, 174, 126, 82, 1, 99, 42, 290, 41, 35, 79, 327, 17, 137, 28, 293],
  [55, 204, 8, 77, 253, 343, 13, 243, 127, 16, 52, 337, 21, 143, 10, 185],
  [73, 272, 132, 3, 15, 146, 7, 282, 47, 72, 25, 237, 63, 32, 43, 95],
];
// The 12 Opening Round slots (seeds 11, 12 and 16 in every region), each with
// the school that challenges for it.
const CHALLENGERS = [2, 4, 5, 9, 11, 12, 18, 19, 20, 22, 24, 26];
const OPENING = [11, 12, 16].flatMap((seed, i) =>
  [0, 1, 2, 3].map((region) => ({
    region,
    seed,
    original: FIELD[region][SEEDS.indexOf(seed)],
    challenger: CHALLENGERS[i * 4 + region],
  })),
);

const teams = new Map();
FIELD.forEach((ids, region) =>
  ids.forEach((id, i) => teams.set(id, { region, seed: SEEDS[i] })),
);
OPENING.forEach(({ region, seed, challenger }) =>
  teams.set(challenger, { region, seed }),
);

/** "East 1", "West 3" and so on; regions are numbered in FIELD order. */
const pick = (region, seed) =>
  FIELD[['East', 'West', 'South', 'Midwest'].indexOf(region)][
    SEEDS.indexOf(seed)
  ];

const TOP = [
  pick('East', 1),
  pick('East', 2),
  pick('West', 3),
  pick('West', 4),
  pick('South', 5),
  pick('South', 6),
  pick('Midwest', 7),
  pick('Midwest', 8),
];
const ENTRIES = [
  { id: 999981, picks: [...TOP, pick('West', 9), pick('West', 10)] },
  // Two picks are Opening Round slots.
  { id: 999982, picks: [...TOP, pick('East', 11), pick('South', 16)] },
  {
    id: 999983,
    picks: [1, 4, 5, 6, 8, 9, 11, 12, 13, 16].map((s) => pick('East', s)),
  },
];

// [scored, still available] for each entry, in ENTRIES order.
const START = [
  [0, 193],
  [0, 193],
  [0, 88],
];
const AFTER_ROUND = [
  [
    [16, 167],
    [18, 170],
    [10, 78],
  ],
  [
    [28, 88],
    [30, 88],
    [16, 64],
  ],
  [
    [38, 59],
    [40, 59],
    [21, 59],
  ],
  [
    [47, 50],
    [49, 50],
    [30, 50],
  ],
  [
    [64, 33],
    [66, 33],
    [47, 33],
  ],
  [
    [97, 0],
    [99, 0],
    [80, 0],
  ],
];

async function scores() {
  const entries = await Promise.all(
    ENTRIES.map(({ id }) => gameRepository.getEntryById(id, YEAR)),
  );
  return entries.map((e) => [
    e.totalPoints ?? 0,
    e.possPoints - (e.totalPoints ?? 0),
  ]);
}

async function unplayed(round) {
  const games = await gameRepository.getActiveAndFutureGames(YEAR);
  return games.filter((g) => g.round === round);
}

const chalk = (a, b) => {
  const [x, y] = [teams.get(a), teams.get(b)];
  return (x.seed - y.seed || x.region - y.region) < 0 ? a : b;
};

/** Records each result of a round and rescores, as the ESPN poll does. */
async function playRound(round, choose) {
  for (const game of await unplayed(round)) {
    const winner = choose(game.team1ID, game.team2ID);
    const loser = winner === game.team1ID ? game.team2ID : game.team1ID;
    await updateTeamRecords(
      winner,
      loser,
      round,
      game.gameID,
      game.nextGameID,
      game.nextGameSpot,
      YEAR,
    );
    await updatePointsForAffectedEntries(YEAR, [winner, loser]);
  }
}

// Removes only what this file writes, all of it under its own reserved year.
async function removeTournament() {
  for (const { id } of ENTRIES) {
    if (await gameRepository.getEntryById(id, YEAR)) {
      await entryRepository.deleteEntry(id, YEAR);
      await entryRepository.purgeEntry(id, YEAR);
    }
  }
  await tourneyRepository.deleteGamesByYear(YEAR);
  await tourneyRepository.deleteSchoolRecordsByYear(YEAR);
  await tourneyRepository.deleteRegionsByYear(YEAR);
  await tourneyRepository.deleteTournamentDoc(YEAR);
}

describe.skipIf(!RUN_E2E)(
  'E2E 2027 — 12 Opening Round games to champion',
  () => {
    beforeAll(async () => {
      await seedEmulatorReferenceData();
      await removeTournament(); // left over from a run that crashed

      const gamesData = [];
      const openingData = [];
      FIELD.forEach((ids, region) => {
        ids.forEach((id, i) => {
          const gameID = R1_FIRST_GAME[region] + Math.floor(i / 2);
          const slot = OPENING.find((o) => o.original === id);
          gamesData.push(
            `${region + 1}-${gameID}-${SEEDS[i]}-${slot ? '' : id}`,
          );
          if (slot) {
            openingData.push({
              team1ID: id,
              team2ID: slot.challenger,
              seed: slot.seed,
              nextGameID: gameID,
              nextGameSpot: (i % 2) + 1,
            });
          }
        });
      });
      await createNewBracket(gamesData, YEAR, [1, 2, 3, 4], openingData);
    }, 120000);

    afterAll(removeTournament, 120000);

    it('refuses lineups that break the seed rule', async () => {
      const regions = ['East', 'West', 'South', 'Midwest'];
      const fourOnes = [
        ...regions.map((r) => pick(r, 1)),
        ...[5, 6, 7, 8, 9, 10].map((s) => pick('East', s)),
      ];
      await expect(
        normalizeAndValidateEntryPicks(fourOnes, YEAR, GROUP),
      ).rejects.toThrow('only one 1 seed');

      // One change from a legal lineup: the 10 seed becomes a second 9.
      const twoNines = [...TOP, pick('West', 9), pick('East', 9)];
      await expect(
        normalizeAndValidateEntryPicks(twoNines, YEAR, GROUP),
      ).rejects.toThrow('at most 9 teams');
    });

    it('registers entries with the right maximum', async () => {
      for (const { id, picks } of ENTRIES) {
        const stored = await normalizeAndValidateEntryPicks(picks, YEAR, GROUP);
        await entryRepository.createEntry(
          id,
          `e2e2027-${id}@example.com`,
          `E2E-2027 ${id}`,
          stored,
          GROUP,
          'E2E-2027',
          new Date(),
          YEAR,
          await calculateMaxPossiblePoints(stored, YEAR),
        );
      }
      expect(await scores()).toEqual(START);
    });

    it('scores nothing in the Opening Round and moves picks to the winners', async () => {
      expect(await unplayed(0)).toHaveLength(12);
      await playRound(0, (_original, challenger) => challenger);
      expect(await scores()).toEqual(START);

      const { picks } = await gameRepository.getEntryById(999982, YEAR);
      const winners = [
        [0, 11],
        [2, 16],
      ].map(
        ([region, seed]) =>
          OPENING.find((o) => o.region === region && o.seed === seed)
            .challenger,
      );
      expect(picks).toEqual([...TOP, ...winners]);
    });

    it('has the right scores after every round to the title', async () => {
      for (const [i, expected] of AFTER_ROUND.entries()) {
        const upset = OPENING.find(
          (o) => o.region === 0 && o.seed === 11,
        ).challenger;
        await playRound(i + 1, (a, b) =>
          i === 0 && [a, b].includes(upset) ? upset : chalk(a, b),
        );
        expect(await scores(), `after round ${i + 1}`).toEqual(expected);
      }
    }, 120000);

    it('gets the same answer from a full recalculation and the standings', async () => {
      await entryRepository.updateMultipleEntryPoints(
        ENTRIES.map(({ id }) => ({ entryID: id, points: 0, possPoints: 0 })),
        YEAR,
      );
      await updatePossiblePoints(YEAR);
      expect(await scores()).toEqual(AFTER_ROUND.at(-1));

      const standings = await possibleRanking(YEAR, GROUP);
      expect(standings.map((e) => [Number(e.id), e.highestPlace])).toEqual([
        [999982, 1],
        [999981, 2],
        [999983, 3],
      ]);
    });
  },
);
