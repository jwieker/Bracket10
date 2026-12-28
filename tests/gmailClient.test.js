import { describe, expect, test, vi } from 'vitest';

const { request, getAccessToken } = vi.hoisted(() => ({
  request: vi.fn(),
  getAccessToken: vi.fn(),
}));
vi.mock('google-auth-library', () => ({
  OAuth2Client: class {
    setCredentials() {}
    request = request;
    getAccessToken = getAccessToken;
  },
}));

import { sendGmail } from '../src/utils/gmailClient.js';

const message = { to: 'a@example.com', subject: 'Hi', text: 'Héllo' };

describe('sendGmail', () => {
  test('posts a base64url MIME message to the send endpoint', async () => {
    request.mockResolvedValueOnce({});
    await sendGmail(message);

    const [options] = request.mock.calls[0];
    expect(options.url).toMatch(/users\/me\/messages\/send$/);
    const mime = Buffer.from(options.data.raw, 'base64url').toString();
    expect(mime).toContain('To: a@example.com\r\nSubject: Hi\r\n');
    const body = mime.split('\r\n\r\n')[1];
    expect(Buffer.from(body, 'base64').toString()).toBe('Héllo');
  });

  test('does not post after a token refresh outlasts the timeout', async () => {
    request.mockClear();
    let finishRefresh;
    getAccessToken.mockReturnValueOnce(
      new Promise((resolve) => (finishRefresh = resolve)),
    );
    await expect(sendGmail(message, { timeoutMs: 10 })).rejects.toThrow(
      'timed out',
    );
    finishRefresh();
    await new Promise((resolve) => setImmediate(resolve));
    expect(request).not.toHaveBeenCalled();
  });

  test('rejects when the request never settles', async () => {
    request.mockReturnValueOnce(new Promise(() => {}));
    await expect(sendGmail(message, { timeoutMs: 10 })).rejects.toThrow(
      'timed out',
    );
  });
});
