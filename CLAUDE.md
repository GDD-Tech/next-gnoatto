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

Vehicle-counting tool ("Contador de Veículos — Gnoatto Botoni") for traffic analysis. Users import a configured project folder containing camera footage and/or AI-detected frames, classify each vehicle that passes, and export a ZIP bundle containing vehicle count CSV, axle count CSV (bucketed into 15-minute intervals, ordered `Esquerda - Direita` first), and a raw audit JSON.

## Architecture

**Entry point:** `app/page.js` renders `<Main />`. Everything lives inside that single route.

**`components/main/Main.js`** is the central orchestrator. It initializes the IndexedDB vehicle store (`initVehicleStore()`), manages dark mode, owns `projectData` + `currentFolderIndex`, and renders:
- `<StartGuide>` when no project is open
- `<ProjectNavigation>` + either `<ImageLoader>` (for `frames` / `outputs` folders) or `<Mp4Player>` (for `video` folders)

**State & Persistence:** React state + IndexedDB (`utils/vehicleStore.js`) + `localStorage` for lightweight preferences/metadata. No Redux, Zustand, or Context.

- **IndexedDB (`gnoatto-contador`, store `kv`, key `vehicleList`):** Managed by `utils/vehicleStore.js` with an in-memory cache for synchronous reads (`getVehicles()`, `hasVehicles()`), serialized/coalesced async writes with `durability: 'strict'`, `navigator.storage.persist()`, automatic migration from legacy `localStorage.vehicleList`, and `onStorageError` notifications.
- **`localStorage` keys:**

| Key | Purpose |
|---|---|
| `serviceTitle` | Service/project name shown in UI |
| `leftDirection` / `rightDirection` | Direction labels (e.g. "Porto Alegre" / "Rio Grande") |
| `currentFileName` | Active folder display name |
| `startDateTime_{folderName}` | Saved start datetime for a given video folder |
| `darkMode` | Theme preference (`"true"` / `"false"`) |

## Project Mode Structure (`utils/projectReader.js`)

Reads an entire project folder selected via `<input webkitdirectory>`:
```
project/
  config.txt           # servico: / esquerda: / direita:
  1.video/
    video.mp4          # Start datetime is set by user in UI via DateTimePicker
  2.video/
    video.mp4
  3.P03_01_00001-00286_36h00m_outputs/   # or 3.frames/ (displays as 3.frames)
    detections.json
    subfolder/
      image.jpg
```
Subfolders are sorted by numeric prefix and typed by name (`"video"` or `"frames"` / `"outputs"`). In the UI, frames/outputs folders display as `<number>.frames` (e.g. `3.frames`).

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
