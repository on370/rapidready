import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Columns2,
  LayoutGrid,
  Link2,
  Unlink2,
  Pin,
  PinOff,
  ArrowLeftRight,
  Film,
  Star,
  Check,
  X,
  Maximize2,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { LibraryImage, useLibraryStore } from '../../../../stores/libraryStore';
import { useLibraryUIStore } from '../../../../stores/libraryUIStore';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { useDialogStore } from '../../../../stores/dialogStore';
import { useCollectionsStore } from '../../../../stores/collectionsStore';
import { ZoomableImage } from '../ZoomableImage';
import { FilmstripBar } from './FilmstripBar';
import {
  getRrImageUrl,
  getPreferredStackVariantIndex,
  isRawFilename,
  isVideoFilename,
  normalizePath,
} from '../../../../utils/image';
import { findNextInPreviousOrder } from '../../../../utils/librarySort';

export interface CompareViewerProps {
  displayedImages: LibraryImage[];
  activeImageIndex: number;
  selectedPaths: Set<string>;
  setActiveImageIndex: (index: number) => void;
  setSelectedPaths: (paths: Set<string>) => void;
  onContextMenu: (e: React.MouseEvent, path: string, index: number) => void;
  onExitToGrid: () => void;
}

interface SyncAnchor {
  relX: number;
  relY: number;
  version: number;
}

const COLOR_DOT_CLASS: Record<string, string> = {
  red: 'bg-red-500',
  yellow: 'bg-amber-400',
  green: 'bg-emerald-500',
  blue: 'bg-blue-500',
  purple: 'bg-purple-500',
};

function resolveDisplayVariant(
  img: LibraryImage,
  stackDefaultMaster: 'raw' | 'jpeg'
): LibraryImage {
  if (img.stackMembers && img.stackMembers.length > 1) {
    const prefIdx = getPreferredStackVariantIndex(img, stackDefaultMaster);
    const chosen = img.stackMembers[prefIdx] || img.stackMembers[0];
    return {
      ...chosen,
      culling: img.culling,
      stackMembers: img.stackMembers,
      stackSubfolderLabels: img.stackSubfolderLabels,
    };
  }
  return img;
}

