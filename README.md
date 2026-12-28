# SwindleForge Studio

**An offline-first illustrated book editor built for phones, tablets, and laptops.**

Write chapters, sketch freehand ink, pose real 3D shapes with a Blender-style XYZ gizmo, track your cast in the Story Bible, and save directly to real folders on your device (internal storage or SD card) as compressed `.sfz` archives, PDF, EPUB, SVG, HTML, RTF, Markdown, or plain text.

> **Version:** `v2.0.3` · **Repository:** [`prezzy636/Swindle`](https://github.com/prezzy636/Swindle) · **Releases:** [Download Latest APK & Desktop Builds](https://github.com/prezzy636/Swindle/releases) · **Web App:** [prezzy636.github.io/Swindle](https://prezzy636.github.io/Swindle/)

---

## Downloads & Manual Release Guide

- **All Releases (APK, Windows, macOS, iOS unsigned IPA, Web bundle):** [`https://github.com/prezzy636/Swindle/releases`](https://github.com/prezzy636/Swindle/releases)
- **Latest Release Shortcut:** [`https://github.com/prezzy636/Swindle/releases/latest`](https://github.com/prezzy636/Swindle/releases/latest)
- **Build & Publish Workflow (GitHub Actions):** [`https://github.com/prezzy636/Swindle/actions/workflows/release.yml`](https://github.com/prezzy636/Swindle/actions/workflows/release.yml)

### How to publish a release manually (if it isn't listed yet)
1. Push your latest changes to `main` (this automatically triggers **Build & Publish Multi-Platform Release** — wait ~5–8 minutes for Android, Windows, macOS, and iOS builds to finish).
2. Or run it manually anytime: open the [Actions workflow page](https://github.com/prezzy636/Swindle/actions/workflows/release.yml), click **Run workflow**, enter the version tag (for example `v2.0.3`), and click **Run workflow**.
3. Once all builds turn green, the published release (non-draft, marked **Latest**) appears on the [Releases page](https://github.com/prezzy636/Swindle/releases) with `SwindleForge-v2.0.3.apk` attached.
4. Keep your existing Android signing secrets (`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`) in **Settings → Secrets and variables → Actions** so future APKs install right over older ones without uninstalling.

---

## Featured Template: *The Ember Cat* (2.5D Illustrated Story)

Every copy of SwindleForge ships with **The Ember Cat**, a 4-page 2.5D animated-style story showcasing layered typography, vibrant cel-shaded illustrations, and page-turn pacing — ready to open, remix, or replace with your own characters.

| Cover — *The Ember Cat* | Page 2 — *Friends in the Lantern Alley* |
| :---: | :---: |
| ![The Ember Cat Cover](./public/assets/story/ember-cat-cover.jpg) | ![Friends in the Lantern Alley](./public/assets/story/ember-cat-friends.jpg) |

| Page 3 — *The Shadow Clockmaker* | Page 4 — *Warmth of Home* |
| :---: | :---: |
| ![The Shadow Clockmaker](./public/assets/story/ember-cat-villain.jpg) | ![Warmth of Home](./public/assets/story/ember-cat-home.jpg) |

---

## What's New in v2.0.3

- **Fixed Fast Typing & Multi-Line List Enter** — Typing quickly no longer scrambles letters or brings back placeholder text, and pressing Enter inside bullet (`•`), numbered (`1. 2. 3.`), or lettered (`a. b. c.`) lists preserves every word before the cursor.
- **Fixed Page Character Limit & Linked Overflow** — Every text box uses a consistent full-page minimum character limit (independent of zoom or phone size) with a live `count / limit` badge while editing. Passing that limit immediately offers to continue at the top of a new blank page with the **exact same name and link** across pages (and a refreshed counter on the new page).
- **Movable & Lockable Quick Insert Popup** — Long-pressing empty canvas opens a draggable `"Quick insert"` menu with a persistent Lock/Unlock button.
- **Resilient Android SVG Import** — Reads SVG files immediately inside the file-picker event with multi-step fallbacks and a wider file filter so Android WebView can import SVGs reliably.
- **Real Offline Detection & Smooth Page Strip Reorder** — Live reachability checks show accurate `Offline` status inside the APK, and the bottom page strip drags smoothly with GPU translation and a drop bar.
- **Freehand Inspector Erase/Knife & Two-Finger Pinch Anywhere** — Erase and Knife tools live right inside the freehand drawing Inspector, and pinching anywhere rescales the selected item without zooming the page.

## Previously in v2.0.0

- **Rebrand to SwindleForge** — Signature chromatic yellow (`#FFFC00`) logo with red (`#FE2C55`) and green (`#00E676`) edge glow, plus **7 switchable app icons** in Settings that update both the header badge and browser favicon live.
- **Projects & Folders Side Drawer** — Tap the SwindleForge logo or wordmark anytime to inspect your saved projects, device folder binding, custom templates, New Blank Project, Open `.sfz`/`.json`, and safe cache cleanup.
- **Faithful Page Preview Thumbnails** — Bottom strip and sidebar previews scale stroke widths and blurs proportionally so freehand sketches look like exact shrunken copies of the real canvas page.
- **Real 3D Shapes + Semicircle + Blender-Style XYZ Gizmo** — True projected 3D `Cube`, `Sphere`, and `Cylinder` meshes with `rotX` / `rotY` / `rotZ` rotation, fixed-size top-right XYZ gizmo (does **not** zoom with the canvas; long-press toggles ON/OFF), and a long-press floating **3D Edit Panel** (Face/Edge/Vertex modes, multi-select, per-face recolor, hide faces, vertex dot toggle, and reset).
- **Direct-Stroke Freehand Hit-Testing & Edge-by-Edge Eraser** — Unselected drawings let taps pass right through empty interiors. The eraser slices and splits strokes segment-by-segment instead of wiping the whole drawing layer.
- **Single-Tap Deselect & Anywhere Two-Finger Pinch** — Tap an already-selected item once to deselect it (double-tap still edits text, triple-tap opens quick actions). Two-finger pinch resizes the selected layer from anywhere on the stage or zooms the canvas when nothing is selected. **Snap back** restores the exact prior in-bounds spot.
- **Upgraded Text Styling & Linked Overflow** — Tight text boxes with working top/bottom handles, free corner scaling, linked multi-page overflow styling (style changes stay in sync across linked boxes), badge/label styles, border, shadow modes & color, stroke size/color, word spacing, and per-word/per-letter rich styling.
- **Always-Visible Story Bible Search & Inline `@/` Quick-Add** — Every Story Bible category shows its search bar at all times, and typing `@/` inside a text box now shows an inline **+ Add to Bible** button so you can create characters, locations, or items without leaving your sentence.
- **New `Settings` Tab (after `Preview`)** — Shows current version, offline-first GitHub update checker with live download progress bar, accent color picker, **Glass Style** (`Solid` / `Frosted Glass` / `Liquid Glass`), 7 App Icons picker, drag-and-drop tool tab reordering, Keep Screen Awake (Wake Lock), 3D Gizmo toggle, storage usage meter, safe Clear Cache button (never deletes saved books), and launchers for the App Guide and What's New carousel.
- **Separate Startup Modals** — First-time installs see the **App Guide** only; returning users upgrading to a new version see the **What's New** Before/After carousel only.
- **Blank Project Unsaved-Work Guard** — Prompts to save to your device folder, discard, or cancel before creating a brand-new blank book file.

---

## Complete Manual of Tools & Tabs

### Top Bar
- **SwindleForge Logo / Wordmark** — Opens the **Projects & Folders** side drawer.
- **Book Title** — Click (or tap the pencil icon on mobile) to rename; linked device filenames stay synced automatically.
- **Studio / Templates / Preview / Settings** — Switch seamlessly between drafting, browsing the 23 built-in templates, reading a flip-through preview, and customizing the app.
- **Save** — Saves immediately to IndexedDB and syncs a backup copy to your linked device folder (internal storage or SD card).
- **Theme Toggle** — Switch between dark drafting mode and light paper mode.
- **Export** — Open the export modal for `.sfz` (deduplicated compressed archive), PDF (real selectable vector text), EPUB, SVG, PNG/JPEG page exports, HTML, RTF, Markdown, or TXT.

### Left Tool Rail (Draggable Order!)
Drag tabs to reorder them on desktop or inside **Settings → Tool Tabs** (changes apply to both desktop and mobile bottom bar):
1. **Create (+)** — Add Heading/Body Text, Shapes (including **Semicircle**), 3D Shapes (**Cube**, **Sphere**, **Cylinder**), Comic Panels, Freehand Drawing, Image upload, SVG vector import, and custom `.ttf`/`.otf`/`.woff2` fonts.
2. **Layers** — Inspect, drag-reorder, hide/show, lock/unlock, duplicate, or delete layers on the current page.
3. **Pages** — Drag-reorder pages, duplicate, add, or jump instantly across books with 10,000+ pages (windowed strip keeps scrolling smooth).
4. **Assets** — Built-in starter illustrations plus your uploaded gallery (long-press any upload to delete it).
5. **Bible** — Manage Characters (`@/ch`), Locations (`@/lo`), Items (`@/it`), Lore (`@/lr`), Events (`@/ev`), and Notes (`@/no`) with an always-visible search bar inside every category.
6. **Book** — Edit title, author, language, page trim size, link a real device folder, and run accessibility/contrast checks.

### Canvas Stage & Gestures
- **Single tap** on an unselected layer selects it; **single tap** on an already-selected layer deselects it.
- **Double tap / click** on text opens the inline editor with formatting toolbar and `@/` Story Bible autocomplete.
- **Triple tap / click** on any layer opens the quick action bar (Edit, Inspect, Duplicate, Lock, Delete, and Z-order Front/Up/Down/Back).
- **Long-press** any **3D shape** to open the floating **3D Edit Panel** (Face/Edge/Vertex modes, recolor, hide faces, toggle vertices, X/Y/Z sliders, Reset).
- **Long-press** empty canvas to drop a heading or body text box right where you pressed.
- **Two-finger pinch** resizes the selected layer from anywhere on the stage, or zooms the canvas when nothing is selected.
- **Zoom & Pan (🔍)** toggles safe panning so fingers never accidentally move or edit text while navigating.
- **Snap back** returns off-page layers to their exact last safe position.

---

## Step-by-Step Guide for New Creators

1. **Pick a starting point** — Open **Templates** and launch **The Ember Cat** to explore a finished 2.5D book, or tap the **SwindleForge logo → New Blank** to save a fresh book file directly into a folder on your device.
2. **Add artwork & text** — Open **Create (+)** to drop text, shapes, or upload photos/SVGs from your gallery. Tap any word twice to edit it, or drag handles to wrap and scale freely.
3. **Sketch with freehand ink** — Choose **Draw**, pick one of the 7 brush styles (`Ink`, `Paint`, `Bold`, `Dust`, `Airbrush`, `Marker`, `Dashed`), and sketch directly on the page. Switch to **Eraser** to shave off tiny edges cleanly.
4. **Add depth with 3D shapes** — Drop a **Cube**, **Sphere**, or **Cylinder**, drag the top-right **XYZ Gizmo** to orbit it, or long-press the shape to recolor/hide individual faces.
5. **Keep names consistent with Story Bible** — Type `@/ch ` inside any text box to pick a character, or click **+ Add** right inside the popup to save a brand-new entry without losing your flow.
6. **Preview & Export** — Switch to **Preview** to flip through your book, then tap **Export** to save a lightweight `.sfz` project backup, print-ready vector PDF, or EPUB.

---

## Technical Architecture

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4.
- **Pure Decoupled Core (`/src/core/`):**
  - `branding.ts` — App metadata, 7 chromatic SVG icon generators, preferences, tool tab normalization, startup modal logic, and onboarding/changelog copy.
  - `shapes3d.ts` — Lightweight software-projected 3D SVG mesh engine (`cube`, `sphere`, `cylinder`) with Lambertian face lighting, depth sorting, hidden/selected faces, wireframes, and vertices.
  - `eraser.ts` — Segment-subdividing vector eraser and point-to-segment direct-stroke hit-testing.
  - `geometry.ts` — Layer transforms, aspect/free scaling, smart guides, vector node sampling/repacking, and exact `lastSafeBounds` recovery.
  - `richText.ts` — Character-span styling, edit shifting, clickable word tokens, and paragraph-aware overflow splitting.
  - `mediaStore.ts` — Content-addressed image deduplication and compressed `.sfz` ZIP archive reader/writer.
  - `pdf.ts` / `export.ts` — Pure client-side PDF 1.4 vector generator (real `0 Tr` text, Type1 fonts, cubic Beziers, accurate xref offsets), positioned EPUB XHTML, SVG, HTML, RTF, Markdown, and TXT exporters.
  - `deviceFiles.ts` / `projectFolder.ts` — Real device folder binding, filename synchronization, and newest-save recovery across reloads and shutdowns.
- **Persistence:** IndexedDB (primary) + optional real device folder sync + safe `localStorage` preferences. Zero cloud lock-in — works 100% offline.

---

## In-App GitHub Updater (Offline-First)

Open **Settings → App Updates** when you have internet access:
1. Tap **Check for updates** to query `https://api.github.com/repos/prezzy636/Swindle/releases/latest`.
2. If a newer release tag is available, tap **Download update** to stream it with live percentage and byte progress (`ReadableStream`).
3. Tap **Refresh app** when ready to load the update.

When offline, SwindleForge skips automatic checks quietly and never blocks reading, writing, drawing, or exporting.

---

## Version Iterations

| Version | Highlights |
| :--- | :--- |
| **v1.0.x** | Initial illustrated book studio, `.ttf` font upload, basic canvas & PDF/EPUB export. |
| **v1.5.x** | Mobile portrait/landscape scaling, Zoom & Pan mode, Story Bible `@/` shortcuts, compressed `.sfz` archive deduplication, device folder sync & auto-resume. |
| **v2.0.0** | SwindleForge rebrand, 7 app icons, Projects drawer, real 3D shapes & fixed XYZ gizmo, edge-by-edge eraser & direct-stroke hit-test, faithful thumbnails, free text scaling & linked overflow, always-visible Bible search & inline add, Settings tab with Glass styles & GitHub updater, *The Ember Cat* 2.5D story template, and separate Guide vs What's New modals. |
| **v2.0.3** | Fast-typing & list Enter fix, fixed full-page character limit with live counter & same-name linked continuation at top of new page, movable/lockable Quick Insert popup, resilient Android SVG import, real offline detection, smooth page strip drag-reorder, freehand Inspector Erase/Knife tools, and anywhere two-finger pinch resize. |

---

## Contributing, Forking & Solving Bugs

1. **Fork & clone** `https://github.com/prezzy636/Swindle`.
2. **Install & run locally:**
   ```bash
   npm install
   npm run dev
   ```
3. **Run unit tests & build check** before opening a pull request:
   ```bash
   npx tsx --test src/core/core.test.ts
   npm run build
   ```
4. **Reporting a bug:** Include your device type (Android/iOS/Desktop), browser or APK version, screenshot if visual, and steps to reproduce. Pure logic fixes in `src/core/` should include a test case in `src/core/core.test.ts`.

---

