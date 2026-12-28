import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import { sendNotification, setVapidDetails } from 'web-push';
import { getSpotifyOwnerEmail, isSpotifyOwnerEmail } from './spotifyAccess.ts';

export interface PushAuthRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
}

interface StoredOwnerPushSub {
  id: string;
  ownerUid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  createdAt: string;
}

interface StoredTaskPushSub {
  id: string;
  uid: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  createdAt: string;
}

export interface ScheduledPushJob {
  id: string;
  uid: string;
  taskId: string;
  title: string;
  dueDate: string;
  dueTime: string;
  timezoneOffsetMinutes: number;
  fireAtMs: number;
  sent: boolean;
  sentAt?: string;
  updatedAt: string;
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

interface FirestoreFieldValue {
  stringValue?: string;
  integerValue?: string;
  booleanValue?: boolean;
  timestampValue?: string;
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreFieldValue>;
  createTime?: string;
}

const globalPushStore = globalThis as typeof globalThis & {
  __theBookOwnerPushCache?: Map<string, EncryptedEnvelope>;
  __theBookTaskPushCache?: Map<string, EncryptedEnvelope>;
  __theBookScheduledJobsCache?: Map<string, ScheduledPushJob>;
  __theBookPushVaultKey?: Buffer;
  __theBookSaTokenCache?: { token: string; expiresAt: number };
  __theBookPushDispatchTimer?: ReturnType<typeof setInterval>;
};

const ownerPushCache = (globalPushStore.__theBookOwnerPushCache ??= new Map());
const taskPushCache = (globalPushStore.__theBookTaskPushCache ??= new Map());
const scheduledJobsCache = (globalPushStore.__theBookScheduledJobsCache ??= new Map());
const pushVaultKey = (globalPushStore.__theBookPushVaultKey ??= crypto.randomBytes(32));

const MAX_OWNER_DEVICES = 15;
const MAX_TASK_DEVICES_PER_USER = 10;
const DISPATCH_INTERVAL_MS = 30_000;

function encryptJson<T>(obj: T): EncryptedEnvelope {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', pushVaultKey, iv);
  const ct = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  return {
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ct.toString('base64'),
  };
}

function decryptJson<T>(env: EncryptedEnvelope): T | null {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', pushVaultKey, Buffer.from(env.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(env.tag, 'base64'));
    const raw = Buffer.concat([decipher.update(Buffer.from(env.ciphertext, 'base64')), decipher.final()]);
    return JSON.parse(raw.toString('utf8')) as T;
  } catch {
    return null;
  }
}

export function hashSubscriptionId(endpoint: string): string {
  return `sub_${crypto.createHash('sha256').update(endpoint, 'utf8').digest('hex').slice(0, 32)}`;
}

