import { create } from 'zustand';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { useSettingsStore } from './settingsStore';

const resetOsFullscreenIfActive = async () => {
  try {
    const win = getCurrentWindow();
    const isFs = await win.isFullscreen();
    if (isFs) {
      await win.setFullscreen(false);
    }
  } catch (_) {}
};

interface LibraryUIStore {
  viewMode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen';
  previousViewMode: 'grid' | 'calendar' | 'loupe' | 'compare';
  setViewMode: (mode: 'grid' | 'calendar' | 'loupe' | 'compare' | 'fullscreen') => void;
  enterFullscreen: () => void;
  exitFullscreen: () => void;
  toggleFullscreen: () => void;

  compareLayout: '2' | '2x2';
  setCompareLayout: (layout: '2' | '2x2') => void;
  compareSyncZoom: boolean;
  setCompareSyncZoom: (sync: boolean) => void;
  toggleCompareSyncZoom: () => void;
  comparePinFirst: boolean;
  setComparePinFirst: (pin: boolean) => void;
  toggleComparePinFirst: () => void;

  isSlideshowPlaying: boolean;
  setIsSlideshowPlaying: (playing: boolean) => void;
  toggleSlideshowPlaying: () => void;

  slideshowIntervalSec: 2 | 3 | 5 | 10;
  setSlideshowIntervalSec: (sec: 2 | 3 | 5 | 10) => void;

  slideshowLoop: boolean;
  setSlideshowLoop: (loop: boolean) => void;
  toggleSlideshowLoop: () => void;

  slideshowCrossfade: boolean;
  setSlideshowCrossfade: (crossfade: boolean) => void;
  toggleSlideshowCrossfade: () => void;
  
  isInspectorOpen: boolean;
  setIsInspectorOpen: (open: boolean) => void;
  toggleInspector: () => void;
  
  gridThumbnailSize: number;
  setGridThumbnailSize: (size: number) => void;
  
  gridColumns: number;
  setGridColumns: (cols: number) => void;
  
  gridScrollTop: number;
  setGridScrollTop: (top: number) => void;
  
  loupeScale: number;
  setLoupeScale: (scale: number) => void;
  
  showFilmstrip: boolean;
  setShowFilmstrip: (show: boolean) => void;
  toggleFilmstrip: () => void;
  
  filmstripHeight: number;
  setFilmstripHeight: (height: number) => void;
  
  autoAdvance: boolean;
  setAutoAdvance: (val: boolean) => void;
  
  invertScrollZoom: boolean;
  setInvertScrollZoom: (invert: boolean) => void;

  focusPeakingEnabled: boolean;
  setFocusPeakingEnabled: (enabled: boolean) => void;
  toggleFocusPeaking: () => void;

  afPointsEnabled: boolean;
  setAfPointsEnabled: (enabled: boolean) => void;
  toggleAfPoints: () => void;

  focusPeakingColor: FocusPeakingColor;
  setFocusPeakingColor: (color: FocusPeakingColor) => void;

  focusPeakingThreshold: number;
  setFocusPeakingThreshold: (threshold: number) => void;

  inspectorHistogramMode: InspectorHistogramMode;
  setInspectorHistogramMode: (mode: InspectorHistogramMode) => void;
  cycleInspectorHistogramMode: () => void;

  sortBy: LibrarySortBy;
  setSortBy: (sortBy: LibrarySortBy) => void;
  sortDirection: LibrarySortDirection;
  setSortDirection: (dir: LibrarySortDirection) => void;
  toggleSortDirection: () => void;

  stackRawJpeg: boolean;
  setStackRawJpeg: (val: boolean) => void;
  toggleStackRawJpeg: () => void;

  activeStackVariantIndex: number;
  setActiveStackVariantIndex: (idx: number) => void;

  lockLoupeZoom: boolean;
  setLockLoupeZoom: (val: boolean) => void;
  toggleLockLoupeZoom: () => void;
}

export type LibrarySortBy = 'filename' | 'date' | 'folder_date' | 'rating' | 'size';
export type LibrarySortDirection = 'asc' | 'desc';
export type FocusPeakingColor = 'green' | 'red' | 'cyan' | 'yellow';
export type InspectorHistogramMode = 'off' | 'overlay' | 'full';

