import { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ChevronDown,
  ChevronRight,
  Camera,
  Aperture,
  FileImage,
  Tag,
  SlidersHorizontal,
  Loader2,
} from 'lucide-react';
import { useLibraryStore, type LibraryImage } from '../../../../stores/libraryStore';
import { useCollectionsStore } from '../../../../stores/collectionsStore';
import {
  formatQueryToken,
  upsertQueryToken,
  isQueryTokenActive,
  getFileExtensionLower,
} from '../../../../utils/searchQuery';
import { modSymbol } from '../../../../utils/platform';

const STORAGE_KEY = 'rapidready_browse_by_open';
const GROUPS_STORAGE_KEY = 'rapidready_browse_by_groups';
const EMPTY_IMAGES: LibraryImage[] = [];

type OpenGroupsState = {
  cameras: boolean;
  lenses: boolean;
  types: boolean;
  tags: boolean;
};

const DEFAULT_OPEN_GROUPS: OpenGroupsState = {
  cameras: false,
  lenses: false,
  types: false,
  tags: false,
};

function getInitialOpen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getInitialOpenGroups(): OpenGroupsState {
  try {
    const raw = localStorage.getItem(GROUPS_STORAGE_KEY);
    if (!raw) return DEFAULT_OPEN_GROUPS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return DEFAULT_OPEN_GROUPS;
    return {
      cameras: parsed.cameras === true,
      lenses: parsed.lenses === true,
      types: parsed.types === true,
      tags: parsed.tags === true,
    };
  } catch {
    return DEFAULT_OPEN_GROUPS;
  }
}

interface FacetItem {
  label: string;
  queryValue: string;
  count: number;
}

