import type { Book, WholeLibrary } from "./api/types";

export interface LibraryState {
  library: WholeLibrary | null;
  /** Why the last read failed; the library from before it, if any, stays. */
  error: string | null;
}

/** One copy of the library (or the trash) for the whole app, so filtering, sorting and paging need no requests. */
export class LibraryStore {
  private state: LibraryState = { library: null, error: null };
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private again = false;
  private at = -Infinity;
  /** Books changed while a read was on its way, which may not have seen the change. */
  private changed = new Map<string, Book>();

  constructor(
    private readonly read: () => Promise<WholeLibrary>,
    private readonly inTrash: boolean,
    private readonly now: () => number = Date.now,
  ) {}

  readonly get = (): LibraryState => this.state;
  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  };

  /** Reads the library again. A read already on its way may predate the reason for this one, so it is followed by another. */
  refresh(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = this.run().finally(() => (this.running = null));
    return this.running;
  }

  refreshIfOlderThan(ms: number): void {
    if (!this.running && this.now() - this.at >= ms) void this.refresh();
  }

  /** Makes the next look at this library read it again. */
  expire(): void {
    this.at = -Infinity;
    if (this.running) this.again = true;
  }

  put(book: Book): void {
    if (this.running) this.changed.set(book.asin, book);
    if (this.state.library) this.set({ ...this.state, library: this.withBook(this.state.library, book) });
  }

  private async run(): Promise<void> {
    do {
      this.again = false;
      this.changed.clear();
      try {
        let library = await this.read();
        for (const b of this.changed.values()) library = this.withBook(library, b);
        this.at = this.again ? -Infinity : this.now();
        this.set({ library, error: null });
      } catch (e) {
        this.again = false;
        this.at = -Infinity;
        this.set({ ...this.state, error: (e as Error).message });
      }
    } while (this.again);
  }

  private withBook(library: WholeLibrary, book: Book): WholeLibrary {
    const at = library.books.findIndex((b) => b.asin === book.asin);
    if (book.inTrash !== this.inTrash) return at < 0 ? library : { ...library, books: library.books.filter((b) => b.asin !== book.asin) };
    return { ...library, books: at < 0 ? [...library.books, book] : library.books.with(at, book) };
  }

  private set(state: LibraryState): void {
    this.state = state;
    this.listeners.forEach((fn) => fn());
  }
}
