import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const read = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

describe('light/dark toggle on small screens', () => {
  it.each(['views/partials/header.ejs', 'views/partials/admin-header.ejs'])(
    '%s wraps each word so it can be hidden, and keeps the button names',
    (path) => {
      const html = read(path);
      for (const word of ['Light', 'Dark']) {
        expect(html).toContain(`<span class="mode-label">${word}</span>`);
        expect(html).toContain(`aria-label="${word} mode"`);
      }
    },
  );

  it('hides the words only below the navbar collapse breakpoint', () => {
    const css = read('public/style.css');
    expect(css).toMatch(
      /@media \(max-width: 991\.98px\) \{(?:(?!\n\})[\s\S])*?\.mode-label \{\s*display: none;/,
    );
    expect(css.match(/\.mode-label/g)).toHaveLength(1);
  });
});
