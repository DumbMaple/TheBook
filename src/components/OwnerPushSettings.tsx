import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2 } from 'lucide-react';
import { getAuthHeaders } from '../lib/firebase';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = window.atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function OwnerPushSettings({ uid }: { uid?: string }) {
  const [loading, setLoading] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [configured, setConfigured] = useState(false);
  const [persistentStore, setPersistentStore] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [subscribedHere, setSubscribedHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const browserSupported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;

  const permState: NotificationPermission | 'unsupported' = browserSupported
    ? Notification.permission
    : 'unsupported';

  const loadStatus = useCallback(async () => {
    if (!uid) {
      setIsOwner(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/push/status', { headers });
      if (!resp.ok) {
        const d = (await resp.json().catch(() => ({}))) as {
          isOwner?: boolean;
          configured?: boolean;
          persistentStoreConfigured?: boolean;
          error?: string;
        };
        if (d.isOwner) {
          setIsOwner(true);
          if (typeof d.configured === 'boolean') setConfigured(d.configured);
          if (typeof d.persistentStoreConfigured === 'boolean') {
            setPersistentStore(d.persistentStoreConfigured);
          }
        }
        setError(d.error || 'Could not load owner push status.');
        setLoading(false);
        return;
      }
      const data = (await resp.json()) as {
        isOwner?: boolean;
        configured?: boolean;
        persistentStoreConfigured?: boolean;
        deviceCount?: number;
        endpoints?: string[];
      };
      setIsOwner(Boolean(data.isOwner));
      setConfigured(Boolean(data.configured));
      setPersistentStore(Boolean(data.persistentStoreConfigured));
      setDeviceCount(Number(data.deviceCount) || 0);

      if (data.isOwner && browserSupported) {
        const reg = await navigator.serviceWorker.getRegistration();
        const existingSub = await reg?.pushManager.getSubscription();
        setSubscribedHere(
          Boolean(existingSub && (data.endpoints || []).includes(existingSub.endpoint)),
        );
      }
    } catch {
      // Non-fatal
    } finally {
      setLoading(false);
    }
  }, [uid, browserSupported]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  // Never render for non-owners or while loading
  if (loading || !isOwner) return null;

  const handleEnable = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!browserSupported) {
        throw new Error('This browser does not support Web Push notifications.');
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        throw new Error(
          permission === 'denied'
            ? 'Notification permission is blocked. Enable notifications for this site in your browser settings.'
            : 'Notification permission was dismissed.',
        );
      }

      const keyResp = await fetch('/api/push/vapid-public-key');
      const keyData = (await keyResp.json()) as { configured?: boolean; publicKey?: string | null };
      if (!keyData.configured || !keyData.publicKey) {
        throw new Error('VAPID keys are not configured on Render yet.');
      }

      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      const sub =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(keyData.publicKey),
        }));

      const headers = await getAuthHeaders();
      const saveResp = await fetch('/api/push/subscribe', {
        method: 'POST',
        headers,
        body: JSON.stringify({ subscription: sub.toJSON(), scope: 'owner' }),
      });
      const saveData = (await saveResp.json()) as { deviceCount?: number; error?: string };
      if (!saveResp.ok) {
        throw new Error(saveData.error || 'Could not register this device for push alerts.');
      }

      setSubscribedHere(true);
      setDeviceCount(Number(saveData.deviceCount) || 1);
      setNotice('Push alerts enabled on this device for Spotify access requests.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not enable push alerts.');
    } finally {
      setBusy(false);
    }
  };

  const handleDisable = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const reg = browserSupported ? await navigator.serviceWorker.getRegistration() : undefined;
      const existing = await reg?.pushManager.getSubscription();
      const endpoint = existing?.endpoint || '';
      if (existing) {
        await existing.unsubscribe().catch(() => {});
      }
      if (endpoint) {
        const headers = await getAuthHeaders();
        const delResp = await fetch('/api/push/subscribe', {
          method: 'DELETE',
          headers,
          body: JSON.stringify({ endpoint, scope: 'owner' }),
        });
        const delData = (await delResp.json().catch(() => ({}))) as { deviceCount?: number };
        setDeviceCount(Number(delData.deviceCount) || 0);
      }
      setSubscribedHere(false);
      setNotice('Push alerts disabled on this device.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disable push alerts.');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch('/api/push/test', {
        method: 'POST',
        headers,
        body: JSON.stringify({ scope: 'owner' }),
      });
      const data = (await resp.json()) as {
        notified?: boolean;
        sentCount?: number;
        totalDevices?: number;
        note?: string;
      };
      if (data.notified) {
        setNotice(`Test push sent to ${data.sentCount} of ${data.totalDevices} registered device(s).`);
      } else {
        setError(data.note || 'Could not deliver test push notification.');
      }
    } catch {
      setError('Could not reach push test endpoint.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-t border-[var(--border-hairline)] pt-5 space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <BellRing className="h-4 w-4 text-[var(--accent-sage)]" />
            <h3 className="text-sm font-medium text-[var(--text-primary)]">
              Owner Spotify Request Alerts
            </h3>
          </div>
          <p className="text-xs text-[var(--text-muted)] max-w-md">
            Receive free browser push notifications on your laptop and phone whenever someone requests Spotify access.
            {' '}
            <span className="font-mono text-[11px] tabular-nums">
              {deviceCount} {deviceCount === 1 ? 'device' : 'devices'} registered.
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {subscribedHere ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSendTest()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive-soft)] px-3.5 py-1.5 text-xs font-medium text-[var(--accent-sage)] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Send test push
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDisable()}
                className="min-h-[38px] rounded-xl border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-paper-soft)] disabled:opacity-50"
              >
                Disable on this device
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy || !browserSupported || !configured || permState === 'denied'}
              onClick={() => void handleEnable()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[var(--accent-olive)] px-4 py-1.5 text-xs font-medium text-white dark:text-[#090909] disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Enable push notifications
            </button>
          )}
        </div>
      </div>

      {!browserSupported && (
        <p className="text-xs text-[var(--text-muted)]">
          This browser doesn&apos;t support Web Push. Try Chrome, Edge, Firefox, or installed Safari PWA (iOS 16.4+).
        </p>
      )}
      {browserSupported && permState === 'denied' && (
        <p className="text-xs text-[#8f2d23] dark:text-[#f4b9b0]">
          Browser notifications are blocked for this site. Allow them in your browser site settings to enable push alerts.
        </p>
      )}
      {!configured && (
        <p className="text-xs text-[var(--text-muted)]">
          Waiting for <code>VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code> on Render.
        </p>
      )}
      {configured && !persistentStore && (
        <p className="text-xs text-[var(--text-muted)]">
          Tip: Add <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> on Render so background pushes stay active immediately after server restarts.
        </p>
      )}
      {notice && <p className="text-xs text-[var(--accent-sage)]">{notice}</p>}
      {error && <p className="text-xs text-[#8f2d23] dark:text-[#f4b9b0]">{error}</p>}
    </div>
  );
}