export function BrowseBySection() {
  const { t } = useTranslation('library');
  const [browseByOpen, setBrowseByOpen] = useState<boolean>(getInitialOpen);
  const [openGroups, setOpenGroups] = useState<OpenGroupsState>(getInitialOpenGroups);

  // 0 ms overhead while collapsed: only subscribe to images when expanded
  const images = useLibraryStore((s) => (browseByOpen ? s.images : EMPTY_IMAGES));
  const rootPath = useLibraryStore((s) => s.rootPath);
  const searchQuery = useLibraryStore((s) => s.searchQuery);
  const setSearchQuery = useLibraryStore((s) => s.setSearchQuery);
  const exifIndexProgress = useLibraryStore((s) => s.exifIndexProgress);
  const batchSaveProgress = useLibraryStore((s) => s.batchSaveProgress);
  const isViewingLastImport = useLibraryStore((s) => s.isViewingLastImport);
  const setIsViewingLastImport = useLibraryStore((s) => s.setIsViewingLastImport);

  const activeCollectionId = useCollectionsStore((s) => s.activeCollectionId);
  const selectCollection = useCollectionsStore((s) => s.selectCollection);

  const toggleBrowseBy = () => {
    setBrowseByOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_KEY, next ? 'true' : 'false');
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const toggleGroup = (key: keyof OpenGroupsState) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem(GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const facets = useMemo(() => {
    if (!browseByOpen || images.length === 0) {
      return {
        cameras: [] as FacetItem[],
        lenses: [] as FacetItem[],
        types: [] as FacetItem[],
        tags: [] as FacetItem[],
      };
    }

    const camMap = new Map<string, number>();
    const lensMap = new Map<string, number>();
    const tagMap = new Map<string, number>();
    const extMap = new Map<string, number>();
    let rawCount = 0;
    let jpgCount = 0;
    let videoCount = 0;

    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      if (img.camera) {
        camMap.set(img.camera, (camMap.get(img.camera) || 0) + 1);
      }
      if (img.lens) {
        lensMap.set(img.lens, (lensMap.get(img.lens) || 0) + 1);
      }
      if (img.is_raw) {
        rawCount++;
      } else if (img.is_video) {
        videoCount++;
      } else {
        const ext = getFileExtensionLower(img.name);
        if (ext === 'jpg' || ext === 'jpeg') {
          jpgCount++;
        }
      }
      const ext = getFileExtensionLower(img.name);
      if (ext) {
        const upper = ext.toUpperCase();
        extMap.set(upper, (extMap.get(upper) || 0) + 1);
      }
      const tags = img.culling?.tags;
      if (tags && tags.length > 0) {
        for (let j = 0; j < tags.length; j++) {
          const tag = tags[j];
          tagMap.set(tag, (tagMap.get(tag) || 0) + 1);
        }
      }
    }

    const sortEntries = (map: Map<string, number>): FacetItem[] =>
      Array.from(map.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .map(([val, count]) => ({ label: val, queryValue: val, count }));

    const types: FacetItem[] = [];
    if (rawCount > 0) types.push({ label: 'RAW', queryValue: 'raw', count: rawCount });
    if (jpgCount > 0) types.push({ label: t('browseBy.typeJpg'), queryValue: 'jpg', count: jpgCount });
    if (videoCount > 0) types.push({ label: t('browseBy.typeVideo'), queryValue: 'video', count: videoCount });

    const extItems = Array.from(extMap.entries())
      .filter(([ext]) => ext !== 'JPG' && ext !== 'JPEG')
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([ext, count]) => ({ label: ext, queryValue: ext.toLowerCase(), count }));

    return {
      cameras: sortEntries(camMap),
      lenses: sortEntries(lensMap),
      types: [...types, ...extItems],
      tags: sortEntries(tagMap),
    };
  }, [browseByOpen, images, t]);

  const handleSelectFacet = (e: React.MouseEvent, prefix: string, value: string) => {
    if (activeCollectionId) {
      selectCollection(null);
      useLibraryStore.getState().setActiveFolderPath(rootPath || null);
    }
    if (isViewingLastImport) {
      setIsViewingLastImport(false);
    }
    if (e.metaKey || e.ctrlKey) {
      setSearchQuery(upsertQueryToken(searchQuery, prefix, value));
    } else {
      const token = formatQueryToken(prefix, value);
      if (searchQuery.trim().toLowerCase() === token.toLowerCase()) {
        setSearchQuery('');
      } else {
        setSearchQuery(token);
      }
    }
  };

  if (!rootPath) return null;

  const isIndexing =
    exifIndexProgress !== null &&
    !exifIndexProgress.is_complete &&
    exifIndexProgress.total > 0;

  const indexingLabel = isIndexing
    ? t('browseBy.indexingExif', {
        done: exifIndexProgress.done.toLocaleString(),
        total: exifIndexProgress.total.toLocaleString(),
      })
    : '';
  const indexingPercent = isIndexing
    ? Math.min(100, Math.round((exifIndexProgress.done / exifIndexProgress.total) * 100))
    : 0;
  const indexingTooltip = isIndexing ? `${indexingLabel} (${indexingPercent}%)` : undefined;

  const isBatchSaving = batchSaveProgress !== null && batchSaveProgress.total > 0;
  const batchSavingLabel = isBatchSaving
    ? t('browseBy.savingBatch', {
        done: batchSaveProgress.done.toLocaleString(),
        total: batchSaveProgress.total.toLocaleString(),
      })
    : '';
  const batchSavingPercent = isBatchSaving
    ? Math.min(100, Math.round((batchSaveProgress.done / batchSaveProgress.total) * 100))
    : 0;
  const batchSavingTooltip = isBatchSaving ? `${batchSavingLabel} (${batchSavingPercent}%)` : undefined;
  const headerSpinnerTooltip = batchSavingTooltip || indexingTooltip;

  return (
    <div
      className={`border-t border-app-border flex flex-col flex-shrink-0 ${
        browseByOpen ? 'max-h-[42%]' : ''
      }`}
    >
      {/* Section Header */}
      <button
        type="button"
        onClick={toggleBrowseBy}
        className="w-full px-4 py-3 flex items-center justify-between cursor-pointer hover:bg-app-hover/50 transition-colors flex-shrink-0 select-none text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          <ChevronDown
            className={`w-3.5 h-3.5 text-txt-tertiary transition-transform duration-150 flex-shrink-0 ${
              !browseByOpen ? '-rotate-90' : ''
            }`}
          />
          <h2 className="text-xs font-semibold text-txt-secondary uppercase tracking-wider flex items-center gap-2 truncate">
            <SlidersHorizontal className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{t('browseBy.title')}</span>
          </h2>
        </div>
        {(isBatchSaving || isIndexing) && !browseByOpen && (
          <span className="flex items-center flex-shrink-0" title={headerSpinnerTooltip}>
            <Loader2 className="w-3 h-3 text-accent animate-spin flex-shrink-0" />
          </span>
        )}
      </button>

      {/* Expandable Facet Tree */}
      {browseByOpen && (
        <div className="overflow-y-auto px-2 pb-2 space-y-1 border-t border-app-border/50 pt-1.5">
          {/* Subtle Background Sidecar Batch Save Progress */}
          {isBatchSaving && (
            <div
              className="flex items-center gap-1.5 px-2 py-1 mb-1 rounded-md bg-accent/10 text-[11px] text-accent"
              title={batchSavingTooltip}
            >
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
              <span className="truncate tabular-nums">{batchSavingLabel}</span>
            </div>
          )}

          {/* Subtle Background EXIF Indexing Progress */}
          {isIndexing && (
            <div
              className="flex items-center gap-1.5 px-2 py-1 mb-1 rounded-md bg-accent/10 text-[11px] text-accent"
              title={indexingTooltip}
            >
              <Loader2 className="w-3 h-3 animate-spin flex-shrink-0" />
              <span className="truncate tabular-nums">{indexingLabel}</span>
            </div>
          )}

          {/* 1. Cameras */}
          <FacetGroup
            title={t('browseBy.cameras')}
            icon={<Camera className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />}
            items={facets.cameras}
            prefix="camera"
            isOpen={openGroups.cameras}
            onToggle={() => toggleGroup('cameras')}
            searchQuery={searchQuery}
            onSelect={handleSelectFacet}
            emptyLabel={t('browseBy.emptyGroup')}
          />

          {/* 2. Lenses */}
          <FacetGroup
            title={t('browseBy.lenses')}
            icon={<Aperture className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />}
            items={facets.lenses}
            prefix="lens"
            isOpen={openGroups.lenses}
            onToggle={() => toggleGroup('lenses')}
            searchQuery={searchQuery}
            onSelect={handleSelectFacet}
            emptyLabel={t('browseBy.emptyGroup')}
          />

          {/* 3. File Types */}
          <FacetGroup
            title={t('browseBy.fileTypes')}
            icon={<FileImage className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />}
            items={facets.types}
            prefix="type"
            isOpen={openGroups.types}
            onToggle={() => toggleGroup('types')}
            searchQuery={searchQuery}
            onSelect={handleSelectFacet}
            emptyLabel={t('browseBy.emptyGroup')}
          />

          {/* 4. Tags */}
          <FacetGroup
            title={t('browseBy.tags')}
            icon={<Tag className="w-3.5 h-3.5 text-txt-tertiary flex-shrink-0" />}
            items={facets.tags}
            prefix="tag"
            isOpen={openGroups.tags}
            onToggle={() => toggleGroup('tags')}
            searchQuery={searchQuery}
            onSelect={handleSelectFacet}
            emptyLabel={t('browseBy.emptyGroup')}
          />
        </div>
      )}
    </div>
  );
}

