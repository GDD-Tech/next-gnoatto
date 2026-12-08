# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start dev server with Turbopack (http://localhost:3000)
npm run build    # Production build with Webpack (generates PWA service worker)
npm run start    # Start production server
npm run lint     # ESLint (native ESLint 9 flat config)
```

No automated test suite exists. There is no TypeScript — all files are `.js` / `.mjs`.

## Application Overview

Vehicle-counting tool ("Contador de Veículos — Gnoatto Botoni") for traffic analysis. Users create a project in two steps: (1) `StartGuide` — two buttons: "Selecionar vídeos" (multi-file video input) and "Selecionar frames" (`webkitdirectory` for each frames folder), both repeatable and merged into one ordered list; (2) `ServiceSetup` — a preview of each video/frame (to read the metadata burned into the recording) beside the service title and left/right direction fields. Items are automatically ordered by their leading numeric prefix (`1.video`, `2.video`, `3.frames`). Additional videos or frame folders can be appended at any time mid-project. Project metadata and counts are persisted in IndexedDB; video/frame files are never copied into the browser. Reopening the app with an unfinished service shows `ResumeProject`, where the user re-selects the missing videos and/or frame folders (same two buttons) and files are re-linked to saved items by name, resuming right where they left off.

## Architecture

**Entry point:** `app/page.js` renders `<Main />`. Everything lives inside that single route.

**`components/main/Main.js`** is the central orchestrator. On boot it initializes both `vehicleStore` and `projectStore` (IndexedDB):
- If an unfinished service exists, it renders `<ResumeProject>` (re-select videos / frame folders), then resumes on the exact active stage, frame index, or video timestamp.
- Otherwise it renders `<StartGuide>` (interactive New Project creator).
- While a project is active, it renders `<MainHeader>` (with `+ Adicionar Vídeos / Frames`), `<ProjectNavigation>` (clickable stage chips), and either `<ImageLoader>` (for `frames` items) or `<Mp4Player>` (for `video` items).

**State & Persistence:** React state + IndexedDB (`utils/vehicleStore.js` & `utils/projectStore.js`) + `localStorage` for lightweight preferences/metadata. No Redux, Zustand, or Context.

- **IndexedDB `gnoatto-contador` (`utils/vehicleStore.js`):** Stores `vehicleList` with synchronous in-memory cache, serialized/coalesced writes with `durability: 'strict'`, and `navigator.storage.persist()`.
- **IndexedDB `gnoatto-project` (`utils/projectStore.js`):** Stores only active project metadata (`meta`: title, directions, item order, detection records, progress). Media is never stored (it would take GBs); legacy `videos`/`frames` stores are purged on boot via `purgeLegacyMedia()`. Cleared on service completion.
- **`localStorage` keys:**

| Key | Purpose |
|---|---|
| `serviceTitle` | Service/project name shown in UI |
| `leftDirection` / `rightDirection` | Direction labels (e.g. "Porto Alegre" / "Rio Grande") |
| `currentFileName` | Active item display name |
| `startDateTime_{itemName}` | Saved start datetime for a given video item |
| `darkMode` | Theme preference (`"true"` / `"false"`) |

## Project Creation & Media Selection (`utils/projectReader.js`)

- `buildItemsFromEntries(entries)` — unified parser for mixed selections (`[{ file, path }]` from `fileListToEntries(FileList)`). Every video file becomes a `video` item; every folder holding a `.json` with `detections` becomes a `frames` item (root climbs up until `image_path` resolves). Returns `{ items, warnings }`. Used by `StartGuide` and the header's "Adicionar Frames".

- `buildVideoItems(fileList)` — builds sorted video items from `<input type="file" accept="video/*" multiple>`. Displays as `<number>.video` when prefixed with a number (e.g. `1.video.mp4` → `1.video`).
- `buildFramesItem(fileList)` — parses a frames/outputs folder selected via `<input webkitdirectory>` (`detections.json` + image `File`s). Displays as `<number>.frames` when prefixed with a number (e.g. `3.P03_..._outputs` → `3.frames`).
- `mergeProjectItems(existing, added)` / `sortProjectItems(items)` — merges newly added videos/frames into an active project and keeps all items ordered by leading numeric prefix (`1...`, `2...`, `3...`).

### Frames playback (`ImageLoader` + `ImportFile`)
- `projectReader.js` stores raw `File` objects in `folder.images[relativeName]` (avoiding upfront `URL.createObjectURL` allocation for thousands of frames).
- `ImportFile.js` manages a sliding window cache (`[currentIndex - 1, currentIndex + 2]`) creating Object URLs on demand and revoking URLs outside the window and on unmount.
- AI suggestions (`predicted_subclass` + `direction`) render a quick-apply button (with a dynamic raised-axles Popper when `consider_axes === true`). `SUGGESTION_REMAP` maps ML outputs `3m6 → 3t6` and `4di → 4s3` to match the UI labels.
- Classifying a frame auto-advances via `nextFnRef`; classifying the last frame triggers `onFolderEnd`.

### Video playback (`Mp4Player`)
- Plays local video files via `URL.createObjectURL(videoFile)`.
- Start datetime is set via MUI `DateTimePicker` (`DD/MM/YYYY HH:mm:ss`) and persisted per folder.
- Supports `Space` play/pause, `±10s`, instant `+1s` seek, playback speed `1x–6x`, and automatic `video.load()` recovery on codec `error` events.

## Vehicle Record Schema

```js
{
  id: UUID,
  trackId: string,        // detection track_id (empty for video/manual entries)
  sequenceId: number|null,// detection sequence_id within folder
  time: "HH:MM:SS",
  date: "YYYY-MM-DD",
  direction: string,      // left or right direction label
  fromTo: string,         // "Origin - Destination"
  type: string,           // export code, e.g. "2E", "3C", "3T6", "Moto"
  category: string,       // "Passeio" | "Onibus" | "Caminhão"
  typeLabel: string,      // UI description
  predictedClass: string, // ML class if available
  raisedAxles: number,    // bounded dynamically by vehicle.eixos
  fileName: string,       // source folder displayName
  videoTime: number,      // seconds into video (0 for frames)
  frame: number|null,
}
```

## Key Utilities

- **`utils/staticVehicles.js`** — `getVehicleData('passeio'|'onibus'|'caminhao')` defines all vehicle classes, standardized transparent PNG illustrations, `exportName`, and `eixos` (with `3E: 3`, `4E: 4`).
- **`utils/exportUtils.js`** — `exportVehicles()`, `exportAxles()`, `collectUnclassifiedFrames()`, and `exportAsZip()`. Remaps `4S3 → 4DI` and `3T6 → 3M6` on export, buckets into 15-minute intervals, and always orders directions `Esquerda - Direita` first.
- **`utils/projectReader.js`** — `readProjectFolder(files)` parses root `config.txt` and all numbered video/frame subfolders.
- **`utils/vehicleStore.js`** — IndexedDB persistence layer with synchronous memory cache and coalesced disk writes.
- **`utils/soundUtils.js`** — Web Audio click confirmation beep.

## PWA & UI Patterns

- **PWA:** Enabled via `@ducanh2912/next-pwa` in `next.config.mjs` (active on `npm run build`, disabled in `npm run dev`), with `public/manifest.json` and true `192×192` / `512×512` PNG + WebP icons in `public/icons/`.
- **UI:** All interactive components are `'use client'`. MUI v7 with brand color `#22423A` (light) / `#4a9d84` (dark) and full Dark Mode support including `ProjectNavigation`.
- `BasicModal` dynamically caps raised-axle options based on `vehicle.eixos` (`0` to `min(4, eixos - 2)`).
- `FullScreenSpinner` wraps heavy async imports inside `setTimeout(..., 100)` so the spinner paints before blocking work starts.
