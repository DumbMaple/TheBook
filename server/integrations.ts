import crypto from 'node:crypto';
import type { Express, Request, Response, NextFunction } from 'express';

export type OAuthProvider = 'spotify' | 'strava';

interface AuthenticatedRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
}

interface PendingOAuthState {
  nonceHash: string;
  uid: string;
  provider: OAuthProvider;
  expiresAt: number;
}

interface EncryptedTokenEnvelope {
  iv: string;
  tag: string;
  ciphertext: string;
}

interface StoredTokenPayload {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scopes: string[];
}

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;
const MAX_VAULT_ENTRIES = 5000;
export const STATE_COOKIE_NAME = 'oauth_state_nonce';

const SPOTIFY_AUTHORIZE_URL = 'https://accounts.spotify.com/authorize';
const SPOTIFY_TOKEN_URL = 'https://accounts.spotify.com/api/token';
const SPOTIFY_SCOPES = [
  'user-read-recently-played',
  'playlist-read-private',
  'playlist-read-collaborative',
  'user-read-private',
];

const STRAVA_AUTHORIZE_URL = 'https://www.strava.com/oauth/authorize';
const STRAVA_TOKEN_URL = 'https://www.strava.com/oauth/token';
const STRAVA_DEAUTHORIZE_URL = 'https://www.strava.com/oauth/deauthorize';
const STRAVA_SCOPES = ['read', 'activity:read'];

const globalStore = globalThis as typeof globalThis & {
  __theBookOAuthStates?: Map<string, PendingOAuthState>;
  __theBookTokenVault?: Map<string, EncryptedTokenEnvelope>;
  __theBookVaultKey?: Buffer;
};

const pendingStates = (globalStore.__theBookOAuthStates ??= new Map());
const tokenVault = (globalStore.__theBookTokenVault ??= new Map());
const vaultKey = (globalStore.__theBookVaultKey ??= crypto.randomBytes(32));

function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return 'http://localhost:3000';
  }
}

export function getRedirectUri(): string {
  return `${getAppUrl()}/auth/callback`;
}

function isAllowedOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function encryptTokenPayload(payload: StoredTokenPayload): EncryptedTokenEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', vaultKey, iv);
  const plaintext = JSON.stringify(payload);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

function decryptTokenPayload(env: EncryptedTokenEnvelope): StoredTokenPayload | null {
  try {
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      vaultKey,
      Buffer.from(env.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(env.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as StoredTokenPayload;
  } catch {
    return null;
  }
}

function vaultKeyFor(uid: string, provider: OAuthProvider): string {
  return `${uid}:${provider}`;
}

function saveTokens(uid: string, provider: OAuthProvider, payload: StoredTokenPayload): void {
  while (tokenVault.size >= MAX_VAULT_ENTRIES) {
    const firstKey = tokenVault.keys().next().value;
    if (!firstKey) break;
    tokenVault.delete(firstKey);
  }
  tokenVault.set(vaultKeyFor(uid, provider), encryptTokenPayload(payload));
}

function readTokens(uid: string, provider: OAuthProvider): StoredTokenPayload | null {
  const env = tokenVault.get(vaultKeyFor(uid, provider));
  if (!env) return null;
  return decryptTokenPayload(env);
}

function deleteTokens(uid: string, provider: OAuthProvider): void {
  tokenVault.delete(vaultKeyFor(uid, provider));
}

function createPendingState(uid: string, provider: OAuthProvider): { state: string; nonce: string } {
  const now = Date.now();
  pendingStates.forEach((entry, key) => {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  });
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldest = pendingStates.keys().next().value;
    if (!oldest) break;
    pendingStates.delete(oldest);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    uid,
    provider,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

function consumePendingState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): PendingOAuthState | null {
  if (!incomingState || !cookieNonce) return null;
  const entry = pendingStates.get(incomingState);
  if (!entry) return null;
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return null;

  const expected = Buffer.from(entry.nonceHash, 'utf8');
  const actual = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    return null;
  }
  return entry;
}

function isProviderConfigured(provider: OAuthProvider): boolean {
  if (provider === 'spotify') {
    return Boolean(process.env['SPOTIFY_CLIENT_ID'] && process.env['SPOTIFY_CLIENT_SECRET']);
  }
  return Boolean(process.env['STRAVA_CLIENT_ID'] && process.env['STRAVA_CLIENT_SECRET']);
}

function renderOAuthCallbackHtml(
  success: boolean,
  provider?: OAuthProvider,
  errorMessage?: string,
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS', provider }
    : { type: 'OAUTH_AUTH_ERROR', provider, error: errorMessage || 'Connection failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const heading = success ? 'Account connected' : 'Connection not completed';
  const body = success
    ? 'Returning to The Book. This window will close automatically.'
    : 'You can close this window and try again from Settings.';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>The Book — Connection</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0d1016; color: #f5f2eb; text-align: center; padding: 24px; }
      h1 { font-size: 20px; font-weight: 500; margin: 0 0 8px; }
      p { font-size: 13px; color: #9b9994; margin: 0; }
    </style>
  </head>
  <body>
    <div>
      <h1>${heading}</h1>
      <p>${body}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}

async function refreshSpotifyToken(uid: string, current: StoredTokenPayload): Promise<StoredTokenPayload | null> {
  const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
  const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret || !current.refreshToken) return null;

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const resp = await fetch(SPOTIFY_TOKEN_URL, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    }),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!data.access_token) return null;

  const updated: StoredTokenPayload = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || current.refreshToken,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : current.scopes,
  };
  saveTokens(uid, 'spotify', updated);
  return updated;
}

