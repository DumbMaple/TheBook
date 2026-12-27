import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, getAuthHeaders } from '../lib/firebase';
import type {
  ConnectedAppRecord,
  IntegrationConfigStatus,
  IntegrationProvider,
  ScreenTimeAppEntry,
  ScreenTimeLog,
  SpotifySummary,
  StravaSummary,
} from '../types';
import {
  buildMiloConnectedContext,
  computeScreenFreeMinutes,
  normalizeScreenTimeApps,
} from '../utils/integrations';
import { todayISO } from '../utils/planner';

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function safeParseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return typeof window !== 'undefined' && origin === window.location.origin;
}

function defaultRecord(provider: IntegrationProvider): ConnectedAppRecord {
  return {
    id: provider,
    provider,
    status: 'disconnected',
    accountLabel: '',
    scopes: [],
    lastSyncAt: '',
    errorMessage: '',
    retainDataOnDisconnect: false,
    spotifySummary: null,
    stravaSummary: null,
    updatedAt: '',
  };
}

export function useConnectedApps({
  uid,
  authReady,
  isVerifiedSession,
}: {
  uid?: string;
  authReady: boolean;
  isVerifiedSession: boolean;
}) {
  const [records, setRecords] = useState<Record<IntegrationProvider, ConnectedAppRecord>>({
    spotify: defaultRecord('spotify'),
    strava: defaultRecord('strava'),
    screentime: defaultRecord('screentime'),
  });
  const [screenTimeLogs, setScreenTimeLogs] = useState<ScreenTimeLog[]>([]);
  const [config, setConfig] = useState<IntegrationConfigStatus>({
    spotifyConfigured: false,
    stravaConfigured: false,
    callbackUrl: typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '',
  });
  const [busyProvider, setBusyProvider] = useState<IntegrationProvider | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [browserSessionMinutes, setBrowserSessionMinutes] = useState(0);

  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);
  const activeProviderRef = useRef<'spotify' | 'strava' | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  // Measure real active tab time inside The Book via Page Visibility API
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const today = todayISO();
    const key = `the_book_session_secs_${today}`;
    let seconds = 0;
    try {
      seconds = Number(localStorage.getItem(key) || '0') || 0;
    } catch {
      seconds = 0;
    }
    setBrowserSessionMinutes(Math.floor(seconds / 60));

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        seconds += 15;
        setBrowserSessionMinutes(Math.floor(seconds / 60));
        try {
          localStorage.setItem(key, String(seconds));
        } catch {
          // Ignore storage quota warnings
        }
      }
    }, 15000);

    return () => window.clearInterval(timer);
  }, []);

  // Load non-secret server config
  useEffect(() => {
    let active = true;
    fetch('/api/integrations/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: IntegrationConfigStatus | null) => {
        if (active && data) setConfig(data);
      })
      .catch(() => {
        // Non-fatal; UI still shows honest status
      });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to user's Firestore connectedApps & screenTimeLogs (cross-device sync)
  useEffect(() => {
    if (!authReady || !uid || !isVerifiedSession) {
      setRecords({
        spotify: defaultRecord('spotify'),
        strava: defaultRecord('strava'),
        screentime: defaultRecord('screentime'),
      });
      setScreenTimeLogs([]);
      return;
    }

    const appsQuery = query(
      collection(db, 'users', uid, 'connectedApps'),
      where('ownerId', '==', uid),
      limit(10),
    );
    const unsubApps = onSnapshot(
      appsQuery,
      (snap) => {
        const next: Record<IntegrationProvider, ConnectedAppRecord> = {
          spotify: defaultRecord('spotify'),
          strava: defaultRecord('strava'),
          screentime: defaultRecord('screentime'),
        };
        snap.docs.forEach((d) => {
          const id = d.id as IntegrationProvider;
          if (id !== 'spotify' && id !== 'strava' && id !== 'screentime') return;
          const data = d.data();
          const parsedSummary = safeParseJson<Record<string, unknown>>(data.summaryJson);
          next[id] = {
            id,
            provider: id,
            status:
              data.status === 'connected' || data.status === 'error' || data.status === 'expired'
                ? data.status
                : 'disconnected',
            accountLabel: String(data.accountLabel || ''),
            scopes: Array.isArray(data.scopes) ? data.scopes.map(String).slice(0, 15) : [],
            lastSyncAt: String(data.lastSyncAt || ''),
            errorMessage: String(data.errorMessage || ''),
            retainDataOnDisconnect: Boolean(data.retainDataOnDisconnect),
            spotifySummary: id === 'spotify' ? (parsedSummary as SpotifySummary | null) : null,
            stravaSummary: id === 'strava' ? (parsedSummary as StravaSummary | null) : null,
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        setRecords(next);
      },
      (err) => {
        console.warn('[connectedApps listener]', err.message);
      },
    );

    const logsQuery = query(
      collection(db, 'users', uid, 'screenTimeLogs'),
      where('ownerId', '==', uid),
      limit(30),
    );
    const unsubLogs = onSnapshot(
      logsQuery,
      (snap) => {
        const items: ScreenTimeLog[] = snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            date: String(data.date || d.id),
            totalMinutes: Math.max(0, Math.min(1440, Number(data.totalMinutes) || 0)),
            screenFreeMinutes: Math.max(0, Math.min(1440, Number(data.screenFreeMinutes) || 0)),
            source:
              data.source === 'browser-session' ||
              data.source === 'android-companion' ||
              data.source === 'ios-companion'
                ? data.source
                : 'manual',
            apps: Array.isArray(data.apps)
              ? data.apps
                  .map((a: Record<string, unknown>) => ({
                    appName: String(a.appName || ''),
                    minutes: Number(a.minutes) || 0,
                    category: String(a.category || 'General'),
                  }))
                  .filter((a: ScreenTimeAppEntry) => a.appName && a.minutes > 0)
                  .slice(0, 20)
              : [],
            updatedAt: tsToIso(data.updatedAt),
          };
        });
        items.sort((a, b) => b.date.localeCompare(a.date));
        setScreenTimeLogs(items);
      },
      (err) => {
        console.warn('[screenTimeLogs listener]', err.message);
      },
    );

    return () => {
      unsubApps();
      unsubLogs();
    };
  }, [authReady, uid, isVerifiedSession]);

  const persistAppRecord = useCallback(
    async (provider: IntegrationProvider, patch: Partial<ConnectedAppRecord>) => {
      if (!uid || !isVerifiedSession) return;
      const existing = records[provider];
      const merged: ConnectedAppRecord = { ...existing, ...patch, id: provider, provider };
      const summaryObj =
        provider === 'spotify'
          ? merged.spotifySummary
          : provider === 'strava'
            ? merged.stravaSummary
            : null;
      const summaryJson = summaryObj ? JSON.stringify(summaryObj).slice(0, 19500) : '';

      const ref = doc(db, 'users', uid, 'connectedApps', provider);
      const snap = await getDoc(ref);
      const fields = {
        status: merged.status,
        accountLabel: merged.accountLabel.slice(0, 120),
        scopes: merged.scopes.slice(0, 15),
        lastSyncAt: merged.lastSyncAt.slice(0, 40),
        errorMessage: merged.errorMessage.slice(0, 300),
        retainDataOnDisconnect: Boolean(merged.retainDataOnDisconnect),
        summaryJson,
        updatedAt: serverTimestamp(),
      };
      if (snap.exists()) {
        await updateDoc(ref, fields);
      } else {
        await setDoc(ref, {
          ownerId: uid,
          provider,
          ...fields,
          createdAt: serverTimestamp(),
        });
      }
    },
    [uid, isVerifiedSession, records],
  );

  const syncProvider = useCallback(
    async (provider: 'spotify' | 'strava') => {
      if (!uid || !isVerifiedSession) return false;
      setError('');
      setNotice('');
      setBusyProvider(provider);
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch(`/api/integrations/${provider}/sync`, {
          method: 'POST',
          headers,
          credentials: 'include',
        });
        const data = await resp.json();
        if (!resp.ok) {
          const isExpired = resp.status === 401;
          await persistAppRecord(provider, {
            status: isExpired ? 'expired' : 'error',
            errorMessage: String(data.error || 'Sync failed. Please retry.'),
          });
          setError(String(data.error || `Could not sync ${provider}.`));
          return false;
        }

        await persistAppRecord(provider, {
          status: 'connected',
          accountLabel: String(data.accountLabel || ''),
          scopes: Array.isArray(data.scopes) ? data.scopes.map(String) : [],
          lastSyncAt: String(data.syncedAt || new Date().toISOString()),
          errorMessage: '',
          spotifySummary: provider === 'spotify' ? (data.summary as SpotifySummary) : null,
          stravaSummary: provider === 'strava' ? (data.summary as StravaSummary) : null,
        });
        setNotice(`${provider === 'spotify' ? 'Spotify' : 'Strava'} synced successfully.`);
        window.setTimeout(() => setNotice(''), 3000);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Network error during sync.';
        setError(msg);
        return false;
      } finally {
        setBusyProvider(null);
      }
    },
    [uid, isVerifiedSession, persistAppRecord],
  );

  // Listen for OAuth popup completion
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; provider?: 'spotify' | 'strava'; error?: string } | null;
      if (!data?.type) return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        const provider = data.provider || activeProviderRef.current;
        stopPolling();
        popupRef.current = null;
        activeProviderRef.current = null;
        if (provider) {
          void syncProvider(provider);
        } else {
          setBusyProvider(null);
        }
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        activeProviderRef.current = null;
        setBusyProvider(null);
        setError(data.error || 'OAuth authorization was not completed.');
      }
    };

    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopPolling();
    };
  }, [stopPolling, syncProvider]);

  const connectOAuth = useCallback(
    async (provider: 'spotify' | 'strava') => {
      if (!uid || !isVerifiedSession) return;
      setError('');
      setNotice('');
      setBusyProvider(provider);
      try {
        const headers = await getAuthHeaders();
        const resp = await fetch(`/api/integrations/${provider}/auth-url`, {
          headers,
          credentials: 'include',
        });
        const data = await resp.json();
        if (!resp.ok || !data.url) {
          setBusyProvider(null);
          setError(String(data.error || 'Could not start authorization.'));
          return;
        }

        const popup = window.open(data.url, 'the_book_oauth_popup', 'width=560,height=700');
        if (!popup) {
          setBusyProvider(null);
          setError('Popups are blocked. Allow popups for this site and try again.');
          return;
        }

        popupRef.current = popup;
        activeProviderRef.current = provider;
        stopPolling();
        pollRef.current = window.setInterval(async () => {
          if (!popup.closed) return;
          stopPolling();
          popupRef.current = null;
          activeProviderRef.current = null;
          try {
            const stHeaders = await getAuthHeaders();
            const stResp = await fetch('/api/integrations/status', {
              headers: stHeaders,
              credentials: 'include',
            });
            if (stResp.ok) {
              const st = (await stResp.json()) as Record<'spotify' | 'strava', { tokenPresent: boolean }>;
              if (st[provider]?.tokenPresent) {
                await syncProvider(provider);
                return;
              }
            }
          } catch {
            // Ignore transient status check errors on manual close
          }
          setBusyProvider(null);
        }, 600);
      } catch (err) {
        setBusyProvider(null);
        setError(err instanceof Error ? err.message : 'Unable to start connection.');
      }
    },
    [uid, isVerifiedSession, stopPolling, syncProvider],
  );

  const disconnectProvider = useCallback(
    async (provider: IntegrationProvider, retainData?: boolean) => {
      if (!uid || !isVerifiedSession) return;
      const keep = retainData ?? records[provider].retainDataOnDisconnect;
      setBusyProvider(provider);
      setError('');
      setNotice('');
      try {
        if (provider === 'spotify' || provider === 'strava') {
          const headers = await getAuthHeaders();
          await fetch(`/api/integrations/${provider}/disconnect`, {
            method: 'POST',
            headers,
            credentials: 'include',
          });
        }
        await persistAppRecord(provider, {
          status: 'disconnected',
          accountLabel: keep ? records[provider].accountLabel : '',
          scopes: [],
          errorMessage: '',
          retainDataOnDisconnect: keep,
          spotifySummary: provider === 'spotify' && keep ? records.spotify.spotifySummary : null,
          stravaSummary: provider === 'strava' && keep ? records.strava.stravaSummary : null,
          lastSyncAt: keep ? records[provider].lastSyncAt : '',
        });
        setNotice(
          `${provider === 'spotify' ? 'Spotify' : provider === 'strava' ? 'Strava' : 'Screen Time'} disconnected.${keep ? ' Cached summary retained.' : ' Cached data cleared.'}`,
        );
        window.setTimeout(() => setNotice(''), 3000);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to disconnect cleanly.');
      } finally {
        setBusyProvider(null);
      }
    },
    [uid, isVerifiedSession, records, persistAppRecord],
  );

  const toggleRetainOnDisconnect = useCallback(
    async (provider: IntegrationProvider, next: boolean) => {
      await persistAppRecord(provider, { retainDataOnDisconnect: next });
    },
    [persistAppRecord],
  );

  const enableScreenTimeTracking = useCallback(async () => {
    await persistAppRecord('screentime', {
      status: 'connected',
      accountLabel: 'Manual & Browser Tab',
      scopes: ['manual_logs', 'page_visibility'],
      lastSyncAt: new Date().toISOString(),
      errorMessage: '',
    });
    setNotice('Screen Time tracking enabled on this account.');
    window.setTimeout(() => setNotice(''), 3000);
  }, [persistAppRecord]);

  const saveScreenTimeLog = useCallback(
    async (date: string, totalMinutes: number, apps: ScreenTimeAppEntry[]) => {
      if (!uid || !isVerifiedSession) return;
      const cleanDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : todayISO();
      const normalizedApps = normalizeScreenTimeApps(apps);
      const appSum = normalizedApps.reduce((acc, a) => acc + a.minutes, 0);
      const safeTotal = Math.max(appSum, Math.max(0, Math.min(1440, Math.round(totalMinutes))));
      const screenFreeMinutes = computeScreenFreeMinutes(safeTotal);

      const logRef = doc(db, 'users', uid, 'screenTimeLogs', cleanDate);
      const existingSnap = await getDoc(logRef);
      const logFields = {
        date: cleanDate,
        totalMinutes: safeTotal,
        screenFreeMinutes,
        source: 'manual' as const,
        apps: normalizedApps,
        updatedAt: serverTimestamp(),
      };
      if (existingSnap.exists()) {
        await updateDoc(logRef, logFields);
      } else {
        await setDoc(logRef, {
          ownerId: uid,
          ...logFields,
          createdAt: serverTimestamp(),
        });
      }

      await persistAppRecord('screentime', {
        status: 'connected',
        accountLabel: 'Manual & Browser Tab',
        scopes: ['manual_logs', 'page_visibility'],
        lastSyncAt: new Date().toISOString(),
        errorMessage: '',
      });
      setNotice('Daily Screen Time saved and synced.');
      window.setTimeout(() => setNotice(''), 2500);
    },
    [uid, isVerifiedSession, persistAppRecord],
  );

  const deleteScreenTimeLog = useCallback(
    async (date: string) => {
      if (!uid || !isVerifiedSession) return;
      await deleteDoc(doc(db, 'users', uid, 'screenTimeLogs', date));
    },
    [uid, isVerifiedSession],
  );

  const todayScreenTimeLog = useMemo(
    () => screenTimeLogs.find((l) => l.date === todayISO()) || null,
    [screenTimeLogs],
  );

  const miloConnectedContext = useMemo(
    () =>
      buildMiloConnectedContext({
        spotify: records.spotify.status === 'connected' ? records.spotify.spotifySummary : null,
        strava: records.strava.status === 'connected' ? records.strava.stravaSummary : null,
        todayScreenTime:
          records.screentime.status === 'connected' ? todayScreenTimeLog : null,
      }),
    [records, todayScreenTimeLog],
  );

  return {
    records,
    screenTimeLogs,
    todayScreenTimeLog,
    browserSessionMinutes,
    config,
    busyProvider,
    notice,
    error,
    miloConnectedContext,
    clearFeedback: () => {
      setError('');
      setNotice('');
    },
    connectOAuth,
    syncProvider,
    disconnectProvider,
    toggleRetainOnDisconnect,
    enableScreenTimeTracking,
    saveScreenTimeLog,
    deleteScreenTimeLog,
  };
}
