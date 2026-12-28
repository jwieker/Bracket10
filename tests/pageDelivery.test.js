import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import express from 'express';
import { mountPageDelivery } from '../src/middleware/pageDelivery.js';

describe('mountPageDelivery', () => {
  let dir;
  let server;
  const get = (url, encoding = 'identity') =>
    fetch(`http://127.0.0.1:${server.address().port}${url}`, {
      headers: { 'Accept-Encoding': encoding },
    });

  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'page-delivery-'));
    writeFileSync(path.join(dir, 'site.css'), 'body { color: red; }\n');
    writeFileSync(
      path.join(dir, 'page.ejs'),
      '<ul>\n    <% names.forEach(function (n) { %>\n        <li><%= n %></li>\n\n    <% }); %>\n</ul>\n',
    );
    writeFileSync(
      path.join(dir, 'broken.ejs'),
      '<p>\n\n\n  one\n\n  <%= missing %>\n</p>\n',
    );
    const app = express();
    mountPageDelivery(app, dir);
    app.set('views', dir);
    app.get('/page', (req, res) => res.render('page', { names: ['a', 'b'] }));
    app.get('/broken', (req, res) =>
      res.render('broken', (error) => res.send(error.message)),
    );
    await new Promise((resolve) => (server = app.listen(0, resolve)));
  });

  afterAll(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it.each(['br', 'gzip'])('compresses public files with %s', async (enc) => {
    const res = await get('/site.css', enc);

    expect(res.headers.get('content-encoding')).toBe(enc);
    expect(await res.text()).toBe('body { color: red; }\n');
  });

  it('drops indentation from pages', async () => {
    const html = await (await get('/page')).text();

    expect(html).not.toMatch(/\n[ \t]/);
    // Line breaks stay, so neighbouring words and inline elements stay apart.
    expect(html.replace(/\n+/g, '\n').trim()).toBe(
      '<ul>\n<li>a</li>\n<li>b</li>\n</ul>',
    );
  });

  it('keeps blank lines, so errors name the right line', async () => {
    const message = await (await get('/broken')).text();

    expect(message).toContain('broken.ejs:6');
  });
});