async function refreshStravaToken(uid: string, current: StoredTokenPayload): Promise<StoredTokenPayload | null> {
  const clientId = process.env['STRAVA_CLIENT_ID'] || '';
  const clientSecret = process.env['STRAVA_CLIENT_SECRET'] || '';
  if (!clientId || !clientSecret || !current.refreshToken) return null;

  const resp = await fetch(STRAVA_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
      refresh_token: current.refreshToken,
    }),
  });
  if (!resp.ok) return null;
  const data = (await resp.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_at?: number;
  };
  if (!data.access_token) return null;

  const updated: StoredTokenPayload = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || current.refreshToken,
    expiresAt: (data.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
    scopes: current.scopes,
  };
  saveTokens(uid, 'strava', updated);
  return updated;
}

async function getValidAccessToken(uid: string, provider: OAuthProvider): Promise<StoredTokenPayload | null> {
  const current = readTokens(uid, provider);
  if (!current) return null;
  if (current.expiresAt - Date.now() > 60_000) return current;
  return provider === 'spotify'
    ? refreshSpotifyToken(uid, current)
    : refreshStravaToken(uid, current);
}

async function fetchSpotifySummary(uid: string) {
  const token = await getValidAccessToken(uid, 'spotify');
  if (!token) {
    return { ok: false as const, status: 401, code: 'TOKEN_MISSING', error: 'Reconnect Spotify to refresh access.' };
  }

  const headers = { Authorization: `Bearer ${token.accessToken}` };
  const notes: string[] = [];

  const profileResp = await fetch('https://api.spotify.com/v1/me', { headers });
  if (profileResp.status === 401) {
    return { ok: false as const, status: 401, code: 'TOKEN_EXPIRED', error: 'Spotify access expired. Please reconnect.' };
  }
  const accountName = profileResp.ok
    ? String(((await profileResp.json()) as { display_name?: string; id?: string }).display_name || 'Spotify User')
    : 'Spotify User';

  let recentTracks: Array<{
    id: string;
    name: string;
    artist: string;
    album: string;
    playedAt: string;
    url: string;
    durationMs: number;
    imageUrl?: string;
  }> = [];
  const artistIds = new Set<string>();

  const recentResp = await fetch('https://api.spotify.com/v1/me/player/recently-played?limit=50', { headers });
  if (recentResp.ok) {
    const recentData = (await recentResp.json()) as {
      items?: Array<{
        played_at?: string;
        track?: {
          id?: string;
          name?: string;
          duration_ms?: number;
          external_urls?: { spotify?: string };
          artists?: Array<{ id?: string; name?: string }>;
          album?: { name?: string; images?: Array<{ url?: string; width?: number }> };
        };
      }>;
    };
    const seen = new Set<string>();
    for (const item of recentData.items || []) {
      const t = item.track;
      if (!t?.id || !t.name) continue;
      const playedAt = String(item.played_at || '');
      const key = `${t.id}:${playedAt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const url = String(t.external_urls?.spotify || '');
      const firstArtistId = t.artists?.[0]?.id;
      if (firstArtistId && artistIds.size < 50) artistIds.add(String(firstArtistId));
      const rawImg = String(t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '');
      const imageUrl = rawImg.startsWith('https://i.scdn.co/') ? rawImg : undefined;
      recentTracks.push({
        id: t.id,
        name: t.name.slice(0, 120),
        artist: (t.artists || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 120) || 'Unknown',
        album: String(t.album?.name || '').slice(0, 120),
        playedAt,
        url: url.startsWith('https://open.spotify.com/') ? url : '',
        durationMs: Number(t.duration_ms) || 0,
        ...(imageUrl ? { imageUrl } : {}),
      });
    }
  } else if (recentResp.status === 403) {
    notes.push('Recently played tracks are restricted on this Spotify app tier.');
  }

  // Optional batched genre lookup (gracefully skipped on 403/newer dev-mode restrictions)
  let genres: string[] = [];
  if (artistIds.size > 0) {
    try {
      const idsParam = Array.from(artistIds).slice(0, 50).join(',');
      const artistsResp = await fetch(`https://api.spotify.com/v1/artists?ids=${encodeURIComponent(idsParam)}`, {
        headers,
      });
      if (artistsResp.ok) {
        const artistData = (await artistsResp.json()) as {
          artists?: Array<{ genres?: string[] }>;
        };
        const genreCounts = new Map<string, number>();
        for (const a of artistData.artists || []) {
          for (const g of a?.genres || []) {
            const clean = String(g).trim().slice(0, 40);
            if (!clean) continue;
            genreCounts.set(clean, (genreCounts.get(clean) || 0) + 1);
          }
        }
        genres = Array.from(genreCounts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([g]) => g);
      }
    } catch {
      // Optional enrichment failure never blocks sync
    }
  }

  let playlists: Array<{
    id: string;
    name: string;
    trackCount: number | null;
    url: string;
    owner: string;
  }> = [];

  const playlistResp = await fetch('https://api.spotify.com/v1/me/playlists?limit=12', { headers });
  if (playlistResp.ok) {
    const playlistData = (await playlistResp.json()) as {
      items?: Array<{
        id?: string;
        name?: string;
        tracks?: { total?: number | null };
        items?: { total?: number | null };
        external_urls?: { spotify?: string };
        owner?: { display_name?: string };
      }>;
    };
    const firstRaw = playlistData.items?.[0];
    if (firstRaw) {
      console.info(
        '[spotify/playlists] sample keys:',
        Object.keys(firstRaw).join(','),
        'tracks.total=',
        firstRaw.tracks?.total,
        'items.total=',
        firstRaw.items?.total,
      );
    }
    playlists = (playlistData.items || [])
      .filter((p) => Boolean(p?.id && p?.name))
      .map((p) => {
        const url = String(p.external_urls?.spotify || '');
        const rawItemsTotal = p.items?.total;
        const rawTracksTotal = p.tracks?.total;
        const resolvedTotal =
          typeof rawItemsTotal === 'number' && Number.isFinite(rawItemsTotal) && rawItemsTotal >= 0
            ? rawItemsTotal
            : typeof rawTracksTotal === 'number' && Number.isFinite(rawTracksTotal) && rawTracksTotal >= 0
              ? rawTracksTotal
              : null;
        return {
          id: String(p.id),
          name: String(p.name).slice(0, 120),
          trackCount: resolvedTotal,
          url: url.startsWith('https://open.spotify.com/') ? url : '',
          owner: String(p.owner?.display_name || 'You').slice(0, 80),
        };
      });
  } else if (playlistResp.status === 403) {
    notes.push('Playlist list is restricted by Spotify app permissions.');
  }

  const totalRecentMinutes = Math.round(
    recentTracks.reduce((acc, t) => acc + (t.durationMs || 0), 0) / 60000,
  );
  const artistCounts = new Map<string, number>();
  for (const t of recentTracks) {
    if (!t.artist || t.artist === 'Unknown') continue;
    artistCounts.set(t.artist, (artistCounts.get(t.artist) || 0) + 1);
  }
  const topArtists = Array.from(artistCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({ name, count }));
  const topArtist = topArtists[0]?.name || '';

  return {
    ok: true as const,
    accountLabel: accountName,
    scopes: token.scopes,
    summary: {
      accountName,
      recentTracks,
      playlists,
      totalRecentMinutes,
      topArtist,
      topArtists,
      ...(genres.length > 0 ? { genres } : {}),
      partialAccessNote: notes.length ? notes.join(' ') : undefined,
    },
  };
}

