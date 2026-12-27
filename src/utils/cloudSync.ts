import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { SpotifyAlarm, ZenSession } from '../types';

export type CloudSyncState = 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

const CALENDAR_NOTES_PREFIX = 'the_book_calendar_notes_v1_';
const ZEN_SESSIONS_KEY = 'the_book_zen_sessions_v1';
const SPOTIFY_ALARMS_KEY = 'the_book_spotify_alarms_v1';

function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return msg.includes('offline') || msg.includes('network');
}

function isPermissionError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return code.includes('permission-denied') || code.includes('unauthorized') || msg.includes('permission');
}

function safeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `item_${Date.now().toString(36)}`;
}

// ============================================================================
// 1. Monthly Calendar Notes (Firestore: users/{uid}/calendarNotes/{monthKey})
// ============================================================================

export function subscribeCalendarNote(
  uid: string,
  monthKey: string,
  onData: (text: string) => void,
  onStatus: (state: CloudSyncState, message?: string) => void,
): () => void {
  const ref = doc(db, 'users', uid, 'calendarNotes', monthKey);
  onStatus('syncing');

  // Safe one-time migration of existing localStorage note without deleting local backup
  const localKey = `${CALENDAR_NOTES_PREFIX}${monthKey}`;
  void (async () => {
    try {
      const localVal = localStorage.getItem(localKey) || '';
      if (!localVal.trim()) return;
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        await setDoc(ref, {
          ownerId: uid,
          monthKey,
          text: localVal.slice(0, 5000),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Handled by snapshot error listener below
    }
  })();

  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        const remoteText = String(snap.data().text || '');
        onData(remoteText);
        try {
          if (remoteText) localStorage.setItem(localKey, remoteText);
          else localStorage.removeItem(localKey);
        } catch {
          // Ignore quota warnings
        }
      }
      onStatus('synced');
    },
    (err) => {
      if (isOfflineError(err)) {
        onStatus('offline', 'Offline — showing saved note');
      } else if (isPermissionError(err)) {
        onStatus('error', 'Cloud sync unavailable until updated Firestore rules are deployed.');
      } else {
        onStatus('error', 'Could not sync note right now.');
      }
    },
  );
}

export async function saveCalendarNoteCloud(
  uid: string,
  monthKey: string,
  text: string,
): Promise<{ synced: boolean; error?: string; offline?: boolean }> {
  const localKey = `${CALENDAR_NOTES_PREFIX}${monthKey}`;
  try {
    if (text) localStorage.setItem(localKey, text);
    else localStorage.removeItem(localKey);
  } catch {
    // Ignore storage quota warnings
  }

  try {
    const ref = doc(db, 'users', uid, 'calendarNotes', monthKey);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        text: text.slice(0, 5000),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: uid,
        monthKey,
        text: text.slice(0, 5000),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { synced: true };
  } catch (err) {
    if (isOfflineError(err)) return { synced: false, offline: true, error: 'Offline' };
    if (isPermissionError(err)) {
      return { synced: false, error: 'Deploy updated Firestore rules to enable cloud sync.' };
    }
    return { synced: false, error: 'Could not sync note right now.' };
  }
}

// ============================================================================
// 2. Zen Mode Sessions (Firestore: users/{uid}/zenSessions/{id})
// ============================================================================

