import { OAuth2Client } from 'google-auth-library';

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
const SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';

let cached;

/** True when all three Gmail credentials are present. */
export function hasGmailCredentials() {
  return !!(
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    process.env.GMAIL_REFRESH_TOKEN
  );
}

function getClient() {
  if (!cached) {
    cached = new OAuth2Client(
      process.env.GMAIL_CLIENT_ID,
      process.env.GMAIL_CLIENT_SECRET,
    );
    cached.setCredentials({ refresh_token: process.env.GMAIL_REFRESH_TOKEN });
  }
  return cached;
}

/** RFC 2822 plain-text message. `to` and `subject` must already be validated. */
export function buildMimeMessage({ to, subject, text }) {
  const body = Buffer.from(text, 'utf8')
    .toString('base64')
    .replace(/.{76}/g, '$&\r\n');
  return [
    `To: ${to}`,
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    body,
  ].join('\r\n');
}

/**
 * Sends one plain-text message from the authorized Gmail account. Rejects on
 * any failure, or after `timeoutMs` (the token refresh counts against it).
 */
export async function sendGmail(message, { timeoutMs = 5000 } = {}) {
  const raw = Buffer.from(buildMimeMessage(message)).toString('base64url');
  let timer;
  let timedOut = false;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      reject(new Error('Gmail send timed out'));
    }, timeoutMs);
  });
  const send = async () => {
    const client = getClient();
    // Refresh first: losing the race doesn't stop this function, and a slow
    // refresh must not be followed by a late send.
    await client.getAccessToken();
    if (timedOut) return;
    await client.request({
      url: SEND_URL,
      method: 'POST',
      data: { raw },
      timeout: timeoutMs,
    });
  };
  try {
    await Promise.race([send(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
