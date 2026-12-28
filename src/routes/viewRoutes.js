import express from 'express';
import {
  rateLimit,
  firestoreRateLimit,
  normalizeIP,
  dailyCap,
} from '../middleware/rateLimit.js';
import {
  getFullGrid,
  getFullGridCSV,
  gameView,
  calculateMaxPoints,
} from '../controllers/resultsController.js';
import {
  groupVerifyfornewEntry,
  entryVerify,
  entryConfirm,
} from '../controllers/registrationController.js';
import {
  viewEntry,
  entryUpdate,
  findEntry,
  addGroup,
  deleteEntry,
  restoreEntry,
  purgeEntry,
  getDeletedEntriesController,
  getUnpaidEntries,
  getUnsentEmails,
  markEmailsSentController,
} from '../controllers/adminEntryController.js';
import {
  viewTeam,
  updateTeam,
  findTeam,
  addTeamPage,
  addTeam,
  addTeamApi,
  deleteTeam,
} from '../controllers/teamController.js';
import {
  myEntryLookup,
  myEntryVerify,
  myEntryView,
  myEntryUpdate,
  myBrackets,
  userEntryView,
  userEntryUpdate,
} from '../controllers/selfServiceController.js';
import { getPlayground } from '../controllers/playgroundController.js';
import {
  joinGroup,
  viewGroup,
  adminGroupLinksPage,
} from '../controllers/groupLinkController.js';
import {
  requireSiteAdmin,
  requireUser,
} from '../middleware/adminMiddleware.js';
import { verifyCsrf } from '../middleware/csrf.js';
import { verifyRequestOrigin } from '../middleware/verifyRequestOrigin.js';
import { isRegistrationOpen } from '../config/app.js';

const router = express.Router();

const publicLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
});

// publicLimiter's `clients` Map is per-process, so each Cloud Run instance
// keeps its own 30/min bucket — an attacker spread across instances multiplies
// the effective cap. Entry creation writes to Firestore and is otherwise
// unauthenticated, so it gets the Firestore-backed limiter instead, which
// shares one counter across every instance (#334).
const createEntryLimiter = firestoreRateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 30,
  keyGenerator: (req) => `createEntry:${normalizeIP(req.ip) || 'unknown'}`,
  message: 'Too many entry submissions. Please try again in a minute.',
});

// The per-minute cap alone still lets one script add tens of thousands of
// entries a day, so each visitor also has a daily budget. The site-wide one is
// spent in entryVerify, only for a valid entry. Signed-in admins are exempt.
const dailyIpCap = firestoreRateLimit({
  windowMs: 24 * 60 * 60 * 1000,
  max: dailyCap('ENTRY_DAILY_LIMIT_PER_IP', 40),
  keyGenerator: (req) => `entryDay:${normalizeIP(req.ip) || 'unknown'}`,
  message: 'Too many entries from your network today. Please try again later.',
  standardHeaders: false,
});
const dailyIpEntryLimiter = (req, res, next) =>
  req.session?.siteAdmin ? next() : dailyIpCap(req, res, next);

// createEntryLimiter is a Firestore transaction; check the cheap synchronous
// window condition first so the ~361 days/year registration is closed, a POST
// here 403s without touching Firestore (#334 pr-debate round 1).
const requireRegistrationOpen = (req, res, next) => {
  if (!isRegistrationOpen()) return res.status(403).render('myEntryClosed');
  next();
};

// Public self-service entry edit (Entry-ID + email fallback)
router.get('/my-entry', publicLimiter, myEntryLookup);
// myEntryVerify reserves a global per-entry attempt before checking credentials.
// publicLimiter also caps per-IP volume, including malformed requests.
router.post(
  '/my-entry/verify',
  publicLimiter,
  verifyRequestOrigin,
  myEntryVerify,
);
router.get('/my-entry/edit', publicLimiter, myEntryView);
// verifyCsrf here (#301): entryId/year are visible in the /my-entry/edit URL,
// so without a token check this was forgeable via a cross-site top-level
// form POST against any session still holding a verifiedEntries grant.
router.post('/my-entry/update', publicLimiter, verifyCsrf, myEntryUpdate);

// Google-authenticated "My Brackets" dashboard + edit (authorized by session email)
router.get('/my-brackets', publicLimiter, requireUser, myBrackets);
router.get('/my-brackets/edit', publicLimiter, requireUser, userEntryView);
router.post(
  '/my-brackets/update',
  publicLimiter,
  requireUser,
  verifyCsrf,
  userEntryUpdate,
);

// Public routes
// buildPlaygroundData has no service-level result cache (unlike buildGameViewData),
// so an uncapped GET here re-runs the full O(entries x teams) grid compute on every
// hit — publicLimiter caps that the same way it already caps POST /getFullGrid,
// the other public entry point into the same compute (#393).
router.get('/playground', publicLimiter, getPlayground);
router.post('/getFullGrid', publicLimiter, getFullGrid);
router.get('/getFullGridCSV', publicLimiter, getFullGridCSV);
router.post('/gameView', publicLimiter, gameView);
// Shareable group links.
router.get('/g/:code', publicLimiter, viewGroup);
router.get('/g/:code/join', publicLimiter, joinGroup);
router.get('/admin/group-links', requireSiteAdmin, adminGroupLinksPage);
router.post(
  '/newEntry',
  requireRegistrationOpen,
  createEntryLimiter,
  groupVerifyfornewEntry,
);
router.post(
  '/entryVerify',
  requireRegistrationOpen,
  // Another site must not be able to submit from its visitors' browsers.
  verifyRequestOrigin,
  createEntryLimiter,
  dailyIpEntryLimiter,
  entryVerify,
);
router.post('/calculateMaxPoints', publicLimiter, calculateMaxPoints);
router.get('/entryConfirm', entryConfirm);

// Admin-only routes (must be reached from the admin console)
router.get('/viewEntry', requireSiteAdmin, viewEntry);
router.post('/entryUpdate', requireSiteAdmin, verifyCsrf, entryUpdate);
router.get('/find-entry', requireSiteAdmin, findEntry);
router.get('/unpaid-entries', requireSiteAdmin, getUnpaidEntries);
router.get('/admin/unsent-emails', requireSiteAdmin, getUnsentEmails);
router.post(
  '/admin/mark-emails-sent',
  requireSiteAdmin,
  verifyCsrf,
  markEmailsSentController,
);
router.post('/newGroup', requireSiteAdmin, verifyCsrf, addGroup);
router.get('/viewTeam', requireSiteAdmin, viewTeam);
router.post('/updateTeam', requireSiteAdmin, verifyCsrf, updateTeam);
router.get('/find-team', requireSiteAdmin, findTeam);
router.get('/addTeamPage', requireSiteAdmin, addTeamPage);
router.post('/addTeam', requireSiteAdmin, verifyCsrf, addTeam);
router.post('/api/addTeam', requireSiteAdmin, verifyCsrf, addTeamApi);
router.post('/deleteTeam', requireSiteAdmin, verifyCsrf, deleteTeam);
router.post('/deleteEntry', requireSiteAdmin, verifyCsrf, deleteEntry);
router.post('/restoreEntry', requireSiteAdmin, verifyCsrf, restoreEntry);
router.post('/purgeEntry', requireSiteAdmin, verifyCsrf, purgeEntry);
router.get(
  '/admin/deleted-entries',
  requireSiteAdmin,
  getDeletedEntriesController,
);

export { createEntryLimiter, dailyIpEntryLimiter, dailyIpCap };
export default router;
