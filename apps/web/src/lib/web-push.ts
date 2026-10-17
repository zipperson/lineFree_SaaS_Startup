// Browser Web Push setup for the customer web flow. Registers the service
// worker, subscribes via the PushManager with the server's VAPID public key,
// and registers the subscription with the API. Everything degrades gracefully:
// if the browser lacks support or the user denies permission, callers just
// fall back to the foreground chime (see notify.ts).

import { API_URL } from './public-join-api';

export function webPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

/** Register the service worker (idempotent). Returns the registration. */
export async function ensureServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!webPushSupported()) return null;
  try {
    return await navigator.serviceWorker.register('/sw.js');
  } catch {
    return null;
  }
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function fetchVapidKey(): Promise<string | null> {
  try {
    const res = await fetch(`${API_URL}/web-push/public-key`);
    if (!res.ok) return null;
    const data = (await res.json()) as { publicKey: string | null };
    return data.publicKey;
  } catch {
    return null;
  }
}

/**
 * Subscribe this browser to Web Push for the signed-in customer and register
 * the subscription with the API. Must be triggered from a user gesture (the
 * permission prompt). Returns true if a subscription is active.
 */
export async function enableWebPush(customerToken: string): Promise<boolean> {
  if (!webPushSupported()) return false;

  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return false;

  const reg = await ensureServiceWorker();
  if (!reg) return false;

  const vapid = await fetchVapidKey();
  if (!vapid) return false; // server web push not configured (demo) → no-op

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid),
      });
    } catch {
      return false;
    }
  }

  const json = sub.toJSON();
  const keys = json.keys ?? {};
  try {
    const res = await fetch(`${API_URL}/me/web-push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${customerToken}`,
      },
      body: JSON.stringify({
        endpoint: json.endpoint,
        p256dh: keys.p256dh,
        auth: keys.auth,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}
