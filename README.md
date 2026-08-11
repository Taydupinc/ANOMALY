# ANOMALY

ANOMALY is a private, offline-first retail-arbitrage and local-resale intelligence Progressive Web App. It helps one owner scan merchandise, record evidence, compare shelf/system/POS prices, research resale markets manually, track outcomes, and learn from a local dataset without pretending unknown information is known.

The production database starts empty. Demo records appear only if you deliberately press **Load Demo Data** in Settings & Data.

## Quick start

You need [Node.js](https://nodejs.org/) version 20 or newer.

1. Open PowerShell or Terminal in this project folder.
2. Install the free, open-source packages:

   ```powershell
   npm install
   ```

3. Start ANOMALY:

   ```powershell
   npm run dev
   ```

4. Open the **Local** address shown in the terminal. It is normally `http://localhost:5173/`. If that port is busy, Vite prints the next available port.

Stop the app with `Ctrl+C` in the terminal.

## Production build and preview

Create the static production site:

```powershell
npm run build
```

The deployable files are written to `dist/`. Preview that exact build with:

```powershell
npm run preview
```

Open the Local address it prints, normally `http://localhost:4173/`.

Run the calculation, score and backup tests with:

```powershell
npm test
```

## Open it on an iPhone during development

1. Connect the computer and iPhone to the same Wi-Fi.
2. Run `npm run dev`.
3. Find the **Network** address printed by Vite, such as `http://192.168.1.50:5173/`.
4. Enter that complete address in Safari on the iPhone.

Important camera tradeoff: iPhone Safari permits live camera access only in a secure context (HTTPS). The same-Wi-Fi HTTP address is useful for checking layout and data forms, but camera scanning may be blocked. Manual/paste entry remains available. A free HTTPS deployment is the easiest full phone test.

## Free GitHub Pages deployment

ANOMALY includes `.github/workflows/deploy-pages.yml`. It builds and tests the app on GitHub, then publishes the static `dist/` folder with free HTTPS hosting. It uses no backend, database service, account system, API key, or paid service. The deployment automatically sets Vite, manifest, icon and service-worker paths for a repository subpath such as `https://YOUR-NAME.github.io/ANOMALY/`. Hash-based routes (`#/scanner`, for example) avoid GitHub Pages refresh errors.

Beginner setup:

1. Create an empty **public** GitHub repository so Pages remains free and the deployed app has no sign-in gate. Do not add a README when GitHub asks; this folder already has one.
2. Before the first commit, open GitHub **Settings → Emails**, enable **Keep my email addresses private**, and copy your GitHub no-reply address. Configure only this repository with the public identity you want shown in commit history:

   ```powershell
   git config --local user.name "YOUR PUBLIC DISPLAY NAME"
   git config --local user.email "YOUR_GITHUB_NOREPLY_ADDRESS"
   ```

3. In this project folder, run the commands GitHub shows under **push an existing repository from the command line**. Commit and push the project to the `main` branch.
4. On the repository page, open **Settings → Pages**.
5. Under **Build and deployment → Source**, choose **GitHub Actions**.
6. Open the repository’s **Actions** tab. Select **Deploy ANOMALY to GitHub Pages** and wait for the green check. A push to `main` normally starts it automatically; **Run workflow** can start it manually.
7. Open the deployment URL shown by the workflow. A normal project repository is served at `https://YOUR-NAME.github.io/REPOSITORY-NAME/`.

Verify HTTPS by confirming the address starts with `https://` and Safari shows no connection warning. In browser developer tools, Application/Storage should show the manifest, an active service worker, and IndexedDB database `anomaly-local-v1` after the first load.

Future changes redeploy automatically: edit the code, run `npm test` and `npm run build`, commit, then push to `main`. The workflow tests before publishing; a failed test/build leaves the prior deployment intact. GitHub Pages creates a distinct IndexedDB origin from localhost, so use ZIP export/restore to move existing local data deliberately.

To simulate the Pages subpath locally before pushing:

```powershell
$env:VITE_BASE_PATH='/ANOMALY/'
npm run build
Remove-Item Env:VITE_BASE_PATH
```

### Other static hosts

Cloudflare Pages is an alternative free option because it serves HTTPS automatically, which the camera and service worker need.

- Connect this folder’s Git repository to Cloudflare Pages.
- Framework preset: **Vite**
- Build command: `npm run build`
- Output directory: `dist`
- No environment variables or API keys are required.

Netlify also works. The included GitHub workflow configures Vite’s repository subpath automatically.

## Add to Home Screen on iPhone

1. Open the HTTPS-deployed app in Safari.
2. Let the main screen finish loading once.
3. Tap Safari’s **Share** button.
4. Choose **Add to Home Screen**.
5. Confirm **ANOMALY** and tap **Add**.
6. Open it from the new Home Screen icon once while online, then test Airplane Mode.

Safari does not support a reliable programmatic iOS install prompt, so the app uses Apple’s supported Share → Add to Home Screen flow.

## Offline behavior

After one successful online load, the service worker caches the application shell, barcode decoder and static assets. Offline you can:

- reopen the main interface;
- scan barcodes with the on-device decoder when camera permission is available;
- type or paste UPCs;
- search saved products;
- create observations and calculate anomalies/profit/ROI;
- view locally stored photos;
- keep editing the autosaved scanner draft.

Internet-only research buttons say **INTERNET**. When offline they create a Research Queue task instead of opening a broken page. The browser can evict site data under extreme storage pressure, so export backups regularly.

## Manual research and watchlist workflow

Use the prominent **ADD / RESEARCH PRODUCT** action on desktop or mobile. UPC is optional. Full Research records identity, source evidence, photos, market observations, conservative/expected/aggressive resale values and a Hunt Target. **Quick Product** needs only a title or model number, retailer and reference price. In Hunt, filter saved targets by retailer, location, category, priority and acquisition price.

If a later barcode scan matches an exact model number or retailer SKU, ANOMALY shows likely unlinked products and waits for you to choose **LINK SCANNED UPC TO EXISTING PRODUCT**. It never fuzzy-merges records automatically. Use **Duplicate Management** in Product Intelligence to merge accidental duplicates while preserving related records.

## Backup, restore and CSV

Open **Settings & Data** from the menu icon.

- **Export Backup (.ZIP)** contains versioned JSON plus local photo files.
- **Restore Backup** validates the format, warns you, then replaces the current local database.
- **Export Observations (.CSV)** creates a spreadsheet-ready flat export.

Create a backup before changing devices, clearing Safari website data, resetting the database or making a major app update. Keep backup files somewhere outside the browser, such as Files, an external drive, or your normal private backup location.

## Where data and photos live

All records and compressed photo blobs are stored in the browser’s IndexedDB database named `anomaly-local-v1` on that device and in that browser profile. Nothing is uploaded by ANOMALY. Photos are resized to about a 1400-pixel longest edge and compressed before storage.

Local-only means:

- the phone and laptop do not sync automatically;
- clearing site data deletes the working database;
- private/incognito browsing is unsuitable;
- the browser or operating system may reclaim storage;
- a deployment URL change creates a different browser storage origin and therefore a different database.

Use ZIP backup/restore to move data deliberately between devices.

## Public repository privacy

The repository contains application source, documentation, automated tests, the dependency lockfile, the GitHub Pages workflow, and four reviewed ANOMALY icon images. It does not contain the browser’s IndexedDB contents, backups, exports, captured product photos, research records, account credentials, or API keys. Those records remain in the browser unless the owner deliberately exports them.

The project `.gitignore` blocks environment files, credentials, logs, local databases, browser profiles, backups, exports, spreadsheets, screenshots, and images other than the four required app icons. Before every public push, inspect `git status` and never force-add an ignored data file.

External research buttons are explicit navigations. When the owner presses one while online, the selected product identifier becomes part of a search URL sent to that third-party site. Offline actions remain in the local Research Queue. ANOMALY performs no automatic product lookup, analytics upload, telemetry, or background data synchronization.

## Updating later

1. Export a backup.
2. Pull or copy in the newer source files.
3. Run `npm install` so package versions match `package-lock.json`.
4. Run `npm test` and `npm run build`.
5. Deploy the new `dist/` output.
6. Open ANOMALY online. When the app reports **Update ready**, choose **Update**.

IndexedDB schema changes belong in a new Dexie `version(...)` migration in `src/db.ts`. Never reuse an old version number for a changed schema.

## Browser compatibility choices

- **Dexie/IndexedDB** is used instead of browser localStorage because it handles structured records and photo blobs offline on iOS.
- **ZXing** runs barcode decoding locally in JavaScript and supports UPC-A, UPC-E, EAN-13, EAN-8 and Code 128 without a network. Native `BarcodeDetector` is not the only path because Safari support has historically varied.
- **Generated service worker via Workbox** precaches the complete static shell and scanner bundle. The first load still needs internet.
- **Photo capture uses a file input with `capture="environment"`**, the most compatible iPhone web flow. Live video scanning is also available; manual and barcode-photo fallbacks prevent a dead end.
- **No background sync dependency** is required. iOS may suspend PWAs aggressively, so scanner drafts are written straight to IndexedDB while the user types.
- **Hash-based client routing** is used because GitHub Pages cannot rewrite arbitrary repository-subpath routes. The visible `#/finds` fragment is the compatibility tradeoff; it prevents refresh/deep-link 404s without a server.

## Project guides

- [ARCHITECTURE.md](./ARCHITECTURE.md)
- [DATA_MODEL.md](./DATA_MODEL.md)
- [SCORING.md](./SCORING.md)
- [MANUAL_TESTS.md](./MANUAL_TESTS.md)

No paid APIs, backend, cloud photo store, scraper, credentials or API keys are used.
