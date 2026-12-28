import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';
import { vi } from 'vitest';
import { index } from '../src/controllers/indexController.js';
import { openingRoundName } from '../src/config/const.js';
import { scoring } from '../src/controllers/scoringController.js';

vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), performance: vi.fn(), error: vi.fn() },
}));

const render = async (view, data = {}) => {
  const html = await ejs.renderFile(
    fileURLToPath(new URL(`../views/${view}.ejs`, import.meta.url)),
    { gaMeasurementId: '', cspNonce: 'test-nonce', ...data },
  );
  return html.replace(/\s+/g, ' ');
};

describe('public page wording', () => {
  test('scoring page says 36 points takes a Final Four win', async () => {
    const res = { render: vi.fn() };
    await scoring({ query: {} }, res, vi.fn());
    const html = await render('scoring', res.render.mock.calls[0][1]);
    expect(html).toContain('reaching the title game (36 pts)');
    expect(html).toContain('by winning that round');
  });

  test('used confirmation link does not ask the player to enter again', async () => {
    const html = await render('confirmExpired');
    expect(html).toContain('Your picks were saved when you submitted.');
    expect(html).not.toContain('submit your entry again');
  });

  test('entry lookup does not promise an automatic confirmation email', async () => {
    const html = await render('myEntryLookup', {
      error: null,
      entryId: '',
      year: 2026,
      currentYear: 2026,
    });
    expect(html).toContain('if you got one');
    expect(html).not.toContain('confirmation email');
  });
});

describe('home page wording', () => {
  const home = async (layout) => {
    const res = { render: vi.fn() };
    await index({ query: { preview: layout }, path: '/' }, res, vi.fn());
    return render('index', { ...res.render.mock.calls[0][1], appHost: '' });
  };

  test('registration asks players to enter picks, not create a bracket', async () => {
    const html = await home('registration');
    expect(html).toContain('>Enter your picks<');
    expect(html).toContain('>Start picking<');
    expect(html).toContain(
      'You can change picks until the first game of the first round',
    );
    expect(html).toContain('You pick 10 teams, not every game.');
    expect(html).toContain('>Past Brackets<');
    expect(html).not.toContain('Create Bracket');
  });

  test('coming soon says when picks open', async () => {
    const html = await home('comingsoon');
    expect(html).toMatch(/\d{4} picks open \w+day, \w+ \d+\./);
  });
});

test('rules pop-up words trading down and scoring plainly', async () => {
  const html = await render('partials/rulesModal');
  expect(html).toContain(
    'You may trade down, skip a seed and take an extra team',
  );
  expect(html).toContain('You score every time one of your teams wins');
  expect(html).toContain('points nearly double each round?');
});

test('full grid offers the spreadsheet as a download', async () => {
  const html = await render('fullGrid', {
    groupName: 'Test',
    gameYear: 2026,
    groupData: [],
    allTeams: [],
  });
  expect(html).toContain('>Download Spreadsheet<');
});

test('install banner and app description use the new wording', async () => {
  const html = await render('partials/header');
  expect(html).toContain('>Install</button>');
  expect(html).not.toContain('>Download</button>');
  const manifest = JSON.parse(
    readFileSync(new URL('../public/manifest.json', import.meta.url), 'utf8'),
  );
  expect(manifest.description).toBe(
    'Pick ten teams, one from each seed line. Score every time one of them wins.',
  );
});

test('admin rankings page heading reads naturally', async () => {
  const html = await render('possibleRanking', { rankingResults: [] });
  expect(html).toContain('Highest Possible Rankings');
});

test('play-in games are the Opening Round from 2027 only', async () => {
  expect(openingRoundName(2026)).toBe('First Four');
  expect(openingRoundName(2027)).toBe('Opening Round');
  const html = await render('partials/rulesModal');
  expect(html).toContain('Opening Round (12 games): 0 Points');
  expect(html).not.toContain('First 4');
});
