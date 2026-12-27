import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { sendNotification, setVapidDetails } from 'web-push';
import { getSpotifyOwnerEmail, isSpotifyOwnerEmail } from './spotifyAccess.ts';

export interface PushAuthRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
}

interface StoredPushSub {
  id: string;
  ownerUid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  createdAt: string;
}

interface EncryptedEnvelope {
  iv: string;
  tag: string;
  ciphertext: string;
}

interface ServiceAccountCreds {
  client_email: string;
  private_key: string;
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, { stringValue?: string; timestampValue?: string }>;
  createTime?: string;
}

const globalPushStore = globalThis as typeof globalThis & {
  __theBookOwnerPushCache?: Map<string, EncryptedEnvelope>;
  __theBookPushVaultKey?: Buffer;
  __theBookSaTokenCache?: { token: string; expiresAt: number };
};

const ownerPushCache = (globalPushStore.__theBookOwnerPushCache ??= new Map());
const pushVaultKey = (globalPushStore.__theBookPushVaultKey ??= crypto.randomBytes(32));

const MAX_OWNER_DEVICES = 15;

function encryptSub(sub: StoredPushSub): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', pushVaultKey, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(sub), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ct.toString('base64'),
  };
}

function decryptSub(env: EncryptedEnvelope): StoredPushSub | null {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', pushVaultKey, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const raw = Buffer.concat([decipher.update(Buffer.from(env.ciphertext, 'base64')), decipher.final()]);
    return JSON.parse(raw.toString('utf8')) as StoredPushSub;
  } catch {
    return null;
  }
}

export function hashSubscriptionId(endpoint: string): string {
  return `sub_${crypto.createHash('sha256').update(endpoint, 'utf8').digest('hex').slice(0, 32)}`;
}

function getVapidConfig(): { configured: boolean; publicKey: string; privateKey: string; subject: string } {
  const publicKey = (process.env['VAPID_PUBLIC_KEY'] || '').trim();
  const privateKey = (process.env['VAPID_PRIVATE_KEY'] || '').trim();
  const rawSubject = (process.env['VAPID_SUBJECT'] || '').trim();
  const subject = rawSubject || `mailto:${getSpotifyOwnerEmail()}`;
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey,
    privateKey,
    subject,
  };
}

