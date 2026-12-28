type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const RETURN_KEY = "libation.signin.return";
const TRIED_KEY = "libation.signin.tried";
const RETURN_FOR_MS = 15 * 60_000;
const AUTO_EVERY_MS = 5 * 60_000;

function sessionStore(): Store | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Reloading sends the page itself through the auth proxy, which signs in again; the fragment does not survive that, so it is kept here. */
export function signInAgain(hash: string, now = Date.now(), store = sessionStore(), reload = () => window.location.reload()): void {
  store?.setItem(RETURN_KEY, JSON.stringify({ hash, at: now }));
  store?.setItem(TRIED_KEY, String(now));
  reload();
}

/** Where the user was before signing in again; read once. */
export function takeReturnHash(now = Date.now(), store = sessionStore()): string | null {
  const raw = store?.getItem(RETURN_KEY);
  store?.removeItem(RETURN_KEY);
  try {
    const { hash, at } = JSON.parse(raw ?? "null") as { hash: string; at: number };
    return now - at < RETURN_FOR_MS && hash.startsWith("#/") ? hash : null;
  } catch {
    return null;
  }
}

/** At most one automatic reload in a while, so a proxy that keeps refusing cannot loop the page. */
export function mayReloadItself(now = Date.now(), store = sessionStore()): boolean {
  if (!store) return false;
  return now - Number(store.getItem(TRIED_KEY) ?? 0) > AUTO_EVERY_MS;
}
