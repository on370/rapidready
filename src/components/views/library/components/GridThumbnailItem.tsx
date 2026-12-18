import React, { useRef, useEffect } from 'react';
import { Check, Star, Film } from 'lucide-react';
import { LibraryImage } from '../../../../stores/libraryStore';
import { useLibraryUIStore } from '../../../../stores/libraryUIStore';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { getRrImageUrl, getPreferredStackVariantIndex, isRawFilename, isVideoFilename } from '../../../../utils/image';
import { getColorConfig } from '../../../../constants/culling';
import { loadedThumbnailCache } from '../utils/thumbnailCache';

export interface GridThumbnailItemProps {
  img: LibraryImage;
  isActive: boolean;
  isSelected: boolean;
  onClick: (e: React.MouseEvent) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  draggable?: boolean;
  onDragStart?: (e: React.DragEvent) => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDragEnter?: (e: React.DragEvent) => void;
  onDragLeave?: (e: React.DragEvent) => void;
  onDrop?: (e: React.DragEvent) => void;
  onDragEnd?: (e: React.DragEvent) => void;
  isDropTarget?: boolean;
  dropPosition?: 'before' | 'after' | null;
  deferUncachedLoad?: boolean;
}

export const GridThumbnailItem = React.memo(function GridThumbnailItem({
  img,
  isActive,
  isSelected,
  onClick,
  onDoubleClick,
  onContextMenu,
  draggable = true,
  onDragStart,
  onDragOver,
  onDragEnter,
  onDragLeave,
  onDrop,
  onDragEnd,
  isDropTarget = false,
  dropPosition = null,
  deferUncachedLoad = false,
}: GridThumbnailItemProps) {
  const isVideo = img.is_video ?? isVideoFilename(img.name);
  const isRaw = !isVideo && (img.is_raw ?? isRawFilename(img.name));
  const isStacked = Boolean(img.stackMembers && img.stackMembers.length > 1);

  const gridThumbnailSize = useLibraryUIStore((s) => s.gridThumbnailSize);
  const stackDefaultMaster = useSettingsStore((s) => s.stackDefaultMaster);
  const previewMember = isStacked && img.stackMembers
    ? img.stackMembers[getPreferredStackVariantIndex(img, stackDefaultMaster)] || img
    : img;
  const previewOrient = previewMember.culling?.orientation ?? img.culling?.orientation;
  const effectiveWidth = gridThumbnailSize || 240;
  // Dynamic maximum width for the pill:
  // Leaves room for pick/reject indicator (effectiveWidth - 44px)
  // and keeps the pill proportionally balanced across different tile sizes (up to 75% of tile width)
  const maxPillWidth = Math.max(90, Math.min(effectiveWidth - 44, Math.round(effectiveWidth * 0.75)));

  let stackBadgeText = '';
  let stackTooltip = '';
  if (isStacked && img.stackMembers) {
    const numJpegs = img.stackMembers.length - 1;
    const labels = img.stackSubfolderLabels || [];
    if (numJpegs === 1) {
      const label = labels[0] || 'JPG';
      let displayLabel = label;
      const lastSlashIdx = label.lastIndexOf('/');
      if (lastSlashIdx !== -1) {
        const sub = label.slice(0, lastSlashIdx);
        const ext = label.slice(lastSlashIdx + 1);

        // Approximate char width in text-[9px] font-mono tracking-wide is ~5.8px
        // Base badge elements: 'RAW + ' (6 chars) + '/' + ext + padding/borders (~10px)
        const fixedWidth = (6 + 1 + ext.length) * 5.8 + 10;
        const availableForSub = Math.max(0, maxPillWidth - fixedWidth);
        const maxSubChars = Math.max(3, Math.floor(availableForSub / 5.8));

        if (sub.length > maxSubChars) {
          displayLabel = `${sub.slice(0, maxSubChars - 1)}…/${ext}`;
        } else {
          displayLabel = label;
        }
      }
      stackBadgeText = stackDefaultMaster === 'jpeg'
        ? `${displayLabel} + RAW`
        : `RAW + ${displayLabel}`;
    } else {
      const exts = labels.length > 0
        ? labels.map((lbl) => {
            const lastSlash = lbl.lastIndexOf('/');
            return lastSlash !== -1 ? lbl.slice(lastSlash + 1) : lbl;
          })
        : img.stackMembers.slice(1).map((m) => m.name.split('.').pop()?.toUpperCase() || 'JPG');
      const uniqueExts = Array.from(new Set(exts));
      if (stackDefaultMaster === 'jpeg') {
        stackBadgeText = `${uniqueExts.join('/')} + RAW`;
      } else if (uniqueExts.length === 1) {
        stackBadgeText = `RAW +${numJpegs} ${uniqueExts[0]}`;
      } else {
        stackBadgeText = `RAW +${numJpegs} ${uniqueExts.join('/')}`;
      }
    }
    stackTooltip = img.stackMembers.map((m, idx) => {
      if (idx === 0) return m.name;
      const lbl = labels[idx - 1];
      if (lbl && lbl.includes('/')) {
        const subFolder = lbl.slice(0, lbl.lastIndexOf('/'));
        return `${subFolder}/${m.name}`;
      }
      return m.name;
    }).join(' + ');
  }
  const scale = 1;
  const cacheKey = `${previewMember.path}:${previewOrient || 1}:${scale}`;
  const isCached = loadedThumbnailCache.has(cacheKey);
  const shouldDefer = deferUncachedLoad && !isCached;
  const imgRef = useRef<HTMLImageElement>(null);
  const placeholderRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const imgEl = imgRef.current;
    return () => {
      if (imgEl && !imgEl.complete) {
        imgEl.src = '';
      }
    };
  }, [shouldDefer]);

  return (
    <div 
      draggable={draggable}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnter={onDragEnter}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`aspect-[3/2] rounded-lg border cursor-pointer relative overflow-hidden bg-app-card group transition-all select-none ${
        isSelected
          ? isActive 
            ? 'border-accent ring-2 ring-accent shadow-md shadow-accent/10' 
            : 'border-accent/80 ring-2 ring-accent/50 bg-accent/5' 
          : 'border-app-border hover:border-app-border-hover'
      } ${isDropTarget ? 'ring-2 ring-accent/70 scale-[1.01]' : ''}`}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onContextMenu={onContextMenu}
    >
      {/* Drop Indicators */}
      {isDropTarget && dropPosition === 'before' && (
        <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-accent z-30 rounded-r shadow-lg shadow-accent/50 pointer-events-none animate-pulse" />
      )}
      {isDropTarget && dropPosition === 'after' && (
        <div className="absolute right-0 top-0 bottom-0 w-1.5 bg-accent z-30 rounded-l shadow-lg shadow-accent/50 pointer-events-none animate-pulse" />
      )}
      {!shouldDefer && (
        <img 
          ref={imgRef}
          draggable={false}
          loading="eager"
          decoding="async"
          crossOrigin="anonymous"
          src={getRrImageUrl(previewMember.path, false, previewOrient, scale, previewMember.size, previewMember.mtime)} 
          style={{ opacity: isCached ? 1 : 0 }}
          className="w-full h-full object-contain relative z-10 pointer-events-none" 
          alt="" 
          onLoad={(e) => {
            loadedThumbnailCache.add(cacheKey);
            e.currentTarget.style.opacity = '1';
            if (placeholderRef.current) {
              placeholderRef.current.style.display = 'none';
            }
          }}
          onError={(e) => {
            const target = e.currentTarget as HTMLImageElement;
            target.style.opacity = '0';
            const retryCount = Number(target.dataset.retryCount || 0);
            if (retryCount < 25) {
              target.dataset.retryCount = String(retryCount + 1);
              setTimeout(() => {
                if (imgRef.current) {
                  const baseSrc = getRrImageUrl(previewMember.path, false, previewOrient, scale, previewMember.size, previewMember.mtime);
                  imgRef.current.src = `${baseSrc}&retry=${Date.now()}`;
                }
              }, Math.min(1500, 350 * (retryCount + 1)));
            }
          }}
        />
      )}
      <div 
        ref={placeholderRef}
        style={{ display: isCached ? 'none' : 'flex' }}
        className="absolute inset-0 bg-app-overlay items-center justify-center pointer-events-none z-10"
      >
        <div className="w-6 h-6 rounded-md bg-white/[0.03]" />
      </div>
      {/* Format Badge: Video vs Stack vs RAW vs JPG */}
      <div className="absolute top-1.5 left-1.5 z-20 max-w-[calc(100%-2.25rem)]">
        {isVideo ? (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold tracking-wide bg-black/80 text-accent border border-accent/40 shadow-sm backdrop-blur-xs flex items-center gap-1 pointer-events-none">
            <Film className="w-2.5 h-2.5 text-accent" />
            {img.name.split('.').pop()?.toUpperCase() || 'VID'}
          </span>
        ) : isStacked ? (
          <span 
            title={stackTooltip}
            style={isStacked ? { maxWidth: `${maxPillWidth}px` } : undefined}
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold tracking-wide bg-black/85 shadow-sm backdrop-blur-xs pointer-events-auto cursor-help inline-block max-w-full truncate whitespace-nowrap align-bottom border ${
              stackDefaultMaster === 'jpeg'
                ? 'text-cyan-300 border-cyan-400/40'
                : 'text-white border-accent/50'
            }`}
          >
            {stackBadgeText}
          </span>
        ) : isRaw ? (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold tracking-wide bg-black/80 text-white/95 border border-hi-20 shadow-sm backdrop-blur-xs pointer-events-none">
            RAW
          </span>
        ) : (
          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold tracking-wide bg-black/80 text-white/95 border border-hi-20 shadow-sm backdrop-blur-xs pointer-events-none">
            {img.name.split('.').pop()?.toUpperCase() || 'JPG'}
          </span>
        )}
      </div>

      <div className={`absolute top-1 right-1 flex gap-1 z-20 transition-opacity ${img.culling.flag !== 0 ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
        {img.culling.flag === 1 && <div className="w-4 h-4 rounded-full bg-success flex items-center justify-center shadow"><Check className="w-3 h-3 text-white" /></div>}
        {img.culling.flag === -1 && <div className="w-4 h-4 rounded-full bg-danger flex items-center justify-center text-[10px] font-bold text-white shadow">X</div>}
      </div>
      {img.culling.rating > 0 && (
        <div className="absolute bottom-1 left-1 flex z-20">
          {Array.from({length: img.culling.rating}).map((_, i) => <Star key={i} className="w-3 h-3 text-warning fill-warning" />)}
        </div>
      )}
      {img.culling.color && (
        <div className="absolute bottom-1 right-1 flex pointer-events-none z-20">
          <span className={`w-2 h-2 rounded-full shadow ${getColorConfig(img.culling.color)?.bg || 'bg-transparent'}`} />
        </div>
      )}
      {img.culling.flag === -1 && <div className="absolute inset-0 bg-danger/25 pointer-events-none z-[15]" />}
    </div>
  );
}, function areGridThumbnailPropsEqual(prev, next) {
  if (
    prev.isActive !== next.isActive ||
    prev.isSelected !== next.isSelected ||
    prev.deferUncachedLoad !== next.deferUncachedLoad ||
    prev.isDropTarget !== next.isDropTarget ||
    prev.dropPosition !== next.dropPosition ||
    prev.draggable !== next.draggable
  ) {
    return false;
  }
  const a = prev.img;
  const b = next.img;
  if (a === b) return true;
  return (
    a.path === b.path &&
    a.name === b.name &&
    a.is_raw === b.is_raw &&
    a.is_video === b.is_video &&
    a.culling.flag === b.culling.flag &&
    a.culling.rating === b.culling.rating &&
    a.culling.color === b.culling.color &&
    a.culling.orientation === b.culling.orientation &&
    a.culling.tags.length === b.culling.tags.length &&
    (a.stackMembers?.length ?? 0) === (b.stackMembers?.length ?? 0) &&
    (a.stackSubfolderLabels?.length ?? 0) === (b.stackSubfolderLabels?.length ?? 0)
  );
});
