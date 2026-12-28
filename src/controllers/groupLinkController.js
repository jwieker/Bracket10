import {
  findGroupByCode,
  listGroupCodes,
} from '../services/groupLinkService.js';
import {
  thisYear,
  bracketLaunchDate,
  isRegistrationOpen,
} from '../config/app.js';
import {
  controllerWrapper,
  homeErrorRedirect,
} from '../utils/controllerUtils.js';
import { entriesHidden } from '../utils/entryVisibility.js';
import { renderEntriesHidden } from './entriesHiddenPage.js';
import { renderRegistration } from './registrationController.js';
import { renderStandings } from './resultsController.js';

const notFound = (res) => res.redirect(homeErrorRedirect('linkError=true'));

const linkOrigin = (req) =>
  process.env.APP_HOST
    ? `https://${process.env.APP_HOST}`
    : `${req.protocol}://${req.get('Host')}`;

/** What a messaging app shows when one of these links is texted. */
function sharePreview(req, title, path) {
  const origin = linkOrigin(req);
  return { title, url: `${origin}${path}`, image: `${origin}/logo.png` };
}

/** GET /g/:code/join — sign-up while it is open, otherwise the view link. */
const joinGroup = controllerWrapper(async (req, res) => {
  const group = await findGroupByCode(req.params.code);
  if (!group) return notFound(res);

  res.set('X-Robots-Tag', 'noindex');
  if (!isRegistrationOpen()) return res.redirect(`/g/${req.params.code}`);
  return renderRegistration(req, res, group, {
    sharePreview: sharePreview(
      req,
      `Join the ${group} pool`,
      `/g/${req.params.code}/join`,
    ),
  });
}, 'joinGroup');

/** GET /g/:code — the standings for the newest announced tournament. */
const viewGroup = controllerWrapper(async (req, res) => {
  const group = await findGroupByCode(req.params.code);
  if (!group) return notFound(res);

  res.set('X-Robots-Tag', 'noindex');
  const announced = new Date() > bracketLaunchDate;
  const year = announced ? thisYear : thisYear - 1;

  const preview = sharePreview(
    req,
    `${group} pool standings`,
    `/g/${req.params.code}`,
  );

  if (entriesHidden(year)) {
    return renderEntriesHidden(res, group, {
      sharePreview: preview,
      joinUrl: isRegistrationOpen() ? `/g/${req.params.code}/join` : null,
    });
  }

  const picksOpenLabel = announced
    ? null
    : bracketLaunchDate.toLocaleDateString('en-US', {
        timeZone: 'America/New_York',
        weekday: 'long',
        month: 'long',
        day: 'numeric',
      });
  return renderStandings(req, res, group, year, {
    picksOpenLabel,
    sharePreview: preview,
  });
}, 'viewGroup');

/** GET /admin/group-links — every group's two links. */
const adminGroupLinksPage = controllerWrapper(async (req, res) => {
  const origin = linkOrigin(req);
  const groups = (await listGroupCodes()).map(({ name, code }) => ({
    name,
    joinUrl: `${origin}/g/${code}/join`,
    viewUrl: `${origin}/g/${code}`,
  }));
  res.render('adminGroupLinks', { year: thisYear, groups });
}, 'adminGroupLinksPage');

export { joinGroup, viewGroup, adminGroupLinksPage };
