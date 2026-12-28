import fs from 'node:fs';
import ejs from 'ejs';
import { safeJsonForScript } from '../src/utils/htmlSafe.js';

// The admin payment boxes show only for entries in the configured payment
// group, which the controller passes as `name`.
function renderEditEntry(overrides) {
  const template = fs.readFileSync('views/editEntry.ejs', 'utf-8');
  return ejs.render(
    template,
    {
      teamData: [],
      gameData: [],
      name: 'House',
      entryData: { id: 1, groups: ['House'], picks: [] },
      regions: [],
      year: 2027,
      availableGroups: ['House'],
      fromAdmin: true,
      csrfToken: 'test-csrf',
      cspNonce: 'test-nonce',
      gaMeasurementId: '',
      enableRegistration: true,
      userEmail: undefined,
      siteAdmin: true,
      safeJson: safeJsonForScript,
      ...overrides,
    },
    { filename: 'views/editEntry.ejs' },
  );
}

const PAYMENT = 'name="paymentSectionRendered"';

describe('editEntry.ejs payment tracking', () => {
  test('shows for an entry in the payment group', () => {
    expect(renderEditEntry()).toContain(PAYMENT);
  });

  test.each([
    ['another group', { entryData: { id: 1, groups: ['Other'], picks: [] } }],
    ['someone who is not an admin', { fromAdmin: false }],
  ])('is left out for %s', (_label, overrides) => {
    expect(renderEditEntry(overrides)).not.toContain(PAYMENT);
  });
});
