import { parseRoute, routeHref, type Route, type Scope } from "./route";
import { parseSort, type SortState } from "./sort";

export const PAGE_SIZE = 50;

/** What is on screen. The library keeps its scope, search and page while another page is open. */
export interface View extends Route {
  /** The search box as typed; `q` follows once typing pauses. */
  input: string;
  q: string;
  sort: SortState | null;
  offset: number;
  /** Whether getting here is a step the Back button should undo. */
  step: boolean;
}

export type ViewAction =
  | { kind: "type"; text: string }
  | { kind: "typed" }
  | { kind: "search"; q: string; scope?: Scope; sort?: SortState; step?: boolean }
  | { kind: "sort"; sort: SortState }
  | { kind: "offset"; offset: number; step?: boolean }
  /** `known` is true for an address this app wrote (Back, Forward, a reload), false for a link to a page or scope. */
  | { kind: "url"; hash: string; known: boolean };

function parseParams(hash: string): { q: string; sort: SortState | null; offset: number } | null {
  const at = hash.indexOf("?");
  if (at < 0) return null;
  const p = new URLSearchParams(hash.slice(at + 1));
  const [key, dir] = (p.get("sort") ?? "").split(".");
  const page = Number(p.get("page"));
  return { q: p.get("q") ?? "", sort: parseSort({ key, dir }), offset: Number.isInteger(page) && page > 1 ? (page - 1) * PAGE_SIZE : 0 };
}

export function initialView(hash: string, sort: SortState | null): View {
  return reduceView({ page: "library", scope: "all", input: "", q: "", sort, offset: 0, step: false }, { kind: "url", hash, known: true });
}

export function viewHref(v: View): string {
  const base = routeHref(v);
  if (v.page !== "library") return base;
  const p = new URLSearchParams();
  if (v.q.trim()) p.set("q", v.q.trim());
  if (v.sort && v.scope !== "series") p.set("sort", `${v.sort.key}.${v.sort.dir}`);
  if (v.offset > 0) p.set("page", String(Math.floor(v.offset / PAGE_SIZE) + 1));
  return p.size ? `${base}?${p}` : base;
}

export function reduceView(v: View, a: ViewAction): View {
  switch (a.kind) {
    case "type":
      return { ...v, input: a.text };
    case "typed":
      return v.input === v.q ? v : { ...v, q: v.input, offset: 0, step: false };
    case "search":
      return { ...v, page: "library", scope: a.scope ?? v.scope, input: a.q, q: a.q, sort: a.sort ?? v.sort, offset: 0, step: a.step ?? true };
    case "sort":
      return { ...v, sort: a.sort, offset: 0, step: false };
    case "offset":
      return a.offset === v.offset ? v : { ...v, offset: Math.max(0, a.offset), step: a.step ?? true };
    case "url": {
      const { page, scope } = parseRoute(a.hash);
      if (page !== "library") return { ...v, page, step: false };
      const params = parseParams(a.hash);
      if (params || a.known) {
        const q = params?.q ?? "";
        return { ...v, page, scope, input: q, q, sort: params?.sort ?? v.sort, offset: params?.offset ?? 0, step: false };
      }
      // a plain link keeps the search, and coming back to the same list keeps its page too
      const offset = v.page !== "library" && v.scope === scope ? v.offset : 0;
      return { ...v, page, scope, offset, step: false };
    }
  }
}
