# Changelog

All notable changes to RapidReady will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.1] - 2026-12-28

Patch release adding **full-size TIFF previews**, **Linux AppImage system tool compatibility**, an updated **Guided Tour (`v2`)**, and targeted fixes for **IFD1 thumbnail orientation / WebKit JPEG sanitization**, **non-German localization fallbacks**, and **sidebar folder tree navigation**.

### Added & Improved
- **Full-Size TIFF Previews *(PR #75 by @LoganNVegna)*:** `.tif`/`.tiff` files are now decoded in full original resolution for Loupe, Compare, and Full-Window views (`encode_tiff_as_full_jpeg` with 4 GiB alloc limit, RGB ICC profile preservation for Adobe RGB / ProPhoto, proper EXIF orientation handling, and an isolated `v3` cache key only for TIFF `scale >= 100` so existing caches stay intact; 13 new unit tests).
- **Updated Guided Tour (`v2`) (`tourSteps.ts`, `ImportSourceStep.tsx`, `CullingToolbar.tsx`, `de/onboarding.json`, `en/onboarding.json`):** Bumped `CURRENT_ONBOARDING_VERSION` to `2` with refreshed bilingual (DE/EN) descriptions and 5 new *"What's New"* steps covering the second-copy backup destination on import, quick search & `Browse by` sidebar, side-by-side compare view, AF focus points & focus peaking, and direct selection export & culling undo/redo.

### Fixed
- **Linux AppImage System Tools & Desktop Metadata *(PR #73 by @alirexha, closes #67)*:** Clears `LD_LIBRARY_PATH` and `LD_PRELOAD` for `ffmpeg` and `heif-dec`/`heif-convert` inside AppImages, prefers the host system's `xdg-open` over the bundled AppImage copy (fixing KDE Plasma 6 external open / reveal in file manager), and sets `"category": "Photography"` in `tauri.conf.json`.
- **IFD1 Thumbnail Orientation & WebKit JPEG Sanitization (`header_parser.rs`, `thumbnail/mod.rs`, `lib.rs`, `af_points.rs`):** Ignores orphaned `IFD1` thumbnail orientation tags when `IFD0` has no orientation tag and sanitizes affected JPEG `APP1` headers before serving to WKWebView, fixing 90°/180° grid-vs-loupe orientation mismatches on older camera JPEGs (e.g. Sony DSC-T100).
- **English / Non-German Localization Fixes (`i18n.ts`, `SourceDrivePicker.tsx`, `settingsStore.ts`, Help/Settings/Toolbar/ContextMenu):** Introduced a shared `isGermanLang()` helper so all non-German OS locales (e.g. `fr`, `nl`, `es`, `pl`, `ja`) fall back cleanly to English instead of German across 19 components, defaulted `getRawDeveloperDisplayName` to English, and localized the hardcoded German import scan progress string.
- **Sidebar Folder Tree Navigation UX (`LibraryLeftSidebar.tsx`):** Removed the hidden second-click toggle that unexpectedly jumped back to *Entire Archive* when clicking an already-selected folder, and suppressed unsolicited tree auto-scrolling while *Entire Archive* is active.

## [0.9.0] - 2026-12-20

Major workflow release introducing **Side-by-Side Compare View (`C`)**, **Zero-Config EXIF Search Index, Quick Search (`⌘F` / `/`) & `Browse by` Facets**, **Culling Undo / Redo (`⌘Z` / `⇧⌘Z` / `Ctrl+Y`)**, **Direct Selection Export (`⇧⌘E`)**, **Second-Copy Import Backup**, **Progressive Wheel-Zoom & Double-Click Fit Reset**, a redesigned **Editorial In-App Help (DE & EN)**, and **macOS Intel (`x64`) DMG build support**.

### Added & Improved
- **Side-by-Side Compare View (`C`) (`CompareViewer.tsx`, `ZoomableImage.tsx`, `libraryUIStore.ts`, `SettingsView.tsx`):** Compare photos in `2`-up or `2×2` layouts (smart-defaulting to the active photo and neighbors or directly comparing 2–4 selected images) with synchronized 1:1 zoom & pan, `Tab` slot switching, optional Reference Pin (configurable default in *Settings → General*) and Swap (`⇄`), auto-advance on `X` (Reject), Focus Peaking, AF focus points, and filmstrip integration.
- **Zero-Config EXIF Index, Quick Search (`⌘F` / `/`) & `Browse by` Sidebar (`metadata_resolver/mod.rs`, `archive_catalog.rs`, `archive_cmds.rs`, `searchQuery.ts`, `CullingToolbar.tsx`, `BrowseBySection.tsx`):**
  - Compact toolbar search bar supporting AND-combined full-text search (ignoring archive root path prefix) and structured prefixes (`camera:`, `lens:`, `iso:`, `tag:`/`kw:`, `type:`, `rating:`, `date:`/`taken:`) with quoted multi-word values and contextual suggestions.
  - Collapsible `Browse by` section at the bottom of the left sidebar showing cameras, lenses, file types, and tags with live photo counts (persisted collapsed/expanded state, single-click filter, `⌘/Ctrl+Click` combine).
  - Cooperative background EXIF indexing pass into SQLite that automatically pauses during scrolling/interaction, respects archive switches and offline states, and shows a subtle progress indicator with percentage tooltip.
- **Culling Undo / Redo (`⌘Z` / `⇧⌘Z` / `Ctrl+Y`) *(inspired by Draft PR #22 by @LoganNVegna)* (`cullingUndo.ts`, `undoStore.ts`, `menu.rs`, `lib.rs`, `useLibraryShortcuts.ts`):** Up to 100 steps for flags, star ratings, color labels, tags, and rotations across single images, multi-selections, and RAW+JPEG stacks — complete with write-queue race protection (`pendingWrites`), offline archive guard, skipped deleted files, and native macOS Edit menu routing (preserving native text undo inside inputs).
- **Direct Selection Export (`⇧⌘E` / `Ctrl+Shift+E`) *(inspired by Draft PR #25 by @LoganNVegna)* (`collection_export.rs`, `collection_cmds.rs`, `exportSelection.ts`, `collectionsStore.ts`, `ExportCollectionModal.tsx`):** Export any selection directly without creating a collection first via right-click context menu, toolbar Share dropdown, or `⇧⌘E`. Exports in displayed grid order, automatically picks the single best JPEG/derivative per RAW+JPEG stack, and cleanly skips video files.
- **Second-Copy Import Backup (`importer.rs`, `import_cmds.rs`, `BackupDestinationCard.tsx`):** Opt-in parallel mirror write to a second drive/folder during the same single-read pass from the SD card, with three folder modes (*Same as primary*, *Dated `Import YYYY-MM-DD`*, or *Custom token pattern* incl. `{type}` and `{ext}`), strict fault isolation (backup failures log warnings without aborting primary import), and pre-existing file protection.
- **Progressive Wheel-Zoom, Double-Click Fit Reset & About Modal (`ZoomableImage.tsx`, `AboutModal.tsx`):** Finer progressive scroll-wheel zoom steps starting from actual `Fit` scale, left double-click to reset instantly to `Fit` (in Loupe, Full-Window, and Compare View), and a subtle "Star on GitHub" button in the About dialog.
- **Editorial In-App Help Overhaul (DE & EN) (`HelpShared.tsx`, `HelpModal.tsx`, `HelpPopover.tsx`, `sections/*.tsx`):** Redesigned the entire bilingual In-App Help into a calm, single-column handbook layout (`max-w-2xl` reading column, clean `SubHeading`/`DocList`/`DocTable` typography, left-accent callouts) and documented all `v0.9.0` features, shortcuts, and search prefixes.
- **macOS Intel (`x64`) Build Support (`scripts/build-dmg.sh`):** Added `--intel` (`x86_64-apple-darwin`) and `--universal` (`universal-apple-darwin`) flags to `build-dmg.sh` alongside the default Apple Silicon build, enabling a *Community-tested* `RapidReady_0.9.0_x64.dmg`.

### Fixed
- **macOS `"system"` Theme Switching (`theme.ts`):** Properly delegates window appearance back to the OS (`set_window_theme(null)`) when switching to System mode so WKWebView updates live.
- **Large Bulk Tagging & Culling Stability (10,000+ Photos / NAS) (`InspectorTagsCard.tsx`, `InspectorEditorialCard.tsx`, `InspectorFileInfoCard.tsx`, `archive_catalog.rs`, `culling_cmds.rs`, `archive_cmds.rs`):** Replaced `O(N²)` scans with `O(1)` `imageIndexMap` lookups and single batch store updates, added single-transaction SQLite `update_culling_batch`, serialized concurrent batch runs via `BATCH_WRITE_LOCK`, batched file-watcher sidecar events (`sidecar-batch-updated`), added a subtle batch save progress indicator, and added a confirmation dialog for bulk tag edits affecting `>= 50` files.
- **Native macOS Application Menu Name (`menu.rs`):** Explicitly labels `Hide RapidReady` / `Quit RapidReady` (and German equivalents) in the macOS app menu.
- **Import Preview Tree Hover Jitter (`ImportPreviewStep.tsx`):** Fixed subtle row height/layer jitter when hovering items in Import Step 2.

## [0.8.1] - 2026-12-16

Patch release fixing black previews on Lossless-JPEG DNGs (e.g., digiKam `.orf` → `.dng`), pixelated thumbnails/Loupe previews on micro-thumbnail DNGs (e.g., Leica M Typ 240 compressed & uncompressed), and persistence of `invertScrollZoom` & `autoAdvance` preferences.

### Fixed
- **Persistent `invertScrollZoom` & `autoAdvance` Preferences (`libraryUIStore.ts`, `libraryStore.ts`):** Persisted *Invert Scroll Wheel for Zoom* and *Auto-Advance* in `localStorage` and synchronized both stores so user preferences survive app restarts and updates.
- **Sharp Rendering for Micro-Thumbnail DNGs (e.g. Leica M Typ 240 compressed & uncompressed) (`thumbnail/mod.rs`, `imageio_ffi.rs`):** Discards tiny `<= 200 px` `IFD0` micro-thumbnails (`160×120`) for grid previews so Stage 2 renders crisp `720 px` thumbnails, and adds a `CGImageSourceCreateImageAtIndex` full-image fallback with `max_pixel_size` downscaling on macOS when `CGImageSourceCreateThumbnailAtIndex` returns only the `160×120` thumbnail.
- **Lossless-JPEG DNG Preview Extraction (`jpeg_extract.rs`, `thumbnail/mod.rs`):** Replaced raw byte-scanning in `extract_largest_embedded_jpeg` with a structured JPEG segment parser (`parse_displayable_jpeg_at` / `is_valid_displayable_jpeg`) that skips non-displayable Lossless JPEG RAW tiles (`SOF3`, e.g., digiKam-converted `.orf` → `.dng` files) and embedded `APP1` thumbnail markers, plus automatic L1/L2 cache self-healing for previously cached invalid full-res entries.

## [0.8.0] - 2026-12-14

Inspection and metadata interoperability release introducing an on-demand **AF Focus Point Overlay** across all 7 major camera ecosystems (Sony, Canon, Nikon, Fujifilm, OM System/Olympus, Panasonic/Lumix, Ricoh/Pentax + XMP `mwg-rs:Regions`), **Read-Only Embedded XMP Fallback** with once-only background catalog indexing (#37), **Offline Archive Detection & Auto-Recovery**, SMB EXIF header short-read hardening, and updated bilingual In-App Help.

### Added & Improved
- **AF Focus Point Overlay (Inspector, Loupe & Fullscreen) (`af_points.rs`, `cr3_exif.rs`, `system_cmds.rs`, `AfPointsOverlay.tsx`, `afPoints.ts`, `ZoomableImage.tsx`, `LoupeViewer.tsx`, `FullscreenViewer.tsx`, `InspectorPreviewCard.tsx`, `CullingToolbar.tsx`, `useLibraryShortcuts.ts`):**
  - On-demand, read-only MakerNotes parser (`0 %` CTSP impact, bounded header reads with zero full-file reads over SMB/NAS) displaying active/locked AF focus frames (red) and selected/face AF boxes (dashed white) with live EXIF orientation & manual rotation sync (`1..=8`) and 60-FPS 1:1 tracking across zoom and pan.
  - Verified camera support across all major RAW/JPEG ecosystems: **Sony** (`ARW`/JPEG `0x2027` + `0x2037`), **Canon** (`CR3` `CMT3` / `CR2` `AFInfo2`/`AFInfo3`, One-Shot locked vs. AI Servo selected), **Nikon** (`NEF` `AFInfo2` `0x00B7` v`0100`/`0101`/`0300`/`0301`/`0400`), **Fujifilm** (`RAF`/JPEG `0x1023` + `0x4103` faces), **OM System / Olympus** (`ORF`/JPEG `CameraSettings` `0x0305`), **Panasonic / Lumix** (`RW2`/JPEG `0x004D`), **Ricoh / Pentax** (`DNG` `0xC634` & `PEF` `AFInfoK3III` `0x040C` + `FaceInfoK3III` `0x040B` face/eye boxes), plus universal XMP `mwg-rs:Regions` fallback.
  - Accessible via toolbar `[ AF ]` toggle, Inspector preview toggle, Fullscreen HUD button, and keyboard shortcut `A` (default off, persisted); automatically falls back to the mother RAW for uncropped RAW+JPEG stack derivatives with an aspect-ratio crop guard and shows a subtle `MF` / `No AF point data` chip in Loupe/Fullscreen when no AF data is present.
- **Read-Only Embedded XMP Fallback & Once-Only Catalog Indexing (#37) (`embedded_xmp.rs`, `culling.rs`, `culling_xmp.rs`, `archive_catalog.rs`, `archive_cmds.rs`, `culling_cmds.rs`, `InspectorCullingCard.tsx`, `App.tsx`):**
  - Reads existing embedded XMP culling & editorial metadata (ratings, flags, color labels, `<dc:subject>` + `<lr:hierarchicalSubject>` fallback tags, title, description, artist, copyright, usage terms, and GPS fallback) non-destructively from JPEG (`APP1` + Extended XMP), TIFF/DNG/RAW (Tag `0x02BC`), PNG (`iTXt`), ISOBMFF (`CR3`/`HEIC`/`AVIF`/`MP4` `uuid`), and WebP (`XMP `) whenever no `.rrdata`/`.xmp` sidecar exists yet.
  - Ignores camera-only XMP noise (`CreatorTool`, `<tiff:Orientation>`, `<photoshop:DateCreated>`), shows a clear **Embedded XMP** badge in the Inspector, and automatically carries all embedded values into the newly created sidecar on the user's first edit without ever modifying the original image file.
  - Adds a cooperative once-only background indexing pass (`embedded_xmp_checked` in SQLite + batched `"sidecar-batch-updated"` events) so embedded ratings, colors, and keywords appear in grid badges and archive-wide filters with zero extra NAS reads on subsequent startups.
- **Offline Archive Detection & Auto-Recovery (`system_cmds.rs`, `libraryStore.ts`, `LibraryCenter.tsx`, `LibraryLeftSidebar.tsx`, `LibraryInspector.tsx`, `LoupeViewer.tsx`):** Detects disconnected NAS shares or external drives via non-blocking `check_path_exists`, displays a compact theme-aware offline banner with a **Retry** button and sidebar `Offline` badge, preserves cached culling state and suppresses negative EXIF caching while offline, and automatically recovers (re-syncing delta changes and reloading EXIF/culling state) when the drive reconnects or the window regains focus.
- **Updated Bilingual In-App Help & README (`HelpShortcuts.tsx`, `HelpCulling.tsx`, `HelpMetadata.tsx`, `HelpModal.tsx`, `README.md`):** Documented the AF Focus Point Overlay (`A` shortcut, color legend, supported cameras) and Read-Only Embedded XMP Fallback in both German and English with expanded help search keywords.

### Fixed
- **SMB Short-Read Fix for TIFF/RAW EXIF Headers (`metadata_resolver/mod.rs`):** Replaced single `file.read()` calls with a looped `read_up_to` helper when reading 256 KB / 2 MB TIFF/RAW header slices so short reads over SMB/NAS shares no longer yield incomplete EXIF metadata.

## [0.7.0] - 2026-12-12

Theme, workflow, and performance release introducing a full Light Mode (`Dark` / `Light` / `System`), comma-separated bulk tag entry, optional startup persistence for the last folder/photo and library view mode, RapidRAW `.rrdata` color and explicit-rating interoperability, NAS slider-scrolling & `O(1)` viewport thumbnail reprioritization, and updated bilingual In-App Help.

### Added & Improved
- **Light Mode (PR #58 by @sebastian-xyz) (`App.css`, `utils/theme.ts`, `settingsStore.ts`, `SettingsView.tsx`, `system_cmds.rs`, `LoupeViewer.tsx`):** New appearance setting (*Dark* / *Light* / *System*) in *Settings → General*, persisted across restarts and applied before the window is shown. All UI surfaces are driven by semantic CSS variables switching via `html[data-theme='light']`, with live native window titlebar syncing across platforms and polished light-mode hover contrast on dark Loupe overlay pills.
- **Bulk Comma-Separated Tag Entry (Discussion #46) (`InspectorTagsCard.tsx`, `utils/tags.ts`, `culling_cmds.rs`, `de`/`en` `library.json`):** Paste or type comma-separated tags (e.g. `vacation, sun, beach`) in the Inspector tag input to automatically split, trim, deduplicate, and apply all tags in one step across single photos, multi-selections, and RAW+JPEG stacks (writing each sidecar once via `set_culling_state_batch` `add_tags`), with segment-aware tag autocomplete.
- **Optional Startup Persistence for Last Folder, Photo & View Mode (`settingsStore.ts`, `libraryStore.ts`, `libraryUIStore.ts`, `LibraryLeftSidebar.tsx`, `LibraryCenter.tsx`, `SettingsView.tsx`):** Added two opt-in toggles (both default off) under *Settings → General*: **Remember last folder & photo** (reopens the last selected subfolder, expands parent tree nodes, and restores the active photo including RAW+JPEG stacks) and **Remember last library view** (restores Grid, Loupe, or in-app Full-Window without triggering OS fullscreen, with automatic fallback to Grid if the archive is empty/offline).
- **RapidRAW `.rrdata` Color & Explicit Rating Interop (PR #64 by @yojen7, closes #62) (`culling.rs`, `culling_cmds.rs`):** Synchronizes `color:<name>` tags with the top-level `color` field (preferring `color:<name>` on read so color changes made in RapidRAW are never shadowed by stale top-level values) and sets `"rating_is_explicit": true` only when the user explicitly changes a rating.
- **NAS Slider-Scrolling & Viewport Thumbnail Reprioritization (`LibraryGrid.tsx`, `GridThumbnailItem.tsx`, `lib.rs`, `thumbnail/mod.rs`, `thumbnail/worker.rs`):** Eliminated NAS flyby decode floods while dragging the grid scrollbar during active cache rebuilds (already-cached tiles still render instantly), tightened stale `rr-image://` request dropping (`> 64` pre- and post-semaphore), shortened viewport priority debounce to `80 ms`, and replaced the `O(N)` background queue scan with an `O(1)` generation-tracked `viewport_queue`.
- **Updated Bilingual In-App Help (`HelpGeneral.tsx`, `HelpMetadata.tsx`, `HelpRawDevelopers.tsx`, `HelpModal.tsx`):** Added a dedicated *General, Appearance & Startup* help section and documented comma-separated bulk tags, RapidRAW color/rating interop, and expanded DE/EN search keywords.

### Fixed
- **Settings Navigation Sidebar Scroll-Spy on Windows (`SettingsView.tsx`):** Replaced the fixed `750 ms` click-lock timer with a deterministic programmatic-scroll lock (`scrollend` + inactivity debounce fallback + immediate release on user scroll gestures) so clicking lower sections on slower laptops never jumps selection to *Guided Tour*.
- **Build Chunk Splitting (`vite.config.ts`):** Split major static vendor libraries (`react`, `lucide-react`, `i18next`, `leaflet`) into dedicated Vite chunks to eliminate bundle size warnings.

## [0.6.6] - 2026-12-07

Feature, performance, and UX release introducing a configurable disk cache location and LRU size limit, 720 px grid thumbnail downscaling (~8–10× smaller caches), a configurable RAW+JPEG stack default master, additive `Ctrl/Cmd+Shift+Click` range selection, a Settings navigation sidebar with scroll-spy, live bilingual native menus, and Linux GTK menu & import-log fixes.

### Added & Improved
- **Configurable Disk Cache Location & Size Limit (PR #15 by @LoganNVegna, closes #47) (`cache_settings.rs`, `chunk_cache.rs`, `drives.rs`, `CacheSettingsCard.tsx`, `HelpArchive.tsx`):**
  - Move the local thumbnail/preview cache from the system drive to any fast internal drive (network drives/NAS are automatically blocked) with free-space verification.
  - Choose between **Move existing cache** (runs asynchronously in the background after restart while RapidReady stays usable) or **Start with an empty cache**.
  - Set a **Maximum Cache Size** (1–500 GB or Unlimited) with automatic LRU eviction (oldest large previews first, then oldest thumbnail chunks) and a 1-click **Clear cache** action (photos and sidecars remain 100% untouched).
  - Documented the new Disk Cache settings in the bilingual In-App Help (*Archive & Cache*).
- **720 px Grid Thumbnail Downscaling (#48) (`thumbnail/mod.rs`, `thumbnail/tests.rs`):** Grid thumbnails (`scale < 100`) are now consistently downscaled to `<= 720 px` based on actual pixel dimensions (not only payloads `> 1.5 MB`), shrinking disk/RAM cache size by ~8–10× and speeding up WebKitGTK compositing on Linux/NVIDIA, while preserving full sensor resolution in Loupe View and 100% Zoom (`scale >= 100`).
- **Configurable Default Master for RAW+JPEG Stacks (#59) (`settingsStore.ts`, `image.ts`, `SettingsView.tsx`, `GridThumbnailItem.tsx`, `FilmstripThumbnailItem.tsx`, `LoupeViewer.tsx`, `FullscreenViewer.tsx`, `LibraryCenter.tsx`):** Added *Settings → General → Default Preview for RAW+JPEG Stacks* (`RAW (Default)` vs. `JPEG / Derivative`) so Grid, Filmstrip, Inspector, Loupe View, and Fullscreen can default to developed subfolder derivatives or companion JPEGs, with a cyan grid badge and instant cycling via `J` in Loupe View.
- **Additive Range Selection with `Ctrl+Shift+Click` / `Cmd+Shift+Click` (PR #21 by @LoganNVegna) (`selection.ts`, `selection.test.ts`, `LibraryCenter.tsx`, `useLibraryShortcuts.ts`):** Added a path-based selection anchor that survives filtering and sorting, enabling `Ctrl/Cmd+Shift+Click` to add a contiguous range to the existing multi-selection.
- **Settings Navigation Sidebar & Help Search Polish (`SettingsNavSidebar.tsx`, `SettingsView.tsx`, `HelpModal.tsx`):** Added a sticky left-hand **Sections** table of contents with scroll-spy in *Settings* (including *Language*, *Disk Cache*, *Sidecars & RAW*, etc.), and updated In-App Help search to automatically switch to the first matching article as you type.

### Fixed
- **Linux `File → Quit` & Live Bilingual Native Menu (`menu.rs`, `lib.rs`, `App.tsx`):** Replaced `PredefinedMenuItem::quit` on Linux with an explicit `Quit` (`Ctrl+Q`) menu item that flushes open chunk-cache handles before exiting, and added live DE/EN localization for the native Tauri application menu across macOS, Windows, and Linux.
- **Import Log Auto-Scroll (thanks to @sebastian-xyz / #58) (`ImportExecuteStep.tsx`):** Constrained the import log container height and added automatic scrolling to the latest entry during large imports.
- **Cache & Platform Robustness (`drives.rs`, `chunk_cache.rs`):** Stripped Windows verbatim path prefixes (`\\?\`) in `mount_key` for drive free-space matching and isolated the Unix chunk-eviction unit test using `UF_IMMUTABLE` (`chflags`) on macOS and an atomic test hook on Linux.

## [0.6.5] - 2026-11-29

Feature, data-safety, and Linux release adding full Canon `.CR3` EXIF & capture date support, Loupe Click-to-Zoom & Keep Zoom Lock, collision-safe import planning, bounded RAM/disk preview caches, `.rrdata` corruption protection, complete EN/DE i18n parity, and `.deb`/`.rpm` Linux packaging alongside NVIDIA WebKitGTK auto-fix.

### Added & Improved
- **Canon `.CR3` Full EXIF & Capture Date Support (`cr3_exif.rs`, `metadata_resolver/mod.rs`, `date_resolver.rs`):** Added an ISOBMFF box extractor (`ftypcrx ` → `moov` → Canon `uuid` → `CMT1`/`CMT2`/`CMT4`) so modern Canon EOS R cameras (R5, R6/II/III, R7, R8, R10, R50, …) display full camera, lens, exposure, GPS, and capture date metadata with zero full-file reads on NAS.
- **Loupe View Click-to-Zoom & Keep Zoom Lock (#26) (`ZoomableImage.tsx`, `LoupeViewer.tsx`, `libraryUIStore.ts`):** Click-to-zoom now centers accurately on the clicked image point; added a persistent **Keep Zoom** toggle in the Loupe toolbar to preserve zoom level and pan position when stepping between photos.
- **Improved Archive Location & Temporary Folder UX (`LibraryLeftSidebar.tsx`, `libraryStore.ts`):** Clarified sidebar dropdown labels (*Add Archive Location…* / *Open Folder Temporarily…*), added a *Recently Opened* list, and added a 1-click *Save as Archive Location* action for temporary folders.
- **Import Folder Pattern Tokens (`{ext}`, `{type}`, `{camera}`) (#36) (`path_builder.rs`, `importer.rs`, `StructurePatternPicker.tsx`, `HelpImport.tsx`):** Fixed `{ext}` and `{camera}` tokens being created literally during import, added a dedicated `{type}` token (`RAW` / `JPG` / `VID` / fallback extension) alongside `{ext}` (uppercase file extension), and documented all tokens in the bilingual In-App Help.

### Data Safety, Cache & Performance (PR #40 by @sebastian-xyz)
- **Collision-Safe Import Planning (`importer.rs`, `date_resolver.rs`):** Prevents silent file overwrites on filename collisions (e.g. camera counter rollovers or multi-camera shoots) by assigning consistent `_1`/`_2` suffixes per source folder + stem group so `RAW + JPG` pairs stay paired and stackable; skips byte-identical already-present files and writes local wall-clock capture times accurately to destination `mtime`.
- **`.rrdata` Sidecar Corruption Guard (`culling.rs`):** Refuses to overwrite unreadable or corrupt `.rrdata` sidecars (e.g. interrupted NAS writes), protecting RapidRAW adjustments and masks from accidental loss.
- **Bounded RAM & Preview Caches (`chunk_cache.rs`, `thumbnail/`):** Replaced unbounded L1 RAM cache with a 2-pool byte-budgeted LRU (256 MB thumbnails + 384 MB full-size Loupe previews = 640 MB max); stopped duplicating local full-size JPEGs into disk `previews/`; added a 4 GB LRU budget with automatic pruning for disk `previews/`.

### Fixed
- **Case-Sensitive Volumes & Subfolder Stability (#27) (`libraryStore.ts`):** Preserved exact filesystem casing in `activeFolderPath` during window-focus reconciliation so subfolders on APFS Case-Sensitive, Linux, and NAS shares no longer disappear when switching windows.
- **EXIF Metadata Disappearing After ~1 Second (#34) (`archive.rs`, `libraryStore.ts`):** Prevented background archive chunks and delta reconciliations from overwriting already-loaded lazy EXIF fields with `null`.
- **Complete English / German i18n Sweep (#33) (audit #16 by @LoganNVegna):** Localized remaining hardcoded UI strings across modals, tooltips, error boundary, RAM cache indicators, export dialog, and GPS coordinate validation (`de`/`en` 100 % synced).

### Linux Improvements (PR #28 & #40 by @sebastian-xyz, #31)
- **NVIDIA / Wayland Blank-Window Auto-Fix (`main.rs`):** Automatically sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` at startup when an NVIDIA driver is detected (`/sys/module/nvidia` or `/proc/driver/nvidia/version`), while respecting explicit user overrides (`WEBKIT_DISABLE_DMABUF_RENDERER=0`).
- **AppImage Environment & RapidRAW Launch (#31) (`system_cmds.rs`):** Sanitizes `LD_LIBRARY_PATH` / `LD_PRELOAD` when spawning external apps from an AppImage, and expands Linux RapidRAW detection to cover `RapidRAW` (capitalized `.deb`), `/usr/bin/RapidRAW`, `/bin/RapidRAW`, and Flatpak (`io.github.CyberTimon.RapidRAW`).
- **Native Linux Mount & Fullscreen Polish (PR #28, PR #40):** Added `/proc/self/mountinfo` remote/FUSE mount detection (SMB/NFS/gvfs/kio-fuse/sshfs/rclone vs. local `ntfs-3g`), expanded critical-path deletion guardrails, hides the GTK menu bar in fullscreen, hides Lightroom on Linux, and added proper case-sensitive path handling on Linux.
- **Packaging & Docs (`PLATFORM_LINUX.md`):** Added `.deb` and `.rpm` Linux release packages alongside `AppImage`, and updated `PLATFORM_LINUX.md` with Fedora RPM Fusion codec notes, Debian 13 `rustup` guidance, and NVIDIA WebKitGTK auto-fix notes.

### Security & Maintenance
- Updated dependencies (`rusqlite` 0.41 / RUSTSEC-2026-0459, `url` 2.5.9 / RUSTSEC-2026-0592, `lru` 0.18.2, `tokio` 1.54.1, `vite` 7.3.8) and added 25+ new Rust unit tests across CR3 EXIF parsing, import path tokens, import collision safety, sidecar protection, and bounded caches.

## [0.6.4] - 2026-11-24

Distribution release introducing official **Linux AppImage** release builds alongside macOS and Windows.

### Added & Improved
- **Linux Release Packaging (`AppImage`):** RapidReady is now officially published for Linux as a standalone `AppImage` binary (currently AppImage only).

## [0.6.3] - 2026-11-20

Feature and polish release introducing an integrated interactive OpenStreetMap location preview, viewer, and editor with place search and multi-selection candidate pins, a new `Folder & Date` grid sort mode, experimental Linux support, RapidRAW 1.6.9+ `.rrdata` compatibility, universal RAW + derivative stacking suffixes/badges, and inspector/orientation stability fixes.

### Added & Improved
- **Interactive OpenStreetMap Location Preview, Viewer & Editor (`OsmMiniMap.tsx`, `MapPickerModal.tsx`, `InspectorGpsCard.tsx`, `tauri.conf.json`):**
  - **Separately Collapsible OSM Mini-Map:** Embedded 3×3 OpenStreetMap tile preview directly inside the Inspector GPS card with zoom controls (`4`–`17`), `280 ms` culling debounce, and an offline fallback state.
  - **Unified Internal Map Viewer & Location Editor (`leaflet`):** Click the mini-map to inspect locations in the internal viewer (with 1-click switch to Edit mode or external Google Maps / OpenStreetMap), or click the pencil icon to place/drag a custom accent pin.
  - **Smart Place Search & Instant Coordinate Bar:** Combined search input supporting OpenStreetMap place queries (Photon with Nominatim fallback) alongside instant 0 ms parsing of pasted Google/Apple Maps links and DMS/DD/DMM coordinates.
  - **Multi-Selection Candidate Pins:** When editing GPS on a multi-photo selection, existing coordinates across selected photos are grouped and displayed as clickable count-badge pins for effortless 1-click transfer.
  - **1-Click Copy Location & Busy Feedback:** Copy formatted coordinates directly from the Inspector GPS card, plus a saving overlay and context-aware crosshair/grabbing cursors in the map editor.
- **`Folder & Date` Grid Sort Mode (`libraryUIStore.ts`, `LibraryCenter.tsx`, `CullingToolbar.tsx`):**
  - Added `folder_date` sorting to group photos by folder tree path order and sort chronologically by capture date within each folder.
- **Experimental Linux Support (PR #14) (`PLATFORM_LINUX.md`, `tauri.conf.json`):**
  - Added experimental Linux build/runtime support and AppImage bundling configuration.
- **Updated In-App Help Documentation (`HelpMetadata.tsx`, `HelpModal.tsx`, `HelpShortcuts.tsx`):**
  - Expanded bilingual (DE & EN) Help sections for interactive geotagging, editorial metadata/rights, capture date honesty, and recent keyboard shortcuts (<kbd>↑</kbd>/<kbd>↓</kbd> folder switching, <kbd>Alt</kbd>+<kbd>S</kbd> stacking).

### Fixed
- **Universal RAW + Derivative Stacking & Format Badges (`LibraryCenter.tsx`):** Replaced rigid suffix word-list matching with universal separator-prefix matching (`-`, `_`, space, `.`, `(`) and displayed accurate derivative format badges (`PNG`, `TIF`, `HEIC`, `WEBP`, `AVIF`, `JPG`).
- **RapidRAW 1.6.9+ `.rrdata` Compatibility (`culling.rs`):** Added support for the native top-level `"flag"` field (`"pick"` / `"reject"` / `null`) and bidirectional `"user:"` tag prefixes with automatic sync migration.
- **Fullres & Embedded Preview Orientation Override (`lib.rs`, `jpeg_extract.rs`):** Ensured explicit sidecar `orientation = 1` overrides embedded `EXIF Orientation != 1` (e.g. `8`) in full-resolution JPEGs and extracted RAW previews.
- **External RAW Developer Console Isolation (`system_cmds.rs`):** Detached `stdin`/`stdout`/`stderr` (`Stdio::null()`) when spawning external RAW developers so child GPU/WGPU logs no longer flood RapidReady's terminal.
- **Inspector Preview & Date Sorting Consistency (`InspectorPreviewCard.tsx`, `LibraryInspector.tsx`, `archive.rs`, `date_resolver.rs`, `metadata_resolver/mod.rs`):** Eliminated preview height shifts across RAW/Video/JPG with compact bottom-right overlay badges and `scrollbar-gutter: stable`, resolved real EXIF dates during local archive scans, and aligned `fs_modified` to local time.

## [0.6.2] - 2026-11-09

Feature release introducing intelligent 1:N RAW + JPEG stacking with instant variant switching, non-destructive editorial metadata management and rights attribution in companion sidecars (`.rrdata` & `.xmp`), capture date honesty with 1-click archive relocation, an expandable navigation sidebar for improved onboarding, and subfolder grid sorting.

### Added & Improved
- **Intelligent RAW + JPEG Stacking & Loupe Variant Comparison (`LibraryCenter.tsx`, `GridThumbnailItem.tsx`, `LoupeViewer.tsx`, `ZoomableImage.tsx`):**
  - **Virtual 1:N Stacking Engine:** Automatically pairs mother RAW files with companion JPEGs in the same folder or direct subfolders (e.g. `./LR/`, `./Export/`, `./JPG/`) without altering physical directory structures or the underlying scan cache ($0\%$ CTSP overhead).
  - **Responsive Stack Badges:** Visual tile badges (`RAW + JPG`, `RAW + LR/JPG`, `RAW +N JPG`) dynamically truncate long subfolder names based on thumbnail width with full folder paths visible in hover tooltips.
  - **Zero-Latency Variant Comparison (`J` / `\`):** Seamlessly cycle between RAW and derivative JPEGs in Loupe View with guaranteed 1:1 sensor-zoom point and pan position preservation (`resetZoomKey`).
  - **Shared Culling & Smart Deletion:** Ratings, picks, rejects, color labels, and tags apply synchronously across stacked members, while deletion offers fine-grained choices (delete entire stack, RAW only, or derivatives only).
- **Non-Destructive Editorial Metadata & Rights Management (`culling.rs`, `culling_xmp.rs`, `InspectorEditorialCard.tsx`):**
  - **100% Non-Destructive Sidecar Persistence:** Atomically writes Artist (`artist`), Copyright (`copyright`), Usage Terms (`usage_terms`), Title (`title`), and Description (`description`) to companion `.rrdata` and Adobe `.xmp` sidecars without touching original media files.
  - **Inspector Editorial Card:** Dedicated collapsible card in the Library Inspector with an inline pencil editor and multi-photo batch assignment for fast editorial attribution.
  - **Global Master Metadata in Settings:** Configure default Artist, Copyright, and Usage Terms with dynamic `{year}` token resolution evaluated per photo capture date.
  - **Protected Import Step 2 Overrides:** Pre-populate editorial metadata or override shoot titles/descriptions and capture dates for analog scans directly during ingest, protected by amber warning badges and automatic toggle reset on source change.
- **Capture Date Honesty & 1-Click Archive Relocation (`date_resolver.rs`, `archive_cmds.rs`, `InspectorFileInfoCard.tsx`):**
  - **Priority Date Cascade:** Resolves effective capture dates via `effective_date = (date_override ?? original_date) + time_shift_seconds`.
  - **Inline Inspector Date Editor:** Adjust capture timestamps directly with time-shift controls (`+/- seconds`) or absolute date overrides.
  - **1-Click Folder Relocation:** If a date correction causes an image to mismatch its archive year/month folder structure, a single click moves the image and its companion sidecars to the correct date folder without altering file contents.
- **Improved Onboarding & Expandable Navigation Sidebar (`Sidebar.tsx`, `settingsStore.ts`, `tourSteps.ts`):**
  - **Expandable 152px Sidebar:** Navigation bar starts expanded by default with clear 1-word labels alongside icons (*Import*, *Bibliothek*, *Über*, *Hilfe*, *Einstellungen*) to help new users immediately distinguish core workspaces.
  - **Dedicated Footer Toggle:** Prominent toggle button at the bottom of the sidebar allows users to collapse to the 60px icon-only bar (or re-expand) with a single click.
  - **Tour Harmonization:** The guided onboarding tour automatically expands the sidebar upon launch.
- **Subfolder Grid Sorting & Loupe Folder Navigation (`archive.rs`, `CullingToolbar.tsx`, `useLibraryShortcuts.ts`):**
  - **Relative Subfolder Sorting:** Sorts archive grids by relative subfolders within dates.
  - **Loupe Folder Switching:** Navigate between neighboring archive folders directly in Loupe View via <kbd>↑</kbd> and <kbd>↓</kbd>.
- **Bugfixes & Maintenance:**
  - **Archive Location Removal Stability (`settingsStore.ts`, `DestinationSelector.tsx`):** Resolved Issue #10 by properly cleaning up active selection state when deleting archive locations.
  - **Clean Terminal Logs (`importer.rs`):** Eliminated verbose terminal debug output during file import execution.

## [0.6.1] - 2026-11-06

Maintenance and stability release resolving a critical macOS black-screen/freeze issue during Loupe View deletion, preventing unwanted folder tree scrolling during keyboard navigation, eliminating watcher ghost events, ensuring fail-safe React error recovery, and hardening post-import scan and badge state.

### Added & Improved
- **Fast Non-Blocking Trash Deletion on macOS (`system_cmds.rs`):**
  - Switched deletion engine on macOS from synchronous AppleScript Finder events (`DeleteMethod::Finder`) to Cocoa's native `NSFileManager.trashItemAtURL` (`DeleteMethod::NsFileManager`), moving files to Trash in milliseconds without spawning blocking `/usr/bin/osascript` processes.
  - Wrapped file and folder deletions in `tauri::async_runtime::spawn_blocking` to decouple filesystem and SQLite operations from Tokio worker threads, keeping image streaming (`rr-image://`) and UI events completely responsive.
  - Extended sidecar deletion to remove both `.rrdata` (`get_sidecar_path`) and `.xmp` (`find_existing_xmp_path`) companion files upon image deletion.
- **Fail-Safe React Error Boundary (`AppErrorBoundary.tsx`, `main.tsx`, `LibraryCenter.tsx`):**
  - Integrated a dedicated `<AppErrorBoundary>` around `<App />` and `<LoupeViewer />` to eliminate black-screen unmounts during unhandled runtime exceptions.
  - Displays a dark diagnostic card with stack trace and a 1-click **„Oberfläche wiederherstellen“** (Restore Interface) button that resets view mode to Grid, clears selections, and restores the UI without restarting the application.
- **Loupe View Deletion Stability & Index Clamping (`LoupeViewer.tsx`, `LibraryCenter.tsx`, `libraryStore.ts`):**
  - Resolved `TypeError: undefined is not an object (evaluating 'i[s-1].path')` in Loupe View's RAM cache warmup preloader and footer by strictly clamping index lookups (`idx0 = Math.min(activeImageIndex, displayedImages.length - 1)`) with per-element existence checks.
  - Introduced a derived, always-valid `safeActiveIndex` in `LibraryCenter.tsx` passed synchronously to `LibraryGrid`, `LoupeViewer`, `FullscreenViewer`, and keyboard shortcuts.
  - Updated `removeImages` in `libraryStore.ts` to shift `activeImageIndex` forward by the exact number of deleted preceding images (`deletedBeforeActive`), allowing `LibraryCenter`'s safeguard to smoothly follow surviving selections.
  - Added an automatic fallback to Grid View whenever all images in the active view are deleted.
- **Folder Tree & Keyboard Navigation Ergonomics (`useLibraryShortcuts.ts`, `LibraryLeftSidebar.tsx`):**
  - Added `e.preventDefault()` to all navigation shortcut handlers (<kbd>↑</kbd>, <kbd>↓</kbd>, <kbd>←</kbd>, <kbd>→</kbd>, <kbd>J</kbd>, <kbd>K</kbd>), preventing the browser from triggering unwanted default scrolling on the folder tree sidebar when it was previously clicked.
  - Removed disruptive `scrollIntoView` auto-scrolling from `TreeView` when navigating photos in the grid, keeping the tree view completely stable.
- **File Watcher Ghost Event Suppression (`archive_cmds.rs`):**
  - Guarded against ghost `sidecar-updated` events by verifying that both the sidecar and target image exist before emitting update events.
  - Filtered hidden system files (`.DS_Store`, AppleDouble `._*`) and verified file extensions before recording deleted paths to prevent non-archive files from being misidentified as deleted directories.
- **Post-Import & SSD Source Badge Hardening (`ImportExecuteStep.tsx`, `SourceDrivePicker.tsx`, `App.tsx`):**
  - Fixed false-positive removable media badge (`isRemovableSource`) on external SSD subfolders by strictly matching root mount paths against detected drives.
  - Guaranteed `scanState: 'idle'` and `isLoading: false` when navigating to the library or collections after import.
  - Prevented race conditions in `App.tsx` where delayed scan chunk buffers could revert an idle scan state back to scanning.
  - Hardened destructive confirmation modals (`dialogStore.ts`) to reset modal state before resolving asynchronous actions.

## [0.6.0] - 2026-11-05

Major architectural milestone release introducing universal **Adobe XMP (`.xmp`)** sidecar support with rock-solid coexistence alongside native RapidRAW sidecars (`.rrdata`), an `mtime`-based Single Source of Truth (SSoT) engine, non-destructive editing guarantees, a configurable external RAW developer launcher (RapidRAW, darktable, Adobe Lightroom Classic, System Default, or Custom Applications), lazy on-demand import duplicate detection for pre-existing archives, robust rendering and metadata parsing for reverse-layout Capture One DNGs, and archive deletion reconciliation.

### Added & Improved
- **Universal Adobe XMP (`.xmp`) & RapidRAW (`.rrdata`) Sidecar Architecture (`culling.rs`, `culling_xmp.rs`, `SidecarSettingsCard.tsx`):**
  - **Non-Destructive Read-Modify-Write Engine:** Atomically updates ratings, picks, rejects, color labels, tags, GPS coordinates, and orientations via temp-file write and rename (`.tmp -> rename`). Strictly preserves all foreign XML tags, attributes, and RAW development blocks (such as Lightroom `crs:*` parameters, darktable history stacks, and RapidRAW `adjustments`).
  - **Three Configurable Sidecar Modes:**
    - `RapidRAW Native (.rrdata)` *(Default)*: Writes native `.rrdata` with automatic fallback to `.xmp` if only an XMP exists.
    - `Dual-Sync (.rrdata + .xmp)` *(Hybrid)*: Writes changes synchronously to both `.rrdata` and `.xmp` for seamless transitions between RapidRAW, Lightroom, and darktable.
    - `Standard XMP (.xmp)`: Writes directly to `.xmp` (updating existing `.rrdata` if present) with read fallback to `.rrdata`.
  - **Filesystem `mtime` Single Source of Truth (SSoT):** When both `.rrdata` and `.xmp` exist for an image, RapidReady automatically resolves conflicts in favor of the file with the most recent modification timestamp (`mtime`).
  - **Dual XMP Naming Conventions:** Configurable in Settings between Adobe Standard `STD` (`<stem>.xmp`, e.g. `DSC001.xmp`) and darktable `DT` (`<file>.<ext>.xmp`, e.g. `DSC001.ARW.xmp`). Includes automatic `<file>.<ext>.xmp` collision protection whenever non-RAW files or companion JPEGs with the same stem exist in the directory.
  - **Full darktable Color Label & Hierarchical Tag Support:** Reads and writes darktable's native color labels (`<darktable:colorlabels>`) and hierarchical keywords (`<lr:hierarchicalSubject>`) bidirectionally.
  - **Inspector Sidecar Source Badges (`InspectorCullingCard.tsx`):** Compact header badges (`[ .rrdata ]`, `[ .xmp ]`, `[ .rrdata · .xmp ]`) with interactive tooltips identifying the authoritative SSoT source based on `mtime`.
  - **NAS-Safe Bulk Sidecar Sync with Pause / Resume / Cancel:** Background synchronization tool in Settings to reconcile existing archives (`20k+` files) between `.rrdata` and `.xmp` with a responsive progress indicator and thread-safe pause/resume/cancel controls (`ScanController`).
- **Configurable External RAW Developer Launcher (`system_cmds.rs`, `settingsStore.ts`, `SidecarSettingsCard.tsx`, `HelpRawDevelopers.tsx`):**
  - **Target Application Selector:** Choose between **RapidRAW** *(Default)*, **darktable**, **Adobe Lightroom Classic**, **System Default**, or a **Custom Application** (`.app` on macOS, `.exe` on Windows).
  - **Dynamic UI Labels & Shortcuts:** Context menus, toolbar popovers, import completion buttons, and shortcut references dynamically display the target app name and key combination (e.g. *„In darktable öffnen (Shift+R)“* vs. *„In RapidRAW öffnen (R)“*).
  - **Layout & Truncate Protection:** 5-column button grid in Settings with hover tooltips and dynamic explanation text. All UI labels and shortcut badges use text truncation and flex protection (`min-w-0 truncate` + `shrink-0`) to prevent long custom app names from obscuring shortcut badges.
  - **Dedicated In-App Help Chapter (`HelpRawDevelopers.tsx`):** New chapter in the Help modal covering end-to-end integration, recommended sidecar modes per tool, darktable `library.db` XMP refresh tips, and an explanation of darktable's default 1-star import behavior.
- **Lazy On-Demand Import-Index Backfill (`archive_catalog.rs`, `import_index.rs`, `scanner.rs`):**
  - **Zero-I/O Archive Duplicate Detection:** Photos already existing in a photo archive (e.g. imported prior to RapidReady) are automatically recognized as `already_imported = true` when scanning an SD card or source directory.
  - **100% CTSP Compliance:** Eliminates background disk hashing during library browsing. During source scanning, pre-filters files by exact byte size and lazily computes 64 KB head hashes only for matching candidates, caching results permanently in `import_index.db`.
- **Capture One & Reverse-Layout DNG Preview & EXIF Support (`thumbnail/`, `metadata_resolver/`):**
  - Added support for reverse TIFF layout DNGs where `IFD0` sits at the end of the file (e.g. exported from Capture One 23 Windows from Sony ILCE-6700).
  - Enabled Apple ImageIO RAW decoding fallback for uncompressed sensor CFA files lacking embedded JPEGs.
  - Filtered letterbox border artifacts in `thumb_rs` to prevent false 404 preview errors.
- **Archive Catalog Deletion Reconciliation (`archive_catalog.rs`, `archive.rs`):**
  - Added `removed_dirs` tracking to `ArchiveDeltaResult` and `reconcile_directory_files`.
  - Automatically identifies and purges externally deleted folders and orphaned photos upon folder refresh or archive delta sync, eliminating ghost folders in the directory tree.

## [0.5.4] - 2026-10-28

Major feature, format support, and user experience release introducing an integrated Fullscreen Presentation & Slideshow Mode with 2-layer hardware-accelerated crossfades and live culling; native Olympus and OM System RAW (`.ORF`) MakerNote preview extraction and Handheld High-Res Shot (HHHR) support (GitHub Issue #4); a real-time Inspector Live Histogram (<kbd>H</kbd>); a safe two-stage folder deletion workflow; configurable keyboard shortcut presets (Standard vs. Darktable); graceful video codec fallback handling; and comprehensive i18n toolbar polish.

### Added & Improved
- **Fullscreen Presentation & Integrated Slideshow Mode (`FullscreenViewer.tsx`, `libraryUIStore.ts`, `CullingToolbar.tsx`):**
  - **Zero-Lag Full Window Presentation Mode (<kbd>F</kbd>):** Dedicated distraction-free full window viewing unmounting sidebars and navigation while keeping `LibraryGrid` resident in the background DOM (`z-0 invisible pointer-events-none`) for 0 ms return transitions and 100% preserved scroll state.
  - **Integrated Slideshow Engine:** Automated photo playback with customizable intervals (2s, 3s, 5s, 10s), infinite playback loop toggle (`Repeat`), and auto-hiding floating glassmorphism HUD deck (auto-hides after 2.5s of inactivity, cursor hides automatically).
  - **Snappy 2-Layer Hardware-Accelerated Crossfades:** GPU-composited 350ms crossfade animations (`@keyframes crossfade-in`, `@keyframes crossfade-out` with `transform: translateZ(0)`) providing smooth dissolves without stutter or black dips. Seamlessly handles aspect-ratio mismatches (e.g. landscape-to-portrait) by smoothly fading outgoing wings into the black background. Toggleable via the HUD control deck (`Blend` icon) and persisted in `localStorage`.
  - **WebKit Memory Pre-Decoding:** Proactively pre-fetches and pre-decodes oncoming images directly in the browser's image pipeline alongside Rust chunk cache pre-warming, ensuring frame-1 instant transitions without decode latency.
  - **In-Slideshow Culling & Rating:** Full keyboard culling in presentation mode (<kbd>P</kbd> Pick, <kbd>X</kbd> Reject, <kbd>U</kbd> Neutral, <kbd>1</kbd>–<kbd>5</kbd> Star rating, <kbd>6</kbd>–<kbd>9</kbd> Color labels) with a 1.2s glassmorphic visual feedback badge.
  - **OS-Native Fullscreen Integration:** Dedicated HUD control and <kbd>Ctrl</kbd>+<kbd>Cmd</kbd>+<kbd>F</kbd> / <kbd>F11</kbd> support to toggle true operating system fullscreen.
  - **Toolbar 3-Way Mode Switch:** Unified Grid (<kbd>G</kbd>) / Loupe (<kbd>E</kbd>) / Full Window (<kbd>F</kbd>) toggle switch with localized tooltips across German and English (`viewGridTooltip`, `viewLoupeTooltip`, `viewFullWindowTooltip`).
- **Olympus & OM System RAW (`.ORF`) Support (GitHub Issue #4) (`header_parser.rs`, `date_resolver.rs`):**
  - **MakerNote Header Parsing:** Direct header-slice parsing of Olympus (`OLYMPUS\0II`) and OM System (`OM SYSTEM\0\0\0II`) MakerNotes under `ExifIFD` Tag `0x927C`.
  - **High-Resolution CameraSettings Extraction:** Reads Sub-IFD Tag `0x2020` for embedded preview JPEGs (up to 3200x2400) and Tag `0x0100` for thumbnail images.
  - **Handheld High-Res Shot (HHHR) Multi-Frame Support:** Traverses up to 16 chained sub-IFD structures to extract valid preview streams for 12-bit and 14-bit HHHR files (e.g. OM-1, OM-1 Mark II, E-M1 Mark III).
  - **MakerNote EXIF Date Fallback:** Extracts `DateTimeOriginal` from MakerNote when omitted from the root IFD0 header.
- **Inspector Live Histogram (`InspectorHistogramCard.tsx`, `InspectorCameraCard.tsx`):**
  - **Real-Time Photographic Histogram (<kbd>H</kbd>):** Fast client-side histogram calculation rendered directly inside the Library Inspector.
  - **Multi-Channel Inspection:** Selectable Combined RGB, individual Red, Green, Blue, or Luminance channel histograms.
  - **Linear & Logarithmic Scaling:** Toggleable logarithmic scale mode to easily detect shadow underexposure, highlight clipping, and tonal distribution.
- **Two-Stage Folder Deletion & Network Safety (`archive_cmds.rs`, `LibraryLeftSidebar.tsx`):**
  - **Safe Trash/Recycle Bin Workflow:** Deleting folders moves items to the OS Trash by default instead of permanently unlinking files.
  - **Non-Empty Folder Confirmation:** Prompts with a safety modal requiring explicit confirmation before deleting non-empty directories.
  - **NAS & Remote Share Warning:** Detects network mounts and automatically warns the user when the remote volume does not support Trash, requiring explicit permanent deletion confirmation.
- **Configurable Shortcut Presets (`settingsStore.ts`, `SettingsView.tsx`, `useLibraryShortcuts.ts`):**
  - Added user-selectable keyboard shortcut preset in Settings: Standard / Lightroom-style vs. Darktable-style.
  - Dynamically updates shortcut help popovers, in-app tooltips, and culling feedback badges (<kbd>P</kbd>/<kbd>X</kbd>/<kbd>U</kbd> vs. <kbd>P</kbd>/<kbd>R</kbd>,<kbd>X</kbd>/<kbd>U</kbd>; <kbd>R</kbd> vs. <kbd>Shift</kbd>+<kbd>R</kbd> for RapidRAW).
- **Graceful Video Fallback & Codec Compatibility (`FullscreenViewer.tsx`, `LoupeViewer.tsx`, `rr-image`):**
  - Routed all known video formats (`.mp4`, `.mov`, `.m4v`, `.avi`, `.wmv`, `.flv`, `.mkv`, `.webm`) through preview extraction.
  - Added an in-app fallback card with a 1-click "Open in external player" button when system codecs cannot decode a container.
  - Unified filmstrip icon (`Film`) across all video badges, inspector cards, and grid overlays.
- **UI & i18n Refinements:**
  - Corrected macOS shortcut text formatting in help dialogs.
  - Replaced legacy icons and unified active toggle button styling with RapidReady's accent theme (`text-accent bg-accent/20`).
  - Added missing localization strings for view mode tooltips in German and English.

## [0.5.3] - 2026-10-24

Feature, precision, and polish release introducing comprehensive technical EXIF inspection with intelligent camera make/model harmonization, 35mm equivalent focal length detection, lens specification fallbacks, and a collapsible extended details drawer; sub-second transfer rate precision for slow NAS/video archives (GitHub Issue #3); a dedicated "Archive, Scanning & High-Speed Cache" in-app guide; comprehensive i18n settings refinement; and major zero-logic codebase modularization across both Rust backend crates and React inspector components.

### Added & Improved
- **Comprehensive Technical EXIF Inspection & Collapsible Details Drawer (`metadata_resolver/`, `InspectorCameraCard.tsx`, `InspectorFileInfoCard.tsx`, `LoupeViewer.tsx`):**
  - **Intelligent Camera Make & Model Fusion (`combine_camera_make_and_model`):** Intelligently merges camera manufacturer (`Make`) and model tags (`Model`), strips corporate legal suffixes (`CORPORATION`, `IMAGING CORP.`, `COMPANY, LTD.`), harmonizes brand casing to photographic standard (`Sony`, `Fujifilm`, `Nikon`, `Canon`, `Olympus`, `Ricoh`, etc.), deduplicates redundant prefixes (e.g. `Canon` + `Canon EOS 6D` -> `Canon EOS 6D`), and preserves Apple device naming (`iPhone 13 Pro`).
  - **`LensSpecification` Fallback (Tag `0xA432`):** When `LensModel` is omitted by camera firmware, automatically decodes the 4 rational values `[min_fl, max_fl, min_ap, max_ap]` into standard focal length and aperture ranges (e.g. `24-70 mm f/2.8`).
  - **Extended Technical Standard EXIF Parameters:** Reads technical metadata directly from the already-parsed in-memory EXIF header with 0 ms additional I/O: exposure program (`exposure_program` with automatic exposure bracket detection `· Bracket`), metering mode (`metering_mode`), white balance (`white_balance` with light source mapping), flash status (`flash` with bitmask decoding for auto, fill, and red-eye modes), color space (`color_space` with interoperability index check), subject focus distance (`subject_distance`), digital zoom ratio (`digital_zoom`), body/lens serial numbers, software/firmware, and sub-second timestamps (`subsec_time`).
  - **35mm Equivalent Focal Length Indicator:** In `InspectorCameraCard.tsx`, automatically detects crop sensors and displays the 35mm equivalent focal length inline (e.g. `(10.4 mm · 28 mm KB)` in German, `(10.4 mm · 28 mm eq.)` in English), while keeping clean single-focal length notation for full-frame cameras.
  - **Collapsible "Extended Details" Drawer:** Integrated directly into `InspectorCameraCard.tsx` with persistent toggle state in `localStorage` (`cameraDetails_open`), displaying a compact monospace summary badge (`M · BKT · sRGB`) when collapsed, and an organized 2-column grid with smart hiding (zero empty rows) when expanded.
  - **Sub-Second Precision in File Info:** In `InspectorFileInfoCard.tsx`, appends sub-second capture fractions to the capture date tooltip (`title`).
  - **Loupe View EXIF Passthrough (`LoupeViewer.tsx`):** Replaced legacy partial metadata query with full technical EXIF resolution during Loupe view navigation, populating all inspector details without requiring a second IPC call when opening the inspector.
- **Accurate Sub-1.0 Photo/s Transfer Rates & Hardened Rolling Window (GitHub Issue #3) (`ArchiveScanBanner.tsx`):**
  - **Intelligent Decimal Rate Formatting (`formatPhotoRate`):** Rates $\ge 10$ display as whole numbers (`12 photos/s`), rates between $0.1$ and $10$ display with one decimal place (`1.4 photos/s`), and low rates $< 0.1$ display with two decimal places (`0.05 photos/s`), completely eliminating misleading `0 photos/s` or `0.0 photos/s` readouts on slow NAS network shares or large video files.
  - **Live Fallback Rate:** Uses `avgItemsPerSec` as an immediate fallback whenever the momentary rolling rate drops to 0 during long-running single-file transfers.
  - **Hardened Rolling Sample Window:** Preserves at least one older reference point with lower `done` count in `useSmoothedEta` even when single-file processing takes longer than 8 seconds, preventing sample buffer starvation.
  - **Faster Responsiveness:** Reduced sample history requirement from 1.5s to 0.8s for quicker live rate adjustments.
- **Dedicated In-App Documentation: "Archive, Scanning & High-Speed Cache" (`HelpArchive.tsx`, `HelpModal.tsx`):**
  - Added new bilingual documentation section explaining RapidReady's two-phase progressive discovery architecture (instant directory scanning vs. background SSD chunk caching for 60–120 FPS scrolling).
  - Clarified archive synchronization modes: folder refresh (<kbd>F5</kbd>), full delta sync (<kbd>Shift</kbd>+<kbd>F5</kbd>), and complete index/cache rebuilds.
  - Added dedicated NAS & network storage performance tips detailing zero-latency local caching.
- **i18n & User Experience Polish:**
  - **Settings Guided Tour Synchronization (`SettingsView.tsx`, `settings.json`, `onboarding.json`):** Unified `tour` and `settings` locale keys, fixing an issue where German fallback text appeared in the English settings view.
  - **Localized Video Poster Frame Indicator (`LoupeViewer.tsx`):** Replaced hardcoded text with localized `{t('inspector.videoPosterFrame')}` string.
  - **Safety & Shortcuts Translations:** Added macOS trash guidance to `HelpSafety.tsx` and polished German shortcut descriptions in `HelpShortcuts.tsx`.
  - **FeatureCard Badges (`HelpShared.tsx`, `HelpMetadata.tsx`):** Added optional `badge` property to `FeatureCard` and marked upcoming XMP sidecar synchronization with an amber "In Vorbereitung" / "Coming Soon" badge.

### Refactored & Code Quality (Pure Structural Splits — 100% Zero Logic Change)
- **Rust Backend Modularization (`rapidready-core`, `src-tauri`):**
  - Gliedered `thumbnail.rs` (3,345 lines) into `thumbnail/` module directory: `mod.rs`, `header_parser.rs`, `jpeg_extract.rs`, `imageio_ffi.rs`, `worker.rs`, and `tests.rs`.
  - Gliedered `metadata_resolver.rs` (1,127 lines) into `metadata_resolver/` module directory: `mod.rs`, `formatters.rs`, and `monochrome.rs`.
  - Gliedered `commands.rs` (1,974 lines) into `commands/` module directory: `mod.rs`, `import_cmds.rs`, `archive_cmds.rs`, `culling_cmds.rs`, `collection_cmds.rs`, and `system_cmds.rs`.
- **Frontend Inspector Modularization (`src/components/views/library/`):**
  - Gliedered `LibraryInspector.tsx` (1,400 lines) into lightweight orchestrator (249 lines) and dedicated sub-components under `inspector/`: `InspectorPreviewCard`, `InspectorCullingCard`, `InspectorTagsCard`, `InspectorFileInfoCard`, `InspectorCameraCard`, and `InspectorGpsCard`.

## [0.5.2] - 2026-10-18

Performance, stability, and polish release restoring blazing-fast speculative RAM pre-caching with live buffer indicators, synchronizing thumbnail and inspector orientations across all camera portrait orientations (GitHub Issue #2), providing edge-to-edge format-filling Loupe rendering, concurrency-governed full-resolution streaming, canonical volume path normalization, cross-platform Windows compilation hardening, and sanitized EXIF camera body metadata.

### Added & Restored
- **Cross-Platform & Windows Build Hardening (`metadata_resolver.rs`, `thumbnail.rs`, `lib.rs`):**
  - **RFC 3484 (`unsafe_extern_blocks`) Compliance:** Updated Win32 API extern block in `metadata_resolver.rs` to `unsafe extern "system"` and macOS bindings in `lib.rs` to `unsafe extern "C"`, ensuring error-free compilation on modern Rust toolchains on Windows.
  - **Unused Variables Elimination:** Scoped macOS-specific ImageIO variables in `thumbnail.rs` to `#[cfg(target_os = "macos")]`, eliminating compiler warnings across non-macOS platforms.
- **Viewport Scalability & Large-Display Grid Optimization (`lib.rs`, `thumbnail.rs`, `GridThumbnailItem.tsx`):**
  - **Scalable 256-Request Sequence Window:** In `lib.rs`, expanded the proven protocol handler lookahead cancellation window from 48 to 256. Prevents high-density grid viewports (e.g. 13x13 to 18x15 = 169–270 tiles) on large displays from prematurely aborting visible images with HTTP 499 while reliably dropping requests when the user scrolls past.
  - **Post-Semaphore Fast-Cache Re-check:** In `lib.rs`, requests re-check `get_cached_preview_jpeg_fast` immediately after acquiring a semaphore permit. If an image was already cached by a concurrent request or background worker during the wait, it is served instantly in 0ms without touching the NAS.
  - **Realtime Progress Tracking During Viewport Loading:** Implemented `wait_while_viewport_active_with_poll` in `thumbnail.rs`. While background workers yield decoding priority to interactive viewport requests, they now poll the active viewport cache every 200ms, immediately retiring items cached by `rr-image://` and firing `on_progress` live. The info dialog counter advances smoothly in real time instead of freezing.
  - **Resilient Grid Retry Backoff:** In `GridThumbnailItem.tsx`, increased retry attempts from 6 to 25 with a throttled backoff (`Math.min(1500, 350 * (retryCount + 1))`), ensuring heavy RAW folders on slow network shares never abandon visible tiles.
- **Prevent Global ChunkCache Wipe & Isolated Invalidation (`chunk_cache.rs`, `commands.rs`, `libraryStore.ts`):**
  - **Targeted Rebuild Invalidation:** Removed global `chunk_cache.clear_cache()` from `rebuild_archive_catalog`. Rebuilding a single catalog now targets exclusively that archive's cache keys via `remove_entries_for_keys`, completely protecting all other SSD and NAS archives from accidental cache eviction.
  - **Explicit Cache Reset Sync:** Hardened `clear_disk_cache` to execute `reset_all_fully_indexed_flags()` across `archive_meta`, ensuring catalog metadata stays 100% in sync whenever the user manually clears the disk cache.
  - **Cooperative Viewport Throttling in Delta-Sync:** In `sync_archive_delta`, added cooperative pauses (`wait_while_viewport_active`) every 64 directory entries, prioritizing visible Grid and Loupe thumbnail requests.
  - **De-prioritized Delta-Sync Launch:** Delayed background delta reconciliation on archive load by 2 seconds in `libraryStore.ts`, giving initial viewport tiles unrestricted SSD/network throughput.
  - **Grid Streaming Chunk Deduplication:** Hardened `appendImageChunk` in `libraryStore.ts` with identity-map deduplication, completely eliminating duplicate tiles during streaming scans.
  - **Legacy Black RAW Chunk Invalidation:** Added `is_legacy_black_raw_chunk` to automatically heal corrupt/all-black 544×720 fallback thumbnails on read, replacing them on-the-fly with authentic camera previews.
- **Speculative RAM Viewport Caching & Live Visual Buffer Indicators (`thumbnail.rs`, `LibraryGrid.tsx`, `LoupeViewer.tsx`):**
  - **L1 RAM Pre-Warming Architecture:** Introduced `is_thumbnail_ram_cached` in `thumbnail.rs` to clearly differentiate between the high-speed in-memory L1 LRU cache (`THUMBNAIL_CACHE`) and the persistent on-disk L2 chunk cache (`chunk_cache.rs`).
  - **Local SSD-to-RAM Streaming:** In `warm_thumbnail_cache_with_progress`, pre-cached thumbnails resident on SSD in the chunk cache are proactively and asynchronously streamed into L1 RAM in `< 0.5 ms` without any SMB/NAS network I/O, guaranteeing instant 60 FPS scrolling and zero-latency grid browsing.
  - **Grid View Lookahead Restored:** Removed the erroneous `isFullyIndexed` gate in `LibraryGrid.tsx`, re-enabling automatic lookahead preloading (+3 rows in scroll direction, 1 row behind) during 150 ms scroll-settle pauses for fully indexed archives.
  - **Live RAM Buffer Bubbles Restored:** Re-enabled floating dark-glassmorphism buffer count badges indicating cached thumbnails in RAM (`▲ top / ▼ bottom` in Grid View; `◀ left / ▶ right` in Loupe/Filmstrip View).
  - **Optimized Full-Res Loupe Warmup:** Restricted scale 100 Loupe warmup to the immediate next 1–2 photos in the culling direction, eliminating network bandwidth saturation when culling high-resolution RAW archives over NAS shares.

- **Older TIFF RAW Thumbnail Extraction (Canon Digic II / Olympus ORF) (`thumbnail.rs`):**
  - **16-Bit SHORT Compression Tag Parsing:** Resolved an issue where older camera firmwares (such as Canon EOS 350D / Digic II and early Olympus/TIFF models) left uninitialized stack memory in the upper 16 bits of TIFF Tag `0x0103` (`Compression`). Previously read as a 32-bit integer, this resulted in erroneous values (e.g. `4292804614` instead of `6`), causing the valid 1536×1024 JPEG preview in IFD0 to be discarded and rendering an empty tile in Grid View while Loupe View rendered correctly.
  - **In-Buffer Candidate Validation:** Ensured candidate thumbnail streams within the header slice are strictly verified to begin with standard JPEG markers (`FF D8`) and discard non-viewable Bayer sensor streams (SOF3 / `0xC3`).
  - **Full Compatibility:** Fix operates purely in the in-memory extraction pipeline with 100% backward compatibility for all existing archive catalogs and chunk caches.
- **Thumbnail & Inspector Orientation Synchronization (GitHub Issue #2) (`thumbnail.rs`):**
  - **Consistent Orientation Pipeline:** Resolved an issue where portrait photos with EXIF orientation 6 or 8 without manual `.rrdata` rotation sidecars diverged between Grid thumbnails (unrotated 0°) and the Inspector/Loupe view (rotated 90°).
  - **Slow-Path Metadata Preservation:** Ensured that on the slow thumbnail generation path, effective EXIF orientation is preserved and re-injected via `inject_orientation_into_jpeg` when downscaling large preview JPEGs (e.g. Canon CR2 5 MB previews).
  - **macOS ImageIO Direct-Store Orientation Injection:** Corrected macOS `extract_thumbnail_from_data` behavior by injecting effective orientation tags into downscaled thumbnails, ensuring perfect parity between Grid tiles, Filmstrip thumbnails, and Loupe view.
  - **Automated Regression Test:** Added `test_issue_2_thumb_and_inspector_orientation_consistency` to verify identical orientation output across Grid thumbnails and Inspector previews.
- **Edge-to-Edge Format-Filling Loupe Viewer (`ZoomableImage.tsx`):**
  - Updated non-zoomed photo viewport styling to `width: 100%`, `height: 100%` with `object-contain`, ensuring standard 3:2 camera photos properly utilize the full display viewport area without artificial letterboxing or vertical borders.
- **Canonical Volume Path Normalization (`archive_catalog.rs`, `lib.rs`):**
  - Hardened `normalize_canonical_path` on macOS to strip leading double slashes (`//Volumes/...`), preventing path mismatches between SQLite catalog lookup, chunk cache key hashing, and webview image protocol requests.
- **Full-Res Viewport Semaphore & Request Pruning (`lib.rs`):**
  - Added `FULLRES_SEMAPHORE` (2 concurrent permits) to prevent concurrent 30–50 MB RAW preview reads from saturating network sockets during rapid arrow key navigation.
  - Proactively discards stale requests in the protocol handler when requests fall >48 images behind the active viewport.
- **Camera Body & Lens Model Sanitization (`metadata_resolver.rs`):**
  - Added robust string sanitization for camera make, body model, and lens tags, stripping garbage control characters, unprintable ASCII bytes, stray quotes, and dangling punctuation.
- **Thumbnail Placeholder & Grid Polish (`GridThumbnailItem.tsx`, `FilmstripThumbnailItem.tsx`, `LibraryGrid.tsx`):**
  - Implemented `#161619` placeholder styling with smooth opacity fade-in transition and empty `alt=""` attributes.
  - Decoupled `setGridScrollTop` from synchronous `onScroll` into a 150 ms idle debounce, eliminating micro-stutters during high-speed trackpad scrolling.
- **Natural Top-to-Bottom Indexing Queue Order (`thumbnail.rs`):**
  - Sorted the background thumbnail queue so `.pop()` extracts items in natural top-to-bottom reading order, ensuring visible top rows are indexed first.
- **Progress Counter 100% Clamp (`ArchiveScanBanner.tsx`):**
  - Clamped the archive scanning percentage to `99%` until every file (including videos and complex media) is fully indexed, eliminating the confusing pause at 100% before completion.

## [0.5.1] - 2026-10-16

Maintenance and compatibility release adding native Fujifilm RAW (`.raf`) header parsing, a universal fallback safety net for all camera RAW formats (preventing blank grid tiles on exotic/proprietary containers), fast Panasonic Lumix (`.rw2`) and Olympus (`.orf`) tag support, and responsive UI layout fixes for the archive scanning progress banner.

### Fixed & Improved
- **Universal RAW Preview Fallback Safety Net (`thumbnail.rs`):**
  - **Two-Tier Preview Architecture:** In `get_preview_jpeg_with_orient_and_hints`, if fast header-slice extraction yields no preview (e.g. Sigma X3F `FOVb` container, deeply nested Olympus ORF preview, or rare exotic RAW variants), RapidReady automatically falls back to full-stream embedded JPEG scanning (`extract_largest_embedded_jpeg`), downscales the preview in-memory to 720px, and stores it in the local SQLite chunk cache.
  - **Zero Blank Tiles:** Ensures that 100% of camera RAW files across all supported manufacturers render sharp thumbnails in Grid View, even without bespoke container parsers.
  - **Fast-Path Camera Tags:** Added native single-read header extraction for Panasonic Lumix RW2 (`0x002E`/`0x002F` `JpgFromRaw`) and Olympus/OM System ORF (`0x0280` `PreviewImage` + `IIRO`/`IIRS` capture date magic in `date_resolver.rs`).
- **Fujifilm RAW (`.raf`) Grid Thumbnail Generation & Header Parsing (`thumbnail.rs`, `date_resolver.rs`, `metadata_resolver.rs`):**
  - **Native RAF Container Parsing:** Added dedicated header parser recognizing `FUJIFILMCCD-RAW ` magic and extracting the embedded JPEG preview offset (offset 84) and length (offset 88) directly from the directory table in a single request without requiring a slow 40 MB stream scan.
  - **Grid View Downscaling & Chunk Caching:** Integrates seamlessly into the in-memory downscaling pipeline: large ~5 MB preview JPEGs are resized in-memory to 720px in ~20 ms for compact chunk cache storage (~80–120 KB), while Loupe View and 100% Zoom strictly preserve the uncompressed full-sensor preview.
  - **Capture Date & Metadata Resolution:** Enabled native capture date resolution and full EXIF extraction (camera make, model, lens, exposure parameters) for Fujifilm RAF files directly from the embedded APP1 stream.
- **Archive Scan Banner Statistics Bubble Layout & Overflow (GitHub Issue #1) (`ArchiveScanBanner.tsx`):**
  - **Bubble Alignment:** Realigned the floating performance and throughput statistics card from centered (`left-1/2`) to `left-0` with arrow pointer at `ml-7`, ensuring the bubble expands into the visible center view rather than overflowing under the left folder tree pane on narrow windows.
  - **Container Width Clamping:** Constrained scan banner width to `max-w-full` instead of viewport-relative limits, preventing banner overflow beyond the center container boundaries.
  - **Interactive Hover Target Expansion:** Unified the phase pill badge, the `(?)` help icon, and the photo progress counter into an interactive hover trigger group, displaying the live performance statistics card when hovering over any of these elements in both scanning and paused states.
- **Archive Cache Status Indicator (`LibraryLeftSidebar.tsx`):** Added a subtle lightning icon (`Zap`) inside the active archive selector in the left tree sidebar indicating whether an archive is fully cached (100% offline-ready) or currently indexing in the background, complete with informative hover tooltips.

## [0.5.0] - 2026-10-14

Major milestone release introducing a persistent local disk cache inspired by Google Picasa and Adobe Lightroom (packaged binary chunk container cache with SQLite indexing for 60 FPS offline-first grid navigation across 100,000+ images), network-aware in-process header extraction for NAS/SMB storage, high-resolution Canon CR2 preview extraction with differentiated in-memory downscaling, zero-latency Loupe View viewport debouncing, and high-throughput Phase 2 I/O smoothing for fast NVMe SSDs.

### Added
- **Persistent Local Disk Cache (Chunk Container & SQLite Catalog Architecture - Phase 2.1 & 2.2):**
  - **Picasa-Inspired Binary Chunk Containers (`chunk_cache.rs`):** Thumbnails are packed sequentially into large 64 MB rolling binary blobs (`chunk_XXXX.bin`) stored on the local system NVMe (`~/Library/Caches/de.rapidready.app/` / `%LOCALAPPDATA%\RapidReady\Cache\`). Completely eliminates APFS/NTFS filesystem fragmentation, inode exhaustion, and random-read seek penalties across 100,000+ files.
  - **Single-Seek $O(1)$ Byte-Range Access:** Retrieving any cached thumbnail requires exactly one `lseek` + `read` system call, delivering sub-millisecond retrieval times.
  - **Relational SQLite Index (`archive_catalog.sqlite`):** Maps canonical paths, file sizes, mtimes, orientations, and scales to chunk offsets and byte counts with WAL mode for high-concurrency read/write throughput.
  - **100% Offline-First Browsing:** Once an archive is indexed, all grid scrolling, search, and preview browsing are served 100% from local NVMe storage at 60 FPS without touching remote NAS/SMB shares.
  - **Automatic Incremental Delta Sync (`reconcile_archive_delta`):** Background discovery scans detect added, modified (mtime/size change), or deleted files and update chunk entries incrementally without full re-indexing.
- **Canon CR2 High-Resolution Preview & Differentiated In-Memory Downscaling (`thumbnail.rs`):**
  - **Hardened TIFF Strip Parser:** Validates `Compression == 6 || 7` tags, safely discarding uncompressed raw Bayer sensor data (e.g. 860 KB IFD2 slice) and giant sensor streams (>8 MB).
  - **Extended 8 MB Preview Ceiling:** Successfully captures Canon CR2's full-sensor IFD0 preview (5472×3648, 2.5–5.5 MB) instead of falling back to the 160×120 micro-thumbnail.
  - **Differentiated In-Memory Downscaling:**
    - Previews $\le 1.5\,\text{MB}$ (Sony ARW 504 KB, Canon CR3 400 KB, Ricoh DNG 54 KB) are direct-stored with **0 ms CPU overhead**.
    - Previews $> 1.5\,\text{MB}$ (Canon CR2 full sensor) are downscaled in-memory via Apple ImageIO in ~20 ms to 720px thumbnails (~80–120 KB), keeping the local chunk cache compact (1 GB instead of 35 GB for 10,000 images) while keeping the grid razor-sharp.
    - Full sensor resolution is strictly preserved for Loupe View and 100% Zoom (`scale >= 100`).
- **Loupe View Viewport Debouncing & Network Request Cancellation (`LoupeViewer.tsx`, `ZoomableImage.tsx`):**
  - **100 ms Viewport Debouncing:** Rapid arrow navigation (`<--` / `-->`) or fast double-clicking immediately jumps the filmstrip selection and bottom counter (0 ms feedback) while debouncing the heavy central viewport, skipping intermediate frames over slow NAS shares.
  - **Proactive Request Abort:** Unmounting images instantly cuts in-flight network connections (`img.onload = null; img.src = ''; canceled = true;`), preventing queue congestion on network mounts.

### Changed & Improved
- **Phase 2 Throughput Smoothing & GUI Responsiveness (`chunk_cache.rs`, `thumbnail.rs`, `commands.rs`):**
  - **Removed Per-Thumbnail Disk Flushes:** Eliminated synchronous `fsync` after each individual 50 KB thumbnail write in `chunk_cache.rs`, deferring flushes to 64 MB chunk boundary rollover and leveraging the OS page cache for butter-smooth NVMe write performance.
  - **Paced IPC Event Delivery:** Replaced unthrottled burst reporting (`done % 10 == 0`) with a paced 150 ms (~6.6 Hz) reporting interval, completely eliminating React main-thread starvation and UI freezing on fast NVMe SSDs.
  - **Cooperative CPU Scheduling:** Worker threads yield execution (`std::thread::yield_now()`) to ensure interactive UI responsiveness during heavy background indexing.
  - **Accurate Live Transfer Rates:** Fixed speed calculation by transmitting true accumulated byte counters (`processed_bytes`), accurately displaying real MB/s throughput in the scan progress card.
- **Grid View Format Badge Contrast & Legibility (`LibraryGrid.tsx`, `LoupeViewer.tsx`):**
  - Refined background translucency and typography for format pills (`JPG`, `RAW`, `VID`), ensuring crisp, high-contrast readability against both light and dark photo backgrounds.

## [0.4.5] - 2026-10-07

Performance and stability release introducing speculative RAM viewport caching with live visual buffer bubbles, library-scoped virtual collections with RapidRAW parity and temporary location protection, comprehensive technical EXIF inspection in the Inspector, high-speed SSD scan throttling to eliminate event-loop starvation, and export compatibility for images with embedded HDR gain maps.

### Added
- **Speculative RAM Viewport Caching & Live Visual Buffer Indicators (`thumbnail.rs`, `LibraryGrid.tsx`, `LoupeViewer.tsx`):**
  - **Proactive Loupe Preloading:** Lookahead preloading of +1 to +5 images in the flip direction (and 1 image backwards buffer) directly in the Rust background thread (`spawn_blocking`). Prewarms Scale 2 (720px preview) and Full-Res Preview (scale 100) concurrently.
  - **Proactive Grid Preloading:** Lookahead preloading of +3 rows in scroll direction (and 1 row behind) during 150ms idle pauses.
  - **Live Buffer Count Badges:** Floating dark-glassmorphism count badges indicating cached thumbnails in RAM (`▲ top / ▼ bottom` in Grid view; `◀ left / ▶ right` in Loupe view).
  - **Zero-Latency Navigation Invalidation:** Atomic cancellation tokens (`WARMUP_TOKEN`) in Rust and frontend listeners immediately abort pending preloads when the user flips or scrolls, preserving 100% UI responsiveness.
- **Comprehensive Technical EXIF & Camera Metadata Hub (`metadata_resolver.rs`, `formatMetadata.ts`, `LibraryInspector.tsx`):**
  - Extended camera and exposure details card in the Inspector panel:
    - Clean shutter speed (e.g. `1/250s`, `2.5s`) and aperture (`f/2.8`) formatting with decimal rounding limits.
    - **Exposure Program:** Manual (M), Aperture Priority (Av/A), Shutter Priority (Tv/S), Program (P), Creative and Scene modes.
    - **Metering Mode:** Multi-segment / Evaluative Matrix, Center-Weighted Average, Spot, Partial.
    - **Flash State:** Fired vs. Did not fire, with fill flash and red-eye reduction detection.
    - **White Balance & Color Temperature:** Auto vs. Manual/Preset with Kelvin color temperature.
    - **35mm Equivalent Focal Length:** Sensor crop-factor conversion (`FocalLengthIn35mmFilm`).
    - **Subject / Focus Distance:** Distance to focal plane in meters.
    - **Color Space:** sRGB, Adobe RGB, Display P3, Uncalibrated.
    - **Exposure Compensation:** EV bias indicator (e.g. `+0.7 EV`).
    - **Camera & Lens Identity:** Unified camera make/model and optical lens specification display.
- **Library-Scoped Virtual Collections (Weg B) & Lifecycle Protection Dialog (`collections.rs`, `collectionsStore.ts`, `TempLocationCollectionsModal.tsx`):**
  - **Library-Scoped Sidebar Filtering:** Collections are now scoped to the active library root (`libraryRoot`), ensuring sidebar album lists strictly match the active library and eliminating empty collection views when switching between locations.
  - **RapidRAW Central Storage Interoperability:** Maintains full compatibility with RapidRAW's central `albums.json` via atomic Last-Write-Wins (LWW) synchronization.
  - **Temporary Location Protection Dialog:** Prompts users when navigating away from temporary locations containing curated collections, offering to save the folder as a permanent library location, discard temporary collections, or cancel the switch.

### Changed & Improved
- **High-Speed Archive Scan Throttling & Event-Loop Protection (`App.tsx`):**
  - Batched chunk ingestion during active directory scans: buffers incoming 100-file chunks and throttles store updates (max once every 200ms or 500 images) to eliminate JavaScript main-thread starvation and UI freezing on fast NVMe SSDs and APFS volumes.
  - Decoupled progress updates: the floating scan banner counter (`files_found` / transfer rate) updates continuously and smoothly while the grid updates in controlled batches.
  - Automatic flushing of remaining buffered images when scanning completes.
  - Restored 100% deterministic alphabetical path sorting in `LibraryCenter.tsx`.
- **UI Ergonomics & Splitter Handles (`App.css`, `LibraryView.tsx`):**
  - Expanded invisible hit-target grab zones for panel splitters and scroll handles, preventing cursor slipping and eliminating layout conflicts between scrollbars and resizers.
- **Collection Export GUI Polish (`ExportCollectionModal.tsx`):**
  - Refined layout and control alignment in the collection export dialog.

### Fixed
- **Collection Export HDR Gain Map Compatibility (`collection_export.rs`, `thumbnail.rs`):**
  - Resolved an export failure and image corruption issue for photos containing embedded HDR gain maps (Apple, Adobe, and Ultra HDR / ISO 21496-1 gain map metadata) in JPEG and RAW companion files.
- **Startup Modal Hierarchy & Z-Index Collision (`AboutModal.tsx`, `TourWelcomePrompt.tsx`):**
  - Prevented the About modal from blocking user interaction during startup, elevated modal z-index (`z-[9990]`), and guarded onboarding prompts against modal occlusion.
- **Scan Ingestion Cache Interference (`LibraryGrid.tsx`, `LoupeViewer.tsx`):**
  - Enforced strict state guards ensuring speculative thumbnail warmup is completely suspended while an archive scan is active (`scanning` or `connecting`).

## [0.4.0] - 2026-09-27

Major milestone release dropping the beta suffix! Introduces hardware-accelerated dual-view Focus Peaking powered by darktable's Difference-of-Gradients bandpass filter, Virtual Collections (Albums) with custom drag-and-drop sequencing and EXIF-injected export, automatic filesystem reconciliation for external editors (e.g., RapidRAW), instant background scan cancellation in the Rust core, format quick-selection pills in import preview, an interactive onboarding tour with an overhauled help system, and enhanced UI ergonomics.

### Added
- **Hardware-Accelerated Focus Peaking & Sharpness Inspection (`FocusPeakingOverlay.tsx`, `ZoomableImage.tsx`, `LibraryInspector.tsx`):**
  - **Dual-View Sharpness Inspection:** Instant Focus Peaking toggle (`F` key) available simultaneously in the 1:1 Loupe Viewer and the Inspector preview panel.
  - **darktable-Inspired Difference-of-Gradients Bandpass Filter:**
    - High-performance WebGL fragment shader implementation evaluating focus metrics across two spatial scales (close gradient at $\Delta = 1\text{px}$, far gradient at $\Delta = 2\text{px}$).
    - Distinguishes genuine optical micro-contrast from blurry macro-contrasts, reliably ignoring out-of-focus background bokeh, bright skylines, and high-contrast out-of-focus edges (e.g. tree branches against a bright sky).
    - Integrated $3\times3$ noise-floor threshold (`microRange < 0.012`) to eliminate false positives on high-ISO sensor grain.
  - **Customizable Signal Indicators:**
    - 4 vibrant peaking colors: Neon Green (`#00ff40`), Vivid Red (`#ff2a4b`), Electric Cyan (`#00e5ff`), and Bright Yellow (`#ffee00`).
    - 3 calibrated sensitivity presets: High (`0.020`), Normal (`0.040`), and Low (`0.070`).
    - Zero-latency GPU canvas synchronization during 120 FPS panning, zooming transitions, and minimap navigation.
- **Virtual Collections (Albums) & Custom Sequencing (`CollectionsTree.tsx`, `collectionsStore.ts`):**
  - **Hierarchical Virtual Collections:** Dedicated tree view in the left sidebar allowing flexible organization into albums and nested album folders without duplicating physical image assets on disk.
  - **Drag-and-Drop Manual Sequencing:** Intuitive re-ordering of photos within collections to establish custom narrative sequences independent of capture timestamp or filename.
  - **Import-Time Collection Assignment:** Ingested media can be assigned directly to an existing or newly created collection right inside the Import wizard.
- **Collection Export Engine with EXIF Injection (`ExportCollectionModal.tsx`, `export.rs`):**
  - Full-featured collection exporter supporting standard exports and sequential numerical renaming (e.g., `001_Project.jpg`, `002_Project.jpg`).
  - Automatic EXIF injection preserving capture dates, camera orientation, and culling metadata tags.
- **Native Background Import Scan Cancellation (`scanner.rs`, `commands.rs`):**
  - Dedicated `[ ✕ Cancel ]` button during storage scans with atomic cancellation tokens (`AtomicBool`) in the Rust backend.
  - Immediately aborts recursive directory traversal and releases hardware I/O handles without blocking the UI thread.
- **Format Filter Pills in Import Preview (`ImportPreviewStep.tsx`):**
  - Interactive format selection badges in Step 2 of the import wizard (`RAW`, `JPG`, `HEIC`, `Video`).
  - One-click filtering of mixed-media cards with real-time recalculation of selected image count and disk storage requirements.
- **Automatic Filesystem Reconciliation (`sync.rs`, `libraryStore.ts`):**
  - Proactive detection and background synchronization of folder and metadata modifications executed by external companion software (such as RapidRAW or external file managers).
- **"Entire Archive" Flat Overview (`LibraryLeftSidebar.tsx`):**
  - One-click toggle in the folder sidebar displaying all photos across all archive folders in a unified flat grid.
- **Interactive Onboarding Tour & Revamped Help System (`TourWelcomePrompt.tsx`, `HelpPopover.tsx`):**
  - Interactive visual walkthrough for new users explaining ingestion, culling flags, filmstrip controls, and inspector features.
  - Redesigned in-app help popover and shortcut cheatsheet reflecting all new keyboard bindings.

### Changed & Improved
- **Safety Separation for Collection Items:** Clear, differentiated action dialog when deleting images inside a collection: non-destructively *Remove from Collection* vs. permanently *Delete from Disk*.
- **Splitter Ergonomics:** Expanded invisible hover and grab zones (7px) for sidebar dividers, eliminating cursor slipping when resizing panels.
- **Grid Layout Stability:** Eliminated subpixel jitter and layout oscillation during dynamic sidebar resizing and window adjustment.

## [0.3.7-beta] - 2026-09-18

Major feature release introducing GEO Part 1 (universal geotagging & intelligent coordinate editor), folder management with native context menus and permanent deletion protection for network shares / NAS, native View menu navigation, live transfer rate throughput diagnostics, in-app update checks, and instant workspace cleanup scripts.

### Added
- **GEO Part 1 – Universal Geotagging & Intelligent GPS Editor (`LibraryInspector.tsx` & `geo.ts`):**
  - Robust multi-format client-side parser supporting direct paste of:
    - **Google Maps URLs** (standard search, place links, `@lat,lon,zoom`, `?q=`, `?ll=`).
    - **Apple Maps URLs** (`?ll=`, `?sll=`, `?q=`, `?coordinate=`).
    - **OpenStreetMap URLs** (`?mlat=...&mlon=...`, `#map=...`).
    - **Geo-URIs** (RFC 5870, with or without altitude).
    - **DMS (Degrees, Minutes, Seconds)** with photographic prime mark resilience (`′`, `″`, `’`, `”`, `´`, `\``, `''`), German `O` (Ost) and English `E`, decimal seconds with comma or dot, and prefix/suffix cardinal directions.
    - **DMM (Degrees, Decimal Minutes)** for marine and GPS handheld formats.
    - **Decimal Degrees (DD)** supporting dot notation, space separation, and European semicolon/comma notation (`48,137154; 11,575421`).
    - Real-time validity and range checks ($-90 \le \text{lat} \le +90$, $-180 \le \text{lon} \le +180$) with clear visual feedback.
  - Interactive Inspector Location Card:
    - Live parsing preview in green (`✓ 48° 08' 14" N, 11° 34' 32" E (48.137154°, 11.575421°)`).
    - Dedicated edit mode with pencil icon and `+ Add coordinates...`.
    - 1-click **"Remove GPS"** action: writes `"gps": null` to the `.rrdata` sidecar to non-destructively override and conceal camera EXIF coordinates (e.g. for privacy).
    - Batch application across all selected photos with visual indicator (*"Applies to X selected images"*).
    - Full keyboard workflow: `Enter` to save, `Escape` to cancel.
  - Rust Backend Persistence (`culling.rs`, `metadata_resolver.rs`, `commands.rs`):
    - Non-destructive atomic sidecar writing under `"gps": { "latitude": ..., "longitude": ..., "altitude": ... }` preserving all ratings, color labels, tags, and orientation.
    - Asynchronous batch IPC command `set_gps_batch` with per-file success metrics.
- **Destructive Operations Safety Hardening & Zero-Trust Backend (`commands.rs`, `LibraryLeftSidebar.tsx`, `LibraryCenter.tsx`):**
  - **Zero-Trust Backend Containment:** Implemented `is_strictly_inside_root` and `is_system_critical_path` in Rust backend. Deletions of folders or files must reside strictly inside the active archive root. Directory traversal (`..`), partial prefix matching, and deleting the archive root itself are rejected. System-critical paths (`/`, `/Users`, `/System`, `C:\`, `C:\Windows`, etc.) are protected by a hard blocklist.
  - **Backend Safety Override for Local Files:** Independent filesystem mount verification before any permanent deletion. If a deletion request specifies `to_trash: false` but targets local storage, a backend safety override forces `trash::delete()`. Permanent erasure is strictly restricted to verified network shares / NAS.
  - **Unified Safe-Focus Destructive Modal:** Replaced native OS dialogs (`ask()`) with custom `DestructiveConfirmModal` for all folder and file deletion operations (local and NAS). The **Cancel** button is auto-focused by default, preventing accidental Enter key confirmations.
  - **Robust Network Share / NAS Detection (`are_any_network_paths`):** Direct mount attribute inspection (AFP, SMB, NFS, CIFS on macOS/Linux; UNC and `DRIVE_REMOTE` on Windows) verifying both archive root and target paths to reliably trigger the permanent erasure warning alert.
  - **Scan-in-Progress Protection:** Folder deletions are blocked while an archive scan is running (`scanning`, `connecting`, `paused`) to prevent race conditions with background directory walkers.
  - **Partial Batch Failure Handling:** `delete_files` now returns a structured `DeleteFilesResult { deleted, failed }`, cleanly updating the library view for all deleted files while displaying toast warnings for any failed items without leaving ghost thumbnails.
- **Native Video Thumbnail Extraction & Format Badges (Media Pipeline Phase 1):**
  - Included video files (`.mp4`, `.mov`, `.m4v`, `.avi`) in archive scanning and library indexing.
  - Hardware-accelerated native keyframe extraction via OS video frameworks (QuickLook / `AVAssetImageGenerator` on macOS, Windows Shell / Media Foundation on Windows).
  - Clean format badges (`[MOV]`, `[MP4]`) in Grid, Filmstrip, and Inspector with video container metadata metrics.
- **Folder Management & Tree Context Menu (`LibraryLeftSidebar.tsx` & `FolderContextMenu.tsx`):**
  - Native-feeling right-click context menu on folder tree nodes in the library sidebar:
    - **"Im Finder anzeigen"** (macOS) / **"Im Explorer anzeigen"** (Windows).
    - **"Alle Unterordner aufklappen"** / **"Alle Unterordner einklappen"**.
    - **"Alle Bilder in diesem Ordner auswählen"**.
    - **"Nur verworfene Bilder (X) in diesem Ordner löschen..."** (quick culling purge).
    - **"Neuer Unterordner..."** (`mkdir`).
    - **"Ordner umbenennen..."** (renames folder and atomically updates index path mappings).
    - **"Ordner löschen..."** with protected archive root and destructive confirmation.
  - **Network Share / NAS Permanent Deletion Warning:**
    - Detects whether files reside on local storage (with OS Trash support) or on a network share / NAS (SMB, NFS, UNC).
    - Prominently displays an unmistakable red warning alert informing that NAS deletions cannot be moved to the Trash and will be permanently erased.
  - **Dynamic Folder Selection Indicator Bubbling:**
    - When collapsing any parent directory, the active photo indicator and camera badge smoothly bubble up to the nearest visible ancestor folder.
- **Multi-Selection Ergonomics (OS Parity for Cmd/Ctrl+Click):**
  - Achieved parity with macOS Finder and Windows File Explorer: `Cmd+Click` / `Ctrl+Click` on an already selected photo toggles it off cleanly without resetting the rest of the selection set.
  - Stable anchor tracking for subsequent `Shift+Click` range selections.
- **Live Transfer Rate Throughput Tooltip (`throughput.ts`):**
  - Real-time rolling-window calculation ($\Delta \text{bytes} / \Delta t$) during archive scanning and import transfer.
  - Hover tooltip over MB/GB badges displaying live transfer speed (`MB/s` / `GB/s`), network rate (`Mb/s` / `Gb/s`), peak session throughput, and ETA.
- **In-App Update Check & Native Menu Integration (`updateService.ts` & `UpdateNotificationModal.tsx`):**
  - Background startup check against GitHub Releases API with Content Security Policy network allowance.
  - Native menu item **"Check for Updates..."** in the macOS Application Menu (Apfelmenü) and Help Menu.
  - Two-tier settings switch: automatic checks and pre-release/beta notifications.
  - Strict SemVer comparison treating `x.y.z-beta-RCn` builds correctly as pre-releases of `x.y.z-beta` and `x.y.z`.
  - Clean notification modal with release notes link and 1-click download.
- **Native View Menu Navigation & Global Shortcuts:**
  - Added native "View" menu items:
    - `Import` (`Cmd+1` / `Ctrl+1`)
    - `Library` (`Cmd+2` / `Ctrl+2`)
    - `Settings` (`Cmd+,` / `Ctrl+,`)
    - `Toggle Fullscreen`
  - Global keyboard shortcuts and documentation in Help Modal (`HelpModal.tsx`).
- **Workspace Cleanup Scripts (`clean.sh` & `clean.bat`):**
  - Standalone scripts to instantly reclaim 15–25+ GB of Cargo debug build caches (`src-tauri/target/debug/deps`) in seconds with zero toolchain dependencies.
  - `npm run clean` shortcut in `package.json`.
  - Optional `--deep` / `--all` to clean `node_modules`.

### Changed & Improved
- **Toolchain Auto-Detection:**
  - `build-dmg.sh`, `dev.sh`, and `set-version.sh` automatically detect and load active `mise` environments for Node and Rust.
- **CSP Configuration (`tauri.conf.json`):**
  - Added `connect-src 'self' https://api.github.com;` to enable reliable in-app update checks without WebKit CSP blocking.

## [0.3.6-beta] - 2026-09-13

Feature and platform release introducing configurable GPS Map Provider selection, full modern raster format support (HEIC / HEIF / HIF), disconnected source media detection with automatic recovery in import preview, Windows UNC network share fixes for NAS archives, and complete open-source developer tooling.

### Added
- **Configurable GPS Map Provider (`SettingsView.tsx` & `LibraryInspector.tsx`):**
  - Instant photographic location viewing with 1-click external map opening via `@tauri-apps/plugin-opener`.
  - Configurable map provider in Settings: Google Maps in browser, OpenStreetMap in browser, or internal viewer placeholder.
  - Native EXIF parsing for `GPSLatitude`, `GPSLongitude`, and `GPSAltitude` with direction and reference resolution (`N/S`, `E/W`, `Above/Below Sea Level`).
  - Dual coordinate presentation: Photographic Degrees-Minutes-Seconds (DMS) and decimal degrees.
  - Non-destructive `.rrdata` sidecar override support (sidecar GPS coordinates take precedence over camera EXIF).
- **HEIC / HEIF / HIF & Modern Raster Formats:**
  - Full ingestion support for `.heic`, `.heif`, `.hif` (Sony & Canon 10-bit HDR), `.webp`, and `.avif` across scanner, archive indexer, commands, and fallback preview pipelines.
  - Automatic RAW+HIF / RAW+HEIC companion pairing in pre-import scan view.
  - Dynamic badges in Grid and Filmstrip reflecting active raster formats (`RAW+HIF`, `HEIC`, `HIF`, etc.).
  - Verified against mirrorless camera and smartphone test fixtures (30 unit tests passing).
- **Import Step 2 – Source Disconnection Detection & Recovery:**
  - Real-time background polling (`check_path_exists`, 1.2s interval) detects disconnected or unmounted SD cards and external drives.
  - Replaces preview tree with an informative disconnected warning card and direct `[ ← Back to Source Selection ]` return button.
  - Automatic reconnection: Re-inserting the card restores the preview tree seamlessly without losing selection state.
  - Synchronized navigation: Returning to step 1 while disconnected immediately resets stale paths and scan states cleanly.
- **Developer Documentation & Cross-Platform Tooling:**
  - Centralized in-repository technical documentation: [`docs/ROADMAP.md`](docs/ROADMAP.md), [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`docs/PLATFORM_MACOS.md`](docs/PLATFORM_MACOS.md), [`docs/PLATFORM_WINDOWS.md`](docs/PLATFORM_WINDOWS.md), and [`docs/PLATFORM_LINUX.md`](docs/PLATFORM_LINUX.md).
  - Added standardized [`CONTRIBUTING.md`](CONTRIBUTING.md) guide and Keep-a-Changelog compliant release tracking.
  - 1-click cross-platform developer launchers and packaging scripts in `scripts/` (`dev.bat`, `build-installer.bat`, `dev.sh`, `build-dmg.sh`) with detailed header documentation (Purpose, Explanation, and Usage) and `--no-bump` support.

### Fixed & Improved
- **Windows UNC Network Share Streaming (`lib.rs`):**
  - Resolved `rr-image://` custom protocol handling on Windows for UNC paths (e.g. `\\server\share\photos\...`).
  - Strips redundant leading slashes inserted by browser HTTP requests to ensure reliable thumbnail and preview extraction from NAS shares on Windows.
- **Windows NSIS Build Packaging (`build-installer.bat`):**
  - Automatically resolves Tauri's local NSIS compiler path (`%LOCALAPPDATA%\tauri\NSIS\Bin`) and system installations.
- **Build Number Control (`bump-build.js`):**
  - Added `--no-bump` CLI argument and `NO_BUMP=1` environment variable support to produce repeatable release and debug builds without incrementing the hexadecimal build number.

## [0.3.5-beta-RC1] - 2026-09-12

Major stabilization release featuring two-phase progressive NAS streaming with pause/resume controls, atomic sidecar persistence, large archive performance optimizations, and comprehensive QA audit fixes.

### Added
- **Two-Phase Progressive NAS Streaming:**
  - 300 ms debounced `ArchiveConnectingOverlay` for slow network shares and waking NAS drives.
  - Floating `ArchiveScanBanner` with live photo counter, accumulated MB, and active folder path.
  - True 0% CPU pause/resume via Rust `Condvar` and atomic `AtomicBool` cancellation flags.
  - Resumable scanning with fast-skip for previously indexed paths.
- **Data Integrity & Atomic Sidecars:**
  - Atomic writing of `.rrdata` sidecars using temporary files and atomic rename (`std::fs::rename`).
  - Removed arbitrary `max_depth(4)` directory traversal limit for deeply nested structures.
  - Concurrency scan-guard with monotonic `scan_id` preventing folder-switching race conditions.
- **Large Archive Scalability:**
  - $O(1)$ `imageIndexMap` in Zustand store eliminating linear path search bottlenecks for 50,000+ photo collections.
  - Throttled tree building (350 ms debouncing) and decoupling sidebar re-renders from culling actions.
- **Error Handling & Notifications:**
  - Network share disconnect detection in sidecar file watcher.
  - Non-blocking batch culling error reporting with detailed per-file failure metrics.
  - Global, non-intrusive toast notification system (`ToastContainer.tsx`).
- **Startup Preference & Window Geometry:**
  - Configurable startup view (Library by default, Import optional).
  - Enforced minimum grid width (`min-w-[400px]`) and window dimensions (1024×680) preventing panel collapse.

## [0.3.0-beta] - 2026-09-11

Major release introducing a native RAW full-resolution preview extractor, 1:1 sensor-pixel loupe zooming, a progressive import preview with full-screen lightbox inspection, multi-tier thumbnails, and minimal-scroll grid stability.

### Added
- **Native RAW Full-Resolution Extractor (`rapidready-core`):**
  - Direct bitstream extraction of high-resolution embedded JPEGs directly from RAW containers (Sony ARW, Canon CR2/CR3, Ricoh DNG, Nikon NEF, etc.) delivering pristine 20–60 MP sensor resolution in 12–19 ms.
  - Zero-cost EXIF orientation tag injection directly into the JPEG stream (0.001 ms) avoiding lossy re-encoding and preserving full sensor fidelity for rotated RAWs and JPEGs.
- **Pin-Sharp 1:1 Sensor-Pixel Loupe Zoom:**
  - True 1:1 sensor-pixel mapping in Loupe mode for critical focus and sharpness inspection, eliminating macOS QuickLook downscaling limits.
- **Multi-Tier Thumbnail Pipeline:**
  - `scale=0` (160×120 fast-path) exclusively for ultra-dense grids (15×14 tiles).
  - `scale=1` (256px) and `scale=2` (512px) for crisp rendering on high-DPI and Retina displays in grid, filmstrip, and inspectors.
- **Import Step 2 – Progressive Preview & Full-Screen Lightbox:**
  - Fast-path 512px preview rendering immediately in the file inspector, followed by automatic background arrival of full sensor resolution.
  - Full-screen lightbox modal for pre-import inspection with 1:1 pixel peeping (`Z`), smooth drag panning, interactive minimap, keyboard navigation (`←` / `→`), and direct culling (`Space`).
- **Import Destination Prominence:**
  - Added `DestinationInfoBar` in Step 2 displaying the active destination folder, free disk space warnings, and quick destination switching.

### Fixed & Improved
- **Grid Scroll Stability & Minimal-Scroll Algorithm:**
  - Preserved persistent DOM scroll state when switching between Loupe and Grid views.
  - Implemented an intelligent minimal-scroll algorithm keeping the selected photo visible with zero displacement if already in view, or scrolling by the minimum necessary rows upon navigation or container resize.
- **Ricoh GR DNG Thumbnail Quality:**
  - Implemented native embedded preview extraction (720×480 in < 0.2 ms) for DNG files lacking IFD1 thumbnails, eliminating blurred 16×16 generic macOS file icons.

## [0.2.1-beta] - 2026-09-09

Bugfix release ensuring strict EXIF capture date priority during import and eliminating thumbnail orientation inversions for RAW files.

### Changed & Fixed
- **EXIF-First Date Resolution & Tiered Streaming:**
  - Prioritized camera EXIF metadata (`DateTimeOriginal`, `DateTimeDigitized`) as the primary authority for capture dates during scanning and import.
  - Implemented multi-tiered header streaming for TIFF/RAW files (256 KB fast slice, 2 MB extended slice, full container fallback), eliminating 100% full-file buffering from slow SD cards and speeding up card scans by up to 500x.
  - Fixed an issue where files without dates in their filename (e.g. `004.ARW`) were erroneously assigned the filesystem copy timestamp and imported into today's folder.
  - Maintained filename date parsing as a secondary fallback for EXIF-less media (scans, screenshots).
- **RAW Thumbnail Isolation & Orientation Integrity:**
  - Eliminated companion JPEG redirection in thumbnail and preview generation; RAW files (`.ARW`, `.CR2`, etc.) are now strictly rendered from their own pristine embedded camera previews.
  - Fixed portrait RAW photos displaying upside-down (180° inverted) or in landscape when accompanied by third-party rotated or edited JPEGs (e.g. via Windows Photo Viewer).
  - Ensured RAW file EXIF orientation is authoritative and cannot be superseded by companion files.

## [0.2.0-beta] - 2026-09-08

Major feature release introducing Color Labels, Tag Management with live Autocomplete, modular Filter Bar dropdowns, enhanced Culling Toolbar ergonomics, and complete sidecar tag persistence.

### Added
- **Color Labels (Farblabels):**
  - 5 industry-standard color labels (Red, Yellow, Green, Blue, Purple) for enhanced visual sorting.
  - Dedicated numeric keyboard shortcuts: `6` (Red), `7` (Yellow), `8` (Green), `9` (Blue).
  - Dynamic multi-color palette popup in Culling Toolbar and permanent color picker in Inspector.
  - Color badge indicators rendered on thumbnails in both Grid and Filmstrip views.
  - Color label selection integrated into thumbnail right-click Context Menu.
- **Tag Management & Autocomplete:**
  - Keyword/tag management in Inspector with non-destructive `.rrdata` sidecar persistence.
  - Interactive suggestions dropdown with live filtering, folder usage frequency counts, and full keyboard navigation (`↓`, `↑`, `Enter`, `Esc`).
- **Consolidated Filter Bar:**
  - Modular dropdown menus for Ratings (`≥1★`–`≥5★`), Colors, and Tags with image frequency counters and active checkmarks.
  - Selected filters displayed as active accent pills with instant one-click reset (`✕`).
  - Completely orthogonal filtering: combine flags (Picks/Rejects), ratings, colors, and tags seamlessly.
- **Right-Aligned Share / Export Popover:**
  - Replaced bulky action buttons with a clean, right-aligned "Teilen" (Share) popover menu with responsive label collapse (`[ 📤 Teilen ▾ ]` on wide screens, compact icon `[ 📤 ]` on narrow widths).
  - Direct actions to edit in RapidRAW (`R`) or reveal in macOS Finder / Windows Explorer (`Cmd+Shift+F` / `Ctrl+Shift+F`).
- **Help & Shortcut Synchronization:**
  - Updated global help modal (`Cmd+/` / `F1`) and contextual info popovers with color labels, arrow navigation (`←` / `→`), `J` / `K` keys, and platform-specific Finder/Explorer actions.

### Changed & Fixed
- **Culling Toolbar Ergonomics:** Relocated the Delete Rejected button (`[ 🗑 (count) ]`) immediately adjacent to the `P / U / X` decision controls with live count indicator, preventing misclicks via confirmation modal.
- **Sidecar Tag Persistence & Deletion:** Fixed `.rrdata` sidecar writer in `rapidready-core` to ensure deleted tags are properly removed from sidecars on disk.
- **Non-Destructive EXIF & Orientation:** Preserved custom orientation and existing EXIF/adjustments across sidecar updates.

## [0.1.1-beta] - 2026-09-06

Windows port stabilization, thumbnail performance optimizations, and QA audit fixes.

### Added
- **Windows Installer:** Standalone NSIS installer package for Windows x64 (`currentUser`).
- **HTTP Cache Headers:** Added `Cache-Control: public, max-age=86400, immutable` to custom protocol image responses for instant reverse-scrolling from browser memory.
- **Graceful Window Launch:** Window is created initially hidden (`visible: false`) and smoothly revealed once the React UI is fully rendered, eliminating startup black screen.

### Changed & Fixed
- **Thumbnail Memory & Stability:** Reverted full-resolution image serving in thumbnail views; thumbnails are strictly downscaled 256x256 JPEGs via `thumb-rs` with in-memory LRU caching, preventing GPU and RAM exhaustion.
- **Orphan Request Cancellation:** In-flight thumbnail HTTP requests are aborted on unmount when scrolling past rows, preventing queue saturation and eliminating reverse-scrolling lag.
- **Scale Cascade Optimization (PERF-1):** Reduced trial scale cascade on Windows from `[10, 8, 4, 2]` to `[4, 2]`.
- **Cross-Platform Protocols (CLEAN-1):** Corrected fallback URL format to distinguish between Windows and macOS.
- **Path Normalization (CLEAN-2 & CLEAN-3):** Centralized duplicate `norm()` logic into `normalizePath` and guarded path-template slash normalization behind `#[cfg(target_os = "windows")]`.
- **Folder Tree & Virtual Collections:** Fixed Windows backslash path matching for the directory tree and "Letzter Import" collection.

## [0.1.0-beta] - 2026-09-05

Initial public beta release of RapidReady (MVP).

### Added
- **High-Performance RAW Engine:** Instant extraction of high-resolution embedded preview JPEGs from proprietary camera RAW formats (Canon CR2/CR3, Sony ARW, Nikon NEF, Adobe DNG, Olympus ORF, Fujifilm RAF, Panasonic RW2) without slow demosaicing.
- **SD Card & Media Auto-Detection:** Automatically detects connected SD cards and camera media with live hot-plug and unplug detection.
- **Smart Import & Organization:**
  - Customizable directory naming structures (by capture date, custom token templates, project name, or flat).
  - Saved Archive Locations with bookmarking, relinking, and in-place folder creation.
  - Import Profiles with instant creation (`Save as new...`), editing, and switching.
  - Duplicate detection based on SHA-256 and EXIF capture date to prevent re-importing already imported photos.
  - RAW + JPEG pairing detection with statistics.
- **Zero-Lag Library Viewer & Culling:**
  - Split-view folder browser with recursive directory scanning.
  - High-performance virtualized thumbnail grid.
  - Loupe view with fluid zoom, pan, and synchronized filmstrip.
  - One-touch culling flags (`Pick`, `Reject`, `Unflag`) with instant non-destructive sidecar file writing (`.rapidraw.json`).
- **RapidRaw Integration:** Direct launch of culled photos into [RapidRaw](https://www.getrapidraw.com/).
- **macOS Installer:** Guided `.dmg` disk image with custom background and drag-to-install `/Applications` link.
- **Bilingual Support:** Full English and German interfaces with automatic system language detection and manual override in Settings.
