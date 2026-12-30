# CLAUDE.md: Corner House Model (repo Accomodation-Model)

Read this before changing anything. Keep it up to date when files or rules change.

## What it is

A Progressive Web App that models a three-storey corner tube house in 3D, with
furniture, an electric system (sockets, lights, circuits, breakers) and a water
system (tank, pump, pipes, taps), plus a sun and heat view. It is for the owner
and friends to check ideas about why the house heats up. Main devices: iPhone
(Safari, added to the Home Screen) and a Windows PC (Chrome or Edge).

Hosted on GitHub Pages at https://johnbui765.github.io/Accomodation-Model/
The repo name keeps the spelling **Accomodation-Model** (one "m"). Do not "fix" it:
the manifest id, the URL and the cache prefix all depend on it.

## File layout

    index.html            the shell only: page structure, no content data, no inline script
    manifest.json         install settings; "id" is exactly "/Accomodation-Model/"
    sw.js                 service worker: offline cache, "Update ready" flow
    .nojekyll             tells GitHub Pages to serve files as they are
    css/app.css           all styles: light and dark, safe areas, 44 px targets, reduced motion
    data/                 content as JSON, loaded on demand. Change content here, never in js/
      parts.json            building parts: names, materials, colours, heat absorption
      catalog.json          room uses, furniture sizes, electric and water item kinds, cable table
      default-layout.json   the first-guess house (format version "v")
      glossary.json         words with IPA and plain meanings
    js/                   ES modules, one job each
      main.js               app start: load data, storage, migrate, start the screens, then 3D
      config.js             VERSION, SCHEMA (layout format) and the app name prefix
      data.js               loads data/*.json and shares it (C, USES, FURN, ELEC, WATER, DEFAULT)
      state.js              the layout L, view state V, change listeners, undo and redo
      migrate.js            checks and upgrades any saved or imported layout to SCHEMA
      storage.js            the only module that touches IndexedDB
      backup.js             back up to a file, import, copy or paste text, reset
      messages.js           calm messages at the top (offline, missing file, storage blocked)
      update.js             registers sw.js and shows "Update ready"
      viewpanel.js          tabs ("routing"), View screen, orientation, sun chart, glossary
      editor.js             Edit plan screen: plan drawing, dragging, keyboard, forms
      panels.js             Electric, Water and Part info screens
      forms.js              builds the small property forms
      geometry.js           house sizes, walls, doors, where things sit
      systems.js            electric loads and voltage drop, water pressures and pump
      sun.js                sun position and strength (latitude 10.8° N)
      scene.js              the three.js 3D view (loaded after the first screen)
      shapes.js             how each piece of furniture is drawn
      names.js              readable names for walls and items
      util.js               small helpers
    vendor/               three.js r128 and two add-ons, with its MIT licence (no CDN, works offline)
    icons/                app icons, maskable icon, apple-touch-icon, iPhone splash screens
    tests/                server.mjs (local GitHub-Pages-like server), unit, file and browser tests
    package.json          test scripts; puppeteer is the only dependency, for tests only

## Rules

Architecture
- No build step. Plain HTML, CSS and ES modules that GitHub Pages serves as they are.
- Content never lives in code. New furniture sizes, materials, glossary words or
  the default house go in data/*.json. A new furniture kind also needs a drawing in js/shapes.js
  (without one it is drawn as a plain box).
- Small, readable modules with comments, because the owner is learning to code.

Offline and updates
- All apps of this owner share one origin (johnbui765.github.io). Cache names start with
  "accomodation-model-" (taken from the folder name), plus the version.
  sw.js opens, reads and deletes only caches with that prefix. Never call caches.keys()
  and delete without checking the prefix.
- The app shell is cached on install. data/ files and splash screens are cached on first use.
- No silent updates: no skipWaiting() on install. The page shows "Update ready" and the
  user presses "Reload now", which posts SKIP_WAITING.
- **Every release: bump VERSION in both sw.js and js/config.js (same value), and the version
  in package.json.** A new file that the app needs offline goes in SHELL_FILES in sw.js
  (tests/files.test.mjs checks this).

Manifest and install
- manifest.json "id" is exactly "/Accomodation-Model/" (never "./" or "/"). start_url and
  scope are "./". Keep the full icon set, the maskable icon, apple-touch-icon and the
  splash screens linked from index.html. Keep safe-area padding for the notch.

Data and storage
- Saved data goes only through js/storage.js, into IndexedDB "accomodation-model-db",
  store "kv", keys "layout" and "settings". navigator.storage.persist() is requested.
- If IndexedDB is blocked, the app keeps working in memory and says so.
- Backup files hold {app, appVersion, exportedAt, layout, settings}. Import accepts a backup
  or a bare layout and always runs migrate().
- When the layout format changes: raise SCHEMA in config.js, add a step to STEPS in
  migrate.js that upgrades the old shape, bump "v" in default-layout.json, and add a test.
  Never drop a user's rooms or items in a migration.

Privacy (the repo is public)
- No real addresses, street names, house numbers, map coordinates finer than the city,
  phone numbers, email addresses or people's names, in code, data, comments or commits.
  tests/files.test.mjs scans for email addresses and map coordinates, and for every word listed
  in tests/private-words.txt (one per line, capitals count). That file is in .gitignore, so the
  names in it never reach the repo; keep your own copy of it on your computer. Real measurements of a real house are typed
  in by the user and stay on their device; do not commit a filled-in layout.
- Commits use the GitHub noreply address, never a personal email.
- Private material is loaded only by local import and never put in the repo.

Quality
- The first screen must be usable in under 1 second on an iPhone XS: the panels draw from
  the layout before three.js loads; the 3D view starts afterwards.
- Buttons and boxes at least 44 px. Every input has a label. Works with the keyboard
  (tabs with arrow keys, plan item list, arrow keys move the selected item) and VoiceOver.
  Honour dark mode and reduced motion.
- No sound in this app. If sound is ever added, it may start only from a tap.
- Errors are calm and plain: offline, a missing file, blocked storage or a 3D failure
  shows a message, never a blank screen.

Tests
- `npm test` runs everything: tests/unit.test.mjs (calculations, migration), tests/files.test.mjs
  (service worker list, manifest, icons, privacy scan) and tests/browser.test.mjs (Puppeteer at
  iPhone size and desktop size: every screen, editing, drag, undo, save and reload, backup and
  import, missing file, blocked storage, dark mode, offline, and the update flow).
- Add a browser test for every new feature.

Delivery
- Do not commit or push without the owner's yes for that change. Normally deliver a zip
  with the exact list of files to upload and files to delete, plus an assessment.