export function subscribeZenSessionsCloud(
  uid: string,
  onData: (sessions: ZenSession[]) => void,
  onStatus: (state: CloudSyncState, message?: string) => void,
): () => void {
  onStatus('syncing');

  // Idempotent one-time migration from localStorage without deleting local backup
  void (async () => {
    try {
      const raw = localStorage.getItem(ZEN_SESSIONS_KEY);
      if (!raw) return;
      const localList = JSON.parse(raw) as ZenSession[];
      if (!Array.isArray(localList)) return;
      for (const s of localList.slice(0, 50)) {
        if (!s?.id) continue;
        const id = safeDocId(s.id);
        const ref = doc(db, 'users', uid, 'zenSessions', id);
        const snap = await getDoc(ref);
        if (snap.exists()) continue;
        await setDoc(ref, {
          ownerId: uid,
          topic: String(s.topic || 'Quiet focus').slice(0, 100),
          ...(s.targetMinutes && s.targetMinutes > 0
            ? { targetMinutes: Math.min(480, Math.round(s.targetMinutes)) }
            : {}),
          durationSeconds: Math.max(0, Math.min(28800, Math.round(Number(s.durationSeconds) || 0))),
          date: String(s.date || ''),
          completed: Boolean(s.completed),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Local backup preserved; surfaced via snapshot error callback
    }
  })();

  const q = query(
    collection(db, 'users', uid, 'zenSessions'),
    where('ownerId', '==', uid),
    limit(200),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows: ZenSession[] = snap.docs.map((d) => {
        const data = d.data();
        const created = data.createdAt;
        const createdIso =
          created && typeof created.toDate === 'function'
            ? created.toDate().toISOString()
            : typeof created === 'string'
              ? created
              : new Date().toISOString();
        return {
          id: d.id,
          topic: String(data.topic || 'Quiet focus'),
          ...(typeof data.targetMinutes === 'number' ? { targetMinutes: data.targetMinutes } : {}),
          durationSeconds: Number(data.durationSeconds) || 0,
          date: String(data.date || ''),
          completed: Boolean(data.completed),
          createdAt: createdIso,
        };
      });
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(rows);
      onStatus('synced');
    },
    (err) => {
      if (isOfflineError(err)) onStatus('offline', 'Offline');
      else if (isPermissionError(err)) {
        onStatus('error', 'Deploy updated Firestore rules to sync Zen sessions.');
      } else {
        onStatus('error', 'Sync paused');
      }
    },
  );
}

export async function saveZenSessionCloud(uid: string, session: ZenSession): Promise<void> {
  const ref = doc(db, 'users', uid, 'zenSessions', safeDocId(session.id));
  await setDoc(ref, {
    ownerId: uid,
    topic: session.topic.slice(0, 100),
    ...(session.targetMinutes && session.targetMinutes > 0
      ? { targetMinutes: Math.min(480, Math.round(session.targetMinutes)) }
      : {}),
    durationSeconds: Math.max(0, Math.min(28800, Math.round(session.durationSeconds))),
    date: session.date,
    completed: Boolean(session.completed),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

// ============================================================================
// 4. Spotify Alarms (Firestore: users/{uid}/spotifyAlarms/{id})
// ============================================================================

export function subscribeSpotifyAlarmsCloud(
  uid: string,
  onData: (alarms: SpotifyAlarm[]) => void,
  onStatus: (state: CloudSyncState, message?: string) => void,
): () => void {
  onStatus('syncing');

  // Idempotent one-time migration from localStorage
  void (async () => {
    try {
      const raw = localStorage.getItem(SPOTIFY_ALARMS_KEY);
      if (!raw) return;
      const localList = JSON.parse(raw) as SpotifyAlarm[];
      if (!Array.isArray(localList)) return;
      for (const a of localList.slice(0, 20)) {
        if (!a?.id) continue;
        const id = safeDocId(a.id);
        const ref = doc(db, 'users', uid, 'spotifyAlarms', id);
        const snap = await getDoc(ref);
        if (snap.exists()) continue;
        await setDoc(ref, {
          ownerId: uid,
          time: String(a.time || '07:30').slice(0, 10),
          ...(a.label ? { label: String(a.label).slice(0, 60) } : {}),
          ...(a.repeat ? { repeat: a.repeat } : {}),
          trackId: String(a.trackId || '').slice(0, 100),
          trackName: String(a.trackName || '').slice(0, 140),
          artist: String(a.artist || '').slice(0, 140),
          ...(a.imageUrl ? { imageUrl: a.imageUrl.slice(0, 500) } : {}),
          trackUrl: String(a.trackUrl || '').slice(0, 300),
          enabled: Boolean(a.enabled),
          ...(a.lastTriggeredDate ? { lastTriggeredDate: a.lastTriggeredDate.slice(0, 20) } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Handled via snapshot error callback
    }
  })();

  const q = query(
    collection(db, 'users', uid, 'spotifyAlarms'),
    where('ownerId', '==', uid),
    limit(40),
  );

  return onSnapshot(
    q,
    (snap) => {
      const rows: SpotifyAlarm[] = snap.docs.map((d) => {
        const data = d.data();
        const created = data.createdAt;
        const createdIso =
          created && typeof created.toDate === 'function'
            ? created.toDate().toISOString()
            : typeof created === 'string'
              ? created
              : new Date().toISOString();
        return {
          id: d.id,
          time: String(data.time || '07:30'),
          ...(typeof data.label === 'string' && data.label ? { label: data.label } : {}),
          ...(data.repeat === 'once' || data.repeat === 'daily' || data.repeat === 'weekdays'
            ? { repeat: data.repeat }
            : {}),
          trackId: String(data.trackId || ''),
          trackName: String(data.trackName || ''),
          artist: String(data.artist || ''),
          ...(typeof data.imageUrl === 'string' && data.imageUrl ? { imageUrl: data.imageUrl } : {}),
          trackUrl: String(data.trackUrl || ''),
          enabled: Boolean(data.enabled),
          ...(typeof data.lastTriggeredDate === 'string'
            ? { lastTriggeredDate: data.lastTriggeredDate }
            : {}),
          createdAt: createdIso,
        };
      });
      rows.sort((a, b) => a.time.localeCompare(b.time));
      onData(rows);
      onStatus('synced');
    },
    (err) => {
      if (isOfflineError(err)) onStatus('offline', 'Offline');
      else if (isPermissionError(err)) {
        onStatus('error', 'Deploy updated Firestore rules to sync Spotify alarms.');
      } else {
        onStatus('error', 'Sync paused');
      }
    },
  );
}

export async function saveSpotifyAlarmCloud(uid: string, alarm: SpotifyAlarm): Promise<void> {
  const ref = doc(db, 'users', uid, 'spotifyAlarms', safeDocId(alarm.id));
  await setDoc(ref, {
    ownerId: uid,
    time: alarm.time.slice(0, 10),
    ...(alarm.label ? { label: alarm.label.slice(0, 60) } : {}),
    ...(alarm.repeat ? { repeat: alarm.repeat } : {}),
    trackId: alarm.trackId.slice(0, 100),
    trackName: alarm.trackName.slice(0, 140),
    artist: alarm.artist.slice(0, 140),
    ...(alarm.imageUrl ? { imageUrl: alarm.imageUrl.slice(0, 500) } : {}),
    trackUrl: alarm.trackUrl.slice(0, 300),
    enabled: Boolean(alarm.enabled),
    ...(alarm.lastTriggeredDate ? { lastTriggeredDate: alarm.lastTriggeredDate.slice(0, 20) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
}

export async function updateSpotifyAlarmCloud(
  uid: string,
  id: string,
  patch: { enabled?: boolean; lastTriggeredDate?: string },
): Promise<void> {
  const ref = doc(db, 'users', uid, 'spotifyAlarms', safeDocId(id));
  await updateDoc(ref, {
    ...patch,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteSpotifyAlarmCloud(uid: string, id: string): Promise<void> {
  await deleteDoc(doc(db, 'users', uid, 'spotifyAlarms', safeDocId(id)));
}
