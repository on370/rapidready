import React, { useEffect, useCallback, useState, useRef, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLibraryStore, LibraryImage, CullingState } from "../../../stores/libraryStore";
import { ContextMenu } from "./ContextMenu";
import { ArchiveConnectingOverlay } from "./components/ArchiveConnectingOverlay";
import { ArchiveScanBanner } from "./components/ArchiveScanBanner";
import { invoke } from "@tauri-apps/api/core";
import { normalizePath, getPreferredStackVariantIndex, isRawFilename, isVideoFilename } from "../../../utils/image";
import { getTopLevelSelectedPaths } from "./LibraryLeftSidebar";
import { resolveAnchorIndex, computeRangeSelection } from "../../../utils/selection";
import { collectSelectionForExport } from "../../../utils/exportSelection";
import { setActiveStackMembersMap } from "../../../utils/stackRegistry";
import { parseSearchQuery, matchesSearchQuery } from "../../../utils/searchQuery";
import { sortByRating, resolveActiveIndex, findMovedActiveIndex, updateCullingPass, stepCullingPass, type CullingPass } from "../../../utils/librarySort";

import { CullingToolbar } from "./components/CullingToolbar";
import { LibraryGrid } from "./components/LibraryGrid";
import { LoupeViewer } from "./components/LoupeViewer";
import { CompareViewer } from "./components/CompareViewer";
import { FullscreenViewer } from "./components/FullscreenViewer";
import { useLibraryShortcuts } from "./hooks/useLibraryShortcuts";
import { AppErrorBoundary } from "../../ui/AppErrorBoundary";

import { useLibraryUIStore } from "../../../stores/libraryUIStore";
import { useToastStore } from "../../../stores/toastStore";
import {
  captureCullingSnapshots,
  recordCullingUndo,
  recordRotationUndo,
  trackCullingWrite,
} from "../../../stores/undoStore";
import { useDialogStore } from "../../../stores/dialogStore";
import { useCollectionsStore, findAlbumById } from "../../../stores/collectionsStore";
import { useSettingsStore, openInConfiguredRawDeveloper } from "../../../stores/settingsStore";
import { FolderHeart, Download, ArrowDownAZ, X, WifiOff, RefreshCw, Search } from "lucide-react";

const numericCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function getBaseStem(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  return lastDot > 0 ? filename.substring(0, lastDot) : filename;
}

function getDerivativeFormatLabel(filename: string): string {
  const lastDot = filename.lastIndexOf('.');
  const ext = lastDot > 0 ? filename.substring(lastDot + 1).toLowerCase() : '';
  switch (ext) {
    case 'jpg':
    case 'jpeg':
      return 'JPG';
    case 'tif':
    case 'tiff':
      return 'TIF';
    case 'heic':
    case 'heif':
      return 'HEIC';
    case 'hif':
      return 'HIF';
    case 'png':
      return 'PNG';
    case 'webp':
      return 'WEBP';
    case 'avif':
      return 'AVIF';
    default:
      return ext.toUpperCase() || 'JPG';
  }
}

function findMatchingRawEntry<T>(
  rawByDirAndStem: Map<string, T>,
  targetDir: string,
  stemLower: string
): T | undefined {
  // 1. Exact stem match
  const exact = rawByDirAndStem.get(`${targetDir}/${stemLower}`);
  if (exact) return exact;

  // 2. Right-to-left delimiter prefix match (prefers longest/most specific RAW stem)
  let current = stemLower;
  while (current.length > 3) {
    // Find last occurrence of a delimiter (-, _, space, ., ()
    let cutIdx = -1;
    for (let i = current.length - 1; i >= 3; i--) {
      const ch = current[i];
      if (ch === '-' || ch === '_' || ch === ' ' || ch === '.' || ch === '(') {
        cutIdx = i;
        break;
      }
    }
    if (cutIdx === -1) break;

    // Strip trailing consecutive delimiters at cut point
    let prefixEnd = cutIdx;
    while (prefixEnd > 3) {
      const prev = current[prefixEnd - 1];
      if (prev === '-' || prev === '_' || prev === ' ' || prev === '.') {
        prefixEnd--;
      } else {
        break;
      }
    }

    const candidate = current.substring(0, prefixEnd);
    if (candidate.length < 3) break;

    const match = rawByDirAndStem.get(`${targetDir}/${candidate}`);
    if (match) return match;

    current = candidate;
  }

  return undefined;
}

function getDirAndParent(normPath: string): { dir: string; parentDir: string; folderName: string } {
  const lastSlash = normPath.lastIndexOf('/');
  const dir = lastSlash > 0 ? normPath.substring(0, lastSlash) : '';
  const secondLastSlash = dir.lastIndexOf('/');
  const parentDir = secondLastSlash > 0 ? dir.substring(0, secondLastSlash) : '';
  const folderName = secondLastSlash >= 0 ? dir.substring(secondLastSlash + 1) : dir;
  return { dir, parentDir, folderName };
}

interface LibraryCenterProps {
  viewMode?: 'grid' | 'loupe' | 'compare' | 'fullscreen';
  setViewMode?: (mode: 'grid' | 'loupe' | 'compare' | 'fullscreen') => void;
  toggleInspector?: () => void;
}

