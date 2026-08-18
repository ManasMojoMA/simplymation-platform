/**
 * One-time Google authorisation for a client business.
 *
 * Run this WITH the owner, on their machine or with them watching, signed into THEIR
 * Google account. What they approve is visible to them in their own Google security
 * settings and revocable in one click — which is the mechanical basis for the
 * "you are not locked in" promise on the playbook page.
 *
 *   npm run auth -- sharma-tyre-house
 *
 * Prints a refresh token to paste into .env. Phase 3 moves this into the console's
 * OAuth callback and Supabase Vault.
 */

import 'dotenv/config';
import { createServer } from 'node:http';
import { URL } from 'node:url';
import { consentUrl, createOAuthClient, readGoogleEnv } from '../lib/google.js';

const clientKey = process.argv[2];

if (!clientKey) {
  console.error('Usage: npm run auth -- <client-key>   e.g. npm run auth -- sharma-tyre-house');
  process.exit(1);
}

const env = readGoogleEnv();
const auth = createOAuthClient(env);
const redirect = new URL(env.redirectUri);
const port = Number(redirect.port || 80);

const server = createServer((req, res) => {
  if (!req.url) return;
  const url = new URL(req.url, env.redirectUri);
  if (url.pathname !== redirect.pathname) {
    res.writeHead(404).end();
    return;
  }

  const code = url.searchParams.get('code');
  const error = url.searchParams.get('error');

  if (error || !code) {
    res.writeHead(400, { 'Content-Type': 'text/html' });
    res.end('<h1>Authorisation cancelled</h1><p>You can close this tab.</p>');
    console.error(`\n✗ Authorisation failed: ${error ?? 'no code returned'}`);
    server.close();
    process.exit(1);
  }

  auth
    .getToken(code)
    .then(({ tokens }) => {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(
        '<h1>Connected</h1><p>Simplymation can now read and write the sheets you choose. ' +
          'You can close this tab.</p>'
      );

      if (!tokens.refresh_token) {
        console.error(
          '\n✗ Google returned no refresh token.\n' +
            '  This happens when the account has already authorised this app.\n' +
            '  Remove access at https://myaccount.google.com/permissions and run again.'
        );
        process.exit(1);
      }

      const envVar = `GOOGLE_REFRESH_TOKEN_${clientKey.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
      console.log('\n✓ Connected.\n');
      console.log('Add this line to your .env file:\n');
      console.log(`${envVar}=${tokens.refresh_token}\n`);
      console.log('Treat it like a password. Never commit it.\n');
      server.close();
      process.exit(0);
    })
    .catch((err: unknown) => {
      res.writeHead(500).end('Token exchange failed. You can close this tab.');
      console.error('\n✗ Token exchange failed:', (err as Error).message);
      server.close();
      process.exit(1);
    });
});

server.listen(port, () => {
  console.log(`\nAuthorising: ${clientKey}`);
  console.log('\nSign in as the BUSINESS OWNER, not yourself.\n');
  console.log('Open this URL:\n');
  console.log(consentUrl(auth));
  console.log(`\nWaiting on ${env.redirectUri} ...\n`);
});
