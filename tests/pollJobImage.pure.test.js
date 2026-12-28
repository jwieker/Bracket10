import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Wiring no unit test reaches: neither file can be imported here.
describe('deploy wiring', () => {
  test('the poll image ships the team map beside the bundle', () => {
    expect(readFileSync('Dockerfile.poll', 'utf8')).toContain(
      '/usr/src/config/espnTeamMap.json',
    );
  });

  test('the web app refreshes the season on each request', () => {
    expect(readFileSync('server.js', 'utf8')).toMatch(
      /app\.use\(\(req, res, next\) => \{\s*refreshSeason\(\);/,
    );
  });
});
