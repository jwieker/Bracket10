import fs from 'node:fs';
import ejs from 'ejs';
import { describe, expect, test } from 'vitest';

// Controller tests mock res.render, so they never compile the template — this
// renders the real partial.
function renderAdminNav(locals) {
  const template = fs.readFileSync('views/partials/admin-nav.ejs', 'utf-8');
  return ejs.render(
    template,
    { year: 2026, ...locals },
    { filename: 'views/partials/admin-nav.ejs' },
  );
}

function logoutForm(html) {
  return html.match(/<form action="\/admin\/logout"[\s\S]*?<\/form>/)[0];
}

describe('partials/admin-nav.ejs logout form', () => {
  test('submits the session CSRF token, which POST /admin/logout now requires (#834)', () => {
    const form = logoutForm(renderAdminNav({ csrfToken: 'tok-123' }));
    expect(form).toContain('method="POST"');
    expect(form).toContain(
      '<input type="hidden" name="_csrf" value="tok-123">',
    );
  });

  test('escapes the token as an attribute value', () => {
    const form = logoutForm(
      renderAdminNav({ csrfToken: '"><script>x</script>' }),
    );
    expect(form).not.toContain('<script>');
  });

  // Every other admin page would 500 if this partial threw on a missing local;
  // an empty token only makes the Logout click fail its CSRF check.
  test('renders with an empty token instead of throwing when no csrfToken local is set', () => {
    expect(() => renderAdminNav({})).not.toThrow();
    expect(logoutForm(renderAdminNav({}))).toContain('name="_csrf" value=""');
  });
});
