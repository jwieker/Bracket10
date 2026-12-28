import { buildPlaygroundData } from '../services/playgroundService.js';
import {
  controllerWrapper,
  parseYearOrDefault,
} from '../utils/controllerUtils.js';
import { ValidationError } from '../utils/errors.js';
import { thisYear } from '../config/app.js';
import { verifyGroupExists } from '../services/index.js';
import { entriesHidden } from '../utils/entryVisibility.js';
import { renderEntriesHidden } from './entriesHiddenPage.js';

export const getPlayground = controllerWrapper(async (req, res) => {
  const groupName = req.query.group;
  const year = parseYearOrDefault(req.query.year, thisYear);

  if (!groupName) {
    throw new ValidationError('Group name is required');
  }

  if (entriesHidden(year)) {
    const verifiedGroupName = await verifyGroupExists(groupName);
    if (!verifiedGroupName) {
      throw new ValidationError('Group not found', 'group');
    }
    return renderEntriesHidden(res, verifiedGroupName);
  }

  const {
    entries,
    schoolRecords,
    pendingGames,
    allGamesForClient,
    roundPoints,
    roundNames,
  } = await buildPlaygroundData(groupName, year);

  // Ask again every time, so a reload shows the newest scores.
  res.set('Cache-Control', 'private, no-cache');
  res.render('playground', {
    groupName,
    gameYear: year,
    entries,
    schoolRecords,
    pendingGames,
    allGames: allGamesForClient,
    roundPoints,
    roundNames,
  });
}, 'getPlayground');
