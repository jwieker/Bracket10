/**
 * Before-and-after numbers for three speedups, without touching the live site
 * or database.
 *
 *   node scripts/bench/speedups.mjs [--entries=100] [--base=<commit>]
 *
 * "Before" is read from git at the commit that predates the speedups; "after"
 * is the code and files in this checkout. Each claim prints CONFIRMED (5x or
 * better) or NOT CONFIRMED. Entries and results are made up, so no Firestore
 * or emulator is needed.
 *
 * The browser timings need Playwright (`npm i -g playwright`, then run with
 * NODE_PATH="$(npm root -g)"). The logo check needs internet. Behind an HTTP
 * proxy, also set NODE_USE_ENV_PROXY=1.
 */
/* global document -- used inside page.evaluate() in the browser */

import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import ejs from 'ejs';
import { smallLogoUrl } from '../../src/utils/logoUtils.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../..');
// A fresh directory each run, so nothing can be planted at a known path.
const outDir = mkdtempSync(path.join(tmpdir(), 'bracket-speedups-'));

const option = (name) =>
  process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

// The last commit without the speedups.
const base = option('base') ?? '7e3ac0e';
const atBase = (file) =>
  execFileSync('git', ['show', `${base}:${file}`], {
    cwd: root,
    maxBuffer: 32 * 1024 * 1024,
  });

const entryCount = Number(option('entries') ?? 100);
if (!Number.isInteger(entryCount) || entryCount < 1) {
  throw new Error('--entries must be a whole number of 1 or more');
}

let chromium = null;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.log(
    'Playwright not found: skipping browser timings and the photo.\n',
  );
}

const kb = (n) => `${Math.round(n / 1024).toLocaleString('en-US')} KB`;
const ms = (n) => `${Math.round(n)} ms`;
const median = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
const verdicts = [];

function row(label, before, after, format) {
  const ratio = before / after;
  console.log(
    `  ${label.padEnd(34)} ${format(before).padStart(11)} -> ${format(after).padStart(11)}   ${ratio.toFixed(1)}x`,
  );
  return ratio;
}

function verdict(name, ratio) {
  const ok = ratio >= 5;
  verdicts.push(`${ok ? 'CONFIRMED    ' : 'NOT CONFIRMED'}  ${name}`);
}

// ── Claim 1: the standings page ──────────────────────────────────────────────

async function standingsLocals() {
  const { setRepositories, buildGameViewData } =
    await import('../../src/services/viewService.js');
  const { safeJsonForScript } = await import('../../src/utils/htmlSafe.js');

  const regions = ['East', 'West', 'South', 'Midwest'].map((regionName, i) => ({
    regionID: i + 1,
    regionName,
  }));
  const teams = regions.flatMap((region, r) =>
    Array.from({ length: 16 }, (_, s) => ({
      sID: r * 16 + s + 1,
      seed: s + 1,
      regionName: region.regionName,
      name: `School ${r}-${s}`,
      nameNick: `School ${r}-${s}`,
      mascot: 'Mascots',
      points: s < 8 ? 2 : 0,
      gameStatus: s < 8 ? ['W'] : ['L'],
      logoUrl: 'https://a.espncdn.com/i/teamlogos/ncaa/500/150.png',
      primaryColor: '003087',
      conferenceName: 'ACC',
    })),
  );

  // Fixed seed, so every run scores the same made-up pool.
  let seed = 7;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const entries = Array.from({ length: entryCount }, (_, i) => {
    const picks = new Set();
    while (picks.size < 10) picks.add(1 + next(64));
    return {
      id: 1000 + i,
      person: `Person ${i}`,
      teamName: `Team name ${i}`,
      picks: [...picks],
      totalPoints: next(60),
      possPoints: 100 + next(100),
    };
  });

  setRepositories(
    { getGroupTeams: async () => entries },
    {
      getAllTournamentDetails: async () => ({
        teams,
        activeGames: [],
        regions,
      }),
      getAllYearsForGroup: async () => [{ year: 2026 }],
    },
  );
  const data = await buildGameViewData('Default', 2026);

  return {
    name: 'Default',
    groupData: data.groupData,
    gameData: data.enrichedActiveGames,
    teamData: data.allTeamsRaw,
    currentYear: 2026,
    requestedYear: 2026,
    availableYears: data.allYears,
    regions: data.regionNames,
    conferenceStats: data.conferenceStats,
    myEntryIds: [],
    cspNonce: 'bench',
    appHost: '',
    gaMeasurementId: '',
    safeJson: safeJsonForScript,
  };
}

function renderTimed(source, locals) {
  const filename = path.join(root, 'views/results.ejs');
  const template = ejs.compile(source, { filename, cache: true });
  let html;
  const times = [];
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    html = template(locals);
    times.push(performance.now() - t);
  }
  return { html, ms: median(times) };
}

