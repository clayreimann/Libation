/** Sidebar scopes, the web counterpart of the desktop app's LibraryScope. */
export const scopes = [
  { id: "all", label: "All books", group: "library" },
  { id: "not-downloaded", label: "Not downloaded", group: "library" },
  { id: "downloaded", label: "Downloaded", group: "library" },
  { id: "needs-attention", label: "Needs attention", group: "library" },
  { id: "unavailable", label: "Unavailable", group: "library" },
  { id: "series", label: "Series", group: "browse" },
  { id: "podcasts", label: "Podcasts", group: "browse" },
  { id: "plus", label: "Audible Plus", group: "browse" },
  { id: "trash", label: "Trash", group: "other" },
] as const;

export type Scope = (typeof scopes)[number]["id"];
export type Page = "library" | "queue" | "status" | "accounts" | "settings";
export interface Route {
  page: Page;
  scope: Scope;
}

const pages: readonly Page[] = ["library", "queue", "status", "accounts", "settings"];

export function parseRoute(hash: string): Route {
  const [first, second] = hash.replace(/^#\/?/, "").replace(/\?.*$/, "").split("/");
  const page = pages.find((p) => p === first) ?? "library";
  const scope = scopes.find((s) => s.id === second)?.id ?? "all";
  return { page, scope: page === "library" ? scope : "all" };
}

export function routeHref(r: Partial<Route>): string {
  const page = r.page ?? "library";
  if (page !== "library") return `#/${page}`;
  return !r.scope || r.scope === "all" ? "#/library" : `#/library/${r.scope}`;
}

export const scopeLabel = (s: Scope): string => scopes.find((x) => x.id === s)!.label;
