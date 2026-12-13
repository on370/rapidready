import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { Crosshair } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { invoke } from '@tauri-apps/api/core';
import { useLibraryUIStore } from '../../../../stores/libraryUIStore';
import {
  AfOverlayData,
  projectAfBoxToOrientation,
  isAspectCompatibleWithSensor,
} from '../../../../utils/afPoints';

export interface AfPointsOverlayProps {
  imageRef: React.RefObject<HTMLImageElement | null>;
  containerRef: React.RefObject<HTMLElement | null>;
  imagePath?: string;
  fallbackRawPath?: string;
  cullingOrientation?: number | null;
  isVideo?: boolean;
  triggerUpdate?: unknown;
  statusBadgeClassName?: string;
  compact?: boolean;
}

const MAX_CACHE_ENTRIES = 512;
const afCache = new Map<string, AfOverlayData>();

const EMPTY_AF_DATA: AfOverlayData = {
  boxes: [],
  file_orientation: 1,
  sensor_aspect: null,
  is_manual_focus: false,
  source: null,
};

async function fetchAfData(path: string): Promise<AfOverlayData> {
  const cached = afCache.get(path);
  if (cached) {
    // Refresh LRU recency
    afCache.delete(path);
    afCache.set(path, cached);
    return cached;
  }

  try {
    const data = await invoke<AfOverlayData>('get_af_points', { path });
    if (afCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = afCache.keys().next().value;
      if (oldestKey !== undefined) {
        afCache.delete(oldestKey);
      }
    }
    afCache.set(path, data);
    return data;
  } catch {
    return EMPTY_AF_DATA;
  }
}

interface ContentRect {
  left: number;
  top: number;
  width: number;
  height: number;
  natW: number;
  natH: number;
}

