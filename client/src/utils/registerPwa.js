let deferredPrompt = null;
let installedInCurrentSession = false;
const listeners = new Set();

function notifyListeners() {
  const snapshot = getPwaState();
  listeners.forEach((cb) => {
    try {
      cb(snapshot);
    } catch {
      // ignore subscriber errors
    }
  });
}

export function isRunningStandalone() {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export function isIosDevice() {
  if (typeof navigator === 'undefined') return false;
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function getPwaState() {
  return {
    canInstall: Boolean(deferredPrompt),
    isInstalled: isRunningStandalone() || installedInCurrentSession,
    isIos: isIosDevice(),
  };
}

export function subscribePwaState(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function promptPwaInstall() {
  if (!deferredPrompt) return { outcome: 'unavailable' };
  const promptEvent = deferredPrompt;
  deferredPrompt = null;
  notifyListeners();
  try {
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    return choice || { outcome: 'dismissed' };
  } catch {
    return { outcome: 'dismissed' };
  }
}

export function registerPwa() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installedInCurrentSession = false;
    deferredPrompt = event;
    notifyListeners();
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installedInCurrentSession = true;
    notifyListeners();
  });

  if (!('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    const isLocalhost =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!import.meta.env.PROD && !isLocalhost) return;

    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((registration) => {
        registration.addEventListener('updatefound', () => {
          const worker = registration.installing;
          if (!worker) return;
          worker.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        });
      })
      .catch(() => {
        // Service worker registration failed (e.g. non-HTTPS remote host); ignore gracefully.
      });
  });
}
