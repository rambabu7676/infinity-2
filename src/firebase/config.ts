import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  disableNetwork,
  enableNetwork,
  setLogLevel,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  type Firestore,
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

// Suppress transient SDK background Watch-stream reconnect logs (`Connection failed 1 times`)
// that Firestore emits at error level during brief network/reload blips before auto-recovering.
// Explicit app-level Firestore errors still surface via handleFirestoreError and try/catch blocks.
if (typeof window !== 'undefined') {
  setLogLevel('silent');
}

// Initialize Firestore with forced long-polling so proxied/iframe browsers connect
// immediately via XHR long-polling without a 10-second WebChannel stream stall, plus
// persistent local cache (IndexedDB) so repeat loads cut redundant reads while keeping
// full real-time onSnapshot deltas intact.
function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId || undefined;
  const baseSettings = {
    experimentalForceLongPolling: true,
    experimentalLongPollingOptions: { timeoutSeconds: 15 },
    ignoreUndefinedProperties: true,
  };

  if (typeof window !== 'undefined') {
    const cacheCandidates = [
      () => persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      () => persistentLocalCache({ tabManager: persistentSingleTabManager({}) }),
      () => memoryLocalCache(),
    ];

    for (const makeCache of cacheCandidates) {
      try {
        return initializeFirestore(
          app,
          {
            ...baseSettings,
            localCache: makeCache(),
          },
          databaseId
        );
      } catch {
        // Fallback to next cache mode (e.g., private browsing blocking IndexedDB)
      }
    }
  }

  try {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  } catch {
    return getFirestore(app);
  }
}

export const db = createFirestoreInstance();

// Initialize Firebase Auth
export const auth = getAuth(app);

let networkSyncPromise: Promise<void> = Promise.resolve();

function syncBrowserConnectivity(): void {
  if (typeof window === 'undefined') return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    networkSyncPromise = disableNetwork(db).catch(() => {});
  } else {
    networkSyncPromise = enableNetwork(db).catch(() => {});
  }
}

// Keep Firestore network state aligned with browser connectivity so offline boots
// don't stall Watch streams before switching to offline mode.
if (typeof window !== 'undefined') {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    networkSyncPromise = disableNetwork(db).catch(() => {});
  }
  window.addEventListener('offline', () => {
    syncBrowserConnectivity();
  });
  window.addEventListener('online', () => {
    syncBrowserConnectivity();
    void testFirebaseConnection().catch(() => {});
  });
}

async function waitForPageReady(): Promise<void> {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  if (document.visibilityState === 'hidden') {
    await new Promise<void>((resolve) => {
      const onVisible = () => {
        if (document.visibilityState === 'visible') {
          document.removeEventListener('visibilitychange', onVisible);
          resolve();
        }
      };
      document.addEventListener('visibilitychange', onVisible);
    });
  }

  if (document.readyState !== 'complete') {
    await new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        window.removeEventListener('load', done);
        clearTimeout(timer);
        resolve();
      };
      const timer = window.setTimeout(done, 1200);
      window.addEventListener('load', done, { once: true });
    });
  }
}

let inFlightConnectionTest: Promise<boolean> | null = null;

// Test connection on boot per Firebase skill guidelines (after Auth & page readiness settle)
export async function testFirebaseConnection(): Promise<boolean> {
  if (inFlightConnectionTest) {
    return inFlightConnectionTest;
  }

  inFlightConnectionTest = (async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return false;
    }

    try {
      await auth.authStateReady();
      await waitForPageReady();
      await networkSyncPromise;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }

      const maxAttempts = 2;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await getDocFromServer(doc(db, 'test', 'connection'));
          return true;
        } catch (err) {
          const msg = err instanceof Error ? err.message.toLowerCase() : '';
          const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
          const isTransient =
            code === 'unavailable' ||
            msg.includes('unavailable') ||
            msg.includes('the client is offline') ||
            msg.includes('network');

          if (isTransient && attempt < maxAttempts && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
            await new Promise((r) => setTimeout(r, 1500));
            continue;
          }
          throw err;
        }
      }
      return false;
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.warn('Firebase client is offline or initializing.');
      }
      return false;
    } finally {
      inFlightConnectionTest = null;
    }
  })();

  return inFlightConnectionTest;
}

// Automatically test connection in background after Auth & page load settle
if (typeof window !== 'undefined') {
  testFirebaseConnection().catch(() => {});
}

export default app;
