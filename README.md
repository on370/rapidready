<div align="center">
  <img src="RapidReady-icon2r1-apple-1024.png" alt="RapidReady Logo" width="220" />
  
  <h1>RapidReady</h1>
  <p><strong>The blazingly fast companion app for RapidRAW and other RAW developers.</strong></p>
</div>

<br/>

## ⚡ What is RapidReady?

**RapidReady** is a lightning-fast, native desktop application designed to bridge the gap between camera media and your photo editing workflow. Built as the ultimate ingest and culling companion for **RapidRAW** (and designed to integrate seamlessly with other RAW developers via universal sidecars), it handles the heavy lifting of importing, organizing, and rating massive amounts of high-resolution RAW files with zero lag.

Even if you aren't heading into full RAW development right away, RapidReady is a complete, standalone high-speed tool in its own right: whether you're backing up memory cards, performing a lightning-fast cull across thousands of shots, or simply browsing massive photo archives without ever waiting for a rendering progress bar.

## 🚀 Key Features

- **Persistent Local Disk Cache & Offline Archive Detection (Picasa & Lightroom Architecture):** High-speed 64 MB rolling binary chunk containers (`chunk_XXXX.bin`) with single-seek $O(1)$ byte-range retrieval and SQLite indexing (`archive_catalog.sqlite`) on local NVMe storage provide 100% offline-first 60 FPS grid browsing across 100,000+ images with zero NAS seek overhead, automatic offline detection with a non-intrusive status banner/badge when external drives or NAS shares are disconnected, and automatic delta recovery on reconnect.
- **Blazing Fast RAW Engine & Universal Safety Net:** Powered by a custom Rust backend, RapidReady extracts embedded JPEGs from CR2, CR3, ARW, RAF, RW2, and other proprietary RAW formats instantly (< 2 ms) with an architectural universal fallback safety net guaranteeing 100% preview availability without blank tiles.
- **Network-Optimized Archive Thumbnailing & Configurable Disk Cache (NAS/SMB):** Single-request 256 KB header-slice extraction, 720 px grid downscaling, and zero-cost EXIF orientation injection bypass multi-megabyte RAW file transfers over network mounts for instant 15+ images/s cache generation. The local disk cache can be moved to any internal SSD and capped with an automatic LRU size limit (1–500 GB or Unlimited).
- **Speculative RAM Viewport Caching:** Proactive background preloading of neighboring thumbnails in Grid (+3 rows) and Loupe views (+5 images ahead) with floating visual buffer indicators (`▲/▼` and `◀/▶`) for instant, stutter-free navigation.
- **Fullscreen Presentation & Integrated Slideshow Mode:** Zero-lag distraction-free full window viewing (`F` key) with auto-hiding glassmorphic HUD, customizable playback intervals (2s, 3s, 5s, 10s), infinite loop playback, hardware-accelerated 2-layer crossfades (350ms), and in-slideshow keyboard culling/rating.
- **Hardware-Accelerated Focus Peaking:** Dual-view sharpness inspection (`Shift+F` key) in Loupe and Inspector preview powered by a darktable-inspired Difference-of-Gradients bandpass filter to verify focus on fine textures and eyes instantly.
- **AF Focus Point Overlay:** On-demand autofocus point, face, and eye overlay (`A` key) across Inspector preview, Loupe View, and Full-Window—supporting Sony (`.ARW`/JPEG), Canon (`.CR3`/`.CR2`), Nikon (`.NEF` Z-series & LiveView), Fujifilm (`.RAF`/JPEG), OM System / Olympus (`.ORF`), Panasonic / Lumix (`.RW2`), Ricoh / Pentax (`.DNG`/`.PEF` incl. GR III), plus XMP `mwg-rs:Regions` fallback, with automatic zoom/rotation tracking and crop-safe RAW+JPEG stack fallback.
- **Inspector Live Histogram:** Fast real-time photographic RGB and Luminance histogram (`H` key) with logarithmic and linear scaling modes to detect shadow clipping and blown highlights instantly.
- **Zero-Latency Culling, Compare View & Viewing:** Navigate through massive folders of high-resolution RAW files in real-time. Includes a Side-by-Side **Compare View** (`C` key, `2`-up & `2×2` layouts with synced 1:1 zoom/pan, Reference Pin, Swap, and filmstrip), **Culling Undo/Redo** (`⌘Z` / `⇧⌘Z` / `Ctrl+Y`, up to 100 steps), progressive wheel-zoom with double-click `Fit` reset, and instant sidecar synchronization.
- **Zero-Config EXIF Search Index, Quick Search (`⌘F` / `/`) & `Browse by`:** Compact toolbar search bar supporting AND-combined full-text search and structured prefixes (`camera:`, `lens:`, `iso:`, `tag:`/`kw:`, `type:`, `rating:`, `date:`/`taken:`), paired with a collapsible `Browse by` sidebar (cameras, lenses, file types, tags with counts) powered by a cooperative background SQLite EXIF index.
- **Advanced Culling & Organization:** One-touch flags (`Pick`, `Reject`, `Unflag`), star ratings (`1`-`5`), 5 color labels (`6`-`9`), and comma-separated bulk tag management with live autocomplete.
- **Virtual Collections (Albums), Direct Selection Export & Sequencing:** Hierarchical virtual albums without file duplication, custom drag-and-drop narrative sequencing, seamless RapidRAW album synchronization, and sequential photobook/web export with EXIF preservation — plus **Direct Selection Export** (`⇧⌘E`) without creating a collection first.
- **Comprehensive Technical EXIF Inspection:** Detailed exposure parameters (formatted shutter speed, aperture, ISO, exposure program, metering mode, flash state, white balance, 35mm equivalent focal length, subject distance, and color space).
- **Folder Tree Management & Safety:** Native right-click context menu (reveal in Finder/Explorer, expand/collapse subtrees, select all, purge rejected photos, create subfolder, rename, delete) with automatic network share (NAS) permanent deletion warnings.
- **GPS Geotagging & Interactive OpenStreetMap Integration:** Collapsible OpenStreetMap mini-map preview in the Inspector, unified internal Map Viewer & Location Editor (`leaflet`) with OSM place search (Photon/Nominatim), fault-tolerant coordinate and map link parsing (Google Maps, Apple Maps, OpenStreetMap, Geo URIs, DMS, DMM, European comma notation), multi-selection candidate pins, 1-click Copy Location, non-destructive `.rrdata`/`.xmp` sidecar overrides, batch assignment, altitude display, and external map links.
- **Multi-Level Orthogonal Filtering:** Modular filter dropdowns to slice archives by picks, minimum rating, color labels, and tags in real-time.
- **Smart Import Workflows, Second-Copy Backup & Duplicate Detection:** Define custom *Import Presets* and *Archive Locations*. Automatically rename files, create date-based or token-based subfolders (`{year}`, `{month}`, `{day}`, `{camera}`, `{type}`, `{ext}`), optionally mirror a **second backup copy** in the same single-read pass with strict fault isolation, verify copies from SD cards, and recognize existing archived photos instantly via zero-I/O lazy hash backfill.
- **Universal Sidecars (.xmp & .rrdata) & Multi-RAW Developer Integration:** Full support for industry-standard **Adobe XMP sidecars (`.xmp`)** alongside native RapidRAW sidecars (`.rrdata`). Features 3 configurable sidecar modes (`RapidRAW Native`, `Dual-Sync`, `Standard XMP`), automatic `mtime`-based Single Source of Truth resolution, non-destructive editing guarantees (preserving all Lightroom `crs:*` and darktable history stacks), and a configurable external RAW developer launcher (RapidRAW, darktable, Adobe Lightroom Classic, System Default, or Custom Apps via `R` / `Shift+R`).
- **Read-Only Embedded XMP Fallback:** Automatically reads existing ratings, flags, color labels, keywords (including hierarchical Lightroom tags), editorial metadata, and GPS embedded inside JPEG, TIFF/DNG/RAW, PNG, CR3/HEIC/AVIF/MP4, and WebP files when no sidecar exists—strictly read-only without ever modifying original files, with one-time background catalog indexing and seamless carry-over into sidecars on first edit.
- **RAW + JPEG Stacking & Seamless Variant Comparison:** Optional 1:N virtual stacking of RAWs with companion JPEGs (same folder or direct subfolders like `LR/JPG`, `Export/JPG`) into unified grid tiles with dynamic badge truncation and a configurable default master (`RAW` vs. `JPEG / Derivative`). Zero-latency variant cycling (`J` key) in Loupe View preserves 1:1 sensor-zoom point and pan position.
- **Editorial Metadata, Rights Management & Capture Date Honesty:** Full non-destructive metadata management via companion sidecars (`.rrdata` & `.xmp`). Features global master metadata presets in Settings, dynamic `{year}` copyright macros evaluated per image capture date, shoot-level title/description overrides during import, and an inline date editor in the Inspector with manual badges and 1-click archive folder relocation for date mismatches. See the [Metadata & Date Management Guide](docs/README_METADATA.md).
- **Multilingual (i18n):** Full native support for English and German interfaces.
- **Cross-Platform Foundation:** Built on [Tauri v2](https://v2.tauri.app/), [React](https://react.dev/), and [Rust](https://www.rust-lang.org/) for native OS performance on macOS (Apple Silicon & Intel *Community-tested*), Windows, and Linux (AppImage, `.deb`, `.rpm`) with a beautiful, modern UI.

## 📸 Supported Formats & Media

RapidReady is engineered for professional camera workflows, high-speed SD card ingestion, and massive photo archives:

### Currently Supported Formats
- **RAW Camera Formats:** Canon (`.cr2`, `.cr3`), Sony (`.arw`), Nikon (`.nef`, `.nrw`), Adobe/Leica/Ricoh (`.dng`), Fujifilm (`.raf`), Olympus/OM System (`.orf`), Panasonic Lumix (`.rw2`), Pentax (`.pef`), Hasselblad (`.3fr`), Sigma (`.x3f`).
- **Raster & Next-Gen Formats:** JPEG (`.jpg`, `.jpeg`), HEIF/HEIC (`.heic`, `.heif`, `.hif` with RAW+HIF pairing support), WebP (`.webp`), AVIF (`.avif`), PNG (`.png`), TIFF (`.tif`, `.tiff`).
- **Video Formats (Ingestion & Archive Browsing):** `.mp4`, `.mov`, `.m4v`, `.avi`, `.mkv`, `.webm`, `.flv`, `.wmv` (hardware thumbnail extraction, responsive video badges, poster frame previewing, and graceful external player fallback).

> [!TIP]
> **Roadmap & Upcoming Media Support:**  
> A dedicated **native video pipeline** (embedded playback with scrubber, AVCHD `.mts`/`.m2ts`, Canon Cinema RAW `.crm`, Nikon N-RAW `.nev`, runtime badges, and streaming via HTTP range requests) as well as **vintage and specialized RAW formats** (Leica `.rwl`, Hasselblad Studio `.fff`, Phase One `.iiq`, Canon `.crw`) and JPEG XL (`.jxl`) are actively planned on our [Technical Roadmap](docs/ROADMAP.md). 

### 🍏 Working with Apple Photos Libraries (macOS)

RapidReady operates directly on open filesystem directories, external SSDs, SD cards, and NAS shares with zero proprietary database lock-in. Because macOS Photos libraries (`.photoslibrary`) are sealed system packages (and often store full-resolution RAWs in iCloud rather than on local disk), direct in-place browsing is intentionally bypassed to safeguard library integrity.

To cull and organize images managed by Apple Photos:
1. In the macOS **Photos** app, select the desired photos or RAW files.
2. Choose **File → Export → Export Unmodified Original...** (`Shift + Cmd + E`) and select a destination folder.
3. Open or import that folder in **RapidReady** for instant, zero-latency culling, rating, and sidecar synchronization.

## 🛠️ Technology Stack

- **Backend:** Rust (Tauri v2)
- **Frontend:** React 19, TypeScript, Tailwind CSS, Zustand, i18next
- **Media Decoding:** Custom Rust image & thumbnail decoders (`thumb_rs`, `exif`, `kamadak-exif`)
- **Database & Cache Engine:** SQLite (`archive_catalog.sqlite`) with WAL mode & packed binary chunk containers (`chunk_cache.rs`) for offline-first thumbnail/preview indexing

## 📥 Download & Installation

### Windows (x64)
1. Download the latest installer (`RapidReady_<version>_x64-setup.exe`) from the **[Releases](https://github.com/on370/rapidready/releases)** page.
2. Run the setup file to install RapidReady for your current user (no admin privileges required).
3. Launch **RapidReady** from your Start Menu or Desktop shortcut.

> [!NOTE]
> **Windows SmartScreen Note:**  
> As RapidReady is an open-source project without an expensive commercial code-signing certificate, Windows SmartScreen may show a prompt (*"Windows protected your PC"*). Click **More info** and then **Run anyway** to proceed with installation.

### macOS (Apple Silicon / Intel)
1. Download the `.dmg` installer from the **[Releases](https://github.com/on370/rapidready/releases)** page:
   - **Apple Silicon:** `RapidReady_<version>_aarch64.dmg`
   - **Intel Mac *(Community-tested)*:** `RapidReady_<version>_x64.dmg`
2. Open the `.dmg` file and drag **RapidReady** into your **Applications** folder.

> [!NOTE]
> **macOS Gatekeeper Note:**  
> Since RapidReady is an open-source project without a paid Apple Developer certificate, macOS may show a warning when opening the app for the first time (*"RapidReady cannot be opened because it is from an unidentified developer"*).
>
> To resolve this, simply run this command once in your Terminal to remove the quarantine flag:
> ```bash
> xattr -cr /Applications/RapidReady.app
> ```
> *Alternatively: Right-click (or Control-click) `RapidReady.app` in your Applications folder, select **Open**, and click **Open** in the dialog.*

### Linux (AppImage / `.deb` / `.rpm`)
- **AppImage (Universal):**
  1. Download `RapidReady_<version>_amd64.AppImage` from the **[Releases](https://github.com/on370/rapidready/releases)** page.
  2. Make the file executable and run it:
     ```bash
     chmod +x RapidReady_*.AppImage
     ./RapidReady_*.AppImage
     ```
- **Debian / Ubuntu (`.deb`):**
  ```bash
  sudo apt install ./RapidReady_<version>_amd64.deb
  ```
- **Fedora / openSUSE (`.rpm`):**
  ```bash
  sudo dnf install ./RapidReady-<version>-1.x86_64.rpm
  ```

## 💻 Development & Building from Source

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+ or v20+)
- [Rust](https://www.rust-lang.org/tools/install) (stable toolchain)
- **Windows additional requirement:**
  - [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) (e.g. Visual Studio 2022 Community with "Desktop development with C++")
  - [WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (pre-installed on Windows 10/11)

### Development

1. Clone the repository:
   ```bash
   git clone https://github.com/on370/rapidready.git
   cd rapidready
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server (starts Vite dev server and native Tauri window):
   ```bash
   npm run tauri dev
   ```

### Building Release Installers

To build the production binary and release installer for your current platform:
```bash
npm run tauri build
```
- **On Windows:** Produces an NSIS installer: `src-tauri/target/release/bundle/nsis/RapidReady_<version>_x64-setup.exe`
- **On macOS:** Produces a `.dmg` disk image: `src-tauri/target/release/bundle/dmg/RapidReady_<version>_<arch>.dmg`

## 🤝 Contributing

Contributions, feature requests, and bug reports are warmly welcome! Please check out our [Contributing Guide](CONTRIBUTING.md) and [Architecture Documentation](docs/ARCHITECTURE.md) to get started with setup and development guidelines.

## 📋 Changelog

See [CHANGELOG.md](CHANGELOG.md) for a detailed history of changes and releases.

## 📬 Contact

- **Website:** [https://rapidready.de/](https://rapidready.de/)

## 📝 License
MIT License. Created by Ole N
