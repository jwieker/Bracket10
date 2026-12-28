import ejs from 'ejs';
import {
  joinGroup,
  viewGroup,
  adminGroupLinksPage,
} from '../src/controllers/groupLinkController.js';
import { findGroupByCode } from '../src/services/groupLinkService.js';
import {
  thisYear,
  bracketLaunchDate,
  tourneyStartDate,
} from '../src/config/app.js';

vi.mock('../src/repositories/index.js', () => ({
  viewRepository: {
    findGroupNameByCode: vi.fn(async (code) =>
      code === 'abcd2345' ? 'Family' : null,
    ),
    listGroupCodes: vi.fn(async () => [{ name: 'Family', code: 'abcd2345' }]),
  },
}));
vi.mock('../src/controllers/registrationController.js', () => ({
  renderRegistration: vi.fn(),
}));
vi.mock('../src/controllers/resultsController.js', () => ({
  renderStandings: vi.fn(),
}));
vi.mock('../src/controllers/entriesHiddenPage.js', () => ({
  renderEntriesHidden: vi.fn(),
}));

import { viewRepository } from '../src/repositories/index.js';
import { renderRegistration } from '../src/controllers/registrationController.js';
import { renderStandings } from '../src/controllers/resultsController.js';
import { renderEntriesHidden } from '../src/controllers/entriesHiddenPage.js';

const request = () => ({
  params: { code: 'abcd2345' },
  body: {},
  query: {},
  protocol: 'http',
  get: () => 'localhost',
});
const response = () => ({
  redirect: vi.fn(),
  render: vi.fn(),
  set: vi.fn(),
  json: vi.fn(),
  status: vi.fn().mockReturnThis(),
});

const preview = {
  title: 'Family pool standings',
  url: 'http://localhost/g/abcd2345',
  image: 'http://localhost/logo.png',
};

const beforeSelection = new Date(bracketLaunchDate.getTime() - 1000);
const signUp = new Date(bracketLaunchDate.getTime() + 1000);
const playing = new Date(tourneyStartDate.getTime() + 1000);

async function visit(handler, when) {
  vi.setSystemTime(when);
  const req = request();
  const res = response();
  await handler(req, res);
  return { req, res };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.stubEnv('NODE_ENV', 'production');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe('join link', () => {
  test('opens sign-up while registration is open', async () => {
    const { req, res } = await visit(joinGroup, signUp);
    expect(renderRegistration).toHaveBeenCalledWith(req, res, 'Family', {
      sharePreview: {
        title: 'Join the Family pool',
        url: 'http://localhost/g/abcd2345/join',
        image: 'http://localhost/logo.png',
      },
    });
  });

  test.each([beforeSelection, playing])(
    'goes to the view link otherwise (%s)',
    async (when) => {
      const { res } = await visit(joinGroup, when);
      expect(res.redirect).toHaveBeenCalledWith('/g/abcd2345');
      expect(renderRegistration).not.toHaveBeenCalled();
    },
  );
});

describe('view link', () => {
  test('shows the notice with a join link during sign-up', async () => {
    const { res } = await visit(viewGroup, signUp);
    expect(renderEntriesHidden).toHaveBeenCalledWith(res, 'Family', {
      joinUrl: '/g/abcd2345/join',
      sharePreview: preview,
    });
    expect(renderStandings).not.toHaveBeenCalled();
  });

  test('shows the standings once play starts', async () => {
    const { req, res } = await visit(viewGroup, playing);
    expect(renderStandings).toHaveBeenCalledWith(req, res, 'Family', thisYear, {
      picksOpenLabel: null,
      sharePreview: preview,
    });
  });

  test('shows last year before the bracket is announced', async () => {
    const { req, res } = await visit(viewGroup, beforeSelection);
    expect(renderStandings).toHaveBeenCalledWith(
      req,
      res,
      'Family',
      thisYear - 1,
      { picksOpenLabel: expect.any(String), sharePreview: preview },
    );
  });
});

describe('codes', () => {
  test('an unknown code goes to the home page error', async () => {
    const req = { ...request(), params: { code: 'zzzz9999' } };
    const res = response();
    await viewGroup(req, res);
    expect(res.redirect).toHaveBeenCalledWith(
      expect.stringContaining('linkError=true'),
    );
  });

  test('a retyped code may be capitalized', async () => {
    expect(await findGroupByCode('ABCD2345')).toBe('Family');
  });

  test('a malformed code is rejected without a lookup', async () => {
    expect(await findGroupByCode('Family')).toBeNull();
    expect(viewRepository.findGroupNameByCode).not.toHaveBeenCalled();
  });
});

test('the admin page lists both links for each group', async () => {
  const res = response();
  await adminGroupLinksPage(request(), res);
  const [view, locals] = res.render.mock.calls[0];
  const html = await ejs.renderFile(`views/${view}.ejs`, {
    ...locals,
    cspNonce: 'n',
  });

  expect(html).toContain('value="http://localhost/g/abcd2345/join"');
  expect(html).toContain('value="http://localhost/g/abcd2345"');
});

test('copy links use APP_HOST when it is set', async () => {
  vi.stubEnv('APP_HOST', 'pool.example');
  const res = response();
  await adminGroupLinksPage(request(), res);

  expect(res.render.mock.calls[0][1].groups[0].viewUrl).toBe(
    'https://pool.example/g/abcd2345',
  );
});

const page = (view, locals) =>
  ejs.renderFile(`views/${view}.ejs`, {
    name: 'Family',
    cspNonce: 'n',
    appHost: '',
    gaMeasurementId: '',
    safeJson: JSON.stringify,
    ...locals,
  });

test('the hidden notice offers to join when given a link', async () => {
  const html = await page('entriesHidden', {
    pastYears: [],
    joinUrl: '/g/abcd2345/join',
  });
  expect(html).toContain('href="/g/abcd2345/join"');
});

test('a shared link previews with its title and picture', async () => {
  const html = await page('entriesHidden', {
    pastYears: [],
    sharePreview: { ...preview, title: '"Quoted" <pool>' },
  });
  expect(html).toContain(`<meta property="og:url" content="${preview.url}">`);
  expect(html).toContain(
    `<meta property="og:image" content="${preview.image}">`,
  );
  expect(html).not.toContain('"Quoted" <pool>');
});

test('pages that are not group links carry no preview tags', async () => {
  const html = await page('entriesHidden', { pastYears: [] });
  expect(html).not.toContain('og:');
});

const standings = (locals) =>
  page('results', {
    groupData: [],
    gameData: [],
    teamData: [],
    currentYear: 2027,
    requestedYear: 2027,
    availableYears: [],
    regions: [],
    conferenceStats: {},
    myEntryIds: [],
    ...locals,
  });

test('the standings say when new picks open', async () => {
  const html = await standings({ picksOpenLabel: 'Sunday, March 14' });
  expect(html).toContain('New picks open Sunday, March 14.');
});

test('the standings have a share button for the view link', async () => {
  const html = await standings({ shareCode: 'abcd2345' });
  expect(html).toContain('data-path="/g/abcd2345"');
  expect(html).toContain('src="/js/shareLink.js"');
});

test('the share button is left out without a link code', async () => {
  const html = await standings({ shareCode: null });
  expect(html).not.toContain('id="shareBtn"');
});
