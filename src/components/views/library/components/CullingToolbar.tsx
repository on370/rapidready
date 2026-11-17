import React, { useRef, useState, useEffect, useMemo } from 'react';
import {
  LayoutGrid, PanelRight, ArrowRightToLine, Star, Trash2, Check,
  Rocket, FolderOpen, ZoomIn, ZoomOut, RotateCw, RotateCcw,
  SquareArrowOutUpRight, CircleSlash, Tag, ChevronDown, X, ScanEye, Crosshair,
  Maximize2, Columns2,
  GalleryThumbnails,
  ArrowDownAZ, Calendar, CalendarDays, HardDrive, ArrowUpNarrowWide, ArrowDownWideNarrow,
  Layers, FolderTree, Search, SlidersHorizontal, Camera, Aperture, Gauge, FileImage, Download
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../../i18n';
import { invoke } from '@tauri-apps/api/core';
import { LibraryImage, useLibraryStore } from '../../../../stores/libraryStore';
import { useLibraryUIStore } from '../../../../stores/libraryUIStore';
import { useCollectionsStore } from '../../../../stores/collectionsStore';
import { useSettingsStore, getRawDeveloperDisplayName, openInConfiguredRawDeveloper } from '../../../../stores/settingsStore';
import { HelpPopover } from '../../../ui/HelpPopover';
import { COLOR_PALETTE, getColorConfig } from '../../../../constants/culling';
import { normalizeSlash } from '../../../../utils/image';
import { formatQueryToken, getFileExtensionLower } from '../../../../utils/searchQuery';
import { modSymbol, shiftSymbol, revealLabel } from '../../../../utils/platform';

export interface CullingToolbarProps {
  activeImage: LibraryImage | undefined;
  displayedImages: LibraryImage[];
  availableTags: Array<{ name: string; count: number }>;
  colorCounts: Map<string, number>;
  ratingCounts: number[];
  rejectedCount: number;
  handleCulling: (flag: number | null, rating: number) => void;
  handleSetColor: (color: string | null) => void;
  handleRotate: (direction: 'cw' | 'ccw') => void;
  handleDeleteRejected: () => void;
  toggleInspector: () => void;
  onExportSelected?: () => void;
}

export const CullingToolbar = React.memo(function CullingToolbar({
  activeImage,
  displayedImages,
  availableTags,
  colorCounts,
  ratingCounts,
  rejectedCount,
  handleCulling,
  handleSetColor,
  handleRotate,
  handleDeleteRejected,
  toggleInspector,
  onExportSelected,
}: CullingToolbarProps) {
  const { t, i18n } = useTranslation('library');
  const isEn = !isGermanLang(i18n);
  const { shortcutPreset, rawDeveloper, customRawDeveloperPath } = useSettingsStore();
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);

  // Domain Store
  const {
    activeFolderPath,
    selectedFolderPaths,
    isViewingLastImport,
    filterMode,
    setFilterMode,
    selectedRatingFilter,
    setSelectedRatingFilter,
    selectedColorFilter,
    setSelectedColorFilter,
    selectedTagFilter,
    setSelectedTagFilter,
    searchQuery,
    setSearchQuery,
    images: allArchiveImages,
    selectedPaths,
  } = useLibraryStore();

  // UI Store
  const {
    viewMode,
    setViewMode,
    autoAdvance,
    setAutoAdvance,
    gridThumbnailSize,
    setGridThumbnailSize,
    loupeScale,
    setLoupeScale,
    focusPeakingEnabled,
    toggleFocusPeaking,
    afPointsEnabled,
    toggleAfPoints,
    focusPeakingColor,
    setFocusPeakingColor,
    focusPeakingThreshold,
    setFocusPeakingThreshold,
    sortBy,
    setSortBy,
    sortDirection,
    setSortDirection,
    toggleSortDirection,
    stackRawJpeg,
    toggleStackRawJpeg,
  } = useLibraryUIStore();
  // The size slider sets the thumbnail size in grid and the day size in calendar; zoom elsewhere.
  const thumbSizeMode = viewMode === 'grid' || viewMode === 'calendar';

  const activeCollectionId = useCollectionsStore((s) => s.activeCollectionId);

  const toolbarRef = useRef<HTMLDivElement>(null);
  const shareMenuRef = useRef<HTMLDivElement>(null);
  const colorPaletteRef = useRef<HTMLDivElement>(null);
  const ratingFilterRef = useRef<HTMLDivElement>(null);
  const colorFilterRef = useRef<HTMLDivElement>(null);
  const tagFilterRef = useRef<HTMLDivElement>(null);
  const focusMenuRef = useRef<HTMLDivElement>(null);
  const sortMenuRef = useRef<HTMLDivElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [isShareOpen, setIsShareOpen] = useState(false);
  const [isColorPaletteOpen, setIsColorPaletteOpen] = useState(false);
  const [isRatingFilterOpen, setIsRatingFilterOpen] = useState(false);
  const [isColorFilterOpen, setIsColorFilterOpen] = useState(false);
  const [isTagFilterOpen, setIsTagFilterOpen] = useState(false);
  const [isFocusSettingsOpen, setIsFocusSettingsOpen] = useState(false);
  const [isSortMenuOpen, setIsSortMenuOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);

  // Listen for global Cmd/Ctrl+F or '/' shortcut event
  useEffect(() => {
    const handleFocusSearch = () => {
      setIsSearchOpen(true);
      setIsSearchDropdownOpen(true);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      });
    };
    window.addEventListener('rapidready:focus-search', handleFocusSearch);
    return () => window.removeEventListener('rapidready:focus-search', handleFocusSearch);
  }, []);

  // Close menus when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (shareMenuRef.current && !shareMenuRef.current.contains(e.target as Node)) {
        setIsShareOpen(false);
      }
      if (colorPaletteRef.current && !colorPaletteRef.current.contains(e.target as Node)) {
        setIsColorPaletteOpen(false);
      }
      if (ratingFilterRef.current && !ratingFilterRef.current.contains(e.target as Node)) {
        setIsRatingFilterOpen(false);
      }
      if (colorFilterRef.current && !colorFilterRef.current.contains(e.target as Node)) {
        setIsColorFilterOpen(false);
      }
      if (tagFilterRef.current && !tagFilterRef.current.contains(e.target as Node)) {
        setIsTagFilterOpen(false);
      }
      if (focusMenuRef.current && !focusMenuRef.current.contains(e.target as Node)) {
        setIsFocusSettingsOpen(false);
      }
      if (sortMenuRef.current && !sortMenuRef.current.contains(e.target as Node)) {
        setIsSortMenuOpen(false);
      }
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsSearchDropdownOpen(false);
        if (!useLibraryStore.getState().searchQuery) {
          setIsSearchOpen(false);
        }
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const topLevelSelection = useMemo(() => {
    if (!selectedFolderPaths || selectedFolderPaths.size === 0) return { count: 0, singleTopPath: null };
    let count = 0;
    let singleTopPath: string | null = null;
    for (const path of selectedFolderPaths) {
      let hasAncestorInSet = false;
      let cur = path;
      while (true) {
        const slash = cur.lastIndexOf('/');
        if (slash <= 0) break;
        cur = cur.substring(0, slash);
        if (selectedFolderPaths.has(cur)) {
          hasAncestorInSet = true;
          break;
        }
      }
      if (!hasAncestorInSet) {
        count++;
        singleTopPath = path;
      }
    }
    return { count, singleTopPath };
  }, [selectedFolderPaths]);

  // Detect trailing prefix for contextual 1-click value suggestions (only computed while dropdown is open)
  const trailingPrefixMatch = useMemo(() => {
    if (!isSearchDropdownOpen) return null;
    const m = searchQuery.match(/(?:^|\s)(camera|cam|lens|tag|kw|type):([^\s"]*)$/i);
    if (!m) return null;
    const rawPrefix = m[1].toLowerCase();
    const canonical = rawPrefix === 'cam' ? 'camera' : rawPrefix === 'kw' ? 'tag' : rawPrefix;
    return {
      canonical: canonical as 'camera' | 'lens' | 'tag' | 'type',
      partial: m[2].toLowerCase(),
      matchLen: m[0].length,
      leadingSpace: m[0].startsWith(' ') ? ' ' : '',
    };
  }, [isSearchDropdownOpen, searchQuery]);

  const prefixValueSuggestions = useMemo(() => {
    if (!isSearchDropdownOpen || !trailingPrefixMatch) return [];
    const { canonical, partial } = trailingPrefixMatch;
    const counts = new Map<string, number>();

    if (canonical === 'type') {
      let rawCount = 0;
      let jpgCount = 0;
      let vidCount = 0;
      const extCounts = new Map<string, number>();
      for (const img of allArchiveImages) {
        if (img.is_raw) rawCount++;
        else if (img.is_video) vidCount++;
        else {
          const ext = getFileExtensionLower(img.name);
          if (ext === 'jpg' || ext === 'jpeg') jpgCount++;
        }
        const ext = getFileExtensionLower(img.name);
        if (ext) extCounts.set(ext.toUpperCase(), (extCounts.get(ext.toUpperCase()) || 0) + 1);
      }
      if (rawCount > 0) counts.set('raw', rawCount);
      if (jpgCount > 0) counts.set('jpg', jpgCount);
      if (vidCount > 0) counts.set('video', vidCount);
      for (const [ext, c] of extCounts.entries()) {
        const lower = ext.toLowerCase();
        if (lower !== 'jpg' && lower !== 'jpeg') {
          counts.set(lower, c);
        }
      }
    } else if (canonical === 'camera') {
      for (const img of allArchiveImages) {
        if (img.camera) counts.set(img.camera, (counts.get(img.camera) || 0) + 1);
      }
    } else if (canonical === 'lens') {
      for (const img of allArchiveImages) {
        if (img.lens) counts.set(img.lens, (counts.get(img.lens) || 0) + 1);
      }
    } else if (canonical === 'tag') {
      for (const img of allArchiveImages) {
        for (const tag of img.culling.tags) {
          counts.set(tag, (counts.get(tag) || 0) + 1);
        }
      }
    }

    return Array.from(counts.entries())
      .filter(([val]) => !partial || val.toLowerCase().includes(partial))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([value, count]) => ({ value, count }));
  }, [isSearchDropdownOpen, trailingPrefixMatch, allArchiveImages]);

  const handleInsertPrefix = (prefix: string) => {
    const trimmedEnd = searchQuery.trimEnd();
    const next = trimmedEnd ? `${trimmedEnd} ${prefix}:` : `${prefix}:`;
    setSearchQuery(next);
    setIsSearchOpen(true);
    setIsSearchDropdownOpen(true);
    requestAnimationFrame(() => {
      const el = searchInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };

  const handleSelectPrefixValue = (value: string) => {
    if (!trailingPrefixMatch) return;
    const base = searchQuery.slice(0, searchQuery.length - trailingPrefixMatch.matchLen);
    const token = formatQueryToken(trailingPrefixMatch.canonical, value);
    const next = `${base}${trailingPrefixMatch.leadingSpace}${token} `;
    setSearchQuery(next);
    setIsSearchDropdownOpen(false);
    requestAnimationFrame(() => {
      const el = searchInputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(next.length, next.length);
      }
    });
  };

  const searchExpanded = isSearchOpen || searchQuery.length > 0;

  return (
    <>
      {/* 1. Header Bar: Title, Stats, AutoAdvance, Zoom, View Mode */}
      <div className="px-6 py-4 border-b border-app-border flex items-center justify-between flex-shrink-0">
        <div>
          <h2 className="text-lg font-bold text-txt-primary truncate max-w-[400px]">
            {isViewingLastImport
              ? t('header.lastImport')
              : topLevelSelection.count > 1
                ? t('header.multipleFolders', { count: topLevelSelection.count, defaultValue: `${topLevelSelection.count} Ordner` })
                : topLevelSelection.count === 1 && topLevelSelection.singleTopPath
                  ? (normalizeSlash(topLevelSelection.singleTopPath).split('/').pop() || topLevelSelection.singleTopPath)
                  : activeFolderPath
                    ? normalizeSlash(activeFolderPath).split('/').pop()
                    : t('header.allImages')}
          </h2>
          <p className="text-xs text-txt-tertiary mt-0.5">
            {displayedImages.length} {t('previewFiles', 'files')} · {(displayedImages.reduce((acc, img) => acc + img.size, 0) / (1024 * 1024)).toFixed(1)} MB
          </p>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {/* Uncluttered Quick Search (Icon -> Expandable Input + Query Prefix Dropdown) */}
          <div ref={searchBoxRef} className="relative">
            {!searchExpanded ? (
              <button
                type="button"
                onClick={() => {
                  setIsSearchOpen(true);
                  setIsSearchDropdownOpen(true);
                  requestAnimationFrame(() => searchInputRef.current?.focus());
                }}
                className="w-[30px] h-[30px] flex items-center justify-center rounded-lg border bg-app-card border-app-border text-txt-tertiary hover:text-txt-secondary hover:border-app-border-hover transition-colors cursor-pointer"
                title={t('search.openTooltip', { shortcut: `${modSymbol}F` })}
                aria-label={t('search.openTooltip', { shortcut: `${modSymbol}F` })}
              >
                <Search className="w-3.5 h-3.5" />
              </button>
            ) : (
              <div
                title={searchQuery.trim() ? searchQuery : undefined}
                className={`h-[30px] flex items-center gap-1.5 px-2 rounded-lg bg-app-input border focus-within:border-accent transition-all ${
                  searchQuery.trim() !== ''
                    ? 'w-72 lg:w-80 xl:w-96 border-accent/50'
                    : 'w-60 border-app-border'
                }`}
              >
                <Search className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  title={searchQuery.trim() ? searchQuery : undefined}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setIsSearchDropdownOpen(true);
                  }}
                  onFocus={() => setIsSearchDropdownOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      setSearchQuery('');
                      setIsSearchDropdownOpen(false);
                      setIsSearchOpen(false);
                      searchInputRef.current?.blur();
                    } else if (e.key === 'Enter') {
                      e.preventDefault();
                      setIsSearchDropdownOpen(false);
                      searchInputRef.current?.blur();
                    }
                  }}
                  placeholder={t('search.placeholder')}
                  className="flex-1 min-w-0 bg-transparent text-xs text-txt-primary placeholder:text-txt-tertiary outline-none"
                />
                {searchQuery.trim() !== '' && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-accent/15 text-accent flex-shrink-0 tabular-nums leading-none">
                    {displayedImages.length}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setIsSearchDropdownOpen((prev) => !prev);
                    searchInputRef.current?.focus();
                  }}
                  className={`p-0.5 rounded transition-colors cursor-pointer flex-shrink-0 ${
                    isSearchDropdownOpen ? 'text-accent bg-accent/10' : 'text-txt-tertiary hover:text-txt-secondary'
                  }`}
                  title={t('search.filtersToggleTooltip')}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setIsSearchDropdownOpen(false);
                    setIsSearchOpen(false);
                  }}
                  className="w-5 h-5 rounded-full flex items-center justify-center bg-hi-10 hover:bg-danger/20 text-txt-primary hover:text-danger transition-colors cursor-pointer flex-shrink-0"
                  title={t('search.clearTooltip')}
                >
                  <X className="w-3 h-3 stroke-[2.25]" />
                </button>
              </div>
            )}

            {/* Query Prefix & Value Suggestions Dropdown */}
            {searchExpanded && isSearchDropdownOpen && (
              <div className="absolute top-full right-0 mt-1.5 w-72 rounded-xl bg-app-menu border border-app-border shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                {trailingPrefixMatch && prefixValueSuggestions.length > 0 ? (
                  <>
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-txt-tertiary">
                      {t('search.suggestionsHeader', { prefix: `${trailingPrefixMatch.canonical}:` })}
                    </div>
                    <div className="max-h-56 overflow-y-auto">
                      {prefixValueSuggestions.map(({ value, count }) => (
                        <button
                          key={value}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleSelectPrefixValue(value)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-left text-txt-secondary hover:bg-hi-5 hover:text-txt-primary transition-colors cursor-pointer"
                        >
                          <span className="truncate">{value}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-hi-5 border border-hi-10 text-txt-tertiary tabular-nums flex-shrink-0">
                            {count}
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-txt-tertiary">
                      {t('search.prefixesHeader')}
                    </div>
                    {[
                      { prefix: 'camera', label: t('search.prefixCamera'), hint: 'camera:"Sony…"', icon: <Camera className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'lens', label: t('search.prefixLens'), hint: 'lens:"24mm"', icon: <Aperture className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'iso', label: t('search.prefixIso'), hint: 'iso:>=1600', icon: <Gauge className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'tag', label: t('search.prefixTag'), hint: 'tag:sunset', icon: <Tag className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'type', label: t('search.prefixType'), hint: 'type:raw', icon: <FileImage className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'rating', label: t('search.prefixRating'), hint: 'rating:>=4', icon: <Star className="w-3.5 h-3.5 text-txt-tertiary" /> },
                      { prefix: 'date', label: t('search.prefixDate'), hint: 'date:2024-08', icon: <Calendar className="w-3.5 h-3.5 text-txt-tertiary" /> },
                    ].map((item) => (
                      <button
                        key={item.prefix}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleInsertPrefix(item.prefix)}
                        className="w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-left text-txt-secondary hover:bg-hi-5 hover:text-txt-primary transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {item.icon}
                          <span className="truncate font-medium">{item.label}</span>
                        </div>
                        <code className="text-[10px] font-mono text-txt-tertiary bg-hi-5 px-1.5 py-0.5 rounded flex-shrink-0">
                          {item.hint}
                        </code>
                      </button>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          <div className="w-px h-5 bg-app-border mx-0.5"></div>

          {/* Auto-Advance Toggle */}
          <button
            onClick={() => setAutoAdvance(!autoAdvance)}
            className={`w-[30px] h-[30px] flex items-center justify-center rounded-lg border transition-colors cursor-pointer ${
              autoAdvance
                ? 'bg-accent/15 border-accent/40 text-accent hover:bg-accent/25'
                : 'bg-app-card border-app-border text-txt-tertiary hover:text-txt-secondary hover:border-app-border-hover'
            }`}
            title={autoAdvance ? t('toolbar.autoAdvanceTooltipActive') : t('toolbar.autoAdvanceTooltipInactive')}
            aria-label={t('toolbar.autoAdvance')}
          >
            <ArrowRightToLine className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-5 bg-app-border mx-0.5"></div>

          {/* Dual-Mode Zoom Slider (Grid Thumbnail Zoom / Loupe Image Zoom) */}
          <div
            className="flex items-center gap-1.5 bg-app-card border border-app-border rounded-lg px-2 py-1 h-[30px]"
            title={
              thumbSizeMode
                ? t('toolbar.zoomThumbnailSize', { size: gridThumbnailSize })
                : loupeScale <= 0
                  ? t('toolbar.zoomFit')
                  : t('toolbar.zoomPercent', { percent: Math.round(loupeScale * 100) })
            }
          >
            <button
              onClick={() => {
                if (thumbSizeMode) {
                  setGridThumbnailSize(Math.max(120, gridThumbnailSize - 20));
                } else {
                  if (loupeScale <= 1) {
                    setLoupeScale(0);
                  } else {
                    setLoupeScale(Math.max(1, Math.round((loupeScale - 0.25) * 100) / 100));
                  }
                }
              }}
              className="text-txt-tertiary hover:text-txt-secondary transition-colors cursor-pointer p-0.5 rounded"
              title={thumbSizeMode ? t('toolbar.smallerThumbnails') : t('toolbar.zoomOut')}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <input
              type="range"
              min={thumbSizeMode ? 120 : 0}
              max={thumbSizeMode ? 400 : 5}
              step={thumbSizeMode ? 10 : 0.1}
              value={thumbSizeMode ? gridThumbnailSize : loupeScale}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                if (thumbSizeMode) {
                  setGridThumbnailSize(val);
                } else {
                  setLoupeScale(val < 0.5 ? 0 : val);
                }
              }}
              className="zoom-slider w-16 sm:w-20 md:w-24 cursor-pointer"
            />

            <button
              onClick={() => {
                if (thumbSizeMode) {
                  setGridThumbnailSize(Math.min(400, gridThumbnailSize + 20));
                } else {
                  if (loupeScale <= 0) {
                    setLoupeScale(1);
                  } else {
                    setLoupeScale(Math.min(5, Math.round((loupeScale + 0.25) * 100) / 100));
                  }
                }
              }}
              className="text-txt-tertiary hover:text-txt-secondary transition-colors cursor-pointer p-0.5 rounded"
              title={thumbSizeMode ? t('toolbar.largerThumbnails') : t('toolbar.zoomIn')}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="w-px h-5 bg-app-border mx-0.5"></div>

          {/* View mode toggle: Grid / Calendar / Loupe / Compare / Fullscreen */}
          <div className="flex items-center bg-app-card border border-app-border rounded-lg p-0.5">
            <button
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${viewMode === 'grid' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:text-txt-secondary'}`}
              onClick={() => setViewMode('grid')}
              title={t('toolbar.viewGridTooltip', 'Rasteransicht (G)')}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{t('toolbar.viewGrid', 'Raster')}</span>
            </button>
            <button
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${viewMode === 'calendar' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:text-txt-secondary'}`}
              onClick={() => setViewMode('calendar')}
              title={t('toolbar.viewCalendarTooltip')}
              data-view-calendar
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>{t('toolbar.viewCalendar')}</span>
            </button>
            <button
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${viewMode === 'loupe' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:text-txt-secondary'}`}
              onClick={() => setViewMode('loupe')}
              title={t('toolbar.viewLoupeTooltip', 'Lupenansicht (E)')}
            >
              <GalleryThumbnails className="w-3.5 h-3.5" />
              <span>{t('toolbar.viewLoupe', 'Lupe')}</span>
            </button>
            <button
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${viewMode === 'compare' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:text-txt-secondary'}`}
              onClick={() => setViewMode('compare')}
              disabled={displayedImages.length === 0}
              title={t('toolbar.viewCompareTooltip', 'Vergleichsansicht (C)')}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>{t('toolbar.viewCompare', 'Vergleich')}</span>
            </button>
            <button
              className={`px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${viewMode === 'fullscreen' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:text-txt-secondary'}`}
              onClick={() => setViewMode('fullscreen')}
              title={t('toolbar.viewFullWindowTooltip', 'Vollfenster & Diashow (F)')}
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>{t('toolbar.viewFullWindow', 'Vollfenster')}</span>
            </button>
          </div>

          <div className="w-px h-5 bg-app-border mx-0.5"></div>

          {/* Focus Peaking Button & Settings Dropdown */}
          <div className="relative" ref={focusMenuRef}>
            <div className={`flex items-center rounded-lg p-0.5 border transition-all ${
              focusPeakingEnabled
                ? 'bg-accent/15 border-accent/40 text-accent shadow-sm'
                : 'bg-app-card border-app-border text-txt-tertiary'
            }`}>
              <button
                onClick={toggleFocusPeaking}
                className={`px-2 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${
                  focusPeakingEnabled
                    ? 'text-accent font-semibold'
                    : 'text-txt-tertiary hover:text-txt-secondary'
                }`}
                title={t('toolbar.focusPeakingTooltip', `Focus Peaking (${shiftSymbol}F)`)}
              >
                <ScanEye className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t('toolbar.focusPeaking', 'Focus')}</span>
              </button>
              <button
                onClick={() => setIsFocusSettingsOpen(prev => !prev)}
                className={`px-1 py-1.5 rounded-r-md transition-colors cursor-pointer ${
                  focusPeakingEnabled
                    ? 'text-accent/80 hover:text-accent hover:bg-accent/20'
                    : 'text-txt-tertiary hover:text-txt-secondary hover:bg-app-hover'
                }`}
                title={t('toolbar.focusSettings', 'Focus-Einstellungen')}
              >
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
            </div>

            {/* Focus Settings Popover */}
            {isFocusSettingsOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-60 bg-app-menu border border-app-border rounded-xl shadow-2xl p-3 z-50 animate-in fade-in zoom-in-95 duration-100">
                <div className="text-[11px] font-semibold text-txt-primary mb-2 flex items-center justify-between">
                  <span>{t('toolbar.focusSettingsTitle', 'Focus Peaking')}</span>
                  <kbd className="text-[10px] font-mono text-txt-tertiary bg-app-card border border-app-border px-1.5 py-0.5 rounded">{shiftSymbol}F</kbd>
                </div>

                {/* Color selection */}
                <div className="mb-3">
                  <label className="text-[10px] uppercase tracking-wider font-semibold text-txt-tertiary block mb-1.5">
                    {t('toolbar.focusColor', 'Farbe')}
                  </label>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['green', 'red', 'cyan', 'yellow'] as const).map((color) => {
                      const bgClass = color === 'green'
                        ? 'bg-[#00ff40]'
                        : color === 'red'
                        ? 'bg-[#ff2a4b]'
                        : color === 'cyan'
                        ? 'bg-[#00e5ff]'
                        : 'bg-[#ffee00]';
                      const isSelected = focusPeakingColor === color;
                      return (
                        <button
                          key={color}
                          onClick={() => setFocusPeakingColor(color)}
                          className={`h-7 rounded-md flex items-center justify-center transition-all cursor-pointer border ${
                            isSelected
                              ? 'border-white ring-2 ring-white/30 scale-105'
                              : 'border-transparent opacity-60 hover:opacity-100'
                          } ${bgClass}`}
                          title={t(`toolbar.focusColor_${color}`, color)}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 text-black drop-shadow" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Threshold / Sensitivity Presets */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-[10px] uppercase tracking-wider font-semibold text-txt-tertiary">
                      {t('toolbar.focusSensitivity', 'Empfindlichkeit')}
                    </label>
                    <span className="text-[10px] font-mono text-txt-tertiary">
                      {focusPeakingThreshold < 0.030
                        ? t('toolbar.focusSensHigh', 'Hoch')
                        : focusPeakingThreshold >= 0.055
                        ? t('toolbar.focusSensLow', 'Niedrig')
                        : t('toolbar.focusSensNormal', 'Normal')}
                    </span>
                  </div>
                  <div className="flex rounded-lg bg-app-card border border-app-border p-0.5">
                    <button
                      onClick={() => setFocusPeakingThreshold(0.070)}
                      className={`flex-1 py-1 rounded text-[10px] font-medium transition-all cursor-pointer ${
                        focusPeakingThreshold >= 0.055 ? 'bg-accent/20 text-accent font-semibold' : 'text-txt-tertiary hover:text-txt-secondary'
                      }`}
                    >
                      {t('toolbar.focusSensLow', 'Niedrig')}
                    </button>
                    <button
                      onClick={() => setFocusPeakingThreshold(0.040)}
                      className={`flex-1 py-1 rounded text-[10px] font-medium transition-all cursor-pointer ${
                        focusPeakingThreshold >= 0.030 && focusPeakingThreshold < 0.055 ? 'bg-accent/20 text-accent font-semibold' : 'text-txt-tertiary hover:text-txt-secondary'
                      }`}
                    >
                      {t('toolbar.focusSensNormal', 'Normal')}
                    </button>
                    <button
                      onClick={() => setFocusPeakingThreshold(0.020)}
                      className={`flex-1 py-1 rounded text-[10px] font-medium transition-all cursor-pointer ${
                        focusPeakingThreshold < 0.030 ? 'bg-accent/20 text-accent font-semibold' : 'text-txt-tertiary hover:text-txt-secondary'
                      }`}
                    >
                      {t('toolbar.focusSensHigh', 'Hoch')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* AF Focus Points Overlay Toggle */}
          <button
            onClick={toggleAfPoints}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 transition-all duration-150 cursor-pointer ${
              afPointsEnabled
                ? 'bg-accent/15 border-accent/40 text-accent font-semibold shadow-sm'
                : 'bg-app-card border-app-border text-txt-tertiary hover:text-txt-secondary hover:border-app-border-hover'
            }`}
            title={t('toolbar.afPointsTooltip', 'AF-Messfeld ein-/ausschalten (A)')}
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t('toolbar.afPoints', 'AF')}</span>
          </button>

          <div className="w-px h-5 bg-app-border mx-1"></div>
          <HelpPopover viewMode={viewMode} />
          <button className="p-2 rounded-lg hover:bg-app-hover transition-colors cursor-pointer" onClick={toggleInspector} title={t('toolbar.toggleInspector')}>
            <PanelRight className="w-4 h-4 text-txt-secondary" />
          </button>
        </div>
      </div>

      {/* 2. Filter Bar: All/Picks/Rejects + Rating, Color, Tag Dropdowns */}
      <div className="relative z-40 flex items-center gap-3 px-4 py-2 border-b border-app-border bg-app-panel/60 flex-shrink-0 text-xs">
        <span className="text-txt-tertiary font-medium">{t('filters.label')}</span>
        <div className="flex items-center gap-1 text-[11px]">
          <button onClick={() => setFilterMode('all')} className={`filter-pill px-2 py-1 rounded-md font-medium ${filterMode === 'all' ? 'bg-accent/15 text-accent' : 'text-txt-tertiary hover:bg-app-hover'}`}>{t('filters.all')}</button>
          <button onClick={() => setFilterMode('picks')} className={`filter-pill px-2 py-1 rounded-md font-medium flex items-center gap-1 ${filterMode === 'picks' ? 'bg-success/15 text-success' : 'text-txt-tertiary hover:bg-app-hover'}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-success"></span>{t('filters.picks')}
          </button>
          <button onClick={() => setFilterMode('rejected')} className={`filter-pill px-2 py-1 rounded-md font-medium flex items-center gap-1 ${filterMode === 'rejected' ? 'bg-danger/15 text-danger' : 'text-txt-tertiary hover:bg-app-hover'}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-danger"></span>{t('filters.rejected')}
          </button>
        </div>
        <div className="w-px h-4 bg-app-border"></div>

        {/* Rating Filter Dropdown */}
        <div ref={ratingFilterRef} className="relative">
          {selectedRatingFilter !== null ? (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-warning/15 text-warning border border-warning/30 text-[11px] font-medium">
              <Star className="w-3 h-3 fill-warning text-warning" />
              <button
                onClick={() => setIsRatingFilterOpen(prev => !prev)}
                className="flex items-center gap-1 hover:underline cursor-pointer"
                title={t('filters.ratingFilter')}
              >
                <span>≥{selectedRatingFilter}★</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedRatingFilter(null);
                }}
                className="p-0.5 hover:bg-warning/20 rounded cursor-pointer ml-0.5 text-warning/70 hover:text-warning"
                title={t('filters.allRatings')}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsRatingFilterOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                isRatingFilterOpen ? 'bg-app-hover text-txt-primary' : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary'
              }`}
              title={t('filters.ratingFilter')}
            >
              <Star className="w-3 h-3 text-warning/70" />
              <span>{t('filters.allRatings')}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>
          )}

          {/* Rating Dropdown Menu */}
          {isRatingFilterOpen && (
            <div className="absolute top-full left-0 mt-1 w-48 rounded-lg bg-app-menu border border-app-border shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
              <button
                onClick={() => {
                  setSelectedRatingFilter(null);
                  setIsRatingFilterOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                  selectedRatingFilter === null ? 'text-accent font-medium' : 'text-txt-secondary'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Star className="w-3.5 h-3.5 opacity-60" />
                  <span>{t('filters.allRatings')}</span>
                </div>
                {selectedRatingFilter === null && <Check className="w-3.5 h-3.5 text-accent" />}
              </button>

              <div className="h-px bg-app-border my-1" />

              {[1, 2, 3, 4, 5].map(stars => (
                <button
                  key={stars}
                  onClick={() => {
                    setSelectedRatingFilter(stars);
                    setIsRatingFilterOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                    selectedRatingFilter === stars ? 'text-warning font-medium bg-warning/10' : 'text-txt-secondary'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold">≥{stars}</span>
                    <div className="flex items-center">
                      {Array.from({ length: stars }).map((_, i) => (
                        <Star key={i} className="w-3 h-3 fill-warning text-warning" />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <span className="text-[10px] px-1.5 py-0.2 bg-hi-5 border border-hi-10 rounded-full text-txt-tertiary">
                      {ratingCounts[stars]}
                    </span>
                    {selectedRatingFilter === stars && <Check className="w-3.5 h-3.5 text-warning" />}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-app-border"></div>

        {/* Color Filter Dropdown */}
        <div ref={colorFilterRef} className="relative">
          {selectedColorFilter ? (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-hi-10 text-txt-primary border border-hi-20 text-[11px] font-medium">
              <span className={`w-3 h-3 rounded-full ${getColorConfig(selectedColorFilter)?.bg} ring-1 ring-white/30 flex-shrink-0`} />
              <button
                onClick={() => setIsColorFilterOpen(prev => !prev)}
                className="flex items-center gap-1 hover:underline cursor-pointer"
                title={t('filters.colorFilter')}
              >
                <span>{t(`colors.${selectedColorFilter}`)}</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedColorFilter(null);
                }}
                className="p-0.5 hover:bg-hi-20 rounded cursor-pointer ml-0.5 text-txt-secondary hover:text-txt-primary"
                title={t('filters.allColors')}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsColorFilterOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                isColorFilterOpen ? 'bg-app-hover text-txt-primary' : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary'
              }`}
              title={t('filters.colorFilter')}
            >
              <span
                className="w-3 h-3 rounded-full ring-1 ring-white/20 flex-shrink-0"
                style={{
                  background: 'conic-gradient(from 0deg, #ef4444 0deg 72deg, #fbbf24 72deg 144deg, #10b981 144deg 216deg, #3b82f6 216deg 288deg, #a855f7 288deg 360deg)'
                }}
              />
              <span>{t('filters.allColors')}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>
          )}

          {/* Color Dropdown Menu */}
          {isColorFilterOpen && (
            <div className="absolute top-full left-0 mt-1 w-44 rounded-lg bg-app-menu border border-app-border shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
              <button
                onClick={() => {
                  setSelectedColorFilter(null);
                  setIsColorFilterOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                  selectedColorFilter === null ? 'text-accent font-medium' : 'text-txt-secondary'
                }`}
              >
                <div className="flex items-center gap-2">
                  <CircleSlash className="w-3.5 h-3.5 opacity-60" />
                  <span>{t('filters.allColors')}</span>
                </div>
                {selectedColorFilter === null && <Check className="w-3.5 h-3.5 text-accent" />}
              </button>

              <div className="h-px bg-app-border my-1" />

              {COLOR_PALETTE.map(c => {
                const count = colorCounts.get(c.id) || 0;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      setSelectedColorFilter(c.id);
                      setIsColorFilterOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      selectedColorFilter === c.id ? 'text-txt-primary font-medium bg-hi-5' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className={`w-3 h-3 rounded-full ${c.bg} ring-1 ring-white/20 flex-shrink-0`} />
                      <span>{t(`colors.${c.id}`)}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span className="text-[10px] px-1.5 py-0.2 bg-hi-5 border border-hi-10 rounded-full text-txt-tertiary">
                        {count}
                      </span>
                      {selectedColorFilter === c.id && <Check className="w-3.5 h-3.5 text-accent" />}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-app-border"></div>

        {/* Tag Filter Dropdown */}
        <div ref={tagFilterRef} className="relative">
          {selectedTagFilter ? (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-accent/15 text-accent border border-accent/30 text-[11px] font-medium">
              <Tag className="w-3 h-3 text-accent" />
              <button
                onClick={() => setIsTagFilterOpen(prev => !prev)}
                className="flex items-center gap-1 hover:underline cursor-pointer"
                title={t('filters.tagFilter')}
              >
                <span>{selectedTagFilter}</span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedTagFilter(null);
                }}
                className="p-0.5 hover:bg-accent/20 rounded cursor-pointer ml-0.5 text-accent/70 hover:text-accent"
                title={t('filters.allTags')}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsTagFilterOpen(prev => !prev)}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                isTagFilterOpen ? 'bg-app-hover text-txt-primary' : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary'
              }`}
              title={t('filters.tagFilter')}
            >
              <Tag className="w-3 h-3 text-txt-tertiary" />
              <span>{t('filters.allTags')}</span>
              <ChevronDown className="w-3 h-3 opacity-70" />
            </button>
          )}

          {/* Tag Dropdown Menu */}
          {isTagFilterOpen && (
            <div className="absolute top-full left-0 mt-1 w-52 max-h-60 overflow-y-auto rounded-lg bg-app-menu border border-app-border shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
              <button
                onClick={() => {
                  setSelectedTagFilter(null);
                  setIsTagFilterOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                  selectedTagFilter === null ? 'text-accent font-medium' : 'text-txt-secondary'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Tag className="w-3.5 h-3.5 opacity-60" />
                  <span>{t('filters.allTags')}</span>
                </div>
                {selectedTagFilter === null && <Check className="w-3.5 h-3.5 text-accent" />}
              </button>

              <div className="h-px bg-app-border my-1" />

              {availableTags.length === 0 ? (
                <div className="px-3 py-2 text-xs text-txt-tertiary italic text-center">
                  {t('filters.noTagsInFolder')}
                </div>
              ) : (
                availableTags.map(tItem => (
                  <button
                    key={tItem.name}
                    onClick={() => {
                      setSelectedTagFilter(tItem.name);
                      setIsTagFilterOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      selectedTagFilter === tItem.name ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Tag className="w-3 h-3 opacity-50 flex-shrink-0" />
                      <span className="truncate">{tItem.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0 ml-2">
                      <span className="text-[10px] px-1.5 py-0.2 bg-hi-5 border border-hi-10 rounded-full text-txt-tertiary">
                        {tItem.count}
                      </span>
                      {selectedTagFilter === tItem.name && <Check className="w-3.5 h-3.5 text-accent" />}
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Sort Controls (hidden in collections) */}
        {!activeCollectionId && (
          <div className="ml-auto flex items-center gap-1.5 flex-shrink-0">
            {/* RAW+JPG Stacking Toggle */}
            <button
              onClick={toggleStackRawJpeg}
              className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer border ${
                stackRawJpeg
                  ? 'bg-accent/15 text-accent border-accent/30'
                  : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary border-transparent'
              }`}
              title={t('stack.toggleTooltip', 'RAW + JPEG zu einem Stapel zusammenfassen (Alt+S)')}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{t('stack.toggle', 'RAW+JPG')}</span>
            </button>

            {/* Sort Dropdown */}
            <div ref={sortMenuRef} className="relative">
              <button
                onClick={() => setIsSortMenuOpen(prev => !prev)}
                className={`flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  isSortMenuOpen ? 'bg-app-hover text-txt-primary' : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary'
                }`}
                title={t('sort.label', 'Sortieren nach')}
              >
                {sortBy === 'filename' && <ArrowDownAZ className="w-3.5 h-3.5 text-accent" />}
                {sortBy === 'date' && <Calendar className="w-3.5 h-3.5 text-accent" />}
                {sortBy === 'folder_date' && <FolderTree className="w-3.5 h-3.5 text-accent" />}
                {sortBy === 'rating' && <Star className="w-3.5 h-3.5 text-accent fill-accent" />}
                {sortBy === 'size' && <HardDrive className="w-3.5 h-3.5 text-accent" />}
                <span>
                  {sortBy === 'filename' && t('sort.filename', 'Dateiname')}
                  {sortBy === 'date' && t('sort.date', 'Aufnahmedatum')}
                  {sortBy === 'folder_date' && t('sort.folderDate', 'Ordner & Datum')}
                  {sortBy === 'rating' && t('sort.rating', 'Bewertung')}
                  {sortBy === 'size' && t('sort.size', 'Dateigröße')}
                </span>
                <ChevronDown className="w-3 h-3 opacity-70" />
              </button>

              {/* Sort Dropdown Menu */}
              {isSortMenuOpen && (
                <div className="absolute top-full right-0 mt-1 w-60 rounded-lg bg-app-menu border border-app-border shadow-2xl py-1.5 z-50 animate-in fade-in zoom-in-95 duration-100">
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-txt-tertiary px-3 py-1">
                    {t('sort.label', 'Sortieren nach')}
                  </div>

                  {/* 1. Dateiname */}
                  <button
                    onClick={() => {
                      if (sortBy === 'filename') {
                        toggleSortDirection();
                      } else {
                        setSortBy('filename');
                        setSortDirection('asc');
                      }
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      sortBy === 'filename' ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <ArrowDownAZ className="w-3.5 h-3.5 opacity-60" />
                      <span>{t('sort.filename', 'Dateiname')}</span>
                    </div>
                    {sortBy === 'filename' && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>

                  {/* 2. Aufnahmedatum */}
                  <button
                    onClick={() => {
                      if (sortBy === 'date') {
                        toggleSortDirection();
                      } else {
                        setSortBy('date');
                        setSortDirection('asc');
                      }
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      sortBy === 'date' ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Calendar className="w-3.5 h-3.5 opacity-60" />
                      <span>{t('sort.date', 'Aufnahmedatum')}</span>
                    </div>
                    {sortBy === 'date' && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>

                  {/* 3. Ordner & Datum */}
                  <button
                    onClick={() => {
                      if (sortBy === 'folder_date') {
                        toggleSortDirection();
                      } else {
                        setSortBy('folder_date');
                        setSortDirection('asc');
                      }
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      sortBy === 'folder_date' ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <FolderTree className="w-3.5 h-3.5 opacity-60" />
                      <span>{t('sort.folderDate', 'Ordner & Datum')}</span>
                    </div>
                    {sortBy === 'folder_date' && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>

                  {/* 3. Bewertung */}
                  <button
                    onClick={() => {
                      if (sortBy === 'rating') {
                        toggleSortDirection();
                      } else {
                        setSortBy('rating');
                        setSortDirection('desc');
                      }
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      sortBy === 'rating' ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <Star className="w-3.5 h-3.5 opacity-60 fill-current" />
                      <span>{t('sort.rating', 'Bewertung')}</span>
                    </div>
                    {sortBy === 'rating' && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>

                  {/* 4. Dateigröße */}
                  <button
                    onClick={() => {
                      if (sortBy === 'size') {
                        toggleSortDirection();
                      } else {
                        setSortBy('size');
                        setSortDirection('desc');
                      }
                      setIsSortMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left transition-colors hover:bg-hi-5 cursor-pointer ${
                      sortBy === 'size' ? 'text-accent font-medium bg-accent/10' : 'text-txt-secondary'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <HardDrive className="w-3.5 h-3.5 opacity-60" />
                      <span>{t('sort.size', 'Dateigröße')}</span>
                    </div>
                    {sortBy === 'size' && <Check className="w-3.5 h-3.5 text-accent" />}
                  </button>
                </div>
              )}
            </div>

            {/* Direct Direction Toggle Button */}
            <button
              onClick={toggleSortDirection}
              className="p-1 rounded-md text-txt-tertiary hover:bg-app-hover hover:text-txt-secondary transition-colors cursor-pointer"
              title={
                sortDirection === 'asc'
                  ? t('sort.ascTooltip', 'Aufsteigend (A→Z / Älteste zuerst) – Klicken zum Umkehren')
                  : t('sort.descTooltip', 'Absteigend (Z→A / Neueste zuerst) – Klicken zum Umkehren')
              }
            >
              {sortDirection === 'asc' ? (
                <ArrowUpNarrowWide className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownWideNarrow className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        )}
      </div>

      {/* 3. Culling Toolbar: Flags P/U/X, Delete, Stars, Color, Rotation, Share */}
      <div
        data-tour="library-grid"
        ref={toolbarRef}
        className="relative z-30 flex items-center gap-3 px-4 py-2 border-b border-app-border bg-app-toolbar flex-shrink-0 overflow-visible whitespace-nowrap"
      >
        {/* Flag Buttons */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          <button
            onClick={() => handleCulling(1, activeImage?.culling.rating || 0)}
            className={`w-8 h-7 rounded-l-md flex items-center justify-center text-xs font-bold transition-all border border-app-border hover:bg-success/20 cursor-pointer ${activeImage?.culling.flag === 1 ? 'bg-success text-white' : 'text-txt-tertiary'}`}
            title={t('inspector.pick')}
          >
            P
          </button>
          <button
            onClick={() => handleCulling(null, activeImage?.culling.rating || 0)}
            className={`w-8 h-7 flex items-center justify-center text-xs font-bold transition-all border-y border-app-border hover:bg-app-hover cursor-pointer ${activeImage?.culling.flag === null ? 'bg-app-hover text-white' : 'text-txt-tertiary'}`}
            title={t('inspector.unflag')}
          >
            U
          </button>
          <button
            onClick={() => handleCulling(-1, activeImage?.culling.rating || 0)}
            className={`w-8 h-7 rounded-r-md flex items-center justify-center text-xs font-bold transition-all border border-app-border hover:bg-danger/20 cursor-pointer ${activeImage?.culling.flag === -1 ? 'bg-danger text-white' : 'text-txt-tertiary'}`}
            title={
              shortcutPreset === 'darktable'
                ? t('inspector.rejectDarktable', 'Als verworfen markieren (Taste R / X)')
                : t('inspector.reject', 'Als verworfen markieren (Taste X)')
            }
          >
            X
          </button>
        </div>

        {/* Delete Rejected Button */}
        <button
          disabled={rejectedCount === 0}
          onClick={handleDeleteRejected}
          className={`flex items-center gap-1.5 px-2 h-7 rounded-md text-xs font-medium transition-all flex-shrink-0 ml-0.5 ${
            rejectedCount > 0
              ? 'text-danger hover:bg-danger/15 border border-danger/30 cursor-pointer'
              : 'text-txt-tertiary opacity-25 cursor-not-allowed border border-transparent'
          }`}
          title={rejectedCount > 0 ? t('delete.buttonTooltip', { count: rejectedCount }) : t('delete.noRejectedTooltip')}
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="font-semibold text-[11px]">({rejectedCount})</span>
        </button>

        <div className="w-px h-6 bg-app-border flex-shrink-0"></div>

        {/* Stars */}
        <div className="flex items-center gap-0.5 flex-shrink-0">
          {[1, 2, 3, 4, 5].map(s => (
            <button key={s} onClick={() => handleCulling(activeImage?.culling.flag || null, activeImage?.culling.rating === s ? 0 : s)} className="w-5 h-5 flex items-center justify-center hover:scale-110 transition-all cursor-pointer">
              <Star className={`w-3.5 h-3.5 ${(activeImage?.culling.rating || 0) >= s ? 'text-warning fill-warning' : 'text-txt-tertiary'}`} />
            </button>
          ))}
        </div>

        <div className="w-px h-6 bg-app-border flex-shrink-0"></div>

        {/* Dynamic Color Dot */}
        <div className="relative flex-shrink-0" ref={colorPaletteRef}>
          <button
            disabled={!activeImage}
            onClick={() => setIsColorPaletteOpen(!isColorPaletteOpen)}
            className="w-6 h-6 rounded-md flex items-center justify-center hover:bg-app-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            title={t('toolbar.colorLabelTooltip')}
          >
            {activeImage?.culling.color ? (
              <span
                className={`w-3.5 h-3.5 rounded-full ${getColorConfig(activeImage.culling.color)?.bg} ring-1 ring-white/30 shadow-sm transition-transform hover:scale-110`}
              />
            ) : (
              <span
                className="w-3.5 h-3.5 rounded-full ring-1 ring-white/20 shadow-sm transition-transform hover:scale-110"
                style={{
                  background: 'conic-gradient(from 0deg, #ef4444 0deg 72deg, #fbbf24 72deg 144deg, #10b981 144deg 216deg, #3b82f6 216deg 288deg, #a855f7 288deg 360deg)'
                }}
              />
            )}
          </button>

          {isColorPaletteOpen && activeImage && (
            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-2 p-1.5 bg-app-card/95 backdrop-blur-md border border-app-border rounded-xl shadow-xl z-50 flex items-center gap-1.5 animate-in fade-in zoom-in-95 duration-100">
              {COLOR_PALETTE.map((c) => {
                const isSelected = activeImage.culling.color === c.id;
                return (
                  <button
                    key={c.id}
                    onClick={() => {
                      handleSetColor(isSelected ? null : c.id);
                      setIsColorPaletteOpen(false);
                    }}
                    className={`w-6 h-6 rounded-full ${c.bg} flex items-center justify-center hover:scale-110 transition-transform cursor-pointer relative shadow-sm ${
                      isSelected ? 'ring-2 ring-white ring-offset-2 ring-offset-app-card' : ''
                    }`}
                    title={`${t(`colors.${c.id}`)}${c.shortcut ? ` (${c.shortcut})` : ''}`}
                  >
                    {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                  </button>
                );
              })}

              <div className="w-px h-4 bg-app-border mx-0.5" />

              {/* Clear color */}
              <button
                onClick={() => {
                  handleSetColor(null);
                  setIsColorPaletteOpen(false);
                }}
                className="w-6 h-6 rounded-full bg-app-panel border border-app-border hover:bg-app-hover flex items-center justify-center text-txt-tertiary hover:text-txt-primary hover:scale-110 transition-all cursor-pointer"
                title={t('colors.none')}
              >
                <CircleSlash className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <div className="w-px h-6 bg-app-border flex-shrink-0"></div>

        {/* Rotation Buttons */}
        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="text-[11px] text-txt-tertiary font-medium mr-0.5">{t('toolbar.rotateLabel')}</span>
          <button
            disabled={!activeImage}
            onClick={() => handleRotate('ccw')}
            className="p-1.5 bg-app-card border border-app-border hover:border-app-border-hover hover:bg-app-hover rounded-md text-txt-secondary hover:text-txt-primary transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
            title={t('toolbar.rotateCcwTooltip')}
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          <button
            disabled={!activeImage}
            onClick={() => handleRotate('cw')}
            className="p-1.5 bg-app-card border border-app-border hover:border-app-border-hover hover:bg-app-hover rounded-md text-txt-secondary hover:text-txt-primary transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm"
            title={t('toolbar.rotateCwTooltip')}
          >
            <RotateCw className="w-3.5 h-3.5" />
          </button>
        </div>

        {selectedPaths.size > 1 && (
          <>
            <div className="w-px h-6 bg-app-border flex-shrink-0"></div>
            <div className="px-2 py-0.5 bg-accent/15 border border-accent/30 rounded text-[11px] font-medium text-accent flex-shrink-0">
              {t('contextMenu.selectedCount', { count: selectedPaths.size })}
            </div>
          </>
        )}

        <div className="flex-1"></div>

        {/* Share / Export Popover */}
        <div className="relative flex-shrink-0" ref={shareMenuRef}>
          <button
            disabled={!activeImage}
            onClick={() => setIsShareOpen(!isShareOpen)}
            className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-all duration-150 flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-sm ${
              isShareOpen
                ? 'bg-accent/15 border-accent text-accent'
                : 'bg-app-card border-app-border hover:border-app-border-hover hover:bg-app-hover text-txt-primary'
            }`}
            title={t('toolbar.shareTooltip')}
          >
            <SquareArrowOutUpRight className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="hidden sm:inline font-medium">{t('toolbar.share')}</span>
            <ChevronDown className="w-3 h-3 opacity-60 hidden sm:inline flex-shrink-0" />
          </button>

          {isShareOpen && activeImage && (
            <div className="absolute right-0 top-full mt-2 w-56 bg-app-card/95 backdrop-blur-md border border-app-border rounded-xl shadow-xl py-1 z-50 animate-in fade-in zoom-in-95 duration-100">
              <button
                onClick={() => {
                  openInConfiguredRawDeveloper(activeImage.path);
                  setIsShareOpen(false);
                }}
                title={isEn ? `Open in ${devName}` : `In ${devName} öffnen`}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-txt-primary hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group gap-2"
              >
                <div className="flex items-center gap-2 min-w-0 pr-1">
                  <Rocket className="w-3.5 h-3.5 text-accent group-hover:text-txt-primary transition-colors shrink-0" />
                  <span className="font-medium truncate">{isEn ? `Open in ${devName}` : `In ${devName} öffnen`}</span>
                </div>
                <kbd className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono px-1 py-0.5 rounded bg-black/20 shrink-0">
                  {shortcutPreset === 'darktable' ? `${shiftSymbol}R` : 'R'}
                </kbd>
              </button>

              <button
                onClick={() => {
                  invoke('show_in_finder', { path: activeImage.path });
                  setIsShareOpen(false);
                }}
                className="w-full flex items-center justify-between px-3 py-2 text-xs text-txt-primary hover:bg-app-hover transition-colors cursor-pointer group"
              >
                <div className="flex items-center gap-2">
                  <FolderOpen className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-txt-primary transition-colors" />
                  <span>{revealLabel({ finder: t('toolbar.showInFinder'), explorer: t('toolbar.showInExplorer'), fileManager: t('toolbar.showInFileManager') })}</span>
                </div>
                <kbd className="text-[10px] text-txt-tertiary font-mono px-1 py-0.5 rounded bg-app-panel border border-app-border">
                  {modSymbol}{shiftSymbol}F
                </kbd>
              </button>

              {onExportSelected && (
                <>
                  <div className="my-1 border-t border-app-border" />
                  <button
                    onClick={() => {
                      onExportSelected();
                      setIsShareOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2 text-xs text-txt-primary hover:bg-app-hover transition-colors cursor-pointer group gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Download className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-accent transition-colors shrink-0" />
                      <span className="truncate">{t('toolbar.exportSelected')}</span>
                    </div>
                    <kbd className="text-[10px] text-txt-tertiary font-mono px-1 py-0.5 rounded bg-app-panel border border-app-border shrink-0">
                      {modSymbol}{shiftSymbol}E
                    </kbd>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
});
