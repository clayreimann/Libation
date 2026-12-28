interface Entry<T> {
  value: T;
  at: number;
}
interface Pending<T> {
  promise: Promise<T>;
  ctl: AbortController;
}

/** Results by key. Requests for a key already on its way share it, so a click can pick up a preload. */
export class QueryCache<T> {
  private readonly done = new Map<string, Entry<T>>();
  private readonly pending = new Map<string, Pending<T>>();

  constructor(
    private readonly max = 40,
    private readonly now: () => number = Date.now,
  ) {}

  peek(key: string): T | undefined {
    return this.done.get(key)?.value;
  }

  isFresh(key: string, maxAgeMs: number): boolean {
    const e = this.done.get(key);
    return !!e && this.now() - e.at < maxAgeMs;
  }

  load(key: string, fetcher: (signal: AbortSignal) => Promise<T>): Promise<T> {
    const running = this.pending.get(key);
    if (running) return running.promise;
    const ctl = new AbortController();
    const mine: Pending<T> = { ctl, promise: undefined as unknown as Promise<T> };
    const current = () => this.pending.get(key) === mine;
    mine.promise = fetcher(ctl.signal).then(
      (value) => {
        if (current()) {
          this.pending.delete(key);
          this.store(key, value);
        }
        return value;
      },
      (e: unknown) => {
        if (current()) this.pending.delete(key);
        throw e;
      },
    );
    this.pending.set(key, mine);
    return mine.promise;
  }

  /** Cancels requests the user has moved on from. */
  abortExcept(keep: (key: string) => boolean): void {
    for (const [key, p] of this.pending) {
      if (keep(key)) continue;
      this.pending.delete(key);
      p.ctl.abort();
    }
  }

  update(fn: (value: T) => T): void {
    for (const e of this.done.values()) e.value = fn(e.value);
    // what is on its way may predate the change: whoever waits still gets it, but it is not kept
    this.pending.clear();
  }

  /** Keeps every value to show at once, but none counts as fresh. */
  expire(): void {
    for (const e of this.done.values()) e.at = -Infinity;
  }

  clear(): void {
    this.done.clear();
    this.pending.clear();
  }

  private store(key: string, value: T): void {
    this.done.delete(key);
    this.done.set(key, { value, at: this.now() });
    if (this.done.size > this.max) this.done.delete(this.done.keys().next().value!);
  }
}