function parseServiceAccount(): ServiceAccountCreds | null {
  const raw = (process.env['FIREBASE_SERVICE_ACCOUNT_JSON'] || '').trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccountCreds>;
    if (
      typeof parsed.client_email === 'string' &&
      parsed.client_email.includes('@') &&
      typeof parsed.private_key === 'string' &&
      parsed.private_key.includes('BEGIN PRIVATE KEY')
    ) {
      return {
        client_email: parsed.client_email,
        private_key: parsed.private_key.replace(/\\n/g, '\n'),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function base64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

async function getServiceAccountAccessToken(): Promise<string | null> {
  const sa = parseServiceAccount();
  if (!sa) return null;

  const nowMs = Date.now();
  const cached = globalPushStore.__theBookSaTokenCache;
  if (cached && cached.expiresAt - nowMs > 60_000) {
    return cached.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${base64Url(signer.sign(sa.private_key))}`;

  try {
    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    });
    if (!resp.ok) return null;
    const data = (await resp.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) return null;
    globalPushStore.__theBookSaTokenCache = {
      token: data.access_token,
      expiresAt: nowMs + (data.expires_in ?? 3600) * 1000,
    };
    return data.access_token;
  } catch {
    return null;
  }
}

function docToSub(doc: FirestoreRestDoc): StoredPushSub | null {
  const f = doc.fields;
  if (!f?.endpoint?.stringValue || !f?.p256dh?.stringValue || !f?.auth?.stringValue) return null;
  const id = String(doc.name || '').split('/').pop() || hashSubscriptionId(f.endpoint.stringValue);
  return {
    id,
    ownerUid: String(f.ownerUid?.stringValue || ''),
    endpoint: f.endpoint.stringValue,
    p256dh: f.p256dh.stringValue,
    auth: f.auth.stringValue,
    ...(f.userAgent?.stringValue ? { userAgent: f.userAgent.stringValue } : {}),
    createdAt: f.createdAt?.timestampValue || doc.createTime || new Date().toISOString(),
  };
}

function isValidPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && endpoint.length >= 10 && endpoint.length <= 1000;
  } catch {
    return false;
  }
}

export function createPushNotificationService(projectId: string, databaseId: string) {
  const dbId = databaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  const collectionUrl = `${baseUrl}/ownerPushSubscriptions`;
  const commitUrl = `${baseUrl}:commit`;
  const docFullPath = (id: string) =>
    `projects/${projectId}/databases/${dbId}/documents/ownerPushSubscriptions/${id}`;

  function syncCache(subs: StoredPushSub[]): void {
    ownerPushCache.clear();
    for (const s of subs.slice(0, MAX_OWNER_DEVICES)) {
      ownerPushCache.set(s.id, encryptSub(s));
    }
  }

  function readCachedSubs(): StoredPushSub[] {
    const out: StoredPushSub[] = [];
    for (const env of ownerPushCache.values()) {
      const sub = decryptSub(env);
      if (sub) out.push(sub);
    }
    return out;
  }

  async function listSubsFromFirestore(bearerToken: string): Promise<{ ok: true; subs: StoredPushSub[] } | { ok: false; status: number; error: string }> {
    const resp = await fetch(`${collectionUrl}?pageSize=50`, {
      headers: { Authorization: `Bearer ${bearerToken}` },
    });
    if (resp.status === 403) {
      return {
        ok: false,
        status: 503,
        error: 'Deploy updated firestore.rules to the named database to enable push subscriptions.',
      };
    }
    if (!resp.ok) {
      return { ok: false, status: 502, error: 'Unable to load push subscriptions from Firestore.' };
    }
    const data = (await resp.json()) as { documents?: FirestoreRestDoc[] };
    const subs = (data.documents || [])
      .map(docToSub)
      .filter((s): s is StoredPushSub => Boolean(s));
    syncCache(subs);
    return { ok: true, subs };
  }

  async function deleteSubFromFirestore(id: string, bearerToken: string): Promise<void> {
    await fetch(`${collectionUrl}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearerToken}` },
    }).catch(() => {});
  }

  async function sendPayloadToOwnerDevices(payload: {
    title: string;
    body: string;
    url: string;
    tag?: string;
  }): Promise<{ notified: boolean; sentCount: number; totalDevices: number; note?: string }> {
    const vapid = getVapidConfig();
    if (!vapid.configured) {
      return {
        notified: false,
        sentCount: 0,
        totalDevices: 0,
        note: 'Browser push keys (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) are not configured on the server yet.',
      };
    }

    setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

    let subs: StoredPushSub[] = [];
    let saToken: string | null = null;
    if (parseServiceAccount()) {
      saToken = await getServiceAccountAccessToken();
      if (saToken) {
        const res = await listSubsFromFirestore(saToken);
        if (res.ok) subs = res.subs;
      }
    }
    if (subs.length === 0) {
      subs = readCachedSubs();
    }

    if (subs.length === 0) {
      return {
        notified: false,
        sentCount: 0,
        totalDevices: 0,
        note: saToken
          ? 'No owner devices are subscribed to browser push notifications yet.'
          : 'No active owner device subscription found in memory (enable push in Settings or configure FIREBASE_SERVICE_ACCOUNT_JSON for restart persistence).',
      };
    }

    const encodedPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url,
      tag: payload.tag || 'thebook-spotify-request',
    });

    let sentCount = 0;
    const expiredIds: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            encodedPayload,
            { TTL: 86400 },
          );
          sentCount += 1;
        } catch (err) {
          const statusCode =
            typeof err === 'object' && err !== null && 'statusCode' in err
              ? Number((err as { statusCode?: number }).statusCode)
              : 0;
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.push(sub.id);
          } else {
            console.error('[push send error]', statusCode, err instanceof Error ? err.message : String(err));
          }
        }
      }),
    );

    // Clean up expired subscriptions automatically
    for (const id of expiredIds) {
      ownerPushCache.delete(id);
      if (saToken) {
        await deleteSubFromFirestore(id, saToken);
      }
    }

    return {
      notified: sentCount > 0,
      sentCount,
      totalDevices: subs.length,
      ...(sentCount === 0 ? { note: 'Could not deliver push alert to registered devices.' } : {}),
    };
  }

  async function notifyOwnerNewSpotifyRequest() {
    return sendPayloadToOwnerDevices({
      title: 'New Spotify Access Request',
      body: 'Someone has requested Spotify access on TheBook.',
      url: '/#spotify?tab=requests',
      tag: 'thebook-spotify-access-request',
    });
  }

  function mountRoutes(
    app: Express,
    requireVerifiedFirebaseAuth: (req: PushAuthRequest, res: Response, next: NextFunction) => Promise<void>,
    rateLimiter: (req: Request, res: Response, next: NextFunction) => void,
  ): void {
    // Public: only exposes VAPID public key (private key NEVER leaves the server)
    app.get('/api/push/vapid-public-key', (_req, res) => {
      const vapid = getVapidConfig();
      res.json({
        configured: vapid.configured,
        publicKey: vapid.configured ? vapid.publicKey : null,
      });
    });

    // Status for signed-in user (never exposes owner device counts/endpoints to non-owners)
    app.get(
      '/api/push/status',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const isOwner = isSpotifyOwnerEmail(req.authEmail);
        const vapid = getVapidConfig();
        if (!isOwner) {
          res.json({
            isOwner: false,
            configured: vapid.configured,
            persistentStoreConfigured: Boolean(parseServiceAccount()),
            deviceCount: 0,
            endpoints: [],
          });
          return;
        }

        const listRes = await listSubsFromFirestore(req.authIdToken || '');
        if (!listRes.ok) {
          res.status(listRes.status).json({
            isOwner: true,
            configured: vapid.configured,
            persistentStoreConfigured: Boolean(parseServiceAccount()),
            error: listRes.error,
          });
          return;
        }

        res.json({
          isOwner: true,
          configured: vapid.configured,
          persistentStoreConfigured: Boolean(parseServiceAccount()),
          deviceCount: listRes.subs.length,
          endpoints: listRes.subs.map((s) => s.endpoint),
        });
      },
    );

    // Owner-only: register or refresh a device's push subscription in Firestore
    app.post(
      '/api/push/subscribe',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        if (!isSpotifyOwnerEmail(req.authEmail)) {
          res.status(403).json({ error: 'Only the owner can register push alert subscriptions.' });
          return;
        }
        const vapid = getVapidConfig();
        if (!vapid.configured) {
          res.status(503).json({
            error: 'Browser push keys (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) are not configured on the server.',
          });
          return;
        }

        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const subObj = (typeof body['subscription'] === 'object' && body['subscription'] !== null
          ? body['subscription']
          : {}) as Record<string, unknown>;
        const keysObj = (typeof subObj['keys'] === 'object' && subObj['keys'] !== null
          ? subObj['keys']
          : {}) as Record<string, unknown>;

        const endpoint = typeof subObj['endpoint'] === 'string' ? subObj['endpoint'].trim() : '';
        const p256dh = typeof keysObj['p256dh'] === 'string' ? keysObj['p256dh'].trim() : '';
        const authKey = typeof keysObj['auth'] === 'string' ? keysObj['auth'].trim() : '';
        const userAgent =
          typeof req.headers['user-agent'] === 'string'
            ? req.headers['user-agent'].slice(0, 240)
            : '';

        if (!isValidPushEndpoint(endpoint) || p256dh.length < 10 || p256dh.length > 300 || authKey.length < 8 || authKey.length > 120) {
          res.status(400).json({ error: 'Invalid browser push subscription payload.' });
          return;
        }

        const uid = req.authUid || '';
        const id = hashSubscriptionId(endpoint);
        const bearerToken = req.authIdToken || '';

        try {
          // Check if subscription already exists (update vs create to satisfy immutable ownerUid/createdAt rules)
          const existingResp = await fetch(`${collectionUrl}/${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${bearerToken}` },
          });
          const exists = existingResp.ok;

          const write = exists
            ? {
                update: {
                  name: docFullPath(id),
                  fields: {
                    p256dh: { stringValue: p256dh },
                    auth: { stringValue: authKey },
                    userAgent: { stringValue: userAgent },
                  },
                },
                updateMask: { fieldPaths: ['p256dh', 'auth', 'userAgent'] },
                currentDocument: { exists: true },
                updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
              }
            : {
                update: {
                  name: docFullPath(id),
                  fields: {
                    ownerUid: { stringValue: uid },
                    endpoint: { stringValue: endpoint },
                    p256dh: { stringValue: p256dh },
                    auth: { stringValue: authKey },
                    userAgent: { stringValue: userAgent },
                  },
                },
                currentDocument: { exists: false },
                updateTransforms: [
                  { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                  { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                ],
              };

          const commitResp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${bearerToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ writes: [write] }),
          });

          if (!commitResp.ok) {
            const errText = await commitResp.text().catch(() => '');
            console.error('[push/subscribe commit error]', commitResp.status, errText.slice(0, 200));
            res.status(commitResp.status === 403 ? 503 : 502).json({
              error:
                commitResp.status === 403
                  ? 'Deploy updated firestore.rules to the named database first.'
                  : 'Could not save push subscription right now.',
            });
            return;
          }

          ownerPushCache.set(
            id,
            encryptSub({
              id,
              ownerUid: uid,
              endpoint,
              p256dh,
              auth: authKey,
              userAgent,
              createdAt: new Date().toISOString(),
            }),
          );

          res.json({ ok: true, id, deviceCount: ownerPushCache.size });
        } catch (err) {
          console.error('[push/subscribe error]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Could not register push subscription right now.' });
        }
      },
    );

    // Owner-only: remove a device's push subscription
    app.delete(
      '/api/push/subscribe',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        if (!isSpotifyOwnerEmail(req.authEmail)) {
          res.status(403).json({ error: 'Owner authorization required.' });
          return;
        }
        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const endpoint = typeof body['endpoint'] === 'string' ? body['endpoint'].trim() : '';
        if (!endpoint) {
          res.status(400).json({ error: 'Subscription endpoint is required.' });
          return;
        }
        const id = hashSubscriptionId(endpoint);
        ownerPushCache.delete(id);
        await deleteSubFromFirestore(id, req.authIdToken || '');
        res.json({ ok: true, deviceCount: ownerPushCache.size });
      },
    );

    // Owner-only: send a test push alert to verify delivery
    app.post(
      '/api/push/test',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        if (!isSpotifyOwnerEmail(req.authEmail)) {
          res.status(403).json({ error: 'Owner authorization required.' });
          return;
        }
        // Refresh cache from Firestore using owner token before sending test
        await listSubsFromFirestore(req.authIdToken || '');
        const result = await sendPayloadToOwnerDevices({
          title: 'TheBook Push Test',
          body: 'Browser push alerts are active for Spotify access requests.',
          url: '/#spotify?tab=requests',
          tag: 'thebook-push-test',
        });
        res.json(result);
      },
    );
  }

  return { notifyOwnerNewSpotifyRequest, mountRoutes };
}
