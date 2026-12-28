import { createHash } from 'node:crypto';
import {
  entryRepository,
  gameRepository,
  rateLimitRepository,
} from '../repositories/index.js';
import { tourneyStartDate } from '../config/app.js';
import { hasGmailCredentials, sendGmail } from '../utils/gmailClient.js';
import { getGroupCode } from './groupLinkService.js';
import Logger from '../utils/logger.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_LIMIT = 100;
// Sign-up is public and the address is unverified, so one address can only be
// mailed this many times a day.
const PER_ADDRESS_DAILY_LIMIT = 5;
// Keeps one visitor from spending the whole shared budget with made-up
// addresses.
const PER_IP_DAILY_LIMIT = 10;
const MAX_ECHOED_LEN = 40;
// Anything a mail client might turn into a link, address or phone number.
const LINKABLE_RE =
  /:\/\/|www\.|@|[\p{L}\p{N}]\.\p{L}{2,}|\d(?:[\s().-]*\d){6,}/iu;

// Exactly one bare address: no spaces, line breaks, commas or angle brackets,
// any of which could add recipients or headers.
const SINGLE_ADDRESS_RE =
  /^[^\s,;:<>()"\\@]+@[^\s,;:<>()"\\@]+\.[^\s,;:<>()"\\@]+$/;

/** Off unless explicitly switched on and fully configured. */
function isEnabled() {
  if (process.env.CONFIRMATION_EMAILS !== 'on') return false;
  const missing = [
    !process.env.APP_HOST && 'APP_HOST',
    !hasGmailCredentials() && 'GMAIL_* credentials',
  ].filter(Boolean);
  if (missing.length) {
    Logger.warn('Confirmation emails are on but not configured', { missing });
    return false;
  }
  return true;
}

const oneLine = (value) =>
  String(value)
    .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
    .trim();

// The visitor typing these also picks the recipient, so only short, plain
// values are repeated back.
function echoable(value, fallback) {
  const text = oneLine(value);
  return text && text.length <= MAX_ECHOED_LEN && !LINKABLE_RE.test(text)
    ? text
    : fallback;
}

function dailyLimit() {
  const configured = Number.parseInt(
    process.env.CONFIRMATION_EMAIL_DAILY_LIMIT,
    10,
  );
  return Number.isNaN(configured) ? DEFAULT_DAILY_LIMIT : configured;
}

async function underLimit(key, max) {
  const { count } = await rateLimitRepository.incrementWindow({
    key,
    windowMs: DAY_MS,
    max,
  });
  return count <= max;
}

// Names come from tournament data, never from the submitted form, so the email
// can't be used to deliver arbitrary text as a "pick".
async function pickNames(picks, year) {
  const [teams, firstFour] = await Promise.all([
    gameRepository.getTournamentTeams(year),
    gameRepository.getFirstFourGames(year),
  ]);
  const names = new Map(
    teams.map((t) => [Number(t.sID), t.nameNick || t.name]),
  );
  // An undecided First Four slot is stored as team1 but stands for either team.
  for (const game of firstFour || []) {
    const first = names.get(Number(game.team1ID));
    const second = names.get(Number(game.team2ID));
    if (game.winner == null && first && second) {
      names.set(Number(game.team1ID), `${first} / ${second}`);
    }
  }
  return picks.map((id) => {
    const name = names.get(Number(id));
    if (!name) throw new Error('A pick has no team name');
    return name;
  });
}

// The invite is an extra: without it the picks and edit link still go out.
async function groupJoinLink(groupName, entryId) {
  try {
    const code = await getGroupCode(groupName);
    return code && `https://${process.env.APP_HOST}/g/${code}/join`;
  } catch (error) {
    Logger.warn('Confirmation email sent without a join link', {
      entryId,
      reason: error.message,
    });
    return null;
  }
}

export function buildConfirmationText({
  person,
  teamName,
  groupName,
  year,
  names,
  editLink,
  joinLink,
}) {
  const deadline = tourneyStartDate.toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const team = echoable(teamName, '');
  return [
    `Hi ${echoable(person, 'there')},`,
    '',
    `Your bracket${team ? ` "${team}"` : ''} is in for the ${year} ${oneLine(groupName)} pool.`,
    '',
    `Your ${names.length} picks:`,
    ...names.map((name, i) => `${i + 1}. ${name}`),
    '',
    'To change your picks, open this link and enter the email you signed up with:',
    editLink,
    '',
    `You can make changes until ${deadline} Eastern.`,
    '',
    ...(joinLink
      ? [
          `Know someone else who'd want in? Send them this link to join the ${oneLine(groupName)} pool before then:`,
          joinLink,
          '',
        ]
      : []),
    'Good luck!',
  ].join('\n');
}

/**
 * Emails a new entrant their picks, edit link and the group's join link, then marks the entry
 * emailSent. Never throws: a skipped or failed send leaves the entry on the
 * admin unsent list. Returns true only when Gmail accepted the message.
 */
export async function sendEntryConfirmation({
  entryId,
  year,
  email,
  teamName,
  person,
  groupName,
  picks,
  ip,
}) {
  if (!isEnabled()) return false;

  try {
    const to = String(email).trim().toLowerCase();
    if (!SINGLE_ADDRESS_RE.test(to)) {
      Logger.warn('Confirmation email skipped: unusable address', { entryId });
      return false;
    }

    const names = await pickNames(picks, year);
    const hash = (v) => createHash('sha256').update(v).digest('hex');
    // Narrowest first, so one blocked address or visitor can't use up the
    // shared budget.
    const budgets = [
      [`confirmEmail:${hash(to)}`, PER_ADDRESS_DAILY_LIMIT],
      [`confirmEmail:ip:${hash(ip || 'unknown')}`, PER_IP_DAILY_LIMIT],
      ['confirmEmail:all', dailyLimit()],
    ];
    for (const [key, max] of budgets) {
      if (!(await underLimit(key, max))) {
        Logger.warn('Confirmation email skipped: daily limit reached', {
          entryId,
        });
        return false;
      }
    }

    const editLink = `https://${process.env.APP_HOST}/my-entry/edit?entryId=${entryId}&year=${year}`;
    const joinLink = await groupJoinLink(groupName, entryId);
    await sendGmail({
      to,
      subject: `Your ${year} bracket picks`,
      text: buildConfirmationText({
        person,
        teamName,
        groupName,
        year,
        names,
        editLink,
        joinLink,
      }),
    });
  } catch (error) {
    // Message only: the full error object carries request headers and body.
    Logger.error('Confirmation email failed', {
      entryId,
      reason: error.message,
    });
    return false;
  }

  try {
    await entryRepository.markEmailsSent([entryId], year);
  } catch (error) {
    Logger.error('Confirmation email sent but not marked', {
      entryId,
      reason: error.message,
    });
  }
  return true;
}
