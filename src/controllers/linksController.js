import { bracketYear } from '../config/season.js';

const DAY = 24 * 60 * 60 * 1000;

// NCAA's page for a year appears once that year's bracket is announced.
export function printableBracket(req, res) {
  res.redirect(
    `https://www.ncaa.com/brackets/print/basketball-men/d1/${bracketYear()}`,
  );
}

export function securityPolicy(req, res) {
  res.redirect('https://github.com/jwieker/bracket10/blob/main/SECURITY.md');
}

// Served rather than static so `Expires` never goes stale.
export function securityTxt(req, res) {
  const expires = new Date(Date.now() + 180 * DAY).toISOString().slice(0, 10);
  res
    .type('text/plain')
    .send(
      [
        'Contact: https://github.com/jwieker/bracket10/security/advisories/new',
        'Policy: https://bracket10.com/SECURITY.md',
        `Expires: ${expires}T00:00:00.000Z`,
        'Preferred-Languages: en',
        '',
      ].join('\n'),
    );
}
