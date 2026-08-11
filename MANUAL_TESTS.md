# ANOMALY manual test checklist

Use an empty production database first. Load Demo Data only in a separate exploratory pass.

## iPhone install and offline launch

- [ ] Deploy the `dist/` folder to an HTTPS static host.
- [ ] Open it in iPhone Safari and confirm the black theme and app icon.
- [ ] Share → Add to Home Screen; launch in standalone mode.
- [ ] Visit each of the four primary destinations while online.
- [ ] Enable Airplane Mode, close ANOMALY, reopen from the Home Screen.
- [ ] Confirm Hunt, Scanner, Finds, Intelligence and Settings open without network.
- [ ] Confirm an update banner appears only when a new service worker is waiting.

## Barcode scanning

- [ ] Test once in ordinary iPhone Safari on the deployed HTTPS URL and once from the installed Home Screen PWA; desktop localhost is not evidence of iPhone camera compatibility.
- [ ] In iPhone Settings → Apps → Safari → Camera, leave permission at Ask/Allow; confirm ANOMALY prompts on first use.
- [ ] Grant camera permission and scan UPC-A.
- [ ] Test UPC-E when a sample is available.
- [ ] Test EAN-13 and EAN-8.
- [ ] Test a Code 128 label.
- [ ] Deny camera permission; confirm photo and manual/paste fallbacks remain visible.
- [ ] After denying permission, re-enable it in iPhone site settings and confirm scanning recovers without clearing IndexedDB.
- [ ] Photograph a barcode and decode it locally.
- [ ] Switch Safari away and back, lock/unlock the phone, and reopen the Home Screen PWA; confirm the camera can be started again and no frozen stream remains.
- [ ] Rotate portrait/landscape and confirm video remains cropped correctly without sideways overflow.
- [ ] Confirm the live-camera indicator stops after leaving Scanner or closing the PWA.
- [ ] Enter an invalid/non-numeric value; confirm a useful message appears.

## Manual research, linking and watchlist

- [ ] Create a full product with no UPC using title/model/SKU/source URL/photo identity; reload and confirm all entered source and resale fields remain.
- [ ] Create Quick Product using title or model, retailer and a zero/nonzero reference price; all omitted fields must show UNKNOWN.
- [ ] While offline, press all research actions and confirm they queue using UPC → exact model → brand + model → exact title priority without inventing a query.
- [ ] Add a Hunt Target and filter it by retailer, saved location, category, priority and target acquisition price.
- [ ] Scan a UPC, enter an exact saved model/SKU and confirm likely manual records appear without automatic selection or merge.
- [ ] Explicitly link the barcode, reload, and confirm the original product history remains.
- [ ] Merge two test products manually and confirm observations, research, photos, sales and combined watch data remain on the chosen record.

## Unknown and known products

- [ ] Scan an unknown UPC; confirm no identity, lifecycle or value is invented.
- [ ] Save a lightweight shell with every optional identity field blank.
- [ ] Scan the same UPC again; confirm the product and prior observation history load.
- [ ] Confirm exact zero remains a known input while empty fields display UNKNOWN.

## Photos

- [ ] Capture a large item photo on iPhone.
- [ ] Save; confirm it appears in Finds without network.
- [ ] Check Settings → Database Health for photo count and storage estimate.
- [ ] Replace the photo and confirm the old one no longer appears.
- [ ] Delete the photo; confirm the destructive warning appears.

## Offline observation and draft safety

- [ ] In Airplane Mode, enter UPC, retailer, prices, signals and notes.
- [ ] Refresh before saving; confirm the scanner draft returns.
- [ ] Save the observation offline.
- [ ] Confirm anomaly percentage and score WHY components match the inputs.
- [ ] Enter a zero shelf/reference price; confirm anomaly is UNKNOWN, not infinity.
- [ ] Mark app/system price without POS; confirm it is not labeled POS-confirmed.
- [ ] Enter POS-confirmed price and confirm the anomaly recalculates from it.

## Reconnect and research queue

- [ ] While offline, press each internet research action.
- [ ] Confirm the action is queued instead of opening a broken page.
- [ ] Reconnect and open queue tasks one at a time.
- [ ] Confirm eBay search requests Sold and Completed filters.
- [ ] Confirm retailer lookup has a robust Google `site:` search fallback.
- [ ] Complete one task and confirm the remaining task count is correct.

## Research, demand and outcomes

- [ ] Record conservative/aggressive local values, liquidity and confidence.
- [ ] Confirm Fresh through day 7, Aging days 8–21, Stale after day 21.
- [ ] Confirm eBay costs change net profit separately from gross spread.
- [ ] Record a 48–72 hour legitimate Demand Test with partial optional fields.
- [ ] Confirm the safety copy does not encourage false inventory claims.
- [ ] Record a bought, listed and sold outcome; verify net profit and days to sale.
- [ ] Record a pass reason and confirm it remains visible.
- [ ] Record Personal Deal usefulness and savings without resale requirements.

## Intelligence

- [ ] With 1–4 samples, confirm rankings say insufficient data.
- [ ] At 5 samples, confirm low-confidence labeling.
- [ ] Confirm retailer, store and category rankings show sample counts.
- [ ] Confirm realized profit uses completed sales only.
- [ ] Confirm capital tied up uses unsold acquisitions.
- [ ] Confirm no chart language presents correlation as certainty.

## Backup, restore and reset

- [ ] Export a ZIP and inspect that it contains `anomaly.json` plus photos.
- [ ] Export CSV and open it in a spreadsheet.
- [ ] Add a temporary record, then restore the ZIP.
- [ ] Confirm restore warning appears and restored photos display offline.
- [ ] Try a random ZIP; confirm restore rejects it.
- [ ] Confirm database reset requires two warnings.

## Responsive layouts

- [ ] Around 390px: exactly four bottom destinations, 44px+ touch targets, no sideways page overflow, readable small text, safe-area padding.
- [ ] Around 390px: the Add/Research action is visible without opening Settings; Full Research stacks cleanly and its footer does not hide inputs.
- [ ] Around 1440px: fixed side rail, wider intelligence desk, readable rankings and compact cards.
- [ ] Around 1440px: manual research uses a balanced identity/source and resale/economics split rather than one stretched form.
- [ ] Keyboard through every link/button/form on desktop; confirm visible focus.
- [ ] Enable Reduce Motion; confirm scanner pulse and transitions no longer animate meaningfully.

## Final release checks

- [ ] `npm test` passes.
- [ ] `npm run build` passes and creates `dist/sw.js` plus `dist/manifest.webmanifest`.
- [ ] Build once with `VITE_BASE_PATH=/ANOMALY/`; inspect generated HTML, manifest and service worker for `/ANOMALY/` asset/scope paths.
- [ ] Browser console has no uncaught runtime error through the main workflows.
- [ ] No API keys, paid services, external database, automatic scraping or network-fetched product data exists.
