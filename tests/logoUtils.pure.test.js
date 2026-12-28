import { describe, it, expect } from 'vitest';
import { smallLogoUrl, withSmallLogo } from '../src/utils/logoUtils.js';

const FULL = 'https://a.espncdn.com/i/teamlogos/ncaa/500/41.png';

describe('smallLogoUrl', () => {
  it('asks ESPN for an 80px copy of a team logo', () => {
    expect(smallLogoUrl(FULL)).toBe(
      'https://a.espncdn.com/combiner/i?img=/i/teamlogos/ncaa/500/41.png&w=80&h=80',
    );
  });

  it.each([null, undefined, '', 'https://example.com/i/teamlogos/a.png'])(
    'leaves %s alone',
    (url) => {
      expect(smallLogoUrl(url)).toBe(url);
    },
  );

  it('does not change the cached team object', () => {
    const team = { sID: 1, logoUrl: FULL };
    expect(withSmallLogo(team).logoUrl).not.toBe(FULL);
    expect(team.logoUrl).toBe(FULL);
  });
});
