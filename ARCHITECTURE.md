# ANOMALY architecture

## Shape

ANOMALY is a static single-page React application built by Vite. The same codebase adapts to a one-handed phone layout and a wider desktop intelligence desk.

```text
React routes and components
        │
        ├── pure calculations and transparent scoring
        ├── local research-link / queue service
        ├── photo resize service
        └── backup / restore / CSV service
                         │
                 Dexie data layer
                         │
             IndexedDB records + blobs

Vite PWA plugin → generated Workbox service worker → offline application shell
ZXing bundle → device camera or barcode photo → local barcode decoding
```

## Routes

The four primary destinations are deliberately fixed:

- `/` — Hunt session control and today’s signals
- `/scanner` — barcode/product/observation capture
- `/finds` — research and outcome pipeline
- `/intelligence` — guarded descriptive statistics
- `/research/new` — full/quick manual research workbench (prominent secondary workflow)

Settings & Data is a drawer rather than a fifth primary destination.

## Folder responsibilities

- `src/pages/` — route-level product surfaces
- `src/components/` — reusable cards, drawers, navigation and local photo rendering
- `src/logic/` — pure math, scoring and statistics; no UI or database writes
- `src/services/` — photo processing, research links, queueing and portable exports
- `src/hooks/` — online state and reactive Dexie queries
- `src/data/` — fixed retailer definitions
- `src/db.ts` — database declaration, schema versions and defaults
- `src/types.ts` — entity contracts and explicit unknown-capable optional fields
- `tests/` — unit and portable-backup tests

## Offline lifecycle

1. The first online visit downloads the static build.
2. Workbox precaches HTML, CSS, JavaScript, the local barcode library and icon assets.
3. Dexie creates the versioned local database.
4. Every saved record and compressed photo is written directly to IndexedDB.
5. The scanner draft is debounced into IndexedDB so a refresh or connection loss does not erase typed work.
6. The manual workbench draft is also debounced into IndexedDB; products, discovery evidence and photos are committed locally.
7. Offline research actions become queue records.
8. When a new service worker is ready, the owner chooses when to activate it.

## Data safety boundaries

- No automatic restore, reset or photo delete.
- Restore and reset require explicit confirmation; reset requires two confirmations.
- Restore is one Dexie transaction across all tables.
- ZIP metadata includes a format marker and version.
- Unknown inputs stay `undefined`; display helpers render `UNKNOWN`.
- Demo data is opt-in and every seeded label/note says `DEMO`.

## Static-host requirements

The `dist/` folder is self-contained. GitHub Pages provides HTTPS. Vite receives the repository subpath at build time, and hash routing avoids any server rewrite requirement. No server functions, secrets, paid services, runtime database or build-time product-data request is required.
