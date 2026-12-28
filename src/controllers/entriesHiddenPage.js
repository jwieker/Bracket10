import { getAllYearsforGroup } from '../services/index.js';
import { thisYear } from '../config/app.js';

/**
 * Answers for any public group page while entries are hidden. Renders without
 * loading entries, so none can reach the browser.
 */
export async function renderEntriesHidden(
  res,
  groupName,
  { status = 200, joinUrl = null, sharePreview } = {},
) {
  const years = await getAllYearsforGroup(groupName);
  res.set('Cache-Control', 'no-store');
  res.status(status).render('entriesHidden', {
    name: groupName,
    joinUrl,
    ...(sharePreview && { sharePreview }),
    pastYears: years.filter((year) => Number(year) < thisYear),
  });
}