interface FacetGroupProps {
  title: string;
  icon: React.ReactNode;
  items: FacetItem[];
  prefix: string;
  isOpen: boolean;
  onToggle: () => void;
  searchQuery: string;
  onSelect: (e: React.MouseEvent, prefix: string, value: string) => void;
  emptyLabel: string;
}

function FacetGroup({
  title,
  icon,
  items,
  prefix,
  isOpen,
  onToggle,
  searchQuery,
  onSelect,
  emptyLabel,
}: FacetGroupProps) {
  const { t } = useTranslation('library');
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-2 py-1.5 rounded-md text-xs font-medium text-txt-secondary hover:text-txt-primary hover:bg-app-hover/60 transition-colors cursor-pointer select-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          {isOpen ? (
            <ChevronDown className="w-3 h-3 text-txt-tertiary flex-shrink-0" />
          ) : (
            <ChevronRight className="w-3 h-3 text-txt-tertiary flex-shrink-0" />
          )}
          {icon}
          <span className="truncate">{title}</span>
        </div>
        <span className="text-[10px] text-txt-tertiary tabular-nums flex-shrink-0">
          {items.length}
        </span>
      </button>

      {isOpen && (
        <div className="pl-4 pr-1 py-0.5 space-y-0.5">
          {items.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-txt-tertiary italic">{emptyLabel}</p>
          ) : (
            items.map((item) => {
              const active = isQueryTokenActive(searchQuery, prefix, item.queryValue);
              return (
                <button
                  key={`${prefix}:${item.queryValue}`}
                  type="button"
                  onClick={(e) => onSelect(e, prefix, item.queryValue)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md text-xs text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-accent/15 text-accent font-medium'
                      : 'text-txt-secondary hover:bg-app-hover hover:text-txt-primary'
                  }`}
                  title={`${item.label} · ${t('browseBy.clickHint', { mod: modSymbol })}`}
                >
                  <span className="truncate">{item.label}</span>
                  <span
                    className={`text-[10px] tabular-nums flex-shrink-0 ${
                      active ? 'text-accent' : 'text-txt-tertiary'
                    }`}
                  >
                    {item.count.toLocaleString()}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