async function fetchStravaSummary(uid: string) {
  const token = await getValidAccessToken(uid, 'strava');
  if (!token) {
    return { ok: false as const, status: 401, code: 'TOKEN_MISSING', error: 'Reconnect Strava to refresh access.' };
  }

  const headers = { Authorization: `Bearer ${token.accessToken}` };
  const athleteResp = await fetch('https://www.strava.com/api/v3/athlete', { headers });
  if (athleteResp.status === 401) {
    return { ok: false as const, status: 401, code: 'TOKEN_EXPIRED', error: 'Strava access expired. Please reconnect.' };
  }
  if (athleteResp.status === 429) {
    return { ok: false as const, status: 429, code: 'RATE_LIMITED', error: 'Strava rate limit reached. Try again in a few minutes.' };
  }

  let athleteName = 'Strava Athlete';
  if (athleteResp.ok) {
    const a = (await athleteResp.json()) as { firstname?: string; lastname?: string; username?: string };
    athleteName = [a.firstname, a.lastname].filter(Boolean).join(' ').trim() || a.username || 'Strava Athlete';
  }

  const actsResp = await fetch('https://www.strava.com/api/v3/athlete/activities?per_page=20', { headers });
  if (actsResp.status === 429) {
    return { ok: false as const, status: 429, code: 'RATE_LIMITED', error: 'Strava rate limit reached. Try again in a few minutes.' };
  }
  if (!actsResp.ok) {
    return { ok: false as const, status: 500, code: 'UPSTREAM_ERROR', error: 'Could not read Strava activities right now.' };
  }

  const rawActs = (await actsResp.json()) as Array<{
    id?: number | string;
    name?: string;
    sport_type?: string;
    type?: string;
    distance?: number;
    moving_time?: number;
    start_date?: string;
    total_elevation_gain?: number;
  }>;

  const seen = new Set<string>();
  const recentActivities = (Array.isArray(rawActs) ? rawActs : [])
    .filter((a) => a && a.id !== undefined)
    .filter((a) => {
      const id = String(a.id);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .map((a) => ({
      id: String(a.id),
      name: String(a.name || 'Activity').slice(0, 120),
      type: String(a.sport_type || a.type || 'Workout').slice(0, 40),
      distanceMeters: Math.max(0, Number(a.distance) || 0),
      movingTimeSeconds: Math.max(0, Number(a.moving_time) || 0),
      startDate: String(a.start_date || ''),
      elevationGainMeters: Math.max(0, Number(a.total_elevation_gain) || 0),
    }));

  const weekAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const thisWeek = recentActivities.filter((a) => {
    const ts = Date.parse(a.startDate);
    return !Number.isNaN(ts) && ts >= weekAgoMs;
  });

  const weeklyTypes: Record<string, number> = {};
  for (const a of thisWeek) {
    weeklyTypes[a.type] = (weeklyTypes[a.type] || 0) + 1;
  }

  const weeklyDistanceKm =
    Math.round((thisWeek.reduce((acc, a) => acc + a.distanceMeters, 0) / 1000) * 10) / 10;
  const weeklyDurationMinutes = Math.round(
    thisWeek.reduce((acc, a) => acc + a.movingTimeSeconds, 0) / 60,
  );

  return {
    ok: true as const,
    accountLabel: athleteName,
    scopes: token.scopes,
    summary: {
      athleteName,
      recentActivities: recentActivities.slice(0, 12),
      weeklyActivityCount: thisWeek.length,
      weeklyDistanceKm,
      weeklyDurationMinutes,
      weeklyTypes,
    },
  };
}

export function mountIntegrationRoutes(
  app: Express,
  requireVerifiedFirebaseAuth: (req: AuthenticatedRequest, res: Response, next: NextFunction) => Promise<void>,
  rateLimiter: (req: Request, res: Response, next: NextFunction) => void,
  options?: {
    isSpotifyApproved?: (
      uid: string,
      email: string | undefined,
      idToken: string | undefined,
    ) => Promise<boolean>;
  },
): void {
  const isProduction = process.env['NODE_ENV'] === 'production';
  const useSecureCookies = isProduction || getExpectedOrigin().startsWith('https://');
  const getStateCookieOptions = (req: Request) => {
    const secure = useSecureCookies || req.secure;
    return {
      httpOnly: true,
      secure,
      sameSite: (secure ? 'none' : 'lax') as 'none' | 'lax',
      path: '/auth/callback',
    };
  };

  // Public non-secret config check
  app.get('/api/integrations/config', (_req, res) => {
    res.json({
      spotifyConfigured: isProviderConfigured('spotify'),
      stravaConfigured: isProviderConfigured('strava'),
      callbackUrl: getRedirectUri(),
    });
  });

  // Live session status for current authenticated user
  app.get('/api/integrations/status', rateLimiter, requireVerifiedFirebaseAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUid || '';
    const spotifyToken = readTokens(uid, 'spotify');
    const stravaToken = readTokens(uid, 'strava');
    res.json({
      spotify: {
        configured: isProviderConfigured('spotify'),
        tokenPresent: Boolean(spotifyToken),
        scopes: spotifyToken?.scopes || [],
      },
      strava: {
        configured: isProviderConfigured('strava'),
        tokenPresent: Boolean(stravaToken),
        scopes: stravaToken?.scopes || [],
      },
    });
  });

  // Mint provider OAuth URL + browser-bound CSRF state cookie
  app.get(
    '/api/integrations/:provider/auth-url',
    rateLimiter,
    requireVerifiedFirebaseAuth,
    (req: AuthenticatedRequest, res) => {
      const providerParam = String(req.params['provider'] || '');
      if (providerParam !== 'spotify' && providerParam !== 'strava') {
        res.status(400).json({ error: 'Unsupported integration provider.' });
        return;
      }
      const provider: OAuthProvider = providerParam;
      const uid = req.authUid || '';
      if (!uid) {
        res.status(401).json({ error: 'Sign in required.' });
        return;
      }

      if (!isProviderConfigured(provider)) {
        const keyPrefix = provider === 'spotify' ? 'SPOTIFY' : 'STRAVA';
        res.status(503).json({
          error: `${provider === 'spotify' ? 'Spotify' : 'Strava'} requires ${keyPrefix}_CLIENT_ID and ${keyPrefix}_CLIENT_SECRET in Settings > Secrets.`,
        });
        return;
      }

      const { state, nonce } = createPendingState(uid, provider);
      res.cookie(STATE_COOKIE_NAME, nonce, {
        ...getStateCookieOptions(req),
        maxAge: STATE_TTL_MS,
      });

      const redirectUri = getRedirectUri();
      if (provider === 'spotify') {
        const params = new URLSearchParams({
          client_id: process.env['SPOTIFY_CLIENT_ID'] || '',
          response_type: 'code',
          redirect_uri: redirectUri,
          scope: SPOTIFY_SCOPES.join(' '),
          state,
          show_dialog: 'true',
        });
        res.json({ url: `${SPOTIFY_AUTHORIZE_URL}?${params.toString()}` });
        return;
      }

      const params = new URLSearchParams({
        client_id: process.env['STRAVA_CLIENT_ID'] || '',
        response_type: 'code',
        redirect_uri: redirectUri,
        approval_prompt: 'auto',
        scope: STRAVA_SCOPES.join(','),
        state,
      });
      res.json({ url: `${STRAVA_AUTHORIZE_URL}?${params.toString()}` });
    },
  );

  // Unified OAuth callback (both with and without trailing slash)
  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
    const stateNonce = cookies?.[STATE_COOKIE_NAME];

    res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));

    const pending = consumePendingState(state, stateNonce);
    if (error || !code || !pending) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, pending?.provider, error || 'Invalid or expired OAuth state'));
      return;
    }

    const { uid, provider } = pending;
    const redirectUri = getRedirectUri();

    try {
      if (provider === 'spotify') {
        const clientId = process.env['SPOTIFY_CLIENT_ID'] || '';
        const clientSecret = process.env['SPOTIFY_CLIENT_SECRET'] || '';
        const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
        const tokenResp = await fetch(SPOTIFY_TOKEN_URL, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basic}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'authorization_code',
            code,
            redirect_uri: redirectUri,
          }),
        });
        const data = (await tokenResp.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          scope?: string;
          error?: string;
        };
        if (!tokenResp.ok || !data.access_token) {
          throw new Error(data.error || 'Spotify token exchange failed');
        }
        saveTokens(uid, 'spotify', {
          accessToken: data.access_token,
          refreshToken: data.refresh_token || '',
          expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
          scopes: data.scope ? data.scope.split(/\s+/).filter(Boolean) : SPOTIFY_SCOPES,
        });
      } else {
        const tokenResp = await fetch(STRAVA_TOKEN_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: process.env['STRAVA_CLIENT_ID'] || '',
            client_secret: process.env['STRAVA_CLIENT_SECRET'] || '',
            code,
            grant_type: 'authorization_code',
          }),
        });
        const data = (await tokenResp.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_at?: number;
          error?: string;
        };
        if (!tokenResp.ok || !data.access_token) {
          throw new Error(data.error || 'Strava token exchange failed');
        }
        saveTokens(uid, 'strava', {
          accessToken: data.access_token,
          refreshToken: data.refresh_token || '',
          expiresAt: (data.expires_at ?? Math.floor(Date.now() / 1000) + 3600) * 1000,
          scopes: STRAVA_SCOPES,
        });
      }

      res.type('html').send(renderOAuthCallbackHtml(true, provider));
    } catch (err) {
      console.error('[oauth/callback error]', provider, err instanceof Error ? err.message : String(err));
      // Avoid 502/503/504: AI Studio's Nginx proxy intercepts those with warmup.html.
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, provider, 'Token exchange failed. Check client credentials.'));
    }
  });

  // Spotify track search proxy for Spotify Alarm picker
  app.get(
    '/api/integrations/spotify/search',
    rateLimiter,
    requireVerifiedFirebaseAuth,
    async (req: AuthenticatedRequest, res) => {
      const q = typeof req.query['q'] === 'string' ? req.query['q'].trim().slice(0, 100) : '';
      if (!q) {
        res.status(400).json({ error: 'Enter a song or artist to search.' });
        return;
      }
      const uid = req.authUid || '';
      if (options?.isSpotifyApproved) {
        const approved = await options.isSpotifyApproved(uid, req.authEmail, req.authIdToken);
        if (!approved) {
          res.status(403).json({
            error: 'Spotify access has not been approved for this account yet.',
            code: 'ACCESS_NOT_APPROVED',
          });
          return;
        }
      }
      const token = await getValidAccessToken(uid, 'spotify');
      if (!token) {
        res.status(401).json({ error: 'Connect Spotify first to search tracks.' });
        return;
      }
      try {
        const searchResp = await fetch(
          `https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(q)}`,
          { headers: { Authorization: `Bearer ${token.accessToken}` } },
        );
        if (!searchResp.ok) {
          res.status(searchResp.status === 401 ? 401 : 502).json({
            error:
              searchResp.status === 401
                ? 'Spotify access expired. Please reconnect.'
                : 'Spotify search is unavailable right now.',
          });
          return;
        }
        const data = (await searchResp.json()) as {
          tracks?: {
            items?: Array<{
              id?: string;
              name?: string;
              duration_ms?: number;
              external_urls?: { spotify?: string };
              artists?: Array<{ name?: string }>;
              album?: { name?: string; images?: Array<{ url?: string }> };
            }>;
          };
        };
        const tracks = (data.tracks?.items || [])
          .filter((t) => Boolean(t?.id && t?.name))
          .map((t) => {
            const rawImg = String(t.album?.images?.[1]?.url || t.album?.images?.[0]?.url || '');
            const url = String(t.external_urls?.spotify || '');
            return {
              id: String(t.id),
              name: String(t.name).slice(0, 120),
              artist: (t.artists || []).map((a) => a.name).filter(Boolean).join(', ').slice(0, 120) || 'Unknown',
              album: String(t.album?.name || '').slice(0, 120),
              durationMs: Number(t.duration_ms) || 0,
              url: url.startsWith('https://open.spotify.com/') ? url : '',
              imageUrl: rawImg.startsWith('https://i.scdn.co/') ? rawImg : '',
            };
          });
        res.json({ tracks });
      } catch (err) {
        console.error('[spotify/search error]', err instanceof Error ? err.message : String(err));
        res.status(500).json({ error: 'Could not reach Spotify search right now.' });
      }
    },
  );

  // Sync data from provider API using server-side encrypted token
  app.post(
    '/api/integrations/:provider/sync',
    rateLimiter,
    requireVerifiedFirebaseAuth,
    async (req: AuthenticatedRequest, res) => {
      const providerParam = String(req.params['provider'] || '');
      if (providerParam !== 'spotify' && providerParam !== 'strava') {
        res.status(400).json({ error: 'Unsupported integration provider.' });
        return;
      }
      const uid = req.authUid || '';
      if (providerParam === 'spotify' && options?.isSpotifyApproved) {
        const approved = await options.isSpotifyApproved(uid, req.authEmail, req.authIdToken);
        if (!approved) {
          res.status(403).json({
            error: 'Spotify access has not been approved for this account yet.',
            code: 'ACCESS_NOT_APPROVED',
          });
          return;
        }
      }
      try {
        const result =
          providerParam === 'spotify'
            ? await fetchSpotifySummary(uid)
            : await fetchStravaSummary(uid);

        if (!result.ok) {
          res.status(result.status).json({ error: result.error, code: result.code });
          return;
        }
        res.json({
          provider: providerParam,
          accountLabel: result.accountLabel,
          scopes: result.scopes,
          syncedAt: new Date().toISOString(),
          summary: result.summary,
        });
      } catch (err) {
        console.error('[integration/sync error]', providerParam, err instanceof Error ? err.message : String(err));
        res.status(500).json({ error: 'Temporary error reaching provider. Please retry.' });
      }
    },
  );

  // Disconnect & revoke provider token server-side
  app.post(
    '/api/integrations/:provider/disconnect',
    rateLimiter,
    requireVerifiedFirebaseAuth,
    async (req: AuthenticatedRequest, res) => {
      if (req.headers.origin && !isAllowedOrigin(req.headers.origin)) {
        res.status(403).json({ error: 'Forbidden origin' });
        return;
      }
      const providerParam = String(req.params['provider'] || '');
      if (providerParam !== 'spotify' && providerParam !== 'strava') {
        res.status(400).json({ error: 'Unsupported integration provider.' });
        return;
      }
      const uid = req.authUid || '';
      const current = readTokens(uid, providerParam);
      if (providerParam === 'strava' && current?.accessToken) {
        try {
          await fetch(STRAVA_DEAUTHORIZE_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({ access_token: current.accessToken }),
          });
        } catch {
          // Local disconnect still proceeds cleanly
        }
      }
      deleteTokens(uid, providerParam);
      res.json({ disconnected: true, provider: providerParam });
    },
  );

  // Architectural endpoint for future Android/iOS native Screen Time companion app
  app.post(
    '/api/integrations/screentime/companion-ingest',
    rateLimiter,
    requireVerifiedFirebaseAuth,
    (req: AuthenticatedRequest, res) => {
      const body = typeof req.body === 'object' && req.body !== null ? (req.body as Record<string, unknown>) : {};
      const date = typeof body['date'] === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body['date']) ? body['date'] : '';
      const source =
        body['source'] === 'android-companion' || body['source'] === 'ios-companion'
          ? body['source']
          : null;
      const totalMinutes = Math.max(0, Math.min(1440, Math.round(Number(body['totalMinutes']) || 0)));
      if (!date || !source) {
        res.status(400).json({ error: 'Expected date (YYYY-MM-DD) and source (android-companion or ios-companion).' });
        return;
      }
      const rawApps = Array.isArray(body['apps']) ? body['apps'] : [];
      const apps = rawApps
        .slice(0, 20)
        .map((a) => {
          const rec = typeof a === 'object' && a !== null ? (a as Record<string, unknown>) : {};
          return {
            appName: String(rec['appName'] || '').trim().slice(0, 60),
            minutes: Math.max(0, Math.min(1440, Math.round(Number(rec['minutes']) || 0))),
            category: String(rec['category'] || 'General').trim().slice(0, 40) || 'General',
          };
        })
        .filter((a) => a.appName && a.minutes > 0);

      res.json({
        accepted: true,
        log: {
          date,
          source,
          totalMinutes,
          screenFreeMinutes: Math.max(0, 960 - totalMinutes),
          apps,
        },
      });
    },
  );
}
