// Lightweight "it's your turn" alerting for the public queue page. Everything
// degrades gracefully: if a capability is unavailable or blocked, the others
// still fire, and the in-page banner always shows.

/** Current Notification permission, or 'unsupported' if the API is missing. */
export function notificationPermission():
  | NotificationPermission
  | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/** Ask for Web Notification permission (must be called from a user gesture). */
export async function requestNotificationPermission(): Promise<
  NotificationPermission | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/** Short chime using the Web Audio API (no asset needed). */
function playChime(): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const notes = [880, 1174.66]; // A5 -> D6
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = ctx.currentTime + i * 0.18;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.3, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
    // Release the context shortly after the sound finishes.
    setTimeout(() => void ctx.close(), 800);
  } catch {
    /* audio may be blocked until a user gesture — ignore */
  }
}

/**
 * Alert the customer that they've been called: vibrate, chime, and (if granted)
 * raise a system notification that works even when the tab is backgrounded.
 */
export function alertCalled(businessName: string, number: number): void {
  if (typeof window === 'undefined') return;

  try {
    navigator.vibrate?.([250, 120, 250]);
  } catch {
    /* vibration unsupported — ignore */
  }

  playChime();

  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification("It's your turn!", {
        body: `${businessName} is calling #${number}. Please proceed to the counter.`,
        tag: 'linefree-your-turn',
      });
    } catch {
      /* some browsers only allow notifications from a SW — ignore */
    }
  }
}
