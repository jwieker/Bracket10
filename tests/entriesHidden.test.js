import ejs from 'ejs';
import {
  gameView,
  getFullGrid,
  getFullGridCSV,
  renderStandings,
} from '../src/controllers/resultsController.js';
import { renderEntriesHidden } from '../src/controllers/entriesHiddenPage.js';
import { getGroupCode } from '../src/services/groupLinkService.js';
import { getPlayground } from '../src/controllers/playgroundController.js';
import { entriesHidden } from '../src/utils/entryVisibility.js';
import { thisYear, tourneyStartDate } from '../src/config/app.js';

vi.mock('../src/services/index.js', () => ({
  verifyGroupExists: vi.fn(async (name) => name),
  getAllYearsforGroup: vi.fn(async () => [2028, 2027, 2026]),
  buildGameViewData: vi.fn(async () => ({})),
  buildFullGridData: vi.fn(async () => ({
    groupData: [],
    allTeamsWithPickCounts: [],
  })),
  getEntryIdsForUserInGroup: vi.fn(async () => []),
  calculateMaxPossiblePoints: vi.fn(),
}));
vi.mock('../src/services/groupLinkService.js', () => ({
  getGroupCode: vi.fn(async () => 'abcd2345'),
}));
vi.mock('../src/services/playgroundService.js', () => ({
  buildPlaygroundData: vi.fn(async () => ({})),
}));

import { buildFullGridData, buildGameViewData } from '../src/services/index.js';
import { buildPlaygroundData } from '../src/services/playgroundService.js';

const before = new Date(tourneyStartDate.getTime() - 1000);
const after = new Date(tourneyStartDate.getTime() + 1000);

function mockRes() {
  return {
    render: vi.fn(),
    redirect: vi.fn(),
    send: vi.fn(),
    json: vi.fn(),
    set: vi.fn(),
    setHeader: vi.fn(),
    status: vi.fn().mockReturnThis(),
  };
}

const routes = [
  ['gameView', gameView, { body: { game: 'Family' } }, 200],
  [
    'getFullGrid',
    getFullGrid,
    { body: { gameName: 'Family', gameYear: String(thisYear) } },
    200,
  ],
  [
    'getFullGridCSV',
    getFullGridCSV,
    { query: { gameName: 'Family', gameYear: String(thisYear) } },
    403,
  ],
  ['getPlayground', getPlayground, { query: { group: 'Family' } }, 200],
];

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('entriesHidden', () => {
  test('hides the current year until the first round starts', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(entriesHidden(thisYear, before)).toBe(true);
    expect(entriesHidden(thisYear, after)).toBe(false);
  });

  test('never hides past years', () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(entriesHidden(thisYear - 1, before)).toBe(false);
  });

  test.each(['development', 'test'])('shows everything in %s', (env) => {
    vi.stubEnv('NODE_ENV', env);
    expect(entriesHidden(thisYear, before)).toBe(false);
  });
});

describe.each(routes)('%s', (_name, handler, request, status) => {
  const builders = [buildGameViewData, buildFullGridData, buildPlaygroundData];

  test('loads no entries before the first round', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.setSystemTime(before);
    const res = mockRes();
    await handler({ body: {}, query: {}, ...request }, res);

    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(res.render).toHaveBeenCalledWith('entriesHidden', {
      name: 'Family',
      joinUrl: null,
      pastYears: [2027, 2026],
    });
    builders.forEach((build) => expect(build).not.toHaveBeenCalled());
  });

  test('loads entries once the first round starts', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.setSystemTime(after);
    const res = mockRes();
    await handler({ body: {}, query: {}, ...request }, res);

    expect(builders.some((build) => build.mock.calls.length)).toBe(true);
  });
});

test('the notice page renders', async () => {
  const html = await ejs.renderFile('views/entriesHidden.ejs', {
    name: 'Family',
    pastYears: [2027],
    cspNonce: 'n',
    appHost: '',
    gaMeasurementId: '',
  });
  expect(html).toContain(
    'People and picks will be viewable when the first round starts.',
  );
});

describe('what the group pages hand their views', () => {
  const sharePreview = { title: 'Family pool standings' };
  const req = { session: {} };

  test('standings get the link code and the preview', async () => {
    const res = mockRes();
    await renderStandings(req, res, 'Family', thisYear, { sharePreview });

    expect(res.render).toHaveBeenCalledWith(
      'results',
      expect.objectContaining({ shareCode: 'abcd2345', sharePreview }),
    );
  });

  test('standings still render when the code lookup fails', async () => {
    getGroupCode.mockRejectedValueOnce(new Error('unavailable'));
    const res = mockRes();
    await renderStandings(req, res, 'Family', thisYear);

    expect(res.render).toHaveBeenCalledWith(
      'results',
      expect.objectContaining({ shareCode: null }),
    );
  });

  test('the hidden notice gets the preview', async () => {
    const res = mockRes();
    await renderEntriesHidden(res, 'Family', { sharePreview });

    expect(res.render).toHaveBeenCalledWith(
      'entriesHidden',
      expect.objectContaining({ sharePreview }),
    );
  });
});
