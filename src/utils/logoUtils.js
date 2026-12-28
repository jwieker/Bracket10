// Team logos are stored as ESPN's 500px originals, but the pages show them at
// about 30px. ESPN's image resizer serves an 80px copy (sharp on a phone
// screen) at about a twelfth of the size. The resizer is not a documented API:
// if it ever stops working, remove the call to withSmallLogo.
const ESPN_TEAM_LOGO =
  /^https:\/\/a\.espncdn\.com(\/i\/teamlogos\/[\w/-]+\.png)$/;

/** The small copy of an ESPN team logo; any other value is returned as is. */
export function smallLogoUrl(url) {
  const match = typeof url === 'string' && url.match(ESPN_TEAM_LOGO);
  return match
    ? `https://a.espncdn.com/combiner/i?img=${match[1]}&w=80&h=80`
    : url;
}

/** A copy of the team with the small logo. Cached team objects are shared. */
export function withSmallLogo(team) {
  return { ...team, logoUrl: smallLogoUrl(team.logoUrl) };
}
