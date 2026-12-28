# Libation web UI

Browser UI for the libationd daemon (`LibationCli serve --api`): library search, a per-row actions menu (the "⋯" button or a right-click) with the desktop grid's context-menu commands (download, re-download, download split by chapters, mark downloaded or pending, PDF status, locate file, convert, push progress, upload, tags, naming templates previewed with that book, bookmarks, series, copy, remove from library and from Audible), the desktop menu bar's library-wide commands (liberate the books shown, PDF-only backups, convert everything to MP3, set download status from files, replace tags), book details drawer, counts bar, quick filters (kept in localStorage), bulk actions on a selection (liberate, status, PDF status, tags, trash, restore, permanent delete), covers, sortable and configurable columns, locate file and locate audiobooks (server paths), queue with pause, reorder, remove/cancel, per-job logs and history, accounts (rename, scan on/off, remove, scan one or several, browser sign-in, needs-login warning; sign-in needs the daemon's `--api-token-file`), a Status page (daemon state and uptime, each account's latest scan, what is downloading, an activity feed of starts, scans, liberate runs, finished books and sign-in problems that survives restarts, and a live, filterable view of the daemon's log with copy and download), and editable settings (naming templates with one live example path showing which template produces each part, a list of the template tags, Audiobookshelf connection test, pickers and upload), and a persistent audio player for liberated books (chapters, skip, speed, resume position), convert to MP3 (one book or a selection, through the queue), series browsing in book order, editable star ratings pushed to Audible, a Find better quality scan with apply and download, clips and bookmarks export, and Audible listening progress with push to Audiobookshelf (one book with overwrite, or queued for a selection), Remove from Audible for Audible Plus books behind a typed confirmation, and a scan for books that have left the Audible account with trash. React, Vite and TypeScript; talks to `/api` only.

## Develop

```sh
cd web
npm ci
LIBATION_API_URL=http://localhost:8080 npm run dev   # proxies /api, SSE included
npm run build                                        # tsc --noEmit, then vite build
npm test
npm run gen:api                                      # types from openapi.json
```

`LIBATION_API_TOKEN` is added to proxied requests in dev when set. Refresh `openapi.json` from `GET /api/openapi.json` when the API changes, then `npm run gen:api`.

## Behaviour worth knowing

- The address holds the scope, search, sort and page, so Back, reload and bookmarks return to the same list.
- In the library, `/` focuses the search, the up and down arrows move between books, Enter opens one and Space selects it.
- The whole library is loaded once and kept in memory (`libraryStore.ts`); scopes, sorting, searching and paging need no request (`localFilter.ts`). Events from the daemon update single books or read it again, which costs little when nothing changed (`ETag`).
- There is one search and it runs in the browser (`query.ts`, keywords in `searchFields.ts`). It reads the desktop app's filter syntax, with two differences: words match the start of a word unless quoted, and conditions side by side must all hold. Quick filters, which the desktop app shares, are saved with the ANDs written out so they mean the same there. The API's own `q` is the desktop app's search, unchanged.
- Conditions such as `author:"Jane Austen"` show as chips. With OR, NOT or brackets the search stays text, as the order matters.
- Select all, export, liberate shown and set status from files act on exactly the listed books.
- When an auth proxy's sign-in runs out, `/api` answers with a redirect or a login page instead of JSON (`api/http.ts`). The UI then reloads, which signs in again and returns to the same list. It asks first when the player is open, on Settings or Accounts, while something is being typed, or if it reloaded within the last five minutes.

## Image

`ghcr.io/clayreimann/libation-web` serves the UI and proxies `/api/` to the daemon on port 8080 (non-root).

| Variable | Default | |
| --- | --- | --- |
| `LIBATION_API_URL` | `http://libation:8080` | Daemon base URL, no path. |
| `LIBATION_API_TOKEN` | | Sent as `Authorization: Bearer ...` when set. |
| `LIBATION_API_TOKEN_FILE` | | File holding the token, used if the variable is empty. |

`/healthz` returns 200.

```yaml
services:
  libation:
    image: ghcr.io/clayreimann/libation:libationd
    command: ["serve", "--api", "--listen", "http://0.0.0.0:8080"]
    environment:
      LIBATION_API_TOKEN_FILE: /run/secrets/libation_api_token
    secrets: [libation_api_token]
    # no ports: only the UI container reaches it

  web:
    image: ghcr.io/clayreimann/libation-web:latest
    ports: ["8080:8080"]
    environment:
      LIBATION_API_URL: http://libation:8080
      LIBATION_API_TOKEN_FILE: /run/secrets/libation_api_token
    secrets: [libation_api_token]
    depends_on: [libation]

secrets:
  libation_api_token:
    file: ./api-token
```

Daemon volumes and options are in `docs/installation/docker.md`; it must listen on a non-loopback address for the UI container to reach it.

The UI has no authentication of its own, and the proxy adds the API token for every visitor. Put it behind your reverse proxy's auth.
