import React, { useEffect, useRef, useState, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { isGermanLang } from '../../../i18n';
import { 
  RotateCw, RotateCcw, Check, X, CircleSlash, Star, Rocket, 
  FolderOpen, FolderMinus, Bookmark, BookmarkPlus, ChevronRight, Plus, Download 
} from 'lucide-react';
import { modSymbol, shiftSymbol, revealLabel } from '../../../utils/platform';
import { COLOR_PALETTE } from '../../../constants/culling';
import { useCollectionsStore, AlbumItem, findAlbumsContainingPaths } from '../../../stores/collectionsStore';
import { useSettingsStore, getRawDeveloperDisplayName } from '../../../stores/settingsStore';

function getFlatAlbums(nodes: AlbumItem[], prefix = ''): Array<{ id: string; name: string; count: number }> {
  const list: Array<{ id: string; name: string; count: number }> = [];
  for (const node of nodes) {
    if (node.type === 'album') {
      list.push({
        id: node.id,
        name: prefix ? `${prefix} / ${node.name}` : node.name,
        count: node.images.length,
      });
    } else if (node.type === 'group' && node.children) {
      list.push(...getFlatAlbums(node.children, prefix ? `${prefix} / ${node.name}` : node.name));
    }
  }
  return list;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  selectedCount: number;
  targetPaths?: string[];
  currentRating?: number;
  currentColor?: string | null;
  onClose: () => void;
  onRotate: (direction: 'cw' | 'ccw') => void;
  onCulling: (flag?: number | null, rating?: number) => void;
  onSetColor?: (color: string | null) => void;
  onOpenInRapidRaw: () => void;
  onShowInFinder: () => void;
  onExportSelected?: () => void;
  zoomOptions?: {
    currentScale: number;
    onSetScale: (scale: number) => void;
  };
  onRemoveFromCollection?: (albumId: string, matchCount?: number, totalSelected?: number) => void;
  onRemoveFromAllCollections?: (albumIds: string[]) => void;
  onAddToCollection?: (albumId: string) => void;
  onCreateCollectionAndAdd?: (name: string) => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  selectedCount,
  targetPaths = [],
  currentRating = 0,
  currentColor,
  onClose,
  onRotate,
  onCulling,
  onSetColor,
  onOpenInRapidRaw,
  onShowInFinder,
  onExportSelected,
  zoomOptions,
  onRemoveFromCollection,
  onRemoveFromAllCollections,
  onAddToCollection,
  onCreateCollectionAndAdd,
}) => {
  const { t, i18n } = useTranslation('library');
  const isEn = !isGermanLang(i18n);
  const { shortcutPreset, rawDeveloper, customRawDeveloperPath } = useSettingsStore();
  const devName = getRawDeveloperDisplayName(rawDeveloper, customRawDeveloperPath, isEn);
  const menuRef = useRef<HTMLDivElement>(null);
  const [hoverRating, setHoverRating] = useState<number | null>(null);
  const [openSubmenu, setOpenSubmenu] = useState<'add' | 'remove' | null>(null);
  const [isCreatingInline, setIsCreatingInline] = useState(false);
  const [newCollectionInput, setNewCollectionInput] = useState('');

  const collectionsTree = useCollectionsStore((s) => s.collectionsTree);
  const flatAlbums = useMemo(() => getFlatAlbums(collectionsTree), [collectionsTree]);
  const containingAlbums = useMemo(() => {
    if (!targetPaths || targetPaths.length === 0) return [];
    return findAlbumsContainingPaths(collectionsTree, targetPaths);
  }, [collectionsTree, targetPaths]);

  // Close on click outside or Escape
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handleClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Adjust coordinates so the menu doesn't overflow screen
  const menuWidth = 240;
  const menuHeight = zoomOptions ? 520 : 430;
  // If not enough room to the right, open to the left of the cursor
  const adjX = x + menuWidth > window.innerWidth - 10
    ? Math.max(10, x - menuWidth)
    : Math.max(10, x);
  // If not enough room below, open above the cursor
  const adjY = y + menuHeight > window.innerHeight - 10
    ? Math.max(10, y - menuHeight)
    : Math.max(10, y);

  return createPortal(
    <div
      ref={menuRef}
      style={{ left: adjX, top: adjY }}
      className="fixed z-[9999] w-60 bg-app-overlay/95 backdrop-blur-md border border-app-border rounded-xl shadow-2xl py-1.5 text-xs text-txt-primary select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {selectedCount > 1 && (
        <div className="px-3 py-1.5 text-[11px] font-semibold text-txt-tertiary border-b border-app-border mb-1 flex items-center justify-between">
          <span>{t('contextMenu.selectedCount', { count: selectedCount })}</span>
        </div>
      )}

      {/* Zoom Options (Loupe View only) */}
      {zoomOptions && (
        <>
          <div className="px-1 py-0.5 space-y-0.5">
            <button
              onClick={() => { zoomOptions.onSetScale(0); onClose(); }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Check className={`w-3.5 h-3.5 transition-opacity ${zoomOptions.currentScale <= 0 ? 'text-accent group-hover:text-txt-primary opacity-100' : 'opacity-0'}`} />
                <span>{t('contextMenu.zoomFit', 'Einpassen')}</span>
              </div>
              <span className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono">Z</span>
            </button>
            <button
              onClick={() => { zoomOptions.onSetScale(1); onClose(); }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Check className={`w-3.5 h-3.5 transition-opacity ${Math.abs(zoomOptions.currentScale - 1) < 0.05 ? 'text-accent group-hover:text-txt-primary opacity-100' : 'opacity-0'}`} />
                <span>{t('contextMenu.zoom100', '100% (1:1)')}</span>
              </div>
            </button>
            <button
              onClick={() => { zoomOptions.onSetScale(2); onClose(); }}
              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2">
                <Check className={`w-3.5 h-3.5 transition-opacity ${Math.abs(zoomOptions.currentScale - 2) < 0.05 ? 'text-accent group-hover:text-txt-primary opacity-100' : 'opacity-0'}`} />
                <span>{t('contextMenu.zoom200', '200% (2:1)')}</span>
              </div>
            </button>
          </div>

          <div className="h-px bg-app-border my-1" />
        </>
      )}

      {/* Rotation */}
      <div className="px-1 py-0.5 space-y-0.5">
        <button
          onClick={() => { onRotate('cw'); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <RotateCw className="w-3.5 h-3.5 text-txt-secondary group-hover:text-txt-primary" />
            <span>{t('contextMenu.rotateCw')}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono">{modSymbol}R / .</span>
        </button>
        <button
          onClick={() => { onRotate('ccw'); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <RotateCcw className="w-3.5 h-3.5 text-txt-secondary group-hover:text-txt-primary" />
            <span>{t('contextMenu.rotateCcw')}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono">{modSymbol}L / ,</span>
        </button>
      </div>

      <div className="h-px bg-app-border my-1" />

      {/* Flags */}
      <div className="px-1 py-0.5 space-y-0.5">
        <button
          onClick={() => { onCulling(1); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-success/20 hover:text-success transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <Check className="w-3.5 h-3.5 text-success" />
            <span>{t('contextMenu.pick')}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary font-mono">P</span>
        </button>
        <button
          onClick={() => { onCulling(-1); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-danger/20 hover:text-danger transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <X className="w-3.5 h-3.5 text-danger" />
            <span>{t('contextMenu.reject')}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary font-mono">X</span>
        </button>
        <button
          onClick={() => { onCulling(null); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-app-hover transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <CircleSlash className="w-3.5 h-3.5 text-txt-tertiary" />
            <span>{t('contextMenu.unrated')}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary font-mono">U</span>
        </button>
      </div>

      <div className="h-px bg-app-border my-1" />

      {/* Star Ratings Row */}
      <div className="px-2 py-1 flex items-center justify-between">
        <span className="text-[11px] text-txt-tertiary font-medium">{t('contextMenu.rating')}</span>
        <div 
          className="flex items-center gap-1"
          onMouseLeave={() => setHoverRating(null)}
        >
          <button
            onClick={() => { onCulling(undefined, 0); onClose(); }}
            title={t('contextMenu.zeroStars')}
            className={`w-5 h-5 rounded flex items-center justify-center text-[10px] transition-colors cursor-pointer ${
              currentRating === 0
                ? 'text-white bg-hi-10 font-bold'
                : 'text-txt-tertiary hover:bg-app-hover hover:text-txt-primary'
            }`}
          >
            0
          </button>
          {[1, 2, 3, 4, 5].map((s) => {
            const isLit = hoverRating !== null ? hoverRating >= s : currentRating >= s;
            return (
              <button
                key={s}
                onClick={() => {
                  onCulling(undefined, currentRating === s ? 0 : s);
                  onClose();
                }}
                onMouseEnter={() => setHoverRating(s)}
                title={`${s} Sterne`}
                className="w-5 h-5 rounded flex items-center justify-center hover:bg-warning/20 hover:scale-110 transition-all cursor-pointer"
              >
                <Star
                  className={`w-3.5 h-3.5 transition-colors ${
                    isLit ? 'text-warning fill-warning' : 'text-txt-tertiary hover:text-warning/60'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Labels Row */}
      {onSetColor && (
        <div className="px-2 py-1 flex items-center justify-between">
          <span className="text-[11px] text-txt-tertiary font-medium">{t('toolbar.colorLabel')}</span>
          <div className="flex items-center gap-1.5">
            {COLOR_PALETTE.map((c) => {
              const isSelected = currentColor === c.id;
              return (
                <button
                  key={c.id}
                  onClick={() => {
                    onSetColor(isSelected ? null : c.id);
                    onClose();
                  }}
                  title={`${t(`colors.${c.id}`)}${c.shortcut ? ` (${c.shortcut})` : ''}`}
                  className={`w-4 h-4 rounded-full ${c.bg} flex items-center justify-center hover:scale-120 transition-all cursor-pointer relative shadow-sm ${
                    isSelected ? 'ring-2 ring-white ring-offset-1 ring-offset-app-overlay' : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  {isSelected && <Check className="w-2.5 h-2.5 text-white drop-shadow" />}
                </button>
              );
            })}
            <button
              onClick={() => {
                onSetColor(null);
                onClose();
              }}
              title={t('colors.none')}
              className={`w-4 h-4 rounded-full bg-app-panel border border-app-border flex items-center justify-center text-txt-tertiary hover:text-txt-primary hover:scale-120 transition-all cursor-pointer ${
                !currentColor ? 'opacity-30 cursor-default' : ''
              }`}
            >
              <CircleSlash className="w-2.5 h-2.5" />
            </button>
          </div>
        </div>
      )}

      <div className="h-px bg-app-border my-1" />

      {/* Collection Actions: Add to Collection */}
      {onAddToCollection && (
        <div 
          className="px-1 py-0.5 relative"
          onMouseEnter={() => setOpenSubmenu('add')}
          onMouseLeave={() => {
            if (!isCreatingInline) setOpenSubmenu(null);
          }}
        >
          <button
            onClick={() => setOpenSubmenu(prev => prev === 'add' ? null : 'add')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group"
          >
            <div className="flex items-center gap-2">
              <BookmarkPlus className="w-3.5 h-3.5 text-accent group-hover:text-txt-primary" />
              <span>{t('collections.addToCollection', { defaultValue: 'Zu Sammlung hinzufügen' })}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-txt-primary" />
          </button>

          {/* Submenu Flyout: Add to Collection */}
          {openSubmenu === 'add' && (
            <div
              className={`absolute top-[-4px] z-[10000] w-56 bg-app-overlay/95 backdrop-blur-md border border-app-border rounded-xl shadow-2xl py-1.5 text-xs text-txt-primary select-none animate-in fade-in duration-100 ${
                adjX + menuWidth + 230 > window.innerWidth ? 'right-[calc(100%-2px)]' : 'left-[calc(100%-2px)]'
              }`}
              onMouseEnter={() => setOpenSubmenu('add')}
            >
              {/* + Create New Collection Option */}
              {isCreatingInline ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (newCollectionInput.trim() && onCreateCollectionAndAdd) {
                      onCreateCollectionAndAdd(newCollectionInput.trim());
                      onClose();
                    }
                  }}
                  className="px-2 py-1 flex flex-col gap-1.5"
                >
                  <input
                    type="text"
                    autoFocus
                    placeholder={t('collections.newCollectionName', { defaultValue: 'Name der Sammlung...' })}
                    value={newCollectionInput}
                    onChange={(e) => setNewCollectionInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.stopPropagation();
                        setIsCreatingInline(false);
                      }
                    }}
                    className="w-full px-2 py-1 rounded bg-app-input border border-accent text-xs text-txt-primary focus:outline-none"
                  />
                  <div className="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsCreatingInline(false)}
                      className="px-2 py-0.5 rounded text-[11px] text-txt-tertiary hover:text-txt-primary cursor-pointer"
                    >
                      {t('collections.cancel', { defaultValue: 'Abbrechen' })}
                    </button>
                    <button
                      type="submit"
                      disabled={!newCollectionInput.trim()}
                      className="px-2 py-0.5 rounded bg-accent text-white font-medium text-[11px] disabled:opacity-40 cursor-pointer"
                    >
                      {t('collections.create', { defaultValue: 'Erstellen' })}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="px-1 py-0.5">
                  <button
                    onClick={() => setIsCreatingInline(true)}
                    className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer text-accent group"
                  >
                    <Plus className="w-3.5 h-3.5 flex-shrink-0" />
                    <span className="group-hover:text-txt-primary font-medium">{t('collections.newCollection', { defaultValue: 'Neue Sammlung...' })}</span>
                  </button>
                </div>
              )}

              {flatAlbums.length > 0 && (
                <>
                  <div className="h-px bg-app-border my-1" />
                  <div className="max-h-56 overflow-y-auto px-1 space-y-0.5">
                    {flatAlbums.map((album) => (
                      <button
                        key={album.id}
                        onClick={() => {
                          onAddToCollection(album.id);
                          onClose();
                        }}
                        className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group text-left"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Bookmark className="w-3.5 h-3.5 text-txt-secondary group-hover:text-txt-primary flex-shrink-0" />
                          <span className="truncate">{album.name}</span>
                        </div>
                        <span className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono ml-2 flex-shrink-0">
                          {album.count}
                        </span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Collection Actions: Remove from Collection */}
      {onRemoveFromCollection && containingAlbums.length > 0 && (
        <div 
          className="px-1 py-0.5 relative"
          onMouseEnter={() => setOpenSubmenu('remove')}
          onMouseLeave={() => setOpenSubmenu(null)}
        >
          <button
            onClick={() => setOpenSubmenu(prev => prev === 'remove' ? null : 'remove')}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-danger/20 hover:text-danger transition-colors cursor-pointer group text-txt-secondary"
          >
            <div className="flex items-center gap-2">
              <FolderMinus className="w-3.5 h-3.5 text-danger" />
              <span>{t('collections.removeFromCollection', { defaultValue: 'Aus Sammlung entfernen' })}</span>
            </div>
            <ChevronRight className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-danger" />
          </button>

          {/* Submenu Flyout: Remove from Collection */}
          {openSubmenu === 'remove' && (
            <div
              className={`absolute bottom-[-4px] z-[10000] w-56 bg-app-overlay/95 backdrop-blur-md border border-app-border rounded-xl shadow-2xl py-1.5 text-xs text-txt-primary select-none animate-in fade-in duration-100 ${
                adjX + menuWidth + 230 > window.innerWidth ? 'right-[calc(100%-2px)]' : 'left-[calc(100%-2px)]'
              }`}
              onMouseEnter={() => setOpenSubmenu('remove')}
            >
              <div className="max-h-56 overflow-y-auto px-1 space-y-0.5">
                {containingAlbums.map((album) => {
                  const isPartial = selectedCount > 1 && album.matchCount < selectedCount;
                  return (
                    <button
                      key={album.id}
                      onClick={() => {
                        onRemoveFromCollection(album.id, album.matchCount, selectedCount);
                        onClose();
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-danger/20 hover:text-danger transition-colors cursor-pointer group text-left"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Bookmark className="w-3.5 h-3.5 text-txt-secondary group-hover:text-danger flex-shrink-0" />
                        <span className="truncate">{album.name}</span>
                      </div>
                      <span className={`text-[10px] font-mono ml-2 flex-shrink-0 px-1.5 py-0.5 rounded transition-colors ${
                        isPartial
                          ? 'bg-warning/15 text-warning font-semibold group-hover:bg-danger/20 group-hover:text-danger'
                          : 'text-txt-tertiary group-hover:text-danger/90'
                      }`}>
                        {selectedCount > 1 ? `${album.matchCount} von ${selectedCount}` : album.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="h-px bg-app-border my-1" />
              <div className="px-1 py-0.5">
                <button
                  onClick={() => {
                    if (onRemoveFromAllCollections) {
                      onRemoveFromAllCollections(containingAlbums.map(a => a.id));
                    } else {
                      for (const album of containingAlbums) {
                        onRemoveFromCollection(album.id);
                      }
                    }
                    onClose();
                  }}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-danger/20 text-danger transition-colors cursor-pointer font-medium"
                >
                  <FolderMinus className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{t('collections.removeFromAll', { defaultValue: 'Aus allen entfernen' })}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="h-px bg-app-border my-1" />

      {/* External Actions */}
      <div className="px-1 py-0.5 space-y-0.5">
        <button
          onClick={() => { onOpenInRapidRaw(); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-accent hover:text-txt-primary transition-colors cursor-pointer group gap-2"
          title={isEn ? `Open in ${devName}` : `In ${devName} öffnen`}
        >
          <div className="flex items-center gap-2 min-w-0 pr-1">
            <Rocket className="w-3.5 h-3.5 text-accent group-hover:text-txt-primary shrink-0" />
            <span className="truncate">{isEn ? `Open in ${devName}` : `In ${devName} öffnen`}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary group-hover:text-txt-primary/80 font-mono shrink-0">
            {shortcutPreset === 'darktable' ? `${shiftSymbol}R` : 'R'}
          </span>
        </button>
        <button
          onClick={() => { onShowInFinder(); onClose(); }}
          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-app-hover transition-colors cursor-pointer group"
        >
          <div className="flex items-center gap-2">
            <FolderOpen className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-txt-primary" />
            <span>{revealLabel({ finder: t('toolbar.showInFinder'), explorer: t('toolbar.showInExplorer', 'Im Explorer'), fileManager: t('toolbar.showInFileManager', 'Im Dateimanager') })}</span>
          </div>
          <span className="text-[10px] text-txt-tertiary font-mono">{modSymbol}{shiftSymbol}F</span>
        </button>
        {onExportSelected && selectedCount > 0 && (
          <button
            onClick={() => { onExportSelected(); onClose(); }}
            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg hover:bg-app-hover transition-colors cursor-pointer group gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Download className="w-3.5 h-3.5 text-txt-tertiary group-hover:text-accent shrink-0" />
              <span className="truncate">
                {selectedCount === 1
                  ? t('contextMenu.exportSelectedSingle')
                  : t('contextMenu.exportSelectedCount', { count: selectedCount })}
              </span>
            </div>
            <span className="text-[10px] text-txt-tertiary font-mono shrink-0">{modSymbol}{shiftSymbol}E</span>
          </button>
        )}
      </div>
    </div>,
    document.body
  );
};