export function makeJobDocId(uid: string, taskId: string): string {
  const raw = `${uid}_${taskId}`;
  if (/^[a-zA-Z0-9_-]{1,120}$/.test(raw)) return raw;
  return `job_${crypto.createHash('sha256').update(raw, 'utf8').digest('hex').slice(0, 40)}`;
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

function docToOwnerSub(doc: FirestoreRestDoc): StoredOwnerPushSub | null {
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

function docToTaskSub(doc: FirestoreRestDoc): StoredTaskPushSub | null {
  const f = doc.fields;
  if (!f?.endpoint?.stringValue || !f?.p256dh?.stringValue || !f?.auth?.stringValue || !f?.uid?.stringValue) {
    return null;
  }
  const id = String(doc.name || '').split('/').pop() || hashSubscriptionId(f.endpoint.stringValue);
  return {
    id,
    uid: f.uid.stringValue,
    endpoint: f.endpoint.stringValue,
    p256dh: f.p256dh.stringValue,
    auth: f.auth.stringValue,
    ...(f.userAgent?.stringValue ? { userAgent: f.userAgent.stringValue } : {}),
    createdAt: f.createdAt?.timestampValue || doc.createTime || new Date().toISOString(),
  };
}

function docToJob(doc: FirestoreRestDoc): ScheduledPushJob | null {
  const f = doc.fields;
  if (!f?.uid?.stringValue || !f?.taskId?.stringValue || !f?.title?.stringValue) return null;
  const fireAtMs = Number(f.fireAtMs?.integerValue || f.fireAtMs?.stringValue || 0);
  if (!Number.isFinite(fireAtMs) || fireAtMs <= 0) return null;
  const id = String(doc.name || '').split('/').pop() || makeJobDocId(f.uid.stringValue, f.taskId.stringValue);
  return {
    id,
    uid: f.uid.stringValue,
    taskId: f.taskId.stringValue,
    title: f.title.stringValue,
    dueDate: String(f.dueDate?.stringValue || ''),
    dueTime: String(f.dueTime?.stringValue || ''),
    timezoneOffsetMinutes: Number(f.timezoneOffsetMinutes?.integerValue || 0),
    fireAtMs,
    sent: Boolean(f.sent?.booleanValue),
    ...(f.sentAt?.timestampValue ? { sentAt: f.sentAt.timestampValue } : {}),
    updatedAt: f.updatedAt?.timestampValue || new Date().toISOString(),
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

export function computeFireAtMsFromLocal(
  dueDate: string,
  dueTime: string,
  timezoneOffsetMinutes: number,
): number | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDate.trim());
  const tMatch = /^(\d{2}):(\d{2})$/.exec(dueTime.trim());
  if (!dMatch || !tMatch) return null;
  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]) - 1;
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const tzOffset = Number.isFinite(timezoneOffsetMinutes)
    ? Math.max(-840, Math.min(840, Math.round(timezoneOffsetMinutes)))
    : 0;
  // Date.UTC treats components as UTC; JS getTimezoneOffset() is (UTC - local) in minutes
  const utcMs = Date.UTC(year, month, day, hour, minute, 0, 0) + tzOffset * 60_000;
  return Number.isFinite(utcMs) ? utcMs : null;
}