const getSavedInspectorHistogramMode = (): InspectorHistogramMode => {
  try {
    const val = localStorage.getItem('rapidready_inspector_histogram_mode');
    if (val === 'off' || val === 'overlay' || val === 'full') {
      return val;
    }
  } catch (_) {}
  return 'off';
};

const getSavedFocusPeakingEnabled = (): boolean => {
  try {
    return localStorage.getItem('rapidready_focus_peaking_enabled') === 'true';
  } catch (_) {}
  return false;
};

const getSavedAfPointsEnabled = (): boolean => {
  try {
    return localStorage.getItem('rapidready_af_points_enabled') === 'true';
  } catch (_) {}
  return false;
};

const getSavedInvertScrollZoom = (): boolean => {
  try {
    return localStorage.getItem('rapidready_invert_scroll_zoom') === 'true';
  } catch (_) {}
  return false;
};

const getSavedAutoAdvance = (): boolean => {
  try {
    return localStorage.getItem('rapidready_auto_advance') !== 'false';
  } catch (_) {}
  return true;
};

const getSavedCompareLayout = (): '2' | '2x2' => {
  try {
    const val = localStorage.getItem('rapidready_compare_layout');
    if (val === '2' || val === '2x2') return val;
  } catch (_) {}
  return '2';
};

const getSavedCompareSyncZoom = (): boolean => {
  try {
    return localStorage.getItem('rapidready_compare_sync_zoom') !== 'false';
  } catch (_) {}
  return true;
};

const getSavedComparePinFirst = (): boolean => {
  try {
    return localStorage.getItem('rapidready_compare_pin_first') === 'true';
  } catch (_) {}
  return false;
};

const getSavedLockLoupeZoom = (): boolean => {
  try {
    return localStorage.getItem('rapidready_lock_loupe_zoom') === 'true';
  } catch (_) {}
  return false;
};

const getSavedFocusPeakingColor = (): FocusPeakingColor => {
  try {
    const val = localStorage.getItem('rapidready_focus_peaking_color');
    if (val === 'green' || val === 'red' || val === 'cyan' || val === 'yellow') {
      return val;
    }
  } catch (_) {}
  return 'green';
};

const getSavedFocusPeakingThreshold = (): number => {
  try {
    const val = localStorage.getItem('rapidready_focus_peaking_threshold');
    if (val) {
      const parsed = parseFloat(val);
      if (!isNaN(parsed) && parsed >= 0.005 && parsed <= 0.200) {
        return parsed;
      }
    }
  } catch (_) {}
  return 0.040;
};

const getSavedThumbSize = (): number => {
  try {
    const saved = localStorage.getItem('rapidready_thumb_size');
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (!isNaN(parsed) && parsed >= 120 && parsed <= 400) {
        return parsed;
      }
    }
  } catch (_) {}
  return 180;
};

const getSavedFilmstripHeight = (): number => {
  try {
    const saved = localStorage.getItem('rapidready_filmstrip_height');
    if (saved) {
      const val = parseInt(saved, 10);
      if (!isNaN(val) && val >= 56 && val <= 180) return val;
    }
  } catch (_) {}
  return 80;
};

const getSavedSlideshowInterval = (): 2 | 3 | 5 | 10 => {
  try {
    const val = localStorage.getItem('rapidready_slideshow_interval');
    if (val) {
      const num = parseInt(val, 10);
      if (num === 2 || num === 3 || num === 5 || num === 10) return num;
    }
  } catch (_) {}
  return 3;
};

const getSavedSlideshowLoop = (): boolean => {
  try {
    const val = localStorage.getItem('rapidready_slideshow_loop');
    if (val !== null) return val === 'true';
  } catch (_) {}
  return true;
};

const getSavedSlideshowCrossfade = (): boolean => {
  try {
    const val = localStorage.getItem('rapidready_slideshow_crossfade');
    if (val !== null) return val !== 'false';
  } catch (_) {}
  return true;
};

