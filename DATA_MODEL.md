# ANOMALY data model

The IndexedDB database is named `anomaly-local-v1`. The current Dexie schema version is 3 and lives in `src/db.ts`.

## Core separation

A **Product** represents identity: optional UPC, manufacturer, model, retailer SKU, title, category, shipping/size information, references and notes. A product may begin with any one credible identity field or a local photo.

An **Observation** represents one item seen at one retailer/location/time: prices, condition, flags, photos, scores, decision and notes.

This prevents a shelf price or condition seen today from overwriting the product’s identity or another store’s history.

## Tables

| Table | Purpose | Important indexes |
|---|---|---|
| `products` | Product identity and default photo | optional unique UPC, retailer SKU, title, category, updated date |
| `productDiscoveries` | Manual source, retailer/location, URL, date and reference/sale-price evidence | product, retailer, location, discovery date |
| `watchTargets` | Owner-defined Hunt Target prices, preferred places, priority and notes | unique product, priority, updated date |
| `manualDrafts` | Autosaved in-progress manual research workbench | fixed research key, product, updated date |
| `observations` | Store/time evidence and decisions | product, retailer, location, timestamp, decision |
| `storeLocations` | Up to 3 owner-saved locations per retailer | retailer, active state |
| `resaleResearch` | Manually observed eBay/Facebook/local market evidence | product, research date |
| `researchQueue` | Outstanding outside-internet actions | product, task, completion date |
| `demandTests` | Legitimate recorded pre-capital demand activity | product, test date |
| `purchases` | Acquisition, listing, sale and net outcome | product, store, acquisition/sale dates |
| `huntSessions` | Store visit start/end context | retailer, location, start/end |
| `photos` | Compressed local Blob plus dimensions | product, observation, created date |
| `settings` | Editable thresholds and defaults | fixed `main` key |
| `drafts` | Autosaved in-progress scanner state | fixed scanner key, updated date |

## Unknown values

Fields that may not be known are optional. Product shipping and size attributes are optional until the owner explicitly records them, and observation condition can remain `unknown`. Zero is a valid known price and is never used as a synonym for unknown. Math functions return `undefined` when required inputs are missing, invalid, negative, or would cause division by zero; realized profit and ROI may legitimately be negative.

## Retailers

The fixed retailer catalog defines a stable ID, display name, mode and a domain used only to build generic web site-search links. User locations are separate records.

- Anomaly Hunt: Lowe’s, Sam’s Club, Walmart, Home Depot, Target, Harbor Freight
- Off-Price Flip: Ross, Marshalls, TJ Maxx
- Hybrid / Decor: Hobby Lobby

The three-location limit is enforced when a new location is saved. Locations can be inactive without deleting history.

## Photos

Photos are resized before saving, normally to a maximum 1400-pixel edge, and encoded as JPEG or WebP at practical quality. Observation records reference photo IDs. Blob data is included as files in ZIP backup and reconstructed during restore.

## Migration rule

Version 2 removes the old scanner’s fabricated `shippable: true` and `sizeClass: small` defaults from non-demo V1 products; the original interface had no way for an owner to enter those values. Version 3 makes UPC optional and adds source/discovery, watch-target and manual-draft tables. Future schema changes must add a new, higher `this.version(...).stores(...).upgrade(...)` block. A released schema version must never be silently changed in place.
