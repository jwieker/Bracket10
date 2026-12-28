// Builds a full tournament in the fake Firestore and plays it, using the same
// service calls production uses. Team names are "<Region> <seed>", so expected
// scores can be checked by hand. See docs/development/scoring-tests.md.
import { db, resetDb } from './fakeFirestore.js';
import { clearAllCache } from '../../src/utils/cacheUtils.js';
import {
  entryRepository,
  gameRepository,
} from '../../src/repositories/index.js';
import { createNewBracket } from '../../src/services/tourneyService.js';
import { updateTeamRecords } from '../../src/services/gameService.js';
import { updatePointsForAffectedEntries } from '../../src/services/pointsService.js';
import {
  calculateMaxPossiblePoints,
  normalizeFirstFourPicks,
} from '../../src/services/viewService.js';

// The first 76-team season. Only ever written to the in-memory database.
export const YEAR = 2027;
export const GROUP = 'Scoring';
export const REGIONS = ['East', 'West', 'South', 'Midwest'];

const SEED_PAIRS = [
  [1, 16],
  [8, 9],
  [5, 12],
  [4, 13],
  [6, 11],
  [3, 14],
  [7, 10],
  [2, 15],
];
const R1_FIRST_GAME = [1, 16, 31, 46];

// Which slots are fed by an Opening Round game, for each field size.
const slots = (regions, seed) => regions.map((region) => `${region} ${seed}`);
export const OPENING_ROUND = {
  0: [],
  4: [...slots(['East', 'West'], 11), ...slots(['South', 'Midwest'], 16)],
  8: [...slots(REGIONS, 11), ...slots(REGIONS, 16)],
  12: [...slots(REGIONS, 11), ...slots(REGIONS, 12), ...slots(REGIONS, 16)],
  16: [11, 12, 15, 16].flatMap((seed) => slots(REGIONS, seed)),
};

function parseName(name) {
  const [region, seed, challenger] = name.split(' ');
  return {
    region: REGIONS.indexOf(region) + 1,
    seed: Number(seed),
    challenger,
  };
}

/** "East 1" -> 101. The second Opening Round team, "East 16 B", -> 166. */
export function sid(name) {
  const { region, seed, challenger } = parseName(name);
  return region * 100 + seed + (challenger ? 50 : 0);
}

export const regionOf = (teamSID) => Math.floor(teamSID / 100);
export const seedOf = (teamSID) => (teamSID % 100) % 50;

/** The better seed wins; equal seeds go East, West, South, Midwest. */
export function chalk(a, b) {
  const diff = seedOf(a) - seedOf(b) || regionOf(a) - regionOf(b);
  return diff < 0 ? a : b;
}

async function seedReferenceData(teams) {
  await Promise.all([
    ...teams.map((name) =>
      db
        .collection('school')
        .doc(String(sid(name)))
        .set({ sid: sid(name), name, nameNick: name }),
    ),
    ...[...REGIONS, 'Final Four', 'Championship'].map((regionName, i) =>
      db
        .collection('regionID')
        .doc(String(i + 1))
        .set({ regionID: i + 1, regionName }),
    ),
  ]);
}

export async function createTournament({ openingRoundGames = 0 } = {}) {
  resetDb();
  clearAllCache();
  const playIns = OPENING_ROUND[openingRoundGames];
  const names = REGIONS.flatMap((r) =>
    SEED_PAIRS.flat().map((s) => `${r} ${s}`),
  );
  await seedReferenceData([...names, ...playIns.map((n) => `${n} B`)]);

  const gamesData = [];
  const openingData = [];
  REGIONS.forEach((region, r) => {
    SEED_PAIRS.forEach((pair, p) => {
      const gameID = R1_FIRST_GAME[r] + p;
      pair.forEach((seed, slot) => {
        const name = `${region} ${seed}`;
        const fedByOpeningRound = playIns.includes(name);
        gamesData.push(
          `${r + 1}-${gameID}-${seed}-${fedByOpeningRound ? '' : sid(name)}`,
        );
        if (fedByOpeningRound) {
          openingData.push({
            team1ID: sid(name),
            team2ID: sid(`${name} B`),
            seed,
            nextGameID: gameID,
            nextGameSpot: slot + 1,
          });
        }
      });
    });
  });
  await createNewBracket(gamesData, YEAR, [1, 2, 3, 4], openingData);
}

// The entry rule the registration form applies: pick number N may only be a
// team seeded N or lower on the bracket (a bigger seed number). Checked here to
// keep the tests to lineups a player can enter.
function assertLegalLineup(teamNames) {
  const seeds = teamNames
    .map((name) => seedOf(sid(name)))
    .sort((a, b) => a - b);
  const legal =
    new Set(teamNames).size === 10 && seeds.every((seed, i) => seed >= i + 1);
  if (!legal) throw new Error(`Illegal lineup, seeds ${seeds.join(', ')}`);
}

/** Registers a lineup the way the site does: normalized picks, stored max. */
export async function register(id, teamNames) {
  assertLegalLineup(teamNames);
  const picks = await normalizeFirstFourPicks(teamNames.map(sid), YEAR);
  const max = await calculateMaxPossiblePoints(picks, YEAR);
  await entryRepository.createEntry(
    id,
    `entry${id}@example.com`,
    `Entry ${id}`,
    picks,
    GROUP,
    `Person ${id}`,
    '2027-03-15T00:00:00Z',
    YEAR,
    max,
  );
}

export async function score(id) {
  const entry = await gameRepository.getEntryById(id, YEAR);
  const current = entry.totalPoints ?? 0;
  return {
    current,
    remaining: entry.possPoints - current,
    max: entry.possPoints,
  };
}

export const picksOf = async (id) =>
  (await gameRepository.getEntryById(id, YEAR)).picks;

/** Records one result and rescores the affected entries, as the poll does. */
export async function playGame(game, winner) {
  const loser = winner === game.team1ID ? game.team2ID : game.team1ID;
  await updateTeamRecords(
    winner,
    loser,
    game.round,
    game.gameID,
    game.nextGameID,
    game.nextGameSpot,
    YEAR,
  );
  await updatePointsForAffectedEntries(YEAR, [winner, loser]);
}

export async function unplayedGames(round) {
  const games = await gameRepository.getActiveAndFutureGames(YEAR);
  return games.filter((g) => g.round === round);
}

/** Plays every game of a round; `choose(team1, team2)` returns the winner. */
export async function playRound(round, choose = chalk) {
  for (const game of await unplayedGames(round)) {
    await playGame(game, choose(game.team1ID, game.team2ID));
  }
}
