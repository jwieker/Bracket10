import ejs from 'ejs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { safeJsonForScript } from '../src/utils/htmlSafe.js';

const view = path.join(import.meta.dirname, '../views/results.ejs');

function render(entryCount) {
  const groupData = Array.from({ length: entryCount }, (_, i) => ({
    id: 100 + i,
    person: `Person ${i}`,
    teamName: `Team ${i}`,
    rank: i + 1,
    pickNames: [],
  }));
  return ejs.renderFile(view, {
    name: 'Default',
    groupData,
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
  });
}

const count = (html, text) => html.split(text).length - 1;

describe('standings picks popup', () => {
  it('has one popup and one bracket however many entries there are', async () => {
    const html = await render(25);

    expect(count(html, 'id="picksModal"')).toBe(1);
    // The border lives on the box that stays when the contents are swapped.
    expect(html).toContain(
      '<div class="modal-content border border-dark border-2"></div>',
    );
    expect(count(html, 'class="container-fluid bracket-wrapper"')).toBe(1);
  });

  it('tells the popup which entry each name opens', async () => {
    const html = await render(3);

    // The table name plus the two tappable parts of the phone card.
    expect(count(html, 'data-entry-id="101"')).toBe(3);
  });
});
