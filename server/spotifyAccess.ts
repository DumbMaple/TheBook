import type { Express, NextFunction, Request, Response } from 'express';

export interface SpotifyAuthRequest extends Request {
  authUid?: string;
  authEmail?: string;
  authIdToken?: string;
}

export type SpotifyAccessDecision = 'none' | 'pending' | 'approved' | 'rejected';

export interface SpotifyAccessRecord {
  uid: string;
  name: string;
  email: string;
  message?: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_OWNER_EMAIL = 'sainblossom@gmail.com';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function getSpotifyOwnerEmail(): string {
  return (process.env['SPOTIFY_OWNER_EMAIL'] || DEFAULT_OWNER_EMAIL).trim().toLowerCase();
}

export function isSpotifyOwnerEmail(email: string | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === getSpotifyOwnerEmail();
}

interface FirestoreRestValue {
  stringValue?: string;
  timestampValue?: string;
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  createTime?: string;
  updateTime?: string;
}

function getFirestoreBaseUrl(projectId: string, databaseId: string): string {
  const dbId = databaseId || '(default)';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents`;
}

function docToRecord(doc: FirestoreRestDoc): SpotifyAccessRecord | null {
  const fields = doc.fields;
  if (!fields) return null;
  const docName = String(doc.name || '');
  const uid = fields.ownerId?.stringValue || docName.split('/').pop() || '';
  if (!uid) return null;
  const rawStatus = fields.status?.stringValue || 'pending';
  const status: SpotifyAccessRecord['status'] =
    rawStatus === 'approved' || rawStatus === 'rejected' ? rawStatus : 'pending';
  return {
    uid,
    name: String(fields.name?.stringValue || ''),
    email: String(fields.email?.stringValue || ''),
    ...(fields.message?.stringValue ? { message: fields.message.stringValue } : {}),
    status,
    ...(fields.reviewedBy?.stringValue ? { reviewedBy: fields.reviewedBy.stringValue } : {}),
    ...(fields.reviewedAt?.timestampValue ? { reviewedAt: fields.reviewedAt.timestampValue } : {}),
    createdAt: fields.createdAt?.timestampValue || doc.createTime || new Date().toISOString(),
    updatedAt: fields.updatedAt?.timestampValue || doc.updateTime || new Date().toISOString(),
  };
}

export interface PushNotifyResult {
  notified: boolean;
  sentCount: number;
  totalDevices: number;
  note?: string;
}

export function createSpotifyAccessService(
  projectId: string,
  databaseId: string,
  options?: {
    onNewRequestNotify?: () => Promise<PushNotifyResult>;
  },
) {
  const baseUrl = getFirestoreBaseUrl(projectId, databaseId);
  const collectionUrl = `${baseUrl}/spotifyAccessRequests`;
  const commitUrl = `${baseUrl}:commit`;
  const docFullPath = (uid: string) =>
    `projects/${projectId}/databases/${databaseId || '(default)'}/documents/spotifyAccessRequests/${uid}`;

  async function fetchRequestDoc(
    targetUid: string,
    idToken: string,
  ): Promise<{ ok: true; record: SpotifyAccessRecord | null } | { ok: false; status: number; error: string }> {
    const resp = await fetch(`${collectionUrl}/${encodeURIComponent(targetUid)}`, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (resp.status === 404) return { ok: true, record: null };
    if (resp.status === 403) {
      return {
        ok: false,
        status: 503,
        error: 'Spotify access rules are not deployed yet. Please deploy updated firestore.rules to the named database.',
      };
    }
    if (!resp.ok) {
      return { ok: false, status: 502, error: 'Unable to check Spotify access status right now.' };
    }
    const doc = (await resp.json()) as FirestoreRestDoc;
    return { ok: true, record: docToRecord(doc) };
  }

  async function isUserApproved(
    uid: string,
    email: string | undefined,
    idToken: string | undefined,
  ): Promise<boolean> {
    if (isSpotifyOwnerEmail(email)) return true;
    if (!uid || !idToken) return false;
    try {
      const res = await fetchRequestDoc(uid, idToken);
      return res.ok && res.record?.status === 'approved';
    } catch {
      return false;
    }
  }

  function mountRoutes(
    app: Express,
    requireVerifiedFirebaseAuth: (req: SpotifyAuthRequest, res: Response, next: NextFunction) => Promise<void>,
    rateLimiter: (req: Request, res: Response, next: NextFunction) => void,
  ): void {
    // Current user's Spotify access status
    app.get(
      '/api/spotify/access-status',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: SpotifyAuthRequest, res) => {
        const uid = req.authUid || '';
        const email = req.authEmail || '';
        const idToken = req.authIdToken || '';

        if (isSpotifyOwnerEmail(email)) {
          res.json({
            approved: true,
            isOwner: true,
            status: 'approved' as SpotifyAccessDecision,
            request: null,
          });
          return;
        }

        try {
          const result = await fetchRequestDoc(uid, idToken);
          if (!result.ok) {
            res.status(result.status).json({ error: result.error });
            return;
          }
          const rec = result.record;
          const status: SpotifyAccessDecision = rec ? rec.status : 'none';
          res.json({
            approved: status === 'approved',
            isOwner: false,
            status,
            request: rec,
          });
        } catch (err) {
          console.error('[spotify/access-status error]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Unable to check Spotify access status right now.' });
        }
      },
    );

    // Submit a new Spotify access request (Name + Email only, 1 per user UID, duplicate-safe)
    app.post(
      '/api/spotify/access-request',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: SpotifyAuthRequest, res) => {
        const uid = req.authUid || '';
        const authEmail = req.authEmail || '';
        const idToken = req.authIdToken || '';

        if (isSpotifyOwnerEmail(authEmail)) {
          res.json({
            ok: true,
            status: 'approved',
            alreadyApproved: true,
            pushNotified: false,
            request: null,
          });
          return;
        }

        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const name = typeof body['name'] === 'string' ? body['name'].trim().slice(0, 80) : '';
        const email = typeof body['email'] === 'string' ? body['email'].trim().toLowerCase().slice(0, 160) : '';

        if (!name || !email) {
          res.status(400).json({ error: 'Please fill in both your name and email.' });
          return;
        }
        if (!EMAIL_RE.test(email)) {
          res.status(400).json({ error: 'Please enter a valid email address.' });
          return;
        }

        try {
          // Check existing doc first to avoid duplicate submissions
          const existing = await fetchRequestDoc(uid, idToken);
          if (!existing.ok) {
            res.status(existing.status).json({ error: existing.error });
            return;
          }
          if (existing.record) {
            res.status(409).json({
              error:
                existing.record.status === 'pending'
                  ? 'You already have a pending Spotify access request.'
                  : existing.record.status === 'approved'
                    ? 'Your Spotify access is already approved.'
                    : 'A request has already been submitted for this account.',
              status: existing.record.status,
              request: existing.record,
            });
            return;
          }

          // Atomic create with exists:false precondition + REQUEST_TIME server timestamps
          const commitResp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${idToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              writes: [
                {
                  update: {
                    name: docFullPath(uid),
                    fields: {
                      ownerId: { stringValue: uid },
                      name: { stringValue: name },
                      email: { stringValue: email },
                      status: { stringValue: 'pending' },
                    },
                  },
                  currentDocument: { exists: false },
                  updateTransforms: [
                    { fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' },
                    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                  ],
                },
              ],
            }),
          });

          if (!commitResp.ok) {
            const errBody = await commitResp.text().catch(() => '');
            if (commitResp.status === 400 && errBody.includes('ALREADY_EXISTS')) {
              res.status(409).json({ error: 'You already submitted a Spotify access request.' });
              return;
            }
            if (commitResp.status === 403) {
              res.status(503).json({
                error: 'Could not save request because Firestore rules need to be deployed to the named database.',
              });
              return;
            }
            console.error('[spotify/access-request commit error]', commitResp.status, errBody.slice(0, 200));
            res.status(502).json({ error: 'Could not save your request right now. Please try again.' });
            return;
          }

          const savedAt = new Date().toISOString();
          const savedRecord: SpotifyAccessRecord = {
            uid,
            name,
            email,
            status: 'pending',
            createdAt: savedAt,
            updatedAt: savedAt,
          };

          // Send free Web Push alert to the owner's registered devices
          let pushNotified = false;
          let pushNote: string | undefined;
          if (options?.onNewRequestNotify) {
            const pushRes = await options.onNewRequestNotify();
            pushNotified = pushRes.notified;
            pushNote = pushRes.note;
          }

          res.status(201).json({
            ok: true,
            status: 'pending',
            request: savedRecord,
            pushNotified,
            ...(pushNote && !pushNotified ? { pushNote } : {}),
          });
        } catch (err) {
          console.error('[spotify/access-request error]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Could not submit your request right now.' });
        }
      },
    );

    // Owner-only: list all Spotify access requests
    app.get(
      '/api/spotify/access-requests',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: SpotifyAuthRequest, res) => {
        if (!isSpotifyOwnerEmail(req.authEmail)) {
          res.status(403).json({ error: 'Owner authorization required.' });
          return;
        }
        try {
          const resp = await fetch(`${collectionUrl}?pageSize=100`, {
            headers: { Authorization: `Bearer ${req.authIdToken || ''}` },
          });
          if (resp.status === 403) {
            res.status(503).json({
              error: 'Deploy updated firestore.rules to the named database to manage Spotify requests.',
            });
            return;
          }
          if (!resp.ok) {
            res.status(502).json({ error: 'Unable to load Spotify requests right now.' });
            return;
          }
          const data = (await resp.json()) as { documents?: FirestoreRestDoc[] };
          const requests = (data.documents || [])
            .map(docToRecord)
            .filter((r): r is SpotifyAccessRecord => Boolean(r))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

          res.json({ requests });
        } catch (err) {
          console.error('[spotify/access-requests list error]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Unable to load Spotify requests right now.' });
        }
      },
    );

    // Owner-only: approve or reject a request
    app.post(
      '/api/spotify/access-requests/:targetUid/review',
      rateLimiter,
      requireVerifiedFirebaseAuth,
      async (req: SpotifyAuthRequest, res) => {
        if (!isSpotifyOwnerEmail(req.authEmail)) {
          res.status(403).json({ error: 'Owner authorization required.' });
          return;
        }
        const targetUid = String(req.params['targetUid'] || '').trim();
        if (!targetUid || !/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) {
          res.status(400).json({ error: 'Invalid user ID.' });
          return;
        }
        const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as Record<string, unknown>;
        const decision = body['decision'];
        if (decision !== 'approved' && decision !== 'rejected') {
          res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
          return;
        }

        const ownerToken = req.authIdToken || '';
        const ownerEmail = getSpotifyOwnerEmail();

        try {
          const existing = await fetchRequestDoc(targetUid, ownerToken);
          if (!existing.ok) {
            res.status(existing.status).json({ error: existing.error });
            return;
          }
          if (!existing.record) {
            res.status(404).json({ error: 'Request not found.' });
            return;
          }

          const commitResp = await fetch(commitUrl, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${ownerToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              writes: [
                {
                  update: {
                    name: docFullPath(targetUid),
                    fields: {
                      status: { stringValue: decision },
                      reviewedBy: { stringValue: ownerEmail },
                    },
                  },
                  updateMask: { fieldPaths: ['status', 'reviewedBy'] },
                  currentDocument: { exists: true },
                  updateTransforms: [
                    { fieldPath: 'reviewedAt', setToServerValue: 'REQUEST_TIME' },
                    { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
                  ],
                },
              ],
            }),
          });

          if (!commitResp.ok) {
            const errBody = await commitResp.text().catch(() => '');
            console.error('[spotify/access-requests review error]', commitResp.status, errBody.slice(0, 200));
            res.status(commitResp.status === 403 ? 503 : 502).json({
              error: 'Could not update request status right now.',
            });
            return;
          }

          const updatedRecord: SpotifyAccessRecord = {
            ...existing.record,
            status: decision,
            reviewedBy: ownerEmail,
            reviewedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };

          res.json({ ok: true, request: updatedRecord });
        } catch (err) {
          console.error('[spotify/access-requests review exception]', err instanceof Error ? err.message : String(err));
          res.status(500).json({ error: 'Could not update request status right now.' });
        }
      },
    );
  }

  return { isUserApproved, mountRoutes };
}
