import { create } from 'zustand';
import { invoke } from '@tauri-apps/api/core';
import { normalizePath, normalizeSlash, foldPathCase } from '../utils/image';
import { useLibraryUIStore } from './libraryUIStore';
import { useSettingsStore } from './settingsStore';
import { useToastStore } from './toastStore';
import { useUndoStore } from './undoStore';
import i18n from '../i18n';

let hasRestoredInitialFolder = false;
let hasRestoredInitialViewMode = false;

function resolveRestoredFolderPath(
  rootPath: string,
  images: LibraryImage[],
  discoveredFolders: Set<string>
): string | null {
  if (hasRestoredInitialFolder) return null;
  hasRestoredInitialFolder = true;

  const { rememberLastFolder, lastActiveFolder } = useSettingsStore.getState();
  if (!rememberLastFolder || !lastActiveFolder) return null;
  if (normalizePath(lastActiveFolder.rootPath) !== normalizePath(rootPath)) return null;

  const targetNorm = normalizePath(lastActiveFolder.folderPath);
  if (!targetNorm || targetNorm === normalizePath(rootPath)) return null;

  for (const folder of discoveredFolders) {
    if (normalizePath(folder) === targetNorm) {
      return folder;
    }
  }
  for (const img of images) {
    const slash = img.path.replace(/\\/g, '/');
    const lastIdx = slash.lastIndexOf('/');
    if (lastIdx > 0) {
      const parent = slash.slice(0, lastIdx);
      if (normalizePath(parent) === targetNorm) {
        return parent;
      }
    }
  }
  return null;
}

function restoreInitialViewModeIfNeeded(
  hasImages: boolean,
  preferredViewMode: 'grid' | 'calendar' | 'loupe' | 'fullscreen' | null
) {
  if (hasRestoredInitialViewMode) return;
  hasRestoredInitialViewMode = true;
  if (preferredViewMode && preferredViewMode !== 'grid' && hasImages) {
    useLibraryUIStore.getState().setViewMode(preferredViewMode);
  }
}

export interface CullingState {
  flag: number | null; // 1 = Pick, -1 = Reject, null = Unrated
  rating: number; // 0-5
  color: string | null;
  tags: string[];
  orientation?: number | null;
  sidecar_source?: 'rrdata' | 'xmp' | 'both_rrdata' | 'both_xmp' | 'embedded_xmp' | null;
  date_override?: string | null;
  time_shift_seconds?: number | null;
  artist?: string | null;
  copyright?: string | null;
  usage_terms?: string | null;
  title?: string | null;
  description?: string | null;
}

export interface LibraryImage {
  path: string;
  name: string;
  size: number;
  mtime?: number | null;
  date: string | null;
  date_modified?: string | null;
  width?: number | null;
  height?: number | null;
  exposure_bias?: string | null;
  focal_length?: string | null;
  camera: string | null;
  lens: string | null;
  iso: string | null;
  aperture: string | null;
  shutter: string | null;
  culling: CullingState;
  is_raw?: boolean;
  is_video?: boolean;
  is_monochrome_sensor?: boolean;
  is_monochrome_preview?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  altitude?: number | null;
  focal_length_35mm?: string | null;
  exposure_program?: string | null;
  metering_mode?: string | null;
  white_balance?: string | null;
  flash?: string | null;
  color_space?: string | null;
  subject_distance?: string | null;
  digital_zoom?: string | null;
  software?: string | null;
  body_serial?: string | null;
  lens_serial?: string | null;
  subsec_time?: string | null;
  original_date?: string | null;
  date_override?: string | null;
  time_shift_seconds?: number | null;
  artist?: string | null;
  copyright?: string | null;
  usage_terms?: string | null;
  title?: string | null;
  description?: string | null;
  exif_artist?: string | null;
  exif_copyright?: string | null;
  exif_description?: string | null;
  stackMembers?: LibraryImage[]; // Alle Bilder des Stapels (Index 0 = RAW/Primärbild, danach JPEGs)
  stackSubfolderLabels?: string[]; // z. B. ['JPG'] oder ['JPG', 'LR/JPG'] für das Kachel-Badge
}

export interface ArchiveScanProgress {
  scan_id?: number;
  files_found: number;
  total_bytes: number;
  current_dir: string;
  is_paused: boolean;
  is_cancelled: boolean;
  is_complete: boolean;
  phase?: 'discovering' | 'thumbnailing' | 'syncing' | string;
  total_files?: number;
}

export interface ArchiveChunkPayload {
  scan_id?: number;
  files: LibraryImage[];
  directories?: string[];
}

const PRESERVED_METADATA_FIELDS: ReadonlyArray<keyof LibraryImage> = [
  'camera', 'lens', 'iso', 'aperture', 'shutter', 'focal_length', 'exposure_bias',
  'width', 'height', 'latitude', 'longitude', 'altitude', 'date_modified',
  'original_date', 'date_override', 'time_shift_seconds', 'artist', 'copyright',
  'usage_terms', 'title', 'description', 'exif_artist', 'exif_copyright', 'exif_description',
];

function mergeImagePreservingMetadata(existing: LibraryImage, incoming: LibraryImage): LibraryImage {
  const merged: LibraryImage = { ...existing, ...incoming };
  const mergedRecord = merged as unknown as Record<string, unknown>;
  const existingRecord = existing as unknown as Record<string, unknown>;
  const incomingRecord = incoming as unknown as Record<string, unknown>;
  for (const field of PRESERVED_METADATA_FIELDS) {
    if (incomingRecord[field] == null && existingRecord[field] != null) {
      mergedRecord[field] = existingRecord[field];
    }
  }
  return merged;
}

function resolveRealFolderPath(
  path: string,
  state: { rootPath: string | null; discoveredFolders: Set<string>; images: LibraryImage[] }
): string {
  const norm = normalizePath(path);
  if (state.rootPath && normalizePath(state.rootPath) === norm) {
    return normalizeSlash(state.rootPath);
  }
  for (const d of state.discoveredFolders) {
    if (normalizePath(d) === norm) {
      return normalizeSlash(d);
    }
  }
  for (const img of state.images) {
    const normImg = normalizeSlash(img.path);
    const lastSlash = normImg.lastIndexOf('/');
    if (lastSlash > 0) {
      const dir = normImg.substring(0, lastSlash);
      if (normalizePath(dir) === norm) {
        return dir;
      }
    }
  }
  return normalizeSlash(path);
}

interface LibraryStore {
  images: LibraryImage[];
  imageIndexMap: Map<string, number>;
  rootPath: string | null;
  setRootPath: (path: string | null) => void;
  setImages: (images: LibraryImage[]) => void;
  
  activeImageIndex: number;
  activeDisplayedImage: LibraryImage | null;
  setActiveDisplayedImage: (img: LibraryImage | null) => void;
  activeFolderPath: string | null;
  selectedFolderPaths: Set<string>;
  discoveredFolders: Set<string>;
  stagedDeleteFolderPaths: Set<string>;
  setActiveFolderPath: (path: string | null) => void;
  setSelectedFolderPaths: (paths: Set<string>, primaryPath?: string | null) => void;
  addDiscoveredFolders: (folders: string[]) => void;
  removeFolder: (folderPath: string) => void;
  stageFoldersForDeletion: (folderPaths: string[]) => void;
  unstageFoldersForDeletion: (folderPaths: string[]) => void;
  clearStagedDeleteFolders: () => void;
  setActiveImageIndex: (index: number) => void;
  renameFolderPath: (oldPath: string, newPath: string) => void;