export function LibraryCenter({ 
  viewMode: propViewMode, 
  setViewMode: propSetViewMode, 
  toggleInspector: propToggleInspector 
}: LibraryCenterProps = {}) {
  const { t } = useTranslation('library');
  const storeViewMode = useLibraryUIStore((s) => s.viewMode);
  const storeSetViewMode = useLibraryUIStore((s) => s.setViewMode);
  const storeToggleInspector = useLibraryUIStore((s) => s.toggleInspector);
  const loupeScale = useLibraryUIStore((s) => s.loupeScale);
  const setLoupeScale = useLibraryUIStore((s) => s.setLoupeScale);
  const gridColumns = useLibraryUIStore((s) => s.gridColumns);
  const setGridScrollTop = useLibraryUIStore((s) => s.setGridScrollTop);
  const sortBy = useLibraryUIStore((s) => s.sortBy);
  const sortDirection = useLibraryUIStore((s) => s.sortDirection);
  const stackRawJpeg = useLibraryUIStore((s) => s.stackRawJpeg);
  const autoAdvance = useLibraryUIStore((s) => s.autoAdvance);

  const viewMode = propViewMode || storeViewMode;
  const setViewMode = propSetViewMode || storeSetViewMode;
  const toggleInspector = propToggleInspector || storeToggleInspector;

  const { 
    images, activeImageIndex, setActiveImageIndex, 
    updateCullingState, updateBatchCullingState, updateImageCullings,
    selectedPaths, setSelectedPaths, selectAll,
    selectionAnchorPath, setSelectionAnchorPath,
    activeFolderPath, selectedFolderPaths, filterMode,
    selectedRatingFilter,
    selectedColorFilter,
    selectedTagFilter,
    searchQuery,
    setSearchQuery,
    lastImportPaths, isViewingLastImport, rootPath, scanState,
    isArchiveOffline, checkArchiveAvailability, cullingVersion,
  } = useLibraryStore();

  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const lastFocusCheckRef = useRef<number>(0);

  const handleRetryAvailability = useCallback(async () => {
    if (isCheckingAvailability) return;
    setIsCheckingAvailability(true);
    try {
      await checkArchiveAvailability();
    } finally {
      setIsCheckingAvailability(false);
    }
  }, [isCheckingAvailability, checkArchiveAvailability]);

  // Auto-recheck archive availability when window regains focus (throttled to 1500 ms)
  useEffect(() => {
    if (!rootPath) return;
    const handleWindowFocus = () => {
      const now = Date.now();
      if (now - lastFocusCheckRef.current < 1500) return;
      lastFocusCheckRef.current = now;
      void checkArchiveAvailability();
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => window.removeEventListener('focus', handleWindowFocus);
  }, [rootPath, checkArchiveAvailability]);

  const activeCollectionId = useCollectionsStore((s) => s.activeCollectionId);
  const collectionsTree = useCollectionsStore((s) => s.collectionsTree);
  const selectCollection = useCollectionsStore((s) => s.selectCollection);
  const openExportModal = useCollectionsStore((s) => s.openExportModal);
  const sortCollectionByExif = useCollectionsStore((s) => s.sortCollectionByExif);
  const removeFromCollection = useCollectionsStore((s) => s.removeFromCollection);
  const reorderImages = useCollectionsStore((s) => s.reorderImages);
  const addToCollection = useCollectionsStore((s) => s.addToCollection);
  const createCollection = useCollectionsStore((s) => s.createCollection);

  const activeCollection = useMemo(() => {
    return activeCollectionId ? findAlbumById(collectionsTree, activeCollectionId) : null;
  }, [activeCollectionId, collectionsTree]);

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const normLastImport = React.useMemo(() => {
    return new Set(lastImportPaths.map(p => normalizePath(p)));
  }, [lastImportPaths]);

  const normActiveFolder = React.useMemo(() => {
    return activeFolderPath ? normalizePath(activeFolderPath) : null;
  }, [activeFolderPath]);

  const normRoot = React.useMemo(() => {
    return rootPath ? normalizePath(rootPath) : null;
  }, [rootPath]);

  const imageByPathMap = React.useMemo(() => {
    const m = new Map<string, LibraryImage>();
    for (const img of images) {
      m.set(normalizePath(img.path), img);
    }
    return m;
  }, [images]);

  const imagesStructureKey = React.useMemo(() => {
    if (images.length === 0) return '0';
    const first = images[0]?.path || '';
    const last = images[images.length - 1]?.path || '';
    return `${images.length}:${first}:${last}`;
  }, [images]);

  const sortedScopedPaths = React.useMemo(() => {
    // When viewing an active collection, display collection images in their exact manual order!
    if (activeCollectionId) {
      if (!activeCollection) {
        // Collection selected but tree is still loading or album not found:
        // NEVER fall through to showing all library images! Return empty array while loading.
        return [];
      }
      const allImgs = useLibraryStore.getState().images;
      const knownPaths = new Set(allImgs.map(img => normalizePath(img.path)));
      return activeCollection.images.filter(p => knownPaths.has(normalizePath(p)));
    }

    const currentImages = useLibraryStore.getState().images;
    let list: LibraryImage[];
    if (isViewingLastImport) {
      list = currentImages.filter(img => normLastImport.has(normalizePath(img.path)));
    } else if (
      selectedFolderPaths && 
      selectedFolderPaths.size > 0 && 
      !(selectedFolderPaths.size === 1 && normRoot && selectedFolderPaths.has(normRoot))
    ) {
      list = currentImages.filter((img) => {
        const p = normalizePath(img.path);
        const lastSlash = p.lastIndexOf('/');
        const dir = lastSlash > 0 ? p.substring(0, lastSlash) : p;
        return selectedFolderPaths.has(dir);
      });
    } else if (normActiveFolder && normActiveFolder !== normRoot) {
      list = currentImages.filter((img) => {
        const p = normalizePath(img.path);
        return p.startsWith(normActiveFolder + '/') || p === normActiveFolder;
      });
    } else {
      list = currentImages;
    }

    // Helper to extract a normalized comparable timestamp (ms in local time)
    const getDateKey = (img: LibraryImage): number | null => {
      const raw = img.date || img.date_modified || '';
      if (raw) {
        const match = raw.match(/^(\d{4})[-:](\d{2})[-:](\d{2})[T ](\d{2}):(\d{2}):(\d{2})/);
        if (match) {
          const baseMs = new Date(
            Number(match[1]),
            Number(match[2]) - 1,
            Number(match[3]),
            Number(match[4]),
            Number(match[5]),
            Number(match[6])
          ).getTime();
          if (!Number.isNaN(baseMs)) {
            const subsecMs = img.subsec_time ? (parseFloat('0.' + img.subsec_time) || 0) * 1000 : 0;
            return baseMs + subsecMs;
          }
        }
        const parsed = Date.parse(raw);
        if (!Number.isNaN(parsed)) {
          const subsecMs = img.subsec_time ? (parseFloat('0.' + img.subsec_time) || 0) * 1000 : 0;
          return parsed + subsecMs;
        }
      }
      if (img.mtime) {
        return img.mtime * 1000;
      }
      return null;
    };

    // Pre-cache date mappings for O(N) lookup instead of O(N log N) during sort
    let dateMap: Map<string, number | null> | null = null;
    if (sortBy === 'date' || sortBy === 'folder_date') {
      dateMap = new Map<string, number | null>();
      for (const img of list) {
        dateMap.set(img.path, getDateKey(img));
      }
    }

    let dirSegmentsMap: Map<string, string[]> | null = null;
    if (sortBy === 'folder_date') {
      dirSegmentsMap = new Map<string, string[]>();
      for (const img of list) {
        const norm = normalizePath(img.path);
        const lastSlash = norm.lastIndexOf('/');
        const dir = lastSlash > 0 ? norm.substring(0, lastSlash) : '';
        dirSegmentsMap.set(img.path, dir ? dir.split('/') : []);
      }
    }

    const dirMul = sortDirection === 'asc' ? 1 : -1;

    const sorted = list.slice().sort((a, b) => {
      // Primary sort criterion
      if (sortBy === 'filename') {
        const cmp = numericCollator.compare(a.name, b.name);
        if (cmp !== 0) return cmp * dirMul;
      } else if (sortBy === 'date') {
        const dateKeyA = dateMap ? (dateMap.get(a.path) ?? null) : getDateKey(a);
        const dateKeyB = dateMap ? (dateMap.get(b.path) ?? null) : getDateKey(b);
        if (dateKeyA == null && dateKeyB != null) return 1;
        if (dateKeyA != null && dateKeyB == null) return -1;
        if (dateKeyA != null && dateKeyB != null && dateKeyA !== dateKeyB) {
          return (dateKeyA < dateKeyB ? -1 : 1) * dirMul;
        }
      } else if (sortBy === 'folder_date') {
        const segA = dirSegmentsMap?.get(a.path) ?? [];
        const segB = dirSegmentsMap?.get(b.path) ?? [];
        const minLen = Math.min(segA.length, segB.length);
        let folderCmp = 0;
        for (let i = 0; i < minLen; i++) {
          const c = numericCollator.compare(segA[i], segB[i]);
          if (c !== 0) {
            folderCmp = c;
            break;
          }
        }
        if (folderCmp === 0 && segA.length !== segB.length) {
          folderCmp = segA.length - segB.length;
        }
        if (folderCmp !== 0) {
          return folderCmp * dirMul;
        }

        const dateKeyA = dateMap ? (dateMap.get(a.path) ?? null) : getDateKey(a);
        const dateKeyB = dateMap ? (dateMap.get(b.path) ?? null) : getDateKey(b);
        if (dateKeyA == null && dateKeyB != null) return 1;
        if (dateKeyA != null && dateKeyB == null) return -1;
        if (dateKeyA != null && dateKeyB != null && dateKeyA !== dateKeyB) {
          return (dateKeyA < dateKeyB ? -1 : 1) * dirMul;
        }
      } else if (sortBy === 'size') {
        const sizeA = a.size || 0;
        const sizeB = b.size || 0;
        if (sizeA !== sizeB) {
          return (sizeA - sizeB) * dirMul;
        }
      }

      // Deterministic tie-breaker (also the base order for the rating sort, which is
      // applied live in sortedStackedImages because ratings change while culling)
      const nameCmp = numericCollator.compare(a.name, b.name);
      if (nameCmp !== 0) return nameCmp;
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });

    return sorted.map(img => img.path);
  }, [
    activeCollectionId, activeCollection, imagesStructureKey, isViewingLastImport, 
    normLastImport, selectedFolderPaths, normActiveFolder, normRoot, 
    sortBy, sortDirection
  ]);

  const scopedImages = React.useMemo(() => {
    const result: LibraryImage[] = [];
    for (const p of sortedScopedPaths) {
      const img = imageByPathMap.get(normalizePath(p));
      if (img) result.push(img);
    }
    return result;
  }, [sortedScopedPaths, imageByPathMap]);

  const stackedScopedImages = React.useMemo(() => {
    if (!stackRawJpeg || activeCollectionId || scopedImages.length === 0) {
      return scopedImages;
    }

    interface RawStackEntry {
      rawImg: LibraryImage;
      depth0Jpegs: LibraryImage[];
      depth1Jpegs: { img: LibraryImage; folderName: string }[];
    }

    // Pass 1: Index all RAW files in current scopedImages
    const rawByDirAndStem = new Map<string, RawStackEntry>();
    const allRawEntries: RawStackEntry[] = [];

    for (const img of scopedImages) {
      const isVideo = img.is_video ?? isVideoFilename(img.name);
      if (isVideo) continue;
      const isRaw = img.is_raw ?? isRawFilename(img.name);
      if (isRaw) {
        const norm = normalizePath(img.path);
        const { dir } = getDirAndParent(norm);
        const stemLower = getBaseStem(img.name).toLowerCase();
        const entry: RawStackEntry = {
          rawImg: img,
          depth0Jpegs: [],
          depth1Jpegs: [],
        };
        rawByDirAndStem.set(`${dir}/${stemLower}`, entry);
        allRawEntries.push(entry);
      }
    }

    if (rawByDirAndStem.size === 0) {
      return scopedImages;
    }

    // Pass 2: Pair JPEGs/derivatives in current scope to RAWs in current scope
    const matchedJpegPaths = new Set<string>();

    for (const img of scopedImages) {
      const isVideo = img.is_video ?? isVideoFilename(img.name);
      if (isVideo) continue;
      const isRaw = img.is_raw ?? isRawFilename(img.name);
      if (isRaw) continue;

      const norm = normalizePath(img.path);
      const { dir, parentDir, folderName } = getDirAndParent(norm);
      const stemLower = getBaseStem(img.name).toLowerCase();

      // a) Depth 0 (same folder)
      let target = findMatchingRawEntry(rawByDirAndStem, dir, stemLower);

      if (target) {
        target.depth0Jpegs.push(img);
        matchedJpegPaths.add(norm);
        continue;
      }

      // b) Depth +1 (direct subfolder)
      if (parentDir) {
        target = findMatchingRawEntry(rawByDirAndStem, parentDir, stemLower);

        if (target) {
          target.depth1Jpegs.push({ img, folderName });
          matchedJpegPaths.add(norm);
        }
      }
    }

    if (matchedJpegPaths.size === 0) {
      return scopedImages;
    }

    const stackedRawByPath = new Map<string, LibraryImage>();

    for (const entry of allRawEntries) {
      if (entry.depth0Jpegs.length === 0 && entry.depth1Jpegs.length === 0) {
        continue;
      }

      entry.depth0Jpegs.sort((a, b) => numericCollator.compare(a.name, b.name));
      entry.depth1Jpegs.sort((a, b) => {
        const fCmp = numericCollator.compare(a.folderName, b.folderName);
        if (fCmp !== 0) return fCmp;
        return numericCollator.compare(a.img.name, b.img.name);
      });

      const matchedJpegs = [
        ...entry.depth0Jpegs,
        ...entry.depth1Jpegs.map(d => d.img),
      ];

      const stackMembers: LibraryImage[] = [entry.rawImg, ...matchedJpegs];

      const stackSubfolderLabels: string[] = [
        ...entry.depth0Jpegs.map(img => getDerivativeFormatLabel(img.name)),
        ...entry.depth1Jpegs.map(d => `${d.folderName.toUpperCase()}/${getDerivativeFormatLabel(d.img.name)}`),
      ];

      const rawCulling = entry.rawImg.culling;
      let maxRating = rawCulling.rating || 0;
      let mergedFlag = rawCulling.flag;
      let mergedColor = rawCulling.color;
      const mergedTagsSet = new Set(rawCulling.tags || []);

      for (const jpeg of matchedJpegs) {
        const jCull = jpeg.culling;
        if ((jCull.rating || 0) > maxRating) {
          maxRating = jCull.rating;
        }
        if ((mergedFlag === null || mergedFlag === 0) && jCull.flag !== null && jCull.flag !== 0) {
          mergedFlag = jCull.flag;
        }
        if (!mergedColor && jCull.color) {
          mergedColor = jCull.color;
        }
        if (jCull.tags) {
          for (const t of jCull.tags) mergedTagsSet.add(t);
        }
      }

      const mergedCulling: CullingState = {
        ...rawCulling,
        rating: maxRating,
        flag: mergedFlag,
        color: mergedColor,
        tags: Array.from(mergedTagsSet),
      };

      const stackedImg: LibraryImage = {
        ...entry.rawImg,
        culling: mergedCulling,
        stackMembers,
        stackSubfolderLabels,
      };

      stackedRawByPath.set(normalizePath(entry.rawImg.path), stackedImg);
    }

    const result: LibraryImage[] = [];
    for (const img of scopedImages) {
      const norm = normalizePath(img.path);
      if (matchedJpegPaths.has(norm)) {
        continue;
      }
      const stacked = stackedRawByPath.get(norm);
      result.push(stacked || img);
    }

    return result;
  }, [scopedImages, stackRawJpeg, activeCollectionId]);

  useEffect(() => {
    if (!stackRawJpeg) {
      setActiveStackMembersMap(new Map());
      return;
    }
    const map = new Map<string, string[]>();
    for (const img of stackedScopedImages) {
      if (img.stackMembers && img.stackMembers.length > 1) {
        map.set(normalizePath(img.path), img.stackMembers.map((m) => m.path));
      }
    }
    setActiveStackMembersMap(map);
  }, [stackedScopedImages, stackRawJpeg]);

  const parsedSearchQuery = React.useMemo(
    () => parseSearchQuery(searchQuery),
    [searchQuery]
  );

  const normRootPrefix = React.useMemo(() => {
    if (!rootPath) return undefined;
    const normRoot = normalizePath(rootPath).replace(/\/+$/, '').toLowerCase();
    return normRoot ? `${normRoot}/` : undefined;
  }, [rootPath]);

  // Rating sort runs on current culling data (merged per RAW+JPEG stack), so the order
  // follows rating/flag changes (including undo/redo) the same way filters do.
  // Collections keep their manual order.
  const sortedStackedImages = React.useMemo(() => {
    if (sortBy !== 'rating' || activeCollectionId) return stackedScopedImages;
    return sortByRating(stackedScopedImages, sortDirection);
  }, [stackedScopedImages, sortBy, sortDirection, activeCollectionId]);

  const displayedImages = React.useMemo(() => {
    return sortedStackedImages.filter(img => {
      if (!parsedSearchQuery.isEmpty && !matchesSearchQuery(img, parsedSearchQuery, normRootPrefix)) {
        return false;
      }
      if (selectedTagFilter && !img.culling.tags.includes(selectedTagFilter)) {
        return false;
      }
      if (selectedColorFilter && img.culling.color !== selectedColorFilter) {
        return false;
      }
      if (selectedRatingFilter !== null && (img.culling.rating || 0) < selectedRatingFilter) {
        return false;
      }
      if (filterMode === 'picks') return img.culling.flag === 1;
      if (filterMode === 'rejected') return img.culling.flag === -1;
      if (filterMode.startsWith('rated')) {
        const minStars = parseInt(filterMode.replace('rated', '')) || 1;
        return (img.culling.rating || 0) >= minStars;
      }
      return true; // 'all'
    });
  }, [sortedStackedImages, parsedSearchQuery, normRootPrefix, selectedTagFilter, selectedColorFilter, selectedRatingFilter, filterMode]);

  const lastCountsRef = useRef<{ tags: { name: string; count: number }[]; colors: Map<string, number>; ratings: number[] }>({
    tags: [],
    colors: new Map(),
    ratings: [0, 0, 0, 0, 0, 0],
  });
  const lastCalcTimeRef = useRef<number>(0);

  const scopedImagesRef = useRef(scopedImages);
  scopedImagesRef.current = scopedImages;

  const availableTags = React.useMemo(() => {
    const currentScoped = scopedImagesRef.current;
    const isScanning = scanState === 'scanning';
    const now = Date.now();
    if (isScanning && currentScoped.length > 2000 && now - lastCalcTimeRef.current < 1500 && lastCountsRef.current.tags.length > 0) {
      return lastCountsRef.current.tags;
    }
    const tagCounts = new Map<string, number>();
    for (const img of currentScoped) {
      for (const tag of img.culling.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
      }
    }
    const result = Array.from(tagCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    lastCountsRef.current.tags = result;
    lastCalcTimeRef.current = now;
    return result;
  }, [cullingVersion, scanState, activeFolderPath, selectedFolderPaths, activeCollectionId, isViewingLastImport, rootPath]);

  const colorCounts = React.useMemo(() => {
    const currentScoped = scopedImagesRef.current;
    const isScanning = scanState === 'scanning';
    const now = Date.now();
    if (isScanning && currentScoped.length > 2000 && now - lastCalcTimeRef.current < 1500 && lastCountsRef.current.colors.size > 0) {
      return lastCountsRef.current.colors;
    }
    const counts = new Map<string, number>();
    for (const img of currentScoped) {
      if (img.culling.color) {
        counts.set(img.culling.color, (counts.get(img.culling.color) || 0) + 1);
      }
    }
    lastCountsRef.current.colors = counts;
    return counts;
  }, [cullingVersion, scanState, activeFolderPath, selectedFolderPaths, activeCollectionId, isViewingLastImport, rootPath]);

  const ratingCounts = React.useMemo(() => {
    const currentScoped = scopedImagesRef.current;
    const isScanning = scanState === 'scanning';
    const now = Date.now();
    if (isScanning && currentScoped.length > 2000 && now - lastCalcTimeRef.current < 1500 && lastCountsRef.current.ratings.some(r => r > 0)) {
      return lastCountsRef.current.ratings;
    }
    const counts = [0, 0, 0, 0, 0, 0];
    for (const img of currentScoped) {
      const r = img.culling.rating || 0;
      for (let s = 1; s <= 5; s++) {
        if (r >= s) counts[s]++;
      }
    }
    lastCountsRef.current.ratings = counts;
    return counts;
  }, [cullingVersion, scanState, activeFolderPath, selectedFolderPaths, activeCollectionId, isViewingLastImport, rootPath]);

  const safeActiveIndex = useMemo(
    () => resolveActiveIndex(displayedImages, activeImageIndex, selectedPaths),
    [displayedImages, activeImageIndex, selectedPaths]
  );

  const activeImage = useMemo(() => {
    if (selectedPaths.size === 0) return undefined;
    const candidate = displayedImages[safeActiveIndex];
    if (candidate && selectedPaths.has(candidate.path)) {
      return candidate;
    }
    const found = displayedImages.find(img => selectedPaths.has(img.path));
    if (found) return found;
    return images.find(img => selectedPaths.has(img.path));
  }, [selectedPaths, displayedImages, safeActiveIndex, images]);

  // Sync active photo folder with libraryStore so sidebar tree highlights and scrolls to location
  useEffect(() => {
    if (activeCollectionId) {
      // Don't hijack sidebar folder selection when browsing an album
      return;
    }
    if (activeImage?.path) {
      const norm = normalizePath(activeImage.path);
      const lastSlash = norm.lastIndexOf('/');
      const folder = lastSlash > 0 ? norm.substring(0, lastSlash) : null;
      useLibraryStore.getState().setActiveImageFolder(folder);
    } else {
      useLibraryStore.getState().setActiveImageFolder(null);
    }
  }, [activeImage?.path, activeCollectionId]);

  // Path of the active photo and the list it was resolved against, to keep focus on the
  // same photo when a re-sort moves it (e.g. rating changed while sorting by rating)
  const activeAnchorRef = useRef<{ list: LibraryImage[]; path: string | null; index: number }>({ list: displayedImages, path: null, index: -1 });

  // While sorting by rating, Left/Right and auto-advance keep going through the order from before
  // the re-sorts. Ends when focus moves some other way or when the sort, stacking, filter or folder changes.
  const liveSort = sortBy === 'rating' && !activeCollectionId ? `${sortDirection}:${stackRawJpeg}` : null;
  const passRef = useRef<{ pass: CullingPass | null; liveSort: string | null }>({ pass: null, liveSort });

  const stepFocus = useCallback((delta: 1 | -1): number => {
    const { pass } = passRef.current;
    const idx = stepCullingPass(pass, displayedImages, activeImage?.path, delta);
    if (pass === null || idx === null) {
      return Math.max(0, Math.min(displayedImages.length - 1, safeActiveIndex + delta));
    }
    passRef.current.pass = { ...pass, focus: displayedImages[idx].path };
    return idx;
  }, [displayedImages, activeImage?.path, safeActiveIndex]);

  // When active folder or collection changes, always select and display the first image in the folder/collection
  const prevFolderRef = useRef(activeFolderPath);
  const prevFoldersKeyRef = useRef('');
  const prevLastImportRef = useRef(isViewingLastImport);
  const prevCollectionIdRef = useRef(activeCollectionId);
  const prevCollectionReadyRef = useRef(!!activeCollection);

  const selectedFoldersKey = useMemo(() => {
    return Array.from(selectedFolderPaths || []).sort().join(';');
  }, [selectedFolderPaths]);

  useEffect(() => {
    const collectionJustLoaded = !prevCollectionReadyRef.current && !!activeCollection;
    if (
      prevFolderRef.current !== activeFolderPath || 
      prevFoldersKeyRef.current !== selectedFoldersKey ||
      prevLastImportRef.current !== isViewingLastImport ||
      prevCollectionIdRef.current !== activeCollectionId ||
      collectionJustLoaded
    ) {
      prevFolderRef.current = activeFolderPath;
      prevFoldersKeyRef.current = selectedFoldersKey;
      prevLastImportRef.current = isViewingLastImport;
      prevCollectionIdRef.current = activeCollectionId;
      prevCollectionReadyRef.current = !!activeCollection;
      activeAnchorRef.current.path = null; // start at the first photo instead of following the old one
      passRef.current.pass = null;
      setGridScrollTop(0);
      
      const isPendingSelectAll = useLibraryStore.getState().pendingSelectAll;
      if (isPendingSelectAll) {
        useLibraryStore.getState().setPendingSelectAll(false);
        setActiveImageIndex(0);
        return;
      }

      if (displayedImages.length > 0) {
        setActiveImageIndex(0);
        setSelectedPaths(new Set([displayedImages[0].path]));
      } else {
        setActiveImageIndex(0);
        setSelectedPaths(new Set());
      }
    }
  }, [activeFolderPath, selectedFoldersKey, isViewingLastImport, activeCollectionId, activeCollection, displayedImages, setActiveImageIndex, setSelectedPaths, setGridScrollTop]);

  // Safeguard: keep activeImageIndex and selection synchronized when displayedImages changes (e.g. filter change or deletes)
  useEffect(() => {
    if (displayedImages.length > 0) {
      const anchor = activeAnchorRef.current;
      if (anchor.list !== displayedImages) {
        // With a multi-selection the stored index may now point at another selected photo;
        // follow the previously active photo by path as long as it is still selected and
        // nothing else (navigation, auto-advance) has moved focus in the meantime
        const movedIdx = findMovedActiveIndex(displayedImages, anchor, activeImageIndex, selectedPaths);
        const focus = displayedImages[movedIdx !== -1 ? movedIdx : safeActiveIndex]?.path;
        passRef.current = {
          pass: liveSort !== null && passRef.current.liveSort === liveSort
            ? updateCullingPass(passRef.current.pass, anchor.list, displayedImages, focus)
            : null,
          liveSort,
        };
        anchor.list = displayedImages;
        if (movedIdx !== -1 && movedIdx !== safeActiveIndex) {
          anchor.index = movedIdx;
          setActiveImageIndex(movedIdx);
          return;
        }
      } else if (passRef.current.pass && passRef.current.pass.focus !== displayedImages[safeActiveIndex]?.path) {
        passRef.current.pass = null; // focus was moved some other way
      }
      anchor.path = displayedImages[safeActiveIndex]?.path ?? null;
      anchor.index = safeActiveIndex;

      if (activeImageIndex !== safeActiveIndex) {
        setActiveImageIndex(safeActiveIndex);
      }

      const currentAtIdx = displayedImages[safeActiveIndex];

      // Normalized set of selected paths to prevent casing mismatches
      const normSelectedPaths = new Set(Array.from(selectedPaths).map(p => normalizePath(p)));
      const isCurrentSelected = currentAtIdx && normSelectedPaths.has(normalizePath(currentAtIdx.path));

      if (!isCurrentSelected) {
        // 1. Falls das bisher ausgewählte Bild noch in displayedImages existiert (nur verschobener Index), folge ihm:
        const survivingIdx = normSelectedPaths.size > 0
          ? displayedImages.findIndex((img) => normSelectedPaths.has(normalizePath(img.path)))
          : -1;

        if (survivingIdx !== -1) {
          if (survivingIdx !== activeImageIndex) {
            setActiveImageIndex(survivingIdx);
          }
        } else if (
          activeImageIndex >= displayedImages.length ||
          viewMode === 'loupe' ||
          viewMode === 'fullscreen' ||
          selectedPaths.size > 0
        ) {
          // 2. Falls das ausgewählte Bild selbst gelöscht wurde (oder der Index out-of-bounds ist), wähle den Nachrücker am geclampten Index:
          const clampedIdx = Math.max(0, Math.min(activeImageIndex, displayedImages.length - 1));
          const fallbackImg = displayedImages[clampedIdx];
          if (fallbackImg) {
            setActiveImageIndex(clampedIdx);
            setSelectedPaths(new Set([fallbackImg.path]));
          }
        }
      }
    } else if (displayedImages.length === 0 && (viewMode === 'loupe' || viewMode === 'fullscreen')) {
      // Keine Bilder mehr in der aktuellen Ansicht -> zurück zu Grid
      setViewMode('grid');
      if (selectedPaths.size > 0) {
        setSelectedPaths(new Set());
        setActiveImageIndex(0);
      }
    }
  }, [displayedImages, activeImageIndex, safeActiveIndex, setActiveImageIndex, setSelectedPaths, viewMode, setViewMode, selectedPaths, liveSort]);

  // In Grid or Fullscreen mode, keep activeDisplayedImage synced to activeImage (respecting stackDefaultMaster)
  const stackDefaultMaster = useSettingsStore((s) => s.stackDefaultMaster);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const hasRestoredInitialPhotoRef = useRef(false);

  // Restore last active photo once after initial archive load when rememberLastFolder is enabled
  useEffect(() => {
    if (hasRestoredInitialPhotoRef.current || !rootPath || isLoading || displayedImages.length === 0) {
      return;
    }
    hasRestoredInitialPhotoRef.current = true;

    const { rememberLastFolder, lastActiveImagePath } = useSettingsStore.getState();
    if (!rememberLastFolder || !lastActiveImagePath) return;
    if (normalizePath(lastActiveImagePath.rootPath) !== normalizePath(rootPath)) return;

    const targetNorm = normalizePath(lastActiveImagePath.path);
    const foundIdx = displayedImages.findIndex(
      (img) =>
        normalizePath(img.path) === targetNorm ||
        (img.stackMembers?.some((m) => normalizePath(m.path) === targetNorm) ?? false)
    );
    if (foundIdx !== -1) {
      const targetImg = displayedImages[foundIdx];
      setActiveImageIndex(foundIdx);
      setSelectedPaths(new Set([targetImg.path]));
    }
  }, [rootPath, isLoading, displayedImages, setActiveImageIndex, setSelectedPaths]);

  // Persist last active photo whenever the active selection changes (after initial restore check)
  useEffect(() => {
    if (!hasRestoredInitialPhotoRef.current || !rootPath) return;
    const activeImg = activeImage ?? (displayedImages.length > 0 && selectedPaths.size > 0 ? displayedImages[safeActiveIndex] : undefined);
    if (activeImg) {
      useSettingsStore.getState().setLastActiveImagePath({ rootPath, path: activeImg.path });
    }
  }, [rootPath, activeImage, displayedImages, safeActiveIndex, selectedPaths.size]);

  useEffect(() => {
    if (viewMode !== 'loupe' && viewMode !== 'compare') {
      if (activeImage?.stackMembers && activeImage.stackMembers.length > 1) {
        const prefIdx = getPreferredStackVariantIndex(activeImage, stackDefaultMaster);
        const masterMember = activeImage.stackMembers[prefIdx] || activeImage;
        useLibraryStore.getState().setActiveDisplayedImage({
          ...masterMember,
          culling: activeImage.culling,
          stackMembers: activeImage.stackMembers,
          stackSubfolderLabels: activeImage.stackSubfolderLabels,
        });
      } else {
        useLibraryStore.getState().setActiveDisplayedImage(activeImage ?? null);
      }
    }
  }, [viewMode, activeImage, stackDefaultMaster]);

  const expandWithStackMembers = useCallback((paths: string[]): string[] => {
    if (!stackRawJpeg) return paths;
    const result = new Set<string>();
    const displayedMap = new Map<string, LibraryImage[]>();
    for (const img of displayedImages) {
      if (img.stackMembers && img.stackMembers.length > 0) {
        displayedMap.set(normalizePath(img.path), img.stackMembers);
      }
    }
    for (const p of paths) {
      result.add(p);
      const members = displayedMap.get(normalizePath(p));
      if (members) {
        for (const m of members) {
          result.add(m.path);
        }
      }
    }
    return Array.from(result);
  }, [stackRawJpeg, displayedImages]);

  const handleRotate = useCallback(async (direction: 'cw' | 'ccw') => {
    if (!activeImage) return;
    const initialPaths = selectedPaths.has(activeImage.path) && selectedPaths.size > 1
      ? Array.from(selectedPaths)
      : [activeImage.path];

    const targetPaths = expandWithStackMembers(initialPaths);

    try {
      const res = await trackCullingWrite(
        invoke<Array<{ path: string; culling: CullingState }>>('rotate_images', {
          paths: targetPaths,
          direction,
        })
      );
      if (res && res.length > 0) {
        updateImageCullings(res);
        recordRotationUndo(targetPaths, direction);
      }
    } catch (err) {
      console.error('Failed to rotate images:', err);
      useToastStore.getState().showError(
        t('errors.cullingSaveFailedDesc', { defaultValue: 'Die Sidecar-Datei (.rrdata) konnte nicht geschrieben werden.' }),
        t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
      );
    }
  }, [activeImage, selectedPaths, updateImageCullings, expandWithStackMembers, t]);

  // `undefined` keeps the current value, so rating a photo (flag undefined) differs from clearing its flag (null)
  const handleCulling = useCallback((newFlag: number | null | undefined, newRating?: number) => {
    if (!activeImage) return;
    const flag = newFlag === undefined ? (activeImage.culling.flag || null) : newFlag;
    const rating = newRating ?? activeImage.culling.rating ?? 0;
    
    const initialPaths = selectedPaths.has(activeImage.path) && selectedPaths.size > 1
      ? Array.from(selectedPaths)
      : [activeImage.path];

    const targetPaths = expandWithStackMembers(initialPaths);
    const beforeMap = captureCullingSnapshots(targetPaths);

    if (targetPaths.length > 1) {
      updateBatchCullingState(targetPaths, { flag, rating });
      const afterMap = captureCullingSnapshots(targetPaths);
      recordCullingUndo(targetPaths, (p) => beforeMap.get(p), (p) => afterMap.get(p));

      trackCullingWrite(
        invoke<{ total: number; succeeded: number; failed: number }>('set_culling_state_batch', {
          paths: targetPaths,
          flag: flag === null ? 0 : flag,
          rating,
          color: null,
        })
      ).then((res) => {
        if (res && res.failed > 0) {
          useToastStore.getState().showWarning(
            t('errors.batchSaveFailed', { failed: res.failed, total: res.total, defaultValue: `Fehler beim Speichern von ${res.failed} von ${res.total} Dateien.` }),
            t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
          );
        }
      }).catch((err) => {
        console.error('Failed to save batch culling state:', err);
        useToastStore.getState().showError(
          t('errors.cullingSaveFailedDesc', { defaultValue: 'Die Sidecar-Datei (.rrdata) konnte nicht geschrieben werden.' }),
          t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
        );
      });
    } else {
      const globalIndex = images.findIndex(img => img.path === activeImage.path);
      if (globalIndex !== -1) updateCullingState(globalIndex, { flag, rating });
      const afterMap = captureCullingSnapshots(targetPaths);
      recordCullingUndo(targetPaths, (p) => beforeMap.get(p), (p) => afterMap.get(p));
      
      trackCullingWrite(
        invoke('set_culling_state', { 
          path: activeImage.path,
          flag,
          rating,
          color: activeImage.culling.color,
          tags: activeImage.culling.tags,
        })
      ).catch((err) => {
        console.error('Failed to save culling state:', err);
        useToastStore.getState().showError(
          t('errors.cullingSaveFailedDesc', { defaultValue: 'Die Sidecar-Datei (.rrdata) konnte nicht geschrieben werden.' }),
          t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
        );
      });
    }

    // Auto-advance after a rating, pick or reject, but not after clearing the flag.
    // Only for single selection (even when expanded to stack members); CompareViewer handles its own reject auto-advance
    if (viewMode !== 'compare' && autoAdvance && newFlag !== null && initialPaths.length === 1) {
      const nextIdx = stepFocus(1);
      if (nextIdx !== safeActiveIndex && displayedImages[nextIdx]) {
        setActiveImageIndex(nextIdx);
        setSelectedPaths(new Set([displayedImages[nextIdx].path]));
      }
    }
  }, [activeImage, selectedPaths, images, viewMode, autoAdvance, safeActiveIndex, stepFocus, displayedImages, updateBatchCullingState, updateCullingState, setActiveImageIndex, setSelectedPaths, expandWithStackMembers, t]);

  const handleSetColor = useCallback((newColor: string | null) => {
    if (!activeImage) return;

    const initialPaths = selectedPaths.has(activeImage.path) && selectedPaths.size > 1
      ? Array.from(selectedPaths)
      : [activeImage.path];

    const targetPaths = expandWithStackMembers(initialPaths);
    const beforeMap = captureCullingSnapshots(targetPaths);

    if (targetPaths.length > 1) {
      updateBatchCullingState(targetPaths, { color: newColor });
      const afterMap = captureCullingSnapshots(targetPaths);
      recordCullingUndo(targetPaths, (p) => beforeMap.get(p), (p) => afterMap.get(p));

      trackCullingWrite(
        invoke<{ total: number; succeeded: number; failed: number }>('set_culling_state_batch', {
          paths: targetPaths,
          color: newColor || 'none',
        })
      ).then((res) => {
        if (res && res.failed > 0) {
          useToastStore.getState().showWarning(
            t('errors.batchSaveFailed', { failed: res.failed, total: res.total, defaultValue: `Fehler beim Speichern von ${res.failed} von ${res.total} Dateien.` }),
            t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
          );
        }
      }).catch((err) => {
        console.error('Failed to set batch color:', err);
        useToastStore.getState().showError(
          t('errors.cullingSaveFailedDesc', { defaultValue: 'Die Sidecar-Datei (.rrdata) konnte nicht geschrieben werden.' }),
          t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
        );
      });
    } else {
      const globalIndex = images.findIndex(img => img.path === activeImage.path);
      if (globalIndex !== -1) updateCullingState(globalIndex, { color: newColor });
      const afterMap = captureCullingSnapshots(targetPaths);
      recordCullingUndo(targetPaths, (p) => beforeMap.get(p), (p) => afterMap.get(p));

      trackCullingWrite(
        invoke('set_culling_state', { 
          path: activeImage.path,
          flag: activeImage.culling.flag,
          rating: activeImage.culling.rating,
          color: newColor,
          tags: activeImage.culling.tags,
        })
      ).catch((err) => {
        console.error('Failed to set color:', err);
        useToastStore.getState().showError(
          t('errors.cullingSaveFailedDesc', { defaultValue: 'Die Sidecar-Datei (.rrdata) konnte nicht geschrieben werden.' }),
          t('errors.cullingSaveFailed', { defaultValue: 'Fehler beim Speichern' })
        );
      });
    }
  }, [activeImage, selectedPaths, images, updateBatchCullingState, updateCullingState, expandWithStackMembers, t]);

  const rejectedImages = React.useMemo(() => {
    if (!stackRawJpeg) {
      return scopedImages.filter(i => i.culling.flag === -1);
    }
    const result: LibraryImage[] = [];
    const seen = new Set<string>();
    for (const img of displayedImages) {
      if (img.culling.flag === -1) {
        if (img.stackMembers && img.stackMembers.length > 0) {
          for (const m of img.stackMembers) {
            const norm = normalizePath(m.path);
            if (!seen.has(norm)) {
              seen.add(norm);
              result.push(m);
            }
          }
        } else {
          const norm = normalizePath(img.path);
          if (!seen.has(norm)) {
            seen.add(norm);
            result.push(img);
          }
        }
      }
    }
    return result;
  }, [scopedImages, displayedImages, stackRawJpeg]);
  const rejectedCount = rejectedImages.length;
  const stagedDeleteFolderPaths = useLibraryStore((s) => s.stagedDeleteFolderPaths);
  const totalRejectedCount = rejectedCount + stagedDeleteFolderPaths.size;

  const handleDeleteRejected = useCallback(async () => {
    const topStagedFolders = getTopLevelSelectedPaths(stagedDeleteFolderPaths);
    const stagedCount = topStagedFolders.length;

    if (rejectedCount === 0 && stagedCount === 0) return;

    // Check if archive root, staged folders, or rejected images reside on a network share / NAS
    const checkPaths = [
      rootPath,
      ...topStagedFolders,
      ...rejectedImages.slice(0, 10).map(i => i.path)
    ].filter(Boolean) as string[];

    const isNetwork = await invoke<boolean>('are_any_network_paths', { paths: checkPaths }).catch((err) => {
      console.error('Failed to check network path in delete rejected:', err);
      return false;
    });

    let confirmTitle = '';
    let confirmMessage = '';

    if (stagedCount > 0 && rejectedCount > 0) {
      confirmTitle = isNetwork
        ? t('delete.multiNasConfirmTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
        : t('delete.mixedConfirmTitle', {
            folderCount: stagedCount,
            photoCount: rejectedCount,
            defaultValue: `${stagedCount} Ordner und ${rejectedCount} Foto(s) in den Papierkorb verschieben?`
          });
      confirmMessage = isNetwork
        ? t('delete.mixedNasConfirmMessage', {
            folderCount: stagedCount,
            photoCount: rejectedCount,
            defaultValue: `Es sind ${stagedCount} Ordner und ${rejectedCount} verworfene Foto(s) zum Löschen vorgemerkt, die ganz oder teilweise auf einer Netzwerkfreigabe (NAS) liegen.\n\nDateien und Ordner auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nSie werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du sie jetzt wirklich unwiderruflich löschen?`
          })
        : t('delete.mixedLocalConfirmMessage', {
            folderCount: stagedCount,
            photoCount: rejectedCount,
            defaultValue: `Möchtest du ${stagedCount} vorgemerkte(n) Ordner und ${rejectedCount} verworfene(s) Foto(s) wirklich in den Papierkorb verschieben?`
          });
    } else if (stagedCount > 0) {
      confirmTitle = isNetwork
        ? t('folderDelete.multiNasTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
        : t('folderDelete.multiLocalTitle', {
            count: stagedCount,
            defaultValue: `${stagedCount} Ordner in den Papierkorb verschieben?`
          });
      confirmMessage = isNetwork
        ? t('folderDelete.multiNasMessage', {
            count: stagedCount,
            photoCount: 0,
            defaultValue: `Die ${stagedCount} ausgewählten Ordner liegen auf einer Netzwerkfreigabe (NAS).\n\nDateien und Ordner auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nSie werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du diese ${stagedCount} Ordner jetzt wirklich unwiderruflich löschen?`
          })
        : t('folderDelete.multiLocalMessage', {
            count: stagedCount,
            photoCount: 0,
            defaultValue: `Möchtest du die ${stagedCount} vorgemerkten Ordner und alle darin enthaltenen Dateien wirklich in den Papierkorb verschieben?`
          });
    } else {
      confirmTitle = isNetwork
        ? t('delete.nasConfirmTitle', { defaultValue: '⚠️ ACHTUNG: Dauerhaftes Löschen auf NAS / Netzwerk' })
        : t('delete.confirmTitle', { defaultValue: 'In den Papierkorb verschieben' });
      confirmMessage = isNetwork
        ? t('delete.nasConfirmMessage', {
            count: rejectedCount,
            defaultValue: `Die ${rejectedCount} verworfenen Bilder liegen auf einer Netzwerkfreigabe (NAS).\n\nDateien auf Netzwerklaufwerken können NICHT in den Papierkorb verschoben werden!\n\nSie werden DAUERHAFT und UNWIDERRUFLICH von der Festplatte gelöscht.\n\nMöchtest du diese ${rejectedCount} Bilder jetzt wirklich unwiderruflich löschen?`
          })
        : t('delete.confirmMessage', {
            count: rejectedCount,
            defaultValue: `Möchtest du ${rejectedCount} verworfene(s) Bild(er) in den Papierkorb verschieben?`
          });
    }

    let stackedRawFiles: LibraryImage[] = [];
    let stackedJpegFiles: LibraryImage[] = [];
    let standaloneRejectedFiles: LibraryImage[] = [];

    if (stackRawJpeg) {
      const stackedRawPaths = new Set<string>();
      const stackedJpegPaths = new Set<string>();

      for (const img of displayedImages) {
        if (img.culling.flag === -1 && img.stackMembers && img.stackMembers.length > 1) {
          const rawMember = img.stackMembers[0];
          const jpegMembers = img.stackMembers.slice(1);
          if (rawMember) {
            stackedRawPaths.add(normalizePath(rawMember.path));
            stackedRawFiles.push(rawMember);
          }
          for (const j of jpegMembers) {
            stackedJpegPaths.add(normalizePath(j.path));
            stackedJpegFiles.push(j);
          }
        }
      }

      standaloneRejectedFiles = rejectedImages.filter(img => {
        const norm = normalizePath(img.path);
        return !stackedRawPaths.has(norm) && !stackedJpegPaths.has(norm);
      });
    }

    const hasStackedPairs = stackedRawFiles.length > 0 && stackedJpegFiles.length > 0;
    const totalCount = rejectedImages.length;
    const onlyRawCount = stackedRawFiles.length + standaloneRejectedFiles.filter(f => f.is_raw ?? isRawFilename(f.name)).length;
    const onlyJpegCount = stackedJpegFiles.length + standaloneRejectedFiles.filter(f => !(f.is_raw ?? isRawFilename(f.name))).length;

    const choices = hasStackedPairs ? [
      {
        id: 'all',
        label: t('delete.choiceAll', { count: totalCount, defaultValue: `Alle Dateien im Stapel löschen (${totalCount})` }),
        description: t('delete.choiceAllDesc', { defaultValue: 'Löscht RAW- und zugehörige JPEG-Dateien.' }),
      },
      {
        id: 'only_raw',
        label: t('delete.choiceOnlyRaw', { count: onlyRawCount, defaultValue: `Nur RAW-Dateien der Stapel löschen (${onlyRawCount})` }),
        description: t('delete.choiceOnlyRawDesc', { defaultValue: 'Behält die JPEGs und hebt deren Verworfen-Status auf.' }),
      },
      {
        id: 'only_jpeg',
        label: t('delete.choiceOnlyJpeg', { count: onlyJpegCount, defaultValue: `Nur JPEG-Dateien der Stapel löschen (${onlyJpegCount})` }),
        description: t('delete.choiceOnlyJpegDesc', { defaultValue: 'Behält die RAW-Dateien und hebt deren Verworfen-Status auf.' }),
      },
    ] : undefined;

    const choice = await useDialogStore.getState().confirmWithChoice({
      title: confirmTitle,
      message: confirmMessage,
      confirmLabel: isNetwork
        ? t('delete.nasOkLabel', { defaultValue: 'Unwiderruflich löschen' })
        : t('delete.okLabel', { defaultValue: 'In den Papierkorb' }),
      cancelLabel: t('delete.cancelLabel', { defaultValue: 'Abbrechen' }),
      choices,
      defaultChoiceId: 'all',
    });

    if (!choice) return;

    let imagesToDelete = rejectedImages;
    let imagesToUnreject: LibraryImage[] = [];

    if (choice === 'only_raw') {
      imagesToDelete = [...stackedRawFiles, ...standaloneRejectedFiles.filter(f => f.is_raw ?? isRawFilename(f.name))];
      imagesToUnreject = stackedJpegFiles;
    } else if (choice === 'only_jpeg') {
      imagesToDelete = [...stackedJpegFiles, ...standaloneRejectedFiles.filter(f => !(f.is_raw ?? isRawFilename(f.name)))];
      imagesToUnreject = stackedRawFiles;
    }

    if (imagesToUnreject.length > 0) {
      const unrejectPaths = imagesToUnreject.map(i => i.path);
      updateBatchCullingState(unrejectPaths, { flag: null });
      trackCullingWrite(
        invoke('set_culling_state_batch', {
          paths: unrejectPaths,
          flag: 0,
          rating: null,
          color: null,
        })
      ).catch((err) => console.error('Failed to unreject kept stack members:', err));
    }

    try {
      const normStagedTargets = topStagedFolders.map(p => normalizePath(p));
      const isUnderAnyStaged = (p: string) => {
        const norm = normalizePath(p);
        return normStagedTargets.some(t => norm.startsWith(t + '/') || norm === t);
      };

      // Determine successor in displayedImages before deleting
      const toDeleteNormSet = new Set(imagesToDelete.map(i => normalizePath(i.path)));
      const isDeletingPath = (p: string) => {
        const norm = normalizePath(p);
        return toDeleteNormSet.has(norm) || isUnderAnyStaged(p);
      };

      let nextCandidatePath: string | null = null;
      for (let i = activeImageIndex; i < displayedImages.length; i++) {
        if (!isDeletingPath(displayedImages[i].path)) {
          nextCandidatePath = displayedImages[i].path;
          break;
        }
      }
      if (!nextCandidatePath) {
        for (let i = activeImageIndex - 1; i >= 0; i--) {
          if (!isDeletingPath(displayedImages[i].path)) {
            nextCandidatePath = displayedImages[i].path;
            break;
          }
        }
      }

      // 1. Delete staged folders if any
      if (topStagedFolders.length > 0) {
        await invoke('delete_folders', {
          paths: topStagedFolders,
          toTrash: !isNetwork,
          archiveRoot: rootPath || null,
        });
        for (const fp of topStagedFolders) {
          useLibraryStore.getState().removeFolder(fp);
        }
        useLibraryStore.getState().clearStagedDeleteFolders();

        const currentImages = useLibraryStore.getState().images;
        const stagedFolderImages = currentImages.filter(i => isUnderAnyStaged(i.path)).map(i => i.path);
        if (stagedFolderImages.length > 0) {
          useLibraryStore.getState().removeImages(stagedFolderImages);
          useCollectionsStore.getState().pruneDeletedPaths(stagedFolderImages);
        }
      }

      // 2. Delete remaining rejected images outside deleted folders
      const remainingRejectedImages = imagesToDelete.filter(img => !isUnderAnyStaged(img.path));
      let deletedPhotosCount = 0;

      if (remainingRejectedImages.length > 0) {
        const result = await invoke<{ deleted: string[]; failed: [string, string][] }>('delete_files', {
          paths: remainingRejectedImages.map(i => i.path),
          toTrash: !isNetwork,
          archiveRoot: rootPath || null,
        });

        deletedPhotosCount = result.deleted.length;
        useLibraryStore.getState().removeImages(result.deleted);
        useCollectionsStore.getState().pruneDeletedPaths(result.deleted);

        if (result.failed.length > 0) {
          const firstErr = result.failed[0][1];
          useToastStore.getState().showWarning(
            t('delete.partialFailed', {
              failed: result.failed.length,
              total: remainingRejectedImages.length,
              error: firstErr,
              defaultValue: `${result.failed.length} von ${remainingRejectedImages.length} Datei(en) konnten nicht gelöscht werden: ${firstErr}`
            })
          );
        }
      }

      // Update selection to successor, or fallback to grid if no images remain
      const remainingImagesCount = displayedImages.filter(img => !toDeleteNormSet.has(normalizePath(img.path)) && !isUnderAnyStaged(img.path)).length;
      if (remainingImagesCount === 0) {
        setViewMode('grid');
        setSelectedPaths(new Set());
        setActiveImageIndex(0);
      } else if (nextCandidatePath) {
        setSelectedPaths(new Set([nextCandidatePath]));
      } else if (viewMode !== 'grid') {
        setViewMode('grid');
        setSelectedPaths(new Set());
        setActiveImageIndex(0);
      }

      if (deletedPhotosCount > 0 || stagedCount > 0) {
        if (stagedCount > 0 && deletedPhotosCount > 0) {
          const toastMsg = isNetwork
            ? t('delete.mixedNasSuccessToast', { folderCount: stagedCount, photoCount: deletedPhotosCount, defaultValue: `${stagedCount} Ordner und ${deletedPhotosCount} Bild(er) dauerhaft vom Netzwerklaufwerk gelöscht.` })
            : t('delete.mixedLocalSuccessToast', { folderCount: stagedCount, photoCount: deletedPhotosCount, defaultValue: `${stagedCount} Ordner und ${deletedPhotosCount} Bild(er) in den Papierkorb verschoben.` });
          useToastStore.getState().showSuccess(toastMsg);
        } else if (stagedCount > 0) {
          const toastMsg = isNetwork
            ? t('folderDelete.nasSuccessToast', { count: stagedCount, defaultValue: `${stagedCount} Ordner dauerhaft vom Netzwerklaufwerk gelöscht.` })
            : t('folderDelete.localSuccessToast', { count: stagedCount, defaultValue: `${stagedCount} Ordner in den Papierkorb verschoben.` });
          useToastStore.getState().showSuccess(toastMsg);
        } else {
          const toastMsg = isNetwork
            ? t('delete.nasSuccessToast', { count: deletedPhotosCount, defaultValue: `${deletedPhotosCount} Bild(er) dauerhaft vom Netzwerklaufwerk gelöscht.` })
            : t('delete.localSuccessToast', { count: deletedPhotosCount, defaultValue: `${deletedPhotosCount} Bild(er) in den Papierkorb verschoben.` });
          useToastStore.getState().showSuccess(toastMsg);
        }
      }
    } catch (err) {
      console.error('Failed to delete rejected images:', err);
      useToastStore.getState().showError(
        t('delete.failedError', { defaultValue: 'Löschen fehlgeschlagen: ' }) + String(err)
      );
    }
  }, [
    rejectedCount, stagedDeleteFolderPaths, rootPath, rejectedImages, t,
    displayedImages, stackRawJpeg, activeImageIndex, viewMode, setViewMode,
    setSelectedPaths, setActiveImageIndex, updateBatchCullingState
  ]);

  const handleItemClick = useCallback((e: React.MouseEvent, clickedIndex: number, img: LibraryImage) => {
    const isMod = e.metaKey || e.ctrlKey;
    const isShift = e.shiftKey;

    if (isShift) {
      // Range from the anchor to the clicked photo; Shift replaces the selection,
      // Ctrl/Cmd+Shift adds the range to it. The anchor itself stays put.
      const orderedPaths = displayedImages.map((di) => di.path);
      const anchorIdx = resolveAnchorIndex(orderedPaths, selectionAnchorPath, activeImageIndex);
      setSelectedPaths(computeRangeSelection(orderedPaths, anchorIdx, clickedIndex, isMod ? selectedPaths : undefined));
      // Pin the resolved anchor so chained Shift+clicks keep extending from it
      setSelectionAnchorPath(orderedPaths[anchorIdx] ?? img.path);
      setActiveImageIndex(clickedIndex);
    } else if (isMod) {
      const nextSelected = new Set(selectedPaths);
      const isCurrentlySelected = nextSelected.has(img.path);

      if (isCurrentlySelected) {
        // Deselect clicked item
        nextSelected.delete(img.path);
        setSelectedPaths(nextSelected);

        // If the active item was deselected, shift active index to nearest remaining selected photo
        if (clickedIndex === activeImageIndex) {
          if (nextSelected.size > 0) {
            let nearestIdx = -1;
            for (let dist = 1; dist < displayedImages.length; dist++) {
              const fwd = clickedIndex + dist;
              if (fwd < displayedImages.length && nextSelected.has(displayedImages[fwd].path)) {
                nearestIdx = fwd;
                break;
              }
              const bwd = clickedIndex - dist;
              if (bwd >= 0 && nextSelected.has(displayedImages[bwd].path)) {
                nearestIdx = bwd;
                break;
              }
            }
            if (nearestIdx !== -1) {
              setActiveImageIndex(nearestIdx);
            }
          }
        }
      } else {
        // Add clicked item to selection and set as primary active item
        nextSelected.add(img.path);
        setSelectedPaths(nextSelected);
        setActiveImageIndex(clickedIndex);
      }
      // A Ctrl/Cmd+click (select or deselect) moves the range anchor, like Explorer/Finder
      setSelectionAnchorPath(img.path);
    } else {
      // Single selection (also becomes the range anchor)
      setSelectedPaths(new Set([img.path]));
      setActiveImageIndex(clickedIndex);
    }
  }, [activeImageIndex, displayedImages, selectedPaths, selectionAnchorPath, setSelectedPaths, setSelectionAnchorPath, setActiveImageIndex]);

  const handleSortByExif = useCallback(async () => {
    if (!activeCollection) return;
    try {
      await sortCollectionByExif(activeCollection.id);
      useToastStore.getState().showSuccess(
        t('collections.sortedByExifSuccess', { defaultValue: 'Sammlung nach EXIF-Aufnahmedatum sortiert.' }),
        t('collections.sorted', { defaultValue: 'Sortiert' })
      );
    } catch (err) {
      console.error('Failed to sort collection by EXIF:', err);
      useToastStore.getState().showError(
        String(err),
        t('errors.sortFailed', { defaultValue: 'Sortierung fehlgeschlagen' })
      );
    }
  }, [activeCollection, sortCollectionByExif, t]);

  const handleRemoveFromCollection = useCallback(async (albumId: string, matchCount?: number, totalSelected?: number) => {
    const targetPaths = selectedPaths.size > 0
      ? Array.from(selectedPaths)
      : (activeImage ? [activeImage.path] : []);

    if (targetPaths.length === 0) return;

    try {
      await removeFromCollection(albumId, targetPaths);
      const targetAlbum = findAlbumById(collectionsTree, albumId);
      const albumName = targetAlbum?.name || t('collections.defaultName');

      const total = totalSelected ?? targetPaths.length;
      const count = matchCount ?? targetPaths.length;

      if (total > 1 && count < total) {
        useToastStore.getState().showSuccess(
          t('collections.removedPartialFromAlbum', {
            count,
            total,
            notIn: total - count,
            name: albumName,
            defaultValue: `${count} von ${total} ausgewählten Fotos aus „${albumName}“ entfernt (${total - count} Foto(s) nicht enthalten).`,
          })
        );
      } else {
        useToastStore.getState().showSuccess(
          t('collections.removedCountFromAlbum', {
            count,
            name: albumName,
            defaultValue: `${count} Foto(s) aus „${albumName}“ entfernt.`,
          })
        );
      }
    } catch (err) {
      console.error('Failed to remove from collection:', err);
      useToastStore.getState().showError(String(err));
    }
  }, [selectedPaths, activeImage, removeFromCollection, collectionsTree, t]);

  const handleRemoveFromAllCollections = useCallback(async (albumIds: string[]) => {
    const targetPaths = selectedPaths.size > 0
      ? Array.from(selectedPaths)
      : (activeImage ? [activeImage.path] : []);

    if (targetPaths.length === 0 || albumIds.length === 0) return;

    try {
      for (const id of albumIds) {
        await removeFromCollection(id, targetPaths);
      }
      useToastStore.getState().showSuccess(
        t('collections.removedFromAllCount', {
          count: targetPaths.length,
          albumCount: albumIds.length,
          defaultValue: `${targetPaths.length} Foto(s) aus allen ${albumIds.length} Sammlungen entfernt.`,
        })
      );
    } catch (err) {
      console.error('Failed to remove from all collections:', err);
      useToastStore.getState().showError(String(err));
    }
  }, [selectedPaths, activeImage, removeFromCollection, t]);

  const handleReorderInCollection = useCallback(async (sourcePath: string, targetPath: string, isAfter: boolean) => {
    if (!activeCollection) return;
    const normSource = normalizePath(sourcePath);
    const normTarget = normalizePath(targetPath);
    if (normSource === normTarget) return;

    const currentImages = [...activeCollection.images];
    const normSelected = new Set(Array.from(selectedPaths).map(p => normalizePath(p)));

    // Find moving items based on normalized paths, but keep original strings from activeCollection.images
    const movingNormalized = normSelected.has(normSource) && normSelected.size > 1
      ? normSelected
      : new Set([normSource]);

    if (movingNormalized.has(normTarget)) return;

    const movingItems = currentImages.filter(p => movingNormalized.has(normalizePath(p)));
    const remaining = currentImages.filter(p => !movingNormalized.has(normalizePath(p)));

    let insertIdx = remaining.findIndex(p => normalizePath(p) === normTarget);
    if (insertIdx === -1) {
      insertIdx = remaining.length;
    } else if (isAfter) {
      insertIdx += 1;
    }

    remaining.splice(insertIdx, 0, ...movingItems);
    await reorderImages(activeCollection.id, remaining);
  }, [activeCollection, selectedPaths, reorderImages]);

  const handleAddToCollection = useCallback(async (albumId: string) => {
    const targetPaths = selectedPaths.size > 0
      ? Array.from(selectedPaths)
      : (activeImage ? [activeImage.path] : []);

    if (targetPaths.length === 0) return;

    try {
      await addToCollection(albumId, targetPaths);
      const targetAlbum = findAlbumById(collectionsTree, albumId);
      const albumName = targetAlbum?.name || t('collections.defaultName');
      useToastStore.getState().showSuccess(
        t('collections.addedToCollection', {
          count: targetPaths.length,
          name: albumName,
          defaultValue: `${targetPaths.length} Foto(s) zu "${albumName}" hinzugefügt.`,
        })
      );
    } catch (err) {
      console.error('Failed to add to collection:', err);
      useToastStore.getState().showError(String(err));
    }
  }, [selectedPaths, activeImage, addToCollection, collectionsTree, t]);

  const handleCreateCollectionAndAdd = useCallback(async (name: string) => {
    const targetPaths = selectedPaths.size > 0
      ? Array.from(selectedPaths)
      : (activeImage ? [activeImage.path] : []);

    if (!name.trim()) return;

    try {
      await createCollection(name.trim(), null, false);
      const updatedTree = useCollectionsStore.getState().collectionsTree;
      const created = updatedTree.find(item => item.type === 'album' && item.name === name.trim());
      if (created && targetPaths.length > 0) {
        await addToCollection(created.id, targetPaths);
      }
      useToastStore.getState().showSuccess(
        t('collections.createdAndAdded', {
          count: targetPaths.length,
          name: name.trim(),
          defaultValue: `Sammlung "${name.trim()}" erstellt und ${targetPaths.length} Foto(s) hinzugefügt.`,
        })
      );
    } catch (err) {
      console.error('Failed to create collection and add:', err);
      useToastStore.getState().showError(String(err));
    }
  }, [selectedPaths, activeImage, createCollection, addToCollection, t]);

  const handleContextMenu = useCallback((e: React.MouseEvent, path: string, index: number) => {
    e.preventDefault();
    e.stopPropagation();
    if (!selectedPaths.has(path)) {
      setSelectedPaths(new Set([path]));
      setActiveImageIndex(index);
    }
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
    });
  }, [selectedPaths, setSelectedPaths, setActiveImageIndex]);

  const handleExportSelected = useCallback(() => {
    if (isArchiveOffline) {
      useToastStore.getState().showWarning(t('offlineBanner.message'));
      return;
    }
    const selection =
      selectedPaths.size > 0
        ? selectedPaths
        : activeImage
          ? new Set([activeImage.path])
          : new Set<string>();
    const { paths, selectedItemCount } = collectSelectionForExport(displayedImages, selection, {
      expandStacks: stackRawJpeg,
    });
    if (paths.length > 0) {
      useCollectionsStore.getState().openSelectionExportModal(paths, selectedItemCount);
    }
  }, [isArchiveOffline, selectedPaths, activeImage, displayedImages, stackRawJpeg, t]);

  // Global Keyboard Shortcuts
  useLibraryShortcuts({
    activeImage,
    activeImageIndex: safeActiveIndex,
    displayedImages,
    numColumns: gridColumns || 4,
    viewMode,
    setActiveImageIndex,
    setSelectedPaths,
    stepFocus,
    selectAll,
    setViewMode,
    handleCulling,
    handleSetColor,
    handleRotate,
    onExportSelected: handleExportSelected,
  });

  return (
    <div className="flex-1 flex flex-col overflow-hidden min-w-0">
      {/* Header, Filter and Culling Toolbars */}
      <div className={viewMode === 'fullscreen' ? 'hidden' : 'contents'}>
        <CullingToolbar
          activeImage={activeImage}
          displayedImages={displayedImages}
          availableTags={availableTags}
          colorCounts={colorCounts}
          ratingCounts={ratingCounts}
          rejectedCount={totalRejectedCount}
          handleCulling={handleCulling}
          handleSetColor={handleSetColor}
          handleRotate={handleRotate}
          handleDeleteRejected={handleDeleteRejected}
          toggleInspector={toggleInspector}
          onExportSelected={handleExportSelected}
        />
      </div>

      {/* Offline Archive Warning Banner */}
      {isArchiveOffline && rootPath && viewMode !== 'fullscreen' && (
        <div className="bg-warning/10 border-b border-warning/25 text-warning-fg px-4 py-1.5 flex items-center justify-between gap-3 text-xs z-20 flex-shrink-0 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center gap-2 min-w-0">
            <WifiOff className="w-3.5 h-3.5 text-warning flex-shrink-0" />
            <span className="truncate font-medium">
              {t('offlineBanner.message')}
            </span>
          </div>
          <button
            type="button"
            onClick={handleRetryAvailability}
            disabled={isCheckingAvailability}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-warning/15 hover:bg-warning/25 border border-warning/35 text-warning-fg transition-colors cursor-pointer flex-shrink-0 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${isCheckingAvailability ? 'animate-spin' : ''}`} />
            <span>{isCheckingAvailability ? t('offlineBanner.checking') : t('offlineBanner.retry')}</span>
          </button>
        </div>
      )}

      {/* Active Collection Header Banner */}
      {activeCollection && viewMode !== 'fullscreen' && (
        <div className="bg-app-menu border-b border-app-border px-6 py-2 flex items-center justify-between z-20 flex-shrink-0 animate-in fade-in slide-in-from-top-1 duration-150">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-accent/15 border border-accent/30 flex items-center justify-center flex-shrink-0">
              <FolderHeart className="w-4 h-4 text-accent" />
            </div>
            <div className="flex items-baseline gap-2 truncate">
              <h2 className="text-sm font-semibold text-txt-primary truncate">
                {activeCollection.name}
              </h2>
              <span className="text-xs text-txt-tertiary font-medium">
                {t('collections.photoCount', {
                  count: activeCollection.images.length,
                  defaultValue: `${activeCollection.images.length} Fotos`,
                })}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleSortByExif}
              title={t('collections.sortExifTooltip', { defaultValue: 'Reihenfolge nach EXIF-Aufnahmedatum (Älteste zuerst) sortieren' })}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-app-panel hover:bg-app-hover border border-app-border text-txt-secondary hover:text-txt-primary transition-all cursor-pointer shadow-xs active:scale-98"
            >
              <ArrowDownAZ className="w-3.5 h-3.5 text-accent" />
              <span>{t('collections.sortByExif', { defaultValue: 'Nach EXIF vorsortieren' })}</span>
            </button>

            <button
              onClick={() => openExportModal(activeCollection)}
              title={t('collections.exportTooltip', { defaultValue: 'Fotos aus dieser Sammlung exportieren (z. B. für Fotobuch oder als 1:1 Kopie)' })}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-accent hover:bg-accent/90 text-white transition-all cursor-pointer shadow-sm active:scale-98"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('collections.export', { defaultValue: 'Export...' })}</span>
            </button>

            <div className="w-px h-4 bg-app-border mx-1" />

            <button
              onClick={() => {
                selectCollection(null);
                useLibraryStore.getState().setActiveFolderPath(rootPath || null);
              }}
              title={t('collections.closeView', { defaultValue: 'Sammlung schließen' })}
              className="p-1.5 rounded-md text-txt-tertiary hover:text-txt-primary hover:bg-app-hover transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Content Area */}
      <div className="flex-1 relative min-h-0 min-w-0 overflow-hidden z-0">
        {/* LibraryGrid: kept mounted at all times to preserve DOM layout and scroll state */}
        <div 
          className={`absolute inset-0 flex flex-col ${viewMode === 'grid' ? 'z-10 visible' : 'z-0 invisible pointer-events-none'}`}
        >
          <LibraryGrid
            displayedImages={displayedImages}
            activeImageIndex={safeActiveIndex}
            selectedPaths={selectedPaths}
            onItemClick={handleItemClick}
            onOpenLoupe={(idx) => {
              setActiveImageIndex(idx);
              setViewMode('loupe');
            }}
            onContextMenu={handleContextMenu}
            onClearSelection={() => setSelectedPaths(new Set())}
            viewMode={viewMode === 'grid' ? 'grid' : 'loupe'}
            isCollectionMode={!!activeCollection}
            onReorderImages={activeCollection ? handleReorderInCollection : undefined}
          />
        </div>

        {/* LoupeViewer: mounted on-demand when viewMode === 'loupe' */}
        {viewMode === 'loupe' && (
          <div className="absolute inset-0 z-10 flex flex-col">
            <AppErrorBoundary fallbackTitle={t('common:errorBoundary.loupeTitle')}>
              <LoupeViewer
                activeImage={activeImage}
                activeImageIndex={safeActiveIndex}
                displayedImages={displayedImages}
                selectedPaths={selectedPaths}
                setActiveImageIndex={setActiveImageIndex}
                setSelectedPaths={setSelectedPaths}
                onItemClick={handleItemClick}
                onContextMenu={handleContextMenu}
              />
            </AppErrorBoundary>
          </div>
        )}

        {/* CompareViewer: mounted on-demand when viewMode === 'compare' */}
        {viewMode === 'compare' && (
          <div className="absolute inset-0 z-10 flex flex-col">
            <AppErrorBoundary fallbackTitle={t('common:errorBoundary.loupeTitle')}>
              <CompareViewer
                displayedImages={displayedImages}
                activeImageIndex={safeActiveIndex}
                selectedPaths={selectedPaths}
                setActiveImageIndex={setActiveImageIndex}
                setSelectedPaths={setSelectedPaths}
                onContextMenu={handleContextMenu}
                onExitToGrid={() => setViewMode('grid')}
              />
            </AppErrorBoundary>
          </div>
        )}

        {/* Search Empty-State Overlay */}
        {displayedImages.length === 0 && searchQuery.trim() !== '' && viewMode !== 'fullscreen' && (
          <div className="absolute inset-0 z-15 flex flex-col items-center justify-center bg-app-bg/95 p-8 text-center">
            <div className="w-12 h-12 rounded-2xl bg-app-panel border border-app-border flex items-center justify-center mb-3 text-txt-tertiary">
              <Search className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-txt-primary mb-1">
              {t('search.noResultsTitle', { query: searchQuery.trim() })}
            </p>
            <p className="text-xs text-txt-tertiary max-w-md mb-4">
              {t('search.noResultsHint')}
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-accent hover:bg-accent/90 text-white transition-colors cursor-pointer"
            >
              {t('search.clearButton')}
            </button>
          </div>
        )}

        {/* FullscreenViewer: mounted on-demand when viewMode === 'fullscreen' */}
        {viewMode === 'fullscreen' && (
          <div className="absolute inset-0 z-20 flex flex-col bg-black">
            <FullscreenViewer
              activeImage={activeImage}
              activeImageIndex={safeActiveIndex}
              displayedImages={displayedImages}
              selectedPaths={selectedPaths}
              setActiveImageIndex={setActiveImageIndex}
              setSelectedPaths={setSelectedPaths}
              handleCulling={handleCulling}
              handleSetColor={handleSetColor}
              handleRotate={handleRotate}
              onContextMenu={handleContextMenu}
            />
          </div>
        )}

        {/* Phase 2 & 3: Non-blocking Progressive Scan Banner */}
        <ArchiveScanBanner />
      </div>

      {/* Custom Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          selectedCount={selectedPaths.has(activeImage?.path || '') && selectedPaths.size > 1 ? selectedPaths.size : 1}
          targetPaths={selectedPaths.size > 0 ? Array.from(selectedPaths) : (activeImage ? [activeImage.path] : [])}
          currentRating={activeImage?.culling?.rating || 0}
          currentColor={activeImage?.culling?.color || null}
          onClose={() => setContextMenu(null)}
          onRotate={(dir) => handleRotate(dir)}
          onCulling={handleCulling}
          onSetColor={(color) => handleSetColor(color)}
          onOpenInRapidRaw={() => {
            if (activeImage) openInConfiguredRawDeveloper(activeImage.path);
          }}
          onShowInFinder={() => {
            if (activeImage) invoke('show_in_finder', { path: activeImage.path });
          }}
          onExportSelected={handleExportSelected}
          onRemoveFromCollection={handleRemoveFromCollection}
          onRemoveFromAllCollections={handleRemoveFromAllCollections}
          onAddToCollection={handleAddToCollection}
          onCreateCollectionAndAdd={handleCreateCollectionAndAdd}
          zoomOptions={viewMode === 'loupe' ? {
            currentScale: loupeScale,
            onSetScale: (scale: number) => setLoupeScale(scale),
          } : undefined}
        />
      )}

      {/* Phase 1: Connecting Overlay (debounced >300ms, cancelable) */}
      <ArchiveConnectingOverlay />
    </div>
  );
}
