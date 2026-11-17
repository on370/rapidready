import { useEffect, useRef } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useLibraryStore, LibraryImage } from '../../../../stores/libraryStore';
import { useCollectionsStore } from '../../../../stores/collectionsStore';
import { useDialogStore } from '../../../../stores/dialogStore';
import { useLibraryUIStore } from '../../../../stores/libraryUIStore';
import { useNavigationStore } from '../../../../stores/navigationStore';
import { useUndoStore } from '../../../../stores/undoStore';
import { useSettingsStore, openInConfiguredRawDeveloper } from '../../../../stores/settingsStore';
import { resolveAnchorIndex, computeRangeSelection } from '../../../../utils/selection';

interface UseLibraryShortcutsProps {
  activeImage: LibraryImage | undefined;
  activeImageIndex: number;
  displayedImages: LibraryImage[];
  numColumns?: number;
  viewMode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen';
  setViewMode: (mode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen') => void;
  setActiveImageIndex: (index: number) => void;
  setSelectedPaths: (paths: Set<string>) => void;
  selectAll: (displayedImages: LibraryImage[]) => void;
  handleCulling: (flag: number | null, rating: number) => void;
  handleSetColor: (color: string | null) => void;
  handleRotate: (direction: 'cw' | 'ccw') => void;
  onExportSelected?: () => void;
}

export function useLibraryShortcuts({
  activeImage,
  activeImageIndex,
  displayedImages,
  numColumns = 4,
  viewMode,
  setViewMode,
  setActiveImageIndex,
  setSelectedPaths,
  selectAll,
  handleCulling,
  handleSetColor,
  handleRotate,
  onExportSelected,
}: UseLibraryShortcutsProps) {
  const lastUndoTriggerAtRef = useRef<number>(0);

  useEffect(() => {
    const triggerUndoRedo = (isRedo: boolean) => {
      const now = performance.now();
      if (now - lastUndoTriggerAtRef.current < 80) return;
      lastUndoTriggerAtRef.current = now;
      if (isRedo) {
        void useUndoStore.getState().redo();
      } else {
        void useUndoStore.getState().undo();
      }
    };
    // Moves the active photo; with Shift the selection becomes the range from the anchor to it.
    const moveTo = (index: number, extend: boolean) => {
      setActiveImageIndex(index);
      const target = displayedImages[index];
      if (!target) return;
      if (!extend) {
        setSelectedPaths(new Set([target.path]));
        return;
      }
      const orderedPaths = displayedImages.map((img) => img.path);
      const lib = useLibraryStore.getState();
      const anchorIdx = resolveAnchorIndex(orderedPaths, lib.selectionAnchorPath, activeImageIndex);
      setSelectedPaths(computeRangeSelection(orderedPaths, anchorIdx, index));
      lib.setSelectionAnchorPath(orderedPaths[anchorIdx] ?? target.path);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger shortcuts if an input/textarea is focused
      if (['INPUT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return;

      // Don't trigger shortcuts if a modal dialog is currently open
      if (useDialogStore.getState().isOpen) return;
      if (useCollectionsStore.getState().isExportModalOpen) return;
      if (document.querySelector('.fixed.inset-0, [data-context-menu]')) return;

      const shortcutPreset = useSettingsStore.getState().shortcutPreset;
      
      // Shortcut: Cmd/Ctrl + Z (Undo) & Cmd/Ctrl + Shift + Z / Ctrl + Y (Redo)
      if (
        ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === 'z' || e.key === 'Z')) ||
        (e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (e.key === 'y' || e.key === 'Y'))
      ) {
        if (useNavigationStore.getState().activeView !== 'library') return;
        e.preventDefault();
        const isRedo = e.shiftKey || e.key === 'y' || e.key === 'Y';
        triggerUndoRedo(isRedo);
        return;
      }

      // Shortcut: Cmd/Ctrl + Shift + E -> Export selected photos
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && (e.key === 'e' || e.key === 'E')) {
        if (useNavigationStore.getState().activeView !== 'library') return;
        e.preventDefault();
        onExportSelected?.();
        return;
      }

      // Shortcut: Cmd/Ctrl + A -> Select All
      if ((e.metaKey || e.ctrlKey) && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        selectAll(displayedImages);
        return;
      }

      // Shortcut: Cmd/Ctrl + F or / -> Focus Quick Search
      if (
        ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && (e.key === 'f' || e.key === 'F')) ||
        (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/')
      ) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('rapidready:focus-search'));
        return;
      }

      // Shortcut: A (without Cmd, Ctrl, Alt, Shift) -> Toggle AF Focus Point Overlay
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'a' || e.key === 'A')) {
        e.preventDefault();
        useLibraryUIStore.getState().toggleAfPoints();
        return;
      }

      // Shortcut: F (without Shift, Cmd, Ctrl, Alt) -> Toggle Fullscreen & Slideshow
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        useLibraryUIStore.getState().toggleFullscreen();
        return;
      }

      // Shortcut: Shift + F (without Cmd/Ctrl) -> Toggle Focus Peaking
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        useLibraryUIStore.getState().toggleFocusPeaking();
        return;
      }

      // Shortcut: H (without Cmd/Ctrl/Shift) -> Cycle Inspector Histogram (Off -> Overlay -> Full)
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        useLibraryUIStore.getState().cycleInspectorHistogramMode();
        return;
      }

      // Shortcut: Cmd/Ctrl + Shift + F -> Reveal in Finder / Explorer
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'f' || e.key === 'F')) {
        e.preventDefault();
        if (activeImage) {
          invoke('show_in_finder', { path: activeImage.path });
        }
        return;
      }

      // Darktable function keys for color labels (F2=Red, F3=Yellow, F4=Green, F5=Blue)
      if (shortcutPreset === 'darktable' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === 'F2') {
          e.preventDefault();
          handleSetColor(activeImage?.culling.color === 'red' ? null : 'red');
          return;
        }
        if (e.key === 'F3') {
          e.preventDefault();
          handleSetColor(activeImage?.culling.color === 'yellow' ? null : 'yellow');
          return;
        }
        if (e.key === 'F4') {
          e.preventDefault();
          handleSetColor(activeImage?.culling.color === 'green' ? null : 'green');
          return;
        }
        if (e.key === 'F5') {
          e.preventDefault();
          handleSetColor(activeImage?.culling.color === 'blue' ? null : 'blue');
          return;
        }
      }

      // Shortcut: F5 (in Lightroom mode) or Cmd/Ctrl + Shift + R -> Refresh / Reconcile active folder
      if ((shortcutPreset !== 'darktable' && e.key === 'F5') || ((e.metaKey || e.ctrlKey) && e.shiftKey && (e.key === 'r' || e.key === 'R'))) {
        e.preventDefault();
        useLibraryStore.getState().reconcileActiveFolder();
        return;
      }

      // Shortcut: Cmd/Ctrl + R -> Rotate CW
      if ((e.metaKey || e.ctrlKey) && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        handleRotate('cw');
        return;
      }

      // Shortcut: Cmd/Ctrl + L -> Rotate CCW
      if ((e.metaKey || e.ctrlKey) && (e.key === 'l' || e.key === 'L')) {
        e.preventDefault();
        handleRotate('ccw');
        return;
      }

      // Shortcut: Shift + R in darktable mode -> Open in configured RAW developer
      if (shortcutPreset === 'darktable' && !e.metaKey && !e.ctrlKey && !e.altKey && e.shiftKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        if (activeImage) {
          openInConfiguredRawDeveloper(activeImage.path);
        }
        return;
      }

      // Shortcut: R (without modifiers)
      if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        if (shortcutPreset === 'darktable') {
          // In darktable: R toggles Reject (-1 vs null)
          handleCulling(activeImage?.culling.flag === -1 ? null : -1, activeImage?.culling.rating || 0);
        } else {
          // In Lightroom standard: R opens in configured RAW developer
          if (activeImage) {
            openInConfiguredRawDeveloper(activeImage.path);
          }
        }
        return;
      }

      // Shortcut: . (Period) -> Rotate CW
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === '.') {
        e.preventDefault();
        handleRotate('cw');
        return;
      }

      // Shortcut: , (Comma) -> Rotate CCW
      if (!e.metaKey && !e.ctrlKey && !e.altKey && e.key === ',') {
        e.preventDefault();
        handleRotate('ccw');
        return;
      }

      // Shortcut: Alt + S -> Toggle RAW+JPEG Stacking
      if (e.altKey && !e.metaKey && !e.ctrlKey && (e.code === 'KeyS' || e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        useLibraryUIStore.getState().toggleStackRawJpeg();
        return;
      }

      // Loupe stack variant switching: J / j in Loupe view when active image is a stack
      if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'j' || e.key === 'J')) {
        if (viewMode === 'loupe' && activeImage?.stackMembers && activeImage.stackMembers.length > 1) {
          e.preventDefault();
          const store = useLibraryUIStore.getState();
          const nextIdx = (store.activeStackVariantIndex + 1) % activeImage.stackMembers.length;
          store.setActiveStackVariantIndex(nextIdx);
          return;
        }
      }

      if (e.key === 'ArrowRight' || e.key === 'j') {
        if (viewMode === 'compare' && e.key === 'ArrowRight') return;
        e.preventDefault();
        if (displayedImages.length === 0) return;
        moveTo(Math.min(displayedImages.length - 1, activeImageIndex + 1), e.shiftKey);
      } else if (e.key === 'ArrowLeft' || e.key === 'k') {
        if (viewMode === 'compare' && e.key === 'ArrowLeft') return;
        e.preventDefault();
        if (displayedImages.length === 0) return;
        moveTo(Math.max(0, activeImageIndex - 1), e.shiftKey);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (
          viewMode === 'loupe' &&
          !useCollectionsStore.getState().activeCollectionId &&
          !useLibraryStore.getState().isViewingLastImport
        ) {
          window.dispatchEvent(
            new CustomEvent('rapidready:step-folder', { detail: { delta: 1 } })
          );
          return;
        }
        if (displayedImages.length === 0) return;
        const step = viewMode === 'grid' ? numColumns : 1;
        moveTo(Math.min(displayedImages.length - 1, activeImageIndex + step), e.shiftKey);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (
          viewMode === 'loupe' &&
          !useCollectionsStore.getState().activeCollectionId &&
          !useLibraryStore.getState().isViewingLastImport
        ) {
          window.dispatchEvent(
            new CustomEvent('rapidready:step-folder', { detail: { delta: -1 } })
          );
          return;
        }
        if (displayedImages.length === 0) return;
        const step = viewMode === 'grid' ? numColumns : 1;
        moveTo(Math.max(0, activeImageIndex - step), e.shiftKey);
      } else {
        switch (e.key) {
          case 'p':
          case 'P':
            handleCulling(1, activeImage?.culling.rating || 0);
            break;
          case 'x':
          case 'X':
            handleCulling(-1, activeImage?.culling.rating || 0);
            break;
          case 'u':
          case 'U':
            handleCulling(null, activeImage?.culling.rating || 0);
            break;
          case '0':
          case '1':
          case '2':
          case '3':
          case '4':
          case '5':
            handleCulling(activeImage?.culling.flag || null, parseInt(e.key));
            break;
          case '6':
            handleSetColor(activeImage?.culling.color === 'red' ? null : 'red');
            break;
          case '7':
            handleSetColor(activeImage?.culling.color === 'yellow' ? null : 'yellow');
            break;
          case '8':
            handleSetColor(activeImage?.culling.color === 'green' ? null : 'green');
            break;
          case '9':
            handleSetColor(activeImage?.culling.color === 'blue' ? null : 'blue');
            break;
          case 'e':
          case 'E':
          case 'Enter':
            setViewMode('loupe');
            e.preventDefault();
            break;
          case 'c':
          case 'C':
            if (displayedImages.length > 0) {
              setViewMode('compare');
              e.preventDefault();
            }
            break;
          case 'g':
          case 'G':
            setViewMode('grid');
            e.preventDefault();
            break;
          case 'm':
          case 'M':
            if (e.metaKey || e.ctrlKey || e.altKey) break; // keep Cmd+M (minimize) working
            setViewMode('calendar');
            e.preventDefault();
            break;
          case 'Escape':
            e.preventDefault();
            if (viewMode === 'fullscreen') {
              useLibraryUIStore.getState().exitFullscreen();
            } else if (viewMode === 'compare') {
              const prev = useLibraryUIStore.getState().previousViewMode;
              setViewMode(prev && prev !== 'compare' ? prev : 'grid');
            } else if (viewMode === 'loupe' || viewMode === 'calendar') {
              setViewMode('grid');
            } else {
              // In grid view: deselect any selected collection, last import, or folder
              // to return the grid view to showing all photos of the configured location
              const libState = useLibraryStore.getState();
              const colState = useCollectionsStore.getState();
              colState.selectCollection(null, null);
              libState.setIsViewingLastImport(false);
              libState.setActiveFolderPath(libState.rootPath || null);
              libState.setSelectedFolderPaths(new Set());
            }
            break;
          case ' ':
            e.preventDefault();
            if (viewMode === 'fullscreen') {
              if (!e.shiftKey) {
                useLibraryUIStore.getState().toggleSlideshowPlaying();
              } else {
                if (activeImageIndex > 0) {
                  const prev = activeImageIndex - 1;
                  setActiveImageIndex(prev);
                  if (displayedImages[prev]) setSelectedPaths(new Set([displayedImages[prev].path]));
                }
              }
            } else {
              if (e.shiftKey) {
                if (activeImageIndex > 0) {
                  const prev = activeImageIndex - 1;
                  setActiveImageIndex(prev);
                  if (displayedImages[prev]) setSelectedPaths(new Set([displayedImages[prev].path]));
                }
              } else {
                if (activeImageIndex < displayedImages.length - 1) {
                  const next = activeImageIndex + 1;
                  setActiveImageIndex(next);
                  if (displayedImages[next]) setSelectedPaths(new Set([displayedImages[next].path]));
                }
              }
            }
            break;
        }
      }
    };
    const canRunLibraryUndo = () => {
      if (useNavigationStore.getState().activeView !== 'library') return false;
      const active = document.activeElement as HTMLElement | null;
      if (active && (['INPUT', 'TEXTAREA'].includes(active.tagName) || active.isContentEditable)) {
        return false;
      }
      if (useDialogStore.getState().isOpen) return false;
      if (useCollectionsStore.getState().isExportModalOpen) return false;
      if (document.querySelector('.fixed.inset-0, [data-context-menu]')) return false;
      return true;
    };

    const handleMenuUndo = () => {
      if (!canRunLibraryUndo()) return;
      triggerUndoRedo(false);
    };

    const handleMenuRedo = () => {
      if (!canRunLibraryUndo()) return;
      triggerUndoRedo(true);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('rapidready:culling-undo', handleMenuUndo);
    window.addEventListener('rapidready:culling-redo', handleMenuRedo);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('rapidready:culling-undo', handleMenuUndo);
      window.removeEventListener('rapidready:culling-redo', handleMenuRedo);
    };
  }, [activeImage, activeImageIndex, displayedImages, handleCulling, handleSetColor, handleRotate, onExportSelected, viewMode, setViewMode, numColumns, selectAll, setSelectedPaths, setActiveImageIndex]);
}