  selectedPaths: Set<string>;
  setSelectedPaths: (paths: Set<string>) => void;
  toggleSelectedPath: (path: string) => void;
  /** Range-selection anchor (last photo picked without Shift), tracked by path. */
  selectionAnchorPath: string | null;
  setSelectionAnchorPath: (path: string | null) => void;
  selectAll: (displayedImages: LibraryImage[]) => void;
  selectAllInFolder: (folderPath: string, allFolderPaths?: string[]) => void;
  selectAllInFolders: (topPaths: string[], allFolderPaths: string[]) => void;
  pendingSelectAll: boolean;
  setPendingSelectAll: (val: boolean) => void;
  clearSelection: () => void;
  updateBatchCullingState: (paths: string[], partialState: Partial<CullingState>) => void;
  updateBatchGps: (
    paths: string[],
    coords: { latitude: number | null; longitude: number | null; altitude?: number | null }
  ) => void;
  updateImageCullings: (items: Array<{ path: string; culling: CullingState }>) => void;
  
  viewMode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen';
  setViewMode: (mode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen') => void;
  
  filterMode: string;
  setFilterMode: (mode: string) => void;
  selectedRatingFilter: number | null;
  setSelectedRatingFilter: (rating: number | null) => void;
  selectedColorFilter: string | null;
  setSelectedColorFilter: (color: string | null) => void;
  selectedTagFilter: string | null;
  setSelectedTagFilter: (tag: string | null) => void;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  
  autoAdvance: boolean;
  setAutoAdvance: (val: boolean) => void;
  
  updateCullingState: (index: number, partialState: Partial<CullingState>) => void;
  updateImageCullingByPath: (path: string, culling: CullingState) => void;
  cullingVersion: number;
  invertScrollZoom: boolean;
  setInvertScrollZoom: (b: boolean) => void;
  
  isLoading: boolean;
  setIsLoading: (loading: boolean) => void;
  activeScanId: number | null;
  scanState: 'idle' | 'connecting' | 'scanning' | 'paused' | 'stopped' | 'completed';
  scanProgress: ArchiveScanProgress | null;
  isInitialScan: boolean;
  isFullyIndexed: boolean;
  setIsFullyIndexed: (isFully: boolean) => void;
  isArchiveOffline: boolean;
  checkArchiveAvailability: (targetPath?: string) => Promise<boolean>;
  scanStartTime: number | null;
  appendImageChunk: (chunk: LibraryImage[], dirs?: string[]) => void;
  addImages: (newImages: LibraryImage[], newDirs?: string[]) => void;
  removeImages: (paths: string[]) => void;
  reconcileFolder: (folderPath?: string) => Promise<void>;
  reconcileActiveFolder: () => Promise<void>;
  reconcileArchiveDelta: (targetPath?: string, isBackground?: boolean) => Promise<void>;
  rebuildArchiveCatalog: (targetPath?: string) => Promise<void>;
  closeArchiveRoot: (removedPath: string, fallbackPath?: string | null) => Promise<void>;
  setScanState: (state: 'idle' | 'connecting' | 'scanning' | 'paused' | 'stopped' | 'completed') => void;
  setScanProgress: (progress: ArchiveScanProgress | null) => void;
  exifIndexProgress: { done: number; total: number; is_complete: boolean } | null;
  setExifIndexProgress: (progress: { done: number; total: number; is_complete: boolean } | null) => void;
  batchSaveProgress: { done: number; total: number } | null;
  setBatchSaveProgress: (progress: { done: number; total: number } | null) => void;
  pauseScan: () => void;
  resumeScan: () => void;
  cancelScan: () => void;
  startThumbnailing: (targetPath?: string) => Promise<void>;
  loadArchive: (path: string, preserveExisting?: boolean) => Promise<void>;

  updateImageMetadata: (path: string, meta: Partial<LibraryImage>) => void;
  updateBatchExifMetadata: (items: Array<{ path: string; camera?: string | null; lens?: string | null; iso?: string | null; aperture?: string | null; shutter?: string | null }>) => void;
  lastImportPaths: string[];
  isViewingLastImport: boolean;
  setIsViewingLastImport: (viewing: boolean) => void;
  setLastImportPaths: (paths: string[]) => void;
  
  gridThumbnailSize: number;
  setGridThumbnailSize: (size: number) => void;
  loupeScale: number;
  setLoupeScale: (scale: number) => void;
  activeImageFolder: string | null;
  setActiveImageFolder: (folder: string | null) => void;
}

const getSavedThumbSize = (): number => {
  try {
    const saved = localStorage.getItem('rapidready_thumb_size');
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed)) return Math.max(120, Math.min(400, parsed));
    }
  } catch (_) {}
  return 190;
};

