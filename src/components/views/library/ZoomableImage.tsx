import { useState, useRef, useEffect, useCallback, MouseEvent as ReactMouseEvent, WheelEvent } from "react";
import { useTranslation } from "react-i18next";
import { Film } from "lucide-react";
import { useLibraryUIStore } from "../../../stores/libraryUIStore";
import { useDialogStore } from "../../../stores/dialogStore";
import { useCollectionsStore } from "../../../stores/collectionsStore";
import { isVideoFilename } from "../../../utils/image";
import { FocusPeakingOverlay } from "./components/FocusPeakingOverlay";
import { AfPointsOverlay } from "./components/AfPointsOverlay";

interface ZoomableImageProps {
  src: string;
  previewSrc?: string;
  alt: string;
  onContextMenu?: (e: ReactMouseEvent) => void;
  resetZoomKey?: string;
  imagePath?: string;
  fallbackRawPath?: string;
  cullingOrientation?: number | null;
  externalScale?: number;
  onScaleChange?: (nextScale: number) => void;
  externalAnchor?: { relX: number; relY: number; version: number };
  onAnchorChange?: (anchor: { relX: number; relY: number }) => void;
  disableKeyboardShortcuts?: boolean;
  hideMinimap?: boolean;
}

export function ZoomableImage({
  src,
  previewSrc,
  alt,
  onContextMenu,
  resetZoomKey,
  imagePath,
  fallbackRawPath,
  cullingOrientation,
  externalScale,
  onScaleChange,
  externalAnchor,
  onAnchorChange,
  disableKeyboardShortcuts = false,
  hideMinimap = false,
}: ZoomableImageProps) {
  const { t } = useTranslation('library');
  const { invertScrollZoom, loupeScale: storeLoupeScale, setLoupeScale: storeSetLoupeScale } = useLibraryUIStore();
  const isExternallyControlled = externalScale !== undefined;
  const effectiveLoupeScale = isExternallyControlled ? externalScale : storeLoupeScale;

  const onScaleChangeRef = useRef(onScaleChange);
  onScaleChangeRef.current = onScaleChange;
  const onAnchorChangeRef = useRef(onAnchorChange);
  onAnchorChangeRef.current = onAnchorChange;

  const setEffectiveScale = useCallback(
    (next: number) => {
      if (onScaleChangeRef.current) {
        onScaleChangeRef.current(next);
      } else {
        storeSetLoupeScale(next);
      }
    },
    [storeSetLoupeScale]
  );

  const [currentSrc, setCurrentSrc] = useState(previewSrc || src);
  const [loadFailed, setLoadFailed] = useState(false);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [isMinimapDragging, setIsMinimapDragging] = useState(false);
  const [isZoomTransitioning, setIsZoomTransitioning] = useState(false);
  const zoomTransitionTimeoutRef = useRef<number | null>(null);
  const prevResetKeyRef = useRef<string | undefined>(resetZoomKey ?? src);
  const zoomAnchorRef = useRef<{ relX: number; relY: number }>({ relX: 0, relY: 0 });
  const lastExternalAnchorVersionRef = useRef<number>(-1);

  const isVideo = isVideoFilename(alt) || ['wmv', 'flv'].includes(alt.split('.').pop()?.toLowerCase() || '');
  const extension = (alt.split('.').pop() || 'VIDEO').toUpperCase();
  
  const isZoomed = effectiveLoupeScale > 0;
  const scale = effectiveLoupeScale > 0 ? effectiveLoupeScale : 1;

  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const minimapRef = useRef<HTMLDivElement>(null);
  const startDragPos = useRef({ x: 0, y: 0 });
  const mouseDownClientPosRef = useRef({ x: 0, y: 0 });
  const didDragRef = useRef(false);
  const lastZoomInAtRef = useRef(0);

  // Cleanup zoom transition timeout on unmount
  useEffect(() => {
    return () => {
      if (zoomTransitionTimeoutRef.current !== null) {
        window.clearTimeout(zoomTransitionTimeoutRef.current);
      }
    };
  }, []);

  // Reset state & progressive load: show preview immediately, load full-res in background
  useEffect(() => {
    let canceled = false;
    setLoadFailed(false);

    const currentKey = resetZoomKey ?? src;
    if (currentKey !== prevResetKeyRef.current) {
      prevResetKeyRef.current = currentKey;
      if (!isExternallyControlled && !useLibraryUIStore.getState().lockLoupeZoom) {
        storeSetLoupeScale(0);
        setPosition({ x: 0, y: 0 });
        zoomAnchorRef.current = { relX: 0, relY: 0 };
      }
    }

    const img = new Image();
    img.src = src;
    if (img.complete && img.naturalWidth > 0) {
      setCurrentSrc(src);
    } else {
      if (previewSrc) {
        setCurrentSrc(previewSrc);
      }
      img.onload = () => {
        if (!canceled) {
          setCurrentSrc(src);
          setLoadFailed(false);
        }
      };
      img.onerror = () => {
        if (!canceled) {
          if (!previewSrc || (imageRef.current?.complete && imageRef.current?.naturalWidth === 0)) {
            setLoadFailed(true);
          }
        }
      };
    }

    return () => {
      canceled = true;
      img.onload = null;
      img.onerror = null;
      img.src = '';
    };
  }, [src, previewSrc, resetZoomKey, isExternallyControlled, storeSetLoupeScale]);

  // Check if current visible image failed on mount / src change
  useEffect(() => {
    if (imageRef.current?.complete && imageRef.current?.naturalWidth === 0) {
      setLoadFailed(true);
    }
  }, [currentSrc, src]);

  const clampAndSetPosition = useCallback((x: number, y: number, currentScale = scale, updateAnchor = true, notifyAnchor = false) => {
    if (!containerRef.current || !imageRef.current) return;
    const contRect = containerRef.current.getBoundingClientRect();
    
    const imgW = imageRef.current.naturalWidth * currentScale;
    const imgH = imageRef.current.naturalHeight * currentScale;
    
    const maxTx = Math.max(0, (imgW - contRect.width) / 2);
    const maxTy = Math.max(0, (imgH - contRect.height) / 2);

    const clampedX = Math.max(-maxTx, Math.min(maxTx, x));
    const clampedY = Math.max(-maxTy, Math.min(maxTy, y));

    if (updateAnchor && imgW > 0 && imgH > 0) {
      const nextAnchor = {
        relX: -clampedX / imgW,
        relY: -clampedY / imgH,
      };
      zoomAnchorRef.current = nextAnchor;
      if (notifyAnchor && onAnchorChangeRef.current) {
        onAnchorChangeRef.current(nextAnchor);
      }
    }

    setPosition({
      x: clampedX,
      y: clampedY,
    });
  }, [scale]);

  // Keep position clamped when effectiveLoupeScale changes externally
  useEffect(() => {
    if (effectiveLoupeScale <= 0) {
      setPosition({ x: 0, y: 0 });
      zoomAnchorRef.current = { relX: 0, relY: 0 };
    } else if (imageRef.current && imageRef.current.naturalWidth > 0 && imageRef.current.naturalHeight > 0) {
      const natW = imageRef.current.naturalWidth;
      const natH = imageRef.current.naturalHeight;
      clampAndSetPosition(
        -zoomAnchorRef.current.relX * natW * effectiveLoupeScale,
        -zoomAnchorRef.current.relY * natH * effectiveLoupeScale,
        effectiveLoupeScale,
        false
      );
    } else {
      clampAndSetPosition(position.x, position.y, effectiveLoupeScale, false);
    }
  }, [effectiveLoupeScale, clampAndSetPosition]);

  // Sync position immediately when externalAnchor version changes (e.g. Compare View sync pan)
  useEffect(() => {
    if (!externalAnchor) return;
    if (externalAnchor.version === lastExternalAnchorVersionRef.current) return;
    lastExternalAnchorVersionRef.current = externalAnchor.version;
    zoomAnchorRef.current = { relX: externalAnchor.relX, relY: externalAnchor.relY };
    if (effectiveLoupeScale > 0 && imageRef.current && imageRef.current.naturalWidth > 0 && imageRef.current.naturalHeight > 0) {
      setIsZoomTransitioning(false);
      const natW = imageRef.current.naturalWidth;
      const natH = imageRef.current.naturalHeight;
      clampAndSetPosition(
        -externalAnchor.relX * natW * effectiveLoupeScale,
        -externalAnchor.relY * natH * effectiveLoupeScale,
        effectiveLoupeScale,
        false
      );
    }
  }, [externalAnchor, effectiveLoupeScale, clampAndSetPosition]);

  const getFitScale = useCallback(() => {
    if (!containerRef.current || !imageRef.current) return 0.25;
    const contRect = containerRef.current.getBoundingClientRect();
    const natW = imageRef.current.naturalWidth;
    const natH = imageRef.current.naturalHeight;
    if (contRect.width <= 0 || contRect.height <= 0 || natW <= 0 || natH <= 0) {
      return 0.25;
    }
    return Math.min(1, Math.min(contRect.width / natW, contRect.height / natH));
  }, []);

  const performZoomIn = useCallback((factor = 1.2) => {
    const fitScale = getFitScale();
    const base = effectiveLoupeScale <= 0 ? (fitScale >= 1 ? 1 : fitScale) : effectiveLoupeScale;
    const next = Math.min(5, Math.round(base * factor * 1000) / 1000);
    setEffectiveScale(next);
  }, [effectiveLoupeScale, getFitScale, setEffectiveScale]);

  const performZoomOut = useCallback((factor = 1.2) => {
    if (effectiveLoupeScale <= 0) return;
    const fitScale = getFitScale();
    const next = Math.round((effectiveLoupeScale / factor) * 1000) / 1000;
    if (next <= fitScale * 1.05) {
      setEffectiveScale(0);
      setPosition({ x: 0, y: 0 });
      zoomAnchorRef.current = { relX: 0, relY: 0 };
      onAnchorChangeRef.current?.({ relX: 0, relY: 0 });
    } else {
      setEffectiveScale(next);
    }
  }, [effectiveLoupeScale, getFitScale, setEffectiveScale]);

  const toggleZoom = useCallback((e?: ReactMouseEvent) => {
    setIsZoomTransitioning(true);
    if (zoomTransitionTimeoutRef.current !== null) {
      window.clearTimeout(zoomTransitionTimeoutRef.current);
    }
    zoomTransitionTimeoutRef.current = window.setTimeout(() => {
      setIsZoomTransitioning(false);
      zoomTransitionTimeoutRef.current = null;
    }, 250);

    if (isZoomed) {
      setEffectiveScale(0);
      setPosition({ x: 0, y: 0 });
      zoomAnchorRef.current = { relX: 0, relY: 0 };
      onAnchorChangeRef.current?.({ relX: 0, relY: 0 });
    } else {
      lastZoomInAtRef.current = performance.now();
      setEffectiveScale(1); // 1 is 100% native resolution
      if (e && imageRef.current && imageRef.current.naturalWidth > 0 && imageRef.current.naturalHeight > 0) {
        const imgRect = imageRef.current.getBoundingClientRect();
        const natW = imageRef.current.naturalWidth;
        const natH = imageRef.current.naturalHeight;
        const fitScale = Math.min(imgRect.width / natW, imgRect.height / natH);
        const drawnW = natW * fitScale;
        const drawnH = natH * fitScale;
        const clickX = e.clientX - (imgRect.left + imgRect.width / 2);
        const clickY = e.clientY - (imgRect.top + imgRect.height / 2);
        const relX = drawnW > 0 ? Math.max(-0.5, Math.min(0.5, clickX / drawnW)) : 0;
        const relY = drawnH > 0 ? Math.max(-0.5, Math.min(0.5, clickY / drawnH)) : 0;
        zoomAnchorRef.current = { relX, relY };
        onAnchorChangeRef.current?.({ relX, relY });
        clampAndSetPosition(-relX * natW * 1, -relY * natH * 1, 1, false);
      } else {
        setPosition({ x: 0, y: 0 });
        zoomAnchorRef.current = { relX: 0, relY: 0 };
        onAnchorChangeRef.current?.({ relX: 0, relY: 0 });
      }
    }
  }, [isZoomed, setEffectiveScale, clampAndSetPosition]);

  useEffect(() => {
    if (disableKeyboardShortcuts) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (useDialogStore.getState().isOpen) return;
      if (useCollectionsStore.getState().isExportModalOpen) return;
      if (document.querySelector('.fixed.inset-0, [data-context-menu]')) return;

      if (e.key === 'z' || e.key === 'Z') {
        e.preventDefault();
        toggleZoom();
      }
      if (e.key === '+' || e.key === '=') {
        setIsZoomTransitioning(false);
        performZoomIn(1.4);
      }
      if (e.key === '-' || e.key === '_') {
        setIsZoomTransitioning(false);
        performZoomOut(1.4);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [disableKeyboardShortcuts, toggleZoom, performZoomIn, performZoomOut]);

  const onMouseDown = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    if (!isZoomed) {
      toggleZoom(e);
      return;
    }
    e.preventDefault();
    if (isZoomTransitioning) {
      setIsZoomTransitioning(false);
      if (zoomTransitionTimeoutRef.current !== null) {
        window.clearTimeout(zoomTransitionTimeoutRef.current);
        zoomTransitionTimeoutRef.current = null;
      }
    }
    setIsDragging(true);
    didDragRef.current = false;
    mouseDownClientPosRef.current = { x: e.clientX, y: e.clientY };
    startDragPos.current = { 
      x: e.clientX - position.x,
      y: e.clientY - position.y
    };
  };

  const onDoubleClick = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    if (isZoomed && !didDragRef.current && performance.now() - lastZoomInAtRef.current > 300) {
      toggleZoom();
    }
  };

  const handleMinimapMove = useCallback((e: ReactMouseEvent | MouseEvent) => {
    if (!minimapRef.current || !containerRef.current || !imageRef.current) return;
    const rect = minimapRef.current.getBoundingClientRect();
    
    let px = (e.clientX - rect.left) / rect.width;
    let py = (e.clientY - rect.top) / rect.height;
    
    px = Math.max(0, Math.min(1, px));
    py = Math.max(0, Math.min(1, py));
    
    const contRect = containerRef.current.getBoundingClientRect();
    const natW = imageRef.current.naturalWidth || imageRef.current.clientWidth;
    const natH = imageRef.current.naturalHeight || imageRef.current.clientHeight;
    const imgW = natW * scale;
    const imgH = natH * scale;
    
    const maxTx = Math.max(0, (imgW - contRect.width) / 2);
    const maxTy = Math.max(0, (imgH - contRect.height) / 2);

    clampAndSetPosition((0.5 - px) * maxTx * 2, (0.5 - py) * maxTy * 2, scale, true, true);
  }, [scale, clampAndSetPosition]);

  const onMinimapMouseDown = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    if (isZoomTransitioning) {
      setIsZoomTransitioning(false);
      if (zoomTransitionTimeoutRef.current !== null) {
        window.clearTimeout(zoomTransitionTimeoutRef.current);
        zoomTransitionTimeoutRef.current = null;
      }
    }
    setIsMinimapDragging(true);
    handleMinimapMove(e);
  };

  // Robust window mouse listeners: never drop tracking even if mouse moves fast or outside container
  useEffect(() => {
    if (!isDragging && !isMinimapDragging) return;

    const handleWindowMouseMove = (e: MouseEvent) => {
      if (isMinimapDragging) {
        handleMinimapMove(e);
      } else if (isDragging && isZoomed) {
        const dx = e.clientX - mouseDownClientPosRef.current.x;
        const dy = e.clientY - mouseDownClientPosRef.current.y;
        if (dx * dx + dy * dy > 16) {
          didDragRef.current = true;
        }
        clampAndSetPosition(
          e.clientX - startDragPos.current.x,
          e.clientY - startDragPos.current.y,
          scale,
          true,
          true
        );
      }
    };

    const handleWindowMouseUp = () => {
      setIsDragging(false);
      setIsMinimapDragging(false);
    };

    window.addEventListener('mousemove', handleWindowMouseMove);
    window.addEventListener('mouseup', handleWindowMouseUp);

    return () => {
      window.removeEventListener('mousemove', handleWindowMouseMove);
      window.removeEventListener('mouseup', handleWindowMouseUp);
    };
  }, [isDragging, isMinimapDragging, isZoomed, clampAndSetPosition, handleMinimapMove]);

  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    setIsZoomTransitioning(false);
    const isZoomIn = invertScrollZoom ? e.deltaY > 0 : e.deltaY < 0;
    if (isZoomIn) {
      performZoomIn(1.2); // Progressive smooth scrolling step
    } else {
      performZoomOut(1.2);
    }
  };

  // Calculate minimap indicator size and position
  let mmWidth = "100%";
  let mmHeight = "100%";
  let mmTx = 0;
  let mmTy = 0;
  
  if (isZoomed && containerRef.current && imageRef.current) {
     const cW = containerRef.current.clientWidth;
     const cH = containerRef.current.clientHeight;
     const iW = imageRef.current.clientWidth * scale;
     const iH = imageRef.current.clientHeight * scale;
     
     if (iW > 0 && iH > 0) {
       // Viewport ratio using natural sizes to avoid DOM state lag
       const iW_nat = imageRef.current.naturalWidth * scale;
       const iH_nat = imageRef.current.naturalHeight * scale;
       
       const ratioX = Math.min(1, cW / iW_nat);
       const ratioY = Math.min(1, cH / iH_nat);
       mmWidth = `${ratioX * 100}%`;
       mmHeight = `${ratioY * 100}%`;
       
       // Max translations
       const maxTx = Math.max(0, (iW_nat - cW) / 2);
       const maxTy = Math.max(0, (iH_nat - cH) / 2);
       
       // position.x goes from maxTx (left edge) to -maxTx (right edge).
       // We map this to panPct (0 to 1).
       if (maxTx > 0) {
           const panPctX = (maxTx - position.x) / (2 * maxTx); // 0 to 1
           mmTx = panPctX * (1 - ratioX) * 100;
       } else {
           mmTx = (1 - ratioX) * 50; // centered
       }
       
       if (maxTy > 0) {
           const panPctY = (maxTy - position.y) / (2 * maxTy); // 0 to 1
           mmTy = panPctY * (1 - ratioY) * 100;
       } else {
           mmTy = (1 - ratioY) * 50; // centered
       }
     }
  }

  return (
    <div 
      ref={containerRef}
      className="relative w-full h-full overflow-hidden flex items-center justify-center bg-app-deepest"
      onWheel={onWheel}
      onContextMenu={onContextMenu}
    >
      {isZoomed && !hideMinimap && !(loadFailed && isVideo) && (
        <div 
          ref={minimapRef}
          onMouseDown={onMinimapMouseDown}
          className="absolute bottom-6 right-6 h-24 bg-black/60 border border-hi-20 rounded shadow-lg overflow-hidden flex items-center justify-center z-50 cursor-crosshair"
          style={{
            aspectRatio: imageRef.current?.naturalWidth && imageRef.current?.naturalHeight 
              ? `${imageRef.current.naturalWidth} / ${imageRef.current.naturalHeight}` 
              : '3/2',
          }}
        >
          <img src={currentSrc} crossOrigin="anonymous" className="w-full h-full object-fill opacity-50 pointer-events-none" />
          <div 
            className="absolute border border-accent bg-accent/20 pointer-events-none"
            style={{
              width: mmWidth,
              height: mmHeight,
              left: `${mmTx}%`,
              top: `${mmTy}%`
            }}
          />
        </div>
      )}

      {loadFailed && isVideo ? (
        <div className="w-full h-full flex flex-col items-center justify-center text-center p-6 gap-3 select-none bg-app-deepest">
          <div className="w-16 h-16 rounded-2xl bg-white/[0.04] border border-hi-10 flex items-center justify-center text-txt-secondary shadow-lg">
            <Film className="w-8 h-8 text-txt-tertiary" />
          </div>
          <div className="flex items-center justify-center gap-2 max-w-md">
            <span className="font-mono text-xs text-txt-primary truncate" title={alt}>
              {alt}
            </span>
            <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider bg-black/60 text-white/90 border border-hi-15 shrink-0">
              {extension}
            </span>
          </div>
          <div className="flex flex-col gap-1 max-w-sm">
            <p className="text-xs font-semibold text-txt-primary">
              {t('inspector.videoPreviewUnavailable', 'Keine Vorschau für dieses Videoformat')}
            </p>
            <p className="text-[11px] text-txt-secondary leading-relaxed">
              {t('inspector.videoPreviewUnavailableHint', 'Das Betriebssystem kann dieses Format nicht dekodieren. Die Datei bleibt unverändert.')}
            </p>
          </div>
        </div>
      ) : (
        <>
          <img
            ref={imageRef}
            src={currentSrc}
            alt={alt}
            crossOrigin="anonymous"
            onLoad={() => {
              setLoadFailed(false);
              if (effectiveLoupeScale > 0 && imageRef.current && imageRef.current.naturalWidth > 0 && imageRef.current.naturalHeight > 0) {
                const natW = imageRef.current.naturalWidth;
                const natH = imageRef.current.naturalHeight;
                clampAndSetPosition(
                  -zoomAnchorRef.current.relX * natW * scale,
                  -zoomAnchorRef.current.relY * natH * scale,
                  scale,
                  false
                );
              }
            }}
            onError={() => setLoadFailed(true)}
            onMouseDown={onMouseDown}
            onDoubleClick={onDoubleClick}
            onTransitionEnd={() => setIsZoomTransitioning(false)}
            className={`select-none ${isZoomTransitioning ? "transition-transform duration-200" : ""}`}
            style={{
              cursor: isZoomed ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
              transform: isZoomed 
                ? `translate(${position.x}px, ${position.y}px) scale(${scale})` 
                : 'scale(1)',
              width: isZoomed ? 'auto' : '100%',
              height: isZoomed ? 'auto' : '100%',
              maxWidth: isZoomed ? 'none' : '100%',
              maxHeight: isZoomed ? 'none' : '100%',
              objectFit: isZoomed ? 'none' : 'contain',
            }}
            draggable={false}
          />

          <FocusPeakingOverlay
            imageRef={imageRef}
            containerRef={containerRef}
            triggerUpdate={{ position, currentSrc, scale: effectiveLoupeScale }}
          />
          <AfPointsOverlay
            imageRef={imageRef}
            containerRef={containerRef}
            imagePath={imagePath}
            fallbackRawPath={fallbackRawPath}
            cullingOrientation={cullingOrientation}
            isVideo={isVideo}
            triggerUpdate={{ position, currentSrc, scale: effectiveLoupeScale }}
          />
        </>
      )}
    </div>
  );
}