export const AfPointsOverlay: React.FC<AfPointsOverlayProps> = ({
  imageRef,
  containerRef,
  imagePath,
  fallbackRawPath,
  cullingOrientation,
  isVideo = false,
  triggerUpdate,
  statusBadgeClassName,
  compact = false,
}) => {
  const { t } = useTranslation('library');
  const afPointsEnabled = useLibraryUIStore((s) => s.afPointsEnabled);
  const loupeScale = useLibraryUIStore((s) => s.loupeScale);

  const [afData, setAfData] = useState<AfOverlayData | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [rect, setRect] = useState<ContentRect | null>(null);

  const rafIdRef = useRef<number | null>(null);
  const transitionActiveRef = useRef(false);

  // On-demand AF points fetch (zero IPC calls when overlay is disabled or image is a video)
  useEffect(() => {
    if (!afPointsEnabled || !imagePath || isVideo) {
      setAfData(null);
      setUsedFallback(false);
      setIsLoading(false);
      return;
    }

    let canceled = false;
    setIsLoading(true);

    (async () => {
      const primary = await fetchAfData(imagePath);
      if (canceled) return;

      if (
        primary.boxes.length === 0 &&
        !primary.is_manual_focus &&
        fallbackRawPath &&
        fallbackRawPath !== imagePath
      ) {
        const rawFallback = await fetchAfData(fallbackRawPath);
        if (canceled) return;
        if (rawFallback.boxes.length > 0 || rawFallback.is_manual_focus) {
          setAfData(rawFallback);
          setUsedFallback(true);
          setIsLoading(false);
          return;
        }
      }

      setAfData(primary);
      setUsedFallback(false);
      setIsLoading(false);
    })();

    return () => {
      canceled = true;
    };
  }, [afPointsEnabled, imagePath, fallbackRawPath, isVideo]);

  const measureRect = useCallback(() => {
    const img = imageRef.current;
    const container = containerRef.current;
    if (!img || !container) {
      setRect(null);
      return;
    }

    const imgRect = img.getBoundingClientRect();
    const conRect = container.getBoundingClientRect();
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;

    if (imgRect.width <= 0 || imgRect.height <= 0 || natW <= 0 || natH <= 0) {
      return;
    }

    let contentX = imgRect.left;
    let contentY = imgRect.top;
    let contentW = imgRect.width;
    let contentH = imgRect.height;

    const imgAspect = natW / natH;
    const boxAspect = imgRect.width / imgRect.height;

    if (Math.abs(imgAspect - boxAspect) > 0.001) {
      if (imgAspect > boxAspect) {
        contentW = imgRect.width;
        contentH = imgRect.width / imgAspect;
        contentX = imgRect.left;
        contentY = imgRect.top + (imgRect.height - contentH) / 2;
      } else {
        contentH = imgRect.height;
        contentW = imgRect.height * imgAspect;
        contentY = imgRect.top;
        contentX = imgRect.left + (imgRect.width - contentW) / 2;
      }
    }

    const nextLeft = contentX - conRect.left;
    const nextTop = contentY - conRect.top;

    setRect((prev) => {
      if (
        prev &&
        Math.abs(prev.left - nextLeft) < 0.25 &&
        Math.abs(prev.top - nextTop) < 0.25 &&
        Math.abs(prev.width - contentW) < 0.25 &&
        Math.abs(prev.height - contentH) < 0.25 &&
        prev.natW === natW &&
        prev.natH === natH
      ) {
        return prev;
      }
      return {
        left: nextLeft,
        top: nextTop,
        width: contentW,
        height: contentH,
        natW,
        natH,
      };
    });
  }, [imageRef, containerRef]);

  // Re-measure on prop/zoom/orientation updates and during CSS zoom transitions
  useEffect(() => {
    if (!afPointsEnabled || !imagePath || isVideo) return;
    measureRect();

    let frames = 0;
    const tick = () => {
      measureRect();
      frames += 1;
      if (transitionActiveRef.current || frames < 16) {
        rafIdRef.current = requestAnimationFrame(tick);
      } else {
        rafIdRef.current = null;
      }
    };
    rafIdRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [afPointsEnabled, imagePath, isVideo, triggerUpdate, loupeScale, cullingOrientation, measureRect]);

  // Observers for image load, resize, CSS style/src mutations, and transitions
  useEffect(() => {
    if (!afPointsEnabled || !imagePath || isVideo) return;
    const img = imageRef.current;
    const container = containerRef.current;
    if (!img || !container) return;

    const startTransitionLoop = () => {
      transitionActiveRef.current = true;
      if (rafIdRef.current === null) {
        const loop = () => {
          measureRect();
          if (transitionActiveRef.current) {
            rafIdRef.current = requestAnimationFrame(loop);
          } else {
            rafIdRef.current = null;
          }
        };
        rafIdRef.current = requestAnimationFrame(loop);
      }
    };

    const endTransitionLoop = () => {
      transitionActiveRef.current = false;
      measureRect();
    };

    const handleLoad = () => measureRect();

    img.addEventListener('load', handleLoad);
    img.addEventListener('transitionstart', startTransitionLoop);
    img.addEventListener('transitionrun', startTransitionLoop);
    img.addEventListener('transitionend', endTransitionLoop);
    img.addEventListener('transitioncancel', endTransitionLoop);

    const resizeObserver = new ResizeObserver(() => measureRect());
    resizeObserver.observe(container);
    resizeObserver.observe(img);

    const mutationObserver = new MutationObserver(() => measureRect());
    mutationObserver.observe(img, { attributes: true, attributeFilter: ['style', 'src'] });

    return () => {
      transitionActiveRef.current = false;
      img.removeEventListener('load', handleLoad);
      img.removeEventListener('transitionstart', startTransitionLoop);
      img.removeEventListener('transitionrun', startTransitionLoop);
      img.removeEventListener('transitionend', endTransitionLoop);
      img.removeEventListener('transitioncancel', endTransitionLoop);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
    };
  }, [afPointsEnabled, imagePath, isVideo, imageRef, containerRef, measureRect]);

  const effectiveOrientation = useMemo(() => {
    if (cullingOrientation != null) return cullingOrientation;
    return afData?.file_orientation ?? 1;
  }, [cullingOrientation, afData?.file_orientation]);

  const isCroppedDerivative = useMemo(() => {
    if (!usedFallback || !afData || afData.boxes.length === 0 || !rect) return false;
    return !isAspectCompatibleWithSensor(
      rect.natW,
      rect.natH,
      afData.sensor_aspect,
      effectiveOrientation
    );
  }, [usedFallback, afData, rect, effectiveOrientation]);

  const orderedProjectedBoxes = useMemo(() => {
    if (!afData || afData.boxes.length === 0 || isCroppedDerivative) return [];
    const projected = afData.boxes.map((b) => projectAfBoxToOrientation(b, effectiveOrientation));
    const secondary = projected.filter((b) => b.kind === 'face' || b.kind === 'selected');
    const primary = projected.filter((b) => b.kind === 'eye' || b.kind === 'active');
    return [...secondary, ...primary];
  }, [afData, effectiveOrientation, isCroppedDerivative]);

  if (!afPointsEnabled || !imagePath || isVideo) {
    return null;
  }

  const showStatusChip = !compact && !isLoading && afData !== null && orderedProjectedBoxes.length === 0;
  const minBoxPx = compact ? 8 : 14;
  const minSecBoxPx = compact ? 8 : 16;
  const priStroke = compact ? 1.25 : 1.75;
  const priHalo = compact ? 2.25 : 3.25;
  const secStroke = compact ? 1.0 : 1.25;
  const secHalo = compact ? 2.0 : 2.5;
  const tickStroke = compact ? 1.15 : 1.5;
  const tickHalo = compact ? 2.1 : 3.0;
  const statusText = afData?.is_manual_focus
    ? t('afOverlay.manualFocus', 'AF: Manueller Fokus (MF)')
    : isCroppedDerivative
      ? t('afOverlay.croppedDerivative', 'AF: Keine Daten (Beschnitt)')
      : t('afOverlay.noData', 'AF: Keine Messfelddaten');

  return (
    <>
      {rect && rect.width > 0 && rect.height > 0 && orderedProjectedBoxes.length > 0 && (
        <svg
          width={rect.width}
          height={rect.height}
          viewBox={`0 0 ${rect.width} ${rect.height}`}
          style={{
            position: 'absolute',
            left: `${rect.left}px`,
            top: `${rect.top}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            overflow: 'visible',
          }}
          className="pointer-events-none z-20"
          aria-hidden="true"
        >
          {orderedProjectedBoxes.map((proj, idx) => {
            const px = proj.cx * rect.width;
            const py = proj.cy * rect.height;

            if (proj.kind === 'face' || proj.kind === 'selected') {
              const bw = Math.max(minSecBoxPx, proj.width * rect.width);
              const bh = Math.max(minSecBoxPx, proj.height * rect.height);
              const bx = px - bw / 2;
              const by = py - bh / 2;
              return (
                <g key={`sec-${idx}`}>
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={1.5}
                    fill="none"
                    stroke="rgba(0, 0, 0, 0.65)"
                    strokeWidth={secHalo}
                    strokeDasharray="5 3"
                  />
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={1.5}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.85)"
                    strokeWidth={secStroke}
                    strokeDasharray="5 3"
                  />
                </g>
              );
            }

            // Primary: 'active' or 'eye'
            if (proj.width > 0 && proj.height > 0) {
              const bw = Math.max(minBoxPx, proj.width * rect.width);
              const bh = Math.max(minBoxPx, proj.height * rect.height);
              const bx = px - bw / 2;
              const by = py - bh / 2;
              return (
                <g key={`pri-${idx}`}>
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={1.5}
                    fill="none"
                    stroke="rgba(0, 0, 0, 0.78)"
                    strokeWidth={priHalo}
                  />
                  <rect
                    x={bx}
                    y={by}
                    width={bw}
                    height={bh}
                    rx={1.5}
                    fill="rgba(255, 59, 48, 0.05)"
                    stroke="#ff3b30"
                    strokeWidth={priStroke}
                  />
                  {Math.min(bw, bh) > 44 && (
                    <circle
                      cx={px}
                      cy={py}
                      r={2}
                      fill="#ff3b30"
                      stroke="rgba(0, 0, 0, 0.75)"
                      strokeWidth={1}
                    />
                  )}
                </g>
              );
            }

            // Point-only coordinate without frame dimensions -> viewfinder crosshair box
            const s = compact
              ? Math.max(12, Math.min(26, Math.min(rect.width, rect.height) * 0.06))
              : Math.max(18, Math.min(42, Math.min(rect.width, rect.height) * 0.042));
            const half = s / 2;
            const tick = Math.max(3, s * 0.22);
            return (
              <g key={`pt-${idx}`}>
                {/* Dark contrast halo */}
                <rect
                  x={px - half}
                  y={py - half}
                  width={s}
                  height={s}
                  rx={1.5}
                  fill="none"
                  stroke="rgba(0, 0, 0, 0.78)"
                  strokeWidth={priHalo}
                />
                <line x1={px} y1={py - half - tick} x2={px} y2={py - half} stroke="rgba(0, 0, 0, 0.78)" strokeWidth={tickHalo} />
                <line x1={px} y1={py + half} x2={px} y2={py + half + tick} stroke="rgba(0, 0, 0, 0.78)" strokeWidth={tickHalo} />
                <line x1={px - half - tick} y1={py} x2={px - half} y2={py} stroke="rgba(0, 0, 0, 0.78)" strokeWidth={tickHalo} />
                <line x1={px + half} y1={py} x2={px + half + tick} y2={py} stroke="rgba(0, 0, 0, 0.78)" strokeWidth={tickHalo} />

                {/* Viewfinder red foreground */}
                <rect
                  x={px - half}
                  y={py - half}
                  width={s}
                  height={s}
                  rx={1.5}
                  fill="rgba(255, 59, 48, 0.05)"
                  stroke="#ff3b30"
                  strokeWidth={priStroke}
                />
                <line x1={px} y1={py - half - tick} x2={px} y2={py - half} stroke="#ff3b30" strokeWidth={tickStroke} />
                <line x1={px} y1={py + half} x2={px} y2={py + half + tick} stroke="#ff3b30" strokeWidth={tickStroke} />
                <line x1={px - half - tick} y1={py} x2={px - half} y2={py} stroke="#ff3b30" strokeWidth={tickStroke} />
                <line x1={px + half} y1={py} x2={px + half + tick} y2={py} stroke="#ff3b30" strokeWidth={tickStroke} />
                <circle
                  cx={px}
                  cy={py}
                  r={compact ? 1.5 : 2}
                  fill="#ff3b30"
                  stroke="rgba(0, 0, 0, 0.75)"
                  strokeWidth={1}
                />
              </g>
            );
          })}
        </svg>
      )}

      {showStatusChip && (
        <div
          className={`absolute ${statusBadgeClassName ?? 'top-4 left-4'} pointer-events-none z-30 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md border border-hi-15 text-[11px] font-medium text-white/75 shadow-lg`}
        >
          <Crosshair className="w-3 h-3 text-white/50" />
          <span>{statusText}</span>
        </div>
      )}
    </>
  );
};
