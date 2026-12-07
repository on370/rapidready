import React, { useState, useEffect } from 'react';
import { Check, Star, Film } from 'lucide-react';
import { LibraryImage } from '../../../../stores/libraryStore';
import { useSettingsStore } from '../../../../stores/settingsStore';
import { getRrImageUrl, getPreferredStackVariantIndex, isRawFilename, isVideoFilename } from '../../../../utils/image';
import { getColorConfig } from '../../../../constants/culling';
import { loadedThumbnailCache } from '../utils/thumbnailCache';

export interface FilmstripThumbnailItemProps {
  img: LibraryImage;
  isActive: boolean;
  isSelected: boolean;
  thumbWidth: number;
  thumbHeight: number;
  onClick: (e: React.MouseEvent) => void;
  onContextMenu: (e: React.MouseEvent) => void;
}

export const FilmstripThumbnailItem = React.memo(function FilmstripThumbnailItem({
  img,
  isActive,
  isSelected,
  thumbWidth,
  thumbHeight,
  onClick,
  onContextMenu,
}: FilmstripThumbnailItemProps) {
  const isVideo = img.is_video ?? isVideoFilename(img.name);
  const isRaw = !isVideo && (img.is_raw ?? isRawFilename(img.name));
  const isStacked = Boolean(img.stackMembers && img.stackMembers.length > 1);
  const stackDefaultMaster = useSettingsStore((s) => s.stackDefaultMaster);
  const previewMember = isStacked && img.stackMembers
    ? img.stackMembers[getPreferredStackVariantIndex(img, stackDefaultMaster)] || img
    : img;
  const previewOrient = previewMember.culling?.orientation ?? img.culling?.orientation;
  let filmstripStackLabel = '';
  if (isStacked && img.stackMembers) {
    const numDerivatives = img.stackMembers.length - 1;
    const labels = img.stackSubfolderLabels || [];
    const exts = labels.length > 0
      ? labels.map((lbl) => {
          const lastSlash = lbl.lastIndexOf('/');
          return lastSlash !== -1 ? lbl.slice(lastSlash + 1) : lbl;
        })
      : img.stackMembers.slice(1).map((m) => {
          const rawExt = m.name.split('.').pop()?.toLowerCase() || '';
          if (rawExt === 'jpeg') return 'JPG';
          if (rawExt === 'tiff') return 'TIF';
          if (rawExt === 'heif') return 'HEIC';
          return rawExt.toUpperCase() || 'JPG';
        });

    if (numDerivatives === 1) {
      filmstripStackLabel = `+${exts[0] || 'JPG'}`;
    } else {
      const uniqueExts = Array.from(new Set(exts));
      if (uniqueExts.length === 1) {
        filmstripStackLabel = `+${numDerivatives} ${uniqueExts[0]}`;
      } else {
        filmstripStackLabel = `+${numDerivatives}`;
      }
    }
  }
  const cacheKey = `${previewMember.path}:${previewOrient || 1}:1`;
  const [loaded, setLoaded] = useState(loadedThumbnailCache.has(cacheKey));

  useEffect(() => {
    setLoaded(loadedThumbnailCache.has(cacheKey));
  }, [cacheKey]);

  return (
    <div
      onClick={onClick}
      onContextMenu={onContextMenu}
      style={{ width: `${thumbWidth}px`, height: `${thumbHeight}px` }}
      className={`rounded-lg border relative overflow-hidden flex-shrink-0 cursor-pointer transition-all duration-150 group bg-app-card ${
        isSelected
          ? isActive 
            ? 'border-accent ring-2 ring-accent shadow-md shadow-accent/20 opacity-100' 
            : 'border-accent/80 ring-1 ring-accent/60 opacity-100 bg-accent/10'
          : 'border-app-border hover:border-app-border-hover opacity-75 hover:opacity-100'
      }`}
    >
      <img 
        loading="eager"
        decoding="async"
        crossOrigin="anonymous"
        src={getRrImageUrl(previewMember.path, false, previewOrient, 1, previewMember.size, previewMember.mtime)} 
        style={{ opacity: loaded ? 1 : 0 }}
        className="w-full h-full object-contain pointer-events-none relative z-10" 
        alt="" 
        onLoad={() => {
          loadedThumbnailCache.add(cacheKey);
          setLoaded(true);
        }}
        onError={(e) => {
          const target = e.currentTarget as HTMLImageElement;
          target.style.opacity = '0';
          const retryCount = Number(target.dataset.retryCount || 0);
          if (retryCount < 6) {
            target.dataset.retryCount = String(retryCount + 1);
            setTimeout(() => {
              const baseSrc = getRrImageUrl(previewMember.path, false, previewOrient, 1, previewMember.size, previewMember.mtime);
              target.src = `${baseSrc}&retry=${Date.now()}`;
            }, 250 * (retryCount + 1));
          }
        }}
      />
      {!loaded && (
        <div className="absolute inset-0 bg-[#161619] flex items-center justify-center pointer-events-none z-10">
          <div className="w-5 h-5 rounded bg-white/[0.04] animate-pulse" />
        </div>
      )}
      {/* Format Badge: Video vs RAW vs JPG */}
      <div className="absolute top-1 left-1 pointer-events-none z-20">
        {isVideo ? (
          <span className="px-1 py-0.2 rounded text-[8px] font-mono font-semibold tracking-wider bg-black/80 text-accent border border-accent/40 shadow-sm leading-tight inline-flex items-center gap-0.5">
            <Film className="w-2 h-2 text-accent" />
            {img.name.split('.').pop()?.toUpperCase() || 'VID'}
          </span>
        ) : isStacked ? (
          <span className="px-1 py-0.2 rounded text-[8px] font-mono font-semibold tracking-wider bg-black/85 text-white border border-accent/50 shadow-sm leading-tight inline-block" title={img.stackMembers?.map(m => m.name).join(' + ')}>
            {filmstripStackLabel}
          </span>
        ) : isRaw ? (
          <span className="px-1 py-0.2 rounded text-[8px] font-mono font-semibold tracking-wider bg-black/80 text-white/95 border border-white/20 shadow-sm leading-tight inline-block">
            RAW
          </span>
        ) : (
          <span className="px-1 py-0.2 rounded text-[8px] font-mono font-semibold tracking-wider bg-black/80 text-white/95 border border-white/20 shadow-sm leading-tight inline-block">
            {img.name.split('.').pop()?.toUpperCase() || 'JPG'}
          </span>
        )}
      </div>

      <div className="absolute top-1 right-1 flex gap-0.5 pointer-events-none z-20">
        {img.culling.flag === 1 && (
          <div className="w-3.5 h-3.5 rounded-full bg-success flex items-center justify-center shadow">
            <Check className="w-2.5 h-2.5 text-white" />
          </div>
        )}
        {img.culling.flag === -1 && (
          <div className="w-3.5 h-3.5 rounded-full bg-danger flex items-center justify-center text-[8px] font-bold text-white shadow">
            X
          </div>
        )}
      </div>
      {img.culling.rating > 0 && (
        <div className="absolute bottom-0.5 left-1 flex items-center gap-0.5 bg-black/60 px-1 py-0.2 rounded text-[9px] text-warning pointer-events-none font-bold z-20">
          <Star className="w-2.5 h-2.5 fill-warning text-warning" />
          <span>{img.culling.rating}</span>
        </div>
      )}
      {img.culling.color && (
        <div className="absolute bottom-1 right-1 flex pointer-events-none z-20">
          <span className={`w-2 h-2 rounded-full shadow ${getColorConfig(img.culling.color)?.bg || 'bg-transparent'}`} />
        </div>
      )}
      {img.culling.flag === -1 && (
        <div className="absolute inset-0 bg-danger/25 pointer-events-none z-[15]" />
      )}
    </div>
  );
});