export const CompareViewer = React.memo(function CompareViewer({
  displayedImages,
  activeImageIndex,
  selectedPaths,
  setActiveImageIndex,
  setSelectedPaths,
  onContextMenu,
  onExitToGrid,
}: CompareViewerProps) {
  const { t } = useTranslation('library');

  const compareLayout = useLibraryUIStore((s) => s.compareLayout);
  const setCompareLayout = useLibraryUIStore((s) => s.setCompareLayout);
  const compareSyncZoom = useLibraryUIStore((s) => s.compareSyncZoom);
  const toggleCompareSyncZoom = useLibraryUIStore((s) => s.toggleCompareSyncZoom);
  const comparePinFirst = useLibraryUIStore((s) => s.comparePinFirst);
  const toggleComparePinFirst = useLibraryUIStore((s) => s.toggleComparePinFirst);
  const showFilmstrip = useLibraryUIStore((s) => s.showFilmstrip);
  const setShowFilmstrip = useLibraryUIStore((s) => s.setShowFilmstrip);
  const autoAdvance = useLibraryUIStore((s) => s.autoAdvance);
  const isArchiveOffline = useLibraryStore((s) => s.isArchiveOffline);
  const stackDefaultMaster = useSettingsStore((s) => s.stackDefaultMaster);

  const imageByNormPath = useMemo(() => {
    const map = new Map<string, { img: LibraryImage; index: number }>();
    for (let i = 0; i < displayedImages.length; i++) {
      map.set(normalizePath(displayedImages[i].path), { img: displayedImages[i], index: i });
    }
    return map;
  }, [displayedImages]);

  // Initial slot selection on mount
  const [slotPaths, setSlotPaths] = useState<string[]>(() => {
    if (displayedImages.length === 0) return [];

    // Case A: 2+ images selected -> use them in displayedImages order
    if (selectedPaths.size >= 2) {
      const normSelected = new Set<string>();
      selectedPaths.forEach((p) => normSelected.add(normalizePath(p)));
      const matched = displayedImages.filter(
        (img) => selectedPaths.has(img.path) || normSelected.has(normalizePath(img.path))
      );
      if (matched.length >= 2) {
        const targetCount = matched.length >= 3 ? 4 : 2;
        return matched.slice(0, targetCount).map((m) => m.path);
      }
    }

    // Case B: Smart default = neighbors from activeImageIndex
    const targetCount = compareLayout === '2x2' ? 4 : 2;
    const clampedIdx = Math.max(0, Math.min(activeImageIndex, displayedImages.length - 1));
    if (targetCount === 2) {
      if (displayedImages.length === 1) return [displayedImages[0].path];
      if (clampedIdx >= displayedImages.length - 1) {
        return [displayedImages[clampedIdx - 1].path, displayedImages[clampedIdx].path];
      }
      return [displayedImages[clampedIdx].path, displayedImages[clampedIdx + 1].path];
    }

    const start = Math.max(0, Math.min(clampedIdx, displayedImages.length - targetCount));
    const result: string[] = [];
    for (let i = start; i < displayedImages.length && result.length < targetCount; i++) {
      result.push(displayedImages[i].path);
    }
    return result;
  });

  // Auto-set layout on mount if 2 vs 3-4 images were pre-selected
  useEffect(() => {
    if (selectedPaths.size >= 3 && compareLayout !== '2x2') {
      setCompareLayout('2x2');
    } else if (selectedPaths.size === 2 && compareLayout !== '2') {
      setCompareLayout('2');
    }
    // Only on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [focusedSlotIndex, setFocusedSlotIndex] = useState<number>(0);

  // Zoom & Pan state (shared when compareSyncZoom=true, per-slot when false)
  const [sharedScale, setSharedScale] = useState<number>(0);
  const [sharedAnchor, setSharedAnchor] = useState<SyncAnchor>({ relX: 0, relY: 0, version: 0 });
  const [slotScales, setSlotScales] = useState<number[]>([0, 0, 0, 0]);
  const [slotAnchors, setSlotAnchors] = useState<SyncAnchor[]>([
    { relX: 0, relY: 0, version: 0 },
    { relX: 0, relY: 0, version: 0 },
    { relX: 0, relY: 0, version: 0 },
    { relX: 0, relY: 0, version: 0 },
  ]);
  const anchorVersionRef = useRef<number>(1);
  const prevSyncZoomRef = useRef<boolean>(compareSyncZoom);

  // Keep scale/anchor smooth when toggling compareSyncZoom
  useEffect(() => {
    if (prevSyncZoomRef.current === compareSyncZoom) return;
    prevSyncZoomRef.current = compareSyncZoom;
    if (compareSyncZoom) {
      const srcScale = slotScales[focusedSlotIndex] ?? 0;
      const srcAnchor = slotAnchors[focusedSlotIndex] ?? { relX: 0, relY: 0, version: 0 };
      const nextVer = ++anchorVersionRef.current;
      setSharedScale(srcScale);
      setSharedAnchor({ relX: srcAnchor.relX, relY: srcAnchor.relY, version: nextVer });
    } else {
      const nextVer = ++anchorVersionRef.current;
      setSlotScales([sharedScale, sharedScale, sharedScale, sharedScale]);
      setSlotAnchors([
        { relX: sharedAnchor.relX, relY: sharedAnchor.relY, version: nextVer },
        { relX: sharedAnchor.relX, relY: sharedAnchor.relY, version: nextVer },
        { relX: sharedAnchor.relX, relY: sharedAnchor.relY, version: nextVer },
        { relX: sharedAnchor.relX, relY: sharedAnchor.relY, version: nextVer },
      ]);
    }
  }, [compareSyncZoom, focusedSlotIndex, slotScales, slotAnchors, sharedScale, sharedAnchor]);

  // Helper: find next available image in displayedImages not in excludedNorms
  const findNextAvailablePath = useCallback(
    (startIndex: number, excludedNorms: Set<string>, direction: 1 | -1 = 1): string | null => {
      const len = displayedImages.length;
      if (len === 0) return null;
      for (let step = 1; step <= len; step++) {
        const idx = (startIndex + step * direction + len * 2) % len;
        const cand = displayedImages[idx];
        if (!excludedNorms.has(normalizePath(cand.path))) {
          return cand.path;
        }
      }
      return null;
    },
    [displayedImages]
  );

  // Handle layout switching (2 <-> 2x2)
  const handleSwitchLayout = useCallback(
    (nextLayout: '2' | '2x2') => {
      if (nextLayout === compareLayout) return;
      setCompareLayout(nextLayout);
      setSlotPaths((prev) => {
        if (nextLayout === '2') {
          if (prev.length <= 2) return prev;
          const keepSecond =
            focusedSlotIndex > 0 && focusedSlotIndex < prev.length ? prev[focusedSlotIndex] : prev[1];
          return [prev[0], keepSecond].filter(Boolean);
        } else {
          // 2 -> 2x2: keep slot 0 & 1 and fill 2 & 3 with next unseen neighbors
          const next = [...prev];
          const used = new Set(next.map((p) => normalizePath(p)));
          let maxIdx = -1;
          for (const p of next) {
            const entry = imageByNormPath.get(normalizePath(p));
            if (entry && entry.index > maxIdx) maxIdx = entry.index;
          }
          let cursor = maxIdx >= 0 ? maxIdx : 0;
          while (next.length < 4 && next.length < displayedImages.length) {
            const found = findNextAvailablePath(cursor, used, 1);
            if (!found) break;
            next.push(found);
            used.add(normalizePath(found));
            const entry = imageByNormPath.get(normalizePath(found));
            if (entry) cursor = entry.index;
          }
          return next;
        }
      });
      if (nextLayout === '2') {
        setFocusedSlotIndex((prev) => (prev > 1 ? 1 : prev));
      }
    },
    [compareLayout, setCompareLayout, focusedSlotIndex, imageByNormPath, displayedImages.length, findNextAvailablePath]
  );

  // Filter / Delete resilience: replace removed images or exit to grid if empty
  useEffect(() => {
    if (displayedImages.length === 0) {
      onExitToGrid();
      return;
    }

    const targetCount = Math.min(compareLayout === '2x2' ? 4 : 2, displayedImages.length);
    setSlotPaths((prev) => {
      let changed = false;
      const validNorms = new Set<string>();
      const next: (string | null)[] = prev.slice(0, targetCount).map((p) => {
        const norm = normalizePath(p);
        if (imageByNormPath.has(norm) && !validNorms.has(norm)) {
          validNorms.add(norm);
          return p;
        }
        changed = true;
        return null;
      });

      while (next.length < targetCount) {
        next.push(null);
        changed = true;
      }

      if (!changed) return prev;

      let cursor = Math.max(0, Math.min(activeImageIndex, displayedImages.length - 1));
      const filled: string[] = [];
      for (const item of next) {
        if (item) {
          filled.push(item);
        } else {
          const cand = findNextAvailablePath(cursor - 1, validNorms, 1);
          if (cand) {
            filled.push(cand);
            validNorms.add(normalizePath(cand));
            const entry = imageByNormPath.get(normalizePath(cand));
            if (entry) cursor = entry.index;
          }
        }
      }
      return filled;
    });
  }, [displayedImages, compareLayout, imageByNormPath, activeImageIndex, findNextAvailablePath, onExitToGrid]);

  // Clamp focusedSlotIndex if slotPaths shrinks
  useEffect(() => {
    if (slotPaths.length > 0 && focusedSlotIndex >= slotPaths.length) {
      setFocusedSlotIndex(slotPaths.length - 1);
    }
  }, [slotPaths.length, focusedSlotIndex]);

  // Resolved slot objects
  const resolvedSlots = useMemo(() => {
    return slotPaths
      .map((p) => imageByNormPath.get(normalizePath(p)))
      .filter((entry): entry is { img: LibraryImage; index: number } => Boolean(entry));
  }, [slotPaths, imageByNormPath]);

  const focusedSlot = resolvedSlots[focusedSlotIndex] || resolvedSlots[0];

  // Sync focused slot to LibraryStore so Inspector & CullingToolbar act on it
  useEffect(() => {
    if (!focusedSlot) return;
    const variantObj = resolveDisplayVariant(focusedSlot.img, stackDefaultMaster);
    useLibraryStore.getState().setActiveDisplayedImage(variantObj);
    if (activeImageIndex !== focusedSlot.index) {
      setActiveImageIndex(focusedSlot.index);
    }
    const curSel = useLibraryStore.getState().selectedPaths;
    if (curSel.size !== 1 || !curSel.has(focusedSlot.img.path)) {
      setSelectedPaths(new Set([focusedSlot.img.path]));
    }
  }, [focusedSlot, stackDefaultMaster, activeImageIndex, setActiveImageIndex, setSelectedPaths]);

  // Lazy-load EXIF metadata for all visible slots (skipped when archive is offline)
  const visibleSlotKey = resolvedSlots.map((s) => s.img.path).join('|');
  useEffect(() => {
    if (isArchiveOffline || resolvedSlots.length === 0) return;
    let isMounted = true;
    for (const slot of resolvedSlots) {
      const variant = resolveDisplayVariant(slot.img, stackDefaultMaster);
      if (
        variant.camera === undefined ||
        variant.is_monochrome_preview === undefined ||
        variant.exposure_bias === undefined ||
        variant.original_date === undefined
      ) {
        invoke<Partial<LibraryImage>>('get_image_metadata', { path: variant.path })
          .then((meta) => {
            if (isMounted && meta) {
              useLibraryStore.getState().updateImageMetadata(variant.path, {
                camera: meta.camera || null,
                lens: meta.lens || null,
                iso: meta.iso || null,
                aperture: meta.aperture || null,
                shutter: meta.shutter || null,
                focal_length: meta.focal_length || null,
                exposure_bias: meta.exposure_bias || null,
                width: meta.width ?? null,
                height: meta.height ?? null,
                date: meta.date || variant.date,
                date_modified: meta.date_modified ?? null,
                is_raw: meta.is_raw ?? variant.is_raw,
                is_monochrome_sensor: meta.is_monochrome_sensor ?? false,
                is_monochrome_preview: meta.is_monochrome_preview ?? false,
                latitude: meta.latitude ?? null,
                longitude: meta.longitude ?? null,
                altitude: meta.altitude ?? null,
                focal_length_35mm: meta.focal_length_35mm ?? null,
                exposure_program: meta.exposure_program ?? null,
                metering_mode: meta.metering_mode ?? null,
                white_balance: meta.white_balance ?? null,
                flash: meta.flash ?? null,
                color_space: meta.color_space ?? null,
                subject_distance: meta.subject_distance ?? null,
                digital_zoom: meta.digital_zoom ?? null,
                software: meta.software ?? null,
                body_serial: meta.body_serial ?? null,
                lens_serial: meta.lens_serial ?? null,
                subsec_time: meta.subsec_time ?? null,
                original_date: meta.original_date ?? null,
                date_override: meta.date_override ?? null,
                time_shift_seconds: meta.time_shift_seconds ?? null,
                artist: meta.artist ?? null,
                copyright: meta.copyright ?? null,
                usage_terms: meta.usage_terms ?? null,
                title: meta.title ?? null,
                description: meta.description ?? null,
                exif_artist: meta.exif_artist ?? null,
                exif_copyright: meta.exif_copyright ?? null,
                exif_description: meta.exif_description ?? null,
              });
            }
          })
          .catch(() => {});
      }
    }
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleSlotKey, isArchiveOffline, stackDefaultMaster]);

  // Cycle a specific slot forward (+1) or backward (-1), skipping images shown in other slots
  const cycleSlot = useCallback(
    (slotIdx: number, direction: 1 | -1) => {
      setSlotPaths((prev) => {
        if (slotIdx < 0 || slotIdx >= prev.length) return prev;
        const currentPath = prev[slotIdx];
        const currentEntry = imageByNormPath.get(normalizePath(currentPath));
        const startIndex = currentEntry ? currentEntry.index : 0;
        const otherNorms = new Set<string>();
        prev.forEach((p, idx) => {
          if (idx !== slotIdx) otherNorms.add(normalizePath(p));
        });
        const nextPath = findNextAvailablePath(startIndex, otherNorms, direction);
        if (!nextPath || normalizePath(nextPath) === normalizePath(currentPath)) return prev;
        const next = [...prev];
        next[slotIdx] = nextPath;
        return next;
      });
    },
    [imageByNormPath, findNextAvailablePath]
  );

  // Auto-advance on Reject (X) when autoAdvance is enabled
  const prevFocusedRejectRef = useRef<{ path: string; flag: number | null | undefined; list: LibraryImage[] }>({
    path: '',
    flag: undefined,
    list: [],
  });
  useEffect(() => {
    if (!focusedSlot) return;
    const curPath = focusedSlot.img.path;
    const curFlag = focusedSlot.img.culling?.flag ?? null;
    const prev = prevFocusedRejectRef.current;
    if (
      prev.path === curPath &&
      prev.flag !== -1 &&
      curFlag === -1 &&
      autoAdvance &&
      displayedImages.length > slotPaths.length &&
      !(comparePinFirst && focusedSlotIndex === 0)
    ) {
      // The reject may already have re-sorted the list, so continue from the order before it
      setSlotPaths((slots) => {
        const others = new Set(slots.filter((_, idx) => idx !== focusedSlotIndex));
        const nextPath = findNextInPreviousOrder(prev.list, displayedImages, curPath, others);
        return nextPath ? slots.map((p, idx) => (idx === focusedSlotIndex ? nextPath : p)) : slots;
      });
    }
    prevFocusedRejectRef.current = { path: curPath, flag: curFlag, list: displayedImages };
  }, [
    focusedSlot,
    autoAdvance,
    displayedImages,
    slotPaths.length,
    comparePinFirst,
    focusedSlotIndex,
  ]);

  // Swap focused slot (or slot 1) with slot 0
  const handleSwapWithFirst = useCallback(() => {
    if (slotPaths.length < 2) return;
    const targetIdx = focusedSlotIndex > 0 && focusedSlotIndex < slotPaths.length ? focusedSlotIndex : 1;
    setSlotPaths((prev) => {
      if (targetIdx >= prev.length) return prev;
      const next = [...prev];
      const tmp = next[0];
      next[0] = next[targetIdx];
      next[targetIdx] = tmp;
      return next;
    });
  }, [slotPaths.length, focusedSlotIndex]);

  // Scale & Anchor change handlers
  const handleSlotScaleChange = useCallback(
    (slotIdx: number, nextScale: number) => {
      if (compareSyncZoom) {
        setSharedScale(nextScale);
      } else {
        setSlotScales((prev) => {
          const next = [...prev];
          next[slotIdx] = nextScale;
          return next;
        });
      }
    },
    [compareSyncZoom]
  );

  const handleSlotAnchorChange = useCallback(
    (slotIdx: number, anchor: { relX: number; relY: number }) => {
      const nextVer = ++anchorVersionRef.current;
      if (compareSyncZoom) {
        setSharedAnchor({ relX: anchor.relX, relY: anchor.relY, version: nextVer });
      } else {
        setSlotAnchors((prev) => {
          const next = [...prev];
          next[slotIdx] = { relX: anchor.relX, relY: anchor.relY, version: nextVer };
          return next;
        });
      }
    },
    [compareSyncZoom]
  );

  const handleResetFit = useCallback(() => {
    const nextVer = ++anchorVersionRef.current;
    if (compareSyncZoom) {
      setSharedScale(0);
      setSharedAnchor({ relX: 0, relY: 0, version: nextVer });
    } else {
      setSlotScales((prev) => {
        const next = [...prev];
        next[focusedSlotIndex] = 0;
        return next;
      });
      setSlotAnchors((prev) => {
        const next = [...prev];
        next[focusedSlotIndex] = { relX: 0, relY: 0, version: nextVer };
        return next;
      });
    }
  }, [compareSyncZoom, focusedSlotIndex]);

  const currentDisplayScale = compareSyncZoom ? sharedScale : (slotScales[focusedSlotIndex] ?? 0);

  // Central keyboard navigation & zoom inside Compare View
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          (activeEl as HTMLElement).isContentEditable)
      ) {
        return;
      }
      if (useDialogStore.getState().isOpen) return;
      if (useCollectionsStore.getState().isExportModalOpen) return;
      if (document.querySelector('.fixed.inset-0, [data-context-menu]')) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        if (slotPaths.length > 1) {
          setFocusedSlotIndex((prev) =>
            e.shiftKey
              ? (prev - 1 + slotPaths.length) % slotPaths.length
              : (prev + 1) % slotPaths.length
          );
        }
        return;
      }

      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const dir: 1 | -1 = e.key === 'ArrowRight' ? 1 : -1;
        const targetSlot = comparePinFirst
          ? compareLayout === '2'
            ? 1
            : focusedSlotIndex > 0
              ? focusedSlotIndex
              : 1
          : focusedSlotIndex;
        if (targetSlot < slotPaths.length) {
          cycleSlot(targetSlot, dir);
        }
        return;
      }

      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        const nextScale = currentDisplayScale > 0 ? 0 : 1;
        handleSlotScaleChange(focusedSlotIndex, nextScale);
        if (nextScale === 0) {
          handleSlotAnchorChange(focusedSlotIndex, { relX: 0, relY: 0 });
        }
        return;
      }

      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        const base = currentDisplayScale <= 0 ? 0.5 : currentDisplayScale;
        const nextScale = Math.min(5, Math.round(base * 1.4 * 1000) / 1000);
        handleSlotScaleChange(focusedSlotIndex, nextScale);
        return;
      }

      if (e.key === '-' || e.key === '_') {
        e.preventDefault();
        if (currentDisplayScale <= 0) return;
        const nextScale = Math.round((currentDisplayScale / 1.4) * 1000) / 1000;
        if (nextScale <= 0.35) {
          handleResetFit();
        } else {
          handleSlotScaleChange(focusedSlotIndex, nextScale);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    slotPaths.length,
    comparePinFirst,
    compareLayout,
    focusedSlotIndex,
    currentDisplayScale,
    cycleSlot,
    handleSlotScaleChange,
    handleSlotAnchorChange,
    handleResetFit,
  ]);

  // Filmstrip click: load image into target slot (or focus it if already visible)
  const handleFilmstripSelect = useCallback(
    (index: number) => {
      const clickedImg = displayedImages[index];
      if (!clickedImg) return;
      const normClicked = normalizePath(clickedImg.path);
      const existingSlotIdx = slotPaths.findIndex((p) => normalizePath(p) === normClicked);
      if (existingSlotIdx >= 0) {
        setFocusedSlotIndex(existingSlotIdx);
        return;
      }
      const targetSlot =
        comparePinFirst && focusedSlotIndex === 0 && slotPaths.length >= 2 ? 1 : focusedSlotIndex;
      setSlotPaths((prev) => {
        if (targetSlot < 0 || targetSlot >= prev.length) return prev;
        const next = [...prev];
        next[targetSlot] = clickedImg.path;
        return next;
      });
      setFocusedSlotIndex(targetSlot);
    },
    [displayedImages, slotPaths, comparePinFirst, focusedSlotIndex]
  );

  const zoomLabel =
    currentDisplayScale <= 0
      ? t('compare.zoomFit', 'Fit')
      : `${Math.round(currentDisplayScale * 100)}%`;

  const gridClass =
    compareLayout === '2x2' && resolvedSlots.length > 2
      ? 'grid-cols-2 grid-rows-2'
      : resolvedSlots.length === 1
        ? 'grid-cols-1 grid-rows-1'
        : 'grid-cols-2 grid-rows-1';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-app-deepest overflow-hidden select-none">
      {/* Compare Sub-Toolbar */}
      <div className="h-9 bg-app-panel border-b border-app-border px-3 flex items-center justify-between gap-2 flex-shrink-0 text-xs">
        {/* Left: Layout Switcher (2 / 2x2) */}
        <div className="flex items-center gap-1 bg-app-deepest border border-app-border rounded-lg p-0.5">
          <button
            type="button"
            onClick={() => handleSwitchLayout('2')}
            className={`px-2 py-0.5 rounded-md flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
              compareLayout === '2'
                ? 'bg-accent/15 text-accent border border-accent/30'
                : 'text-txt-secondary hover:text-txt-primary hover:bg-app-hover border border-transparent'
            }`}
            title={t('compare.layout2Tooltip', '2 Fotos nebeneinander (1×2)')}
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>2</span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchLayout('2x2')}
            disabled={displayedImages.length < 3}
            className={`px-2 py-0.5 rounded-md flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
              compareLayout === '2x2'
                ? 'bg-accent/15 text-accent border border-accent/30'
                : 'text-txt-secondary hover:text-txt-primary hover:bg-app-hover border border-transparent'
            }`}
            title={t('compare.layout4Tooltip', '4 Fotos im Raster (2×2)')}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>2×2</span>
          </button>
        </div>

        {/* Center: Sync Zoom + Zoom indicator + Fit button */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleCompareSyncZoom}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer border ${
              compareSyncZoom
                ? 'bg-accent/15 border-accent/30 text-accent hover:bg-accent/25'
                : 'bg-app-card border-app-border text-txt-secondary hover:bg-app-hover hover:text-txt-primary'
            }`}
            title={t('compare.syncZoomTooltip', 'Zoom & Ausschnitt über alle Vergleichsfelder synchronisieren')}
          >
            {compareSyncZoom ? <Link2 className="w-3.5 h-3.5" /> : <Unlink2 className="w-3.5 h-3.5" />}
            <span>{t('compare.syncZoom', 'Sync Zoom')}</span>
          </button>

          <div className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-app-card border border-app-border text-[11px] font-mono text-txt-secondary">
            <span>{zoomLabel}</span>
            {currentDisplayScale > 0 && (
              <button
                type="button"
                onClick={handleResetFit}
                className="ml-1 px-1.5 py-0.5 rounded bg-app-hover hover:bg-accent/20 hover:text-accent text-[10px] font-sans font-semibold transition-colors cursor-pointer flex items-center gap-1"
                title={t('compare.resetFitTooltip', 'Alle auf Einpassen (Fit) zurücksetzen')}
              >
                <Maximize2 className="w-2.5 h-2.5" />
                <span>{t('compare.zoomFit', 'Fit')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Right: Pin Reference + Swap + Filmstrip toggle */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleComparePinFirst}
            className={`px-2.5 py-1 rounded-md flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer border ${
              comparePinFirst
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-400 hover:bg-amber-500/25'
                : 'bg-app-card border-app-border text-txt-secondary hover:bg-app-hover hover:text-txt-primary'
            }`}
            title={t('compare.pinFirstTooltip', 'Linkes Foto als Referenz fixieren (Pfeiltasten blättern rechts)')}
          >
            {comparePinFirst ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
            <span>{t('compare.pinFirst', 'Pin')}</span>
          </button>

          <button
            type="button"
            onClick={handleSwapWithFirst}
            disabled={resolvedSlots.length < 2}
            className="px-2.5 py-1 rounded-md flex items-center gap-1.5 text-[11px] font-medium bg-app-card hover:bg-app-hover border border-app-border text-txt-secondary hover:text-txt-primary transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            title={t('compare.swapTooltip', 'Fokussiertes Foto mit Referenzfoto (links) tauschen')}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span>{t('compare.swap', 'Tauschen')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowFilmstrip(!showFilmstrip)}
            className={`px-2 py-1 rounded-md flex items-center gap-1 text-[11px] font-medium transition-colors cursor-pointer border ${
              showFilmstrip
                ? 'bg-accent/15 border-accent/30 text-accent hover:bg-accent/25'
                : 'bg-app-card border-app-border text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary'
            }`}
            title={t('filmstrip.toggleTooltip')}
          >
            <Film className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Single-image hint if folder only contains 1 photo */}
      {displayedImages.length === 1 && (
        <div className="bg-app-panel/80 border-b border-app-border px-4 py-1 text-[11px] text-txt-secondary text-center flex-shrink-0">
          {t('compare.singleImageHint', 'In dieser Ansicht befindet sich nur 1 Foto. Wähle einen Ordner mit mehreren Fotos zum Vergleichen.')}
        </div>
      )}

      {/* Compare Grid */}
      <div className={`flex-1 min-h-0 grid ${gridClass} gap-1.5 p-1.5 overflow-hidden`}>
        {resolvedSlots.map((slot, slotIdx) => {
          const isFocused = slotIdx === focusedSlotIndex;
          const variant = resolveDisplayVariant(slot.img, stackDefaultMaster);
          const isRaw = variant.is_raw ?? isRawFilename(variant.name);
          const isVideo = variant.is_video ?? isVideoFilename(variant.name);
          const ext = variant.name.split('.').pop()?.toUpperCase() || '';
          const orient = slot.img.culling?.orientation;
          const fullSrc = getRrImageUrl(variant.path, true, orient, undefined, variant.size, variant.mtime);
          const previewSrc = getRrImageUrl(variant.path, false, orient, 2, variant.size, variant.mtime);
          const fallbackRawPath =
            slot.img.stackMembers &&
            slot.img.stackMembers.length > 1 &&
            variant.path !== slot.img.stackMembers[0]?.path
              ? slot.img.stackMembers[0]?.path
              : undefined;

          const rating = slot.img.culling?.rating ?? 0;
          const flag = slot.img.culling?.flag;
          const color = slot.img.culling?.color;
          const slotScale = compareSyncZoom ? sharedScale : (slotScales[slotIdx] ?? 0);
          const slotAnchor = compareSyncZoom ? sharedAnchor : slotAnchors[slotIdx];

          return (
            <div
              key={`${slotIdx}-${slot.img.path}`}
              onMouseDown={() => {
                if (focusedSlotIndex !== slotIdx) {
                  setFocusedSlotIndex(slotIdx);
                }
              }}
              className={`relative flex flex-col min-w-0 min-h-0 rounded-lg overflow-hidden bg-app-deepest transition-shadow ${
                isFocused
                  ? 'ring-2 ring-accent border border-accent/60 shadow-lg'
                  : 'border border-app-border hover:border-app-border-hover'
              }`}
            >
              {/* Compact Slot Header */}
              <div className="h-7 px-2.5 bg-app-panel/90 border-b border-app-border flex items-center justify-between gap-2 flex-shrink-0 text-[11px] z-10">
                <div className="flex items-center gap-1.5 min-w-0">
                  {slotIdx === 0 && comparePinFirst && (
                    <span
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-400 text-[9px] font-semibold flex-shrink-0"
                      title={t('compare.pinnedBadgeTooltip', 'Fixiertes Referenzfoto')}
                    >
                      <Pin className="w-2.5 h-2.5" />
                      <span>{t('compare.pinnedBadge', 'Ref')}</span>
                    </span>
                  )}
                  <span
                    className={`truncate font-medium ${isFocused ? 'text-txt-primary' : 'text-txt-secondary'}`}
                    title={variant.name}
                  >
                    {variant.name}
                  </span>
                  {ext && (
                    <span
                      className={`px-1 py-0.2 rounded text-[9px] font-mono font-semibold flex-shrink-0 border ${
                        isRaw
                          ? 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                          : isVideo
                            ? 'bg-purple-500/10 text-purple-400 border-purple-500/30'
                            : 'bg-sky-500/10 text-sky-400 border-sky-500/30'
                      }`}
                    >
                      {ext}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 flex-shrink-0">
                  {color && COLOR_DOT_CLASS[color] && (
                    <span className={`w-2 h-2 rounded-full ${COLOR_DOT_CLASS[color]}`} />
                  )}
                  {flag === 1 && (
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500/20 text-emerald-400">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                  {flag === -1 && (
                    <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-red-500/20 text-red-400">
                      <X className="w-2.5 h-2.5" />
                    </span>
                  )}
                  {rating > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-amber-400">
                      {Array.from({ length: rating }).map((_, starIdx) => (
                        <Star key={starIdx} className="w-2.5 h-2.5 fill-amber-400" />
                      ))}
                    </span>
                  )}
                </div>
              </div>

              {/* Zoomable Image Canvas */}
              <div className="flex-1 min-h-0 relative overflow-hidden">
                <ZoomableImage
                  src={fullSrc}
                  previewSrc={previewSrc}
                  alt={variant.name}
                  resetZoomKey={variant.path}
                  imagePath={variant.path}
                  fallbackRawPath={fallbackRawPath}
                  cullingOrientation={orient}
                  externalScale={slotScale}
                  onScaleChange={(next) => handleSlotScaleChange(slotIdx, next)}
                  externalAnchor={slotAnchor}
                  onAnchorChange={(anchor) => handleSlotAnchorChange(slotIdx, anchor)}
                  disableKeyboardShortcuts
                  hideMinimap={compareLayout === '2x2' && !isFocused}
                  onContextMenu={(e) => {
                    setFocusedSlotIndex(slotIdx);
                    onContextMenu(e, slot.img.path, slot.index);
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom Filmstrip */}
      {showFilmstrip && (
        <FilmstripBar
          displayedImages={displayedImages}
          activeImageIndex={focusedSlot?.index ?? activeImageIndex}
          selectedPaths={selectedPaths}
          onSelect={(idx) => handleFilmstripSelect(idx)}
          onContextMenu={onContextMenu}
        />
      )}
    </div>
  );
});
