import { getAuthHeaders } from './firebase';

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

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent.toLowerCase();
  const isIpadOS =
    /macintosh/.test(ua) && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1;
  return isIpadOS || /iphone|ipad|ipod/.test(ua);
}

export function isStandaloneMode(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** On iOS, Web Push only works when iOS 16.4+ AND TheBook is installed to the Home Screen. */
export function isIOSInstallRequired(): boolean {
  return isIOSDevice() && !isStandaloneMode();
}

export function computeTaskFireAtMs(dueDate: string, dueTime: string): {
  fireAtMs: number;
  timezoneOffsetMinutes: number;
} | null {
  const dMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dueDate || '').trim());
  const tMatch = /^(\d{2}):(\d{2})$/.exec((dueTime || '').trim());
  if (!dMatch || !tMatch) return null;
  const year = Number(dMatch[1]);
  const month = Number(dMatch[2]) - 1;
  const day = Number(dMatch[3]);
  const hour = Number(tMatch[1]);
  const minute = Number(tMatch[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  const local = new Date(year, month, day, hour, minute, 0, 0);
  const ms = local.getTime();
  if (!Number.isFinite(ms)) return null;
  return { fireAtMs: ms, timezoneOffsetMinutes: local.getTimezoneOffset() };
}

export interface TaskPushStatusResponse {
  configured: boolean;
  persistentStoreConfigured: boolean;
  deviceCount: number;
  endpoints: string[];
  subscribedOnThisDevice: boolean;
}

export async function getTaskPushStatus(): Promise<TaskPushStatusResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/push/task-status', { headers });
  if (!resp.ok) {
    return {
      configured: false,
      persistentStoreConfigured: false,
      deviceCount: 0,
      endpoints: [],
      subscribedOnThisDevice: false,
    };
  }
  const data = (await resp.json()) as {
    configured?: boolean;
    persistentStoreConfigured?: boolean;
    deviceCount?: number;
    endpoints?: string[];
  };
  let subscribedOnThisDevice = false;
  if (isPushSupported()) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const existing = await reg?.pushManager.getSubscription();
      subscribedOnThisDevice = Boolean(
        existing && Array.isArray(data.endpoints) && data.endpoints.includes(existing.endpoint),
      );
    } catch {
      subscribedOnThisDevice = false;
    }
  }
  return {
    configured: Boolean(data.configured),
    persistentStoreConfigured: Boolean(data.persistentStoreConfigured),
    deviceCount: Number(data.deviceCount) || 0,
    endpoints: Array.isArray(data.endpoints) ? data.endpoints : [],
    subscribedOnThisDevice,
  };
}

export async function subscribeTaskPush(): Promise<{ ok: boolean; message: string }> {
  if (isIOSInstallRequired()) {
    return { ok: false, message: 'Install TheBook to your Home Screen on iOS first to enable task alerts.' };
  }
  if (!isPushSupported()) {
    return { ok: false, message: 'This browser does not support Web Push notifications.' };
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      ok: false,
      message:
        permission === 'denied'
          ? 'Notifications are blocked in your browser settings.'
          : 'Notification permission was dismissed.',
    };
  }

  const keyResp = await fetch('/api/push/public-key');
  const keyData = (await keyResp.json().catch(() => ({}))) as {
    configured?: boolean;
    publicKey?: string | null;
  };
  if (!keyResp.ok || !keyData.configured || !keyData.publicKey) {
    return {
      ok: false,
      message: 'Browser alerts are enabled while TheBook is open. Server VAPID keys are needed for closed-app delivery.',
    };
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
  const resp = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers,
    body: JSON.stringify({ subscription: sub.toJSON(), scope: 'tasks', includeOwnerAlerts: true }),
  });
  const data = (await resp.json().catch(() => ({}))) as { error?: string };
  if (!resp.ok) {
    return { ok: false, message: data.error || 'Could not enable task alerts on this device.' };
  }
  return { ok: true, message: 'Task alerts active on this device.' };
}

export async function unsubscribeTaskPush(): Promise<{ ok: boolean; message: string }> {
  if (!isPushSupported()) return { ok: true, message: 'Task alerts turned off.' };
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const existing = await reg?.pushManager.getSubscription();
    const endpoint = existing?.endpoint || '';
    if (existing) await existing.unsubscribe().catch(() => {});
    if (endpoint) {
      const headers = await getAuthHeaders();
      await fetch('/api/push/subscribe', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ endpoint, scope: 'tasks' }),
      });
    }
    return { ok: true, message: 'Task alerts turned off on this device.' };
  } catch {
    return { ok: false, message: 'Could not turn off task alerts right now.' };
  }
}

export async function sendTaskTestPush(): Promise<{ ok: boolean; message: string }> {
  try {
    const headers = await getAuthHeaders();
    const resp = await fetch('/api/push/test', {
      method: 'POST',
      headers,
      body: JSON.stringify({ scope: 'tasks' }),
    });
    const data = (await resp.json().catch(() => ({}))) as {
      notified?: boolean;
      sentCount?: number;
      totalDevices?: number;
      note?: string;
      error?: string;
    };
    if (!resp.ok) return { ok: false, message: data.error || 'Could not send test alert.' };
    if (data.notified) {
      return {
        ok: true,
        message: `Test notification sent (${data.sentCount}/${data.totalDevices} device).`,
      };
    }
    return { ok: false, message: data.note || 'Enable task alerts first to send a test.' };
  } catch {
    return { ok: false, message: 'Could not reach the notification service right now.' };
  }
}

export async function scheduleTaskPush(task: {
  taskId: string;
  title: string;
  dueDate: string;
  dueTime: string;
}): Promise<void> {
  const computed = computeTaskFireAtMs(task.dueDate, task.dueTime);
  if (!computed) return;
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/push/schedule-task', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        taskId: task.taskId,
        title: task.title,
        dueDate: task.dueDate,
        dueTime: task.dueTime,
        timezoneOffsetMinutes: computed.timezoneOffsetMinutes,
        fireAtMs: computed.fireAtMs,
      }),
    });
  } catch {
    // Non-fatal: task stays saved in Firestore even if push scheduling is temporarily unreachable
  }
}

export async function cancelTaskPush(taskId: string): Promise<void> {
  if (!taskId) return;
  try {
    const headers = await getAuthHeaders();
    await fetch(`/api/push/schedule-task/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
      headers,
    });
  } catch {
    // Non-fatal cleanup
  }
}