function formatDueTimeLabel(dueTime: string): string {
  const m = /^(\d{2}):(\d{2})$/.exec(dueTime);
  if (!m) return dueTime;
  const h24 = Number(m[1]);
  const min = m[2];
  const suffix = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${min} ${suffix}`;
}

export function createPushNotificationService(projectId: string, databaseId: string) {
  const dbId = databaseId || '(default)';
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
  const ownerCollectionUrl = `${baseUrl}/ownerPushSubscriptions`;
  const taskSubsCollectionUrl = `${baseUrl}/pushSubscriptions`;
  const jobsCollectionUrl = `${baseUrl}/scheduledPushJobs`;
  const runQueryUrl = `${baseUrl}:runQuery`;
  const commitUrl = `${baseUrl}:commit`;

  const ownerDocPath = (id: string) =>
    `projects/${projectId}/databases/${dbId}/documents/ownerPushSubscriptions/${id}`;
  const taskSubDocPath = (id: string) =>
    `projects/${projectId}/databases/${dbId}/documents/pushSubscriptions/${id}`;
  const jobDocPath = (id: string) =>
    `projects/${projectId}/databases/${dbId}/documents/scheduledPushJobs/${id}`;

  let dispatching = false;

  function syncOwnerCache(subs: StoredOwnerPushSub[]): void {
    ownerPushCache.clear();
    for (const s of subs.slice(0, MAX_OWNER_DEVICES)) {
      ownerPushCache.set(s.id, encryptJson(s));
    }
  }

  function readCachedOwnerSubs(): StoredOwnerPushSub[] {
    const out: StoredOwnerPushSub[] = [];
    for (const env of ownerPushCache.values()) {
      const sub = decryptJson<StoredOwnerPushSub>(env);
      if (sub) out.push(sub);
    }
    return out;
  }

  function readCachedTaskSubsForUser(uid: string): StoredTaskPushSub[] {
    const out: StoredTaskPushSub[] = [];
    for (const env of taskPushCache.values()) {
      const sub = decryptJson<StoredTaskPushSub>(env);
      if (sub && sub.uid === uid) out.push(sub);
    }
    return out;
  }

  async function listOwnerSubsFromFirestore(
    bearerToken: string,
  ): Promise<{ ok: true; subs: StoredOwnerPushSub[] } | { ok: false; status: number; error: string }> {
    const resp = await fetch(`${ownerCollectionUrl}?pageSize=50`, {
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
      .map(docToOwnerSub)
      .filter((s): s is StoredOwnerPushSub => Boolean(s));
    syncOwnerCache(subs);
    return { ok: true, subs };
  }

  async function listTaskSubsForUserFromFirestore(
    uid: string,
    saToken: string,
  ): Promise<StoredTaskPushSub[]> {
    const resp = await fetch(runQueryUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${saToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'pushSubscriptions' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'uid' },
              op: 'EQUAL',
              value: { stringValue: uid },
            },
          },
          limit: MAX_TASK_DEVICES_PER_USER,
        },
      }),
    });
    if (!resp.ok) return readCachedTaskSubsForUser(uid);
    const rows = (await resp.json()) as Array<{ document?: FirestoreRestDoc }>;
    const subs: StoredTaskPushSub[] = [];
    for (const row of rows) {
      if (!row.document) continue;
      const sub = docToTaskSub(row.document);
      if (sub) {
        subs.push(sub);
        taskPushCache.set(sub.id, encryptJson(sub));
      }
    }
    return subs;
  }

  async function deleteDocByUrl(url: string, bearerToken: string): Promise<void> {
    await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${bearerToken}` },
    }).catch(() => {});
  }

  async function sendToSubscriptions(
    subs: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>,
    payload: { title: string; body: string; url: string; tag?: string },
    onExpired: (id: string) => Promise<void>,
  ): Promise<{ sentCount: number; totalDevices: number }> {
    const encodedPayload = JSON.stringify({
      title: payload.title,
      body: payload.body,
      url: payload.url,
      tag: payload.tag || 'thebook-push',
    });

    let sentCount = 0;
    const expiredIds: string[] = [];

    await Promise.all(
      subs.map(async (sub) => {
        try {
          await sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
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

    for (const id of expiredIds) {
      await onExpired(id);
    }

    return { sentCount, totalDevices: subs.length };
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

    let subs: StoredOwnerPushSub[] = [];
    let saToken: string | null = null;
    if (parseServiceAccount()) {
      saToken = await getServiceAccountAccessToken();
      if (saToken) {
        const res = await listOwnerSubsFromFirestore(saToken);
        if (res.ok) subs = res.subs;
      }
    }
    if (subs.length === 0) subs = readCachedOwnerSubs();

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

    const { sentCount, totalDevices } = await sendToSubscriptions(subs, payload, async (id) => {
      ownerPushCache.delete(id);
      if (saToken) await deleteDocByUrl(`${ownerCollectionUrl}/${encodeURIComponent(id)}`, saToken);
    });

    return {
      notified: sentCount > 0,
      sentCount,
      totalDevices,
      ...(sentCount === 0 ? { note: 'Could not deliver push alert to registered devices.' } : {}),
    };
  }

  async function sendPayloadToUserDevices(
    uid: string,
    payload: { title: string; body: string; url: string; tag?: string },
  ): Promise<{ notified: boolean; sentCount: number; totalDevices: number; note?: string }> {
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

    const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
    let subs: StoredTaskPushSub[] = [];
    if (saToken) {
      subs = await listTaskSubsForUserFromFirestore(uid, saToken);
    } else {
      subs = readCachedTaskSubsForUser(uid);
    }

    if (subs.length === 0) {
      return {
        notified: false,
        sentCount: 0,
        totalDevices: 0,
        note: 'No devices are subscribed for task alerts on this account yet.',
      };
    }

    const { sentCount, totalDevices } = await sendToSubscriptions(subs, payload, async (id) => {
      taskPushCache.delete(id);
      if (saToken) await deleteDocByUrl(`${taskSubsCollectionUrl}/${encodeURIComponent(id)}`, saToken);
    });

    return {
      notified: sentCount > 0,
      sentCount,
      totalDevices,
      ...(sentCount === 0 ? { note: 'Could not deliver push notification to your devices.' } : {}),
    };
  }

  async function markJobSent(job: ScheduledPushJob, saToken: string | null): Promise<void> {
    const sentAt = new Date().toISOString();
    scheduledJobsCache.set(job.id, { ...job, sent: true, sentAt, updatedAt: sentAt });
    if (!saToken) return;
    await fetch(commitUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${saToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        writes: [
          {
            update: {
              name: jobDocPath(job.id),
              fields: {
                sent: { booleanValue: true },
              },
            },
            updateMask: { fieldPaths: ['sent'] },
            updateTransforms: [
              { fieldPath: 'sentAt', setToServerValue: 'REQUEST_TIME' },
              { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
            ],
          },
        ],
      }),
    }).catch(() => {});
  }

  async function dispatchDueJobs(): Promise<{ checked: number; sent: number }> {
    if (dispatching) return { checked: 0, sent: 0 };
    const vapid = getVapidConfig();
    if (!vapid.configured) return { checked: 0, sent: 0 };

    dispatching = true;
    let checked = 0;
    let sent = 0;
    const nowMs = Date.now();
    // Ignore stale jobs older than 24h to avoid notification storms after long downtime
    const staleCutoffMs = nowMs - 24 * 60 * 60 * 1000;

    try {
      const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
      const dueMap = new Map<string, ScheduledPushJob>();

      if (saToken) {
        const resp = await fetch(runQueryUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${saToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            structuredQuery: {
              from: [{ collectionId: 'scheduledPushJobs' }],
              where: {
                fieldFilter: {
                  field: { fieldPath: 'sent' },
                  op: 'EQUAL',
                  value: { booleanValue: false },
                },
              },
              limit: 200,
            },
          }),
        });
        if (resp.ok) {
          const rows = (await resp.json()) as Array<{ document?: FirestoreRestDoc }>;
          for (const row of rows) {
            if (!row.document) continue;
            const job = docToJob(row.document);
            if (job && !job.sent && job.fireAtMs <= nowMs) {
              dueMap.set(job.id, job);
            }
          }
        }
      }

      for (const job of scheduledJobsCache.values()) {
        if (!job.sent && job.fireAtMs <= nowMs && !dueMap.has(job.id)) {
          dueMap.set(job.id, job);
        }
      }

      checked = dueMap.size;
      for (const job of dueMap.values()) {
        if (job.fireAtMs < staleCutoffMs) {
          await markJobSent(job, saToken);
          continue;
        }
        const timeText = job.dueTime ? `Due at ${formatDueTimeLabel(job.dueTime)}` : 'Time to check in';
        const res = await sendPayloadToUserDevices(job.uid, {
          title: job.title,
          body: `${timeText} · Tap to open Tasks`,
          url: '/#tasks',
          tag: `thebook-task-${job.taskId}`,
        });
        await markJobSent(job, saToken);
        if (res.notified) sent += 1;
      }
    } catch (err) {
      console.error('[push dispatcher error]', err instanceof Error ? err.message : String(err));
    } finally {
      dispatching = false;
    }

    return { checked, sent };
  }

  function startDispatcher(): void {
    if (globalPushStore.__theBookPushDispatchTimer) return;
    globalPushStore.__theBookPushDispatchTimer = setInterval(() => {
      void dispatchDueJobs();
    }, DISPATCH_INTERVAL_MS);
    // Run an initial sweep shortly after startup
    setTimeout(() => {
      void dispatchDueJobs();
    }, 5_000);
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
    const publicKeyHandler = (_req: Request, res: Response) => {
      const vapid = getVapidConfig();
      res.json({
        configured: vapid.configured,
        publicKey: vapid.configured ? vapid.publicKey : null,
      });
    };

    // Public: exposes VAPID public key only (private key NEVER leaves server)
    app.get('/api/push/public-key', publicKeyHandler);
    app.get('/api/push/vapid-public-key', publicKeyHandler);

    // Signed-in user task push status
    app.get(
      '/api/push/task-status',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const uid = req.authUid || '';
        const vapid = getVapidConfig();
        const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
        const subs = saToken
          ? await listTaskSubsForUserFromFirestore(uid, saToken)
          : readCachedTaskSubsForUser(uid);
        res.json({
          configured: vapid.configured,
          persistentStoreConfigured: Boolean(parseServiceAccount()),
          deviceCount: subs.length,
          endpoints: subs.map((s) => s.endpoint),
        });
      },
    );

    // Owner push alert status (Spotify access requests — kept strictly owner-only)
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

        const listRes = await listOwnerSubsFromFirestore(req.authIdToken || '');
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

    // Authenticated: subscribe a device for task Web Push (and owner Spotify alerts if owner)
    app.post(
      '/api/push/subscribe',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const vapid = getVapidConfig();
        if (!vapid.configured) {
          res.status(503).json({
            error: 'Browser push keys (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) are not configured on the server.',
          });
          return;
        }

        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const scope = body['scope'] === 'owner' ? 'owner' : 'tasks';
        const subObj = (typeof body['subscription'] === 'object' && body['subscription'] !== null
          ? body['subscription']
          : body) as Record<string, unknown>;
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

        if (
          !isValidPushEndpoint(endpoint) ||
          p256dh.length < 10 ||
          p256dh.length > 300 ||
          authKey.length < 8 ||
          authKey.length > 120
        ) {
          res.status(400).json({ error: 'Invalid browser push subscription payload.' });
          return;
        }

        const uid = req.authUid || '';
        const id = hashSubscriptionId(endpoint);
        const isOwner = isSpotifyOwnerEmail(req.authEmail);

        if (scope === 'owner' && !isOwner) {
          res.status(403).json({ error: 'Only the owner can register owner push alert subscriptions.' });
          return;
        }

        try {
          const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;

          // Always store task subscription in default-denied pushSubscriptions/{subHash} via service account
          taskPushCache.set(
            id,
            encryptJson<StoredTaskPushSub>({
              id,
              uid,
              endpoint,
              p256dh,
              auth: authKey,
              userAgent,
              createdAt: new Date().toISOString(),
            }),
          );

          if (saToken) {
            await fetch(commitUrl, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${saToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({
                writes: [
                  {
                    update: {
                      name: taskSubDocPath(id),
                      fields: {
                        uid: { stringValue: uid },
                        endpoint: { stringValue: endpoint },
                        p256dh: { stringValue: p256dh },
                        auth: { stringValue: authKey },
                        userAgent: { stringValue: userAgent },
                      },
                    },
                    updateTransforms: [
                      { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                    ],
                  },
                ],
              }),
            }).catch((err) => {
              console.error('[pushSubscriptions write error]', err instanceof Error ? err.message : String(err));
            });
          }

          // Preserve owner Spotify access request alerts when owner subscribes
          if (isOwner && (scope === 'owner' || body['includeOwnerAlerts'] !== false)) {
            const bearerToken = req.authIdToken || '';
            const existingResp = await fetch(`${ownerCollectionUrl}/${encodeURIComponent(id)}`, {
              headers: { Authorization: `Bearer ${bearerToken}` },
            });
            const exists = existingResp.ok;

            const write = exists
              ? {
                  update: {
                    name: ownerDocPath(id),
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
                    name: ownerDocPath(id),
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

            if (commitResp.ok) {
              ownerPushCache.set(
                id,
                encryptJson<StoredOwnerPushSub>({
                  id,
                  ownerUid: uid,
                  endpoint,
                  p256dh,
                  auth: authKey,
                  userAgent,
                  createdAt: new Date().toISOString(),
                }),
              );
            } else if (scope === 'owner') {
              res.status(commitResp.status === 403 ? 503 : 502).json({
                error:
                  commitResp.status === 403
                    ? 'Deploy updated firestore.rules to the named database first.'
                    : 'Could not save owner push subscription right now.',
              });
              return;
            }
          }

          const userSubs = saToken
            ? await listTaskSubsForUserFromFirestore(uid, saToken)
            : readCachedTaskSubsForUser(uid);

          res.json({
            ok: true,
            id,
            persistent: Boolean(saToken),
            deviceCount: scope === 'owner' ? ownerPushCache.size : userSubs.length,
          });
        } catch (err) {
          console.error('[push/subscribe error]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Could not register push subscription right now.' });
        }
      },
    );

    // Authenticated: remove caller's device subscription
    app.delete(
      '/api/push/subscribe',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const endpoint = typeof body['endpoint'] === 'string' ? body['endpoint'].trim() : '';
        if (!endpoint) {
          res.status(400).json({ error: 'Subscription endpoint is required.' });
          return;
        }
        const uid = req.authUid || '';
        const id = hashSubscriptionId(endpoint);
        const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;

        // Only delete task subscription if owned by caller
        const cachedEnv = taskPushCache.get(id);
        const cached = cachedEnv ? decryptJson<StoredTaskPushSub>(cachedEnv) : null;
        if (cached && cached.uid === uid) {
          taskPushCache.delete(id);
        }
        if (saToken) {
          const checkResp = await fetch(`${taskSubsCollectionUrl}/${encodeURIComponent(id)}`, {
            headers: { Authorization: `Bearer ${saToken}` },
          });
          if (checkResp.ok) {
            const doc = (await checkResp.json()) as FirestoreRestDoc;
            if (doc.fields?.uid?.stringValue === uid) {
              await deleteDocByUrl(`${taskSubsCollectionUrl}/${encodeURIComponent(id)}`, saToken);
            }
          }
        }

        if (isSpotifyOwnerEmail(req.authEmail) && body['scope'] !== 'tasks') {
          ownerPushCache.delete(id);
          await deleteDocByUrl(`${ownerCollectionUrl}/${encodeURIComponent(id)}`, req.authIdToken || '');
        }

        const remaining = saToken
          ? await listTaskSubsForUserFromFirestore(uid, saToken)
          : readCachedTaskSubsForUser(uid);
        res.json({
          ok: true,
          deviceCount: body['scope'] === 'owner' ? ownerPushCache.size : remaining.length,
        });
      },
    );

    // Authenticated: schedule or update a task push job
    app.post(
      '/api/push/schedule-task',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const uid = req.authUid || '';
        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const taskId = typeof body['taskId'] === 'string' ? body['taskId'].trim().slice(0, 100) : '';
        const title = typeof body['title'] === 'string' ? body['title'].trim().slice(0, 140) : '';
        const dueDate = typeof body['dueDate'] === 'string' ? body['dueDate'].trim() : '';
        const dueTime = typeof body['dueTime'] === 'string' ? body['dueTime'].trim() : '';
        const timezoneOffsetMinutes = Number(body['timezoneOffsetMinutes'] ?? 0);
        const clientFireAtMs = Number(body['fireAtMs'] ?? 0);

        if (!taskId || !title || !dueDate || !dueTime) {
          res.status(400).json({ error: 'taskId, title, dueDate, and dueTime are required.' });
          return;
        }

        const computed = computeFireAtMsFromLocal(dueDate, dueTime, timezoneOffsetMinutes);
        const fireAtMs =
          computed ?? (Number.isFinite(clientFireAtMs) && clientFireAtMs > 0 ? Math.round(clientFireAtMs) : 0);

        if (!fireAtMs) {
          res.status(400).json({ error: 'Invalid dueDate or dueTime.' });
          return;
        }

        const id = makeJobDocId(uid, taskId);
        // If clearly in the past (more than 2 minutes ago), cancel any existing job instead of spamming
        if (fireAtMs < Date.now() - 2 * 60_000) {
          scheduledJobsCache.delete(id);
          const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
          if (saToken) {
            await deleteDocByUrl(`${jobsCollectionUrl}/${encodeURIComponent(id)}`, saToken);
          }
          res.json({ ok: true, scheduled: false, reason: 'past_time' });
          return;
        }

        const job: ScheduledPushJob = {
          id,
          uid,
          taskId,
          title,
          dueDate,
          dueTime,
          timezoneOffsetMinutes: Number.isFinite(timezoneOffsetMinutes)
            ? Math.max(-840, Math.min(840, Math.round(timezoneOffsetMinutes)))
            : 0,
          fireAtMs,
          sent: false,
          updatedAt: new Date().toISOString(),
        };

        scheduledJobsCache.set(id, job);

        const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
        if (saToken) {
          const resp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${saToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              writes: [
                {
                  update: {
                    name: jobDocPath(id),
                    fields: {
                      uid: { stringValue: uid },
                      taskId: { stringValue: taskId },
                      title: { stringValue: title },
                      dueDate: { stringValue: dueDate },
                      dueTime: { stringValue: dueTime },
                      timezoneOffsetMinutes: { integerValue: String(job.timezoneOffsetMinutes) },
                      fireAtMs: { integerValue: String(job.fireAtMs) },
                      sent: { booleanValue: false },
                    },
                  },
                  updateTransforms: [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }],
                },
              ],
            }),
          });
          if (!resp.ok) {
            console.error('[push/schedule-task commit error]', resp.status);
          }
        }

        res.json({
          ok: true,
          scheduled: true,
          id,
          fireAtMs,
          persistent: Boolean(saToken),
        });
      },
    );

    // Authenticated: cancel a scheduled task push job
    app.delete(
      '/api/push/schedule-task/:taskId',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const uid = req.authUid || '';
        const taskId = String(req.params.taskId || '').trim().slice(0, 100);
        if (!taskId) {
          res.status(400).json({ error: 'taskId is required.' });
          return;
        }
        const id = makeJobDocId(uid, taskId);
        scheduledJobsCache.delete(id);
        const saToken = parseServiceAccount() ? await getServiceAccountAccessToken() : null;
        if (saToken) {
          await deleteDocByUrl(`${jobsCollectionUrl}/${encodeURIComponent(id)}`, saToken);
        }
        res.json({ ok: true, canceled: true, id });
      },
    );

    // Authenticated: send an immediate test push to all of the caller's subscribed devices
    app.post(
      '/api/push/test',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: PushAuthRequest, res) => {
        const uid = req.authUid || '';
        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const wantOwnerOnly = body['scope'] === 'owner';

        if (wantOwnerOnly) {
          if (!isSpotifyOwnerEmail(req.authEmail)) {
            res.status(403).json({ error: 'Owner authorization required.' });
            return;
          }
          await listOwnerSubsFromFirestore(req.authIdToken || '');
          const result = await sendPayloadToOwnerDevices({
            title: 'TheBook Push Test',
            body: 'Browser push alerts are active for Spotify access requests.',
            url: '/#spotify?tab=requests',
            tag: 'thebook-push-test',
          });
          res.json(result);
          return;
        }

        const taskResult = await sendPayloadToUserDevices(uid, {
          title: 'TheBook · Task alert test',
          body: 'Background task notifications are active on this device.',
          url: '/#tasks',
          tag: 'thebook-task-test',
        });

        // Fallback to owner Spotify subs if owner hasn't subscribed separately under task scope yet
        if (!taskResult.notified && taskResult.totalDevices === 0 && isSpotifyOwnerEmail(req.authEmail)) {
          await listOwnerSubsFromFirestore(req.authIdToken || '');
          const ownerResult = await sendPayloadToOwnerDevices({
            title: 'TheBook · Push test',
            body: 'Push notifications are active on this device.',
            url: '/#tasks',
            tag: 'thebook-task-test',
          });
          res.json(ownerResult);
          return;
        }

        res.json(taskResult);
      },
    );

    // Secret-protected dispatch endpoint for serverless cron hosts (e.g. cron-job.org / GitHub Actions)
    app.post('/api/push/dispatch', async (req, res) => {
      const secret = (process.env['PUSH_DISPATCH_SECRET'] || '').trim();
      if (!secret) {
        res.status(503).json({ error: 'PUSH_DISPATCH_SECRET is not configured on the server.' });
        return;
      }
      const authHeader = String(req.headers.authorization || '');
      const headerSecret = authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : String(req.headers['x-dispatch-secret'] || '').trim();
      const a = Buffer.from(headerSecret, 'utf8');
      const b = Buffer.from(secret, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ error: 'Unauthorized dispatch call.' });
        return;
      }
      const result = await dispatchDueJobs();
      res.json({ ok: true, ...result });
    });
  }

  return {
    notifyOwnerNewSpotifyRequest,
    dispatchDueJobs,
    startDispatcher,
    mountRoutes,
  };
}
