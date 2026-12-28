export interface ApiErrorDetail {
  code?: string | null;
  retryable?: boolean | null;
  fields?: Record<string, string>;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly detail: ApiErrorDetail = {},
  ) {
    super(message);
  }
}

/** The reverse proxy in front of the UI answered instead of the daemon, because its sign-in ran out. */
export class SignedOutError extends ApiError {
  constructor() {
    super(401, "Your sign-in has expired.");
  }
}

/** Waits before repeating a failed read, long enough for a waking laptop's network or a restarting daemon. */
const RETRY_MS = [400, 1500];

let signedOut = false;
const listeners = new Set<() => void>();

export const isSignedOut = (): boolean => signedOut;
export function onSignedOut(fn: () => void): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}

/**
 * The daemon never redirects, never sends HTML, and names the Bearer scheme on its own 401s.
 * A login page or a redirect to one is therefore an auth proxy's.
 */
function fromAuthProxy(res: Response): boolean {
  if (res.type === "opaqueredirect") return true;
  if (res.status === 401) return !/^bearer/i.test(res.headers.get("WWW-Authenticate") ?? "");
  return res.ok && /^text\/html/i.test(res.headers.get("Content-Type") ?? "");
}

const wait = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => {
      clearTimeout(t);
      reject(signal!.reason);
    };
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

async function send(path: string, init: RequestInit): Promise<Response> {
  const waits = init.method === "GET" ? RETRY_MS : [];
  for (let attempt = 0; ; attempt++) {
    const pause = waits[attempt];
    try {
      const res = await fetch(path, init);
      if (pause === undefined || ![502, 503, 504].includes(res.status)) return res;
    } catch (e) {
      if (init.signal?.aborted) throw e;
      if (pause === undefined) throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
    }
    await wait(pause, init.signal ?? undefined);
  }
}

export async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await send(path, {
    method,
    signal,
    // followed, a redirect to another site's login page fails as an unexplained network error
    redirect: "manual",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (fromAuthProxy(res)) {
    signedOut = true;
    listeners.forEach((fn) => fn());
    throw new SignedOutError();
  }
  const text = await res.text();
  let json: unknown;
  try {
    json = text ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  if (!res.ok) {
    const body = json as ({ error?: string } & ApiErrorDetail) | undefined;
    const message = body?.error ?? (res.status === 401 ? "Unauthorized" : `${res.status} ${res.statusText}`);
    throw new ApiError(res.status, message, { code: body?.code, retryable: body?.retryable, fields: body?.fields });
  }
  return json as T;
}