const getSavedSortBy = (): LibrarySortBy => {
  try {
    const val = localStorage.getItem('rapidready_sort_by_v2');
    if (val === 'filename' || val === 'date' || val === 'folder_date' || val === 'rating' || val === 'size') {
      return val;
    }
  } catch (_) {}
  return 'date';
};

const getSavedSortDirection = (): LibrarySortDirection => {
  try {
    const val = localStorage.getItem('rapidready_sort_direction_v2');
    if (val === 'asc' || val === 'desc') {
      return val;
    }
  } catch (_) {}
  return 'asc';
};

const getSavedStackRawJpeg = (): boolean => {
  try {
    const val = localStorage.getItem('rapidready_stack_raw_jpeg');
    if (val !== null) return val !== 'false';
  } catch (_) {}
  return true;
};

export const useLibraryUIStore = create<LibraryUIStore>((set) => ({
  viewMode: 'grid',
  previousViewMode: 'grid',
  setViewMode: (mode) => {
    if (mode !== 'compare') {
      useSettingsStore.getState().setLastLibraryViewMode(mode);
    }
    set((state) => {
      if (mode === 'fullscreen') {
        const prev = (state.viewMode === 'fullscreen' ? state.previousViewMode : state.viewMode) as 'grid' | 'calendar' | 'loupe' | 'compare';
        return {
          viewMode: 'fullscreen',
          previousViewMode: prev || 'grid',
        };
      } else if (mode === 'compare') {
        resetOsFullscreenIfActive();
        const prev = state.viewMode === 'fullscreen' || state.viewMode === 'compare'
          ? state.previousViewMode
          : state.viewMode;
        return {
          viewMode: 'compare',
          previousViewMode: prev || 'grid',
          isSlideshowPlaying: false,
        };
      } else {
        resetOsFullscreenIfActive();
        return {
          viewMode: mode,
          isSlideshowPlaying: false,
        };
      }
    });
  },
  enterFullscreen: () => {
    useSettingsStore.getState().setLastLibraryViewMode('fullscreen');
    set((state) => {
      const prev = (state.viewMode === 'fullscreen' ? state.previousViewMode : state.viewMode) as 'grid' | 'calendar' | 'loupe' | 'compare';
      return {
        viewMode: 'fullscreen',
        previousViewMode: prev || 'grid',
      };
    });
  },
  exitFullscreen: () => {
    resetOsFullscreenIfActive();
    const targetMode = useLibraryUIStore.getState().previousViewMode || 'grid';
    if (targetMode !== 'compare') {
      useSettingsStore.getState().setLastLibraryViewMode(targetMode);
    }
    set((state) => ({
      viewMode: state.previousViewMode || 'grid',
      isSlideshowPlaying: false,
    }));
  },
  toggleFullscreen: () => {
    const state = useLibraryUIStore.getState();
    if (state.viewMode === 'fullscreen') {
      state.exitFullscreen();
    } else {
      state.enterFullscreen();
    }
  },

  compareLayout: getSavedCompareLayout(),
  setCompareLayout: (layout) => {
    try {
      localStorage.setItem('rapidready_compare_layout', layout);
    } catch (_) {}
    set({ compareLayout: layout });
  },
  compareSyncZoom: getSavedCompareSyncZoom(),
  setCompareSyncZoom: (sync) => {
    try {
      localStorage.setItem('rapidready_compare_sync_zoom', sync ? 'true' : 'false');
    } catch (_) {}
    set({ compareSyncZoom: sync });
  },
  toggleCompareSyncZoom: () =>
    set((state) => {
      const next = !state.compareSyncZoom;
      try {
        localStorage.setItem('rapidready_compare_sync_zoom', next ? 'true' : 'false');
      } catch (_) {}
      return { compareSyncZoom: next };
    }),
  comparePinFirst: getSavedComparePinFirst(),
  setComparePinFirst: (pin) => {
    try {
      localStorage.setItem('rapidready_compare_pin_first', pin ? 'true' : 'false');
    } catch (_) {}
    set({ comparePinFirst: pin });
  },
  toggleComparePinFirst: () =>
    set((state) => {
      const next = !state.comparePinFirst;
      try {
        localStorage.setItem('rapidready_compare_pin_first', next ? 'true' : 'false');
      } catch (_) {}
      return { comparePinFirst: next };
    }),

  isSlideshowPlaying: false,
  setIsSlideshowPlaying: (playing) => set({ isSlideshowPlaying: playing }),
  toggleSlideshowPlaying: () => set((state) => ({ isSlideshowPlaying: !state.isSlideshowPlaying })),

  slideshowIntervalSec: getSavedSlideshowInterval(),
  setSlideshowIntervalSec: (sec) => {
    try {
      localStorage.setItem('rapidready_slideshow_interval', sec.toString());
    } catch (_) {}
    set({ slideshowIntervalSec: sec });
  },

  slideshowLoop: getSavedSlideshowLoop(),
  setSlideshowLoop: (loop) => {
    try {
      localStorage.setItem('rapidready_slideshow_loop', loop ? 'true' : 'false');
    } catch (_) {}
    set({ slideshowLoop: loop });
  },
  toggleSlideshowLoop: () => set((state) => {
    const next = !state.slideshowLoop;
    try {
      localStorage.setItem('rapidready_slideshow_loop', next ? 'true' : 'false');
    } catch (_) {}
    return { slideshowLoop: next };
  }),

  slideshowCrossfade: getSavedSlideshowCrossfade(),
  setSlideshowCrossfade: (crossfade) => {
    try {
      localStorage.setItem('rapidready_slideshow_crossfade', crossfade ? 'true' : 'false');
    } catch (_) {}
    set({ slideshowCrossfade: crossfade });
  },
  toggleSlideshowCrossfade: () => set((state) => {
    const next = !state.slideshowCrossfade;
    try {
      localStorage.setItem('rapidready_slideshow_crossfade', next ? 'true' : 'false');
    } catch (_) {}
    return { slideshowCrossfade: next };
  }),
  
  isInspectorOpen: true,
  setIsInspectorOpen: (open) => set({ isInspectorOpen: open }),
  toggleInspector: () => set((state) => ({ isInspectorOpen: !state.isInspectorOpen })),
  
  gridThumbnailSize: getSavedThumbSize(),
  setGridThumbnailSize: (size) => {
    try {
      localStorage.setItem('rapidready_thumb_size', size.toString());
    } catch (_) {}
    set({ gridThumbnailSize: size });
  },
  
  gridColumns: 4,
  setGridColumns: (cols) => set((state) => (state.gridColumns === cols ? state : { gridColumns: cols })),
  
  gridScrollTop: 0,
  setGridScrollTop: (top) => set({ gridScrollTop: top }),
  
  loupeScale: 0,
  setLoupeScale: (scale) => set({ loupeScale: scale }),
  
  showFilmstrip: true,
  setShowFilmstrip: (show) => set({ showFilmstrip: show }),
  toggleFilmstrip: () => set((state) => ({ showFilmstrip: !state.showFilmstrip })),
  
  filmstripHeight: getSavedFilmstripHeight(),
  setFilmstripHeight: (height) => {
    try {
      localStorage.setItem('rapidready_filmstrip_height', height.toString());
    } catch (_) {}
    set({ filmstripHeight: height });
  },
  
  autoAdvance: getSavedAutoAdvance(),
  setAutoAdvance: (val) => {
    try {
      localStorage.setItem('rapidready_auto_advance', val ? 'true' : 'false');
    } catch (_) {}
    set({ autoAdvance: val });
  },
  
  invertScrollZoom: getSavedInvertScrollZoom(),
  setInvertScrollZoom: (invert) => {
    try {
      localStorage.setItem('rapidready_invert_scroll_zoom', invert ? 'true' : 'false');
    } catch (_) {}
    set({ invertScrollZoom: invert });
  },

  focusPeakingEnabled: getSavedFocusPeakingEnabled(),
  setFocusPeakingEnabled: (enabled) => {
    try {
      localStorage.setItem('rapidready_focus_peaking_enabled', enabled ? 'true' : 'false');
    } catch (_) {}
    set({ focusPeakingEnabled: enabled });
  },
  toggleFocusPeaking: () => set((state) => {
    const next = !state.focusPeakingEnabled;
    try {
      localStorage.setItem('rapidready_focus_peaking_enabled', next ? 'true' : 'false');
    } catch (_) {}
    return { focusPeakingEnabled: next };
  }),

  afPointsEnabled: getSavedAfPointsEnabled(),
  setAfPointsEnabled: (enabled) => {
    try {
      localStorage.setItem('rapidready_af_points_enabled', enabled ? 'true' : 'false');
    } catch (_) {}
    set({ afPointsEnabled: enabled });
  },
  toggleAfPoints: () => set((state) => {
    const next = !state.afPointsEnabled;
    try {
      localStorage.setItem('rapidready_af_points_enabled', next ? 'true' : 'false');
    } catch (_) {}
    return { afPointsEnabled: next };
  }),

  focusPeakingColor: getSavedFocusPeakingColor(),
  setFocusPeakingColor: (color) => {
    try {
      localStorage.setItem('rapidready_focus_peaking_color', color);
    } catch (_) {}
    set({ focusPeakingColor: color });
  },

  focusPeakingThreshold: getSavedFocusPeakingThreshold(),
  setFocusPeakingThreshold: (threshold) => {
    try {
      localStorage.setItem('rapidready_focus_peaking_threshold', threshold.toString());
    } catch (_) {}
    set({ focusPeakingThreshold: threshold });
  },

  inspectorHistogramMode: getSavedInspectorHistogramMode(),
  setInspectorHistogramMode: (mode) => {
    try {
      localStorage.setItem('rapidready_inspector_histogram_mode', mode);
    } catch (_) {}
    set({ inspectorHistogramMode: mode });
  },
  cycleInspectorHistogramMode: () => set((state) => {
    const current = state.inspectorHistogramMode;
    const next: InspectorHistogramMode = current === 'off' ? 'overlay' : current === 'overlay' ? 'full' : 'off';
    try {
      localStorage.setItem('rapidready_inspector_histogram_mode', next);
    } catch (_) {}
    return { inspectorHistogramMode: next };
  }),

  sortBy: getSavedSortBy(),
  setSortBy: (sortBy) => {
    try {
      localStorage.setItem('rapidready_sort_by_v2', sortBy);
    } catch (_) {}
    set({ sortBy });
  },

  sortDirection: getSavedSortDirection(),
  setSortDirection: (dir) => {
    try {
      localStorage.setItem('rapidready_sort_direction_v2', dir);
    } catch (_) {}
    set({ sortDirection: dir });
  },
  toggleSortDirection: () => set((state) => {
    const next: LibrarySortDirection = state.sortDirection === 'asc' ? 'desc' : 'asc';
    try {
      localStorage.setItem('rapidready_sort_direction_v2', next);
    } catch (_) {}
    return { sortDirection: next };
  }),

  stackRawJpeg: getSavedStackRawJpeg(),
  setStackRawJpeg: (val) => {
    try {
      localStorage.setItem('rapidready_stack_raw_jpeg', val ? 'true' : 'false');
    } catch (_) {}
    set({ stackRawJpeg: val });
  },
  toggleStackRawJpeg: () => set((state) => {
    const next = !state.stackRawJpeg;
    try {
      localStorage.setItem('rapidready_stack_raw_jpeg', next ? 'true' : 'false');
    } catch (_) {}
    return { stackRawJpeg: next };
  }),

  activeStackVariantIndex: 0,
  setActiveStackVariantIndex: (idx) => set({ activeStackVariantIndex: Math.max(0, idx) }),

  lockLoupeZoom: getSavedLockLoupeZoom(),
  setLockLoupeZoom: (val) => {
    try {
      localStorage.setItem('rapidready_lock_loupe_zoom', val ? 'true' : 'false');
    } catch (_) {}
    set({ lockLoupeZoom: val });
  },
  toggleLockLoupeZoom: () => set((state) => {
    const next = !state.lockLoupeZoom;
    try {
      localStorage.setItem('rapidready_lock_loupe_zoom', next ? 'true' : 'false');
    } catch (_) {}
    return { lockLoupeZoom: next };
  }),
}));
