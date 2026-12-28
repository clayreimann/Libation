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

async function answer(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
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
  if (res.ok) return res;
  const problem = parse(await res.text()) as ({ error?: string } & ApiErrorDetail) | undefined;
  const message = problem?.error ?? (res.status === 401 ? "Unauthorized" : `${res.status} ${res.statusText}`);
  throw new ApiError(res.status, message, { code: problem?.code, retryable: problem?.retryable, fields: problem?.fields });
}

function parse(text: string): unknown {
  try {
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

export async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  return parse(await (await answer(method, path, body, signal)).text()) as T;
}

/** Posts, and hands the file that comes back to the browser to save under the name the daemon gave it. */
export async function download(path: string, body: unknown): Promise<void> {
  const res = await answer("POST", path, body);
  const name = /filename="?([^";]+)"?/i.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "download";
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  // Safari reads it after the click returns
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
