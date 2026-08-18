/**
 * Google auth and the Sheets client.
 *
 * Scope discipline: drive.file ONLY. It grants access to files this app created or the
 * user explicitly opened with it — never the client's whole Drive. It is not a
 * sensitive scope, so it avoids Google's CASA assessment (~$500-4,500/yr).
 * See project-docs/Security.md §3 before adding anything here.
 */

import { google } from 'googleapis';
import type { OAuth2Client } from 'google-auth-library';
import type { sheets_v4 } from 'googleapis';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

export interface GoogleEnv {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function readGoogleEnv(): GoogleEnv {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const redirectUri = process.env.GOOGLE_REDIRECT_URI ?? 'http://localhost:5599/oauth2callback';

  if (!clientId || !clientSecret) {
    throw new Error(
      'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set. Copy .env.example to .env and fill them in.'
    );
  }
  return { clientId, clientSecret, redirectUri };
}

export function createOAuthClient(env: GoogleEnv): OAuth2Client {
  return new google.auth.OAuth2(env.clientId, env.clientSecret, env.redirectUri);
}

/**
 * Build a Sheets client acting as one specific client business.
 *
 * Phase 1 keeps the refresh token in an env var per client. Phase 3 moves it to
 * Supabase Vault; only this function changes.
 */
export function sheetsClientFor(refreshToken: string, env: GoogleEnv): sheets_v4.Sheets {
  const auth = createOAuthClient(env);
  auth.setCredentials({ refresh_token: refreshToken });
  return google.sheets({ version: 'v4', auth });
}

/** Consent URL. `prompt: 'consent'` forces a refresh token even on re-authorisation. */
export function consentUrl(auth: OAuth2Client): string {
  return auth.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: [...SCOPES],
  });
}

/**
 * Turn a Google API failure into something safe and actionable.
 * Never let a raw error propagate into a log — it can carry request bodies, and
 * therefore customer data. See project-docs/Security.md §5.
 */
export function describeGoogleError(err: unknown): string {
  const e = err as { code?: number | string; message?: string; errors?: { reason?: string }[] };
  const code = typeof e?.code === 'number' ? e.code : Number(e?.code) || undefined;

  if (code === 401 || code === 403) {
    const reason = e?.errors?.[0]?.reason;
    if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
      return 'Google rate limit hit — try again shortly.';
    }
    return 'Google access was refused. The client may have revoked access, or the token expired. Re-run `npm run auth` for this client.';
  }
  if (code === 404) {
    return 'Spreadsheet not found. Check sheetId, and that this Google account can open it.';
  }
  if (code === 429 || code === 503) {
    return 'Google is rate limiting or temporarily unavailable — retry later.';
  }
  // Fall back to the message only, never the whole error object.
  return `Google API error${code ? ` (${code})` : ''}: ${e?.message ?? 'unknown'}`;
}
