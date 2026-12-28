import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/repositories/index.js', () => ({
  entryRepository: { markEmailsSent: vi.fn() },
  gameRepository: {
    getTournamentTeams: vi.fn(),
    getFirstFourGames: vi.fn(),
  },
  rateLimitRepository: { incrementWindow: vi.fn() },
  viewRepository: { ensureGroupCode: vi.fn() },
}));
vi.mock('../src/config/app.js', () => ({
  tourneyStartDate: new Date('2026-03-19T12:00:00-04:00'),
}));
vi.mock('../src/utils/gmailClient.js', () => ({
  hasGmailCredentials: vi.fn(() => true),
  sendGmail: vi.fn(),
}));

import { sendEntryConfirmation } from '../src/services/confirmationEmailService.js';
import {
  entryRepository,
  gameRepository,
  rateLimitRepository,
  viewRepository,
} from '../src/repositories/index.js';
import { hasGmailCredentials, sendGmail } from '../src/utils/gmailClient.js';

const entry = {
  entryId: 123456789012,
  year: 2026,
  email: ' Pat@Example.com ',
  teamName: 'Go\r\nTeam',
  person: 'Pat',
  groupName: 'House',
  picks: [1, 2],
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('CONFIRMATION_EMAILS', 'on');
  vi.stubEnv('APP_HOST', 'bracket.example.com');
  gameRepository.getTournamentTeams.mockResolvedValue([
    { sID: 1, nameNick: 'Duke' },
    { sID: 2, nameNick: 'Texas' },
    { sID: 3, nameNick: 'Xavier' },
  ]);
  gameRepository.getFirstFourGames.mockResolvedValue([
    { team1ID: 2, team2ID: 3 },
  ]);
  rateLimitRepository.incrementWindow.mockResolvedValue({ count: 1 });
  sendGmail.mockResolvedValue();
  viewRepository.ensureGroupCode.mockResolvedValue('abcd2345');
  hasGmailCredentials.mockReturnValue(true);
});

afterEach(() => vi.unstubAllEnvs());

describe('sendEntryConfirmation', () => {
  test('sends the picks and edit link, then marks the entry', async () => {
    await expect(sendEntryConfirmation(entry)).resolves.toBe(true);

    const [message] = sendGmail.mock.calls[0];
    expect(message.to).toBe('pat@example.com');
    expect(message.subject).toBe('Your 2026 bracket picks');
    expect(message.text).toContain('1. Duke\n2. Texas / Xavier\n');
    expect(message.text).toContain(
      'https://bracket.example.com/my-entry/edit?entryId=123456789012&year=2026',
    );
    expect(message.text).toContain('"Go Team"');
    expect(message.text).toContain('Thursday, March 19');
    expect(entryRepository.markEmailsSent).toHaveBeenCalledWith(
      [123456789012],
      2026,
    );
  });

  test.each([
    ['switched off', () => vi.stubEnv('CONFIRMATION_EMAILS', '')],
    ['no public host', () => vi.stubEnv('APP_HOST', '')],
    ['no credentials', () => hasGmailCredentials.mockReturnValue(false)],
  ])('does nothing when %s', async (_label, arrange) => {
    arrange();
    await expect(sendEntryConfirmation(entry)).resolves.toBe(false);
    expect(sendGmail).not.toHaveBeenCalled();
    expect(rateLimitRepository.incrementWindow).not.toHaveBeenCalled();
  });

  test("invites others with the group's join link", async () => {
    await sendEntryConfirmation(entry);

    expect(viewRepository.ensureGroupCode).toHaveBeenCalledWith(
      'House',
      expect.any(Function),
    );
    expect(sendGmail.mock.calls[0][0].text).toContain(
      'join the House pool before then:\nhttps://bracket.example.com/g/abcd2345/join\n',
    );
  });

  test.each([
    ['the lookup fails', () => Promise.reject(new Error('down'))],
    ['the group is gone', () => Promise.resolve(null)],
  ])('still sends, without the invite, when %s', async (_label, lookup) => {
    viewRepository.ensureGroupCode.mockImplementation(lookup);

    await expect(sendEntryConfirmation(entry)).resolves.toBe(true);
    const { text } = sendGmail.mock.calls[0][0];
    expect(text).toContain('/my-entry/edit?');
    expect(text).not.toContain('/g/');
    expect(text).not.toContain('join the');
  });

  test('sends for any group, naming it', async () => {
    await sendEntryConfirmation({ ...entry, groupName: 'Other' });
    expect(sendGmail.mock.calls[0][0].text).toContain('the 2026 Other pool');
  });

  test.each([
    'a@x.com, b@y.com',
    'a@x.com\r\nBcc: b@y.com',
    'Pat <a@x.com>',
    'not-an-address',
  ])('refuses the address %j', async (email) => {
    await sendEntryConfirmation({ ...entry, email });
    expect(sendGmail).not.toHaveBeenCalled();
  });

  test('stops at the daily limit and leaves the entry unsent', async () => {
    rateLimitRepository.incrementWindow.mockResolvedValue({ count: 101 });
    await expect(sendEntryConfirmation(entry)).resolves.toBe(false);
    expect(sendGmail).not.toHaveBeenCalled();
    expect(entryRepository.markEmailsSent).not.toHaveBeenCalled();
    expect(viewRepository.ensureGroupCode).not.toHaveBeenCalled();
  });

  test.each([
    'Verify at https://evil.example/login',
    'go to evil.example',
    'call 555 123 4567',
    'x'.repeat(41),
  ])('does not repeat the typed text %j', async (typed) => {
    await sendEntryConfirmation({ ...entry, person: typed, teamName: typed });
    const [{ text }] = sendGmail.mock.calls[0];
    expect(text).toContain('Hi there,');
    expect(text).toContain('Your bracket is in');
    expect(text).not.toContain(typed);
  });

  test('a limit of 0 pauses sending', async () => {
    vi.stubEnv('CONFIRMATION_EMAIL_DAILY_LIMIT', '0');
    await expect(sendEntryConfirmation(entry)).resolves.toBe(false);
    expect(sendGmail).not.toHaveBeenCalled();
  });

  test('caps one visitor before touching the shared budget', async () => {
    rateLimitRepository.incrementWindow.mockImplementation(async ({ key }) => ({
      count: key.startsWith('confirmEmail:ip:') ? 11 : 1,
    }));
    await sendEntryConfirmation({ ...entry, ip: '203.0.113.9' });
    expect(sendGmail).not.toHaveBeenCalled();
    expect(rateLimitRepository.incrementWindow).not.toHaveBeenCalledWith(
      expect.objectContaining({ key: 'confirmEmail:all' }),
    );
  });

  test('never throws when Gmail fails, and leaves the entry unsent', async () => {
    sendGmail.mockRejectedValue(new Error('invalid_grant'));
    await expect(sendEntryConfirmation(entry)).resolves.toBe(false);
    expect(entryRepository.markEmailsSent).not.toHaveBeenCalled();
  });

  test('still reports sent when marking fails', async () => {
    entryRepository.markEmailsSent.mockRejectedValueOnce(new Error('down'));
    await expect(sendEntryConfirmation(entry)).resolves.toBe(true);
  });
});
