import ejs from 'ejs';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, it, expect } from 'vitest';
import { pageExtras } from '../src/utils/pageExtras.js';
import { safeJsonForScript } from '../src/utils/htmlSafe.js';

const root = `${mkdtempSync(path.join(tmpdir(), 'extras-'))}/`;
afterAll(() => rmSync(root, { recursive: true, force: true }));

const render = (resultsExtras) =>
  ejs.renderFile(path.join(import.meta.dirname, '../views/results.ejs'), {
    name: 'Default',
    groupData: [],
    gameData: [],
    teamData: [],
    regions: [],
    availableYears: [],
    currentYear: 2026,
    requestedYear: 2026,
    myEntryIds: [],
    cspNonce: 'n',
    appHost: '',
    gaMeasurementId: '',
    safeJson: safeJsonForScript,
    resultsExtras,
  });

describe('optional page files', () => {
  it('is empty when the folder is missing', () => {
    expect(pageExtras('results', root)).toEqual({ styles: [], scripts: [] });
  });

  it('lists the stylesheets and scripts, and the page loads them', async () => {
    mkdirSync(`${root}private/results`, { recursive: true });
    for (const name of ['b.js', 'a.css', 'notes.txt']) {
      writeFileSync(`${root}private/results/${name}`, '');
    }
    const extras = pageExtras('results', root);

    expect(extras).toEqual({
      styles: ['/private/results/a.css'],
      scripts: ['/private/results/b.js'],
    });
    const html = await render(extras);
    expect(html).toContain('href="/private/results/a.css"');
    expect(html).toContain(
      '<script nonce="n" src="/private/results/b.js" defer>',
    );
  });

  it('adds nothing to the page without them', async () => {
    expect(await render(undefined)).not.toContain('/private/');
  });
});