// Serves the page and public/ from memory. CDN files are fetched once and
// reused; everything else external (logos, analytics) is blocked, the same for
// both pages.
const cdnCache = new Map();
async function loadInBrowser(browser, html) {
  const types = { '.css': 'text/css', '.js': 'text/javascript' };
  const loads = [];
  let nodes;
  let heap;
  for (let run = 0; run < 3; run++) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
    // A page whose scripts crash would look fast, so fail loudly instead.
    page.on('pageerror', (error) => {
      throw error;
    });
    await page.route('**/*', async (route) => {
      const url = new URL(route.request().url());
      if (url.host === 'bench.local') {
        if (url.pathname === '/') {
          return route.fulfill({ body: html, contentType: 'text/html' });
        }
        try {
          return route.fulfill({
            body: readFileSync(path.join(root, 'public', url.pathname)),
            contentType: types[path.extname(url.pathname)],
          });
        } catch {
          return route.fulfill({ status: 404 });
        }
      }
      if (
        !['cdn.jsdelivr.net', 'ajax.googleapis.com'].includes(url.host) ||
        !/\.(js|css)$/.test(url.pathname)
      ) {
        return route.abort();
      }
      if (!cdnCache.has(url.href)) {
        const res = await fetch(url.href);
        cdnCache.set(url.href, Buffer.from(await res.arrayBuffer()));
      }
      return route.fulfill({
        body: cdnCache.get(url.href),
        contentType: types[path.extname(url.pathname)],
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    const cdp = await page.context().newCDPSession(page);
    // A mid-range phone is very roughly 4x slower than a laptop.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Performance.enable');
    const t = performance.now();
    await page.goto('http://bench.local/', {
      waitUntil: 'load',
      timeout: 0,
    });
    // Forces layout, so the number includes drawing the page.
    await page.evaluate(() => document.body.offsetHeight);
    loads.push(performance.now() - t);
    nodes = await page.evaluate(
      () => document.getElementsByTagName('*').length,
    );
    const { metrics } = await cdp.send('Performance.getMetrics');
    heap = metrics.find((m) => m.name === 'JSHeapUsedSize').value;
    await page.close();
  }
  return { load: median(loads), nodes, heap };
}

async function standingsClaim(browser) {
  console.log(`1. Standings page with ${entryCount} entries`);
  const locals = await standingsLocals();
  const source = readFileSync(path.join(root, 'views/results.ejs'), 'utf8');
  const before = renderTimed(atBase('views/results.ejs').toString(), locals);
  const after = renderTimed(source, locals);
  writeFileSync(path.join(outDir, 'standings-before.html'), before.html);
  writeFileSync(path.join(outDir, 'standings-after.html'), after.html);

  const size = row(
    'HTML the phone has to read',
    Buffer.byteLength(before.html),
    Buffer.byteLength(after.html),
    kb,
  );
  // What actually crosses the network: browsers ask for brotli.
  const br = (s) =>
    zlib.brotliCompressSync(s, {
      params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
    }).length;
  row('Downloaded (compressed)', br(before.html), br(after.html), kb);
  row('Server time to build it', before.ms, after.ms, ms);

  if (browser) {
    const b = await loadInBrowser(browser, before.html);
    const a = await loadInBrowser(browser, after.html);
    row('Phone-speed load', b.load, a.load, ms);
    row('Things on the page (elements)', b.nodes, a.nodes, (n) =>
      n.toLocaleString('en-US'),
    );
    row('Script memory', b.heap, a.heap, kb);
    verdict('1. Standings page has 5x less for the phone to read', size);
    verdict('1. Standings page also LOADS 5x faster', b.load / a.load);
  } else {
    verdict('1. Standings page has 5x less for the phone to read', size);
  }
}

// ── Claim 2: team logos ──────────────────────────────────────────────────────

async function logoClaim() {
  console.log('\n2. Team logos on the desktop full grid and picks popup');
  const logos = readFileSync(path.join(root, 'data/seed/school.json'), 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line).espn?.logoURL)
    .filter(Boolean)
    .slice(0, 68);
  const size = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    return (await res.arrayBuffer()).byteLength;
  };
  try {
    let before = 0;
    let after = 0;
    for (const url of logos) {
      const [full, resized] = await Promise.all([
        size(url),
        size(smallLogoUrl(url)),
      ]);
      before += full;
      after += resized;
    }
    verdict(
      '2. Team logos download 5x less',
      row(`${logos.length} logos`, before, after, kb),
    );
  } catch (error) {
    console.log(`  Could not reach ESPN: ${error.message}`);
    verdicts.push('NOT RUN        2. Team logos (needs internet)');
  }
}

// ── Claim 3: the background photo ────────────────────────────────────────────

async function photoClaim(browser) {
  console.log('\n3. Background photo behind every light-mode page');
  const before = atBase('public/teams.webp');
  const after = readFileSync(path.join(root, 'public/teams.webp'));
  verdict(
    '3. Background photo downloads 5x less',
    row('public/teams.webp', before.length, after.length, kb),
  );
  if (!browser) return;

  // Side-by-side proof at the 15% opacity the site uses.
  const page = await browser.newPage({
    viewport: { width: 1280, height: 660 },
  });
  for (const [name, photo] of [
    ['photo-before.png', before],
    ['photo-after.png', after],
  ]) {
    await page.setContent(
      `<body style="margin:0;background:#fff"><img src="data:image/webp;base64,${photo.toString('base64')}" style="width:100vw;height:100vh;object-fit:cover;opacity:.15">`,
    );
    await page.screenshot({ path: path.join(outDir, name) });
  }
  await page.close();
}

const browser = chromium ? await chromium.launch() : null;
try {
  await standingsClaim(browser);
  await logoClaim();
  await photoClaim(browser);
} finally {
  await browser?.close();
}
console.log(`\n${verdicts.join('\n')}`);
console.log(`\nPages and pictures to compare by eye: ${outDir}`);