const getSavedLastImport = (): string[] => {
  try {
    const saved = localStorage.getItem('rapidready_last_import');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (_) {}
  return [];
};

let nextScanCounter = 1;

/**
 * Deduplicates and normalizes incoming folder paths against existing discovered folders.
 * Uses case-insensitive matching to prevent duplicate branches on Windows/macOS filesystems,
 * while authoritatively upgrading lowercase-only names when proper casing is discovered.
 * Performs zero allocations if no folders change.
 */
export function mergeFoldersDeduped(
  existing: Set<string>,
  incoming: Iterable<string> | null | undefined
): { next: Set<string>; changed: boolean } {
  if (!incoming) return { next: existing, changed: false };

  const lowerMap = new Map<string, string>();
  for (const f of existing) {
    lowerMap.set(foldPathCase(f), f);
  }

  let changed = false;
  let next = existing;

  for (const raw of incoming) {
    if (!raw) continue;
    const norm = normalizeSlash(raw);
    const lower = foldPathCase(norm);
    const existingEntry = lowerMap.get(lower);

    if (!existingEntry) {
      if (!changed) {
        next = new Set(existing);
      }
      next.add(norm);
      lowerMap.set(lower, norm);
      changed = true;
    } else if (norm !== lower && existingEntry === lower) {
      // Authoritative casing upgrade (e.g. from "_inbox" to "_Inbox")
      if (!changed) {
        next = new Set(existing);
      }
      next.delete(existingEntry);
      next.add(norm);
      lowerMap.set(lower, norm);
      changed = true;
    }
  }

  return { next, changed };
}

export function dedupeAndSortImages(files: LibraryImage[]): { sorted: LibraryImage[]; imageIndexMap: Map<string, number> } {
  const mapByNorm = new Map<string, LibraryImage>();
  for (const img of files) {
    const norm = normalizePath(img.path);
    const existing = mapByNorm.get(norm);
    if (!existing) {
      mapByNorm.set(norm, img);
    } else {
      const existingScore = (existing.camera ? 1 : 0) + (existing.date ? 1 : 0) + (existing.size ? 1 : 0);
      const newScore = (img.camera ? 1 : 0) + (img.date ? 1 : 0) + (img.size ? 1 : 0);
      if (newScore > existingScore) {
        mapByNorm.set(norm, img);
      }
    }
  }

  const sorted = Array.from(mapByNorm.values()).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const imageIndexMap = new Map<string, number>();
  for (let i = 0; i < sorted.length; i++) {
    imageIndexMap.set(normalizePath(sorted[i].path), i);
  }

  return { sorted, imageIndexMap };
}

export const useLibraryStore = create<LibraryStore>((set, get) => ({
  images: [],
  imageIndexMap: new Map<string, number>(),
  rootPath: null,
  setRootPath: (path) => set({ rootPath: path }),
  setImages: (images) => {
    const { sorted, imageIndexMap } = dedupeAndSortImages(images);
    set({ images: sorted, imageIndexMap, activeImageIndex: 0, selectedPaths: new Set(), isLoading: false });
  },
  
  isLoading: false,
  setIsLoading: (loading) => set({ isLoading: loading }),
  activeScanId: null,
  cullingVersion: 0,
  scanState: 'idle',
  scanProgress: null,
  exifIndexProgress: null,
  setExifIndexProgress: (progress) => set({ exifIndexProgress: progress && progress.is_complete ? null : progress }),
  batchSaveProgress: null,
  setBatchSaveProgress: (progress) => set({ batchSaveProgress: progress }),
  isInitialScan: false,
  isFullyIndexed: false,
  setIsFullyIndexed: (val) => set({ isFullyIndexed: val }),
  isArchiveOffline: false,
  checkArchiveAvailability: async (targetPath?: string) => {
    const path = targetPath || get().rootPath;
    if (!path) {
      set({ isArchiveOffline: false });
      return true;
    }
    const exists = await invoke<boolean>('check_path_exists', { path }).catch(() => false);
    if (get().rootPath !== path) {
      return exists;
    }
    const wasOffline = get().isArchiveOffline;
    set({ isArchiveOffline: !exists });
    if (wasOffline && exists) {
      get().reconcileArchiveDelta(path, true);
    }
    return exists;
  },
  scanStartTime: null,
  discoveredFolders: new Set<string>(),
  addDiscoveredFolders: (folders) => set((state) => {
    if (!folders || folders.length === 0) return state;
    const { next, changed } = mergeFoldersDeduped(state.discoveredFolders, folders);
    return changed ? { discoveredFolders: next } : state;
  }),
  removeFolder: (folderPath) => set((state) => {
    const norm = normalizePath(folderPath);
    const prefix = norm + '/';

    // 1. Filter discoveredFolders
    const nextFolders = new Set<string>();
    let foldersChanged = false;
    for (const f of state.discoveredFolders) {
      const fNorm = normalizePath(f);
      if (fNorm === norm || fNorm.startsWith(prefix)) {
        foldersChanged = true;
      } else {
        nextFolders.add(f);
      }
    }

    // 1b. Filter selectedFolderPaths
    const nextSelectedFolderPaths = new Set<string>();
    let selectedFoldersChanged = false;
    for (const f of state.selectedFolderPaths) {
      const fNorm = normalizePath(f);
      if (fNorm === norm || fNorm.startsWith(prefix)) {
        selectedFoldersChanged = true;
      } else {
        nextSelectedFolderPaths.add(f);
      }
    }

    // 1c. Filter stagedDeleteFolderPaths
    const nextStagedDelete = new Set<string>();
    let stagedChanged = false;
    for (const f of state.stagedDeleteFolderPaths) {
      const fNorm = normalizePath(f);
      if (fNorm === norm || fNorm.startsWith(prefix)) {
        stagedChanged = true;
      } else {
        nextStagedDelete.add(f);
      }
    }

    // 2. activeFolderPath reset if it was or was inside this folder
    let nextActiveFolderPath = state.activeFolderPath;
    if (state.activeFolderPath) {
      const activeNorm = normalizePath(state.activeFolderPath);
      if (activeNorm === norm || activeNorm.startsWith(prefix)) {
        nextActiveFolderPath = state.rootPath;
      }
    }

    // 3. Remove images under this folder
    const nextImages = state.images.filter(img => {
      const imgNorm = normalizePath(img.path);
      return !imgNorm.startsWith(prefix);
    });

    const imagesRemoved = nextImages.length !== state.images.length;

    let nextMap = state.imageIndexMap;
    let nextSelected = state.selectedPaths;
    let nextActiveIndex = state.activeImageIndex;

    if (imagesRemoved) {
      nextMap = new Map<string, number>();
      for (let i = 0; i < nextImages.length; i++) {
        nextMap.set(normalizePath(nextImages[i].path), i);
      }
      nextSelected = new Set<string>();
      for (const p of state.selectedPaths) {
        const pNorm = normalizePath(p);
        if (!pNorm.startsWith(prefix)) {
          nextSelected.add(p);
        }
      }
      nextActiveIndex = state.activeImageIndex >= nextImages.length
        ? Math.max(0, nextImages.length - 1)
        : state.activeImageIndex;
    }

    if (!foldersChanged && !selectedFoldersChanged && !stagedChanged && !imagesRemoved && nextActiveFolderPath === state.activeFolderPath) {
      return state;
    }

    return {
      discoveredFolders: nextFolders,
      selectedFolderPaths: nextSelectedFolderPaths,
      stagedDeleteFolderPaths: nextStagedDelete,
      activeFolderPath: nextActiveFolderPath,
      images: nextImages,
      imageIndexMap: nextMap,
      selectedPaths: nextSelected,
      activeImageIndex: nextActiveIndex,
      cullingVersion: imagesRemoved ? state.cullingVersion + 1 : state.cullingVersion,
    };
  }),
  stagedDeleteFolderPaths: new Set<string>(),
  stageFoldersForDeletion: (folderPaths) => set((state) => {
    const next = new Set(state.stagedDeleteFolderPaths);
    for (const p of folderPaths) {
      next.add(normalizeSlash(p));
    }
    return { stagedDeleteFolderPaths: next };
  }),
  unstageFoldersForDeletion: (folderPaths) => set((state) => {
    const next = new Set(state.stagedDeleteFolderPaths);
    const toRemove = new Set(folderPaths.map(p => normalizePath(p)));
    for (const p of next) {
      if (toRemove.has(normalizePath(p))) {
        next.delete(p);
      }
    }
    return { stagedDeleteFolderPaths: next };
  }),
  clearStagedDeleteFolders: () => set({ stagedDeleteFolderPaths: new Set() }),
  appendImageChunk: (chunk, dirs = []) => set((state) => {
    let nextFolders = state.discoveredFolders;
    if (dirs && dirs.length > 0) {
      const { next, changed } = mergeFoldersDeduped(state.discoveredFolders, dirs);
      if (changed) nextFolders = next;
    }

    if (chunk.length === 0) {
      return nextFolders !== state.discoveredFolders ? { discoveredFolders: nextFolders } : state;
    }

    const validChunk = state.rootPath
      ? chunk.filter(img => {
          const normRoot = normalizePath(state.rootPath!);
          const normPath = normalizePath(img.path);
          return normPath.startsWith(normRoot.endsWith('/') ? normRoot : normRoot + '/') || normPath === normRoot;
        })
      : chunk;
    if (validChunk.length === 0) {
      return nextFolders !== state.discoveredFolders ? { discoveredFolders: nextFolders } : state;
    }

    const nextImages = [...state.images];
    const nextMap = new Map(state.imageIndexMap);
    let changed = false;

    for (const img of validChunk) {
      const norm = normalizePath(img.path);
      const existingIdx = nextMap.get(norm);
      if (existingIdx !== undefined) {
        nextImages[existingIdx] = mergeImagePreservingMetadata(nextImages[existingIdx], img);
        changed = true;
      } else {
        const newIdx = nextImages.length;
        nextImages.push(img);
        nextMap.set(norm, newIdx);
        changed = true;
      }
    }

    if (!changed && nextFolders === state.discoveredFolders) {
      return state;
    }

    return {
      images: nextImages,
      imageIndexMap: nextMap,
      discoveredFolders: nextFolders,
      cullingVersion: state.cullingVersion + 1,
    };
  }),
  addImages: (newImages, newDirs = []) => set((state) => {
    let nextFolders = state.discoveredFolders;
    if (newDirs && newDirs.length > 0) {
      const { next, changed } = mergeFoldersDeduped(state.discoveredFolders, newDirs);
      if (changed) nextFolders = next;
    }

    if (!newImages || newImages.length === 0) {
      return nextFolders !== state.discoveredFolders ? { discoveredFolders: nextFolders } : state;
    }

    const validImages = state.rootPath
      ? newImages.filter(img => {
          const normRoot = normalizePath(state.rootPath!);
          const normPath = normalizePath(img.path);
          return normPath.startsWith(normRoot.endsWith('/') ? normRoot : normRoot + '/') || normPath === normRoot;
        })
      : newImages;

    if (validImages.length === 0) {
      return nextFolders !== state.discoveredFolders ? { discoveredFolders: nextFolders } : state;
    }

    const nextImages = [...state.images];
    const nextMap = new Map(state.imageIndexMap);
    let changed = false;

    for (const img of validImages) {
      const norm = normalizePath(img.path);
      const existingIdx = nextMap.get(norm);
      if (existingIdx !== undefined) {
        nextImages[existingIdx] = mergeImagePreservingMetadata(nextImages[existingIdx], img);
        changed = true;
      } else {
        const newIdx = nextImages.length;
        nextImages.push(img);
        nextMap.set(norm, newIdx);
        changed = true;
      }
    }

    if (!changed && nextFolders === state.discoveredFolders) {
      return state;
    }

    return {
      images: nextImages,
      imageIndexMap: nextMap,
      discoveredFolders: nextFolders,
      cullingVersion: state.cullingVersion + 1,
    };
  }),
  removeImages: (paths) => set((state) => {
    if (!paths || paths.length === 0) return state;

    const toRemove = new Set<string>();
    for (const p of paths) {
      toRemove.add(normalizePath(p));
    }

    let anyFound = false;
    for (const p of toRemove) {
      if (state.imageIndexMap.has(p)) {
        anyFound = true;
        break;
      }
    }

    const nextLastImportPaths = state.lastImportPaths.filter(
      (p) => !toRemove.has(normalizePath(p))
    );
    const lastImportChanged = nextLastImportPaths.length !== state.lastImportPaths.length;

    if (!anyFound && !lastImportChanged) return state;

    if (lastImportChanged) {
      try {
        localStorage.setItem('rapidready_last_import', JSON.stringify(nextLastImportPaths));
      } catch (e) {
        console.warn('Failed to update localStorage rapidready_last_import:', e);
      }
    }

    const nextImages = anyFound
      ? state.images.filter(img => !toRemove.has(normalizePath(img.path)))
      : state.images;
    const nextMap = anyFound
      ? new Map<string, number>()
      : state.imageIndexMap;
    if (anyFound) {
      for (let i = 0; i < nextImages.length; i++) {
        nextMap.set(normalizePath(nextImages[i].path), i);
      }
    }

    const nextSelected = new Set<string>();
    for (const s of state.selectedPaths) {
      if (!toRemove.has(normalizePath(s))) {
        nextSelected.add(s);
      }
    }

    const exitEmptyLastImport = state.isViewingLastImport && nextLastImportPaths.length === 0;
    if (exitEmptyLastImport) {
      useLibraryUIStore.getState().setViewMode('grid');
      return {
        images: nextImages,
        imageIndexMap: nextMap,
        selectedPaths: nextImages.length > 0 ? new Set([nextImages[0].path]) : new Set(),
        activeImageIndex: 0,
        lastImportPaths: nextLastImportPaths,
        isViewingLastImport: false,
        activeFolderPath: state.rootPath,
        selectedFolderPaths: state.rootPath ? new Set([normalizePath(state.rootPath)]) : new Set(),
        viewMode: 'grid',
        cullingVersion: state.cullingVersion + 1,
      };
    }

    let deletedBeforeActive = 0;
    const activeIdx = state.activeImageIndex;
    for (let i = 0; i < Math.min(activeIdx, state.images.length); i++) {
      if (toRemove.has(normalizePath(state.images[i].path))) {
        deletedBeforeActive++;
      }
    }
    const nextActiveIndex = Math.max(0, activeIdx - deletedBeforeActive);

    return {
      images: nextImages,
      imageIndexMap: nextMap,
      selectedPaths: nextSelected,
      activeImageIndex: nextActiveIndex,
      lastImportPaths: nextLastImportPaths,
      cullingVersion: state.cullingVersion + 1,
    };
  }),
  reconcileFolder: async (targetPath?: string) => {
    const rawFolder = targetPath || get().activeFolderPath;
    if (!rawFolder) return;

    const realFolder = resolveRealFolderPath(rawFolder, get());
    const normFolder = normalizePath(realFolder);
    const folderPrefix = normFolder + '/';

    const knownPaths = get().images
      .filter(img => {
        const p = normalizePath(img.path);
        return p.startsWith(folderPrefix);
      })
      .map(img => img.path);

    const knownDirs = Array.from(get().discoveredFolders).filter(f => {
      const fNorm = normalizePath(f);
      return fNorm === normFolder || fNorm.startsWith(folderPrefix);
    });

    try {
      const diff = await invoke<{
        folder_path: string;
        added: LibraryImage[];
        removed: string[];
        new_dirs: string[];
        removed_dirs?: string[];
      }>('reconcile_folder', {
        folderPath: realFolder,
        knownPaths,
        knownDirs,
      });

      if (diff) {
        if (diff.removed_dirs && diff.removed_dirs.length > 0) {
          for (const d of diff.removed_dirs) {
            get().removeFolder(d);
          }
        }
        if ((diff.added && diff.added.length > 0) || (diff.new_dirs && diff.new_dirs.length > 0)) {
          get().addImages(diff.added || [], diff.new_dirs || []);
        }
        if (diff.removed && diff.removed.length > 0) {
          get().removeImages(diff.removed);
        }
      }
    } catch (err) {
      console.error('Error reconciling folder:', err);
    }
  },
  reconcileActiveFolder: async () => {
    return get().reconcileFolder();
  },
  setScanState: (scanState) => set({ scanState }),
  setScanProgress: (scanProgress) => set({ scanProgress }),
  pauseScan: () => {
    invoke('pause_archive_scan').catch(console.error);
    set((s) => ({
      scanState: 'paused',
      scanProgress: s.scanProgress ? { ...s.scanProgress, is_paused: true } : null,
    }));
  },
  resumeScan: () => {
    invoke('resume_archive_scan').catch(console.error);
    set((s) => ({
      scanState: 'scanning',
      scanProgress: s.scanProgress ? { ...s.scanProgress, is_paused: false } : null,
    }));
  },
  cancelScan: () => {
    invoke('cancel_archive_scan').catch(console.error);
    set((s) => {
      const isThumbnailing = s.scanProgress?.phase === 'thumbnailing';
      if (isThumbnailing) {
        // In Phase 2: Cancel halts background thumbnail generation, preserving all photos in the grid intact
        return {
          scanState: 'stopped',
          isLoading: false,
          scanProgress: s.scanProgress ? { ...s.scanProgress, is_cancelled: true } : null,
        };
      }
      const count = s.scanProgress?.files_found ?? s.images.length;
      const sortedImages = [...s.images].sort((a, b) => a.path.localeCompare(b.path));
      const imageIndexMap = new Map<string, number>();
      for (let i = 0; i < sortedImages.length; i++) {
        imageIndexMap.set(normalizePath(sortedImages[i].path), i);
      }
      return {
        images: sortedImages,
        imageIndexMap,
        scanState: count > 0 ? 'stopped' : 'idle',
        isLoading: false,
        scanProgress: s.scanProgress ? { ...s.scanProgress, is_cancelled: true } : null,
      };
    });
  },
  startThumbnailing: async (targetPath?: string) => {
    const root = targetPath || get().rootPath;
    if (!root) return;
    const scanId = nextScanCounter++;
    const totalFiles = get().images.length;
    set({
      activeScanId: scanId,
      scanState: 'scanning',
      isInitialScan: true,
      scanProgress: {
        scan_id: scanId,
        files_found: 0,
        total_bytes: 0,
        current_dir: root,
        is_paused: false,
        is_cancelled: false,
        is_complete: false,
        phase: 'thumbnailing',
        total_files: totalFiles,
      },
    });
    try {
      await invoke('start_archive_thumbnailing', { path: root, scanId });
    } catch (err) {
      handleThumbnailingStartError(scanId, err);
    }
  },
  reconcileArchiveDelta: async (targetPath?: string, isBackground = false) => {
    const root = targetPath || get().rootPath;
    if (!root) return;

    const scanId = nextScanCounter++;
    if (!isBackground) {
      set({
        activeScanId: scanId,
        scanState: 'scanning',
        scanProgress: {
          scan_id: scanId,
          files_found: get().images.length,
          total_bytes: 0,
          current_dir: root,
          is_paused: false,
          is_cancelled: false,
          is_complete: false,
          phase: 'syncing',
        },
      });
    }

    try {
      const delta = await invoke<{
        root_path: string;
        added: LibraryImage[];
        updated: LibraryImage[];
        removed: string[];
        new_dirs: string[];
        removed_dirs?: string[];
      }>('reconcile_archive_delta', {
        path: root,
        scanId,
      });

      if (delta) {
        if (delta.removed_dirs && delta.removed_dirs.length > 0) {
          for (const d of delta.removed_dirs) {
            get().removeFolder(d);
          }
        }
        if ((delta.added && delta.added.length > 0) || (delta.new_dirs && delta.new_dirs.length > 0)) {
          get().addImages(delta.added || [], delta.new_dirs || []);
        }
        if (delta.removed && delta.removed.length > 0) {
          get().removeImages(delta.removed);
        }
        if (delta.updated && delta.updated.length > 0) {
          const state = get();
          for (const item of delta.updated) {
            const existingIdx = state.imageIndexMap.get(normalizePath(item.path));
            const existing = existingIdx !== undefined ? state.images[existingIdx] : undefined;
            const patch = existing ? mergeImagePreservingMetadata(existing, item) : item;
            get().updateImageMetadata(item.path, patch);
          }
        }
      }

      if (!isBackground) {
        set({
          scanState: 'completed',
          scanProgress: get().scanProgress ? {
            ...get().scanProgress!,
            is_complete: true,
          } : null,
        });
      }
    } catch (err) {
      console.error('Error reconciling archive delta:', err);
      if (!isBackground) {
        set({ scanState: 'idle' });
      }
    }
  },
  rebuildArchiveCatalog: async (targetPath?: string) => {
    const root = targetPath || get().rootPath;
    if (!root) return;
    try {
      await invoke('rebuild_archive_catalog', { path: root });
      set({
        images: [],
        imageIndexMap: new Map(),
        discoveredFolders: new Set([normalizeSlash(root)]),
        isInitialScan: true,
        scanStartTime: Date.now(),
      });
      await get().loadArchive(root, false);
    } catch (err) {
      console.error('Error rebuilding archive catalog:', err);
    }
  },
  closeArchiveRoot: async (removedPath: string, fallbackPath?: string | null) => {
    const normRemoved = normalizePath(removedPath);
    const currentRoot = get().rootPath;
    const normCurrent = currentRoot ? normalizePath(currentRoot) : null;
    const isCurrentAffected =
      !currentRoot ||
      (!!normCurrent && (normCurrent === normRemoved || normCurrent.startsWith(normRemoved + '/')));

    // Always clear the catalog entries for this archive root from SQLite database
    await invoke('rebuild_archive_catalog', { path: removedPath }).catch(console.error);

    if (isCurrentAffected) {
      // Cancel active scan/thumbnailing
      await invoke('cancel_archive_scan').catch(console.error);
      useUndoStore.getState().clear();
      nextScanCounter++;

      set({
        activeScanId: null,
        rootPath: null,
        activeFolderPath: null,
        selectedFolderPaths: new Set(),
        stagedDeleteFolderPaths: new Set(),
        discoveredFolders: new Set(),
        images: [],
        imageIndexMap: new Map(),
        selectedPaths: new Set(),
        activeImageIndex: 0,
        activeImageFolder: null,
        isViewingLastImport: false,
        isLoading: false,
        scanState: 'idle',
        scanProgress: null,
        exifIndexProgress: null,
        searchQuery: '',
        isInitialScan: false,
        isFullyIndexed: false,
        isArchiveOffline: false,
        cullingVersion: get().cullingVersion + 1,
      });

      if (fallbackPath) {
        await get().loadArchive(fallbackPath, false);
      }
    }
  },
  loadArchive: async (path: string, preserveExisting = false) => {
    const scanId = nextScanCounter++;
    const prevRoot = useLibraryStore.getState().rootPath;
    if (!preserveExisting && (!prevRoot || normalizePath(prevRoot) !== normalizePath(path))) {
      useUndoStore.getState().clear();
      if (prevRoot) {
        invoke('cancel_archive_scan').catch(() => {});
      }
    }
    const currentImages = useLibraryStore.getState().images;
    const isContinuing = preserveExisting && currentImages.length > 0;
    const { rememberLastViewMode, lastLibraryViewMode } = useSettingsStore.getState();
    const initialTargetViewMode = !hasRestoredInitialViewMode && rememberLastViewMode
      ? lastLibraryViewMode
      : null;

    if (!isContinuing) {
      // Phase 1 (< 30 ms): Try loading cached metadata from local SQLite archive_catalog.db
      try {
        const cached = await invoke<{
          files: LibraryImage[];
          directories: string[];
          is_fully_indexed?: boolean;
        }>('get_cached_archive_files', { path });

        if (cached && cached.files && cached.files.length > 0) {
          const { sorted, imageIndexMap } = dedupeAndSortImages(cached.files);
          const initialFolders = new Set<string>();
          initialFolders.add(normalizeSlash(path));
          const { next: nextFolders } = mergeFoldersDeduped(initialFolders, cached.directories || []);

          const isFullyIndexed = cached.is_fully_indexed === true;
          const initialBytes = sorted.reduce((sum, img) => sum + (img.size || 0), 0);

          const restoredFolder = resolveRestoredFolderPath(path, sorted, nextFolders);
          const effectiveFolder = restoredFolder || path;
          if (restoredFolder) {
            invoke('set_active_viewport_folder', { folderPath: restoredFolder }).catch(() => {});
          }

          if (hasRestoredInitialViewMode) {
            useLibraryUIStore.getState().setViewMode('grid');
          } else {
            useLibraryUIStore.setState({ viewMode: 'grid', previousViewMode: 'grid', isSlideshowPlaying: false });
          }
          set({
            activeScanId: scanId,
            rootPath: path,
            activeFolderPath: effectiveFolder,
            selectedFolderPaths: effectiveFolder ? new Set([normalizePath(effectiveFolder)]) : new Set(),
            stagedDeleteFolderPaths: new Set(),
            discoveredFolders: nextFolders,
            viewMode: 'grid',
            isLoading: false,
            scanState: isFullyIndexed ? 'idle' : 'scanning',
            isInitialScan: !isFullyIndexed,
            isFullyIndexed,
            scanStartTime: isFullyIndexed ? null : Date.now(),
            exifIndexProgress: null,
            searchQuery: '',
            cullingVersion: get().cullingVersion + 1,
            scanProgress: isFullyIndexed ? null : {
              scan_id: scanId,
              files_found: 0,
              total_bytes: initialBytes,
              current_dir: path,
              is_paused: false,
              is_cancelled: false,
              is_complete: false,
              phase: 'thumbnailing',
              total_files: sorted.length,
            },
            images: sorted,
            imageIndexMap,
          });
          restoreInitialViewModeIfNeeded(sorted.length > 0, initialTargetViewMode);

          if (isFullyIndexed) {
            // Phase 2: Start background delta-sync silently without blocking UI
            // Delay by 2000ms so initial viewport grid tiles have 100% free bandwidth
            setTimeout(() => {
              if (useLibraryStore.getState().rootPath === path) {
                useLibraryStore.getState().reconcileArchiveDelta(path, true);
              }
            }, 2000);
          } else {
            invoke('start_archive_thumbnailing', { path, scanId }).catch((err) => handleThumbnailingStartError(scanId, err));
          }
          void get().checkArchiveAvailability(path);
          return;
        }
      } catch (e) {
        console.warn("Failed to load cached archive metadata, falling back to full scan:", e);
      }
    }

    const isInitial = !isContinuing;
    const existingPaths = isContinuing ? currentImages.map(i => i.path) : null;
    const initialBytes = isContinuing ? currentImages.reduce((sum, img) => sum + (img.size || 0), 0) : 0;

    if (hasRestoredInitialViewMode) {
      useLibraryUIStore.getState().setViewMode('grid');
    } else {
      useLibraryUIStore.setState({ viewMode: 'grid', previousViewMode: 'grid', isSlideshowPlaying: false });
    }
    set((s) => ({
      activeScanId: scanId,
      rootPath: path,
      activeFolderPath: path,
      selectedFolderPaths: path ? new Set([normalizePath(path)]) : new Set(),
      stagedDeleteFolderPaths: isContinuing ? s.stagedDeleteFolderPaths : new Set(),
      discoveredFolders: isContinuing ? s.discoveredFolders : (path ? new Set([normalizeSlash(path)]) : new Set()),
      viewMode: 'grid',
      isLoading: true,
      isInitialScan: isInitial,
      searchQuery: isContinuing ? s.searchQuery : '',
      exifIndexProgress: isContinuing ? s.exifIndexProgress : null,
      scanStartTime: isInitial ? Date.now() : null,
      scanState: isContinuing ? 'scanning' : 'connecting',
      scanProgress: isContinuing ? {
        scan_id: scanId,
        files_found: s.images.length,
        total_bytes: initialBytes,
        current_dir: path,
        is_paused: false,
        is_cancelled: false,
        is_complete: false,
      } : null,
      images: isContinuing ? s.images : [],
      imageIndexMap: isContinuing ? s.imageIndexMap : new Map<string, number>(),
      cullingVersion: s.cullingVersion + 1,
    }));
    try {
      const scanResult = (await invoke('scan_archive_directory', {
        path,
        scanId,
        existingPaths,
        initialBytes: initialBytes > 0 ? initialBytes : null,
      })) as { files: LibraryImage[]; directories: string[]; is_fully_indexed?: boolean };

      if (useLibraryStore.getState().activeScanId !== scanId) {
        return;
      }

      const loadedImages = scanResult.files || [];
      const loadedDirs = scanResult.directories || [];
      const isFullyIndexed = scanResult.is_fully_indexed === true;

      const currentScanState = useLibraryStore.getState().scanState;
      const isCancelledOrStopped = currentScanState === 'stopped';
      const shouldStartPhase2 = !isFullyIndexed && !isCancelledOrStopped;
      const nextScanState = isCancelledOrStopped ? 'stopped' : (shouldStartPhase2 ? 'scanning' : (currentScanState === 'completed' ? 'completed' : 'idle'));

      let finalImagesCount = 0;
      if (isContinuing) {
        set((state) => {
          const map = new Map<string, LibraryImage>();
          for (const img of state.images) {
            map.set(normalizePath(img.path), img);
          }
          for (const img of loadedImages) {
            map.set(normalizePath(img.path), img);
          }
          const allImages = Array.from(map.values()).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
          finalImagesCount = allImages.length;
          const imageIndexMap = new Map<string, number>();
          for (let i = 0; i < allImages.length; i++) {
            imageIndexMap.set(normalizePath(allImages[i].path), i);
          }
          const { next: nextFolders } = mergeFoldersDeduped(state.discoveredFolders, loadedDirs);
          return {
            images: allImages,
            imageIndexMap,
            discoveredFolders: nextFolders,
            isLoading: false,
            scanState: nextScanState,
            isInitialScan: shouldStartPhase2 ? true : state.isInitialScan,
            scanProgress: shouldStartPhase2 ? {
              scan_id: scanId,
              files_found: state.scanProgress?.files_found ?? finalImagesCount,
              total_bytes: 0,
              current_dir: path,
              is_paused: false,
              is_cancelled: false,
              is_complete: false,
              phase: 'thumbnailing',
              total_files: finalImagesCount,
            } : state.scanProgress,
            isFullyIndexed,
          };
        });
      } else {
        const { sorted, imageIndexMap } = dedupeAndSortImages(
          loadedImages && loadedImages.length > 0 ? loadedImages : useLibraryStore.getState().images
        );
        finalImagesCount = sorted.length;
        const initialFolders = new Set(useLibraryStore.getState().discoveredFolders);
        if (path) {
          initialFolders.add(normalizeSlash(path));
        }
        const { next: nextFolders } = mergeFoldersDeduped(initialFolders, loadedDirs);
        const restoredFolder = resolveRestoredFolderPath(path, sorted, nextFolders);
        if (restoredFolder) {
          invoke('set_active_viewport_folder', { folderPath: restoredFolder }).catch(() => {});
        }
        const prevProg = useLibraryStore.getState().scanProgress;
        set({
          images: sorted,
          imageIndexMap,
          discoveredFolders: nextFolders,
          ...(restoredFolder ? {
            activeFolderPath: restoredFolder,
            selectedFolderPaths: new Set([normalizePath(restoredFolder)]),
          } : {}),
          isLoading: false,
          scanState: nextScanState,
          isInitialScan: shouldStartPhase2,
          scanProgress: shouldStartPhase2 ? {
            scan_id: scanId,
            files_found: prevProg?.files_found ?? finalImagesCount,
            total_bytes: 0,
            current_dir: path,
            is_paused: false,
            is_cancelled: false,
            is_complete: false,
            phase: 'thumbnailing',
            total_files: finalImagesCount,
          } : null,
          isFullyIndexed,
        });
        restoreInitialViewModeIfNeeded(sorted.length > 0, initialTargetViewMode);
      }

      if (shouldStartPhase2) {
        // Phase 1 (Discovery) completed! Start Phase 2 (Background Thumbnailing)
        invoke('start_archive_thumbnailing', { path, scanId }).catch((err) => handleThumbnailingStartError(scanId, err));
      }
      void get().checkArchiveAvailability(path);
    } catch (e) {
      if (useLibraryStore.getState().activeScanId === scanId) {
        console.error("Failed to load archive directory:", e);
        set({ isLoading: false, scanState: 'idle' });
        void get().checkArchiveAvailability(path);
      }
    }
  },
  updateImageMetadata: (path, meta) => set((state) => {
    const norm = normalizePath(path);
    const idx = state.imageIndexMap.get(norm);
    if (idx === undefined || !state.images[idx]) return state;
    const newImages = [...state.images];
    newImages[idx] = { ...newImages[idx], ...meta };
    return { images: newImages };
  }),
  
  activeImageIndex: 0,
  activeDisplayedImage: null,
  setActiveDisplayedImage: (img) => set({ activeDisplayedImage: img }),
  activeFolderPath: null,
  selectedFolderPaths: new Set<string>(),
  pendingSelectAll: false,
  setPendingSelectAll: (val) => set({ pendingSelectAll: val }),
  setActiveFolderPath: (path) => {
    invoke('set_active_viewport_folder', { folderPath: path || null }).catch(() => {});
    const rootPath = get().rootPath;
    if (rootPath && path) {
      useSettingsStore.getState().setLastActiveFolder({ rootPath, folderPath: path });
    }
    const norm = path ? normalizePath(path) : null;
    set((state) => ({
      activeFolderPath: path,
      selectedFolderPaths: norm ? new Set([norm]) : new Set(),
      isViewingLastImport: path ? false : state.isViewingLastImport,
      activeImageIndex: 0,
      selectedPaths: new Set(),
      selectedRatingFilter: null,
      selectedColorFilter: null,
      selectedTagFilter: null,
    }));
  },
  setSelectedFolderPaths: (paths, primaryPath) => {
    const normPaths = new Set(Array.from(paths).map(p => normalizePath(p)));
    const activePath = primaryPath
      ? normalizeSlash(primaryPath)
      : normPaths.size > 0
        ? resolveRealFolderPath(Array.from(normPaths)[0], get())
        : null;
    invoke('set_active_viewport_folder', { folderPath: activePath }).catch(() => {});
    const rootPath = get().rootPath;
    if (rootPath && activePath) {
      useSettingsStore.getState().setLastActiveFolder({ rootPath, folderPath: activePath });
    }
    set((state) => ({
      selectedFolderPaths: normPaths,
      activeFolderPath: activePath,
      isViewingLastImport: normPaths.size > 0 ? false : state.isViewingLastImport,
      activeImageIndex: 0,
      selectedPaths: new Set(),
      selectedRatingFilter: null,
      selectedColorFilter: null,
      selectedTagFilter: null,
    }));
  },
  setActiveImageIndex: (index) => set({ activeImageIndex: index }),
  selectAllInFolder: (folderPath, allFolderPaths) => {
    invoke('set_active_viewport_folder', { folderPath: folderPath || null }).catch(() => {});
    const normTarget = normalizePath(folderPath);
    const { images } = get();
    const matching = images.filter(img => {
      const p = normalizePath(img.path);
      return p.startsWith(normTarget + '/') || p === normTarget;
    });
    const nextSelected = new Set(matching.map(i => i.path));
    const folderSet = allFolderPaths && allFolderPaths.length > 0
      ? new Set(allFolderPaths.map(p => normalizePath(p)))
      : new Set([normTarget]);
    set({
      activeFolderPath: folderPath,
      selectedFolderPaths: folderSet,
      isViewingLastImport: false,
      activeImageIndex: 0,
      selectedPaths: nextSelected,
      selectedRatingFilter: null,
      selectedColorFilter: null,
      selectedTagFilter: null,
      pendingSelectAll: true,
    });
  },
  selectAllInFolders: (topPaths, allFolderPaths) => {
    const folderSet = new Set(allFolderPaths.map(p => normalizePath(p)));
    const { images } = get();
    const matching = images.filter(img => {
      const p = normalizePath(img.path);
      const lastSlash = p.lastIndexOf('/');
      const dir = lastSlash > 0 ? p.substring(0, lastSlash) : p;
      return folderSet.has(dir);
    });
    const nextSelected = new Set(matching.map(i => i.path));
    set({
      activeFolderPath: topPaths[0] || null,
      selectedFolderPaths: folderSet,
      isViewingLastImport: false,
      activeImageIndex: 0,
      selectedPaths: nextSelected,
      selectedRatingFilter: null,
      selectedColorFilter: null,
      selectedTagFilter: null,
      pendingSelectAll: true,
    });
  },
  renameFolderPath: (oldPath: string, newPath: string) => {
    const normOld = normalizeSlash(oldPath);
    const normNew = normalizeSlash(newPath);
    const oldPrefix = normOld + '/';
    const newPrefix = normNew + '/';

    set((state) => {
      let anyChanged = false;
      const updatedImages = state.images.map((img) => {
        const normImg = normalizeSlash(img.path);
        if (normImg.startsWith(oldPrefix)) {
          anyChanged = true;
          const rel = normImg.substring(oldPrefix.length);
          return {
            ...img,
            path: newPrefix + rel,
          };
        } else if (normImg === normOld) {
          anyChanged = true;
          return {
            ...img,
            path: normNew,
          };
        }
        return img;
      });

      const updatedSelectedFolderPaths = new Set<string>();
      for (const p of state.selectedFolderPaths) {
        const normP = normalizeSlash(p);
        if (normP.startsWith(oldPrefix)) {
          const rel = normP.substring(oldPrefix.length);
          updatedSelectedFolderPaths.add(normalizePath(newPrefix + rel));
        } else if (normP === normOld) {
          updatedSelectedFolderPaths.add(normalizePath(normNew));
        } else {
          updatedSelectedFolderPaths.add(p);
        }
      }

      let updatedActiveFolder = state.activeFolderPath;
      if (updatedActiveFolder) {
        const normActive = normalizeSlash(updatedActiveFolder);
        if (normActive.startsWith(oldPrefix)) {
          updatedActiveFolder = newPrefix + normActive.substring(oldPrefix.length);
        } else if (normActive === normOld) {
          updatedActiveFolder = normNew;
        }
      }

      const updatedSelectedPaths = new Set<string>();
      for (const p of state.selectedPaths) {
        const normP = normalizeSlash(p);
        if (normP.startsWith(oldPrefix)) {
          const rel = normP.substring(oldPrefix.length);
          updatedSelectedPaths.add(newPrefix + rel);
        } else if (normP === normOld) {
          updatedSelectedPaths.add(normNew);
        } else {
          updatedSelectedPaths.add(p);
        }
      }

      const updatedDiscoveredFolders = new Set<string>();
      let foldersChanged = false;
      for (const p of state.discoveredFolders) {
        const normP = normalizeSlash(p);
        if (foldPathCase(normP).startsWith(foldPathCase(oldPrefix))) {
          const rel = normP.substring(oldPrefix.length);
          updatedDiscoveredFolders.add(normalizeSlash(newPrefix + rel));
          foldersChanged = true;
        } else if (foldPathCase(normP) === foldPathCase(normOld)) {
          updatedDiscoveredFolders.add(normalizeSlash(normNew));
          foldersChanged = true;
        } else {
          updatedDiscoveredFolders.add(p);
        }
      }

      if (!anyChanged && !foldersChanged && updatedSelectedFolderPaths.size === state.selectedFolderPaths.size && updatedActiveFolder === state.activeFolderPath) {
        return state;
      }

      const newIndexMap = new Map<string, number>();
      for (let i = 0; i < updatedImages.length; i++) {
        newIndexMap.set(normalizePath(updatedImages[i].path), i);
      }

      return {
        images: updatedImages,
        imageIndexMap: newIndexMap,
        selectedFolderPaths: updatedSelectedFolderPaths,
        activeFolderPath: updatedActiveFolder,
        selectedPaths: updatedSelectedPaths,
        discoveredFolders: updatedDiscoveredFolders,
      };
    });
  },

  selectedPaths: new Set<string>(),
  // Selecting exactly one photo (click, keyboard navigation, auto-advance) makes it the range anchor.
  setSelectedPaths: (paths) => set(
    paths.size === 1
      ? { selectedPaths: paths, selectionAnchorPath: paths.values().next().value ?? null }
      : { selectedPaths: paths }
  ),
  selectionAnchorPath: null,
  setSelectionAnchorPath: (path) => set({ selectionAnchorPath: path }),
  toggleSelectedPath: (path) => set((state) => {
    const next = new Set(state.selectedPaths);
    if (next.has(path)) {
      next.delete(path);
      return { selectedPaths: next };
    }
    const norm = normalizePath(path);
    let found: string | null = null;
    for (const p of next) {
      if (normalizePath(p) === norm) {
        found = p;
        break;
      }
    }
    if (found) {
      next.delete(found);
    } else {
      next.add(path);
    }
    return { selectedPaths: next };
  }),
  selectAll: (displayedImages) => set(() => ({
    selectedPaths: new Set(displayedImages.map(img => img.path))
  })),
  clearSelection: () => set({ selectedPaths: new Set() }),
  updateBatchCullingState: (paths, partialState) => set((state) => {
    const newImages = [...state.images];
    let changed = false;
    for (const path of paths) {
      const idx = state.imageIndexMap.get(normalizePath(path));
      if (idx !== undefined && newImages[idx]) {
        newImages[idx] = {
          ...newImages[idx],
          culling: {
            ...newImages[idx].culling,
            ...partialState
          }
        };
        changed = true;
      }
    }
    return changed ? { images: newImages, cullingVersion: state.cullingVersion + 1 } : state;
  }),
  updateBatchGps: (paths, coords) => set((state) => {
    const newImages = [...state.images];
    let changed = false;
    for (const path of paths) {
      const idx = state.imageIndexMap.get(normalizePath(path));
      if (idx !== undefined && newImages[idx]) {
        newImages[idx] = {
          ...newImages[idx],
          latitude: coords.latitude,
          longitude: coords.longitude,
          altitude: coords.altitude !== undefined ? coords.altitude : (coords.latitude === null ? null : newImages[idx].altitude),
        };
        changed = true;
      }
    }
    return changed ? { images: newImages } : state;
  }),
  updateBatchExifMetadata: (items) => set((state) => {
    if (!items || items.length === 0) return state;
    const newImages = [...state.images];
    let changed = false;
    for (const item of items) {
      const idx = state.imageIndexMap.get(normalizePath(item.path));
      if (idx !== undefined && newImages[idx]) {
        const cur = newImages[idx];
        newImages[idx] = {
          ...cur,
          camera: item.camera ?? cur.camera,
          lens: item.lens ?? cur.lens,
          iso: item.iso ?? cur.iso,
          aperture: item.aperture ?? cur.aperture,
          shutter: item.shutter ?? cur.shutter,
        };
        changed = true;
      }
    }
    return changed ? { images: newImages } : state;
  }),
  updateImageCullings: (items) => set((state) => {
    const newImages = [...state.images];
    let changed = false;
    for (const item of items) {
      const idx = state.imageIndexMap.get(normalizePath(item.path));
      if (idx !== undefined && newImages[idx]) {
        newImages[idx] = {
          ...newImages[idx],
          culling: {
            ...newImages[idx].culling,
            ...item.culling,
          },
        };
        changed = true;
      }
    }
    return changed ? { images: newImages, cullingVersion: state.cullingVersion + 1 } : state;
  }),
  
  viewMode: 'grid',
  setViewMode: (mode) => {
    useLibraryUIStore.getState().setViewMode(mode);
    set({ viewMode: mode });
  },
  
  lastImportPaths: getSavedLastImport(),
  isViewingLastImport: false,
  setIsViewingLastImport: (viewing) => set({
    isViewingLastImport: viewing,
    activeFolderPath: null,
    selectedFolderPaths: new Set(),
    activeImageIndex: 0,
    selectedPaths: new Set(),
    selectedRatingFilter: null,
    selectedColorFilter: null,
    selectedTagFilter: null
  }),
  setLastImportPaths: (paths) => {
    try {
      localStorage.setItem('rapidready_last_import', JSON.stringify(paths));
    } catch (_) {}
    set({ lastImportPaths: paths });
  },
  
  filterMode: 'all',
  setFilterMode: (mode) => set({ filterMode: mode }),
  selectedRatingFilter: null,
  setSelectedRatingFilter: (rating) => set({ selectedRatingFilter: rating, activeImageIndex: 0 }),
  selectedColorFilter: null,
  setSelectedColorFilter: (color) => set({ selectedColorFilter: color, activeImageIndex: 0 }),
  selectedTagFilter: null,
  setSelectedTagFilter: (tag) => set({ selectedTagFilter: tag, activeImageIndex: 0 }),
  searchQuery: '',
  setSearchQuery: (q) => set({ searchQuery: q, activeImageIndex: 0 }),
  
  autoAdvance: useLibraryUIStore.getState().autoAdvance,
  setAutoAdvance: (val) => {
    useLibraryUIStore.getState().setAutoAdvance(val);
    set({ autoAdvance: val });
  },
  
  updateCullingState: (index, partialState) => set((state) => {
    if (!state.images[index]) return state;
    const newImages = [...state.images];
    newImages[index] = {
      ...newImages[index],
      culling: {
        ...newImages[index].culling,
        ...partialState
      }
    };
    return { images: newImages, cullingVersion: state.cullingVersion + 1 };
  }),
  updateImageCullingByPath: (path, culling) => set((state) => {
    const norm = normalizePath(path);
    const idx = state.imageIndexMap.get(norm);
    if (idx === undefined || !state.images[idx]) return state;
    const cur = state.images[idx].culling;
    if (
      cur.rating === culling.rating &&
      cur.flag === culling.flag &&
      cur.color === culling.color &&
      cur.orientation === culling.orientation &&
      cur.sidecar_source === culling.sidecar_source &&
      JSON.stringify(cur.tags) === JSON.stringify(culling.tags)
    ) {
      return state;
    }
    const newImages = [...state.images];
    newImages[idx] = {
      ...newImages[idx],
      culling: {
        ...newImages[idx].culling,
        ...culling,
      },
    };
    return { images: newImages, cullingVersion: state.cullingVersion + 1 };
  }),
  invertScrollZoom: useLibraryUIStore.getState().invertScrollZoom,
  setInvertScrollZoom: (invertScrollZoom) => {
    useLibraryUIStore.getState().setInvertScrollZoom(invertScrollZoom);
    set({ invertScrollZoom });
  },
  
  gridThumbnailSize: getSavedThumbSize(),
  setGridThumbnailSize: (size) => {
    try {
      localStorage.setItem('rapidready_thumb_size', size.toString());
    } catch (_) {}
    useLibraryUIStore.getState().setGridThumbnailSize(size);
    set({ gridThumbnailSize: size });
  },
  loupeScale: 0,
  setLoupeScale: (scale) => {
    useLibraryUIStore.getState().setLoupeScale(scale);
    set({ loupeScale: scale });
  },
  activeImageFolder: null,
  setActiveImageFolder: (folder) => set({ activeImageFolder: folder }),
}));

let cacheUnavailableWarned = false;

/**
 * `start_archive_thumbnailing` failed, e.g. because there is no disk cache this session (its drive
 * is unplugged, or it is still being moved to a new location). Clears the "Cache Building 0/N"
 * banner of that scan instead of leaving it stuck, and explains a missing cache once per session.
 */
function handleThumbnailingStartError(scanId: number, err: unknown) {
  const s = useLibraryStore.getState();
  if (s.activeScanId === scanId && s.scanProgress?.phase === 'thumbnailing') {
    useLibraryStore.setState({
      scanState: 'idle',
      scanProgress: null,
      isInitialScan: false,
      scanStartTime: null,
      isLoading: false,
    });
  }
  const message = String(err);
  if (!message.includes('CACHE_UNAVAILABLE')) {
    console.error('Failed to start archive thumbnailing:', err);
    return;
  }
  if (cacheUnavailableWarned) return;
  // While the cache is being moved, CacheMigrationNotice already shows what is going on.
  invoke<{ state: string } | null>('get_cache_migration_status')
    .then((m) => {
      if (m?.state === 'running' || cacheUnavailableWarned) return;
      cacheUnavailableWarned = true;
      useToastStore.getState().showWarning(
        i18n.t('cache.unavailableToast', { ns: 'settings' }),
        i18n.t('cache.title', { ns: 'settings' }),
        10000,
      );
    })
    .catch(() => {});
}
