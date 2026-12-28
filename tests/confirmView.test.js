import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ejs from 'ejs';

const view = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../views/confirm.ejs',
);

const render = (locals) =>
  ejs.renderFile(view, {
    name: 'Alex',
    team: 'Dukes',
    groupName: 'Family',
    picksNames: ['Duke'],
    cspNonce: 'n',
    gaMeasurementId: '',
    ...locals,
  });

const EMAIL_LINE = 'You should get an email shortly';

describe('confirm.ejs', () => {
  test('mentions the email when one was sent', async () => {
    expect(await render({ emailSent: true })).toContain(EMAIL_LINE);
  });

  // Edits, admin saves and skipped or failed sends.
  test.each([{}, { emailSent: false }])(
    'says nothing about email for %o',
    async (locals) => {
      const html = await render(locals);
      expect(html).not.toContain(EMAIL_LINE);
      expect(html).toContain('reach out to your group admin');
    },
  );
});
