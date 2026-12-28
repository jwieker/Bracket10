/**
 * One-time setup for the confirmation email (docs/features/email-workflow.md).
 *
 *   node --env-file=.env scripts/gmail-authorize.js
 *     Signs in once and prints GMAIL_REFRESH_TOKEN.
 *   node --env-file=.env scripts/gmail-authorize.js --test you@example.com
 *     Sends a test message with the configured token.
 *
 * Needs GMAIL_CLIENT_ID / GMAIL_CLIENT_SECRET from a "Desktop app" OAuth client.
 */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { CodeChallengeMethod, OAuth2Client } from 'google-auth-library';
import { GMAIL_SEND_SCOPE, sendGmail } from '../src/utils/gmailClient.js';

const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET } = process.env;
if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET) {
  console.error('Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET first.');
  process.exit(1);
}

const testIndex = process.argv.indexOf('--test');
if (testIndex !== -1) {
  if (!process.argv[testIndex + 1]) {
    console.error('Usage: gmail-authorize.js --test you@example.com');
    process.exit(1);
  }
  await sendGmail(
    {
      to: process.argv[testIndex + 1],
      subject: 'Bracket email test',
      text: 'Gmail sending works.',
    },
    { timeoutMs: 20000 },
  );
  console.log('Sent.');
} else {
  await authorize();
}

async function authorize() {
  const state = randomBytes(16).toString('hex');
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const redirectUri = `http://127.0.0.1:${server.address().port}`;
  const client = new OAuth2Client(
    GMAIL_CLIENT_ID,
    GMAIL_CLIENT_SECRET,
    redirectUri,
  );
  const { codeVerifier, codeChallenge } =
    await client.generateCodeVerifierAsync();

  console.log('Open this in your browser and approve sending:\n');
  console.log(
    client.generateAuthUrl({
      access_type: 'offline',
      prompt: 'consent',
      scope: [GMAIL_SEND_SCOPE],
      state,
      code_challenge: codeChallenge,
      code_challenge_method: CodeChallengeMethod.S256,
    }),
  );

  const code = await new Promise((resolve, reject) => {
    server.on('request', (req, res) => {
      const params = new URL(req.url, redirectUri).searchParams;
      if (params.get('state') !== state) {
        res.writeHead(400).end();
        return;
      }
      res.end('Done. You can close this tab.');
      const value = params.get('code');
      if (value) resolve(value);
      else reject(new Error(params.get('error') || 'No code returned'));
    });
  });
  server.close();

  const { tokens } = await client.getToken({ code, codeVerifier });
  console.log(
    `\nAdd this as a secret on the server:\nGMAIL_REFRESH_TOKEN=${tokens.refresh_token}`,
  );
}
